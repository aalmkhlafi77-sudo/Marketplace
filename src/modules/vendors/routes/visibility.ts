import type { FastifyInstance } from 'fastify';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { cities, products, stores } from '../../../db/schema.mysql.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { updateAndFetch } from '../../../server/mysql-queries.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { getStoreRatingSummaries } from '../../catalog/review-stats.js';
import { assertCanMutateCatalog } from '../../subscriptions/lifecycle.js';
import {
  applyPublicStoreVisibility,
  getVisibilityPolicy,
  resolveEffectiveVisibility,
  sanitizeExternalUrl,
  storeSocialLinkSchema,
  upsertVisibilityPolicy,
  VISIBILITY_FIELD_KEYS,
  VISIBILITY_FIELD_META,
  visibilityPolicyUpdateSchema,
} from '../visibility-policy.js';

const vendorVisibilityPatchSchema = z.object({
  publicRegion: z.string().trim().max(120).nullable().optional(),
  publicAddress: z.string().trim().max(500).nullable().optional(),
  websiteUrl: z.string().trim().max(500).nullable().optional(),
  workingHours: z.string().trim().max(500).nullable().optional(),
  storeSocialLinks: z.array(storeSocialLinkSchema).max(12).optional(),
  visibilityFlags: z.record(z.string(), z.boolean()).optional(),
});

async function loadVendorStore(app: FastifyInstance, userId: string) {
  const rows = await app.db
    .select()
    .from(stores)
    .where(eq(stores.ownerUserId, userId))
    .limit(1);
  const store = rows[0];
  if (!store) throw notFound('STORE_NOT_FOUND', 'لا يوجد متجر مرتبط بهذا الحساب.');
  return store;
}

async function buildVendorVisibilityState(app: FastifyInstance, store: typeof stores.$inferSelect) {
  const [policy, cityRows, prodRows, ratingMap] = await Promise.all([
    getVisibilityPolicy(app.db),
    store.cityId
      ? app.db.select({ name: cities.name, slug: cities.slug }).from(cities).where(eq(cities.id, store.cityId)).limit(1)
      : Promise.resolve([]),
    app.db
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.storeId, store.id),
          eq(products.editorialStatus, 'published'),
          sql`${products.availabilityState} <> 'unavailable_hidden'`,
        ),
      ),
    getStoreRatingSummaries(app.db, [store.id]),
  ]);

  const effectiveVisibility = resolveEffectiveVisibility(policy, store.publicVisibilityJson);
  const rating = ratingMap.get(store.id);
  const previewStore = applyPublicStoreVisibility({
    store,
    city: cityRows[0] ?? null,
    productCount: prodRows.length,
    ratingAvg: rating?.avg ?? null,
    ratingCount: rating?.count ?? 0,
    policy,
  });

  const currentFlags: Record<string, boolean> = {};
  for (const key of VISIBILITY_FIELD_KEYS) {
    currentFlags[key] = store.publicVisibilityJson?.[key] !== false;
  }

  return {
    profile: {
      publicRegion: store.publicRegion ?? null,
      publicAddress: store.publicAddress ?? null,
      websiteUrl: store.websiteUrl ?? null,
      workingHours: store.workingHours ?? null,
      storeSocialLinks: store.storeSocialLinksJson ?? [],
      visibilityFlags: currentFlags,
    },
    platformPolicy: policy,
    fieldsMeta: VISIBILITY_FIELD_META,
    effectiveVisibility,
    previewStore,
  };
}

export function registerVisibilityRoutes(app: FastifyInstance): void {
  // Admin: read & update global field visibility policy
  app.get('/admin/vendor-visibility', async (req) => {
    requireRole(req, 'admin');
    const policy = await getVisibilityPolicy(app.db);
    return {
      policy,
      fieldsMeta: VISIBILITY_FIELD_META,
    };
  });

  app.put('/admin/vendor-visibility', async (req) => {
    const auth = requireRole(req, 'admin');
    const input = parse(visibilityPolicyUpdateSchema, req.body);
    const policy = await upsertVisibilityPolicy(app.db, input.policy, auth.user.id);
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'admin.vendor_visibility.updated',
      entity: 'platform_visibility_settings',
      entityId: '1',
      details: { updatedKeys: Object.keys(input.policy) },
      ip: auditIp(req),
    });
    return {
      policy,
      fieldsMeta: VISIBILITY_FIELD_META,
    };
  });

  // Vendor: view policy + effective visibility + visitor preview + manage allowed fields
  app.get('/vendor/visibility', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadVendorStore(app, auth.user.id);
    return buildVendorVisibilityState(app, store);
  });

  app.patch('/vendor/visibility', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadVendorStore(app, auth.user.id);
    if (store.status === 'disabled') {
      throw conflict('STORE_DISABLED', 'لا يمكن تعديل إعدادات متجر معطّل.');
    }
    await assertCanMutateCatalog(app.db, store.id, 'store_edit');

    const input = parse(vendorVisibilityPatchSchema, req.body);
    let nextWebsiteUrl = store.websiteUrl;
    if (input.websiteUrl !== undefined) {
      if (input.websiteUrl === null || input.websiteUrl === '') {
        nextWebsiteUrl = null;
      } else {
        const sanitized = sanitizeExternalUrl(input.websiteUrl);
        if (!sanitized) {
          throw badRequest('INVALID_WEBSITE_URL', 'يرجى إدخال رابط موقع إلكتروني صالح يبدأ بـ https:// أو http:// فقط.');
        }
        nextWebsiteUrl = sanitized;
      }
    }

    const policy = await getVisibilityPolicy(app.db);
    let nextFlags = { ...(store.publicVisibilityJson ?? {}) };
    if (input.visibilityFlags !== undefined) {
      for (const key of VISIBILITY_FIELD_KEYS) {
        if (policy[key] === 'vendor_choice' && typeof input.visibilityFlags[key] === 'boolean') {
          nextFlags[key] = input.visibilityFlags[key];
        }
      }
    }

    const [updated] = await updateAndFetch(
      app.db,
      stores,
      {
        ...(input.publicRegion !== undefined
          ? { publicRegion: input.publicRegion ? input.publicRegion : null }
          : {}),
        ...(input.publicAddress !== undefined
          ? { publicAddress: input.publicAddress ? input.publicAddress : null }
          : {}),
        ...(input.websiteUrl !== undefined ? { websiteUrl: nextWebsiteUrl } : {}),
        ...(input.workingHours !== undefined
          ? { workingHours: input.workingHours ? input.workingHours : null }
          : {}),
        ...(input.storeSocialLinks !== undefined
          ? { storeSocialLinksJson: input.storeSocialLinks }
          : {}),
        ...(input.visibilityFlags !== undefined ? { publicVisibilityJson: nextFlags } : {}),
        updatedAt: new Date(),
      },
      eq(stores.id, store.id),
    );

    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'vendor.visibility.updated',
      entity: 'store',
      entityId: store.id,
      details: { fields: Object.keys(input) },
      ip: auditIp(req),
    });

    return buildVendorVisibilityState(app, updated ?? store);
  });
}
