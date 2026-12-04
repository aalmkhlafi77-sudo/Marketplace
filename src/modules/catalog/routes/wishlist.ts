import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import {
  brands,
  catalogAttributes,
  cities,
  productAttributeValues,
  productImages,
  products,
  stores,
  variantAttributeValues,
  variants,
  wishlistItems,
} from '../../../db/schema.mysql.js';
import { requireAuth } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/mysql-errors.js';
import { notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { getProfile } from '../../core/profile-read.js';
import { getPubliclyBlockedStoreIds, isStoreBlockedBySubscription } from '../../subscriptions/lifecycle.js';
import { storeVisiblePublicly } from '../../vendors/store-state.js';
import { getProductRatingSummaries } from '../review-stats.js';
import { filterChannelsByVisibility, getVisibilityPolicy, resolveEffectiveVisibility } from '../../vendors/visibility-policy.js';

const syncWishlistSchema = z.object({
  productIds: z.array(z.string().min(1).max(120)).max(50).default([]),
});

async function loadWishlistPayload(app: FastifyInstance, userId: string) {
  const wishRows = await app.db
    .select()
    .from(wishlistItems)
    .where(eq(wishlistItems.userId, userId))
    .orderBy(desc(wishlistItems.createdAt));
  return buildEligibleWishlistPayload(app, wishRows.map(row => row.productId));
}

async function buildEligibleWishlistPayload(app: FastifyInstance, productIds: string[]) {
  if (productIds.length === 0) {
    return { items: [], productIds: [] as string[], total: 0 };
  }

  const blockedStoreIds = await getPubliclyBlockedStoreIds(app.db);
  const prodRows = await app.db
    .select()
    .from(products)
    .where(or(inArray(products.id, productIds), inArray(products.slug, productIds)));

  const storeIds = [...new Set(prodRows.map((p) => p.storeId))];
  const storeRows = storeIds.length
    ? await app.db.select().from(stores).where(inArray(stores.id, storeIds))
    : [];
  const storeById = new Map(storeRows.map((s) => [s.id, s]));

  const prodById = new Map(
    prodRows
      .filter((p) => {
        if (p.editorialStatus !== 'published') return false;
        if (p.availabilityState === 'unavailable_hidden') return false;
        const st = storeById.get(p.storeId);
        if (!st || !storeVisiblePublicly(st.status)) return false;
        if (blockedStoreIds.has(st.id)) return false;
        return true;
      })
      .flatMap(p => [[p.slug, p] as const, [p.id, p] as const]),
  );

  const orderedProducts = [...new Set(productIds.flatMap(id => {
    const product = prodById.get(id);
    return product ? [product] : [];
  }))];

  const eligibleIds = orderedProducts.map((p) => p.id);
  if (eligibleIds.length === 0) {
    return { items: [], productIds: [] as string[], total: 0 };
  }

  const profile = await getProfile(app.db);
  const policy = await getVisibilityPolicy(app.db);
  const currency = profile?.currency ?? null;

  const brandIds = [...new Set(orderedProducts.map((p) => p.brandId).filter((x): x is string => Boolean(x)))];
  const [brandRows, variantRows, imageRows, attributeRows, ratingMap] = await Promise.all([
    brandIds.length ? app.db.select().from(brands).where(inArray(brands.id, brandIds)) : [],
    app.db.select().from(variants).where(inArray(variants.productId, eligibleIds)),
    app.db.select().from(productImages).where(inArray(productImages.productId, eligibleIds)).orderBy(asc(productImages.position)),
    app.db
      .select({ productId: productAttributeValues.productId, value: productAttributeValues.value, attribute: catalogAttributes })
      .from(productAttributeValues)
      .innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id))
      .where(inArray(productAttributeValues.productId, eligibleIds)),
    getProductRatingSummaries(app.db, eligibleIds),
  ]);

  const variantAttributeRows = variantRows.length
    ? await app.db
        .select({ variantId: variantAttributeValues.variantId, value: variantAttributeValues.value, attribute: catalogAttributes })
        .from(variantAttributeValues)
        .innerJoin(catalogAttributes, eq(variantAttributeValues.attributeId, catalogAttributes.id))
        .where(inArray(variantAttributeValues.variantId, variantRows.map((v) => v.id)))
    : [];

  const cityIds = [
    ...new Set(
      orderedProducts
        .map((p) => p.cityId ?? storeById.get(p.storeId)?.cityId ?? null)
        .filter((x): x is string => Boolean(x)),
    ),
  ];
  const cityRows = cityIds.length ? await app.db.select().from(cities).where(inArray(cities.id, cityIds)) : [];
  const cityNameById = new Map(cityRows.map((c) => [c.id, c.name]));
  const brandById = new Map(brandRows.map((b) => [b.id, b]));

  const items = orderedProducts.map((p) => {
    const st = storeById.get(p.storeId)!;
    const visibility = resolveEffectiveVisibility(policy, st.publicVisibilityJson);
    const brand = p.brandId ? brandById.get(p.brandId) : null;
    const vs = variantRows.filter((v) => v.productId === p.id);
    const prices = vs.map((v) => v.priceMinor);
    const firstImage = imageRows.find((i) => i.productId === p.id);
    const effectiveCity = p.cityId ?? (visibility.city ? st.cityId : null);
    const productVariantValues = variantAttributeRows.filter((item) => vs.some((variant) => variant.id === item.variantId));
    const variantColorById = new Map(
      vs.map((variant) => [
        variant.id,
        variant.color ?? productVariantValues.find((item) => item.variantId === variant.id && item.attribute.slug === 'color')?.value ?? null,
      ]),
    );
    const colorOptions = new Map<string, { value: string; colorHex: string | null }>();
    for (const item of attributeRows.filter((item) => item.productId === p.id && item.attribute.slug === 'color' && item.attribute.useInVariants)) {
      colorOptions.set(item.value, { value: item.value, colorHex: item.attribute.optionMetadata[item.value]?.colorHex ?? null });
    }
    for (const item of productVariantValues.filter((item) => item.attribute.slug === 'color' && item.attribute.useInVariants)) {
      colorOptions.set(item.value, { value: item.value, colorHex: item.attribute.optionMetadata[item.value]?.colorHex ?? null });
    }
    for (const variant of vs) {
      if (variant.color) colorOptions.set(variant.color, { value: variant.color, colorHex: colorOptions.get(variant.color)?.colorHex ?? null });
    }
    const sizeOptions = new Set([
      ...vs.map((variant) => variant.size).filter((value): value is string => Boolean(value)),
      ...attributeRows.filter((item) => item.productId === p.id && item.attribute.slug === 'size' && item.attribute.useInVariants).map((item) => item.value),
      ...productVariantValues.filter((item) => item.attribute.slug === 'size' && item.attribute.useInVariants).map((item) => item.value),
    ]);
    const summary = ratingMap.get(p.id);
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      availabilityState: p.availabilityState,
      showPrice: p.showPrice,
      priceMin: p.showPrice && prices.length ? Math.min(...prices) : null,
      priceMax: p.showPrice && prices.length ? Math.max(...prices) : null,
      currency,
      ratingAvg: summary?.avg ?? null,
      ratingCount: summary?.count ?? 0,
      brand: brand ? { name: brand.name, slug: brand.slug, logoPath: brand.logoPath } : null,
      store: { ...(visibility.slug ? { slug: st.slug } : {}), ...(visibility.name ? { name: st.name } : {}), status: st.status },
      cityName: effectiveCity ? (cityNameById.get(effectiveCity) ?? null) : null,
      imagePath: firstImage?.path ?? null,
      colorOptions: [...colorOptions.values()],
      sizeOptions: [...sizeOptions],
      images: imageRows
        .filter((image) => image.productId === p.id)
        .map((image) => ({
          path: image.path,
          colorValue: image.colorValue ?? (image.variantId ? variantColorById.get(image.variantId) ?? null : null),
        })),
      inStock:
        profile?.availabilityMode === 'quantity'
          ? vs.some((v) => v.stockOnHand !== null && v.stockReserved !== null && v.stockOnHand - v.stockReserved > 0)
          : null,
      inquiry: {
        channels: filterChannelsByVisibility(st.contactChannels, visibility),
        context: { productId: p.id, productTitle: p.title, productSlug: p.slug, ...(visibility.name ? { storeName: st.name } : {}) },
      },
    };
  });

  return {
    items,
    productIds: items.map((i) => i.id),
    total: items.length,
  };
}

