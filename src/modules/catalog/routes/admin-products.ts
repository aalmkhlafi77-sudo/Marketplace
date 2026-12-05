import { MAX_VARIANTS_PER_PRODUCT } from '../product-limits.js';
import { assertCityAssignment } from '../../vendors/city-assignment.js';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  brands,
  catalogAttributes,
  categories,
  categoryAttributes,
  measurementUnits,
  orderItems,
  productAttributeValues,
  productImages,
  products,
  reservations,
  stores,
  variants,
  variantAttributeValues,
} from '../../../db/schema.mysql.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { isUniqueViolation, withSnapshotRetry } from '../../../server/mysql-errors.js';
import { deleteAndFetch, insertAndFetch, updateAndFetch } from '../../../server/mysql-queries.js';
import { resolveUploadPath, uploadKey } from '../../../server/uploads.js';
import { getProfile } from '../../core/profile-read.js';
import { containsLike } from '../../../server/mysql-search.js';
import { assertAvailabilityState, assertStoreCanPublish, assertVariantStock, type AvailabilityState } from '../product-rules.js';
import { assertCanCreateProductTx, syncStoreQuotaFlagsTx } from '../../subscriptions/lifecycle.js';

const id = z.string().uuid();
const variantAttributeValueSchema = z.object({ attributeId: id, value: z.string().trim().min(1).max(500) });
export const variantSchema = z.object({
  id: id.optional(),
  sku: z.string().trim().min(1).max(64),
  color: z.string().trim().min(1).max(60).nullish(),
  size: z.string().trim().min(1).max(60).nullish(),
  priceMinor: z.number().int().min(0).max(9_000_000_000),
  compareAtPriceMinor: z.number().int().min(1).max(9_000_000_000).nullish(),
  stockOnHand: z.number().int().min(0).max(1_000_000_000).nullish().optional(),
  attributeValues: z.array(variantAttributeValueSchema).max(20).default([]),
});
const attributeValueSchema = z.object({ attributeId: id, value: z.string().trim().min(1).max(500) });
export const attributeSettingsSchema = z.array(z.object({ attributeId: id, showOnProduct: z.boolean(), useInVariants: z.boolean() })).max(50).nullable();
const productFields = z.object({
  storeId: id,
  title: z.string().trim().min(2).max(160),
  slug: z.string().trim().min(3).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  description: z.string().max(5000).default(''),
  shortDescription: z.string().max(1000).default(''),
  attributeSettings: attributeSettingsSchema.default(null),
  categoryId: id.nullish(),
  brandId: id.nullish(),
  unitId: id.nullish(),
  cityId: id.nullish(),
  productType: z.enum(['simple', 'variable']),
  showPrice: z.boolean().default(true),
  availabilityState: z.enum(['available', 'unavailable_hidden', 'coming_soon']).default('available'),
  editorialStatus: z.enum(['draft', 'published', 'archived']).default('draft'),
  variants: z.array(variantSchema).min(1).max(MAX_VARIANTS_PER_PRODUCT),
  attributeValues: z.array(attributeValueSchema).max(50).default([]),
});
export const productInput = productFields.superRefine((value, ctx) => {
  if (value.productType === 'simple' && value.variants.length !== 1) {
    ctx.addIssue({ code: 'custom', path: ['variants'], message: 'Simple products require exactly one variant.' });
  }
  if (value.productType === 'variable' && value.variants.length < 2) {
    ctx.addIssue({ code: 'custom', path: ['variants'], message: 'Variable products require at least two variants.' });
  }
  if (new Set(value.variants.map((variant) => variant.sku)).size !== value.variants.length) {
    ctx.addIssue({ code: 'custom', path: ['variants'], message: 'Variant SKUs must be unique per product.' });
  }
  value.variants.forEach((variant, index) => {
    if (variant.compareAtPriceMinor != null && variant.compareAtPriceMinor <= variant.priceMinor) ctx.addIssue({ code: 'custom', path: ['variants', index, 'compareAtPriceMinor'], message: 'Regular price must exceed the sale price.' });
    const attributeIds = variant.attributeValues.map((entry) => entry.attributeId);
    if (new Set(attributeIds).size !== attributeIds.length) ctx.addIssue({ code: 'custom', path: ['variants', index, 'attributeValues'], message: 'A variant can have only one value per attribute.' });
  });
  const combinationKeys = value.variants.map((variant) => JSON.stringify([
    ...(variant.color ? [['color', variant.color]] : []), ...(variant.size ? [['size', variant.size]] : []),
    ...variant.attributeValues.map((entry) => [entry.attributeId, entry.value]),
  ].sort(([a], [b]) => String(a).localeCompare(String(b)))));
  if (new Set(combinationKeys).size !== combinationKeys.length) {
    ctx.addIssue({ code: 'custom', path: ['variants'], message: 'Variant attribute combinations must be unique.' });
  }
  const attributePairs = value.attributeValues.map((attribute) => `${attribute.attributeId}:${attribute.value}`);
  if (new Set(attributePairs).size !== attributePairs.length) {
    ctx.addIssue({ code: 'custom', path: ['attributeValues'], message: 'Duplicate values are not allowed for the same attribute.' });
  }
});

