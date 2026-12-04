import type { FastifyInstance } from 'fastify';
import { and, asc, count, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { cities, products, stores } from '../../../db/schema.mysql.js';
import { notFound } from '../../../shared/errors.js';
import { storeVisiblePublicly } from '../store-state.js';
import { parse } from '../../../shared/validate.js';
import { containsLike } from '../../../server/mysql-search.js';
import {
  getPubliclyBlockedStoreIds,
  isStoreBlockedBySubscription,
} from '../../subscriptions/lifecycle.js';
import { getStoreRatingSummaries } from '../../catalog/review-stats.js';
import { applyPublicStoreVisibility, getVisibilityPolicy, publicStoreFieldCondition, resolveEffectiveVisibility } from '../visibility-policy.js';

const publicStoreListSchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  city: z.string().min(1).max(60).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  offset: z.coerce.number().int().min(0).default(0),
});

async function getPublishedProductCounts(db: FastifyInstance['db'], storeIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (storeIds.length === 0) return result;
  const rows = await db
    .select({ storeId: products.storeId })
    .from(products)
    .where(
      and(
        inArray(products.storeId, storeIds),
        eq(products.editorialStatus, 'published'),
        sql`${products.availabilityState} <> 'unavailable_hidden'`,
      ),
    );
  for (const row of rows) {
    result.set(row.storeId, (result.get(row.storeId) ?? 0) + 1);
  }
  return result;
}

/** Public read models: stores (visibility per DEC-16 states + R08 privacy policy) and cities. */
export function registerPublicStoreRoutes(app: FastifyInstance): void {
  app.get('/stores', async (req) => {
    const query = parse(publicStoreListSchema, req.query);
    const blockedStoreIds = await getPubliclyBlockedStoreIds(app.db);
    const policy = await getVisibilityPolicy(app.db);
    const conditions = [inArray(stores.status, ['approved', 'selling_enabled', 'on_hold'])];
    if (blockedStoreIds.size > 0) {
      conditions.push(notInArray(stores.id, [...blockedStoreIds]));
    }
    if (query.q) {
      conditions.push(containsLike(stores.name, query.q), publicStoreFieldCondition(policy, 'name'));
    }
    if (query.city) conditions.push(eq(cities.slug, query.city), publicStoreFieldCondition(policy, 'city'));

    const totalRows = await app.db
      .select({ total: count() })
      .from(stores)
      .leftJoin(cities, eq(stores.cityId, cities.id))
      .where(and(...conditions));
    const rows = await app.db
      .select({ store: stores, cityName: cities.name, citySlug: cities.slug })
      .from(stores)
      .leftJoin(cities, eq(stores.cityId, cities.id))
      .where(and(...conditions))
      .orderBy(desc(stores.createdAt), asc(stores.name), asc(stores.slug))
      .limit(query.limit)
      .offset(query.offset);

    const storeIds = rows.map((r) => r.store.id);
    const [ratingMap, productCountMap] = await Promise.all([
      getStoreRatingSummaries(app.db, storeIds),
      getPublishedProductCounts(app.db, storeIds),
    ]);

    return {
      stores: rows.map(({ store, cityName, citySlug }) => {
        const rating = ratingMap.get(store.id);
        return applyPublicStoreVisibility({
          store,
          city: cityName && citySlug ? { name: cityName, slug: citySlug } : null,
          productCount: productCountMap.get(store.id) ?? 0,
          ratingAvg: rating?.avg ?? null,
          ratingCount: rating?.count ?? 0,
          policy,
        });
      }),
      total: totalRows[0]?.total ?? 0,
      limit: query.limit,
      offset: query.offset,
    };
  });

  app.get('/stores/:slug', async (req) => {
    const { slug } = req.params as { slug: string };
    const rows = await app.db
      .select({
        store: stores,
        cityName: cities.name,
        citySlug: cities.slug,
      })
      .from(stores)
      .leftJoin(cities, eq(stores.cityId, cities.id))
      .where(eq(stores.slug, slug))
      .limit(1);
    const row = rows[0];
    if (
      !row ||
      !storeVisiblePublicly(row.store.status) ||
      (await isStoreBlockedBySubscription(app.db, row.store.id))
    ) {
      throw notFound('STORE_NOT_FOUND', 'store not found');
    }
    const [policy, ratingMap, productCountMap] = await Promise.all([
      getVisibilityPolicy(app.db),
      getStoreRatingSummaries(app.db, [row.store.id]),
      getPublishedProductCounts(app.db, [row.store.id]),
    ]);
    if (!resolveEffectiveVisibility(policy, row.store.publicVisibilityJson).slug) {
      throw notFound('STORE_NOT_FOUND', 'store not found');
    }
    const rating = ratingMap.get(row.store.id);
    return {
      store: applyPublicStoreVisibility({
        store: row.store,
        city: row.cityName && row.citySlug ? { name: row.cityName, slug: row.citySlug } : null,
        productCount: productCountMap.get(row.store.id) ?? 0,
        ratingAvg: rating?.avg ?? null,
        ratingCount: rating?.count ?? 0,
        policy,
      }),
    };
  });

  app.get('/cities', async () => {
    const rows = await app.db
      .select()
      .from(cities)
      .where(eq(cities.isActive, true))
      .orderBy(asc(cities.position), asc(cities.name));
    return {
      cities: rows.map((c) => ({ id: c.id, slug: c.slug, name: c.name })),
    };
  });
}
