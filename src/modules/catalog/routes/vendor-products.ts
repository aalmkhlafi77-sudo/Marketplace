import { MAX_IMAGES_PER_PRODUCT, MAX_IMAGE_BYTES, MAX_VARIANTS_PER_PRODUCT } from '../product-limits.js';
import { assertCityAssignment } from '../../vendors/city-assignment.js';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { asc, desc, eq, and, inArray, or, count, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  productImages,
  idempotencyKeys,
  orderItems,
  reservations,
  products,
  stores,
  variants,
  productAttributeValues,
  variantAttributeValues,
} from '../../../db/schema.mysql.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { stableHash } from '../../../server/idempotency.js';
import { saveProductImageBuffer } from './admin-products.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/mysql-errors.js';
import { insertAndFetch, updateAndFetch } from '../../../server/mysql-queries.js';
import { containsLike } from '../../../server/mysql-search.js';
import { resolveUploadPath, uploadKey } from '../../../server/uploads.js';
import { getProfile } from '../../core/profile-read.js';
import {
  assertAvailabilityState,
  assertStoreCanPublish,
  assertVariantStock,
  type AvailabilityState,
} from '../product-rules.js';
import { assertReferences, attributeSettingsSchema, variantSchema, productInput, productValues, validateProductAttributeSettings, validateAttributes, validateAttributeCategoryScope, validateVariantAttributes } from './admin-products.js';
import {
  assertCanCreateProductTx,
  assertCanMutateCatalog,
  syncStoreQuotaFlagsTx,
} from '../../subscriptions/lifecycle.js';


const vendorImageQuery = z.object({ variantId: z.string().uuid().optional() });

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

const attributeValueInput = z.object({ attributeId: z.string().uuid(), value: z.string().trim().min(1).max(500) });
const variantInput = z.object({
  sku: z.string().min(1).max(64),
  color: z.string().min(1).max(60).nullish(),
  size: z.string().min(1).max(60).nullish(),
  priceMinor: z.number().int().min(0).max(9_000_000_000),
  compareAtPriceMinor: z.number().int().min(1).max(9_000_000_000).nullish(),
  stockOnHand: z.number().int().min(0).max(1_000_000_000).nullish(),
  attributeValues: z.array(attributeValueInput).max(20).default([]),
});

const createSchema = z.object({
  title: z.string().min(2).max(160),
  slug: z
    .string()
    .min(3)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be latin lowercase')
    .optional(),
  description: z.string().max(5000).default(''),
  shortDescription: z.string().max(1000).default(''),
  attributeSettings: attributeSettingsSchema.default(null),
  categoryId: z.string().uuid().nullish(),
  brandId: z.string().uuid().nullish(),
  unitId: z.string().uuid().nullish(),
  cityId: z.string().uuid().nullish(),
  productType: z.enum(['simple', 'variable']).default('simple'),
  showPrice: z.boolean().default(true),
  availabilityState: z.enum(['available', 'unavailable_hidden', 'coming_soon']).default('available'),
  attributeValues: z.array(attributeValueInput).max(50).default([]),
  variants: z.array(variantInput).min(1).max(MAX_VARIANTS_PER_PRODUCT),
});

const patchSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  description: z.string().max(5000).optional(),
  shortDescription: z.string().max(1000).optional(),
  attributeSettings: attributeSettingsSchema.optional(),
  productType: z.enum(['simple', 'variable']).optional(),
  variants: z.array(variantSchema).min(1).max(MAX_VARIANTS_PER_PRODUCT).optional(),
  categoryId: z.string().uuid().nullish(),
  brandId: z.string().uuid().nullish(),
  unitId: z.string().uuid().nullish(),
  cityId: z.string().uuid().nullish(),
  showPrice: z.boolean().optional(),
  attributeValues: z.array(attributeValueInput).max(50).optional(),
  availabilityState: z.enum(['available', 'unavailable_hidden', 'coming_soon']).optional(),
});

