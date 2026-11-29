import { and, asc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { inboxProcessed, outboxEvents } from '../../db/schema.js';
import { conflict } from '../../shared/errors.js';
import { isUniqueViolation } from '../../server/pg-errors.js';
import type { Db } from '../../server/db.js';

/**
 * Transactional outbox with LEASE-based claims + consumer inbox dedupe.
 *
 * Delivery contract:
 *  - enqueue happens INSIDE the business transaction (same commit);
 *  - `claimPending` takes a (claimToken, leaseUntil) on pending, unexpired
 *    leases with FOR UPDATE SKIP LOCKED — a crashed worker's lease simply
 *    expires and the event is redelivered (recovery, no lost events);
 *  - `markDispatched` only succeeds for the CURRENT token (atomic, once);
 *    losing a lease returns ok:false instead of double-confirming;
 *  - redelivery is expected (at-least-once): consumers MUST record
 *    `markProcessed(eventId)` FIRST — the PK insert is the atomic effect
 *    marker; a duplicate returns 'duplicate' and the effect is skipped;
 *  - `attempts` increments on every claim (delivery tries, incl. retries).
 *    Retry policy: redelivery continues until dispatched; permanent
 *    failures are handled by the consumer (dead-letter after N attempts —
 *    N is a consumer policy, recorded honestly in docs, not invented here).
 */

export interface OutboxEvent {
  id: string;
  topic: string;
  aggregateType: string;
  aggregateId: string;
  payload: unknown;
}

export async function enqueueOutbox(
  db: Db,
  input: {
    topic: string;
    aggregateType: string;
    aggregateId: string;
    payload: unknown;
  },
): Promise<{ id: string }> {
  const [row] = await db
    .insert(outboxEvents)
    .values({
      topic: input.topic,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      payload: input.payload,
    })
    .returning({ id: outboxEvents.id });
  if (!row) throw new Error('outbox insert failed');
  return { id: row.id };
}

export interface ClaimOptions {
  /** Worker identity — becomes the claim token for dispatch confirmation. */
  token: string;
  limit?: number;
  /** Lease duration; expired leases are recoverable by other workers. */
  leaseMs?: number;
}

/** Claims pending events with a fresh lease (SKIP LOCKED). */
export async function claimPending(
  db: Db,
  options: ClaimOptions,
): Promise<OutboxEvent[]> {
  const { token, limit = 10, leaseMs = 30_000 } = options;
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(outboxEvents)
      .where(
        and(
          isNull(outboxEvents.dispatchedAt),
          or(
            isNull(outboxEvents.leaseUntil),
            lt(outboxEvents.leaseUntil, new Date()),
          ),
        ),
      )
      .orderBy(asc(outboxEvents.createdAt), asc(outboxEvents.id))
      .limit(limit)
      .for('update', { skipLocked: true });
    for (const row of rows) {
      await tx
        .update(outboxEvents)
        .set({
          attempts: sql`${outboxEvents.attempts} + 1`,
          claimToken: token,
          leaseUntil: new Date(Date.now() + leaseMs),
        })
        .where(eq(outboxEvents.id, row.id));
    }
    return rows.map((r) => ({
      id: r.id,
      topic: r.topic,
      aggregateType: r.aggregateType,
      aggregateId: r.aggregateId,
      payload: r.payload,
    }));
  });
}

export interface DispatchResult {
  ok: boolean;
  reason?: 'already_dispatched' | 'lease_lost';
}

/**
 * Atomic dispatch confirmation — only the CURRENT lease holder may mark
 * the event dispatched; a second worker holding nothing gets lease_lost.
 */
export async function markDispatched(
  db: Db,
  id: string,
  token: string,
): Promise<DispatchResult> {
  const updated = await db
    .update(outboxEvents)
    .set({
      dispatchedAt: new Date(),
      leaseUntil: null,
      claimToken: null,
    })
    .where(
      and(
        eq(outboxEvents.id, id),
        eq(outboxEvents.claimToken, token),
        isNull(outboxEvents.dispatchedAt),
      ),
    )
    .returning({ id: outboxEvents.id });
  if (updated.length > 0) return { ok: true };
  const rows = await db
    .select({ dispatchedAt: outboxEvents.dispatchedAt })
    .from(outboxEvents)
    .where(eq(outboxEvents.id, id))
    .limit(1);
  if (rows[0]?.dispatchedAt) return { ok: true, reason: 'already_dispatched' };
  return { ok: false, reason: 'lease_lost' };
}

/** Releases the lease after a failed attempt — immediate re-claimable. */
export async function markFailed(
  db: Db,
  id: string,
  token: string,
): Promise<DispatchResult> {
  const released = await db
    .update(outboxEvents)
    .set({ leaseUntil: null, claimToken: null })
    .where(
      and(
        eq(outboxEvents.id, id),
        eq(outboxEvents.claimToken, token),
        isNull(outboxEvents.dispatchedAt),
      ),
    )
    .returning({ id: outboxEvents.id });
  if (released.length > 0) return { ok: true };
  const rows = await db
    .select({ dispatchedAt: outboxEvents.dispatchedAt })
    .from(outboxEvents)
    .where(eq(outboxEvents.id, id))
    .limit(1);
  if (rows[0]?.dispatchedAt) return { ok: true, reason: 'already_dispatched' };
  return { ok: false, reason: 'lease_lost' };
}

/**
 * Atomic consumer step: inbox mark + business effect in ONE transaction.
 * A crash before commit loses BOTH (no mark without effect); a crash after
 * commit has both. Duplicates (same eventId + consumerId) skip the effect.
 * Identity includes the consumer — two consumers may each process the event
 * exactly once, independently.
 */
export async function withInbox<T>(
  db: Db,
  eventId: string,
  topic: string,
  consumerId: string,
  effect: (tx: Db) => Promise<T>,
): Promise<{ status: 'applied'; result: T } | { status: 'duplicate' }> {
  try {
    return await db.transaction(async (tx): Promise<{ status: 'applied'; result: T } | { status: 'duplicate' }> => {
      let inserted;
      try {
        inserted = await tx
          .insert(inboxProcessed)
          .values({ eventId, consumerId, topic })
          .onConflictDoNothing()
          .returning({ eventId: inboxProcessed.eventId });
      } catch (err) {
        if (isUniqueViolation(err)) return { status: 'duplicate' };
        throw err;
      }
      // RETURNING distinguishes a new claim from a conflict without a
      // second probe that could mistake another transaction's row as ours.
      if (inserted.length === 0) return { status: 'duplicate' };
      const result = await effect(tx as unknown as Db);
      return { status: 'applied', result };
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { status: 'duplicate' };
    throw err;
  }
}

/** True when this consumer already processed the event. */
export async function isProcessed(
  db: Db,
  eventId: string,
  consumerId: string,
): Promise<boolean> {
  const rows = await db
    .select({ eventId: inboxProcessed.eventId })
    .from(inboxProcessed)
    .where(
      and(
        eq(inboxProcessed.eventId, eventId),
        eq(inboxProcessed.consumerId, consumerId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}



void conflict;
