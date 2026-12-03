import { assertCityAssignment } from '../city-assignment.js';
import type { FastifyInstance } from 'fastify';
import { and, count, eq, gte } from 'drizzle-orm';
import { z } from 'zod';
import { cities, inquiryEvents, products, stores, users, vendorCommercialProfiles } from '../../../db/schema.mysql.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import {
  createSession,
  hashPassword,
  requireRole,
} from '../../../server/auth.js';
import { canTransition } from '../store-state.js';
import { errorChainText, isUniqueViolation } from '../../../server/mysql-errors.js';
import { contactChannelsSchema } from '../contact-channels.js';
import { insertAndFetch, updateAndFetch } from '../../../server/mysql-queries.js';
import { getProfile } from '../../core/profile-read.js';
import {
  assertCanMutateCatalog,
  evaluateStoreEntitlement,
} from '../../subscriptions/lifecycle.js';
import { createSubscriptionRequestTx } from '../../subscriptions/requests.js';
import { serializeRequest } from '../../subscriptions/serializers.js';
import { getRegistrationSettings } from '../../subscriptions/settings.js';

const channelsSchema = contactChannelsSchema;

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
  commercialRegNumber: z.string().trim().max(120).optional(),
  taxNumber: z.string().trim().max(120).optional(),
  nationalIdOrResidence: z.string().trim().max(120).optional(),
  businessAddress: z.string().trim().max(1000).optional(),
  bankIban: z.string().trim().max(80).optional(),
  selectedPlanId: z.string().uuid().optional(),
  selectedRequestType: z.enum(['new', 'free', 'trial']).optional(),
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
    logoPath: row.logoPath,
    coverPath: row.coverPath,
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
    const regSettings = await getRegistrationSettings(app.db);
    const fc = regSettings.fieldsConfig;

    if (fc.city === 'required' && !input.cityId) {
      throw badRequest('FIELD_REQUIRED', 'المدينة مطلوبة حسب إعدادات التسجيل.');
    }
    if (fc.description === 'required' && !input.description.trim()) {
      throw badRequest('FIELD_REQUIRED', 'وصف المتجر مطلوب حسب إعدادات التسجيل.');
    }
    if (fc.contactChannel === 'required' && input.contactChannels.length === 0) {
      throw badRequest('FIELD_REQUIRED', 'قناة تواصل واحدة على الأقل مطلوبة.');
    }
    if (fc.commercialRegNumber === 'required' && !input.commercialRegNumber?.trim()) {
      throw badRequest('FIELD_REQUIRED', 'رقم السجل التجاري مطلوب.');
    }
    if (fc.taxNumber === 'required' && !input.taxNumber?.trim()) {
      throw badRequest('FIELD_REQUIRED', 'الرقم الضريبي مطلوب.');
    }
    if (fc.nationalIdOrResidence === 'required' && !input.nationalIdOrResidence?.trim()) {
      throw badRequest('FIELD_REQUIRED', 'رقم الهوية أو الإقامة مطلوب.');
    }
    if (fc.businessAddress === 'required' && !input.businessAddress?.trim()) {
      throw badRequest('FIELD_REQUIRED', 'عنوان النشاط التجاري مطلوب.');
    }
    if (fc.bankIban === 'required' && !input.bankIban?.trim()) {
      throw badRequest('FIELD_REQUIRED', 'رقم الآيبان البنكي مطلوب.');
    }

    try {
      const result = await app.db.transaction(async (tx) => {
        await assertCityAssignment(tx, input.cityId);
        const [user] = await insertAndFetch(tx, users, {
          email,
          passwordHash: hashPassword(input.password),
          role: 'vendor',
          displayName: input.displayName.trim(),
        });
        if (!user) throw badRequest('REGISTER_FAILED', 'user insert failed');
        const [store] = await insertAndFetch(tx, stores, {
          ownerUserId: user.id,
          name: input.storeName.trim(),
          slug: input.slug ?? autoSlug(input.storeName),
          description: input.description,
          cityId: input.cityId,
          contactChannels: input.contactChannels,
          status: 'registered',
        });
        if (!store) throw badRequest('REGISTER_FAILED', 'store insert failed');

        if (
          input.commercialRegNumber ||
          input.taxNumber ||
          input.nationalIdOrResidence ||
          input.businessAddress ||
          input.bankIban
        ) {
          const now = new Date();
          await tx.insert(vendorCommercialProfiles).values({
            storeId: store.id,
            commercialRegNumber: input.commercialRegNumber?.trim() || null,
            taxNumber: input.taxNumber?.trim() || null,
            nationalIdOrResidence: input.nationalIdOrResidence?.trim() || null,
            businessAddress: input.businessAddress?.trim() || null,
            bankIban: input.bankIban?.trim() || null,
            extraFieldsJson: {},
            createdAt: now,
            updatedAt: now,
          });
        }

        let subscriptionRequest: ReturnType<typeof serializeRequest> | null = null;
        if (input.selectedPlanId) {
          const reqRow = await createSubscriptionRequestTx(tx, {
            storeId: store.id,
            requestedByUserId: user.id,
            targetPlanId: input.selectedPlanId,
            requestType: input.selectedRequestType ?? 'new',
            vendorNotes: 'طلب باقة مبدئي أثناء تسجيل المتجر',
          });
          subscriptionRequest = serializeRequest(reqRow);
        }

        return { user, store, subscriptionRequest };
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
        ...(result.subscriptionRequest ? { subscriptionRequest: result.subscriptionRequest } : {}),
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

  app.get('/vendor/dashboard', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const productStates = await app.db.select({ status: products.editorialStatus, total: count() })
      .from(products).where(eq(products.storeId, store.id)).groupBy(products.editorialStatus);
    const unavailableRows = await app.db.select({ total: count() }).from(products)
      .where(and(eq(products.storeId, store.id), eq(products.availabilityState, 'unavailable_hidden')));
    const inquiryCounts = await app.db.select({ total: count() }).from(inquiryEvents).where(eq(inquiryEvents.storeId, store.id));
    const recentInquiryCounts = await app.db.select({ total: count() }).from(inquiryEvents)
      .where(and(eq(inquiryEvents.storeId, store.id), gte(inquiryEvents.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))));
    const byStatus = Object.fromEntries(productStates.map((row) => [row.status, row.total]));
    const profile = await getProfile(app.db);
    const entitlement = await evaluateStoreEntitlement(app.db, store.id, {
      syncExpired: true,
      actorUserId: auth.user.id,
    });
    const subscriptionSummary = !entitlement.subscriptionModuleActive
      ? { available: false, status: null }
      : {
          available: true,
          status: entitlement.effectiveStatus,
          rawStatus: entitlement.rawStatus,
          hasSubscription: entitlement.hasSubscription,
          requireActiveSubscription: entitlement.requireActiveSubscription,
          planId: entitlement.subscription?.planId ?? null,
          planName: entitlement.subscription?.planNameSnapshot ?? null,
          isFreePlan: entitlement.subscription?.isFreePlan ?? false,
          isTrial: entitlement.subscription?.isTrial ?? false,
          maxProducts: entitlement.maxProducts,
          usedProducts: entitlement.quota.countedProducts,
          remainingProducts: entitlement.remainingProducts,
          excessProductsCount: entitlement.excessProductsCount,
          daysRemaining: entitlement.daysRemaining,
          expiresAt: entitlement.subscription?.expiresAt
            ? new Date(entitlement.subscription.expiresAt).toISOString()
            : null,
          isExpiringSoon: entitlement.isExpiringSoon,
          isOverLimitBlocked: entitlement.isOverLimitBlocked,
          canCreateProducts: entitlement.canCreateProducts,
          canMutateCatalog: entitlement.canMutateCatalog,
          canBePublic: entitlement.canBePublic,
          blockCode: entitlement.blockCode,
          blockReason: entitlement.blockReason,
        };
    return {
      store: serializeStore(store),
      operatingProfile: profile ? { availabilityMode: profile.availabilityMode, currency: profile.currency } : null,
      metrics: {
        totalProducts: productStates.reduce((total, row) => total + row.total, 0),
        publishedProducts: byStatus.published ?? 0,
        unpublishedProducts: byStatus.draft ?? 0,
        pendingReviewProducts: byStatus.pending_review ?? 0,
        rejectedProducts: byStatus.rejected ?? 0,
        unavailableProducts: unavailableRows[0]?.total ?? 0,
        archivedProducts: byStatus.archived ?? 0,
        contactStartsRecorded: inquiryCounts[0]?.total ?? 0,
        contactStartsLast30Days: recentInquiryCounts[0]?.total ?? 0,
      },
      subscription: subscriptionSummary,
    };
  });

  app.patch('/vendor/store', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    if (store.status === 'disabled') {
      throw conflict('STORE_DISABLED', 'disabled stores cannot be edited');
    }
    await assertCanMutateCatalog(app.db, store.id, 'store_edit');
    const input = parse(patchSchema, req.body);
    const updated = await app.db.transaction(async (tx) => {
      const [lockedStore] = await tx.select({ cityId: stores.cityId }).from(stores).where(eq(stores.id, store.id)).for('update');
      if (!lockedStore) throw notFound('STORE_NOT_FOUND', 'unknown store');
      await assertCityAssignment(tx, input.cityId, lockedStore.cityId);
      const [row] = await updateAndFetch(tx, stores, {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.cityId !== undefined ? { cityId: input.cityId } : {}),
        ...(input.contactChannels !== undefined
          ? { contactChannels: input.contactChannels }
          : {}),
        updatedAt: new Date(),
      }, eq(stores.id, store.id));
      return row;
    });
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
    await assertCanMutateCatalog(app.db, store.id, 'store_edit');
    const rule = canTransition('submit', store.status);
    if (!rule) {
      throw conflict(
        'INVALID_TRANSITION',
        `cannot submit from status ${store.status}`,
      );
    }
    const [updated] = await updateAndFetch(app.db, stores, { status: rule.to, updatedAt: new Date() }, eq(stores.id, store.id));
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
