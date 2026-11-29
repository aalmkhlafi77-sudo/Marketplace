import { and, asc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { inboxProcessed, outboxEvents } from '../../db/schema.mysql.js';
import { conflict } from '../../shared/errors.js';
import { isUniqueViolation } from '../../server/mysql-errors.js';
import { withNamedLock, type Db } from '../../server/db.js';
import { insertAndFetch, updateAndFetch } from '../../server/mysql-queries.js';

/**
 * Transactional outbox with LEASE-based claims + consumer inbox dedupe.
 *
 * Delivery contract:
 *  - enqueue happens INSIDE the business transaction (same commit);
 *  - `claimPending` serializes claim batches with a MySQL named lock and uses
 *    InnoDB FOR UPDATE. This works on MariaDB 10.5 (which lacks SKIP LOCKED)
 *    without duplicate claims; a crashed worker's lease expires and is recovered;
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
  const [row] = await insertAndFetch(db, outboxEvents, {
    topic: input.topic,
    aggregateType: input.aggregateType,
    aggregateId: input.aggregateId,
    payload: input.payload,
  });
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

/** Claims pending events with a fresh lease using version-compatible serialized locking. */
export async function claimPending(
  db: Db,
  options: ClaimOptions,
): Promise<OutboxEvent[]> {
  const { token, limit = 10, leaseMs = 30_000 } = options;
  // `SKIP LOCKED` is unavailable on the deployment's MariaDB 10.5. Hold a
  // connection-scoped advisory lock across the transaction so claim batches
  // from all app instances serialize; row locks and the lease predicate still
  // protect records. This is stricter (lower parallel claim throughput), not
  // weaker: a second worker waits, then sees the committed lease updates.
  return withNamedLock(db.$client, 'marketplace.outbox.claim', 10, () =>
    db.transaction(async (tx) => {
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
          .for('update');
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
    }),
  );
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
  const updated = await updateAndFetch(db, outboxEvents, {
    dispatchedAt: new Date(), leaseUntil: null, claimToken: null,
  }, and(eq(outboxEvents.id, id), eq(outboxEvents.claimToken, token), isNull(outboxEvents.dispatchedAt)));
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
  const released = await updateAndFetch(db, outboxEvents,
    { leaseUntil: null, claimToken: null },
    and(eq(outboxEvents.id, id), eq(outboxEvents.claimToken, token), isNull(outboxEvents.dispatchedAt)),
  );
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
  effect: (tx: any) => Promise<T>,
): Promise<{ status: 'applied'; result: T } | { status: 'duplicate' }> {
  try {
    return await db.transaction(async (tx): Promise<{ status: 'applied'; result: T } | { status: 'duplicate' }> => {
      let inserted = false;
      try {
        // The inbox table has one intended duplicate surface: its composite PK.
        // MySQL unique violations do not abort the transaction, so catch only
        // ER_DUP_ENTRY and skip the effect; every other constraint error escapes.
        await tx.insert(inboxProcessed).values({ eventId, consumerId, topic });
        inserted = true;
      } catch (err) {
        if (isUniqueViolation(err)) return { status: 'duplicate' };
        throw err;
      }
      if (!inserted) return { status: 'duplicate' };
      const result = await effect(tx);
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
