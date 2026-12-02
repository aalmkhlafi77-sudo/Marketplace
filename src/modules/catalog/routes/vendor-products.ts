import { assertCityAssignment } from '../../vendors/city-assignment.js';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { asc, desc, eq, and, inArray, or, count } from 'drizzle-orm';
import { z } from 'zod';
import {
  productImages,
  products,
  stores,
  variants,
  productAttributeValues,
  variantAttributeValues,
} from '../../../db/schema.mysql.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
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
import { assertReferences, productInput, productValues, validateAttributes, validateAttributeCategoryScope, validateVariantAttributes } from './admin-products.js';

const MAX_IMAGES_PER_PRODUCT = 8;
const vendorImageQuery = z.object({ variantId: z.string().uuid().optional() });
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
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
  categoryId: z.string().uuid().nullish(),
  brandId: z.string().uuid().nullish(),
  unitId: z.string().uuid().nullish(),
  cityId: z.string().uuid().nullish(),
  productType: z.enum(['simple', 'variable']).default('simple'),
  showPrice: z.boolean().default(true),
  availabilityState: z.enum(['available', 'unavailable_hidden', 'coming_soon']).default('available'),
  attributeValues: z.array(attributeValueInput).max(50).default([]),
  variants: z.array(variantInput).min(1).max(20),
});

const patchSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  description: z.string().max(5000).optional(),
  categoryId: z.string().uuid().nullish(),
  brandId: z.string().uuid().nullish(),
  unitId: z.string().uuid().nullish(),
  cityId: z.string().uuid().nullish(),
  showPrice: z.boolean().optional(),
  attributeValues: z.array(attributeValueInput).max(50).optional(),
  availabilityState: z.enum(['available', 'unavailable_hidden', 'coming_soon']).optional(),
});

