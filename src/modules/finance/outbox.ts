import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { outboxEvents } from '../../db/schema.js';
import type { Db } from '../../server/db.js';

/**
 * Transactional outbox — at-least-once delivery.
 *
 * Enqueue happens INSIDE the business transaction (same commit). Dispatch
 * claims pending rows with FOR UPDATE SKIP LOCKED so concurrent workers
 * never block each other. A row stays pending until `markDispatched`
 * succeeds — crashes and failed dispatches simply retry (at-least-once).
 * Consumers MUST dedupe by event `id` (and order by aggregate when they
 * care about sequence).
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

/** Claims up to `limit` pending events, bumping `attempts` (SKIP LOCKED). */
export async function claimPending(db: Db, limit = 10): Promise<OutboxEvent[]> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(outboxEvents)
      .where(isNull(outboxEvents.dispatchedAt))
      .orderBy(asc(outboxEvents.createdAt), asc(outboxEvents.id))
      .limit(limit)
      .for('update', { skipLocked: true });
    for (const row of rows) {
      await tx
        .update(outboxEvents)
        .set({ attempts: sql`${outboxEvents.attempts} + 1` })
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

/** Marks an event dispatched — idempotent (safe to call twice). */
export async function markDispatched(db: Db, id: string): Promise<void> {
  await db
    .update(outboxEvents)
    .set({ dispatchedAt: new Date() })
    .where(and(eq(outboxEvents.id, id), isNull(outboxEvents.dispatchedAt)));
}

/** Explicit failure bookkeeping — leaves the row pending for retry. */
export async function markFailed(db: Db, id: string): Promise<void> {
  await db
    .update(outboxEvents)
    .set({ attempts: sql`${outboxEvents.attempts} + 1` })
    .where(eq(outboxEvents.id, id));
}
