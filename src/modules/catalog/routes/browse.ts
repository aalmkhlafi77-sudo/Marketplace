import type { FastifyInstance } from 'fastify';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  lte,
  not,
  notInArray,
  or,
  gte,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import {
  categories,
  categoryAttributes,
  brands,
  catalogAttributes,
  cities,
  measurementUnits,
  productAttributeValues,
  productImages,
  products,
  stores,
  variants,
  variantAttributeValues,
} from '../../../db/schema.mysql.js';
import { notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { getProfile } from '../../core/profile-read.js';
import { storeVisiblePublicly } from '../../vendors/store-state.js';
import { containsLike } from '../../../server/mysql-search.js';
import { getPubliclyBlockedStoreIds, isStoreBlockedBySubscription } from '../../subscriptions/lifecycle.js';
import { getProductRatingSummaries, getStoreRatingSummaries } from '../review-stats.js';
import {
  filterChannelsByVisibility,
  getVisibilityPolicy,
  resolveEffectiveVisibility,
  sanitizeExternalUrl,
  sanitizeStoreSocialLinks,
  publicStoreFieldCondition,
} from '../../vendors/visibility-policy.js';

const listQuerySchema = z.object({
  q: z.string().min(1).max(120).optional(),
  category: z.string().min(1).max(60).optional(),
  brand: z.string().min(1).max(60).optional(),
  attribute: z.preprocess((value) => value === undefined ? [] : Array.isArray(value) ? value : [value], z.array(z.string().min(3).max(140)).max(50)).default([]),
  city: z.string().min(1).max(60).optional(),
  color: z.preprocess((value) => value === undefined ? [] : Array.isArray(value) ? value : [value], z.array(z.string().min(1).max(60)).max(30)).default([]),
  size: z.preprocess((value) => value === undefined ? [] : Array.isArray(value) ? value : [value], z.array(z.string().min(1).max(60)).max(30)).default([]),
  priceMin: z.coerce.number().int().min(0).optional(),
  priceMax: z.coerce.number().int().min(0).optional(),
  store: z.string().min(1).max(60).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  state: z.enum(['available', 'coming_soon']).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

type ListQuery = z.infer<typeof listQuerySchema>;

const PUBLIC_STORE_STATES = ['approved', 'selling_enabled', 'on_hold'];

/** Shared eligibility: published + visible store + not hidden-from-catalog. */
function baseConditions() {
  return [
    eq(products.editorialStatus, 'published'),
    inArray(stores.status, PUBLIC_STORE_STATES),
    sql`${products.availabilityState} <> 'unavailable_hidden'`,
  ];
}

async function buildFilters(app: FastifyInstance, query: ListQuery) {
  const conds = baseConditions();
  const blockedStoreIds = await getPubliclyBlockedStoreIds(app.db);
  if (blockedStoreIds.size > 0) {
    conds.push(notInArray(products.storeId, [...blockedStoreIds]));
  }

  if (query.q) {
    conds.push(or(
      containsLike(products.title, query.q),
      containsLike(products.description, query.q),
      exists(app.db.select({ one: sql`1` }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).where(and(
        eq(productAttributeValues.productId, products.id), or(eq(catalogAttributes.showOnProduct, true), eq(catalogAttributes.useInFilters, true)), containsLike(productAttributeValues.value, query.q),
      ))),
      exists(app.db.select({ one: sql`1` }).from(variants).where(and(
        eq(variants.productId, products.id), or(containsLike(variants.color, query.q), containsLike(variants.size, query.q)),
      ))),
      exists(app.db.select({ one: sql`1` }).from(variantAttributeValues).innerJoin(variants, eq(variantAttributeValues.variantId, variants.id)).innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id)).where(and(
        eq(variants.productId, products.id), or(eq(catalogAttributes.showOnProduct, true), eq(catalogAttributes.useInFilters, true)), containsLike(variantAttributeValues.value, query.q),
      ))),
    )!);
  }
  if (query.category) {
    const rows = await app.db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, query.category))
      .limit(1);
    if (rows[0]) {
      // Declared browse policy: selecting a category includes all descendants.
      // UNION (not UNION ALL) also prevents malformed legacy cycles from looping.
      const descendants = await app.db.execute(sql`
        WITH RECURSIVE descendant_ids(id) AS (
          SELECT CAST(${rows[0].id} AS CHAR(36))
          UNION
          SELECT child.id
          FROM categories AS child
          INNER JOIN descendant_ids AS parent ON child.parent_id = parent.id
        )
        SELECT id FROM descendant_ids
      `);
      const [descendantRows] = descendants as unknown as [Array<{ id: string }>, unknown];
      const descendantIds = descendantRows.map((row) => row.id);
      conds.push(descendantIds.length ? inArray(products.categoryId, descendantIds) : sql`FALSE`);
    } else {
      conds.push(sql`FALSE`); // unknown category slug → honest empty result
    }
  }
  if (query.brand) {
    const rows = await app.db.select({ id: brands.id }).from(brands).where(eq(brands.slug, query.brand)).limit(1);
    if (rows[0]) conds.push(eq(products.brandId, rows[0].id));
    else conds.push(sql`FALSE`);
  }
  const attributeGroups = new Map<string, string[]>();
  for (const filter of query.attribute) {
    const splitAt = filter.indexOf(':');
    const attributeSlug = splitAt > 0 ? filter.slice(0, splitAt) : '';
    const attributeValue = splitAt > 0 ? filter.slice(splitAt + 1) : '';
    if (!attributeSlug || !attributeValue) { conds.push(sql`FALSE`); continue; }
    const values = attributeGroups.get(attributeSlug) ?? [];
    if (!values.includes(attributeValue)) values.push(attributeValue);
    attributeGroups.set(attributeSlug, values);
  }
  let filterCategoryScopeIds: string[] = [];
  if (query.category) {
    const selectedCategory = await app.db.select({ id: categories.id }).from(categories).where(eq(categories.slug, query.category)).limit(1);
    if (selectedCategory[0]) {
      const ancestry = await app.db.execute(sql`WITH RECURSIVE category_ancestry(id, parent_id) AS (SELECT id, parent_id FROM categories WHERE id = ${selectedCategory[0].id} UNION ALL SELECT parent.id, parent.parent_id FROM categories AS parent INNER JOIN category_ancestry AS child ON parent.id = child.parent_id) SELECT id FROM category_ancestry`);
      const [ancestryRows] = ancestry as unknown as [Array<{ id: string }>, unknown];
      filterCategoryScopeIds = ancestryRows.map((row) => row.id);
    }
  }
  const productAttributeMatches = [];
  const variantAttributePresence = [];
  const sameVariantAttributeMatches = [];
  for (const [attributeSlug, values] of attributeGroups) {
    const categoryEligibility = filterCategoryScopeIds.length
      ? exists(app.db.select({ one: sql`1` }).from(categoryAttributes).where(and(eq(categoryAttributes.attributeId, catalogAttributes.id), inArray(categoryAttributes.categoryId, filterCategoryScopeIds))))
      : not(exists(app.db.select({ one: sql`1` }).from(categoryAttributes).where(eq(categoryAttributes.attributeId, catalogAttributes.id))));
    const applicableAttribute = and(eq(catalogAttributes.slug, attributeSlug), eq(catalogAttributes.useInFilters, true), categoryEligibility);
    productAttributeMatches.push(exists(app.db.select({ one: sql`1` }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).where(and(
      eq(productAttributeValues.productId, products.id), applicableAttribute, inArray(productAttributeValues.value, values),
    ))));
    variantAttributePresence.push(exists(app.db.select({ one: sql`1` }).from(variantAttributeValues).innerJoin(variants, eq(variantAttributeValues.variantId, variants.id)).innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id)).where(and(
      eq(variants.productId, products.id), applicableAttribute,
    ))));
    sameVariantAttributeMatches.push(exists(app.db.select({ one: sql`1` }).from(variantAttributeValues).innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id)).where(and(
      eq(variantAttributeValues.variantId, variants.id), applicableAttribute, inArray(variantAttributeValues.value, values),
    ))));
  }
  if (attributeGroups.size) {
    const allProductAttributesMatch = and(...productAttributeMatches)!;
    const allVariantAttributesExist = and(...variantAttributePresence)!;
    const sameVariantMatchesAllAttributes = exists(app.db.select({ one: sql`1` }).from(variants).where(and(eq(variants.productId, products.id), ...sameVariantAttributeMatches)));
    conds.push(or(
      and(eq(products.productType, 'simple'), allProductAttributesMatch),
      and(eq(products.productType, 'variable'), or(
        sameVariantMatchesAllAttributes,
        and(not(allVariantAttributesExist), allProductAttributesMatch),
      )),
    )!);
  }
  if (query.city) {
    const rows = await app.db
      .select({ id: cities.id })
      .from(cities)
      .where(eq(cities.slug, query.city))
      .limit(1);
    if (!rows[0]) {
      conds.push(sql`FALSE`); // unknown city slug → empty, not an error
    } else {
      const cityId = rows[0].id;
      // Local discovery: product's own city, falling back to the store's city.
      const policy = await getVisibilityPolicy(app.db);
      conds.push(sql`COALESCE(${products.cityId}, CASE WHEN ${publicStoreFieldCondition(policy, 'city')} THEN ${stores.cityId} END) = ${cityId}`);
    }
  }
  if (query.store) {
    conds.push(eq(stores.slug, query.store), publicStoreFieldCondition(await getVisibilityPolicy(app.db), 'slug'));
  }
  if (query.state) {
    conds.push(eq(products.availabilityState, query.state));
  }
  // Variable-product color/size/price facets must match the SAME variant.
  // Shared-option simple products match their configured color/size attributes;
  // their shared price remains on their single commercial variant.
  const variantConds = [];
  for (const [slug, column, values] of [['color', variants.color, query.color], ['size', variants.size, query.size]] as const) {
    if (!values.length) continue;
    variantConds.push(or(
      inArray(column, values),
      exists(app.db.select({ one: sql`1` }).from(variantAttributeValues).innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id)).where(and(
        eq(variantAttributeValues.variantId, variants.id), eq(catalogAttributes.slug, slug), eq(catalogAttributes.useInFilters, true), inArray(variantAttributeValues.value, values),
      ))),
    )!);
  }
  if (query.priceMin !== undefined) variantConds.push(gte(variants.priceMinor, query.priceMin));
  if (query.priceMax !== undefined) variantConds.push(lte(variants.priceMinor, query.priceMax));
  const hasPriceFilter = query.priceMin !== undefined || query.priceMax !== undefined;
  if (query.color.length || query.size.length || hasPriceFilter) {
    const variableVariantConditions = [eq(variants.productId, products.id), ...variantConds];
    const matchExpressions = [exists(app.db.select({ one: sql`1` }).from(variants).where(and(...variableVariantConditions)))];
    const sharedOptionExpressions = [];
    for (const [slug, values] of [['color', query.color], ['size', query.size]] as const) {
      if (!values.length) continue;
      sharedOptionExpressions.push(exists(app.db.select({ one: sql`1` }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).where(and(
        eq(productAttributeValues.productId, products.id), eq(catalogAttributes.slug, slug), eq(catalogAttributes.useInVariants, true), inArray(productAttributeValues.value, values),
      ))));
    }
    if (sharedOptionExpressions.length) {
      if (hasPriceFilter) {
        const priceConditions = [eq(variants.productId, products.id)];
        if (query.priceMin !== undefined) priceConditions.push(gte(variants.priceMinor, query.priceMin));
        if (query.priceMax !== undefined) priceConditions.push(lte(variants.priceMinor, query.priceMax));
        sharedOptionExpressions.push(exists(app.db.select({ one: sql`1` }).from(variants).where(and(...priceConditions))));
        matchExpressions.push(and(...sharedOptionExpressions)!);
      } else {
        matchExpressions.push(and(...sharedOptionExpressions)!);
      }
    }
    if (hasPriceFilter) conds.push(eq(products.showPrice, true));
    conds.push(or(...matchExpressions)!);
  }
  return conds;
}

