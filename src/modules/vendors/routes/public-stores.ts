import type { FastifyInstance } from 'fastify';
import { asc, eq } from 'drizzle-orm';
import { cities, stores } from '../../../db/schema.js';
import { notFound } from '../../../shared/errors.js';
import { storeVisiblePublicly } from '../store-state.js';

/** Public read models: stores (visibility per DEC-16 states) and cities. */
export function registerPublicStoreRoutes(app: FastifyInstance): void {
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
    if (!row || !storeVisiblePublicly(row.store.status)) {
      throw notFound('STORE_NOT_FOUND', 'store not found');
    }
    return {
      store: {
        name: row.store.name,
        slug: row.store.slug,
        description: row.store.description,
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
      .orderBy(asc(cities.position), asc(cities.name));
    return {
      cities: rows.map((c) => ({ id: c.id, slug: c.slug, name: c.name })),
    };
  });
}