const variantPatchSchema = z.object({
  compareAtPriceMinor: z.number().int().min(1).max(9_000_000_000).nullable().optional(),
  priceMinor: z.number().int().min(0).max(9_000_000_000).optional(),
  color: z.string().min(1).max(60).nullish(),
  size: z.string().min(1).max(60).nullish(),
  stockOnHand: z.number().int().min(0).max(1_000_000_000).optional(),
});
const productListSchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  editorialStatus: z.enum(['draft', 'pending_review', 'published', 'rejected', 'archived']).optional(),
  availabilityState: z.enum(['available', 'unavailable_hidden', 'coming_soon']).optional(),
  productType: z.enum(['simple', 'variable']).optional(),
  category: z.string().uuid().optional(),
  brand: z.string().uuid().optional(),
  city: z.string().uuid().optional(),
  sort: z.enum(['title', 'price', 'date']).default('date'),
  direction: z.enum(['asc', 'desc']).default('desc'),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

function autoProductSlug(): string {
  return `product-${randomUUID().slice(0, 8)}`;
}

async function loadOwnStore(app: FastifyInstance, userId: string) {
  const rows = await app.db
    .select()
    .from(stores)
    .where(eq(stores.ownerUserId, userId))
    .limit(1);
  const store = rows[0];
  if (!store) throw notFound('STORE_NOT_FOUND', 'no store for this account');
  return store;
}

async function loadOwnProduct(
  app: FastifyInstance,
  storeId: string,
  productId: string,
) {
  const rows = await app.db
    .select()
    .from(products)
    .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
    .limit(1);
  const product = rows[0];
  if (!product) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
  return product;
}

function serializeVariant(row: typeof variants.$inferSelect) {
  return {
    id: row.id,
    productId: row.productId,
    sku: row.sku,
    color: row.color,
    size: row.size,
    priceMinor: row.priceMinor,
    compareAtPriceMinor: row.compareAtPriceMinor,
    stockOnHand: row.stockOnHand,
    stockReserved: row.stockReserved,
    position: row.position,
  };
}