export function registerBrowseRoutes(app: FastifyInstance): void {
  app.get('/products', async (req) => {
    const query = parse(listQuerySchema, req.query);
    const profile = await getProfile(app.db);
    const conds = await buildFilters(app, query);
    const listPrice = sql`CASE WHEN ${products.showPrice} THEN (SELECT MIN(${variants.priceMinor}) FROM ${variants} WHERE ${variants.productId} = ${products.id}) END`;
    const priceOrder = query.sort === 'newest' ? [] : [asc(sql`${listPrice} IS NULL`), query.sort === 'price_asc' ? asc(listPrice) : desc(listPrice)];

    const countRows = await app.db
      .select({ n: count() })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .where(and(...conds));
    const total = countRows[0]?.n ?? 0;

    const rows = await app.db
      .select({
        product: products,
        storeSlug: stores.slug,
        storeName: stores.name,
        storeStatus: stores.status,
        storeChannels: stores.contactChannels,
        storeCityId: stores.cityId,
        storeVisibility: stores.publicVisibilityJson,
        brandName: brands.name,
        brandSlug: brands.slug,
        brandLogoPath: brands.logoPath,
      })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .leftJoin(brands, eq(products.brandId, brands.id))
      .where(and(...conds))
      .orderBy(...priceOrder, desc(products.createdAt), asc(products.slug))
      .limit(query.limit)
      .offset(query.offset);

    const ids = rows.map((r) => r.product.id);
    const variantRows = ids.length
      ? await app.db.select().from(variants).where(inArray(variants.productId, ids))
      : [];
    const variantAttributeRows = variantRows.length ? await app.db.select({ variantId: variantAttributeValues.variantId, value: variantAttributeValues.value, attribute: catalogAttributes }).from(variantAttributeValues).innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id)).where(inArray(variantAttributeValues.variantId, variantRows.map((variant) => variant.id))) : [];
    const imageRows = ids.length
      ? await app.db
          .select()
          .from(productImages)
          .where(inArray(productImages.productId, ids))
          .orderBy(asc(productImages.position))
      : [];
    const attributeRows = ids.length ? await app.db.select({ productId: productAttributeValues.productId, value: productAttributeValues.value, attribute: catalogAttributes }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).where(inArray(productAttributeValues.productId, ids)) : [];
    const cityIds = [
      ...new Set(
        rows
          .map((r) => r.product.cityId ?? r.storeCityId)
          .filter((x): x is string => x !== null),
      ),
    ];
    const cityRows = cityIds.length
      ? await app.db.select().from(cities).where(inArray(cities.id, cityIds))
      : [];
    const cityNameById = new Map(cityRows.map((c) => [c.id, c.name]));
    const [visibilityPolicy, productRatingMap] = await Promise.all([
      getVisibilityPolicy(app.db),
      getProductRatingSummaries(app.db, ids),
    ]);

    const currency = profile?.currency ?? null;
    const items = rows.map((r) => {
      const vs = variantRows.filter((v) => v.productId === r.product.id);
      const prices = vs.map((v) => v.priceMinor);
      const firstImage = imageRows.find((i) => i.productId === r.product.id);
      const effectiveVisibility = resolveEffectiveVisibility(visibilityPolicy, r.storeVisibility);
      const effectiveCity = r.product.cityId ?? (effectiveVisibility.city ? r.storeCityId : null);
      const filteredChannels = filterChannelsByVisibility(r.storeChannels ?? [], effectiveVisibility);
      const productVariantValues = variantAttributeRows.filter((item) => vs.some((variant) => variant.id === item.variantId));
      const variantColorById = new Map(vs.map((variant) => [variant.id, variant.color ?? productVariantValues.find((item) => item.variantId === variant.id && item.attribute.slug === 'color')?.value ?? null]));
      const colorOptions = new Map<string, { value: string; colorHex: string | null }>();
      for (const item of attributeRows.filter((item) => item.productId === r.product.id && item.attribute.slug === 'color' && item.attribute.useInVariants)) colorOptions.set(item.value, { value: item.value, colorHex: item.attribute.optionMetadata[item.value]?.colorHex ?? null });
      for (const item of productVariantValues.filter((item) => item.attribute.slug === 'color' && item.attribute.useInVariants)) colorOptions.set(item.value, { value: item.value, colorHex: item.attribute.optionMetadata[item.value]?.colorHex ?? null });
      for (const variant of vs) if (variant.color) colorOptions.set(variant.color, { value: variant.color, colorHex: colorOptions.get(variant.color)?.colorHex ?? null });
      const sizeOptions = new Set([...vs.map((variant) => variant.size).filter((value): value is string => Boolean(value)), ...attributeRows.filter((item) => item.productId === r.product.id && item.attribute.slug === 'size' && item.attribute.useInVariants).map((item) => item.value), ...productVariantValues.filter((item) => item.attribute.slug === 'size' && item.attribute.useInVariants).map((item) => item.value)]);
      const ratingSummary = productRatingMap.get(r.product.id);
      const visibleStoreName = effectiveVisibility.name ? r.storeName : 'متجر معتمد';
      return {
        id: r.product.id,
        slug: r.product.slug,
        title: r.product.title,
        availabilityState: r.product.availabilityState,
        showPrice: r.product.showPrice,
        priceMin: r.product.showPrice && prices.length ? Math.min(...prices) : null,
        priceMax: r.product.showPrice && prices.length ? Math.max(...prices) : null,
        currency,
        ratingAvg: ratingSummary?.avg ?? null,
        ratingCount: ratingSummary?.count ?? 0,
        brand: r.brandName ? { name: r.brandName, slug: r.brandSlug, logoPath: r.brandLogoPath } : null,
        store: {
          ...(effectiveVisibility.slug ? { slug: r.storeSlug } : {}),
          ...(effectiveVisibility.name ? { name: r.storeName } : {}),
          status: r.storeStatus,
        },
        cityName: effectiveCity ? (cityNameById.get(effectiveCity) ?? null) : null,
        imagePath: firstImage?.path ?? null,
        colorOptions: [...colorOptions.values()],
        sizeOptions: [...sizeOptions],
        images: imageRows.filter((image) => image.productId === r.product.id).map((image) => ({ path: image.path, colorValue: image.colorValue ?? (image.variantId ? variantColorById.get(image.variantId) ?? null : null) })),
        inStock:
          profile?.availabilityMode === 'quantity'
            ? vs.some(
                (v) =>
                  v.stockOnHand !== null &&
                  v.stockReserved !== null &&
                  v.stockOnHand - v.stockReserved > 0,
              )
            : null,
        inquiry: {
          channels: filteredChannels,
          context: {
            productId: r.product.id,
            productTitle: r.product.title,
            productSlug: r.product.slug,
            storeName: visibleStoreName,
          },
        },
      };
    });

    return { items, total, limit: query.limit, offset: query.offset, currency };
  });

  app.get('/products/:slug', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const profile = await getProfile(app.db);
    const rows = await app.db
      .select({
        product: products,
        store: stores,
        categoryName: categories.name,
        categorySlug: categories.slug,
        categoryIcon: categories.icon,
        categoryImagePath: categories.imagePath,
        brandName: brands.name,
        brandSlug: brands.slug,
        brandLogoPath: brands.logoPath,
        unitName: measurementUnits.name,
        unitSymbol: measurementUnits.symbol,
      })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(brands, eq(products.brandId, brands.id))
      .leftJoin(measurementUnits, eq(products.unitId, measurementUnits.id))
      .where(eq(products.slug, slug))
      .limit(1);
    const row = rows[0];
    let cityInfo: { name: string; slug: string } | null = null;
    if (row) {
      const effectiveCity = row.product.cityId ?? row.store.cityId;
      if (effectiveCity) {
        const cityRows = await app.db
          .select()
          .from(cities)
          .where(eq(cities.id, effectiveCity))
          .limit(1);
        if (cityRows[0]) {
          cityInfo = { name: cityRows[0].name, slug: cityRows[0].slug };
        }
      }
    }
    const subscriptionBlocked = row ? await isStoreBlockedBySubscription(app.db, row.store.id) : false;
    const eligible =
      row &&
      row.product.editorialStatus === 'published' &&
      storeVisiblePublicly(row.store.status) &&
      row.product.availabilityState !== 'unavailable_hidden' &&
      !subscriptionBlocked;
    if (!row || !eligible) {
      reply.code(404);
      return { error: { code: 'PRODUCT_NOT_FOUND', message: 'product not found' } };
    }

    const variantRows = await app.db
      .select()
      .from(variants)
      .where(eq(variants.productId, row.product.id))
      .orderBy(asc(variants.position));
    const variantAttributeRows = variantRows.length ? await app.db.select({ variantId: variantAttributeValues.variantId, value: variantAttributeValues.value, attribute: catalogAttributes }).from(variantAttributeValues).innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id)).where(inArray(variantAttributeValues.variantId, variantRows.map((variant) => variant.id))).orderBy(asc(catalogAttributes.name)) : [];
    const imageRows = await app.db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, row.product.id))
      .orderBy(asc(productImages.position));
    const attributeRows = await app.db
      .select({ value: productAttributeValues.value, attribute: catalogAttributes })
      .from(productAttributeValues)
      .innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id))
      .where(eq(productAttributeValues.productId, row.product.id))
      .orderBy(asc(catalogAttributes.name));

    const attributeSettings = new Map((row.product.attributeSettings ?? []).map(item => [item.attributeId, item]));
    const quantity = profile?.availabilityMode === 'quantity';
    const groupedAttributes = new Map<string, { attribute: typeof attributeRows[number]['attribute']; values: string[] }>();
    for (const item of attributeRows) {
      const group = groupedAttributes.get(item.attribute.id) ?? { attribute: item.attribute, values: [] };
      if (!group.values.includes(item.value)) group.values.push(item.value);
      groupedAttributes.set(item.attribute.id, group);
    }
    const [visibilityPolicy, prodRatingMap, storeRatingMap] = await Promise.all([
      getVisibilityPolicy(app.db),
      getProductRatingSummaries(app.db, [row.product.id]),
      getStoreRatingSummaries(app.db, [row.store.id]),
    ]);
    const effectiveVisibility = resolveEffectiveVisibility(visibilityPolicy, row.store.publicVisibilityJson);
    const filteredChannels = filterChannelsByVisibility(row.store.contactChannels ?? [], effectiveVisibility);
    const visibleCityInfo = row.product.cityId || effectiveVisibility.city ? cityInfo : null;
    const safeWebsiteUrl = effectiveVisibility.websiteUrl ? sanitizeExternalUrl(row.store.websiteUrl) : null;
    const prodSummary = prodRatingMap.get(row.product.id);
    const storeSummary = storeRatingMap.get(row.store.id);
    const visibleStoreName = effectiveVisibility.name ? row.store.name : 'متجر معتمد';
    return {
      product: {
        id: row.product.id,
        slug: row.product.slug,
        title: row.product.title,
        description: row.product.description,
        shortDescription: row.product.shortDescription,
        availabilityState: row.product.availabilityState,
        editorialStatus: row.product.editorialStatus,
        productType: row.product.productType,
        showPrice: row.product.showPrice,
        ratingAvg: prodSummary?.avg ?? null,
        ratingCount: prodSummary?.count ?? 0,
        brand: row.brandName ? { name: row.brandName, slug: row.brandSlug, logoPath: row.brandLogoPath } : null,
        unit: row.unitName ? { name: row.unitName, symbol: row.unitSymbol } : null,
        category: row.categoryName
          ? { name: row.categoryName, slug: row.categorySlug, icon: row.categoryIcon, imagePath: row.categoryImagePath }
          : null,
        attributes: [...groupedAttributes.values()].map(group => ({ ...group, attribute: { ...group.attribute, showOnProduct: group.attribute.showOnProduct && (attributeSettings.get(group.attribute.id)?.showOnProduct ?? true), useInVariants: group.attribute.useInVariants && (attributeSettings.get(group.attribute.id)?.useInVariants ?? true) } })).filter(({ attribute }) => attribute.showOnProduct || attribute.useInVariants).map(({ attribute, values }) => ({ name: attribute.name, slug: attribute.slug, valueType: attribute.valueType, values, displayType: attribute.displayType, showOnProduct: attribute.showOnProduct, useInFilters: attribute.useInFilters, useInVariants: attribute.useInVariants, swatchSize: attribute.swatchSize, optionMetadata: attribute.optionMetadata })),
        city: visibleCityInfo,
        currency: profile?.currency ?? null,
        createdAt: row.product.createdAt.toISOString(),
      },
      store: {
        id: row.store.id,
        ...(effectiveVisibility.slug ? { slug: row.store.slug } : {}),
        ...(effectiveVisibility.name ? { name: row.store.name } : {}),
        status: row.store.status,
        ...(effectiveVisibility.publicRegion && row.store.publicRegion ? { publicRegion: row.store.publicRegion } : {}),
        ...(effectiveVisibility.publicAddress && row.store.publicAddress ? { publicAddress: row.store.publicAddress } : {}),
        ...(safeWebsiteUrl ? { websiteUrl: safeWebsiteUrl } : {}),
        ...(effectiveVisibility.workingHours && row.store.workingHours ? { workingHours: row.store.workingHours } : {}),
        ...(effectiveVisibility.storeSocialLinks
          ? { storeSocialLinks: sanitizeStoreSocialLinks(row.store.storeSocialLinksJson) }
          : {}),
        ...(effectiveVisibility.ratingSummary
          ? { ratingAvg: storeSummary?.avg ?? null, ratingCount: storeSummary?.count ?? 0 }
          : {}),
        contactChannels: filteredChannels,
      },
      variants: variantRows.map((v) => ({
        id: v.id,
        sku: v.sku,
        color: v.color,
        size: v.size,
        priceMinor: row.product.showPrice ? v.priceMinor : null,
        compareAtPriceMinor: row.product.showPrice ? v.compareAtPriceMinor : null,
        inStock: quantity
          ? v.stockOnHand !== null &&
            v.stockReserved !== null &&
            v.stockOnHand - v.stockReserved > 0
          : null,
        attributeValues: variantAttributeRows.filter((item) => item.variantId === v.id).map(({ value, attribute }) => ({ attributeId: attribute.id, name: attribute.name, slug: attribute.slug, value, displayType: attribute.displayType, optionMetadata: attribute.optionMetadata })),
      })),
      images: imageRows.map((i) => ({ path: i.path, position: i.position, colorValue: i.colorValue, variantId: i.variantId })),
      inquiry: {
        channels: filteredChannels,
        context: {
          productId: row.product.id,
          productTitle: row.product.title,
          productSlug: row.product.slug,
          storeName: visibleStoreName,
        },
      },
    };
  });
}
