import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { brands, categories, categoryAttributes, measurementUnits, catalogAttributes, orderItems, productAttributeValues, productImages, products, reservations, stores, variantAttributeValues, variants } from '../../../db/schema.mysql.js';
import { requireRole } from '../../../server/auth.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { insertAndFetch } from '../../../server/mysql-queries.js';
import { resolveUploadPath, uploadKey } from '../../../server/uploads.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { MAX_IMAGES_PER_PRODUCT, MAX_IMAGE_BYTES, MAX_VARIANTS_PER_PRODUCT } from '../product-limits.js';
import { getProfile } from '../../core/profile-read.js';
import { saveProductImage } from './admin-products.js';
import { assertCityAssignment } from '../../vendors/city-assignment.js';
import {
  assertCanCreateProductTx,
  assertCanMutateCatalog,
  evaluateStoreEntitlement,
  syncStoreOverLimitAfterDeletionTx,
} from '../../subscriptions/lifecycle.js';

async function ownProduct(app: FastifyInstance, req: FastifyRequest, id: string) {
  const auth = requireRole(req, 'vendor');
  const [row] = await app.db.select({ product: products, store: stores }).from(products).innerJoin(stores, eq(products.storeId, stores.id))
    .where(and(eq(products.id, id), eq(stores.ownerUserId, auth.user.id)));
  if (!row) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
  if (row.store.status === 'disabled') throw conflict('STORE_DISABLED', 'disabled stores cannot edit products');
  return { ...row, auth };
}
async function cleanup(app: FastifyInstance, paths: string[]) {
  let failures = 0;
  for (const relativePath of paths) {
    let absolute: string;
    try { absolute = resolveUploadPath(relativePath); }
    catch { continue; } // Public static reference assets are never deleted.
    // Preserve legacy shared references if another image row still uses a path.
    if ((await app.db.select({ id: productImages.id }).from(productImages).where(eq(productImages.path, relativePath)).limit(1)).length) continue;
    try { await fs.rm(absolute, { force: true }); }
    catch (error) { failures += 1; app.log.error({ error, relativePath }, 'product media cleanup failed'); }
  }
  return failures;
}
const mediaSchema = z.object({ images: z.array(z.object({ id: z.string().uuid(), variantId: z.string().uuid().nullable(), colorValue: z.string().trim().min(1).max(60).nullable() })).max(MAX_IMAGES_PER_PRODUCT) }).strict();

