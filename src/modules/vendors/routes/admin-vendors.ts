import type { FastifyInstance } from 'fastify';
import { and, asc, count, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { cities, products, stores, users } from '../../../db/schema.mysql.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { hashPassword, requireRole } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/mysql-errors.js';
import { optionalPhoneValueSchema, optionalWhatsappValueSchema } from '../contact-channels.js';
import { insertAndFetch, updateAndFetch } from '../../../server/mysql-queries.js';
import { containsLike } from '../../../server/mysql-search.js';

const slugSchema = z.string().trim().min(3).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const vendorListQuery = z.object({
  q: z.string().trim().min(1).max(120).optional(), cityId: z.string().uuid().optional(),
  storeStatus: z.enum(['registered', 'pending_review', 'approved', 'selling_enabled', 'on_hold', 'disabled']).optional(),
  vendorStatus: z.enum(['active', 'disabled']).optional(), limit: z.coerce.number().int().min(1).max(100).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});
const createSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(200),
  displayName: z.string().trim().min(1).max(100),
  storeName: z.string().trim().min(2).max(120),
  storeSlug: slugSchema,
  description: z.string().max(2000).default(''),
  cityId: z.string().uuid().nullable().optional(),
  phone: optionalPhoneValueSchema.optional().default(''),
  whatsapp: optionalWhatsappValueSchema.optional().default(''),
});
const patchSchema = z.object({
  email: z.string().trim().email().max(254).optional(),
  displayName: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['active', 'disabled']).optional(),
  storeName: z.string().trim().min(2).max(120).optional(),
  storeSlug: slugSchema.optional(),
  description: z.string().max(2000).optional(),
  cityId: z.string().uuid().nullable().optional(),
  phone: optionalPhoneValueSchema.optional(),
  whatsapp: optionalWhatsappValueSchema.optional(),
});

function serialize(user: typeof users.$inferSelect, store: typeof stores.$inferSelect, cityName: string | null) {
  const phone = store.contactChannels.find((channel) => channel.type === 'phone')?.value ?? '';
  const whatsapp = store.contactChannels.find((channel) => channel.type === 'whatsapp')?.value ?? '';
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    store: {
      id: store.id,
      name: store.name,
      slug: store.slug,
      description: store.description,
      logoPath: store.logoPath,
      coverPath: store.coverPath,
      status: store.status,
      cityId: store.cityId,
      cityName,
      phone,
      whatsapp,
      contactChannels: store.contactChannels,
      createdAt: store.createdAt.toISOString(),
      updatedAt: store.updatedAt.toISOString(),
    },
  };
}

function mergeChannels(existing: Array<{ type: string; value: string }>, email: string, phone: string, whatsapp: string) {
  return [
    ...existing.filter((channel) => !['email', 'phone', 'whatsapp'].includes(channel.type)),
    { type: 'email', value: email },
    ...(phone.trim() ? [{ type: 'phone', value: phone.trim() }] : []),
    ...(whatsapp.trim() ? [{ type: 'whatsapp', value: whatsapp.trim() }] : []),
  ];
}