// Declare patch fields explicitly instead of partialing productFields: create-schema
// defaults must never be applied to omitted fields in a PATCH request.
export const patchInput = z.object({
  storeId: id.optional(),
  title: z.string().trim().min(2).max(160).optional(),
  slug: z.string().trim().min(3).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  description: z.string().max(5000).optional(),
  shortDescription: z.string().max(1000).optional(),
  attributeSettings: attributeSettingsSchema.optional(),
  categoryId: id.nullish().optional(),
  brandId: id.nullish().optional(),
  unitId: id.nullish().optional(),
  cityId: id.nullish().optional(),
  productType: z.enum(['simple', 'variable']).optional(),
  showPrice: z.boolean().optional(),
  availabilityState: z.enum(['available', 'unavailable_hidden', 'coming_soon']).optional(),
  editorialStatus: z.enum(['draft', 'published', 'archived']).optional(),
  attributeValues: z.array(attributeValueSchema).max(50).optional(),
  variants: z.array(variantSchema).min(1).max(20).optional(),
});
const listQuery = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  category: id.optional(),
  brand: id.optional(),
  productType: z.enum(['simple', 'variable']).optional(),
  editorialStatus: z.enum(['draft', 'pending_review', 'published', 'rejected', 'archived']).optional(),
  availabilityState: z.enum(['available', 'unavailable_hidden', 'coming_soon']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

const imageTypes: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };
export async function saveProductImage(req: FastifyRequest) {
  let part: Awaited<ReturnType<typeof req.file>>;
  try { part = await req.file({ limits: { fileSize: 5 * 1024 * 1024, files: 1 } }); }
  catch { throw badRequest('UPLOAD_FAILED', 'could not read image upload'); }
  if (!part) throw badRequest('NO_FILE', 'multipart field "file" is required');

  let buffer: Buffer;
  try { buffer = await part.toBuffer(); }
  catch { throw badRequest('IMAGE_TOO_LARGE', 'image exceeds 5 MB'); }
  if (part.file.truncated) throw badRequest('IMAGE_TOO_LARGE', 'image exceeds 5 MB');
  return saveProductImageBuffer(part.mimetype, buffer);
}

