import type { FastifyInstance } from 'fastify';
import { asc, eq } from 'drizzle-orm';
import { brands, catalogAttributes, categories, cities } from '../../../db/schema.mysql.js';

/** Public catalog read models used by browse UI (full search lands in P2d). */
export function registerPublicCatalogRoutes(app: FastifyInstance): void {
  app.get('/brands', async () => {
    const rows = await app.db.select().from(brands).orderBy(asc(brands.name));
    return { brands: rows.map((brand) => ({ id: brand.id, name: brand.name, slug: brand.slug, logoPath: brand.logoPath })) };
  });

  app.get('/attributes', async () => {
    const rows = await app.db.select().from(catalogAttributes).orderBy(asc(catalogAttributes.name));
    return { attributes: rows.map(({ id, name, slug, valueType, options }) => ({ id, name, slug, valueType, options })) };
  });

  app.get('/categories', async () => {
    const rows = await app.db
      .select()
      .from(categories)
      .orderBy(asc(categories.position), asc(categories.name));
    return {
      categories: rows.map((c) => ({
        id: c.id,
        parentId: c.parentId,
        name: c.name,
        slug: c.slug,
        icon: c.icon,
        imagePath: c.imagePath,
        position: c.position,
      })),
    };
  });

  app.get('/categories/:slug', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const rows = await app.db
      .select()
      .from(categories)
      .where(eq(categories.slug, slug))
      .limit(1);
    const row = rows[0];
    if (!row) {
      reply.code(404);
      return { error: { code: 'CATEGORY_NOT_FOUND', message: 'not found' } };
    }
    return { category: { id: row.id, name: row.name, slug: row.slug } };
  });

  // City lookup reused by browse filters (id ↔ slug).
  app.get('/cities/by-slug/:slug', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const rows = await app.db.select().from(cities).where(eq(cities.slug, slug)).limit(1);
    const row = rows[0];
    if (!row) {
      reply.code(404);
      return { error: { code: 'CITY_NOT_FOUND', message: 'not found' } };
    }
    return { city: { id: row.id, name: row.name, slug: row.slug } };
  });
}