export function registerAdminVendorRoutes(app: FastifyInstance): void {
  app.get('/admin/vendors', async (req) => {
    requireRole(req, 'admin');
    const query = parse(vendorListQuery, req.query);
    const conditions = [eq(users.role, 'vendor')];
    if (query.q) conditions.push(or(containsLike(users.displayName, query.q), containsLike(users.email, query.q), containsLike(stores.name, query.q), containsLike(stores.slug, query.q), containsLike(cities.name, query.q))!);
    if (query.cityId) conditions.push(eq(stores.cityId, query.cityId));
    if (query.storeStatus) conditions.push(eq(stores.status, query.storeStatus));
    if (query.vendorStatus) conditions.push(eq(users.status, query.vendorStatus));
    const where = and(...conditions);
    const totals = await app.db.select({ total: count() }).from(users).innerJoin(stores, eq(stores.ownerUserId, users.id)).leftJoin(cities, eq(stores.cityId, cities.id)).where(where);
    const rows = await app.db.select({ user: users, store: stores, cityName: cities.name })
      .from(users).innerJoin(stores, eq(stores.ownerUserId, users.id)).leftJoin(cities, eq(stores.cityId, cities.id))
      .where(where).orderBy(asc(users.displayName), asc(users.email)).limit(query.limit).offset(query.offset);
    return { vendors: rows.map(({ user, store, cityName }) => serialize(user, store, cityName)), total: totals[0]?.total ?? 0, limit: query.limit, offset: query.offset };
  });

  app.post('/admin/vendors', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const input = parse(createSchema, req.body);
    const email = input.email.toLowerCase();
    if (input.cityId) {
      const [city] = await app.db.select({ id: cities.id }).from(cities).where(eq(cities.id, input.cityId)).limit(1);
      if (!city) throw badRequest('CITY_NOT_FOUND', 'unknown city');
    }
    try {
      const vendor = await app.db.transaction(async (tx) => {
        const [user] = await insertAndFetch(tx, users, {
          email, passwordHash: hashPassword(input.password), role: 'vendor', displayName: input.displayName,
        });
        if (!user) throw conflict('VENDOR_CREATE_FAILED', 'could not create vendor account');
        const [store] = await insertAndFetch(tx, stores, {
          ownerUserId: user.id,
          name: input.storeName,
          slug: input.storeSlug,
          description: input.description,
          cityId: input.cityId ?? null,
          contactChannels: mergeChannels([], email, input.phone, input.whatsapp),
          status: 'pending_review',
        });
        if (!store) throw conflict('STORE_CREATE_FAILED', 'could not create vendor store');
        await writeAudit(tx, {
          actorUserId: auth.user.id, action: 'admin.vendor.created', entity: 'user', entityId: user.id,
          details: { email, storeId: store.id, storeSlug: store.slug }, ip: auditIp(req),
        });
        return { user, store };
      });
      reply.code(201);
      return { vendor: serialize(vendor.user, vendor.store, null) };
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('VENDOR_DUPLICATE', 'email or store slug already exists');
      throw err;
    }
  });

  app.patch('/admin/vendors/:id', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const patch = parse(patchSchema, req.body);
    const current = await app.db.select({ user: users, store: stores })
      .from(users).innerJoin(stores, eq(stores.ownerUserId, users.id))
      .where(and(eq(users.id, id), eq(users.role, 'vendor'))).limit(1);
    const existing = current[0];
    if (!existing) throw notFound('VENDOR_NOT_FOUND', 'vendor not found');
    if (patch.cityId) {
      const [city] = await app.db.select({ id: cities.id }).from(cities).where(eq(cities.id, patch.cityId)).limit(1);
      if (!city) throw badRequest('CITY_NOT_FOUND', 'unknown city');
    }
    try {
      const updated = await app.db.transaction(async (tx) => {
        const email = patch.email?.toLowerCase() ?? existing.user.email;
        const [user] = await updateAndFetch(tx, users, {
          email,
          ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
        }, eq(users.id, id));
        const status = patch.status ?? existing.user.status;
        const suspendStore = status === 'disabled' && ['approved', 'selling_enabled'].includes(existing.store.status);
        const contactChannels = mergeChannels(
          existing.store.contactChannels,
          email,
          patch.phone ?? existing.store.contactChannels.find((channel) => channel.type === 'phone')?.value ?? '',
          patch.whatsapp ?? existing.store.contactChannels.find((channel) => channel.type === 'whatsapp')?.value ?? '',
        );
        const [store] = await updateAndFetch(tx, stores, {
          ...(patch.storeName !== undefined ? { name: patch.storeName } : {}),
          ...(patch.storeSlug !== undefined ? { slug: patch.storeSlug } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.cityId !== undefined ? { cityId: patch.cityId } : {}),
          contactChannels,
          ...(suspendStore ? { status: 'on_hold', holdReason: 'Vendor account suspended by administrator' } : {}),
          updatedAt: new Date(),
        }, eq(stores.id, existing.store.id));
        await writeAudit(tx, {
          actorUserId: auth.user.id, action: 'admin.vendor.updated', entity: 'user', entityId: id,
          details: { userFields: Object.keys(patch).filter((key) => ['email', 'displayName', 'status'].includes(key)), storeId: existing.store.id, fields: Object.keys(patch) }, ip: auditIp(req),
        });
        return { user: user!, store: store! };
      });
      return { vendor: serialize(updated.user, updated.store, null) };
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('VENDOR_DUPLICATE', 'email or store slug already exists');
      throw err;
    }
  });

  app.delete('/admin/vendors/:id', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const vendorRows = await app.db.select({ userId: users.id, email: users.email, storeId: stores.id })
      .from(users).innerJoin(stores, eq(stores.ownerUserId, users.id))
      .where(and(eq(users.id, id), eq(users.role, 'vendor'))).limit(1);
    const vendor = vendorRows[0];
    if (!vendor) throw notFound('VENDOR_NOT_FOUND', 'vendor not found');
    const [productCount] = await app.db.select({ total: count() }).from(products).where(eq(products.storeId, vendor.storeId));
    if ((productCount?.total ?? 0) > 0) {
      throw conflict('VENDOR_HAS_PRODUCTS', 'disable the vendor instead; a store with product records cannot be deleted');
    }
    await app.db.transaction(async (tx) => {
      await tx.delete(users).where(eq(users.id, id));
      await writeAudit(tx, {
        actorUserId: auth.user.id, action: 'admin.vendor.deleted', entity: 'user', entityId: id,
        details: { email: vendor.email, storeId: vendor.storeId }, ip: auditIp(req),
      });
    });
    reply.code(204);
    return null;
  });

  app.get('/admin/vendors/cities', async (req) => {
    requireRole(req, 'admin');
    return { cities: await app.db.select({ id: cities.id, name: cities.name, slug: cities.slug }).from(cities).orderBy(asc(cities.position), asc(cities.name)) };
  });
}