const variantPatchSchema = z.object({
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

    const input = parse(productInput, { ...parse(createSchema, req.body), storeId: store.id, editorialStatus: 'draft' });
    assertAvailabilityState(profile, input.availabilityState as AvailabilityState);
    await assertReferences(app, { storeId: store.id, categoryId: input.categoryId, brandId: input.brandId, unitId: input.unitId });
    await validateAttributes(app, input.attributeValues);
    await validateVariantAttributes(app, input.variants);
    await validateAttributeCategoryScope(app, input.categoryId, [...input.attributeValues, ...input.variants.flatMap((variant) => variant.attributeValues)]);
    const stockValues = input.variants.map((v) => assertVariantStock(profile, v.stockOnHand));
    const slug = input.slug ?? autoProductSlug();

    try {
      const result = await app.db.transaction(async (tx) => {
        await assertCityAssignment(tx, input.cityId);
        const [product] = await insertAndFetch(tx, products, productValues(input, slug));
        if (!product) throw badRequest('CREATE_FAILED', 'product insert failed');
        const variantRows = await insertAndFetch(tx, variants, input.variants.map((v, i) => ({
          productId: product.id,
          sku: v.sku,
          color: v.color ?? null,
          size: v.size ?? null,
          priceMinor: v.priceMinor,
          stockOnHand: stockValues[i] ?? null,
          stockReserved: stockValues[i] === null ? null : 0,
          position: i,
        })));
        const productAttributeRows = input.attributeValues.map((value) => ({ productId: product.id, ...value }));
        if (productAttributeRows.length) await tx.insert(productAttributeValues).values(productAttributeRows);
        const variantValues = variantRows.flatMap((variant, index) => input.variants[index]!.attributeValues.map((value) => ({ variantId: variant.id, ...value })));
        if (variantValues.length) await tx.insert(variantAttributeValues).values(variantValues);
        return { product, variants: variantRows };
      });
      await writeAudit(app.db, {
        actorUserId: auth.user.id,
        action: 'product.created',
        entity: 'product',
        entityId: result.product.id,
        details: { slug: result.product.slug, variants: result.variants.length },
        ip: auditIp(req),
      });
      reply.code(201);
      return {
        product: serializeProduct(result.product),
        variants: result.variants.map(serializeVariant),
      };
    } catch (err) {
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
    if (query.q) conditions.push(or(containsLike(products.title, query.q), containsLike(products.slug, query.q))!);
    if (query.editorialStatus) conditions.push(eq(products.editorialStatus, query.editorialStatus));
    if (query.availabilityState) conditions.push(eq(products.availabilityState, query.availabilityState));
    if (query.productType) conditions.push(eq(products.productType, query.productType));
    if (query.category) conditions.push(eq(products.categoryId, query.category));
    const where = and(...conditions);
    const totals = await app.db.select({ total: count() }).from(products).where(where);
    const rows = await app.db.select().from(products).where(where).orderBy(desc(products.updatedAt), asc(products.title)).limit(query.limit).offset(query.offset);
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
    const product = await loadOwnProduct(app, store.id, id);
    const profile = await getProfile(app.db);
    if (!profile) throw conflict('PROFILE_NOT_FOUNDED', 'founding profile missing');
    if (store.status === 'disabled') throw conflict('STORE_DISABLED', 'disabled stores cannot edit products');
    const input = parse(patchSchema, req.body);
    if (input.availabilityState) assertAvailabilityState(profile, input.availabilityState as AvailabilityState);
    await assertReferences(app, { storeId: store.id, categoryId: input.categoryId, brandId: input.brandId, unitId: input.unitId });
    if (input.attributeValues !== undefined) {
      await validateAttributes(app, input.attributeValues);
      await validateAttributeCategoryScope(app, input.categoryId !== undefined ? input.categoryId : product.categoryId, input.attributeValues);
    }
    const updated = await app.db.transaction(async (tx) => {
      const needsReview = product.editorialStatus !== 'draft' && product.editorialStatus !== 'archived';
      const [lockedProduct] = await tx.select({ cityId: products.cityId }).from(products).where(eq(products.id, product.id)).for('update');
      if (!lockedProduct) throw notFound('PRODUCT_NOT_FOUND', 'unknown product');
      await assertCityAssignment(tx, input.cityId, lockedProduct.cityId);
      await tx.update(products).set({
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.brandId !== undefined ? { brandId: input.brandId } : {}),
        ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
        ...(input.cityId !== undefined ? { cityId: input.cityId } : {}),
        ...(input.showPrice !== undefined ? { showPrice: input.showPrice } : {}),
        ...(input.availabilityState !== undefined ? { availabilityState: input.availabilityState } : {}),
        ...(needsReview ? { editorialStatus: 'draft', reviewNote: null, reviewedBy: null, reviewedAt: null } : {}),
        updatedAt: new Date(),
      }).where(eq(products.id, product.id));
      if (input.attributeValues !== undefined) {
        await tx.delete(productAttributeValues).where(eq(productAttributeValues.productId, product.id));
        if (input.attributeValues.length) await tx.insert(productAttributeValues).values(input.attributeValues.map((value) => ({ productId: product.id, ...value })));
      }
      return (await tx.select().from(products).where(eq(products.id, product.id)).limit(1))[0]!;
    });
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'product.updated',
      entity: 'product',
      entityId: product.id,
      details: { fields: Object.keys(input) },
      ip: auditIp(req),
    });
    return { product: serializeProduct(updated!) };
  });

  app.post('/vendor/products/:id/publish', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const { id } = req.params as { id: string };
    const product = await loadOwnProduct(app, store.id, id);
    assertStoreCanPublish(store.status);
    if (product.editorialStatus === 'published') throw conflict('ALREADY_PUBLISHED', 'product is already published');
    if (product.editorialStatus === 'pending_review') throw conflict('ALREADY_PENDING_REVIEW', 'product is already awaiting review');
    const [updated] = await updateAndFetch(app.db, products, { editorialStatus: 'pending_review', reviewNote: null, reviewedBy: null, reviewedAt: null, updatedAt: new Date() }, eq(products.id, product.id));
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'product.submitted_for_review',
      entity: 'product',
      entityId: product.id,
      details: { storeStatus: store.status },
      ip: auditIp(req),
    });
    return { product: serializeProduct(updated!) };
  });

  app.post('/vendor/products/:id/archive', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const { id } = req.params as { id: string };
    const product = await loadOwnProduct(app, store.id, id);
    if (product.editorialStatus === 'archived') {
      throw conflict('ALREADY_ARCHIVED', 'product is already archived');
    }
    const [updated] = await updateAndFetch(app.db, products, { editorialStatus: 'archived', updatedAt: new Date() }, eq(products.id, product.id));
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'product.archived',
      entity: 'product',
      entityId: product.id,
      ip: auditIp(req),
    });
    return { product: serializeProduct(updated!) };
  });

  app.post('/vendor/products/:id/variants', async (req, reply) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const { id } = req.params as { id: string };
    const product = await loadOwnProduct(app, store.id, id);
    if (store.status === 'disabled') {
      throw conflict('STORE_DISABLED', 'disabled stores cannot edit variants');
    }
    const profile = await getProfile(app.db);
    if (!profile) throw conflict('PROFILE_NOT_FOUNDED', 'founding profile missing');
    const input = parse(variantInput, req.body);
    const stock = assertVariantStock(profile, input.stockOnHand);
    try {
      const [row] = await insertAndFetch(app.db, variants, {
        productId: product.id,
        sku: input.sku,
        color: input.color ?? null,
        size: input.size ?? null,
        priceMinor: input.priceMinor,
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

    const [updated] = await updateAndFetch(app.db, variants, {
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