export function registerVendorProductActions(app: FastifyInstance) {
  app.get('/vendor/product-editor-options', async (req) => {
    const auth = requireRole(req, 'vendor');
    const [store] = await app.db.select().from(stores).where(eq(stores.ownerUserId, auth.user.id));
    if (!store) throw notFound('STORE_NOT_FOUND', 'no store for this account');
    const [categoryRows, attributeRows, mappings, brandRows, units, profile] = await Promise.all([
      app.db.select().from(categories).orderBy(asc(categories.position), asc(categories.name)),
      app.db.select().from(catalogAttributes).orderBy(asc(catalogAttributes.name)),
      app.db.select().from(categoryAttributes), app.db.select().from(brands).orderBy(asc(brands.name)),
      app.db.select().from(measurementUnits).orderBy(asc(measurementUnits.name)), getProfile(app.db),
    ]);
    if (!profile) throw conflict('PROFILE_NOT_FOUNDED', 'founding profile missing');
    const entitlement = await evaluateStoreEntitlement(app.db, store.id, {
      syncExpired: true,
      actorUserId: auth.user.id,
    });
    return { categories: categoryRows, attributes: attributeRows.map(attribute => ({ ...attribute, categoryIds: mappings.filter(item => item.attributeId === attribute.id).map(item => item.categoryId) })), brands: brandRows, units,
      currency: profile.currency, availabilityMode: profile.availabilityMode, storeStatus: store.status,
      limits: { variants: MAX_VARIANTS_PER_PRODUCT, images: MAX_IMAGES_PER_PRODUCT, imageBytes: MAX_IMAGE_BYTES },
      subscription: {
        effectiveStatus: entitlement.effectiveStatus,
        rawStatus: entitlement.rawStatus,
        subscriptionModuleActive: entitlement.subscriptionModuleActive,
        requireActiveSubscription: entitlement.requireActiveSubscription,
        hasSubscription: entitlement.hasSubscription,
        isExpiringSoon: entitlement.isExpiringSoon,
        isExpired: entitlement.isExpired,
        isSuspended: entitlement.isSuspended,
        isOverLimitBlocked: entitlement.isOverLimitBlocked,
        daysRemaining: entitlement.daysRemaining,
        quota: entitlement.quota,
        maxProducts: entitlement.maxProducts,
        remainingProducts: entitlement.remainingProducts,
        excessProductsCount: entitlement.excessProductsCount,
        canBePublic: entitlement.canBePublic,
        canMutateCatalog: entitlement.canMutateCatalog,
        canCreateProducts: entitlement.canCreateProducts,
        canDeleteProducts: entitlement.canDeleteProducts,
        blockCode: entitlement.blockCode,
        blockReason: entitlement.blockReason,
      },
    };
  });

  app.post('/vendor/products/:id/reactivate', async (req) => {
    const { id } = req.params as { id: string };
    const { auth, store } = await ownProduct(app, req, id);
    return app.db.transaction(async (tx) => {
      await assertCanCreateProductTx(tx, store.id);
      const [product] = await tx.select().from(products).where(and(eq(products.id, id), eq(products.storeId, store.id))).for('update');
      if (!product) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
      if (product.editorialStatus !== 'archived') throw conflict('INVALID_TRANSITION', 'only archived products can return to draft');
      await tx.update(products).set({ editorialStatus: 'draft', reviewNote: null, reviewedBy: null, reviewedAt: null, updatedAt: new Date() }).where(eq(products.id, id));
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'product.reactivated', entity: 'product', entityId: id, ip: auditIp(req) });
      return { product: (await tx.select().from(products).where(eq(products.id, id)))[0] };
    });
  });

  app.post('/vendor/products/:id/duplicate', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { auth, store } = await ownProduct(app, req, id);
    const copied: string[] = [];
    try {
      const result = await app.db.transaction(async (tx) => {
        await assertCanCreateProductTx(tx, store.id);
        const [source] = await tx.select().from(products).where(and(eq(products.id, id), eq(products.storeId, store.id))).for('update');
        if (!source) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
        await assertCityAssignment(tx, source.cityId);
        const { id: _id, slug: _slug, editorialStatus: _status, createdAt: _created, updatedAt: _updated, reviewNote: _note, reviewedAt: _reviewed, reviewedBy: _reviewer, ...values } = source;
        const [product] = await insertAndFetch(tx, products, { ...values, title: `${source.title.slice(0, 150)} — نسخة`, slug: `product-${randomUUID()}`, editorialStatus: 'draft' });
        const sourceVariants = await tx.select().from(variants).where(eq(variants.productId, id)).orderBy(asc(variants.position)).for('update');
        const ids = new Map<string, string>();
        for (const variant of sourceVariants) {
          const { id: previousId, productId: _productId, createdAt: _at, ...variantValues } = variant;
          const [copy] = await insertAndFetch(tx, variants, { ...variantValues, productId: product.id, stockOnHand: variant.stockOnHand === null ? null : 0, stockReserved: variant.stockReserved === null ? null : 0 });
          ids.set(previousId, copy.id);
          const attributes = await tx.select().from(variantAttributeValues).where(eq(variantAttributeValues.variantId, previousId));
          if (attributes.length) await tx.insert(variantAttributeValues).values(attributes.map(({ attributeId, value }) => ({ variantId: copy.id, attributeId, value })));
        }
        const attributes = await tx.select().from(productAttributeValues).where(eq(productAttributeValues.productId, id));
        if (attributes.length) await tx.insert(productAttributeValues).values(attributes.map(({ attributeId, value }) => ({ productId: product.id, attributeId, value })));
        const images = await tx.select().from(productImages).where(eq(productImages.productId, id)).orderBy(asc(productImages.position));
        for (const image of images) {
          let targetPath = image.path;
          let absolute: string | null = null;
          try { absolute = resolveUploadPath(image.path); } catch { /* immutable public asset */ }
          if (absolute) {
            targetPath = uploadKey('products', `${randomUUID()}${path.extname(image.path)}`);
            const target = resolveUploadPath(targetPath);
            await fs.mkdir(path.dirname(target), { recursive: true });
            await fs.copyFile(absolute, target, fs.constants.COPYFILE_EXCL);
            copied.push(targetPath);
          }
          const { id: _imageId, productId: _productId, createdAt: _at, ...imageValues } = image;
          await tx.insert(productImages).values({ ...imageValues, productId: product.id, path: targetPath, variantId: image.variantId ? ids.get(image.variantId) ?? null : null });
        }
        await writeAudit(tx, { actorUserId: auth.user.id, action: 'product.duplicated', entity: 'product', entityId: product.id, details: { sourceId: id }, ip: auditIp(req) });
        return { product };
      });
      reply.code(201); return result;
    } catch (error) { await cleanup(app, copied); throw error; }
  });

  app.delete('/vendor/products/:id', async (req) => {
    const { id } = req.params as { id: string };
    const { auth, store } = await ownProduct(app, req, id);
    const deletedOutcome = await app.db.transaction(async (tx) => {
      // Preserve canonical lock hierarchy (`stores` -> `vendor_subscriptions` -> `products` -> `variants`)
      await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, store.id)).for('update').limit(1);
      const [product] = await tx.select().from(products).where(and(eq(products.id, id), eq(products.storeId, store.id))).for('update');
      if (!product) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
      if (!['draft', 'rejected', 'archived'].includes(product.editorialStatus)) throw conflict('PRODUCT_DELETE_LOCKED', 'only drafts, rejected or archived products can be deleted');
      const rows = await tx.select().from(variants).where(eq(variants.productId, id)).orderBy(asc(variants.id)).for('update');
      if (rows.length) {
        const ids = rows.map(row => row.id);
        const orders = await tx.select({ id: orderItems.id }).from(orderItems).where(inArray(orderItems.variantId, ids)).limit(1);
        const reserved = await tx.select({ id: reservations.id }).from(reservations).where(inArray(reservations.variantId, ids)).limit(1);
        if (orders.length || reserved.length) throw conflict('PRODUCT_HAS_HISTORY', 'products with order or reservation history cannot be deleted');
      }
      const images = await tx.select().from(productImages).where(eq(productImages.productId, id));
      await tx.delete(products).where(eq(products.id, id));
      const quotaSync = await syncStoreOverLimitAfterDeletionTx(tx, store.id, auth.user.id);
      await writeAudit(tx, {
        actorUserId: auth.user.id,
        action: 'product.deleted',
        entity: 'product',
        entityId: id,
        details: {
          overLimitCleared: quotaSync.cleared,
          excessProductsCount: quotaSync.excessProductsCount,
        },
        ip: auditIp(req),
      });
      return {
        paths: images.map(image => image.path),
      };
    });
    return {
      deleted: true,
      mediaCleanupPending: await cleanup(app, deletedOutcome.paths) > 0,
    };
  });

  app.patch('/vendor/products/:id/media', async (req) => {
    const { id } = req.params as { id: string };
    const { auth, store } = await ownProduct(app, req, id);
    const input = parse(mediaSchema, req.body);
    return app.db.transaction(async (tx) => {
      await assertCanMutateCatalog(tx, store.id, 'edit', { lockStore: true });
      const [product] = await tx.select().from(products).where(and(eq(products.id, id), eq(products.storeId, store.id))).for('update');
      if (!product) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
      const images = await tx.select().from(productImages).where(eq(productImages.productId, id)).for('update');
      if (new Set(input.images.map(image => image.id)).size !== images.length || input.images.length !== images.length || input.images.some(image => !images.some(existing => existing.id === image.id))) throw badRequest('INVALID_IMAGE_SET', 'provide every current image exactly once');
      const variantRows = await tx.select().from(variants).where(eq(variants.productId, id));
      const colors = await tx.select({ value: productAttributeValues.value }).from(productAttributeValues).innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id)).where(and(eq(productAttributeValues.productId, id), eq(catalogAttributes.slug, 'color')));
      const allowedColors = new Set([...colors.map(item => item.value), ...variantRows.flatMap(variant => variant.color ? [variant.color] : [])]);
      for (const [position, image] of input.images.entries()) {
        if (image.variantId && !variantRows.some(variant => variant.id === image.variantId)) throw badRequest('INVALID_IMAGE_VARIANT', 'image variant must belong to this product');
        if (image.colorValue && !allowedColors.has(image.colorValue)) throw badRequest('INVALID_IMAGE_COLOR', 'image color must belong to this product');
        await tx.update(productImages).set({ position, variantId: image.variantId, colorValue: image.colorValue }).where(eq(productImages.id, image.id));
      }
      await tx.update(products).set({ editorialStatus: product.editorialStatus === 'archived' ? 'archived' : 'draft', reviewNote: null, reviewedAt: null, reviewedBy: null, updatedAt: new Date() }).where(eq(products.id, id));
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'product.media.updated', entity: 'product', entityId: id, ip: auditIp(req) });
      return { images: await tx.select().from(productImages).where(eq(productImages.productId, id)).orderBy(asc(productImages.position)) };
    });
  });

  app.put('/vendor/images/:id', async (req) => {
    const { id } = req.params as { id: string };
    const auth = requireRole(req, 'vendor');
    const [row] = await app.db.select({ image: productImages, product: products }).from(productImages).innerJoin(products, eq(productImages.productId, products.id)).innerJoin(stores, eq(products.storeId, stores.id)).where(and(eq(productImages.id, id), eq(stores.ownerUserId, auth.user.id)));
    if (!row) throw notFound('IMAGE_NOT_FOUND', 'image not found');
    await ownProduct(app, req, row.product.id);
    await assertCanMutateCatalog(app.db, row.product.storeId, 'edit');
    const uploaded = await saveProductImage(req);
    try {
      const result = await app.db.transaction(async (tx) => {
        await assertCanMutateCatalog(tx, row.product.storeId, 'edit', { lockStore: true });
        const [product] = await tx.select().from(products).where(eq(products.id, row.product.id)).for('update');
        if (!product || product.storeId !== row.product.storeId) throw notFound('PRODUCT_NOT_FOUND', 'product no longer exists');
        const [existing] = await tx.select().from(productImages).where(eq(productImages.id, id)).for('update');
        if (!existing) throw notFound('IMAGE_NOT_FOUND', 'image no longer exists');
        await tx.update(productImages).set(uploaded).where(eq(productImages.id, id));
        await tx.update(products).set({ editorialStatus: product.editorialStatus === 'archived' ? 'archived' : 'draft', reviewNote: null, reviewedAt: null, reviewedBy: null, updatedAt: new Date() }).where(eq(products.id, row.product.id));
        await writeAudit(tx, { actorUserId: auth.user.id, action: 'image.replaced', entity: 'product_image', entityId: id, ip: auditIp(req) });
        return { image: (await tx.select().from(productImages).where(eq(productImages.id, id)))[0], previousPath: existing.path };
      });
      return { image: result.image, mediaCleanupPending: await cleanup(app, [result.previousPath]) > 0 };
    } catch (error) { await cleanup(app, [uploaded.path]); throw error; }
  });
}