/** Shared managed product storage for single uploads and atomic quick-product saves. */
export async function saveProductImageBuffer(mime: string, buffer: Buffer) {
  const ext = imageTypes[mime];
  if (!ext) throw badRequest('UNSUPPORTED_IMAGE', 'only PNG, JPEG and WebP images are accepted');
  if (buffer.length > 5 * 1024 * 1024) throw badRequest('IMAGE_TOO_LARGE', 'image exceeds 5 MB');
  const valid = (mime === 'image/png' && buffer.length > 8 && buffer.subarray(0, 4).toString('hex') === '89504e47')
    || (mime === 'image/jpeg' && buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    || (mime === 'image/webp' && buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP');
  if (!buffer.length || !valid) throw badRequest('IMAGE_CONTENT_MISMATCH', 'file content does not match its declared image type');
  const relativePath = uploadKey('products', `${randomUUID()}${ext}`);
  await fs.mkdir(path.dirname(resolveUploadPath(relativePath)), { recursive: true });
  try { await fs.writeFile(resolveUploadPath(relativePath), buffer, { flag: 'wx' }); }
  catch (error) { await fs.rm(resolveUploadPath(relativePath), { force: true }); throw error; }
  return { path: relativePath, mimeType: mime, byteSize: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex') };
}
async function removeUpload(relativePath: string) {
  try { await fs.rm(resolveUploadPath(relativePath), { force: true }); }
  catch (err) {
    if (err instanceof Error && (err.message.startsWith('invalid managed upload') || err.message.includes('escapes UPLOAD_ROOT'))) return;
    throw err;
  }
}
async function removeUploadAfterCommit(app: FastifyInstance, relativePath: string) {
  try { await removeUpload(relativePath); }
  catch (err) { app.log.error({ err, relativePath }, 'product upload cleanup failed after database commit'); }
}
function uniqueError(err: unknown): never {
  if (isUniqueViolation(err)) throw conflict('DUPLICATE_CATALOG_VALUE', 'slug or SKU already exists');
  throw err;
}
export async function assertReferences(app: FastifyInstance, input: { storeId?: string | null; categoryId?: string | null; brandId?: string | null; unitId?: string | null }) {
  if (input.storeId && !(await app.db.select({ id: stores.id }).from(stores).where(eq(stores.id, input.storeId)).limit(1))[0]) throw badRequest('STORE_NOT_FOUND', 'unknown store');
  if (input.categoryId && !(await app.db.select({ id: categories.id }).from(categories).where(eq(categories.id, input.categoryId)).limit(1))[0]) throw badRequest('CATEGORY_NOT_FOUND', 'unknown category');
  if (input.brandId && !(await app.db.select({ id: brands.id }).from(brands).where(eq(brands.id, input.brandId)).limit(1))[0]) throw badRequest('BRAND_NOT_FOUND', 'unknown brand');
  if (input.unitId && !(await app.db.select({ id: measurementUnits.id }).from(measurementUnits).where(eq(measurementUnits.id, input.unitId)).limit(1))[0]) throw badRequest('UNIT_NOT_FOUND', 'unknown unit');
}
export async function validateAttributes(app: FastifyInstance, values: Array<{ attributeId: string; value: string }>) {
  if (!values.length) return;
  const attributeIds = [...new Set(values.map((value) => value.attributeId))];
  const rows = await app.db.select().from(catalogAttributes).where(inArray(catalogAttributes.id, attributeIds));
  if (rows.length !== attributeIds.length) throw badRequest('ATTRIBUTE_NOT_FOUND', 'one or more attributes are no longer available');
  for (const item of values) {
    const attribute = rows.find((row) => row.id === item.attributeId)!;
    const value = item.value.trim();
    if (attribute.valueType === 'number' && (value === '' || !Number.isFinite(Number(value)))) throw badRequest('INVALID_ATTRIBUTE_VALUE', `${attribute.name} must be numeric`);
    if (attribute.valueType === 'boolean' && value !== 'true' && value !== 'false') throw badRequest('INVALID_ATTRIBUTE_VALUE', `${attribute.name} must be true or false`);
    if (attribute.valueType === 'select' && !attribute.options.includes(value)) throw badRequest('INVALID_ATTRIBUTE_VALUE', `${attribute.name} must use one of its configured options`);
  }
}
export async function validateVariantAttributes(app: FastifyInstance, variantsInput: Array<z.infer<typeof variantSchema>>) {
  const values = variantsInput.flatMap((variant) => variant.attributeValues);
  await validateAttributes(app, values);
  const attributeIds = [...new Set(values.map((item) => item.attributeId))];
  if (!attributeIds.length) return;
  const rows = await app.db.select().from(catalogAttributes).where(inArray(catalogAttributes.id, attributeIds));
  if (rows.some((attribute) => !attribute.useInVariants)) throw badRequest('ATTRIBUTE_NOT_VARIANT', 'variant dimensions must be marked for variant use');
}
export async function validateProductAttributeSettings(app: FastifyInstance, input: z.infer<typeof productInput>) {
  if (input.attributeSettings === null) return; // Legacy products keep platform defaults.
  const settings = input.attributeSettings;
  if (new Set(settings.map(item => item.attributeId)).size !== settings.length) throw badRequest('DUPLICATE_ATTRIBUTE_SETTING', 'attribute settings must be unique');
  const rows = settings.length ? await app.db.select().from(catalogAttributes).where(inArray(catalogAttributes.id, settings.map(item => item.attributeId))) : [];
  if (rows.length !== settings.length) throw badRequest('ATTRIBUTE_NOT_FOUND', 'unknown configured attribute');
  for (const setting of settings) {
    const attribute = rows.find(row => row.id === setting.attributeId)!;
    if ((setting.useInVariants && !attribute.useInVariants) || (setting.showOnProduct && !attribute.showOnProduct)) throw badRequest('ATTRIBUTE_POLICY', 'product settings cannot exceed platform attribute permissions');
    const selected = input.attributeValues.filter(item => item.attributeId === setting.attributeId);
    if (attribute.valueType === 'boolean' && selected.length > 1) throw badRequest('INVALID_ATTRIBUTE_VALUE', 'boolean attributes accept one value');
  }
  for (const value of input.variants.flatMap(variant => variant.attributeValues)) {
    const setting = settings.find(item => item.attributeId === value.attributeId);
    if (!setting?.useInVariants || !input.attributeValues.some(item => item.attributeId === value.attributeId && item.value === value.value)) throw badRequest('VARIANT_ATTRIBUTE_SELECTION', 'variant values must belong to selected variant attributes');
  }
}

export async function validateAttributeCategoryScope(app: FastifyInstance, categoryId: string | null | undefined, values: Array<{ attributeId: string; value: string }>) {
  const attributeIds = [...new Set(values.map((item) => item.attributeId))];
  if (!attributeIds.length) return;
  const mappings = await app.db.select().from(categoryAttributes).where(inArray(categoryAttributes.attributeId, attributeIds));
  const restrictedIds = [...new Set(mappings.map((mapping) => mapping.attributeId))];
  if (!restrictedIds.length) return;
  if (!categoryId) throw badRequest('ATTRIBUTE_CATEGORY_MISMATCH', 'category-scoped attributes require a matching product category');
  const ancestry = await app.db.execute(sql`WITH RECURSIVE category_ancestry(id, parent_id) AS (SELECT id, parent_id FROM categories WHERE id = ${categoryId} UNION ALL SELECT parent.id, parent.parent_id FROM categories AS parent INNER JOIN category_ancestry AS child ON parent.id = child.parent_id) SELECT id FROM category_ancestry`);
  const [ancestryRows] = ancestry as unknown as [Array<{ id: string }>, unknown];
  const ancestryIds = new Set(ancestryRows.map((row) => row.id));
  if (restrictedIds.some((attributeId) => !mappings.some((mapping) => mapping.attributeId === attributeId && ancestryIds.has(mapping.categoryId)))) throw badRequest('ATTRIBUTE_CATEGORY_MISMATCH', 'one or more attributes are not assigned to this product category');
}

export function productValues(input: z.infer<typeof productInput>, slug: string) {
  return {
    storeId: input.storeId,
    title: input.title,
    slug,
    description: input.description,
    shortDescription: input.shortDescription,
    attributeSettings: input.attributeSettings,
    editorialStatus: input.editorialStatus,
    productType: input.productType,
    showPrice: input.showPrice,
    categoryId: input.categoryId ?? null,
    brandId: input.brandId ?? null,
    unitId: input.unitId ?? null,
    cityId: input.cityId ?? null,
    availabilityState: input.availabilityState,
    updatedAt: new Date(),
  };
}

export function registerAdminProductRoutes(app: FastifyInstance): void {
  app.get('/admin/products', async (req) => {
    requireRole(req, 'admin');
    const query = parse(listQuery, req.query);
    const conditions = [];
    if (query.q) conditions.push(or(containsLike(products.title, query.q), containsLike(products.slug, query.q))!);
    if (query.category) conditions.push(eq(products.categoryId, query.category));
    if (query.brand) conditions.push(eq(products.brandId, query.brand));
    if (query.productType) conditions.push(eq(products.productType, query.productType));
    if (query.editorialStatus) conditions.push(eq(products.editorialStatus, query.editorialStatus));
    if (query.availabilityState) conditions.push(eq(products.availabilityState, query.availabilityState));
    const where = conditions.length ? and(...conditions) : undefined;
    const totalRows = await app.db.select({ total: count() }).from(products).where(where);
    const rows = await app.db.select({ product: products, storeName: stores.name, storeSlug: stores.slug, categoryName: categories.name, brandName: brands.name })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(brands, eq(products.brandId, brands.id))
      .where(where)
      .orderBy(desc(products.updatedAt), asc(products.title))
      .limit(query.limit).offset(query.offset);
    const productIds = rows.map((row) => row.product.id);
    const variantRows = productIds.length ? await app.db.select().from(variants).where(inArray(variants.productId, productIds)).orderBy(asc(variants.position)) : [];
    const imageRows = productIds.length ? await app.db.select().from(productImages).where(inArray(productImages.productId, productIds)).orderBy(asc(productImages.position)) : [];
    return {
      products: rows.map((row) => ({
        ...row.product,
        store: { slug: row.storeSlug, name: row.storeName },
        categoryName: row.categoryName,
        brandName: row.brandName,
        variants: variantRows.filter((variant) => variant.productId === row.product.id),
        images: imageRows.filter((image) => image.productId === row.product.id),
      })),
      total: totalRows[0]?.total ?? 0,
      limit: query.limit,
      offset: query.offset,
    };
  });

  app.get('/admin/products/:id', async (req) => {
    requireRole(req, 'admin');
    const { id: productId } = req.params as { id: string };
    const rows = await app.db.select({ product: products, storeName: stores.name, storeSlug: stores.slug })
      .from(products).innerJoin(stores, eq(products.storeId, stores.id)).where(eq(products.id, productId)).limit(1);
    const row = rows[0];
    if (!row) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    const variantRows = await app.db.select().from(variants).where(eq(variants.productId, productId)).orderBy(asc(variants.position));
    const variantValueRows = variantRows.length ? await app.db.select().from(variantAttributeValues).where(inArray(variantAttributeValues.variantId, variantRows.map((item) => item.id))) : [];
    const imageRows = await app.db.select().from(productImages).where(eq(productImages.productId, productId)).orderBy(asc(productImages.position));
    const attributeRows = await app.db.select({ value: productAttributeValues, attribute: catalogAttributes })
      .from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id))
      .where(eq(productAttributeValues.productId, productId)).orderBy(asc(catalogAttributes.name));
    return {
      product: { ...row.product, store: { name: row.storeName, slug: row.storeSlug }, variants: variantRows.map((variant) => ({ ...variant, attributeValues: variantValueRows.filter((item) => item.variantId === variant.id).map(({ attributeId, value }) => ({ attributeId, value })) })), images: imageRows,
        attributeValues: attributeRows.map(({ value, attribute }) => ({ attributeId: attribute.id, name: attribute.name, valueType: attribute.valueType, options: attribute.options, value: value.value })) },
    };
  });

  app.post('/admin/products', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const input = parse(productInput, req.body);
    const profile = await getProfile(app.db);
    if (!profile) throw conflict('PROFILE_NOT_FOUNDED', 'founding profile missing');
    assertAvailabilityState(profile, input.availabilityState as AvailabilityState);
    await assertReferences(app, input);
    await validateAttributes(app, input.attributeValues);
    await validateVariantAttributes(app, input.variants);
    await validateProductAttributeSettings(app, input);
    await validateAttributeCategoryScope(app, input.categoryId, [...input.attributeValues, ...input.variants.flatMap((variant) => variant.attributeValues)]);
    const store = (await app.db.select().from(stores).where(eq(stores.id, input.storeId)).limit(1))[0]!;
    if (input.editorialStatus === 'published') assertStoreCanPublish(store.status);
    const stocks = input.variants.map((variant) => assertVariantStock(profile, variant.stockOnHand));
    const slug = input.slug ?? `product-${randomUUID().slice(0, 8)}`;
    try {
      const created = await app.db.transaction(async (tx) => {
        if (input.editorialStatus !== 'archived') {
          await assertCanCreateProductTx(tx, input.storeId);
        }
        await assertCityAssignment(tx, input.cityId);
        const [product] = await insertAndFetch(tx, products, productValues(input, slug));
        const variantRows = await insertAndFetch(tx, variants, input.variants.map((variant, position) => ({
          productId: product!.id, sku: variant.sku, color: variant.color ?? null, size: variant.size ?? null,
          priceMinor: variant.priceMinor, compareAtPriceMinor: variant.compareAtPriceMinor ?? null, stockOnHand: stocks[position] ?? null, stockReserved: stocks[position] === null ? null : 0, position,
        })));
        const variantValueRows = variantRows.flatMap((variant, index) => input.variants[index]!.attributeValues.map((item) => ({ variantId: variant.id, ...item })));
        if (variantValueRows.length) await tx.insert(variantAttributeValues).values(variantValueRows);
        if (input.attributeValues.length) await tx.insert(productAttributeValues).values(input.attributeValues.map((value) => ({ productId: product!.id, ...value })));
        return { product: product!, variants: variantRows };
      });
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'admin.product.created', entity: 'product', entityId: created.product.id, details: { slug, productType: input.productType, variants: created.variants.length }, ip: auditIp(req) });
      reply.code(201);
      return created;
    } catch (err) { uniqueError(err); }
  });

  app.patch('/admin/products/:id', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id: productId } = req.params as { id: string };
    const patch = parse(patchInput, req.body);
    const existingRows = await app.db.select().from(products).where(eq(products.id, productId)).limit(1);
    const current = existingRows[0];
    if (!current) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    const currentVariants = await app.db.select().from(variants).where(eq(variants.productId, productId)).orderBy(asc(variants.position));
    const currentVariantValues = currentVariants.length ? await app.db.select().from(variantAttributeValues).where(inArray(variantAttributeValues.variantId, currentVariants.map((item) => item.id))) : [];
    const currentVariantsWithValues = currentVariants.map((variant) => ({ ...variant, attributeValues: currentVariantValues.filter((item) => item.variantId === variant.id).map(({ attributeId, value }) => ({ attributeId, value })) }));
    const currentAttributes = await app.db.select().from(productAttributeValues).where(eq(productAttributeValues.productId, productId));
    const merged = parse(productInput, {
      ...current,
      ...patch,
      slug: patch.slug ?? current.slug,
      variants: patch.variants ?? currentVariantsWithValues,
      attributeValues: patch.attributeValues ?? currentAttributes,
    });
    const profile = await getProfile(app.db);
    if (!profile) throw conflict('PROFILE_NOT_FOUNDED', 'founding profile missing');
    assertAvailabilityState(profile, merged.availabilityState as AvailabilityState);
    await assertReferences(app, merged);
    await validateAttributes(app, merged.attributeValues);
    await validateVariantAttributes(app, merged.variants);
    await validateProductAttributeSettings(app, merged);
    await validateAttributeCategoryScope(app, merged.categoryId, [...merged.attributeValues, ...merged.variants.flatMap((variant) => variant.attributeValues)]);
    const currentVariantIds = new Set(currentVariants.map((variant) => variant.id));
    if (merged.variants.some((variant) => variant.id && !currentVariantIds.has(variant.id))) throw badRequest('INVALID_VARIANT_ID', 'variant id does not belong to this product');
    const variantIds = merged.variants.flatMap((variant) => variant.id ? [variant.id] : []);
    if (new Set(variantIds).size !== variantIds.length) throw badRequest('DUPLICATE_VARIANT_ID', 'variant ids must be unique');
    const store = (await app.db.select().from(stores).where(eq(stores.id, merged.storeId)).limit(1))[0]!;
    if (merged.editorialStatus === 'published') assertStoreCanPublish(store.status);
    const stocks = merged.variants.map((variant) => assertVariantStock(profile, variant.stockOnHand));
    if (patch.variants) {
      const variantIds = currentVariants.map((variant) => variant.id);
      if (variantIds.length) {
        const ordered = await app.db.select({ id: orderItems.id }).from(orderItems).where(inArray(orderItems.variantId, variantIds)).limit(1);
        const reserved = await app.db.select({ id: reservations.id }).from(reservations).where(inArray(reservations.variantId, variantIds)).limit(1);
        if (ordered.length || reserved.length) throw conflict('VARIANTS_HAVE_HISTORY', 'variants with order or reservation history cannot be replaced');
      }
    }
    try {
      const updated = await withSnapshotRetry(() => app.db.transaction(async (tx) => {
        const storeIds = [...new Set([current.storeId, merged.storeId])].sort();
        for (const storeId of storeIds) {
          await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update');
        }
        const [lockedProduct] = await tx.select({ cityId: products.cityId, storeId: products.storeId, editorialStatus: products.editorialStatus })
          .from(products).where(eq(products.id, productId)).for('update');
        if (!lockedProduct) throw notFound('PRODUCT_NOT_FOUND', 'unknown product');
        if (lockedProduct.storeId !== current.storeId || lockedProduct.editorialStatus !== current.editorialStatus) {
          throw conflict('PRODUCT_CHANGED', 'تغيّر المنتج أثناء التعديل. حدّث الصفحة وحاول مجدداً.');
        }
        const storeChanged = lockedProduct.storeId !== merged.storeId;
        const wasCounted = lockedProduct.editorialStatus !== 'archived';
        const willCount = merged.editorialStatus !== 'archived';
        if (willCount && (storeChanged || !wasCounted)) await assertCanCreateProductTx(tx, merged.storeId);
        await assertCityAssignment(tx, merged.cityId, lockedProduct.cityId);
        const [product] = await updateAndFetch(tx, products, productValues(merged, merged.slug ?? current.slug), eq(products.id, productId));
        let variantRows = currentVariants;
        if (patch.variants) {
          const retainedIds = new Set(merged.variants.flatMap((variant) => variant.id ? [variant.id] : []));
          const removedIds = currentVariants.filter((variant) => !retainedIds.has(variant.id)).map((variant) => variant.id);
          if (removedIds.length) await tx.delete(variants).where(inArray(variants.id, removedIds));
          variantRows = [];
          for (let position = 0; position < merged.variants.length; position += 1) {
            const variant = merged.variants[position]!;
            const values = { sku: variant.sku, color: variant.color ?? null, size: variant.size ?? null, priceMinor: variant.priceMinor, stockOnHand: stocks[position] ?? null, stockReserved: stocks[position] === null ? null : 0, position };
            let saved;
            if (variant.id) {
              await tx.update(variants).set(values).where(and(eq(variants.id, variant.id), eq(variants.productId, productId)));
              saved = currentVariants.find((item) => item.id === variant.id)!;
            } else {
              const [inserted] = await insertAndFetch(tx, variants, { productId, ...values });
              saved = inserted!;
            }
            variantRows.push({ ...saved, ...values });
            await tx.delete(variantAttributeValues).where(eq(variantAttributeValues.variantId, saved.id));
            if (variant.attributeValues.length) await tx.insert(variantAttributeValues).values(variant.attributeValues.map((item) => ({ variantId: saved.id, ...item })));
          }
        }
        if (patch.attributeValues) {
          await tx.delete(productAttributeValues).where(eq(productAttributeValues.productId, productId));
          if (merged.attributeValues.length) await tx.insert(productAttributeValues).values(merged.attributeValues.map((value) => ({ productId, ...value })));
        }
        if (wasCounted && (storeChanged || !willCount)) await syncStoreQuotaFlagsTx(tx, lockedProduct.storeId, auth.user.id);
        return { product: product!, variants: variantRows };
      }));
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'admin.product.updated', entity: 'product', entityId: productId, details: { fields: Object.keys(patch) }, ip: auditIp(req) });
      return updated;
    } catch (err) { uniqueError(err); }
  });

  app.delete('/admin/products/:id', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id: productId } = req.params as { id: string };
    const product = (await app.db.select().from(products).where(eq(products.id, productId)).limit(1))[0];
    if (!product) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    if (product.editorialStatus !== 'archived') throw conflict('ARCHIVE_FIRST', 'archive a product before permanently deleting it');
    const variantRows = await app.db.select({ id: variants.id }).from(variants).where(eq(variants.productId, productId));
    const variantIds = variantRows.map((variant) => variant.id);
    if (variantIds.length) {
      const ordered = await app.db.select({ id: orderItems.id }).from(orderItems).where(inArray(orderItems.variantId, variantIds)).limit(1);
      const reserved = await app.db.select({ id: reservations.id }).from(reservations).where(inArray(reservations.variantId, variantIds)).limit(1);
      if (ordered.length || reserved.length) throw conflict('PRODUCT_HAS_HISTORY', 'products with order or reservation history must remain archived');
    }
    const images = await app.db.select({ path: productImages.path }).from(productImages).where(eq(productImages.productId, productId));
    await app.db.transaction(async (tx) => {
      await tx.delete(products).where(eq(products.id, productId));
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'admin.product.deleted', entity: 'product', entityId: productId, details: { slug: product.slug }, ip: auditIp(req) });
    });
    await Promise.all(images.map((image) => removeUploadAfterCommit(app, image.path)));
    reply.code(204);
    return null;
  });

  app.post('/admin/products/:id/images', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id: productId } = req.params as { id: string };
    const product = (await app.db.select({ id: products.id }).from(products).where(eq(products.id, productId)).limit(1))[0];
    if (!product) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    const { colorValue, variantId } = req.query as { colorValue?: string; variantId?: string };
    if (colorValue && colorValue.length > 80) throw badRequest('INVALID_COLOR_OPTION', 'color option is too long');
    if (variantId) {
      const variant = await app.db.select({ id: variants.id }).from(variants).where(and(eq(variants.id, variantId), eq(variants.productId, productId))).limit(1);
      if (!variant[0]) throw badRequest('INVALID_VARIANT_ID', 'image variant must belong to this product');
    }
    if (colorValue) {
      const sharedColor = await app.db.select({ value: productAttributeValues.value }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).where(and(eq(productAttributeValues.productId, productId), eq(catalogAttributes.slug, 'color'), eq(productAttributeValues.value, colorValue))).limit(1);
      const variantColor = variantId ? await app.db.select({ id: variants.id }).from(variants).where(and(eq(variants.id, variantId), eq(variants.productId, productId), eq(variants.color, colorValue))).limit(1) : [];
      if (!sharedColor[0] && !variantColor[0]) throw badRequest('INVALID_COLOR_OPTION', 'image color must be one of the product color options');
    }
    const current = await app.db.select({ id: productImages.id }).from(productImages).where(eq(productImages.productId, productId));
    if (current.length >= 8) throw conflict('TOO_MANY_IMAGES', 'at most 8 images per product');
    const image = await saveProductImage(req);
    try {
      const row = await app.db.transaction(async (tx) => {
        const [inserted] = await insertAndFetch(tx, productImages, { productId, ...image, colorValue: colorValue ?? null, variantId: variantId ?? null, position: current.length });
        await writeAudit(tx, { actorUserId: auth.user.id, action: 'admin.product.image_uploaded', entity: 'product_image', entityId: inserted!.id, details: { productId, bytes: image.byteSize, sha256: image.sha256 }, ip: auditIp(req) });
        return inserted!;
      });
      reply.code(201);
      return { image: row };
    } catch (err) {
      await removeUpload(image.path);
      throw err;
    }
  });

  app.delete('/admin/images/:id', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id: imageId } = req.params as { id: string };
    const image = await app.db.transaction(async (tx) => {
      const [deleted] = await deleteAndFetch(tx, productImages, eq(productImages.id, imageId));
      if (!deleted) throw notFound('IMAGE_NOT_FOUND', 'image not found');
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'admin.product.image_deleted', entity: 'product_image', entityId: imageId, details: { productId: deleted.productId }, ip: auditIp(req) });
      return deleted;
    });
    await removeUploadAfterCommit(app, image.path);
    reply.code(204);
    return null;
  });
}
