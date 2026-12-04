import { and, eq, inArray } from 'drizzle-orm';
import { reviews } from '../../db/schema.mysql.js';
import type { Db } from '../../server/db.js';

export interface RatingSummary {
  avg: number | null;
  count: number;
  breakdown: Record<1 | 2 | 3 | 4 | 5, number>;
}

export function emptyRatingSummary(): RatingSummary {
  return {
    avg: null,
    count: 0,
    breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  };
}

export function summarizeRatings(ratings: number[]): RatingSummary {
  if (ratings.length === 0) return emptyRatingSummary();
  const breakdown: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const r of ratings) {
    const score = Math.max(1, Math.min(5, Math.round(r))) as 1 | 2 | 3 | 4 | 5;
    breakdown[score] += 1;
    sum += r;
  }
  const avg = Math.round((sum / ratings.length) * 10) / 10;
  return { avg, count: ratings.length, breakdown };
}

export async function getProductRatingSummaries(
  db: Db,
  productIds: string[],
): Promise<Map<string, RatingSummary>> {
  const result = new Map<string, RatingSummary>();
  if (productIds.length === 0) return result;
  const rows = await db
    .select({ productId: reviews.productId, rating: reviews.rating })
    .from(reviews)
    .where(
      and(
        eq(reviews.targetType, 'product'),
        eq(reviews.moderationStatus, 'visible'),
        inArray(reviews.productId, productIds),
      ),
    );
  const grouped = new Map<string, number[]>();
  for (const row of rows) {
    if (!row.productId) continue;
    const list = grouped.get(row.productId) ?? [];
    list.push(row.rating);
    grouped.set(row.productId, list);
  }
  for (const pid of productIds) {
    result.set(pid, summarizeRatings(grouped.get(pid) ?? []));
  }
  return result;
}

export async function getStoreRatingSummaries(
  db: Db,
  storeIds: string[],
): Promise<Map<string, RatingSummary>> {
  const result = new Map<string, RatingSummary>();
  if (storeIds.length === 0) return result;
  const rows = await db
    .select({ storeId: reviews.storeId, rating: reviews.rating })
    .from(reviews)
    .where(
      and(
        eq(reviews.targetType, 'store'),
        eq(reviews.moderationStatus, 'visible'),
        inArray(reviews.storeId, storeIds),
      ),
    );
  const grouped = new Map<string, number[]>();
  for (const row of rows) {
    if (!row.storeId) continue;
    const list = grouped.get(row.storeId) ?? [];
    list.push(row.rating);
    grouped.set(row.storeId, list);
  }
  for (const sid of storeIds) {
    result.set(sid, summarizeRatings(grouped.get(sid) ?? []));
  }
  return result;
}
