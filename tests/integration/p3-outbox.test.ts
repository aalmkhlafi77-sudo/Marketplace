import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, isNull } from 'drizzle-orm';
import { outboxEvents } from '../../src/db/schema.mysql.js';
import {
  claimPending,
  enqueueOutbox,
  isProcessed,
  markDispatched,
  markFailed,
  withInbox,
} from '../../src/modules/finance/outbox.js';
import { createHarness, type Harness } from '../support/harness.js';

let h: Harness;

async function pendingCount(): Promise<number> {
  const rows = await h.app.db
    .select({ id: outboxEvents.id })
    .from(outboxEvents)
    .where(isNull(outboxEvents.dispatchedAt));
  return rows.length;
}

async function eventRow(id: string) {
  const rows = await h.app.db
    .select()
    .from(outboxEvents)
    .where(eq(outboxEvents.id, id));
  return rows[0];
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
});

afterAll(async () => {
  await h.close();
});

describe('P3 — outbox: lease claims, recovery, worker safety, inbox dedupe', () => {
  it('claim → dispatch with token → never claimed again', async () => {
    const { id } = await enqueueOutbox(h.app.db, {
      topic: 'journal.posted',
      aggregateType: 'journal',
      aggregateId: 'j-1',
      payload: { journalId: 'j-1' },
    });
    const first = await claimPending(h.app.db, { token: 'worker-a', limit: 10 });
    expect(first.map((e) => e.id)).toContain(id);
    expect((await eventRow(id))!.attempts).toBe(1);

    const res = await markDispatched(h.app.db, id, 'worker-a');
    expect(res.ok).toBe(true);

    const second = await claimPending(h.app.db, { token: 'worker-b', limit: 10 });
    expect(second.map((e) => e.id)).not.toContain(id);
    // idempotent second dispatch by the same token
    const again = await markDispatched(h.app.db, id, 'worker-a');
    expect(again.ok).toBe(true);
  });

  it('a crashed worker loses its lease and the event is redelivered', async () => {
    const { id } = await enqueueOutbox(h.app.db, {
      topic: 'journal.posted',
      aggregateType: 'journal',
      aggregateId: 'j-crash',
      payload: {},
    });
    // Claim with the production default lease. Short wall-clock leases make
    // this assertion race with database/network latency in slower CI jobs.
    await claimPending(h.app.db, { token: 'crashed', limit: 10 });
    // While the lease is live nobody else may take it.
    const during = await claimPending(h.app.db, { token: 'other', limit: 10 });
    expect(during.map((e) => e.id)).not.toContain(id);

    // Simulate the lease deadline passing directly, rather than relying on an
    // 80 ms sleep that could elapse before the live-lease assertion completes.
    await h.app.db.update(outboxEvents).set({ leaseUntil: new Date(Date.now() - 1) }).where(eq(outboxEvents.id, id));
    const after = await claimPending(h.app.db, { token: 'other', limit: 10 });
    expect(after.map((e) => e.id)).toContain(id); // recovery
    expect((await eventRow(id))!.attempts).toBe(2);

    // The crashed worker comes back but no longer holds the lease.
    const stale = await markDispatched(h.app.db, id, 'crashed');
    expect(stale.ok).toBe(false);
    expect(stale.reason).toBe('lease_lost');

    const ok = await markDispatched(h.app.db, id, 'other');
    expect(ok.ok).toBe(true);
  });

  it('failed dispatch releases the lease for immediate retry', async () => {
    const { id } = await enqueueOutbox(h.app.db, {
      topic: 'journal.posted',
      aggregateType: 'journal',
      aggregateId: 'j-fail',
      payload: {},
    });
    await claimPending(h.app.db, { token: 'w1', limit: 10 });
    const failed = await markFailed(h.app.db, id, 'w1');
    expect(failed.ok).toBe(true);
    const retry = await claimPending(h.app.db, { token: 'w2', limit: 10 });
    expect(retry.map((e) => e.id)).toContain(id);
    expect((await eventRow(id))!.dispatchedAt).toBeNull();
  });

  it('two workers claiming repeatedly COVER every event (no loss)', async () => {
    const before = await pendingCount();
    const created: string[] = [];
    for (let i = 0; i < 12; i++) {
      const { id } = await enqueueOutbox(h.app.db, {
        topic: 'journal.posted',
        aggregateType: 'journal',
        aggregateId: `cover-${i}`,
        payload: { i },
      });
      created.push(id);
    }
    expect(await pendingCount()).toBe(before + 12);

    const claimedBy = { a: new Set<string>(), b: new Set<string>() };
    for (let round = 0; round < 6; round++) {
      const [ra, rb] = await Promise.all([
        claimPending(h.app.db, { token: 'wa', limit: 3 }),
        claimPending(h.app.db, { token: 'wb', limit: 3 }),
      ]);
      const firstBatchIds = new Set(ra.map((event) => event.id));
      expect(rb.some((event) => firstBatchIds.has(event.id))).toBe(false);
      for (const e of ra) claimedBy.a.add(e.id);
      for (const e of rb) claimedBy.b.add(e.id);
      for (const e of ra) await markDispatched(h.app.db, e.id, 'wa');
      for (const e of rb) await markDispatched(h.app.db, e.id, 'wb');
    }
    // Coverage: every created event was claimed by at least one worker.
    const union = new Set([...claimedBy.a, ...claimedBy.b]);
    for (const id of created) expect(union.has(id)).toBe(true);
    // And everything is dispatched now.
    for (const id of created) {
      expect((await eventRow(id))!.dispatchedAt).not.toBeNull();
    }
  });

  it('inbox dedupes redelivery — effect applied exactly once', async () => {
    const { id } = await enqueueOutbox(h.app.db, {
      topic: 'journal.posted',
      aggregateType: 'journal',
      aggregateId: 'j-dedupe',
      payload: {},
    });
    // at-least-once: mark + effect atomically, per consumer identity
    let effects = 0;
    const first = await withInbox(h.app.db, id, 'journal.posted', 'consumer-1', async () => {
      effects += 1;
    });
    expect(first.status).toBe('applied');
    const again = await withInbox(h.app.db, id, 'journal.posted', 'consumer-1', async () => {
      effects += 1;
    });
    expect(again.status).toBe('duplicate');
    expect(effects).toBe(1);
    expect(await isProcessed(h.app.db, id, 'consumer-1')).toBe(true);
    // second consumer: independent exactly-once on the SAME event
    const other = await withInbox(h.app.db, id, 'journal.posted', 'consumer-2', async () => {
      effects += 1;
    });
    expect(other.status).toBe('applied');
    expect(effects).toBe(2);
  });
});
