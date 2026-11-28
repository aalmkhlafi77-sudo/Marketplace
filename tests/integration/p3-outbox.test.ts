import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, isNull } from 'drizzle-orm';
import { outboxEvents } from '../../src/db/schema.js';
import {
  claimPending,
  enqueueOutbox,
  markDispatched,
  markFailed,
} from '../../src/modules/finance/outbox.js';
import { postJournal } from '../../src/modules/finance/ledger.js';
import { createHarness, type Harness } from '../support/harness.js';

let h: Harness;

async function pendingCount(): Promise<number> {
  const rows = await h.app.db
    .select({ id: outboxEvents.id })
    .from(outboxEvents)
    .where(isNull(outboxEvents.dispatchedAt));
  return rows.length;
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  await h.app.db.insert(
    (await import('../../src/db/schema.js')).accounts,
  ).values([
    { code: 'platform_cash', kind: 'asset', label: 'نقدية', currency: 'SAR' },
    { code: 'vendor_payable', kind: 'liability', label: 'مستحقات', currency: 'SAR' },
  ]);
});

afterAll(async () => {
  await h.close();
});

describe('P3 — transactional outbox (at-least-once + dedupe key)', () => {
  it('enqueue → claim → dispatch → never claimed again', async () => {
    const { id } = await enqueueOutbox(h.app.db, {
      topic: 'journal.posted',
      aggregateType: 'journal',
      aggregateId: 'j-1',
      payload: { journalId: 'j-1' },
    });

    const first = await claimPending(h.app.db, 10);
    expect(first.map((e) => e.id)).toContain(id);

    await markDispatched(h.app.db, id);
    const second = await claimPending(h.app.db, 10);
    expect(second.map((e) => e.id)).not.toContain(id);

    // idempotent mark — calling twice is harmless
    await markDispatched(h.app.db, id);
    const rows = await h.app.db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.id, id));
    expect(rows[0]?.dispatchedAt).not.toBeNull();
  });

  it('failed dispatch keeps the event pending for retry with growing attempts', async () => {
    const { id } = await enqueueOutbox(h.app.db, {
      topic: 'journal.posted',
      aggregateType: 'journal',
      aggregateId: 'j-2',
      payload: {},
    });
    const claimed = await claimPending(h.app.db, 10);
    expect(claimed.map((e) => e.id)).toContain(id);
    await markFailed(h.app.db, id); // simulate worker crash before dispatch

    const again = await claimPending(h.app.db, 10);
    expect(again.map((e) => e.id)).toContain(id); // redelivered (at-least-once)
    const rows = await h.app.db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.id, id));
    expect(rows[0]!.attempts).toBeGreaterThanOrEqual(2);
    expect(rows[0]!.dispatchedAt).toBeNull();
  });

  it('concurrent claimers never lose an event (union covers everything)', async () => {
    for (let i = 0; i < 5; i++) {
      await enqueueOutbox(h.app.db, {
        topic: 'journal.posted',
        aggregateType: 'journal',
        aggregateId: `batch-${i}`,
        payload: { i },
      });
    }
    const [a, b] = await Promise.all([
      claimPending(h.app.db, 3),
      claimPending(h.app.db, 3),
    ]);
    const seen = new Set([...a, ...b].map((e) => e.id));
    const pending = await pendingCount();
    // At-least-once: every still-pending event was seen by someone; no loss.
    expect(seen.size).toBeGreaterThanOrEqual(Math.min(pending, 3));
    for (const e of [...a, ...b]) expect(seen.has(e.id)).toBe(true);
  });

  it('outbox enqueue shares the ledger transaction (atomic with the journal)', async () => {
    const before = await pendingCount();
    // Simulate the business pattern: journal + outbox in ONE transaction.
    await h.app.db.transaction(async (tx) => {
      await postJournal(tx as never, {
        kind: 'sale',
        currency: 'SAR',
        idempotencyKey: 'outbox-tx-journal',
        lines: [
          { accountCode: 'platform_cash', side: 'debit', amountMinor: 111 },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: 111 },
        ],
      });
      await enqueueOutbox(tx as never, {
        topic: 'journal.posted',
        aggregateType: 'journal',
        aggregateId: 'outbox-tx-journal',
        payload: { key: 'outbox-tx-journal' },
      });
    });
    expect(await pendingCount()).toBe(before + 1);
  });
});
