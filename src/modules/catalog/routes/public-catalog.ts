import type { FastifyInstance } from 'fastify';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { brands, catalogAttributes, categories, categoryAttributes, cities, productAttributeValues, products, stores, variants } from '../../../db/schema.mysql.js';

/** Public catalog read models used by browse UI (full search lands in P2d). */
export function registerPublicCatalogRoutes(app: FastifyInstance): void {
  app.get('/facets', async (req) => {
    const { category } = req.query as { category?: string };
    const conditions = [eq(products.editorialStatus, 'published'), eq(products.availabilityState, 'available'), inArray(stores.status, ['approved', 'selling_enabled', 'on_hold'])];
    if (category) {
      const selected = await app.db.select({ id: categories.id }).from(categories).where(eq(categories.slug, category)).limit(1);
      if (!selected[0]) return { colors: [], sizes: [] };
      const descendantResult = await app.db.execute(sql`WITH RECURSIVE category_descendants(id) AS (SELECT id FROM categories WHERE id = ${selected[0].id} UNION SELECT child.id FROM categories AS child INNER JOIN category_descendants AS parent ON child.parent_id = parent.id) SELECT id FROM category_descendants`);
      const [descendantRows] = descendantResult as unknown as [Array<{ id: string }>, unknown];
      conditions.push(inArray(products.categoryId, descendantRows.map((row) => row.id)));
    }
    const [variantColorRows, variantSizeRows, attributeColorRows, attributeSizeRows] = await Promise.all([
      app.db.selectDistinct({ value: variants.color }).from(variants).innerJoin(products, eq(variants.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions)).orderBy(asc(variants.color)),
      app.db.selectDistinct({ value: variants.size }).from(variants).innerJoin(products, eq(variants.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions)).orderBy(asc(variants.size)),
      app.db.selectDistinct({ value: productAttributeValues.value }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).innerJoin(products, eq(productAttributeValues.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions, eq(catalogAttributes.slug, 'color'), eq(catalogAttributes.useInVariants, true))).orderBy(asc(productAttributeValues.value)),
      app.db.selectDistinct({ value: productAttributeValues.value }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).innerJoin(products, eq(productAttributeValues.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions, eq(catalogAttributes.slug, 'size'), eq(catalogAttributes.useInVariants, true))).orderBy(asc(productAttributeValues.value)),
    ]);
    return {
      colors: [...new Set([...variantColorRows, ...attributeColorRows].map((row) => row.value).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b)),
      sizes: [...new Set([...variantSizeRows, ...attributeSizeRows].map((row) => row.value).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b)),
    };
  });

  app.get('/brands', async () => {
    const rows = await app.db.select().from(brands).orderBy(asc(brands.name));
    return { brands: rows.map((brand) => ({ id: brand.id, name: brand.name, slug: brand.slug, logoPath: brand.logoPath })) };
  });

  app.get('/attributes', async (req) => {
    const { category } = req.query as { category?: string };
    let rows = await app.db.select().from(catalogAttributes).where(eq(catalogAttributes.useInFilters, true)).orderBy(asc(catalogAttributes.name));
    if (category) {
      const categoryRow = await app.db.select({ id: categories.id }).from(categories).where(eq(categories.slug, category)).limit(1);
      if (!categoryRow[0]) return { attributes: [] };
      const ancestryResult = await app.db.execute(sql`WITH RECURSIVE category_ancestry(id, parent_id) AS (SELECT id, parent_id FROM categories WHERE id = ${categoryRow[0].id} UNION ALL SELECT parent.id, parent.parent_id FROM categories AS parent INNER JOIN category_ancestry AS child ON parent.id = child.parent_id) SELECT id FROM category_ancestry`);
      const [ancestryRows] = ancestryResult as unknown as [Array<{ id: string }>, unknown];
      const scopeIds = ancestryRows.map((row) => row.id);
      const assigned = await app.db.select({ attributeId: categoryAttributes.attributeId }).from(categoryAttributes).where(inArray(categoryAttributes.categoryId, scopeIds));
      const allMappings = await app.db.select({ attributeId: categoryAttributes.attributeId }).from(categoryAttributes);
      const assignedIds = new Set(assigned.map((item) => item.attributeId));
      const categoryScopedIds = new Set(allMappings.map((item) => item.attributeId));
      rows = rows.filter((attribute) => !categoryScopedIds.has(attribute.id) || assignedIds.has(attribute.id));
    }
    const mappings = rows.length ? await app.db.select().from(categoryAttributes).where(inArray(categoryAttributes.attributeId, rows.map((row) => row.id))) : [];
    return { attributes: rows.map((attribute) => ({ ...attribute, categoryIds: mappings.filter((mapping) => mapping.attributeId === attribute.id).map((mapping) => mapping.categoryId) })) };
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
