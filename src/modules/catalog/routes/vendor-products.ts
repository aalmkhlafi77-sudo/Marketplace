import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { asc, eq, and, inArray } from 'drizzle-orm';
import { z } from 'zod';
import {
  categories,
  cities,
  productImages,
  products,
  stores,
  variants,
} from '../../../db/schema.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/pg-errors.js';
import { getProfile } from '../../core/profile-read.js';
import {
  assertAvailabilityState,
  assertStoreCanPublish,
  assertVariantStock,
  type AvailabilityState,
} from '../product-rules.js';

const UPLOADS_ROOT = path.resolve('uploads', 'products');
const MAX_IMAGES_PER_PRODUCT = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

const variantInput = z.object({
  sku: z.string().min(1).max(64),
  color: z.string().min(1).max(60).nullish(),
  size: z.string().min(1).max(60).nullish(),
  priceMinor: z.number().int().min(0).max(9_000_000_000),
  stockOnHand: z.number().int().min(0).max(1_000_000_000).nullish(),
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
  cityId: z.string().uuid().nullish(),
  availabilityState: z
    .enum(['available', 'unavailable_hidden', 'coming_soon'])
    .default('available'),
  variants: z.array(variantInput).min(1).max(20),
});

const patchSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  description: z.string().max(5000).optional(),
  categoryId: z.string().uuid().nullish(),
  cityId: z.string().uuid().nullish(),
  availabilityState: z
    .enum(['available', 'unavailable_hidden', 'coming_soon'])
    .optional(),
});

const variantPatchSchema = z.object({
  priceMinor: z.number().int().min(0).max(9_000_000_000).optional(),
  color: z.string().min(1).max(60).nullish(),
  size: z.string().min(1).max(60).nullish(),
  stockOnHand: z.number().int().min(0).max(1_000_000_000).optional(),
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

async function assertReferences(
  app: FastifyInstance,
  categoryId?: string | null,
  cityId?: string | null,
): Promise<void> {
  if (categoryId) {
    const rows = await app.db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, categoryId))
      .limit(1);
    if (rows.length === 0) throw badRequest('CATEGORY_NOT_FOUND', 'unknown category');
  }
  if (cityId) {
    const rows = await app.db
      .select({ id: cities.id })
      .from(cities)
      .where(eq(cities.id, cityId))
      .limit(1);
    if (rows.length === 0) throw badRequest('CITY_NOT_FOUND', 'unknown city');
  }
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
    categoryId: row.categoryId,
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

    const input = parse(createSchema, req.body);
    assertAvailabilityState(profile, input.availabilityState as AvailabilityState);
    await assertReferences(app, input.categoryId, input.cityId);
    const stockValues = input.variants.map((v) =>
      assertVariantStock(profile, v.stockOnHand),
    );

    try {
      const result = await app.db.transaction(async (tx) => {
        const [product] = await tx
          .insert(products)
          .values({
            storeId: store.id,
            title: input.title.trim(),
            slug: input.slug ?? autoProductSlug(),
            description: input.description,
            categoryId: input.categoryId ?? null,
            cityId: input.cityId ?? null,
            availabilityState: input.availabilityState,
            editorialStatus: 'draft',
          })
          .returning();
        if (!product) throw badRequest('CREATE_FAILED', 'product insert failed');
        const variantRows = await tx.insert(variants).values(
          input.variants.map((v, i) => ({
            productId: product.id,
            sku: v.sku,
            color: v.color ?? null,
            size: v.size ?? null,
            priceMinor: v.priceMinor,
            stockOnHand: stockValues[i] ?? null,
            stockReserved: stockValues[i] === null ? null : 0,
            position: i,
          })),
        ).returning();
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
    const rows = await app.db
      .select()
      .from(products)
      .where(eq(products.storeId, store.id))
      .orderBy(asc(products.createdAt));
    const ids = rows.map((p) => p.id);
    const variantRows = ids.length
      ? await app.db.select().from(variants).where(inArray(variants.productId, ids))
      : [];
    return {
      products: rows.map((p) => ({
        ...serializeProduct(p),
        variants: variantRows
          .filter((v) => v.productId === p.id)
          .map(serializeVariant),
      })),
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
    const imageRows = await app.db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, product.id))
      .orderBy(asc(productImages.position));
    return {
      product: serializeProduct(product),
      variants: variantRows.map(serializeVariant),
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
    const input = parse(patchSchema, req.body);
    if (input.availabilityState) {
      assertAvailabilityState(
        profile,
        input.availabilityState as AvailabilityState,
      );
    }
    await assertReferences(app, input.categoryId, input.cityId);
    const [updated] = await app.db
      .update(products)
      .set({
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.categoryId !== undefined
          ? { categoryId: input.categoryId }
          : {}),
        ...(input.cityId !== undefined ? { cityId: input.cityId } : {}),
        ...(input.availabilityState !== undefined
          ? { availabilityState: input.availabilityState }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(products.id, product.id))
      .returning();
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
    assertStoreCanPublish(store.status); // DEC-16: on_hold may publish (editorial preserved)
    if (product.editorialStatus === 'published') {
      throw conflict('ALREADY_PUBLISHED', 'product is already published');
    }
    const [updated] = await app.db
      .update(products)
      .set({ editorialStatus: 'published', updatedAt: new Date() })
      .where(eq(products.id, product.id))
      .returning();
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'product.published',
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
    const [updated] = await app.db
      .update(products)
      .set({ editorialStatus: 'archived', updatedAt: new Date() })
      .where(eq(products.id, product.id))
      .returning();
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
      const [row] = await app.db
        .insert(variants)
        .values({
          productId: product.id,
          sku: input.sku,
          color: input.color ?? null,
          size: input.size ?? null,
          priceMinor: input.priceMinor,
          stockOnHand: stock,
          stockReserved: stock === null ? null : 0,
        })
        .returning();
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

    const [updated] = await app.db
      .update(variants)
      .set({
        ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.size !== undefined ? { size: input.size } : {}),
        ...stockUpdate,
      })
      .where(eq(variants.id, row.variant.id))
      .returning();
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

    await fs.mkdir(UPLOADS_ROOT, { recursive: true });
    const filename = `${randomUUID()}${ext}`;
    const absPath = path.join(UPLOADS_ROOT, filename);
    await fs.writeFile(absPath, buffer);
    const relPath = path.posix.join('uploads', 'products', filename);
    const [row] = await app.db
      .insert(productImages)
      .values({
        productId: product.id,
        path: relPath,
        mimeType: mime,
        byteSize: buffer.length,
        sha256: createHash('sha256').update(buffer).digest('hex'),
        position: existing.length,
      })
      .returning();
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'image.uploaded',
      entity: 'product_image',
      entityId: row!.id,
      details: { productId: product.id, bytes: buffer.length },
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
    const abs = path.resolve(row.image.path);
    if (abs.startsWith(path.resolve('uploads'))) {
      await fs.rm(abs, { force: true });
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
