import { and, asc, eq, inArray, or, count } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { cities, categories, products, stores, users, variants, productImages } from '../../../db/schema.mysql.js';
import { conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { updateAndFetch } from '../../../server/mysql-queries.js';
import { containsLike } from '../../../server/mysql-search.js';
import { assertStoreCanPublish } from '../product-rules.js';
import { evaluateStoreEntitlement } from '../../subscriptions/lifecycle.js';

const querySchema = z.object({ q: z.string().trim().min(1).max(120).optional(), status: z.enum(['pending_review', 'rejected']).default('pending_review'), limit: z.coerce.number().int().min(1).max(100).default(50) });
const decisionSchema = z.object({ action: z.enum(['approve', 'reject']), note: z.string().trim().min(3).max(1000).optional() }).superRefine((value, ctx) => {
  if (value.action === 'reject' && !value.note) ctx.addIssue({ code: 'custom', path: ['note'], message: 'a rejection reason is required' });
});

export function registerAdminProductReviewRoutes(app: FastifyInstance): void {
  app.get('/admin/product-reviews', async (req) => {
    requireRole(req, 'admin');
    const query = parse(querySchema, req.query);
    const conditions = [eq(products.editorialStatus, query.status)];
    if (query.q) conditions.push(or(containsLike(products.title, query.q), containsLike(stores.name, query.q), containsLike(users.email, query.q))!);
    const rows = await app.db.select({ product: products, store: stores, vendorName: users.displayName, vendorEmail: users.email, cityName: cities.name, categoryName: categories.name })
      .from(products).innerJoin(stores, eq(products.storeId, stores.id)).innerJoin(users, eq(stores.ownerUserId, users.id))
      .leftJoin(cities, eq(stores.cityId, cities.id)).leftJoin(categories, eq(products.categoryId, categories.id))
      .where(and(...conditions)).orderBy(asc(products.updatedAt)).limit(query.limit);
    const ids = rows.map(({ product }) => product.id);
    const imageRows = ids.length ? await app.db.select().from(productImages).where(inArray(productImages.productId, ids)) : [];
    const variantRows = ids.length ? await app.db.select().from(variants).where(inArray(variants.productId, ids)) : [];
    const totalRows = await app.db.select({ total: count() }).from(products).where(eq(products.editorialStatus, query.status));
    return {
      products: rows.map(({ product, store, vendorName, vendorEmail, cityName, categoryName }) => ({
        ...product,
        store: { id: store.id, name: store.name, slug: store.slug, status: store.status, cityName },
        vendor: { displayName: vendorName, email: vendorEmail },
        categoryName,
        images: imageRows.filter((image) => image.productId === product.id),
        variants: variantRows.filter((variant) => variant.productId === product.id),
      })),
      total: totalRows[0]?.total ?? 0,
      status: query.status,
      limit: query.limit,
    };
  });

  app.post('/admin/products/:id/review', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const input = parse(decisionSchema, req.body);
    const product = (await app.db.select().from(products).where(eq(products.id, id)).limit(1))[0];
    if (!product) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    if (product.editorialStatus !== 'pending_review') throw conflict('PRODUCT_NOT_PENDING_REVIEW', 'only products awaiting review can be decided');
    const store = (await app.db.select().from(stores).where(eq(stores.id, product.storeId)).limit(1))[0];
    if (!store) throw notFound('STORE_NOT_FOUND', 'product store not found');
    if (input.action === 'approve') {
      assertStoreCanPublish(store.status);
      const ent = await evaluateStoreEntitlement(app.db, store.id, { syncExpired: true, actorUserId: auth.user.id });
      if (!ent.canBePublic) {
        throw conflict(ent.blockCode ?? 'STORE_SUBSCRIPTION_INELIGIBLE', ent.blockReason ?? 'اشتراك المتجر غير صالح لنشر المنتجات');
      }
    }
    const nextStatus = input.action === 'approve' ? 'published' : 'rejected';
    const [updated] = await updateAndFetch(app.db, products, {
      editorialStatus: nextStatus,
      reviewNote: input.action === 'reject' ? input.note! : null,
      reviewedBy: auth.user.id,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    }, eq(products.id, product.id));
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: `product.review_${input.action}`,
      entity: 'product',
      entityId: product.id,
      details: { from: product.editorialStatus, to: nextStatus, note: input.note ?? null, storeId: store.id },
      ip: auditIp(req),
    });
    return { product: updated };
  });
}
