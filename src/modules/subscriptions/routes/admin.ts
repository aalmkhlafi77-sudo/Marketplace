import { randomUUID } from 'node:crypto';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lte,
  or,
  type SQL,
} from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  cities,
  products,
  stores,
  subscriptionHistory,
  subscriptionNotificationLogs,
  subscriptionPayments,
  subscriptionPlans,
  subscriptionRequests,
  users,
  vendorCommercialProfiles,
  vendorDocuments,
  vendorSubscriptions,
} from '../../../db/schema.mysql.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import type { Db } from '../../../server/db.js';
import { withNamedLock } from '../../../server/db.js';
import { isUniqueViolation } from '../../../server/mysql-errors.js';
import { containsLike } from '../../../server/mysql-search.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { getProfile } from '../../core/profile-read.js';
import {
  ACCENT_COLOR_REGEX,
  DEFAULT_PLAN_ACCENT_COLOR,
  DEFAULT_PLAN_ICON,
  DURATION_UNITS,
  FIELD_MODES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PLAN_ICONS,
  PLAN_KINDS,
  REQUEST_STATUSES,
  REQUEST_TYPES,
} from '../constants.js';
import { deriveWarningThresholdDays, evaluateStoreEntitlement } from '../lifecycle.js';
import {
  dispatchSubscriptionNotification,
  notifyPostCommit,
  type DispatchSubscriptionNotificationInput,
} from '../notifications.js';
import { summarizePaymentLedger } from '../payments.js';
import {
  adminAssignStorePlan,
  adminReactivateOrExtendSubscription,
  adminSuspendSubscription,
  approveSubscriptionRequest,
  recordAdminSubscriptionPayment,
  rejectSubscriptionRequest,
  updateSubscriptionRequestPayment,
} from '../requests.js';
import { runProtectedSubscriptionSweep } from '../scheduler.js';
import {
  serializeCommercialProfile,
  serializeDocument,
  serializeHistory,
  serializeNotificationLog,
  serializePayment,
  serializePlan,
  serializeRequest,
  serializeSubscription,
} from '../serializers.js';
import {
  getNotificationSettings,
  getRegistrationSettings,
  upsertNotificationSettings,
  upsertRegistrationSettings,
} from '../settings.js';

const planBodySchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'المعرف المختصر يجب أن يحتوي أحرفاً إنجليزية وأرقاماً وشرطات فقط')
      .optional(),
    name: z.string().trim().min(2).max(120),
    shortDescription: z.string().trim().max(240).default(''),
    description: z.string().trim().max(2000).default(''),
    icon: z.enum(PLAN_ICONS).default(DEFAULT_PLAN_ICON),
    accentColor: z
      .string()
      .trim()
      .regex(ACCENT_COLOR_REGEX, 'لون الباقة يجب أن يكون بصيغة Hex مثل #134433')
      .default(DEFAULT_PLAN_ACCENT_COLOR),
    planKind: z.enum(PLAN_KINDS),
    priceMinor: z.coerce.number().int().min(0).max(900_000_000).default(0),
    durationValue: z.coerce.number().int().min(1).max(3650),
    durationUnit: z.enum(DURATION_UNITS),
    trialDays: z.coerce.number().int().min(0).max(365).default(0),
    maxProducts: z.coerce.number().int().min(0).max(1_000_000),
    features: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
    termsText: z.string().trim().max(10_000).default(''),
    sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
    isActive: z.boolean().default(true),
    allowNewSignups: z.boolean().default(true),
    isPublic: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
  })
  .refine(
    (data) => data.planKind !== 'free' || data.priceMinor === 0,
    'الباقة المجانية يجب أن يكون سعرها 0.',
  );

const planPatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  shortDescription: z.string().trim().max(240).optional(),
  description: z.string().trim().max(2000).optional(),
  icon: z.enum(PLAN_ICONS).optional(),
  accentColor: z
    .string()
    .trim()
    .regex(ACCENT_COLOR_REGEX, 'لون الباقة يجب أن يكون بصيغة Hex مثل #134433')
    .optional(),
  planKind: z.enum(PLAN_KINDS).optional(),
  priceMinor: z.coerce.number().int().min(0).max(900_000_000).optional(),
  durationValue: z.coerce.number().int().min(1).max(3650).optional(),
  durationUnit: z.enum(DURATION_UNITS).optional(),
  trialDays: z.coerce.number().int().min(0).max(365).optional(),
  maxProducts: z.coerce.number().int().min(0).max(1_000_000).optional(),
  features: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
  termsText: z.string().trim().max(10_000).optional(),
  sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
  allowNewSignups: z.boolean().optional(),
  isPublic: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

const regSettingsPatchSchema = z.object({
  fieldsConfig: z
    .object({
      commercialRegNumber: z.enum(FIELD_MODES).optional(),
      taxNumber: z.enum(FIELD_MODES).optional(),
      nationalIdOrResidence: z.enum(FIELD_MODES).optional(),
      businessAddress: z.enum(FIELD_MODES).optional(),
      bankIban: z.enum(FIELD_MODES).optional(),
      commercialRegDoc: z.enum(FIELD_MODES).optional(),
      identityDoc: z.enum(FIELD_MODES).optional(),
      city: z.enum(FIELD_MODES).optional(),
      description: z.enum(FIELD_MODES).optional(),
      contactChannel: z.enum(FIELD_MODES).optional(),
    })
    .optional(),
  requireActiveSubscription: z.boolean().optional(),
  allowPublicPlanSelectionOnRegister: z.boolean().optional(),
  requireDocumentsBeforeStoreApproval: z.boolean().optional(),
  maxDocumentSizeBytes: z.coerce.number().int().min(102400).max(5242880).optional(),
});

const notifSettingsPatchSchema = z.object({
  enabled: z.boolean().optional(),
  daysBeforeExpiry: z.array(z.coerce.number().int().min(0).max(90)).max(15).optional(),
  repeatCooldownHours: z.coerce.number().int().min(1).max(720).optional(),
  templates: z
    .record(
      z.string().min(1),
      z.object({
        title: z.string().trim().min(1).max(255),
        body: z.string().trim().min(1).max(4000),
      }),
    )
    .optional(),
  channelsConfig: z
    .object({
      inApp: z.boolean().optional(),
      emailReady: z.boolean().optional(),
      whatsappReady: z.boolean().optional(),
      smsReady: z.boolean().optional(),
    })
    .optional(),
});

const subscriptionsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(['active', 'trial_active', 'expired', 'suspended', 'over_limit', 'expiring_soon']).optional(),
  planId: z.string().uuid().optional(),
  planKind: z.enum(PLAN_KINDS).optional(),
  cityId: z.string().uuid().optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  sortBy: z.enum(['updatedAt', 'expiresAt', 'createdAt', 'planName', 'price', 'maxProducts']).default('updatedAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

const requestsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(REQUEST_STATUSES).optional(),
  type: z.enum(REQUEST_TYPES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  planId: z.string().uuid().optional(),
  planKind: z.enum(PLAN_KINDS).optional(),
  cityId: z.string().uuid().optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  sortBy: z.enum(['createdAt', 'amountMinor', 'requestStatus']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

const historyQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  storeId: z.string().uuid().optional(),
  eventType: z.string().trim().max(64).optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

const paymentsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  storeId: z.string().uuid().optional(),
  subscriptionId: z.string().uuid().optional(),
  planId: z.string().uuid().optional(),
  cityId: z.string().uuid().optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  sortBy: z.enum(['createdAt', 'paidAt', 'amountMinor']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

function parseDateBoundary(raw: string | undefined, endOfDay = false): Date | null {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsed = new Date(isDateOnly ? `${trimmed}${endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z'}` : trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function resolveStoreIdsByCityAndSearch(
  db: Db,
  opts: { cityId?: string; q?: string },
): Promise<string[] | null> {
  if (!opts.cityId && !opts.q) return null;

  const storeConds: SQL[] = [];
  if (opts.cityId) storeConds.push(eq(stores.cityId, opts.cityId));

  if (opts.q) {
    const matchedUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(or(containsLike(users.email, opts.q), containsLike(users.displayName, opts.q)));
    const userIds = matchedUsers.map((u) => u.id);
    const searchConds: SQL[] = [containsLike(stores.name, opts.q), containsLike(stores.slug, opts.q)];
    if (userIds.length > 0) searchConds.push(inArray(stores.ownerUserId, userIds));
    storeConds.push(or(...searchConds)!);
  }

  const rows = await db
    .select({ id: stores.id })
    .from(stores)
    .where(storeConds.length ? and(...storeConds) : undefined);
  return rows.map((r) => r.id);
}

function autoPlanSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const suffix = randomUUID().slice(0, 6);
  return base.length >= 2 ? `${base}-${suffix}` : `plan-${suffix}`;
}

export function registerAdminSubscriptionRoutes(app: FastifyInstance): void {
  // ── Plans CRUD ────────────────────────────────────────────────────────────────
  app.get('/admin/subscriptions/plans', async (req) => {
    requireRole(req, 'admin');
    const q = (req.query as Record<string, string | undefined>) ?? {};
    const includeArchived = q.includeArchived !== 'false';
    const conds: SQL[] = [];
    if (!includeArchived) conds.push(eq(subscriptionPlans.isArchived, false));
    if (q.kind === 'free' || q.kind === 'paid') conds.push(eq(subscriptionPlans.planKind, q.kind));

    const [profile, filteredPlans, allSubs] = await Promise.all([
      getProfile(app.db),
      app.db
        .select()
        .from(subscriptionPlans)
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(asc(subscriptionPlans.sortOrder), asc(subscriptionPlans.priceMinor)),
      app.db.select({ planId: vendorSubscriptions.planId }).from(vendorSubscriptions),
    ]);

    const countByPlan = new Map<string, number>();
    for (const sub of allSubs) {
      countByPlan.set(sub.planId, (countByPlan.get(sub.planId) ?? 0) + 1);
    }

    return {
      currency: profile?.currency ?? 'SAR',
      plans: filteredPlans.map((p) => ({
        ...serializePlan(p),
        subscribersCount: countByPlan.get(p.id) ?? 0,
      })),
    };
  });

  app.post('/admin/subscriptions/plans', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const input = parse(planBodySchema, req.body);
    const profile = await getProfile(app.db);
    const currency = profile?.currency ?? 'SAR';
    const slug = input.slug ?? autoPlanSlug(input.name);
    const now = new Date();
    const id = randomUUID();
    const row = {
      id,
      slug,
      name: input.name,
      shortDescription: input.shortDescription,
      description: input.description,
      icon: input.icon,
      accentColor: input.accentColor,
      planKind: input.planKind,
      priceMinor: input.planKind === 'free' ? 0 : input.priceMinor,
      currency,
      durationValue: input.durationValue,
      durationUnit: input.durationUnit,
      trialDays: input.trialDays,
      maxProducts: input.maxProducts,
      featuresJson: input.features,
      termsText: input.termsText,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      allowNewSignups: input.allowNewSignups,
      isPublic: input.isPublic,
      isFeatured: input.isFeatured,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await app.db.insert(subscriptionPlans).values(row);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('SLUG_TAKEN', 'المعرف المختصر للباقة مستخدم بالفعل.');
      }
      throw err;
    }

    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.plan.created',
      entity: 'subscription_plan',
      entityId: id,
      details: { slug, name: input.name, planKind: input.planKind, maxProducts: input.maxProducts },
      ip: auditIp(req),
    });

    reply.code(201);
    return { plan: serializePlan(row) };
  });

  app.patch('/admin/subscriptions/plans/:id', async (req) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const input = parse(planPatchSchema, req.body);

    const existingRows = await app.db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, params.id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw notFound('PLAN_NOT_FOUND', 'الباقة غير موجودة.');

    const nextKind = input.planKind ?? existing.planKind;
    const nextPrice =
      nextKind === 'free' ? 0 : (input.priceMinor ?? existing.priceMinor);
    if (nextKind === 'free' && nextPrice !== 0) {
      throw badRequest('FREE_PLAN_PRICE_ZERO', 'سعر الباقة المجانية يجب أن يساوي 0.');
    }

    const profile = await getProfile(app.db);
    const now = new Date();
    await app.db
      .update(subscriptionPlans)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.shortDescription !== undefined ? { shortDescription: input.shortDescription } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.accentColor !== undefined ? { accentColor: input.accentColor } : {}),
        ...(input.planKind !== undefined ? { planKind: input.planKind } : {}),
        priceMinor: nextPrice,
        currency: profile?.currency ?? existing.currency,
        ...(input.durationValue !== undefined ? { durationValue: input.durationValue } : {}),
        ...(input.durationUnit !== undefined ? { durationUnit: input.durationUnit } : {}),
        ...(input.trialDays !== undefined ? { trialDays: input.trialDays } : {}),
        ...(input.maxProducts !== undefined ? { maxProducts: input.maxProducts } : {}),
        ...(input.features !== undefined ? { featuresJson: input.features } : {}),
        ...(input.termsText !== undefined ? { termsText: input.termsText } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.allowNewSignups !== undefined ? { allowNewSignups: input.allowNewSignups } : {}),
        ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
        ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
        ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
        updatedAt: now,
      })
      .where(eq(subscriptionPlans.id, existing.id));

    const updatedRows = await app.db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, existing.id))
      .limit(1);

    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.plan.updated',
      entity: 'subscription_plan',
      entityId: existing.id,
      details: { fields: Object.keys(input), retroactiveMutation: false },
      ip: auditIp(req),
    });

    return { plan: serializePlan(updatedRows[0]!) };
  });

  app.post('/admin/subscriptions/plans/:id/archive', async (req) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const body = parse(z.object({ archived: z.boolean().default(true) }), req.body ?? {});

    const existingRows = await app.db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, params.id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw notFound('PLAN_NOT_FOUND', 'الباقة غير موجودة.');

    await app.db
      .update(subscriptionPlans)
      .set({
        isArchived: body.archived,
        isActive: body.archived ? false : existing.isActive,
        allowNewSignups: body.archived ? false : existing.allowNewSignups,
        updatedAt: new Date(),
      })
      .where(eq(subscriptionPlans.id, existing.id));

    const updated = await app.db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, existing.id))
      .limit(1);

    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: body.archived ? 'subscription.plan.archived' : 'subscription.plan.unarchived',
      entity: 'subscription_plan',
      entityId: existing.id,
      details: {},
      ip: auditIp(req),
    });

    return { plan: serializePlan(updated[0]!) };
  });

  app.delete('/admin/subscriptions/plans/:id', async (req) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);

    const [planRows, subRef, reqRef, payRef, histPrev, histNew] = await Promise.all([
      app.db.select().from(subscriptionPlans).where(eq(subscriptionPlans.id, params.id)).limit(1),
      app.db
        .select({ id: vendorSubscriptions.id })
        .from(vendorSubscriptions)
        .where(eq(vendorSubscriptions.planId, params.id))
        .limit(1),
      app.db
        .select({ id: subscriptionRequests.id })
        .from(subscriptionRequests)
        .where(eq(subscriptionRequests.targetPlanId, params.id))
        .limit(1),
      app.db
        .select({ id: subscriptionPayments.id })
        .from(subscriptionPayments)
        .where(eq(subscriptionPayments.planId, params.id))
        .limit(1),
      app.db
        .select({ id: subscriptionHistory.id })
        .from(subscriptionHistory)
        .where(eq(subscriptionHistory.previousPlanId, params.id))
        .limit(1),
      app.db
        .select({ id: subscriptionHistory.id })
        .from(subscriptionHistory)
        .where(eq(subscriptionHistory.newPlanId, params.id))
        .limit(1),
    ]);

    if (!planRows[0]) throw notFound('PLAN_NOT_FOUND', 'الباقة غير موجودة.');
    if (subRef[0] || reqRef[0] || payRef[0] || histPrev[0] || histNew[0]) {
      throw conflict(
        'PLAN_IN_USE',
        'لا يمكن حذف الباقة نهائياً لارتباطها باشتراكات أو طلبات أو مدفوعات أو سجل تاريخي. استخدم الأرشفة بدلاً من الحذف.',
      );
    }

    await app.db.delete(subscriptionPlans).where(eq(subscriptionPlans.id, params.id));

    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.plan.deleted',
      entity: 'subscription_plan',
      entityId: params.id,
      details: { name: planRows[0].name },
      ip: auditIp(req),
    });

    return { deleted: true };
  });

  // ── Overview KPIs ─────────────────────────────────────────────────────────────
  app.get('/admin/subscriptions/overview', async (req) => {
    requireRole(req, 'admin');
    const [profile, plans, subs, reqs, docs, allStores, paymentRows] = await Promise.all([
      getProfile(app.db),
      app.db.select().from(subscriptionPlans),
      app.db.select().from(vendorSubscriptions),
      app.db
        .select({
          requestStatus: subscriptionRequests.requestStatus,
          requestType: subscriptionRequests.requestType,
        })
        .from(subscriptionRequests),
      app.db.select({ status: vendorDocuments.status }).from(vendorDocuments),
      app.db.select({ id: stores.id }).from(stores),
      app.db
        .select({
          paymentStatus: subscriptionPayments.paymentStatus,
          amountMinor: subscriptionPayments.amountMinor,
          currency: subscriptionPayments.currency,
        })
        .from(subscriptionPayments),
    ]);

    let activeCount = 0;
    let freeActiveCount = 0;
    let paidActiveCount = 0;
    let trialCount = 0;
    let expiringSoonCount = 0;
    let expiredCount = 0;
    let suspendedCount = 0;
    let overLimitCount = 0;

    for (const sub of subs) {
      const ent = await evaluateStoreEntitlement(app.db, sub.storeId, { syncExpired: true });
      const activeSub = ent.subscription ?? sub;
      if (ent.effectiveStatus === 'expiring_soon') {
        expiringSoonCount += 1;
      }
      if (ent.effectiveStatus === 'expired') {
        expiredCount += 1;
      } else if (ent.effectiveStatus === 'suspended') {
        suspendedCount += 1;
      } else if (ent.rawStatus === 'trial_active') {
        trialCount += 1;
      } else {
        activeCount += 1;
        if (activeSub.isFreePlan || activeSub.planKindSnapshot === 'free') {
          freeActiveCount += 1;
        } else {
          paidActiveCount += 1;
        }
      }
      if (ent.isOverLimitBlocked) {
        overLimitCount += 1;
      }
    }

    const revenueSummary = summarizePaymentLedger(paymentRows);
    const defaultCurrency = (profile?.currency ?? 'SAR').toUpperCase();
    const paidRevenueMinor = revenueSummary.confirmedByCurrency[defaultCurrency] ?? 0;

    return {
      currency: profile?.currency ?? 'SAR',
      totalStores: allStores.length,
      totalPlans: plans.filter((p) => !p.isArchived).length,
      activePlans: plans.filter((p) => !p.isArchived && p.isActive).length,
      totalSubscriptions: subs.length,
      activeCount,
      freeActiveCount,
      paidActiveCount,
      trialCount,
      expiringSoonCount,
      expiredCount,
      suspendedCount,
      overLimitCount,
      pendingRequestsCount: reqs.filter((r) => r.requestStatus === 'pending_review').length,
      renewalRequestsCount: reqs.filter((r) => r.requestType === 'renewal').length,
      upgradeRequestsCount: reqs.filter((r) => r.requestType === 'upgrade').length,
      downgradeRequestsCount: reqs.filter((r) => r.requestType === 'downgrade').length,
      pendingDocsCount: docs.filter((d) => d.status === 'pending').length,
      paidRevenueMinor,
      confirmedRevenueByCurrency: revenueSummary.confirmedByCurrency,
      pendingRevenueByCurrency: revenueSummary.pendingByCurrency,
      refundedByCurrency: revenueSummary.refundedByCurrency,
      paidTransactionsCount: revenueSummary.paidTransactionsCount,
    };
  });

  // ── Subscriptions List (SQL filtered, sorted & paginated) ─────────────────────
  app.get('/admin/subscriptions', async (req) => {
    requireRole(req, 'admin');
    const q = parse(subscriptionsQuerySchema, req.query ?? {});
    const now = new Date();
    const notifSettings = await getNotificationSettings(app.db);
    const warnDays = deriveWarningThresholdDays(notifSettings.daysBeforeExpiry);
    const warnCutoff = new Date(now.getTime() + warnDays * 24 * 60 * 60 * 1000);

    const conds: SQL[] = [];
    if (q.planId) conds.push(eq(vendorSubscriptions.planId, q.planId));
    if (q.planKind) conds.push(eq(vendorSubscriptions.planKindSnapshot, q.planKind));
    if (q.paymentStatus) conds.push(eq(vendorSubscriptions.manualPaymentStatus, q.paymentStatus));

    const dateFrom = parseDateBoundary(q.dateFrom, false);
    const dateTo = parseDateBoundary(q.dateTo, true);
    if (dateFrom) conds.push(gte(vendorSubscriptions.createdAt, dateFrom));
    if (dateTo) conds.push(lte(vendorSubscriptions.createdAt, dateTo));

    if (q.status === 'suspended') {
      conds.push(eq(vendorSubscriptions.status, 'suspended'));
    } else if (q.status === 'expired') {
      conds.push(
        or(
          eq(vendorSubscriptions.status, 'expired'),
          and(
            inArray(vendorSubscriptions.status, ['active', 'trial_active']),
            lte(vendorSubscriptions.expiresAt, now),
          ),
        )!,
      );
    } else if (q.status === 'over_limit') {
      conds.push(eq(vendorSubscriptions.isOverLimitBlocked, true));
    } else if (q.status === 'trial_active') {
      conds.push(and(eq(vendorSubscriptions.status, 'trial_active'), gt(vendorSubscriptions.expiresAt, now))!);
    } else if (q.status === 'active') {
      conds.push(
        and(
          eq(vendorSubscriptions.status, 'active'),
          gt(vendorSubscriptions.expiresAt, now),
          eq(vendorSubscriptions.isOverLimitBlocked, false),
        )!,
      );
    } else if (q.status === 'expiring_soon') {
      conds.push(
        and(
          inArray(vendorSubscriptions.status, ['active', 'trial_active']),
          gt(vendorSubscriptions.expiresAt, now),
          lte(vendorSubscriptions.expiresAt, warnCutoff),
          eq(vendorSubscriptions.isOverLimitBlocked, false),
        )!,
      );
    }

    if (q.cityId || q.q) {
      const storeIdsByStoreOrUser = await resolveStoreIdsByCityAndSearch(app.db, {
        cityId: q.cityId,
        q: q.q,
      });
      if (q.cityId) {
        if (!storeIdsByStoreOrUser || storeIdsByStoreOrUser.length === 0) {
          if (q.q) {
            // Even if search didn't match store/user, city filter restricts storeId strictly
            const cityOnlyStores = await resolveStoreIdsByCityAndSearch(app.db, { cityId: q.cityId });
            if (!cityOnlyStores || cityOnlyStores.length === 0) {
              return { total: 0, limit: q.limit, offset: q.offset, items: [], unsubscribedStores: [] };
            }
            conds.push(inArray(vendorSubscriptions.storeId, cityOnlyStores));
            conds.push(containsLike(vendorSubscriptions.planNameSnapshot, q.q));
          } else {
            return { total: 0, limit: q.limit, offset: q.offset, items: [], unsubscribedStores: [] };
          }
        } else {
          conds.push(inArray(vendorSubscriptions.storeId, storeIdsByStoreOrUser));
        }
      } else if (q.q) {
        const searchTerms: SQL[] = [containsLike(vendorSubscriptions.planNameSnapshot, q.q)];
        if (storeIdsByStoreOrUser && storeIdsByStoreOrUser.length > 0) {
          searchTerms.push(inArray(vendorSubscriptions.storeId, storeIdsByStoreOrUser));
        }
        conds.push(or(...searchTerms)!);
      }
    }

    const whereClause = conds.length ? and(...conds) : undefined;
    const sortCol = {
      updatedAt: vendorSubscriptions.updatedAt,
      expiresAt: vendorSubscriptions.expiresAt,
      createdAt: vendorSubscriptions.createdAt,
      planName: vendorSubscriptions.planNameSnapshot,
      price: vendorSubscriptions.priceMinorSnapshot,
      maxProducts: vendorSubscriptions.maxProductsSnapshot,
    }[q.sortBy];
    const orderExpr = q.sortDir === 'asc' ? asc(sortCol) : desc(sortCol);

    const [totalRows, pageSubs, allSubIds, storeRows, userRows, cityRows, prodCounts] = await Promise.all([
      app.db.select({ total: count() }).from(vendorSubscriptions).where(whereClause),
      app.db
        .select()
        .from(vendorSubscriptions)
        .where(whereClause)
        .orderBy(orderExpr, desc(vendorSubscriptions.id))
        .limit(q.limit)
        .offset(q.offset),
      app.db.select({ storeId: vendorSubscriptions.storeId }).from(vendorSubscriptions),
      app.db.select().from(stores),
      app.db.select({ id: users.id, email: users.email, displayName: users.displayName }).from(users),
      app.db.select().from(cities),
      app.db
        .select({ storeId: products.storeId, total: count() })
        .from(products)
        .where(and(inArray(products.editorialStatus, ['draft', 'pending_review', 'published', 'rejected'])))
        .groupBy(products.storeId),
    ]);

    const storeById = new Map(storeRows.map((s) => [s.id, s]));
    const userById = new Map(userRows.map((u) => [u.id, u]));
    const cityById = new Map(cityRows.map((c) => [c.id, c]));
    const subscribedStoreIds = new Set(allSubIds.map((s) => s.storeId));
    const productCounts = new Map(prodCounts.map((r) => [r.storeId, Number(r.total ?? 0)]));

    const items = await Promise.all(
      pageSubs.map(async (sub) => {
        const store = storeById.get(sub.storeId);
        const owner = store ? userById.get(store.ownerUserId) : null;
        const city = store?.cityId ? cityById.get(store.cityId) : null;
        const ent = await evaluateStoreEntitlement(app.db, sub.storeId, { syncExpired: true });
        return {
          ...serializeSubscription(ent.subscription ?? sub, ent),
          storeName: store?.name ?? '',
          storeSlug: store?.slug ?? '',
          storeStatus: store?.status ?? '',
          cityId: store?.cityId ?? null,
          cityName: city?.name ?? null,
          vendorEmail: owner?.email ?? '',
          vendorName: owner?.displayName ?? '',
          countedProducts: productCounts.get(sub.storeId) ?? 0,
        };
      }),
    );

    const unsubscribedStores = storeRows
      .filter((s) => !subscribedStoreIds.has(s.id))
      .map((s) => {
        const owner = userById.get(s.ownerUserId);
        const city = s.cityId ? cityById.get(s.cityId) : null;
        return {
          storeId: s.id,
          storeName: s.name,
          storeSlug: s.slug,
          storeStatus: s.status,
          cityId: s.cityId ?? null,
          cityName: city?.name ?? null,
          vendorEmail: owner?.email ?? '',
          vendorName: owner?.displayName ?? '',
          countedProducts: productCounts.get(s.id) ?? 0,
        };
      });

    return {
      total: Number(totalRows[0]?.total ?? 0),
      limit: q.limit,
      offset: q.offset,
      items,
      unsubscribedStores,
    };
  });

  app.get('/admin/subscriptions/:id/history', async (req) => {
    requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const subRows = await app.db
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.id, params.id))
      .limit(1);
    const sub = subRows[0];
    if (!sub) throw notFound('SUBSCRIPTION_NOT_FOUND', 'الاشتراك غير موجود.');

    const [history, paymentRows] = await Promise.all([
      app.db
        .select()
        .from(subscriptionHistory)
        .where(eq(subscriptionHistory.storeId, sub.storeId))
        .orderBy(desc(subscriptionHistory.createdAt))
        .limit(100),
      app.db
        .select()
        .from(subscriptionPayments)
        .where(eq(subscriptionPayments.storeId, sub.storeId))
        .orderBy(desc(subscriptionPayments.createdAt))
        .limit(100),
    ]);
    return {
      history: history.map(serializeHistory),
      payments: paymentRows.map(serializePayment),
    };
  });

  app.post('/admin/subscriptions/assign', async (req) => {
    const auth = requireRole(req, 'admin');
    const input = parse(
      z.object({
        storeId: z.string().uuid(),
        planId: z.string().uuid(),
        isTrial: z.boolean().optional().default(false),
        durationDaysOverride: z.coerce.number().int().min(1).max(3650).optional(),
        manualPaymentStatus: z.enum(PAYMENT_STATUSES).optional(),
        manualPaymentRef: z.string().trim().max(191).optional().nullable(),
        paidAmountMinor: z.coerce.number().int().min(0).max(900_000_000).optional().nullable(),
        paymentMethod: z.enum(PAYMENT_METHODS).optional(),
        paymentNote: z.string().trim().max(1000).optional().nullable(),
        idempotencyKey: z.string().trim().min(4).max(128).optional().nullable(),
        paidAt: z.string().trim().optional().nullable(),
        adminNote: z.string().trim().max(2000).optional().nullable(),
      }),
      req.body,
    );
    const headerIdem =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim()
        : undefined;
    const sub = await adminAssignStorePlan(app.db, {
      ...input,
      idempotencyKey: input.idempotencyKey ?? headerIdem ?? null,
      paidAt: input.paidAt ? parseDateBoundary(input.paidAt, false) : null,
      adminUserId: auth.user.id,
    });
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.admin.assigned',
      entity: 'vendor_subscription',
      entityId: sub.id,
      details: {
        storeId: sub.storeId,
        planId: sub.planId,
        isTrial: sub.isTrial,
        manualPaymentStatus: sub.manualPaymentStatus,
        paidAmountMinor: sub.paidAmountMinor,
      },
      ip: auditIp(req),
    });
    const ent = await evaluateStoreEntitlement(app.db, sub.storeId, { syncExpired: false });
    return { subscription: serializeSubscription(sub, ent) };
  });

  app.post('/admin/subscriptions/:id/suspend', async (req) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const body = parse(z.object({ reason: z.string().trim().min(2).max(2000) }), req.body);
    const sub = await adminSuspendSubscription(app.db, params.id, auth.user.id, body.reason);
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.suspended',
      entity: 'vendor_subscription',
      entityId: sub.id,
      details: { storeId: sub.storeId, reason: body.reason },
      ip: auditIp(req),
    });
    return { subscription: serializeSubscription(sub) };
  });

  app.post('/admin/subscriptions/:id/reactivate', async (req) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const body = parse(
      z.object({
        extendDays: z.coerce.number().int().min(1).max(3650).optional(),
        extendMonths: z.coerce.number().int().min(1).max(120).optional(),
        adminNote: z.string().trim().max(2000).optional().nullable(),
      }),
      req.body ?? {},
    );
    const sub = await adminReactivateOrExtendSubscription(app.db, params.id, auth.user.id, body);
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.reactivated',
      entity: 'vendor_subscription',
      entityId: sub.id,
      details: { storeId: sub.storeId, ...body },
      ip: auditIp(req),
    });
    const ent = await evaluateStoreEntitlement(app.db, sub.storeId, { syncExpired: false });
    return { subscription: serializeSubscription(sub, ent) };
  });

  const paymentMutationSchema = z.object({
    manualPaymentStatus: z.enum(PAYMENT_STATUSES).optional(),
    paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
    manualPaymentRef: z.string().trim().max(191).optional().nullable(),
    paymentReference: z.string().trim().max(191).optional().nullable(),
    paidAmountMinor: z.coerce.number().int().min(0).max(900_000_000).optional().nullable(),
    amountMinor: z.coerce.number().int().min(0).max(900_000_000).optional().nullable(),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    note: z.string().trim().max(1000).optional().nullable(),
    adminNote: z.string().trim().max(2000).optional().nullable(),
    idempotencyKey: z.string().trim().min(4).max(128).optional().nullable(),
    paidAt: z.string().trim().optional().nullable(),
  });

  const handlePaymentRecord = async (
    req: FastifyRequest<{ Params: { id: string } }>,
  ) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const body = parse(paymentMutationSchema, req.body);
    const status = body.paymentStatus ?? body.manualPaymentStatus;
    if (!status) {
      throw badRequest('PAYMENT_STATUS_REQUIRED', 'حالة الدفع مطلوبة.');
    }
    const headerIdem =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim()
        : undefined;
    const paidAmountMinor = body.amountMinor ?? body.paidAmountMinor;
    const paymentReference = body.paymentReference ?? body.manualPaymentRef;

    const result = await recordAdminSubscriptionPayment(app.db, params.id, auth.user.id, {
      paymentStatus: status,
      paidAmountMinor,
      paymentReference,
      paymentMethod: body.paymentMethod,
      note: body.note,
      adminNote: body.adminNote,
      idempotencyKey: body.idempotencyKey ?? headerIdem ?? null,
      paidAt: body.paidAt ? parseDateBoundary(body.paidAt, false) : null,
    });

    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.payment.recorded',
      entity: 'subscription_payment',
      entityId: result.payment.id,
      details: {
        subscriptionId: params.id,
        storeId: result.subscription.storeId,
        paymentStatus: status,
        amountMinor: result.payment.amountMinor,
        duplicate: result.duplicate,
      },
      ip: auditIp(req),
    });

    const ent = await evaluateStoreEntitlement(app.db, result.subscription.storeId, {
      syncExpired: false,
    });
    return {
      subscription: serializeSubscription(result.subscription, ent),
      payment: serializePayment(result.payment),
      duplicate: result.duplicate,
    };
  };

  app.patch('/admin/subscriptions/:id/payment', handlePaymentRecord);
  app.post('/admin/subscriptions/:id/payments', handlePaymentRecord);

  // ── Requests Center (SQL filtered, sorted & paginated) ────────────────────────
  app.get('/admin/subscriptions/requests', async (req) => {
    requireRole(req, 'admin');
    const q = parse(requestsQuerySchema, req.query ?? {});

    const conds: SQL[] = [];
    if (q.status) conds.push(eq(subscriptionRequests.requestStatus, q.status));
    if (q.type) conds.push(eq(subscriptionRequests.requestType, q.type));
    if (q.paymentStatus) conds.push(eq(subscriptionRequests.paymentStatus, q.paymentStatus));
    if (q.planId) conds.push(eq(subscriptionRequests.targetPlanId, q.planId));
    if (q.planKind) conds.push(eq(subscriptionRequests.planKindSnapshot, q.planKind));

    const dateFrom = parseDateBoundary(q.dateFrom, false);
    const dateTo = parseDateBoundary(q.dateTo, true);
    if (dateFrom) conds.push(gte(subscriptionRequests.createdAt, dateFrom));
    if (dateTo) conds.push(lte(subscriptionRequests.createdAt, dateTo));

    if (q.cityId || q.q) {
      const storeIdsByFilter = await resolveStoreIdsByCityAndSearch(app.db, {
        cityId: q.cityId,
        q: q.q,
      });
      if (q.cityId) {
        const cityOnlyStores = await resolveStoreIdsByCityAndSearch(app.db, { cityId: q.cityId });
        if (!cityOnlyStores || cityOnlyStores.length === 0) {
          return { total: 0, limit: q.limit, offset: q.offset, items: [] };
        }
        conds.push(inArray(subscriptionRequests.storeId, cityOnlyStores));
      }
      if (q.q) {
        const terms: SQL[] = [
          containsLike(subscriptionRequests.refNumber, q.q),
          containsLike(subscriptionRequests.planNameSnapshot, q.q),
        ];
        if (storeIdsByFilter && storeIdsByFilter.length > 0) {
          terms.push(inArray(subscriptionRequests.storeId, storeIdsByFilter));
        }
        conds.push(or(...terms)!);
      }
    }

    const whereClause = conds.length ? and(...conds) : undefined;
    const sortCol = {
      createdAt: subscriptionRequests.createdAt,
      amountMinor: subscriptionRequests.amountMinor,
      requestStatus: subscriptionRequests.requestStatus,
    }[q.sortBy];
    const orderExpr = q.sortDir === 'asc' ? asc(sortCol) : desc(sortCol);

    const [totalRows, reqs, storeRows, userRows, cityRows] = await Promise.all([
      app.db.select({ total: count() }).from(subscriptionRequests).where(whereClause),
      app.db
        .select()
        .from(subscriptionRequests)
        .where(whereClause)
        .orderBy(orderExpr, desc(subscriptionRequests.id))
        .limit(q.limit)
        .offset(q.offset),
      app.db.select().from(stores),
      app.db.select({ id: users.id, email: users.email, displayName: users.displayName }).from(users),
      app.db.select().from(cities),
    ]);

    const storeById = new Map(storeRows.map((s) => [s.id, s]));
    const userById = new Map(userRows.map((u) => [u.id, u]));
    const cityById = new Map(cityRows.map((c) => [c.id, c]));

    const items = reqs.map((r) => {
      const store = storeById.get(r.storeId);
      const owner = userById.get(r.requestedByUserId);
      const city = store?.cityId ? cityById.get(store.cityId) : null;
      return {
        ...serializeRequest(r),
        storeName: store?.name ?? '',
        storeSlug: store?.slug ?? '',
        cityId: store?.cityId ?? null,
        cityName: city?.name ?? null,
        vendorEmail: owner?.email ?? '',
        vendorName: owner?.displayName ?? '',
      };
    });

    return {
      total: Number(totalRows[0]?.total ?? 0),
      limit: q.limit,
      offset: q.offset,
      items,
    };
  });

  app.post('/admin/subscriptions/requests/:id/approve', async (req) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const body = parse(
      z.object({
        decisionNote: z.string().trim().max(2000).optional().nullable(),
        paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
        paymentReference: z.string().trim().max(191).optional().nullable(),
        paidAmountMinor: z.coerce.number().int().min(0).max(900_000_000).optional().nullable(),
        paymentMethod: z.enum(PAYMENT_METHODS).optional(),
        paymentNote: z.string().trim().max(1000).optional().nullable(),
        idempotencyKey: z.string().trim().min(4).max(128).optional().nullable(),
        paidAt: z.string().trim().optional().nullable(),
        adminNote: z.string().trim().max(2000).optional().nullable(),
      }),
      req.body ?? {},
    );
    const headerIdem =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim()
        : undefined;
    const res = await approveSubscriptionRequest(app.db, params.id, auth.user.id, {
      ...body,
      idempotencyKey: body.idempotencyKey ?? headerIdem ?? null,
      paidAt: body.paidAt ? parseDateBoundary(body.paidAt, false) : null,
    });
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.request.approved',
      entity: 'subscription_request',
      entityId: res.request.id,
      details: {
        refNumber: res.request.refNumber,
        storeId: res.request.storeId,
        excessProductsCount: res.excessProductsCount,
        paymentStatus: res.request.paymentStatus,
      },
      ip: auditIp(req),
    });
    return {
      request: serializeRequest(res.request),
      subscription: serializeSubscription(res.subscription),
      excessProductsCount: res.excessProductsCount,
    };
  });

  app.post('/admin/subscriptions/requests/:id/reject', async (req) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const body = parse(
      z.object({
        rejectionReason: z.string().trim().min(2).max(2000),
        decisionNote: z.string().trim().max(2000).optional().nullable(),
      }),
      req.body,
    );
    const rejected = await rejectSubscriptionRequest(
      app.db,
      params.id,
      auth.user.id,
      body.rejectionReason,
      body.decisionNote,
    );
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.request.rejected',
      entity: 'subscription_request',
      entityId: rejected.id,
      details: { refNumber: rejected.refNumber, reason: body.rejectionReason },
      ip: auditIp(req),
    });
    return { request: serializeRequest(rejected) };
  });

  app.patch('/admin/subscriptions/requests/:id/payment', async (req) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const body = parse(
      z.object({
        paymentStatus: z.enum(PAYMENT_STATUSES),
        paymentReference: z.string().trim().max(191).optional().nullable(),
        paidAmountMinor: z.coerce.number().int().min(0).max(900_000_000).optional().nullable(),
        paymentMethod: z.enum(PAYMENT_METHODS).optional(),
        note: z.string().trim().max(1000).optional().nullable(),
        idempotencyKey: z.string().trim().min(4).max(128).optional().nullable(),
      }),
      req.body,
    );
    const headerIdem =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim()
        : undefined;
    const result = await updateSubscriptionRequestPayment(app.db, params.id, auth.user.id, {
      paymentStatus: body.paymentStatus,
      paymentReference: body.paymentReference,
      paidAmountMinor: body.paidAmountMinor,
      paymentMethod: body.paymentMethod,
      note: body.note,
      idempotencyKey: body.idempotencyKey ?? headerIdem ?? null,
    });
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.request.payment_updated',
      entity: 'subscription_request',
      entityId: result.request.id,
      details: {
        refNumber: result.request.refNumber,
        paymentStatus: body.paymentStatus,
        paymentId: result.payment?.id ?? null,
        duplicate: result.duplicate,
      },
      ip: auditIp(req),
    });
    return {
      request: serializeRequest(result.request),
      payment: result.payment ? serializePayment(result.payment) : null,
      duplicate: result.duplicate,
    };
  });

  // ── Payments Ledger & Reports ─────────────────────────────────────────────────
  app.get('/admin/subscriptions/payments', async (req) => {
    requireRole(req, 'admin');
    const q = parse(paymentsQuerySchema, req.query ?? {});
    const conds: SQL[] = [];
    if (q.storeId) conds.push(eq(subscriptionPayments.storeId, q.storeId));
    if (q.subscriptionId) conds.push(eq(subscriptionPayments.subscriptionId, q.subscriptionId));
    if (q.planId) conds.push(eq(subscriptionPayments.planId, q.planId));
    if (q.paymentStatus) conds.push(eq(subscriptionPayments.paymentStatus, q.paymentStatus));

    const dateFrom = parseDateBoundary(q.dateFrom, false);
    const dateTo = parseDateBoundary(q.dateTo, true);
    if (dateFrom) conds.push(gte(subscriptionPayments.createdAt, dateFrom));
    if (dateTo) conds.push(lte(subscriptionPayments.createdAt, dateTo));

    if (q.cityId || q.q) {
      const matchedStores = await resolveStoreIdsByCityAndSearch(app.db, {
        cityId: q.cityId,
        q: q.q,
      });
      if (q.cityId) {
        const cityOnly = await resolveStoreIdsByCityAndSearch(app.db, { cityId: q.cityId });
        if (!cityOnly || cityOnly.length === 0) {
          return {
            total: 0,
            limit: q.limit,
            offset: q.offset,
            summary: summarizePaymentLedger([]),
            items: [],
          };
        }
        conds.push(inArray(subscriptionPayments.storeId, cityOnly));
      }
      if (q.q) {
        const terms: SQL[] = [
          containsLike(subscriptionPayments.paymentRef, q.q),
          containsLike(subscriptionPayments.note, q.q),
        ];
        if (matchedStores && matchedStores.length > 0) {
          terms.push(inArray(subscriptionPayments.storeId, matchedStores));
        }
        conds.push(or(...terms)!);
      }
    }

    const whereClause = conds.length ? and(...conds) : undefined;
    const sortCol = {
      createdAt: subscriptionPayments.createdAt,
      paidAt: subscriptionPayments.paidAt,
      amountMinor: subscriptionPayments.amountMinor,
    }[q.sortBy];
    const orderExpr = q.sortDir === 'asc' ? asc(sortCol) : desc(sortCol);

    const [totalRows, allMatchingForSummary, pageRows, storeRows, planRows, cityRows] = await Promise.all([
      app.db.select({ total: count() }).from(subscriptionPayments).where(whereClause),
      app.db
        .select({
          paymentStatus: subscriptionPayments.paymentStatus,
          amountMinor: subscriptionPayments.amountMinor,
          currency: subscriptionPayments.currency,
        })
        .from(subscriptionPayments)
        .where(whereClause),
      app.db
        .select()
        .from(subscriptionPayments)
        .where(whereClause)
        .orderBy(orderExpr, desc(subscriptionPayments.createdAt))
        .limit(q.limit)
        .offset(q.offset),
      app.db.select({ id: stores.id, name: stores.name, slug: stores.slug, cityId: stores.cityId }).from(stores),
      app.db.select({ id: subscriptionPlans.id, name: subscriptionPlans.name }).from(subscriptionPlans),
      app.db.select({ id: cities.id, name: cities.name }).from(cities),
    ]);

    const storeById = new Map(storeRows.map((s) => [s.id, s]));
    const planById = new Map(planRows.map((p) => [p.id, p]));
    const cityById = new Map(cityRows.map((c) => [c.id, c]));

    return {
      total: Number(totalRows[0]?.total ?? 0),
      limit: q.limit,
      offset: q.offset,
      summary: summarizePaymentLedger(allMatchingForSummary),
      items: pageRows.map((row) => {
        const st = storeById.get(row.storeId);
        const city = st?.cityId ? cityById.get(st.cityId) : null;
        return {
          ...serializePayment(row),
          storeName: st?.name ?? '',
          storeSlug: st?.slug ?? '',
          cityName: city?.name ?? null,
          planName: row.planId ? (planById.get(row.planId)?.name ?? '') : '',
        };
      }),
    };
  });

  app.get('/admin/subscriptions/reports', async (req) => {
    requireRole(req, 'admin');
    const q = parse(
      z.object({
        dateFrom: z.string().trim().optional(),
        dateTo: z.string().trim().optional(),
        cityId: z.string().uuid().optional(),
        planId: z.string().uuid().optional(),
      }),
      req.query ?? {},
    );

    const dateFrom = parseDateBoundary(q.dateFrom, false);
    const dateTo = parseDateBoundary(q.dateTo, true);
    const cityStores = q.cityId
      ? await resolveStoreIdsByCityAndSearch(app.db, { cityId: q.cityId })
      : null;

    if (q.cityId && (!cityStores || cityStores.length === 0)) {
      return {
        currency: 'SAR',
        revenue: summarizePaymentLedger([]),
        byStatus: {},
        byRequestType: {},
        byPlan: [],
        byCity: [],
      };
    }

    const payConds: SQL[] = [];
    const subConds: SQL[] = [];
    const reqConds: SQL[] = [];
    if (dateFrom) {
      payConds.push(gte(subscriptionPayments.createdAt, dateFrom));
      subConds.push(gte(vendorSubscriptions.createdAt, dateFrom));
      reqConds.push(gte(subscriptionRequests.createdAt, dateFrom));
    }
    if (dateTo) {
      payConds.push(lte(subscriptionPayments.createdAt, dateTo));
      subConds.push(lte(vendorSubscriptions.createdAt, dateTo));
      reqConds.push(lte(subscriptionRequests.createdAt, dateTo));
    }
    if (cityStores) {
      payConds.push(inArray(subscriptionPayments.storeId, cityStores));
      subConds.push(inArray(vendorSubscriptions.storeId, cityStores));
      reqConds.push(inArray(subscriptionRequests.storeId, cityStores));
    }
    if (q.planId) {
      payConds.push(eq(subscriptionPayments.planId, q.planId));
      subConds.push(eq(vendorSubscriptions.planId, q.planId));
      reqConds.push(eq(subscriptionRequests.targetPlanId, q.planId));
    }

    const [profile, payments, subs, reqs, storeRows, planRows, cityRows] = await Promise.all([
      getProfile(app.db),
      app.db
        .select()
        .from(subscriptionPayments)
        .where(payConds.length ? and(...payConds) : undefined)
        .orderBy(desc(subscriptionPayments.createdAt)),
      app.db
        .select()
        .from(vendorSubscriptions)
        .where(subConds.length ? and(...subConds) : undefined),
      app.db
        .select()
        .from(subscriptionRequests)
        .where(reqConds.length ? and(...reqConds) : undefined),
      app.db.select({ id: stores.id, cityId: stores.cityId }).from(stores),
      app.db.select({ id: subscriptionPlans.id, name: subscriptionPlans.name, planKind: subscriptionPlans.planKind }).from(subscriptionPlans),
      app.db.select({ id: cities.id, name: cities.name }).from(cities),
    ]);

    const byStatus: Record<string, number> = {};
    for (const sub of subs) {
      const ent = await evaluateStoreEntitlement(app.db, sub.storeId, { syncExpired: true });
      byStatus[ent.effectiveStatus] = (byStatus[ent.effectiveStatus] ?? 0) + 1;
    }

    const byRequestType: Record<string, number> = {};
    for (const r of reqs) {
      byRequestType[r.requestType] = (byRequestType[r.requestType] ?? 0) + 1;
    }

    const storeCityById = new Map(storeRows.map((s) => [s.id, s.cityId]));
    const cityNameById = new Map(cityRows.map((c) => [c.id, c.name]));
    const planMetaById = new Map(planRows.map((p) => [p.id, p]));

    const planMap = new Map<string, { planId: string; planName: string; planKind: string; subscriptionsCount: number; confirmedByCurrency: Record<string, number> }>();
    for (const sub of subs) {
      const meta = planMetaById.get(sub.planId);
      const entry = planMap.get(sub.planId) ?? {
        planId: sub.planId,
        planName: meta?.name ?? sub.planNameSnapshot,
        planKind: meta?.planKind ?? sub.planKindSnapshot,
        subscriptionsCount: 0,
        confirmedByCurrency: {},
      };
      entry.subscriptionsCount += 1;
      planMap.set(sub.planId, entry);
    }
    for (const pay of payments) {
      if (pay.paymentStatus !== 'paid' || !pay.planId) continue;
      const meta = planMetaById.get(pay.planId);
      const entry = planMap.get(pay.planId) ?? {
        planId: pay.planId,
        planName: meta?.name ?? 'باقة سابقة',
        planKind: meta?.planKind ?? 'paid',
        subscriptionsCount: 0,
        confirmedByCurrency: {},
      };
      const cur = (pay.currency || 'SAR').toUpperCase();
      entry.confirmedByCurrency[cur] = (entry.confirmedByCurrency[cur] ?? 0) + pay.amountMinor;
      planMap.set(pay.planId, entry);
    }

    const cityMap = new Map<string, { cityId: string | null; cityName: string; subscriptionsCount: number; confirmedByCurrency: Record<string, number> }>();
    for (const sub of subs) {
      const cId = storeCityById.get(sub.storeId) ?? null;
      const key = cId ?? '__none__';
      const entry = cityMap.get(key) ?? {
        cityId: cId,
        cityName: cId ? (cityNameById.get(cId) ?? 'غير محدد') : 'بدون مدينة',
        subscriptionsCount: 0,
        confirmedByCurrency: {},
      };
      entry.subscriptionsCount += 1;
      cityMap.set(key, entry);
    }
    for (const pay of payments) {
      if (pay.paymentStatus !== 'paid') continue;
      const cId = storeCityById.get(pay.storeId) ?? null;
      const key = cId ?? '__none__';
      const entry = cityMap.get(key) ?? {
        cityId: cId,
        cityName: cId ? (cityNameById.get(cId) ?? 'غير محدد') : 'بدون مدينة',
        subscriptionsCount: 0,
        confirmedByCurrency: {},
      };
      const cur = (pay.currency || 'SAR').toUpperCase();
      entry.confirmedByCurrency[cur] = (entry.confirmedByCurrency[cur] ?? 0) + pay.amountMinor;
      cityMap.set(key, entry);
    }

    return {
      currency: profile?.currency ?? 'SAR',
      revenue: summarizePaymentLedger(payments),
      byStatus,
      byRequestType,
      byPlan: [...planMap.values()],
      byCity: [...cityMap.values()],
    };
  });

  // ── Verification Documents & Commercial Profiles ──────────────────────────────
  app.get('/admin/vendors/documents', async (req) => {
    requireRole(req, 'admin');
    const q = (req.query as Record<string, string | undefined>) ?? {};
    const search = (q.q ?? '').trim().toLowerCase();

    const [docs, storeRows, userRows, profiles] = await Promise.all([
      app.db.select().from(vendorDocuments).orderBy(desc(vendorDocuments.createdAt)),
      app.db.select().from(stores),
      app.db.select({ id: users.id, email: users.email, displayName: users.displayName }).from(users),
      app.db.select().from(vendorCommercialProfiles),
    ]);

    const storeById = new Map(storeRows.map((s) => [s.id, s]));
    const userById = new Map(userRows.map((u) => [u.id, u]));
    const profileByStore = new Map(profiles.map((p) => [p.storeId, p]));

    const items = docs
      .map((doc) => {
        const store = storeById.get(doc.storeId);
        const owner = store ? userById.get(store.ownerUserId) : null;
        return {
          ...serializeDocument(doc),
          storeName: store?.name ?? '',
          storeSlug: store?.slug ?? '',
          vendorEmail: owner?.email ?? '',
          vendorName: owner?.displayName ?? '',
          commercialProfile: serializeCommercialProfile(profileByStore.get(doc.storeId)),
        };
      })
      .filter((item) => {
        if (q.status && item.status !== q.status) return false;
        if (q.docType && item.docType !== q.docType) return false;
        if (q.storeId && item.storeId !== q.storeId) return false;
        if (search) {
          const hay = `${item.storeName} ${item.vendorEmail} ${item.label} ${item.originalName}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

    return { documents: items };
  });

  app.post('/admin/vendors/documents/:id/review', async (req) => {
    const auth = requireRole(req, 'admin');
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const body = parse(
      z.object({
        status: z.enum(['approved', 'rejected']),
        rejectionReason: z.string().trim().max(2000).optional().nullable(),
      }),
      req.body,
    );
    if (body.status === 'rejected' && !body.rejectionReason?.trim()) {
      throw badRequest('REJECTION_REASON_REQUIRED', 'سبب رفض الوثيقة إلزامي.');
    }

    const rows = await app.db
      .select()
      .from(vendorDocuments)
      .where(eq(vendorDocuments.id, params.id))
      .limit(1);
    const doc = rows[0];
    if (!doc) throw notFound('DOCUMENT_NOT_FOUND', 'الوثيقة غير موجودة.');

    const now = new Date();
    await app.db
      .update(vendorDocuments)
      .set({
        status: body.status,
        rejectionReason: body.status === 'rejected' ? body.rejectionReason!.trim() : null,
        reviewedByUserId: auth.user.id,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(vendorDocuments.id, doc.id));

    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: `vendor.document.${body.status}`,
      entity: 'vendor_document',
      entityId: doc.id,
      details: { storeId: doc.storeId, docType: doc.docType, reason: body.rejectionReason ?? null },
      ip: auditIp(req),
    });

    await notifyPostCommit(app.db, {
      storeId: doc.storeId,
      eventType: body.status === 'approved' ? 'document_approved' : 'document_rejected',
      dedupeKey: `doc_review:${doc.id}:${body.status}:${now.getTime()}`,
      actorUserId: auth.user.id,
      variables: {
        docLabel: doc.label,
        reason: body.rejectionReason ?? '',
      },
    });

    const updated = await app.db
      .select()
      .from(vendorDocuments)
      .where(eq(vendorDocuments.id, doc.id))
      .limit(1);
    return { document: serializeDocument(updated[0]!) };
  });

  // ── Registration Settings & Notification Settings & Audit Log ────────────────
  app.get('/admin/subscriptions/registration-settings', async (req) => {
    requireRole(req, 'admin');
    return { settings: await getRegistrationSettings(app.db) };
  });

  app.patch('/admin/subscriptions/registration-settings', async (req) => {
    const auth = requireRole(req, 'admin');
    const body = parse(regSettingsPatchSchema, req.body);
    const updated = await upsertRegistrationSettings(app.db, body, auth.user.id);
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'vendor_registration.settings.updated',
      entity: 'vendor_registration_settings',
      entityId: '1',
      details: body,
      ip: auditIp(req),
    });
    return { settings: updated };
  });

  app.get('/admin/subscriptions/notification-settings', async (req) => {
    requireRole(req, 'admin');
    return { settings: await getNotificationSettings(app.db) };
  });

  app.patch('/admin/subscriptions/notification-settings', async (req) => {
    const auth = requireRole(req, 'admin');
    const body = parse(notifSettingsPatchSchema, req.body);
    const updated = await upsertNotificationSettings(app.db, body, auth.user.id);
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.notifications.settings_updated',
      entity: 'subscription_notification_settings',
      entityId: '1',
      details: { enabled: updated.enabled, daysBeforeExpiry: updated.daysBeforeExpiry },
      ip: auditIp(req),
    });
    return { settings: updated };
  });

  app.get('/admin/subscriptions/notifications/failed', async (req) => {
    requireRole(req, 'admin');
    const rows = await app.db
      .select({ delivery: subscriptionNotificationLogs, storeName: stores.name })
      .from(subscriptionNotificationLogs)
      .innerJoin(stores, eq(stores.id, subscriptionNotificationLogs.storeId))
      .where(eq(subscriptionNotificationLogs.status, 'failed'))
      .orderBy(desc(subscriptionNotificationLogs.sentAt), asc(subscriptionNotificationLogs.id))
      .limit(50);
    return { notifications: rows.map(({ delivery, storeName }) => ({ ...serializeNotificationLog(delivery), storeName })) };
  });

  app.post('/admin/subscriptions/notifications/:id/retry', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    const [failed] = await app.db.select().from(subscriptionNotificationLogs)
      .where(eq(subscriptionNotificationLogs.id, id)).limit(1);
    if (!failed) throw notFound('NOTIFICATION_NOT_FOUND', 'التنبيه غير موجود.');
    if (failed.status !== 'failed' || failed.channel !== 'in_app') {
      throw conflict('NOTIFICATION_NOT_RETRYABLE', 'لا يمكن إعادة إرسال هذا التنبيه.');
    }
    const result = await dispatchSubscriptionNotification(app.db, {
      storeId: failed.storeId,
      subscriptionId: failed.subscriptionId,
      eventType: failed.eventType as DispatchSubscriptionNotificationInput['eventType'],
      dedupeKey: failed.dedupeKey,
      actorUserId: auth.user.id,
    });
    if (!result.sent) throw conflict('NOTIFICATION_NOT_DELIVERED', 'لم يُرسل التنبيه. تحقق من إعدادات الإرسال وحالة المحادثة.');
    return { sent: true };
  });

  app.post('/admin/subscriptions/notifications/sweep', async (req) => {
    const auth = requireRole(req, 'admin');
    const lockRunner = app.acquireNamedLock
      ? app.acquireNamedLock
      : (name: string, timeoutSeconds: number, run: () => Promise<any>) =>
          withNamedLock(app.pool, name, timeoutSeconds, run);

    const outcome = await runProtectedSubscriptionSweep({
      db: app.db,
      acquireLock: lockRunner,
      actorUserId: auth.user.id,
      logger: req.log,
      rethrowErrors: true,
    });

    if (!outcome.executed || !outcome.summary) {
      throw conflict(
        'SWEEP_ALREADY_RUNNING',
        'عملية فحص تنبيهات الاشتراكات قيد التنفيذ حالياً من عامل آخر، يرجى المحاولة بعد قليل.',
      );
    }

    const summary = outcome.summary;
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.notifications.sweep',
      entity: 'subscription_notification_logs',
      entityId: 'sweep',
      details: summary,
      ip: auditIp(req),
    });
    return { summary };
  });

  app.get('/admin/subscriptions/history', async (req) => {
    requireRole(req, 'admin');
    const q = parse(historyQuerySchema, req.query ?? {});
    const conds: SQL[] = [];
    if (q.storeId) conds.push(eq(subscriptionHistory.storeId, q.storeId));
    if (q.eventType) conds.push(eq(subscriptionHistory.eventType, q.eventType));
    const dateFrom = parseDateBoundary(q.dateFrom, false);
    const dateTo = parseDateBoundary(q.dateTo, true);
    if (dateFrom) conds.push(gte(subscriptionHistory.createdAt, dateFrom));
    if (dateTo) conds.push(lte(subscriptionHistory.createdAt, dateTo));
    if (q.q) {
      const storeMatches = await resolveStoreIdsByCityAndSearch(app.db, { q: q.q });
      const terms: SQL[] = [containsLike(subscriptionHistory.eventType, q.q)];
      if (storeMatches && storeMatches.length > 0) {
        terms.push(inArray(subscriptionHistory.storeId, storeMatches));
      }
      conds.push(or(...terms)!);
    }

    const whereClause = conds.length ? and(...conds) : undefined;
    const [totalRows, rows, storeRows] = await Promise.all([
      app.db.select({ total: count() }).from(subscriptionHistory).where(whereClause),
      app.db
        .select()
        .from(subscriptionHistory)
        .where(whereClause)
        .orderBy(desc(subscriptionHistory.createdAt))
        .limit(q.limit)
        .offset(q.offset),
      app.db.select({ id: stores.id, name: stores.name, slug: stores.slug }).from(stores),
    ]);
    const storeById = new Map(storeRows.map((s) => [s.id, s]));

    return {
      total: Number(totalRows[0]?.total ?? 0),
      limit: q.limit,
      offset: q.offset,
      history: rows.map((r) => ({
        ...serializeHistory(r),
        storeName: storeById.get(r.storeId)?.name ?? '',
        storeSlug: storeById.get(r.storeId)?.slug ?? '',
      })),
    };
  });
}