function serializeProduct(row: typeof products.$inferSelect) {
  return {
    id: row.id,
    storeId: row.storeId,
    title: row.title,
    slug: row.slug,
    description: row.description,
    shortDescription: row.shortDescription,
    attributeSettings: row.attributeSettings,
    editorialStatus: row.editorialStatus,
    reviewNote: row.reviewNote,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    productType: row.productType,
    showPrice: row.showPrice,
    categoryId: row.categoryId,
    brandId: row.brandId,
    unitId: row.unitId,
    cityId: row.cityId,
    availabilityState: row.availabilityState,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function imageSignatureOk(mime: string, buf: Buffer): boolean {
  if (mime === 'image/png') {
    return (
      buf.length > 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mime === 'image/jpeg') {
    return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return (
      buf.length > 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

export function registerVendorProductRoutes(app: FastifyInstance): void {
  app.post('/vendor/products', async (req, reply) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    if (store.status === 'disabled') {
      throw conflict('STORE_DISABLED', 'disabled stores cannot create products');
    }
    const profile = await getProfile(app.db);
    if (!profile) throw conflict('PROFILE_NOT_FOUNDED', 'founding profile missing');

    const quick = req.isMultipart();
    const media: Array<{ mime: string; buffer: Buffer }> = [];
    let body: unknown = req.body;
    let requestKey = '';
    if (quick) {
      requestKey = parse(z.string().uuid(), req.headers['idempotency-key']);
      let productField: string | undefined;
      for await (const part of req.parts({ limits: { fileSize: MAX_IMAGE_BYTES, files: MAX_IMAGES_PER_PRODUCT, fields: 1, fieldSize: 100_000 } })) {
        if (part.type === 'file') {
          if (part.fieldname !== 'images') throw badRequest('INVALID_UPLOAD', 'unexpected image field');
          const buffer = await part.toBuffer();
          if (part.file.truncated || !imageSignatureOk(part.mimetype, buffer) || !ALLOWED_IMAGE_TYPES[part.mimetype]) throw badRequest('INVALID_IMAGE', 'اختر صورة PNG أو JPEG أو WebP صالحة ضمن الحجم المسموح.');
          media.push({ mime: part.mimetype, buffer });
        } else if (part.fieldname === 'product' && !part.valueTruncated && productField === undefined) productField = String(part.value);
        else throw badRequest('INVALID_UPLOAD', 'unexpected product field');
      }
      try { body = JSON.parse(productField ?? ''); } catch { throw badRequest('INVALID_PRODUCT', 'product JSON is required'); }
      if (!media.length) throw badRequest('IMAGE_REQUIRED', 'أضف الصورة الرئيسية قبل الحفظ.');
    }
    const input = parse(productInput, { ...parse(createSchema, body), storeId: store.id, editorialStatus: 'draft' });
    if (quick && (input.productType !== 'simple' || !input.categoryId || !input.shortDescription.trim())) throw badRequest('QUICK_PRODUCT_REQUIRED', 'أكمل التصنيف والوصف المختصر للمنتج البسيط.');
    const requestHash = stableHash({ input, media: media.map(image => ({ mime: image.mime, hash: createHash('sha256').update(image.buffer).digest('hex') })) });
    const scope = 'quick-product:' + auth.user.id;
    const uploadedPaths: string[] = [];
    assertAvailabilityState(profile, input.availabilityState as AvailabilityState);
    await assertReferences(app, { storeId: store.id, categoryId: input.categoryId, brandId: input.brandId, unitId: input.unitId });
    await validateAttributes(app, input.attributeValues);
    await validateVariantAttributes(app, input.variants);
    await validateProductAttributeSettings(app, input);
    await validateAttributeCategoryScope(app, input.categoryId, [...input.attributeValues, ...input.variants.flatMap((variant) => variant.attributeValues)]);
    const stockValues = input.variants.map((v) => assertVariantStock(profile, v.stockOnHand));
    const slug = input.slug ?? autoProductSlug();

    try {
      const result = await app.db.transaction(async (tx) => {
        if (quick) {
          // The existing quota lock also serializes idempotency checks and creation.
          const [currentStore] = await tx.select().from(stores).where(eq(stores.id, store.id)).for('update');
          if (!currentStore || !['approved', 'selling_enabled'].includes(currentStore.status)) throw conflict('STORE_NOT_APPROVED', 'إضافة المنتج السريع متاحة للمتجر المعتمد فقط.');
          const [previous] = await tx.select().from(idempotencyKeys).where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, requestKey)));
          if (previous) {
            if (previous.requestHash !== requestHash) throw conflict('IDEMPOTENCY_KEY_REUSED', 'سبق استخدام مفتاح الحفظ لبيانات مختلفة.');
            const stored = previous.responseBody as { productId: string };
            const [product] = await tx.select().from(products).where(and(eq(products.id, stored.productId), eq(products.storeId, store.id)));
            if (!product) throw conflict('PRODUCT_REMOVED', 'حُفظ هذا الطلب سابقاً ثم حُذف المنتج. ابدأ منتجاً جديداً.');
            return { product, variants: await tx.select().from(variants).where(eq(variants.productId, product.id)) };
          }
        }
        await assertCanCreateProductTx(tx, store.id);
        await assertCityAssignment(tx, input.cityId);
        const [product] = await insertAndFetch(tx, products, productValues(input, slug));
        if (!product) throw badRequest('CREATE_FAILED', 'product insert failed');
        const variantRows = await insertAndFetch(tx, variants, input.variants.map((v, i) => ({
          productId: product.id,
          sku: v.sku,
          color: v.color ?? null,
          size: v.size ?? null,
          priceMinor: v.priceMinor,
          compareAtPriceMinor: v.compareAtPriceMinor ?? null,
          stockOnHand: stockValues[i] ?? null,
          stockReserved: stockValues[i] === null ? null : 0,
          position: i,
        })));
        const productAttributeRows = input.attributeValues.map((value) => ({ productId: product.id, ...value }));
        if (productAttributeRows.length) await tx.insert(productAttributeValues).values(productAttributeRows);
        const variantValues = variantRows.flatMap((variant, index) => input.variants[index]!.attributeValues.map((value) => ({ variantId: variant.id, ...value })));
        if (variantValues.length) await tx.insert(variantAttributeValues).values(variantValues);
        for (const [position, image] of media.entries()) {
          const uploaded = await saveProductImageBuffer(image.mime, image.buffer);
          uploadedPaths.push(uploaded.path);
          await tx.insert(productImages).values({ ...uploaded, productId: product.id, position, variantId: null });
        }
        if (quick) await tx.insert(idempotencyKeys).values({ scope, key: requestKey, requestHash, responseStatus: 201, responseBody: { productId: product.id }, expiresAt: new Date(Date.now() + 3650 * 86400000) });
        await writeAudit(tx, { actorUserId: auth.user.id, action: 'product.created', entity: 'product', entityId: product.id, details: { slug: product.slug, variants: variantRows.length, quick }, ip: auditIp(req) });
        return { product, variants: variantRows };
      });
      reply.code(201);
      return {
        product: serializeProduct(result.product),
        variants: result.variants.map(serializeVariant),
      };
    } catch (err) {
      // Transaction rolled back: no incomplete product or detached uploaded image remains.
      for (const relativePath of uploadedPaths) await fs.rm(resolveUploadPath(relativePath), { force: true });
      if (isUniqueViolation(err)) {
        throw conflict('SLUG_TAKEN', 'product slug already taken');
      }
      throw err;
    }
  });

  app.get('/vendor/products', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const query = parse(productListSchema, req.query);
    const conditions = [eq(products.storeId, store.id)];
    if (query.q) {
      const matchingSkus = app.db.select({ productId: variants.productId }).from(variants).where(containsLike(variants.sku, query.q));
      conditions.push(or(containsLike(products.title, query.q), containsLike(products.slug, query.q), inArray(products.id, matchingSkus))!);
    }
    if (query.editorialStatus) conditions.push(eq(products.editorialStatus, query.editorialStatus));
    if (query.availabilityState) conditions.push(eq(products.availabilityState, query.availabilityState));
    if (query.productType) conditions.push(eq(products.productType, query.productType));
    if (query.category) conditions.push(eq(products.categoryId, query.category));
    if (query.brand) conditions.push(eq(products.brandId, query.brand));
    if (query.city) conditions.push(eq(sql`coalesce(${products.cityId}, ${store.cityId})`, query.city));
    const where = and(...conditions);
    const totals = await app.db.select({ total: count() }).from(products).where(where);
    const price = sql`(select min(v.price_minor) from variants v where v.product_id = \`products\`.\`id\`)`;
    const sort = { title: products.title, price, date: products.updatedAt }[query.sort];
    const rows = await app.db.select().from(products).where(where).orderBy(query.direction === 'asc' ? asc(sort) : desc(sort), asc(products.id)).limit(query.limit).offset(query.offset);
    const ids = rows.map((p) => p.id);
    const variantRows = ids.length ? await app.db.select().from(variants).where(inArray(variants.productId, ids)) : [];
    const imageRows = ids.length ? await app.db.select().from(productImages).where(inArray(productImages.productId, ids)) : [];
    return {
      products: rows.map((p) => ({ ...serializeProduct(p),
        variants: variantRows.filter((v) => v.productId === p.id).map(serializeVariant),
        images: imageRows.filter((image) => image.productId === p.id).sort((a, b) => a.position - b.position),
      })),
      total: totals[0]?.total ?? 0, limit: query.limit, offset: query.offset,
    };
  });

  app.get('/vendor/products/:id', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const { id } = req.params as { id: string };
    const product = await loadOwnProduct(app, store.id, id);
    const variantRows = await app.db
      .select()
      .from(variants)
      .where(eq(variants.productId, product.id))
      .orderBy(asc(variants.position));
    const imageRows = await app.db.select().from(productImages).where(eq(productImages.productId, product.id)).orderBy(asc(productImages.position));
    const productAttributes = await app.db.select().from(productAttributeValues).where(eq(productAttributeValues.productId, product.id));
    const variantAttributes = variantRows.length ? await app.db.select().from(variantAttributeValues).where(inArray(variantAttributeValues.variantId, variantRows.map((row) => row.id))) : [];
    return {
      product: serializeProduct(product),
      variants: variantRows.map((variant) => ({ ...serializeVariant(variant), attributeValues: variantAttributes.filter((value) => value.variantId === variant.id).map(({ attributeId, value }) => ({ attributeId, value })) })),
      attributeValues: productAttributes.map(({ attributeId, value }) => ({ attributeId, value })),
      images: imageRows,
    };
  });

  app.patch('/vendor/products/:id', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const { id } = req.params as { id: string };
    if (store.status === 'disabled') throw conflict('STORE_DISABLED', 'disabled stores cannot edit products');
    const input = parse(patchSchema, req.body);
    const profile = await getProfile(app.db);
    if (!profile) throw conflict('PROFILE_NOT_FOUNDED', 'founding profile missing');
    try {
      const updated = await app.db.transaction(async (tx) => {
        await assertCanMutateCatalog(tx, store.id, 'edit', { lockStore: true });
        const [current] = await tx.select().from(products).where(and(eq(products.id, id), eq(products.storeId, store.id))).for('update');
        if (!current) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
        const beforeVariants = await tx.select().from(variants).where(eq(variants.productId, id)).orderBy(asc(variants.position)).for('update');
        const beforeValues = beforeVariants.length ? await tx.select().from(variantAttributeValues).where(inArray(variantAttributeValues.variantId, beforeVariants.map(item => item.id))) : [];
        const beforeAttributes = await tx.select().from(productAttributeValues).where(eq(productAttributeValues.productId, id));
        const merged = parse(productInput, {
          ...current, ...input, storeId: store.id, editorialStatus: current.editorialStatus === 'archived' ? 'archived' : 'draft',
          variants: input.variants ?? beforeVariants.map(variant => ({ ...variant, attributeValues: beforeValues.filter(item => item.variantId === variant.id).map(({ attributeId, value }) => ({ attributeId, value })) })),
          attributeValues: input.attributeValues ?? beforeAttributes,
        });
        await assertCityAssignment(tx, merged.cityId, current.cityId);
        assertAvailabilityState(profile, merged.availabilityState as AvailabilityState);
        await assertReferences(app, merged);
        await validateAttributes(app, merged.attributeValues);
        await validateVariantAttributes(app, merged.variants);
        await validateProductAttributeSettings(app, merged);
        await validateAttributeCategoryScope(app, merged.categoryId, [...merged.attributeValues, ...merged.variants.flatMap(item => item.attributeValues)]);
        if (input.variants) {
          const retainedIds = merged.variants.flatMap(item => item.id ? [item.id] : []);
          if (new Set(retainedIds).size !== retainedIds.length || retainedIds.some(variantId => !beforeVariants.some(item => item.id === variantId))) throw badRequest('INVALID_VARIANT_ID', 'variant IDs must be unique and belong to this product');
          const removed = beforeVariants.filter(item => !retainedIds.includes(item.id)).map(item => item.id);
          if (removed.length) {
            if (current.editorialStatus === 'published') throw conflict('VARIANT_LOCKED', 'archive a published product before removing its variants');
            const history = await tx.select({ id: orderItems.id }).from(orderItems).where(inArray(orderItems.variantId, removed)).limit(1);
            const reserved = await tx.select({ id: reservations.id }).from(reservations).where(inArray(reservations.variantId, removed)).limit(1);
            if (history.length || reserved.length) throw conflict('VARIANTS_HAVE_HISTORY', 'variants with history cannot be removed');
            await tx.delete(variants).where(inArray(variants.id, removed));
          }
          for (const [position, variant] of merged.variants.entries()) {
            const stock = assertVariantStock(profile, variant.stockOnHand);
            const previous = beforeVariants.find(item => item.id === variant.id);
            if (previous && current.editorialStatus === 'published' && stock !== previous.stockOnHand) throw conflict('STOCK_LOCKED', 'published stock changes require the existing admin adjustment workflow');
            if (stock !== null && stock < (previous?.stockReserved ?? 0)) throw conflict('STOCK_RESERVED', 'stock cannot be lower than reserved quantity');
            const values = { sku: variant.sku, color: variant.color ?? null, size: variant.size ?? null, priceMinor: variant.priceMinor, compareAtPriceMinor: variant.compareAtPriceMinor ?? null, stockOnHand: stock, stockReserved: stock === null ? null : previous?.stockReserved ?? 0, position };
            let variantId = variant.id;
            if (variantId) await tx.update(variants).set(values).where(and(eq(variants.id, variantId), eq(variants.productId, id)));
            else variantId = (await insertAndFetch(tx, variants, { productId: id, ...values }))[0]!.id;
            await tx.delete(variantAttributeValues).where(eq(variantAttributeValues.variantId, variantId!));
            if (variant.attributeValues.length) await tx.insert(variantAttributeValues).values(variant.attributeValues.map(item => ({ variantId: variantId!, ...item })));
          }
        }
        await tx.update(products).set({ ...productValues(merged, merged.slug ?? current.slug), reviewNote: null, reviewedBy: null, reviewedAt: null }).where(eq(products.id, id));
        if (input.attributeValues !== undefined) {
          await tx.delete(productAttributeValues).where(eq(productAttributeValues.productId, id));
          if (merged.attributeValues.length) await tx.insert(productAttributeValues).values(merged.attributeValues.map(item => ({ productId: id, ...item })));
        }
        await writeAudit(tx, { actorUserId: auth.user.id, action: 'product.updated', entity: 'product', entityId: id, details: { fields: Object.keys(input) }, ip: auditIp(req) });
        return (await tx.select().from(products).where(eq(products.id, id)))[0]!;
      });
      return { product: serializeProduct(updated) };
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('DUPLICATE_CATALOG_VALUE', 'slug or SKU already exists');
      throw error;
    }
  });

  app.post('/vendor/products/:id/publish', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const { id } = req.params as { id: string };
    assertStoreCanPublish(store.status);
    const updated = await app.db.transaction(async (tx) => {
      await assertCanMutateCatalog(tx, store.id, 'publish', { lockStore: true });
      const [product] = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, id), eq(products.storeId, store.id)))
        .for('update')
        .limit(1);
      if (!product) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
      if (product.editorialStatus === 'published') throw conflict('ALREADY_PUBLISHED', 'product is already published');
      if (product.editorialStatus === 'pending_review') throw conflict('ALREADY_PENDING_REVIEW', 'product is already awaiting review');
      const [next] = await updateAndFetch(
        tx,
        products,
        { editorialStatus: 'pending_review', reviewNote: null, reviewedBy: null, reviewedAt: null, updatedAt: new Date() },
        eq(products.id, product.id),
      );
      await writeAudit(tx, {
        actorUserId: auth.user.id,
        action: 'product.submitted_for_review',
        entity: 'product',
        entityId: product.id,
        details: { storeStatus: store.status },
        ip: auditIp(req),
      });
      return next!;
    });
    return { product: serializeProduct(updated) };
  });

  app.post('/vendor/products/:id/archive', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const { id } = req.params as { id: string };
    const result = await app.db.transaction(async (tx) => {
      await assertCanMutateCatalog(tx, store.id, 'archive', { lockStore: true });
      const [product] = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, id), eq(products.storeId, store.id)))
        .for('update')
        .limit(1);
      if (!product) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
      if (product.editorialStatus === 'archived') {
        throw conflict('ALREADY_ARCHIVED', 'product is already archived');
      }
      const [updated] = await updateAndFetch(
        tx,
        products,
        { editorialStatus: 'archived', updatedAt: new Date() },
        eq(products.id, product.id),
      );
      const quotaSync = await syncStoreQuotaFlagsTx(tx, store.id, auth.user.id);
      await writeAudit(tx, {
        actorUserId: auth.user.id,
        action: 'product.archived',
        entity: 'product',
        entityId: product.id,
        details: { overLimitCleared: quotaSync.cleared, excessProductsCount: quotaSync.excessProductsCount },
        ip: auditIp(req),
      });
      return {
        product: updated!,
        overLimitCleared: quotaSync.cleared,
        excessProductsCount: quotaSync.excessProductsCount,
      };
    });
    return {
      product: serializeProduct(result.product),
      overLimitCleared: result.overLimitCleared,
      excessProductsCount: result.excessProductsCount,
    };
  });

  app.post('/vendor/products/:id/variants', async (req, reply) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const { id } = req.params as { id: string };
    const product = await loadOwnProduct(app, store.id, id);
    if (store.status === 'disabled') {
      throw conflict('STORE_DISABLED', 'disabled stores cannot edit variants');
    }
    await assertCanMutateCatalog(app.db, store.id, 'edit');
    const profile = await getProfile(app.db);
    if (!profile) throw conflict('PROFILE_NOT_FOUNDED', 'founding profile missing');
    const input = parse(variantInput, req.body);
    const stock = assertVariantStock(profile, input.stockOnHand);
    if (input.compareAtPriceMinor != null && input.compareAtPriceMinor <= input.priceMinor) throw badRequest('INVALID_PRICE', 'regular price must exceed sale price');
    try {
      const [row] = await insertAndFetch(app.db, variants, {
        productId: product.id,
        sku: input.sku,
        color: input.color ?? null,
        size: input.size ?? null,
        priceMinor: input.priceMinor,
        compareAtPriceMinor: input.compareAtPriceMinor ?? null,
        stockOnHand: stock,
        stockReserved: stock === null ? null : 0,
      });
      await writeAudit(app.db, {
        actorUserId: auth.user.id,
        action: 'variant.created',
        entity: 'variant',
        entityId: row!.id,
        details: { productId: product.id, sku: input.sku },
        ip: auditIp(req),
      });
      reply.code(201);
      return { variant: serializeVariant(row!) };
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('SKU_TAKEN', 'sku already used within this product');
      }
      throw err;
    }
  });

  app.patch('/vendor/variants/:id', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    await assertCanMutateCatalog(app.db, store.id, 'edit');
    const { id } = req.params as { id: string };
    const rows = await app.db
      .select({ variant: variants, product: products })
      .from(variants)
      .innerJoin(products, eq(variants.productId, products.id))
      .where(and(eq(variants.id, id), eq(products.storeId, store.id)))
      .limit(1);
    const row = rows[0];
    if (!row) throw notFound('VARIANT_NOT_FOUND', 'variant not found');
    const profile = await getProfile(app.db);
    if (!profile) throw conflict('PROFILE_NOT_FOUNDED', 'founding profile missing');
    const input = parse(variantPatchSchema, req.body);

    let stockUpdate: { stockOnHand?: number | null; stockReserved?: number | null } = {};
    if (input.stockOnHand !== undefined) {
      if (row.product.editorialStatus === 'published') {
        throw conflict(
          'STOCK_LOCKED',
          'published products change stock only through the audited admin adjust endpoint (DEC-15)',
        );
      }
      const stock = assertVariantStock(profile, input.stockOnHand);
      stockUpdate = {
        stockOnHand: stock,
        stockReserved: stock === null ? null : 0,
      };
    }

    const comparison = input.compareAtPriceMinor !== undefined ? input.compareAtPriceMinor : row.variant.compareAtPriceMinor;
    if (comparison != null && comparison <= (input.priceMinor ?? row.variant.priceMinor)) throw badRequest('INVALID_PRICE', 'regular price must exceed sale price');
    const [updated] = await updateAndFetch(app.db, variants, {
      ...(input.compareAtPriceMinor !== undefined ? { compareAtPriceMinor: input.compareAtPriceMinor } : {}),
      ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.size !== undefined ? { size: input.size } : {}),
      ...stockUpdate,
    }, eq(variants.id, row.variant.id));
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'variant.updated',
      entity: 'variant',
      entityId: row.variant.id,
      details: { fields: Object.keys(input) },
      ip: auditIp(req),
    });
    return { variant: serializeVariant(updated!) };
  });

  app.delete('/vendor/variants/:id', async (req, reply) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    await assertCanMutateCatalog(app.db, store.id, 'edit');
    const { id } = req.params as { id: string };
    const rows = await app.db
      .select({ variant: variants, product: products })
      .from(variants)
      .innerJoin(products, eq(variants.productId, products.id))
      .where(and(eq(variants.id, id), eq(products.storeId, store.id)))
      .limit(1);
    const row = rows[0];
    if (!row) throw notFound('VARIANT_NOT_FOUND', 'variant not found');
    if (row.product.editorialStatus === 'published') {
      throw conflict(
        'VARIANT_LOCKED',
        'cannot delete a variant of a published product; archive the product first',
      );
    }
    await app.db.delete(variants).where(eq(variants.id, row.variant.id));
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'variant.deleted',
      entity: 'variant',
      entityId: row.variant.id,
      details: { productId: row.product.id },
      ip: auditIp(req),
    });
    reply.code(204);
    return null;
  });

  // Images — validated upload to disk with DB references (workorder §5.2 Media).
  app.post('/vendor/products/:id/images', async (req, reply) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const { id } = req.params as { id: string };
    const product = await loadOwnProduct(app, store.id, id);
    if (store.status === 'disabled') {
      throw conflict('STORE_DISABLED', 'disabled stores cannot upload media');
    }
    await assertCanMutateCatalog(app.db, store.id, 'edit');
    const query = parse(vendorImageQuery, req.query);
    if (query.variantId) {
      const [variant] = await app.db.select({ id: variants.id }).from(variants)
        .where(and(eq(variants.id, query.variantId), eq(variants.productId, product.id))).limit(1);
      if (!variant) throw notFound('VARIANT_NOT_FOUND', 'variant not found for this product');
    }

    const existing = await app.db
      .select({ id: productImages.id })
      .from(productImages)
      .where(eq(productImages.productId, product.id));
    if (existing.length >= MAX_IMAGES_PER_PRODUCT) {
      throw conflict(
        'TOO_MANY_IMAGES',
        `at most ${MAX_IMAGES_PER_PRODUCT} images per product`,
      );
    }

    let part: Awaited<ReturnType<typeof req.file>>;
    try {
      part = await req.file({ limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } });
    } catch {
      throw badRequest('UPLOAD_FAILED', 'could not read uploaded file');
    }
    if (!part) throw badRequest('NO_FILE', 'multipart field "file" is required');

    const mime = part.mimetype;
    const ext = ALLOWED_IMAGE_TYPES[mime];
    if (!ext) {
      throw badRequest(
        'UNSUPPORTED_IMAGE',
        'only image/png, image/jpeg and image/webp are accepted',
      );
    }

    let buffer: Buffer;
    try {
      buffer = await part.toBuffer();
    } catch {
      throw badRequest('IMAGE_TOO_LARGE', `image exceeds ${MAX_IMAGE_BYTES} bytes`);
    }
    if (part.file.truncated) {
      throw badRequest('IMAGE_TOO_LARGE', `image exceeds ${MAX_IMAGE_BYTES} bytes`);
    }
    if (buffer.length === 0 || !imageSignatureOk(mime, buffer)) {
      throw badRequest(
        'IMAGE_CONTENT_MISMATCH',
        'file content does not match its declared image type',
      );
    }

    const filename = `${randomUUID()}${ext}`;
    const relPath = uploadKey('products', filename);
    const absPath = resolveUploadPath(relPath);
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, buffer, { flag: 'wx' });
    const [row] = await insertAndFetch(app.db, productImages, {
      productId: product.id,
      path: relPath,
      mimeType: mime,
      byteSize: buffer.length,
      sha256: createHash('sha256').update(buffer).digest('hex'),
      position: existing.length,
      variantId: query.variantId ?? null,
    });
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'image.uploaded',
      entity: 'product_image',
      entityId: row!.id,
      details: { productId: product.id, bytes: buffer.length, variantId: query.variantId ?? null },
      ip: auditIp(req),
    });
    reply.code(201);
    return {
      image: {
        id: row!.id,
        path: row!.path,
        mimeType: row!.mimeType,
        byteSize: row!.byteSize,
        position: row!.position,
        variantId: row!.variantId,
      },
    };
  });

  app.delete('/vendor/images/:id', async (req, reply) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    await assertCanMutateCatalog(app.db, store.id, 'edit');
    const { id } = req.params as { id: string };
    const rows = await app.db
      .select({ image: productImages, product: products })
      .from(productImages)
      .innerJoin(products, eq(productImages.productId, products.id))
      .where(and(eq(productImages.id, id), eq(products.storeId, store.id)))
      .limit(1);
    const row = rows[0];
    if (!row) throw notFound('IMAGE_NOT_FOUND', 'image not found');
    await app.db
      .delete(productImages)
      .where(eq(productImages.id, row.image.id));
    try { await fs.rm(resolveUploadPath(row.image.path), { force: true }); }
    catch (err) {
      if (!(err instanceof Error && (err.message.startsWith('invalid managed upload') || err.message.includes('escapes UPLOAD_ROOT')))) throw err;
    }
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'image.deleted',
      entity: 'product_image',
      entityId: row.image.id,
      details: { productId: row.product.id },
      ip: auditIp(req),
    });
    reply.code(204);
    return null;
  });
}
