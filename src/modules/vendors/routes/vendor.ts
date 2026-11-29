import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { cities, stores, users } from '../../../db/schema.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import {
  createSession,
  hashPassword,
  requireRole,
} from '../../../server/auth.js';
import { canTransition } from '../store-state.js';
import { errorChainText, isUniqueViolation } from '../../../server/pg-errors.js';

const channelsSchema = z.array(
  z.object({
    type: z.enum(['whatsapp', 'email', 'phone', 'url']),
    value: z.string().min(1).max(200),
  }),
).max(5);

const registerSchema = z.object({
  email: z
    .string()
    .min(3)
    .max(254)
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'invalid email'),
  password: z.string().min(10).max(200),
  displayName: z.string().min(1).max(100),
  storeName: z.string().min(2).max(120),
  slug: z
    .string()
    .min(3)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be latin lowercase')
    .optional(),
  // FEAT-LOC-01: store city is optional (local discovery falls back to
  // product city; stores without either simply have no city facet).
  cityId: z.string().uuid().optional(),
  description: z.string().max(2000).default(''),
  contactChannels: channelsSchema.default([]),
});

const patchSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(2000).optional(),
  cityId: z.string().uuid().nullable().optional(),
  contactChannels: channelsSchema.optional(),
});

function autoSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 8);
  return base.length >= 3 ? `${base}-${suffix}` : `store-${suffix}`;
}

function serializeStore(row: typeof stores.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    status: row.status,
    cityId: row.cityId,
    contactChannels: row.contactChannels,
    holdReason: row.holdReason,
    reviewNote: row.reviewNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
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

export function registerVendorRoutes(app: FastifyInstance): void {
  // Vendor self-registration creates user + store atomically (status=registered).
  app.post('/auth/register-vendor', async (req, reply) => {
    const input = parse(registerSchema, req.body);
    const email = input.email.trim().toLowerCase();

    if (input.cityId) {
      const cityRows = await app.db
        .select({ id: cities.id })
        .from(cities)
        .where(eq(cities.id, input.cityId))
        .limit(1);
      if (cityRows.length === 0) {
        throw badRequest('CITY_NOT_FOUND', 'unknown city');
      }
    }

    try {
      const result = await app.db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({
            email,
            passwordHash: hashPassword(input.password),
            role: 'vendor',
            displayName: input.displayName.trim(),
          })
          .returning({ id: users.id });
        if (!user) throw badRequest('REGISTER_FAILED', 'user insert failed');
        const [store] = await tx
          .insert(stores)
          .values({
            ownerUserId: user.id,
            name: input.storeName.trim(),
            slug: input.slug ?? autoSlug(input.storeName),
            description: input.description,
            cityId: input.cityId,
            contactChannels: input.contactChannels,
            status: 'registered',
          })
          .returning();
        if (!store) throw badRequest('REGISTER_FAILED', 'store insert failed');
        return { user, store };
      });
      await writeAudit(app.db, {
        actorUserId: result.user.id,
        action: 'store.created',
        entity: 'store',
        entityId: result.store.id,
        details: { slug: result.store.slug },
        ip: auditIp(req),
      });
      await createSession(
        app.db,
        result.user.id,
        app.config.sessionTtlDays,
        reply,
        { sameSite: app.config.sessionCookieSameSite, secure: app.config.sessionCookieSecure, partitioned: app.config.sessionCookiePartitioned },
      );
      reply.code(201);
      return {
        user: {
          id: result.user.id,
          email,
          role: 'vendor',
          displayName: input.displayName,
        },
        store: serializeStore(result.store),
      };
    } catch (err) {
      if (isUniqueViolation(err)) {
        const text = errorChainText(err);
        if (text.includes('users_email_key')) {
          throw conflict('EMAIL_TAKEN', 'an account with this email already exists');
        }
        if (text.includes('stores_slug_unique') || text.includes('stores_slug_key')) {
          throw conflict('SLUG_TAKEN', 'store slug already taken');
        }
        throw conflict('DUPLICATE', 'duplicate record');
      }
      throw err;
    }
  });

  app.get('/vendor/store', async (req) => {
    const auth = requireRole(req, 'vendor');
    return { store: serializeStore(await loadOwnStore(app, auth.user.id)) };
  });

  app.patch('/vendor/store', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    if (store.status === 'disabled') {
      throw conflict('STORE_DISABLED', 'disabled stores cannot be edited');
    }
    const input = parse(patchSchema, req.body);
    if (input.cityId !== undefined && input.cityId !== null) {
      const cityRows = await app.db
        .select({ id: cities.id })
        .from(cities)
        .where(eq(cities.id, input.cityId))
        .limit(1);
      if (cityRows.length === 0) {
        throw badRequest('CITY_NOT_FOUND', 'unknown city');
      }
    }
    const [updated] = await app.db
      .update(stores)
      .set({
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.cityId !== undefined ? { cityId: input.cityId } : {}),
        ...(input.contactChannels !== undefined
          ? { contactChannels: input.contactChannels }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(stores.id, store.id))
      .returning();
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'store.updated',
      entity: 'store',
      entityId: store.id,
      details: { fields: Object.keys(input) },
      ip: auditIp(req),
    });
    return { store: serializeStore(updated!) };
  });

  app.post('/vendor/store/submit', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const rule = canTransition('submit', store.status);
    if (!rule) {
      throw conflict(
        'INVALID_TRANSITION',
        `cannot submit from status ${store.status}`,
      );
    }
    const [updated] = await app.db
      .update(stores)
      .set({ status: rule.to, updatedAt: new Date() })
      .where(eq(stores.id, store.id))
      .returning();
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'store.submitted',
      entity: 'store',
      entityId: store.id,
      details: { from: store.status, to: rule.to },
      ip: auditIp(req),
    });
    return { store: serializeStore(updated!) };
  });
}
