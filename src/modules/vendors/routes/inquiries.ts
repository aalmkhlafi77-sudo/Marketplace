import { and, asc, count, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { inquiryEvents, products, stores, variants } from '../../../db/schema.mysql.js';
import { badRequest, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { requireRole } from '../../../server/auth.js';
import { insertAndFetch } from '../../../server/mysql-queries.js';
import { isStoreBlockedBySubscription } from '../../subscriptions/lifecycle.js';
import { filterChannelsByVisibility, getVisibilityPolicy, resolveEffectiveVisibility } from '../visibility-policy.js';

const startedSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  channelType: z.enum(['whatsapp', 'phone', 'email', 'url']),
});
const listSchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });
const PUBLIC_STORE_STATES = ['approved', 'selling_enabled', 'on_hold'] as const;

/** Records only that an external contact link was opened; message delivery is unknown. */
export function registerInquiryRoutes(app: FastifyInstance): void {
  app.post('/inquiries/started', async (req, reply) => {
    const input = parse(startedSchema, req.body);
    const rows = await app.db.select({ product: products, store: stores }).from(products)
      .innerJoin(stores, eq(products.storeId, stores.id)).where(eq(products.id, input.productId)).limit(1);
    const row = rows[0];
    if (!row || row.product.editorialStatus !== 'published' || row.product.availabilityState === 'unavailable_hidden'
      || !PUBLIC_STORE_STATES.includes(row.store.status as typeof PUBLIC_STORE_STATES[number])
      || await isStoreBlockedBySubscription(app.db, row.store.id)) {
      throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    }
    const visibility = resolveEffectiveVisibility(await getVisibilityPolicy(app.db), row.store.publicVisibilityJson);
    if (!filterChannelsByVisibility(row.store.contactChannels, visibility).some(channel => channel.type === input.channelType)) {
      throw badRequest('CHANNEL_NOT_AVAILABLE', 'selected contact channel is not enabled for this store');
    }
    if (input.variantId) {
      const variant = await app.db.select({ id: variants.id }).from(variants)
        .where(and(eq(variants.id, input.variantId), eq(variants.productId, row.product.id))).limit(1);
      if (!variant[0]) throw badRequest('VARIANT_NOT_FOUND', 'selected variant does not belong to this product');
    }
    const [event] = await insertAndFetch(app.db, inquiryEvents, {
      storeId: row.store.id,
      productId: row.product.id,
      variantId: input.variantId ?? null,
      channelType: input.channelType,
      eventType: 'contact_started',
    });
    reply.code(201);
    return { event: { id: event!.id, type: 'contact_started', recordedAt: event!.createdAt.toISOString() } };
  });

  app.get('/vendor/inquiries', async (req) => {
    const auth = requireRole(req, 'vendor');
    const query = parse(listSchema, req.query);
    const store = (await app.db.select({ id: stores.id }).from(stores).where(eq(stores.ownerUserId, auth.user.id)).limit(1))[0];
    if (!store) throw notFound('STORE_NOT_FOUND', 'no store for this account');
    const rows = await app.db.select({ event: inquiryEvents, productTitle: products.title, productSlug: products.slug })
      .from(inquiryEvents).innerJoin(products, eq(inquiryEvents.productId, products.id))
      .where(eq(inquiryEvents.storeId, store.id)).orderBy(desc(inquiryEvents.createdAt), asc(inquiryEvents.id)).limit(query.limit);
    const totals = await app.db.select({ total: count() }).from(inquiryEvents).where(eq(inquiryEvents.storeId, store.id));
    return {
      inquiries: rows.map(({ event, productTitle, productSlug }) => ({
        id: event.id,
        product: { title: productTitle, slug: productSlug },
        channelType: event.channelType,
        type: event.eventType,
        createdAt: event.createdAt.toISOString(),
        deliveryStatus: 'unknown' as const,
      })),
      total: totals[0]?.total ?? 0,
      limit: query.limit,
      note: 'هذه سجلات بدء التواصل الخارجي فقط؛ لا تثبت إرسال الرسالة أو وصولها أو إتمام بيع.',
    };
  });

  app.get('/admin/inquiries', async (req) => {
    requireRole(req, 'admin');
    const query = parse(listSchema, req.query);
    const rows = await app.db.select({ event: inquiryEvents, productTitle: products.title, productSlug: products.slug, storeName: stores.name, storeSlug: stores.slug })
      .from(inquiryEvents).innerJoin(products, eq(inquiryEvents.productId, products.id))
      .innerJoin(stores, eq(inquiryEvents.storeId, stores.id))
      .orderBy(desc(inquiryEvents.createdAt), asc(inquiryEvents.id)).limit(query.limit);
    const totals = await app.db.select({ total: count() }).from(inquiryEvents);
    return {
      inquiries: rows.map(({ event, productTitle, productSlug, storeName, storeSlug }) => ({
        id: event.id, product: { title: productTitle, slug: productSlug }, store: { name: storeName, slug: storeSlug },
        channelType: event.channelType, type: event.eventType, createdAt: event.createdAt.toISOString(), deliveryStatus: 'unknown' as const,
      })),
      total: totals[0]?.total ?? 0,
      limit: query.limit,
    };
  });
}
