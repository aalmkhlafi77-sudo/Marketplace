import type { FastifyInstance } from 'fastify';
import { and, asc, count, desc, eq, inArray, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import { cities, stores } from '../../../db/schema.mysql.js';
import { notFound } from '../../../shared/errors.js';
import { storeVisiblePublicly } from '../store-state.js';
import { parse } from '../../../shared/validate.js';
import { containsLike } from '../../../server/mysql-search.js';
import {
  getPubliclyBlockedStoreIds,
  isStoreBlockedBySubscription,
} from '../../subscriptions/lifecycle.js';

const publicStoreListSchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  city: z.string().min(1).max(60).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Public read models: stores (visibility per DEC-16 states) and cities. */
export function registerPublicStoreRoutes(app: FastifyInstance): void {
  app.get('/stores', async (req) => {
    const query = parse(publicStoreListSchema, req.query);
    const blockedStoreIds = await getPubliclyBlockedStoreIds(app.db);
    const conditions = [inArray(stores.status, ['approved', 'selling_enabled', 'on_hold'])];
    if (blockedStoreIds.size > 0) {
      conditions.push(notInArray(stores.id, [...blockedStoreIds]));
    }
    if (query.q) {
      conditions.push(containsLike(stores.name, query.q));
    }
    if (query.city) conditions.push(eq(cities.slug, query.city));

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

    return {
      stores: rows.map(({ store, cityName, citySlug }) => ({
        id: store.id,
        name: store.name,
        slug: store.slug,
        description: store.description,
        logoPath: store.logoPath,
        coverPath: store.coverPath,
        status: store.status,
        city: cityName ? { name: cityName, slug: citySlug } : null,
      })),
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
    return {
      store: {
        id: row.store.id,
        name: row.store.name,
        slug: row.store.slug,
        description: row.store.description,
        logoPath: row.store.logoPath,
        coverPath: row.store.coverPath,
        status: row.store.status,
        contactChannels: row.store.contactChannels,
        city: row.cityName
          ? { name: row.cityName, slug: row.citySlug }
          : null,
      },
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
