import { and, eq, lt, sql } from 'drizzle-orm';
import type { Db } from '../../server/db.js';
import { messageRateLimits } from '../../db/schema.mysql.js';
import { AppError } from '../../shared/errors.js';

const WINDOWS: Record<string, { ms: number; max: number }> = {
  thread: { ms: 60 * 60_000, max: 10 },
  message: { ms: 60_000, max: 30 },
  attachment: { ms: 60 * 60_000, max: 10 },
  report: { ms: 60 * 60_000, max: 5 },
};

/** A DB upsert is the cross-process authority; rejected attempts still consume the bucket. */
export async function enforceMessageRateLimit(db: Db, actorUserId: string, action: keyof typeof WINDOWS): Promise<void> {
  const rule = WINDOWS[action];
  if (!rule) throw new Error(`unknown messaging rate-limit action: ${action}`);
  const nowMs = Date.now();
  const windowStart = new Date(Math.floor(nowMs / rule.ms) * rule.ms);
  const updatedAt = new Date(nowMs);
  await db.insert(messageRateLimits).values({ actorUserId, action, windowStart, hits: 1, updatedAt })
    .onDuplicateKeyUpdate({ set: { hits: sql`${messageRateLimits.hits} + 1`, updatedAt } });
  const rows = await db.select({ hits: messageRateLimits.hits }).from(messageRateLimits)
    .where(and(eq(messageRateLimits.actorUserId, actorUserId), eq(messageRateLimits.action, action), eq(messageRateLimits.windowStart, windowStart))).limit(1);
  if ((rows[0]?.hits ?? 0) > rule.max) {
    throw new AppError(429, 'MESSAGE_RATE_LIMITED', 'تم تجاوز الحد المؤقت لهذه العملية. انتظر قليلاً ثم أعد المحاولة.');
  }
  // Opportunistically prune old counter buckets; no scheduler or worker is required.
  await db.delete(messageRateLimits).where(lt(messageRateLimits.updatedAt, new Date(nowMs - 48 * 60 * 60_000)));
}
