import type { FastifyInstance } from 'fastify';
import { and, asc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { brands, catalogAttributes, categories, categoryAttributes, cities, measurementUnits, productAttributeValues, products, stores, variants, variantAttributeValues } from '../../../db/schema.mysql.js';
import { getPubliclyBlockedStoreIds } from '../../subscriptions/lifecycle.js';

/** Public catalog read models used by browse UI (full search lands in P2d). */
export function registerPublicCatalogRoutes(app: FastifyInstance): void {
  app.get('/facets', async (req) => {
    const { category } = req.query as { category?: string };
    const conditions = [eq(products.editorialStatus, 'published'), sql`${products.availabilityState} <> 'unavailable_hidden'`, inArray(stores.status, ['approved', 'selling_enabled', 'on_hold'])];
    const blockedStoreIds = await getPubliclyBlockedStoreIds(app.db);
    if (blockedStoreIds.size > 0) {
      conditions.push(notInArray(stores.id, [...blockedStoreIds]));
    }
    let attributeScopeIds: string[] = [];
    if (category) {
      const selected = await app.db.select({ id: categories.id }).from(categories).where(eq(categories.slug, category)).limit(1);
      if (!selected[0]) return { colors: [], sizes: [], attributes: {} };
      const descendantResult = await app.db.execute(sql`WITH RECURSIVE category_descendants(id) AS (SELECT id FROM categories WHERE id = ${selected[0].id} UNION SELECT child.id FROM categories AS child INNER JOIN category_descendants AS parent ON child.parent_id = parent.id) SELECT id FROM category_descendants`);
      const [descendantRows] = descendantResult as unknown as [Array<{ id: string }>, unknown];
      conditions.push(inArray(products.categoryId, descendantRows.map((row) => row.id)));
      const ancestryResult = await app.db.execute(sql`WITH RECURSIVE category_ancestry(id, parent_id) AS (SELECT id, parent_id FROM categories WHERE id = ${selected[0].id} UNION ALL SELECT parent.id, parent.parent_id FROM categories AS parent INNER JOIN category_ancestry AS child ON parent.id = child.parent_id) SELECT id FROM category_ancestry`);
      const [ancestryRows] = ancestryResult as unknown as [Array<{ id: string }>, unknown];
      attributeScopeIds = ancestryRows.map((row) => row.id);
    }
    const [variantColorRows, variantSizeRows, attributeColorRows, attributeSizeRows, perVariantColorRows, perVariantSizeRows] = await Promise.all([
      app.db.selectDistinct({ value: variants.color }).from(variants).innerJoin(products, eq(variants.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions)).orderBy(asc(variants.color)),
      app.db.selectDistinct({ value: variants.size }).from(variants).innerJoin(products, eq(variants.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions)).orderBy(asc(variants.size)),
      app.db.selectDistinct({ value: productAttributeValues.value }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).innerJoin(products, eq(productAttributeValues.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions, eq(catalogAttributes.slug, 'color'), eq(catalogAttributes.useInVariants, true))).orderBy(asc(productAttributeValues.value)),
      app.db.selectDistinct({ value: productAttributeValues.value }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).innerJoin(products, eq(productAttributeValues.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions, eq(catalogAttributes.slug, 'size'), eq(catalogAttributes.useInVariants, true))).orderBy(asc(productAttributeValues.value)),
      app.db.selectDistinct({ value: variantAttributeValues.value }).from(variantAttributeValues).innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id)).innerJoin(variants, eq(variantAttributeValues.variantId, variants.id)).innerJoin(products, eq(variants.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions, eq(catalogAttributes.slug, 'color'), eq(catalogAttributes.useInVariants, true))).orderBy(asc(variantAttributeValues.value)),
      app.db.selectDistinct({ value: variantAttributeValues.value }).from(variantAttributeValues).innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id)).innerJoin(variants, eq(variantAttributeValues.variantId, variants.id)).innerJoin(products, eq(variants.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions, eq(catalogAttributes.slug, 'size'), eq(catalogAttributes.useInVariants, true))).orderBy(asc(variantAttributeValues.value)),
    ]);
    const [productAttributeFacets, variantAttributeFacets] = await Promise.all([
      app.db.select({ attributeId: catalogAttributes.id, slug: catalogAttributes.slug, value: productAttributeValues.value }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).innerJoin(products, eq(productAttributeValues.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions, eq(catalogAttributes.useInFilters, true))).orderBy(asc(catalogAttributes.name), asc(productAttributeValues.value)),
      app.db.select({ attributeId: catalogAttributes.id, slug: catalogAttributes.slug, value: variantAttributeValues.value }).from(variantAttributeValues).innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id)).innerJoin(variants, eq(variantAttributeValues.variantId, variants.id)).innerJoin(products, eq(variants.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(...conditions, eq(catalogAttributes.useInFilters, true))).orderBy(asc(catalogAttributes.name), asc(variantAttributeValues.value)),
    ]);
    const allAttributeFacetRows = [...productAttributeFacets, ...variantAttributeFacets];
    const attributeIds = [...new Set(allAttributeFacetRows.map((row) => row.attributeId))];
    const categoryMappings = attributeIds.length ? await app.db.select().from(categoryAttributes).where(inArray(categoryAttributes.attributeId, attributeIds)) : [];
    const attributeFacets = new Map<string, Set<string>>();
    for (const item of allAttributeFacetRows) {
      const assignedCategories = categoryMappings.filter((mapping) => mapping.attributeId === item.attributeId);
      if (assignedCategories.length && !assignedCategories.some((mapping) => attributeScopeIds.includes(mapping.categoryId))) continue;
      const values = attributeFacets.get(item.slug) ?? new Set<string>();
      values.add(item.value);
      attributeFacets.set(item.slug, values);
    }
    return {
      colors: [...new Set([...variantColorRows, ...attributeColorRows, ...perVariantColorRows].map((row) => row.value).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b)),
      sizes: [...new Set([...variantSizeRows, ...attributeSizeRows, ...perVariantSizeRows].map((row) => row.value).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b)),
      attributes: Object.fromEntries([...attributeFacets].map(([slug, values]) => [slug, [...values].sort((a, b) => a.localeCompare(b)).slice(0, 100)])),
    };
  });

  app.get('/brands', async () => {
    const rows = await app.db.select().from(brands).orderBy(asc(brands.name));
    return { brands: rows.map((brand) => ({ id: brand.id, name: brand.name, slug: brand.slug, logoPath: brand.logoPath })) };
  });

  app.get('/units', async () => {
    const rows = await app.db.select().from(measurementUnits).orderBy(asc(measurementUnits.name));
    return { units: rows.map((unit) => ({ id: unit.id, name: unit.name, symbol: unit.symbol })) };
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
    } else {
      const categoryMappings = await app.db.select({ attributeId: categoryAttributes.attributeId }).from(categoryAttributes);
      const categoryScopedIds = new Set(categoryMappings.map((item) => item.attributeId));
      rows = rows.filter((attribute) => !categoryScopedIds.has(attribute.id));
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

  app.get('/cities/by-id/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const [city] = await app.db.select({ id: cities.id, name: cities.name, slug: cities.slug, isActive: cities.isActive }).from(cities).where(eq(cities.id, id)).limit(1);
    if (!city) { reply.code(404); return { error: { code: 'CITY_NOT_FOUND', message: 'not found' } }; }
    return { city };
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