export function registerWishlistRoutes(app: FastifyInstance): void {
  app.get('/wishlist', async (req) => {
    const { user: actor } = requireAuth(req);
    return loadWishlistPayload(app, actor.id);
  });

  app.get('/wishlist/guest-items', async (req) => {
    const schema = z.object({ id: z.preprocess(value => Array.isArray(value) ? value : value ? [value] : [], syncWishlistSchema.shape.productIds) });
    const { id } = parse(schema, req.query);
    return buildEligibleWishlistPayload(app, id);
  });

  app.post('/wishlist/:productId', async (req) => {
    const { user: actor } = requireAuth(req);
    const { productId } = req.params as { productId: string };
    const prodRows = await app.db
      .select()
      .from(products)
      .where(or(eq(products.id, productId), eq(products.slug, productId)))
      .limit(1);
    const product = prodRows[0];
    if (!product || product.editorialStatus !== 'published' || product.availabilityState === 'unavailable_hidden') {
      throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    }
    const storeRows = await app.db.select().from(stores).where(eq(stores.id, product.storeId)).limit(1);
    const store = storeRows[0];
    if (!store || !storeVisiblePublicly(store.status) || (await isStoreBlockedBySubscription(app.db, store.id))) {
      throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    }

    const existing = await app.db
      .select({ id: wishlistItems.id })
      .from(wishlistItems)
      .where(and(eq(wishlistItems.userId, actor.id), eq(wishlistItems.productId, product.id)))
      .limit(1);

    if (!existing[0]) {
      try {
        await app.db.insert(wishlistItems).values({
          id: randomUUID(),
          userId: actor.id,
          productId: product.id,
          createdAt: new Date(),
        });
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }
    }

    return { added: true, productId: product.id, slug: product.slug };
  });

  app.post('/wishlist/sync', async (req) => {
    const { user: actor } = requireAuth(req);
    const body = parse(syncWishlistSchema, req.body);
    if (body.productIds.length > 0) {
      const blockedStoreIds = await getPubliclyBlockedStoreIds(app.db);
      const prodRows = await app.db
        .select()
        .from(products)
        .where(or(inArray(products.id, body.productIds), inArray(products.slug, body.productIds)));

      const storeIds = [...new Set(prodRows.map((p) => p.storeId))];
      const storeRows = storeIds.length
        ? await app.db.select().from(stores).where(inArray(stores.id, storeIds))
        : [];
      const storeMap = new Map(storeRows.map((s) => [s.id, s]));

      const existingRows = await app.db
        .select({ productId: wishlistItems.productId })
        .from(wishlistItems)
        .where(eq(wishlistItems.userId, actor.id));
      const existingSet = new Set(existingRows.map((r) => r.productId));

      for (const p of prodRows) {
        if (existingSet.has(p.id)) continue;
        if (p.editorialStatus !== 'published' || p.availabilityState === 'unavailable_hidden') continue;
        const st = storeMap.get(p.storeId);
        if (!st || !storeVisiblePublicly(st.status) || blockedStoreIds.has(st.id)) continue;
        try {
          await app.db.insert(wishlistItems).values({
            id: randomUUID(),
            userId: actor.id,
            productId: p.id,
            createdAt: new Date(),
          });
          existingSet.add(p.id);
        } catch (err) {
          if (!isUniqueViolation(err)) throw err;
        }
      }
    }
    return loadWishlistPayload(app, actor.id);
  });

  app.delete('/wishlist/:productId', async (req) => {
    const { user: actor } = requireAuth(req);
    const { productId } = req.params as { productId: string };
    const prodRows = await app.db
      .select({ id: products.id })
      .from(products)
      .where(or(eq(products.id, productId), eq(products.slug, productId)))
      .limit(1);
    const resolvedId = prodRows[0]?.id ?? productId;
    await app.db
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.userId, actor.id), eq(wishlistItems.productId, resolvedId)));
    return { removed: true, productId: resolvedId };
  });
}
