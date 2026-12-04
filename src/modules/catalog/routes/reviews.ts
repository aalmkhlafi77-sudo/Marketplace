import { randomUUID } from 'node:crypto';
import { getVisibilityPolicy, resolveEffectiveVisibility } from '../../vendors/visibility-policy.js';
import type { FastifyInstance } from 'fastify';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import {
  products,
  reviewReports,
  reviews,
  stores,
  users,
} from '../../../db/schema.mysql.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireAuth, requireRole } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/mysql-errors.js';
import { AppError, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { isStoreBlockedBySubscription } from '../../subscriptions/lifecycle.js';
import { storeVisiblePublicly } from '../../vendors/store-state.js';
import { summarizeRatings } from '../review-stats.js';

const createReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(160).optional().default(''),
  comment: z.string().trim().max(2000).optional().default(''),
});

const updateReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5).optional(),
  title: z.string().trim().max(160).optional(),
  comment: z.string().trim().max(2000).optional(),
});

const reportReviewSchema = z.object({
  reason: z.string().trim().min(2).max(80),
  details: z.string().trim().max(500).optional().default(''),
});

const moderateReviewSchema = z.object({
  moderationStatus: z.enum(['visible', 'hidden', 'rejected']),
  moderationNote: z.string().trim().max(500).optional(),
});

const updateReportSchema = z.object({
  status: z.enum(['open', 'reviewed', 'dismissed']),
  hideReview: z.boolean().optional(),
  moderationNote: z.string().trim().max(500).optional(),
});

const adminReviewsQuerySchema = z.object({
  status: z.enum(['all', 'visible', 'hidden', 'rejected']).default('all'),
  reported: z.enum(['all', 'true', 'false']).default('all'),
});

const adminReportsQuerySchema = z.object({
  status: z.enum(['all', 'open', 'reviewed', 'dismissed']).default('open'),
});

async function resolvePublicProductAndStore(app: FastifyInstance, idOrSlug: string) {
  const prodRows = await app.db
    .select()
    .from(products)
    .where(or(eq(products.id, idOrSlug), eq(products.slug, idOrSlug)))
    .limit(1);
  const product = prodRows[0];
  if (!product) return null;
  const storeRows = await app.db
    .select()
    .from(stores)
    .where(eq(stores.id, product.storeId))
    .limit(1);
  const store = storeRows[0];
  if (
    !store ||
    product.editorialStatus !== 'published' ||
    product.availabilityState === 'unavailable_hidden' ||
    !storeVisiblePublicly(store.status) ||
    (await isStoreBlockedBySubscription(app.db, store.id))
  ) {
    return null;
  }
  return { product, store };
}

async function resolvePublicStore(app: FastifyInstance, idOrSlug: string) {
  const storeRows = await app.db
    .select()
    .from(stores)
    .where(or(eq(stores.id, idOrSlug), eq(stores.slug, idOrSlug)))
    .limit(1);
  const store = storeRows[0];
  if (
    !store ||
    !storeVisiblePublicly(store.status) ||
    (await isStoreBlockedBySubscription(app.db, store.id))
  ) {
    return null;
  }
  const visibility = resolveEffectiveVisibility(await getVisibilityPolicy(app.db), store.publicVisibilityJson);
  if (!visibility.ratingSummary || (idOrSlug !== store.id && !visibility.slug)) return null;
  return store;
}

function serializePublicReview(
  row: typeof reviews.$inferSelect,
  authorName: string,
  currentUserId?: string,
) {
  return {
    id: row.id,
    targetType: row.targetType,
    productId: row.productId,
    storeId: row.storeId,
    authorName,
    rating: row.rating,
    title: row.title ?? '',
    comment: row.comment ?? '',
    moderationStatus: row.moderationStatus,
    isOwner: Boolean(currentUserId && row.userId === currentUserId),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function registerReviewRoutes(app: FastifyInstance): void {
  // Public product reviews + honest aggregate summary
  app.get('/products/:id/reviews', async (req) => {
    const { id } = req.params as { id: string };
    const resolved = await resolvePublicProductAndStore(app, id);
    if (!resolved) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    const { product, store } = resolved;

    const allRows = await app.db
      .select()
      .from(reviews)
      .where(and(eq(reviews.targetType, 'product'), eq(reviews.productId, product.id)))
      .orderBy(desc(reviews.createdAt));

    const visibleRows = allRows.filter((r) => r.moderationStatus === 'visible');
    const authUser = req.auth?.user;
    const myRaw = authUser ? allRows.find((r) => r.userId === authUser.id) ?? null : null;
    const userIds = [...new Set([...visibleRows.map((r) => r.userId), ...(myRaw ? [myRaw.userId] : [])])];
    const userRows = userIds.length
      ? await app.db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, userIds))
      : [];
    const userNameById = new Map(userRows.map((u) => [u.id, u.displayName]));

    return {
      productId: product.id,
      summary: summarizeRatings(visibleRows.map((r) => r.rating)),
      reviews: visibleRows.map((r) =>
        serializePublicReview(r, userNameById.get(r.userId) ?? 'مستخدم المنصة', authUser?.id),
      ),
      myReview: myRaw && authUser
        ? serializePublicReview(myRaw, userNameById.get(myRaw.userId) ?? authUser.displayName, authUser.id)
        : null,
      canReview: Boolean(authUser && store.ownerUserId !== authUser.id),
      isOwnStore: Boolean(authUser && store.ownerUserId === authUser.id),
    };
  });

  // Create product review (authenticated non-owner only; duplicate prevented)
  app.post('/products/:id/reviews', async (req, reply) => {
    const { user: actor } = requireAuth(req);
    const { id } = req.params as { id: string };
    const body = parse(createReviewSchema, req.body);
    const resolved = await resolvePublicProductAndStore(app, id);
    if (!resolved) throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    const { product, store } = resolved;

    if (store.ownerUserId === actor.id) {
      throw new AppError(403, 'SELF_REVIEW_FORBIDDEN', 'لا يمكنك تقييم منتجات متجرك الخاص');
    }

    const existing = await app.db
      .select({ id: reviews.id })
      .from(reviews)
      .where(and(eq(reviews.userId, actor.id), eq(reviews.productId, product.id)))
      .limit(1);
    if (existing[0]) {
      throw conflict('REVIEW_ALREADY_EXISTS', 'لديك تقييم مسجل بالفعل لهذا المنتج، يمكنك تعديله.', {
        reviewId: existing[0].id,
      });
    }

    const now = new Date();
    const record = {
      id: randomUUID(),
      targetType: 'product',
      productId: product.id,
      storeId: null,
      userId: actor.id,
      rating: body.rating,
      title: body.title || null,
      comment: body.comment || null,
      moderationStatus: 'visible',
      moderationNote: null,
      moderatedByUserId: null,
      moderatedAt: null,
      reportCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await app.db.insert(reviews).values(record);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('REVIEW_ALREADY_EXISTS', 'لديك تقييم مسجل بالفعل لهذا المنتج.');
      }
      throw err;
    }

    reply.code(201);
    return {
      review: serializePublicReview(record, actor.displayName, actor.id),
    };
  });

  // Public store reviews + honest aggregate summary
  app.get('/stores/:id/reviews', async (req) => {
    const { id } = req.params as { id: string };
    const store = await resolvePublicStore(app, id);
    if (!store) throw notFound('STORE_NOT_FOUND', 'store not found');

    const allRows = await app.db
      .select()
      .from(reviews)
      .where(and(eq(reviews.targetType, 'store'), eq(reviews.storeId, store.id)))
      .orderBy(desc(reviews.createdAt));

    const visibleRows = allRows.filter((r) => r.moderationStatus === 'visible');
    const authUser = req.auth?.user;
    const myRaw = authUser ? allRows.find((r) => r.userId === authUser.id) ?? null : null;
    const userIds = [...new Set([...visibleRows.map((r) => r.userId), ...(myRaw ? [myRaw.userId] : [])])];
    const userRows = userIds.length
      ? await app.db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, userIds))
      : [];
    const userNameById = new Map(userRows.map((u) => [u.id, u.displayName]));

    return {
      storeId: store.id,
      summary: summarizeRatings(visibleRows.map((r) => r.rating)),
      reviews: visibleRows.map((r) =>
        serializePublicReview(r, userNameById.get(r.userId) ?? 'مستخدم المنصة', authUser?.id),
      ),
      myReview: myRaw && authUser
        ? serializePublicReview(myRaw, userNameById.get(myRaw.userId) ?? authUser.displayName, authUser.id)
        : null,
      canReview: Boolean(authUser && store.ownerUserId !== authUser.id),
      isOwnStore: Boolean(authUser && store.ownerUserId === authUser.id),
    };
  });

  // Create store review (authenticated non-owner only; duplicate prevented)
  app.post('/stores/:id/reviews', async (req, reply) => {
    const { user: actor } = requireAuth(req);
    const { id } = req.params as { id: string };
    const body = parse(createReviewSchema, req.body);
    const store = await resolvePublicStore(app, id);
    if (!store) throw notFound('STORE_NOT_FOUND', 'store not found');

    if (store.ownerUserId === actor.id) {
      throw new AppError(403, 'SELF_REVIEW_FORBIDDEN', 'لا يمكنك تقييم متجرك الخاص');
    }

    const existing = await app.db
      .select({ id: reviews.id })
      .from(reviews)
      .where(and(eq(reviews.targetType, 'store'), eq(reviews.userId, actor.id), eq(reviews.storeId, store.id)))
      .limit(1);
    if (existing[0]) {
      throw conflict('REVIEW_ALREADY_EXISTS', 'لديك تقييم مسجل بالفعل لهذا المتجر، يمكنك تعديله.', {
        reviewId: existing[0].id,
      });
    }

    const now = new Date();
    const record = {
      id: randomUUID(),
      targetType: 'store',
      productId: null,
      storeId: store.id,
      userId: actor.id,
      rating: body.rating,
      title: body.title || null,
      comment: body.comment || null,
      moderationStatus: 'visible',
      moderationNote: null,
      moderatedByUserId: null,
      moderatedAt: null,
      reportCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await app.db.insert(reviews).values(record);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('REVIEW_ALREADY_EXISTS', 'لديك تقييم مسجل بالفعل لهذا المتجر.');
      }
      throw err;
    }

    reply.code(201);
    return {
      review: serializePublicReview(record, actor.displayName, actor.id),
    };
  });

  // Update own review
  app.patch('/reviews/:id', async (req) => {
    const { user: actor } = requireAuth(req);
    const { id } = req.params as { id: string };
    const body = parse(updateReviewSchema, req.body);
    const rows = await app.db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) throw notFound('REVIEW_NOT_FOUND', 'review not found');
    if (existing.userId !== actor.id && actor.role !== 'admin') {
      throw new AppError(403, 'REVIEW_FORBIDDEN', 'لا تملك صلاحية تعديل هذا التقييم');
    }

    const patch = {
      rating: body.rating ?? existing.rating,
      title: body.title !== undefined ? (body.title || null) : existing.title,
      comment: body.comment !== undefined ? (body.comment || null) : existing.comment,
      updatedAt: new Date(),
    };
    await app.db.update(reviews).set(patch).where(eq(reviews.id, existing.id));
    const userRows = await app.db
      .select({ displayName: users.displayName })
      .from(users)
      .where(eq(users.id, existing.userId))
      .limit(1);

    return {
      review: serializePublicReview(
        { ...existing, ...patch },
        userRows[0]?.displayName ?? actor.displayName,
        actor.id,
      ),
    };
  });

  // Delete own review or admin delete
  app.delete('/reviews/:id', async (req) => {
    const { user: actor } = requireAuth(req);
    const { id } = req.params as { id: string };
    const rows = await app.db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) throw notFound('REVIEW_NOT_FOUND', 'review not found');
    if (existing.userId !== actor.id && actor.role !== 'admin') {
      throw new AppError(403, 'REVIEW_FORBIDDEN', 'لا تملك صلاحية حذف هذا التقييم');
    }
    await app.db.delete(reviews).where(eq(reviews.id, existing.id));
    return { deleted: true, id: existing.id };
  });

  // Report review for admin moderation
  app.post('/reviews/:id/report', async (req, reply) => {
    const { user: actor } = requireAuth(req);
    const { id } = req.params as { id: string };
    const body = parse(reportReviewSchema, req.body);
    const rows = await app.db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
    const review = rows[0];
    if (!review) throw notFound('REVIEW_NOT_FOUND', 'review not found');
    if (review.userId === actor.id) {
      throw new AppError(403, 'SELF_REPORT_FORBIDDEN', 'لا يمكنك الإبلاغ عن تقييمك الخاص');
    }

    const existingReport = await app.db
      .select({ id: reviewReports.id })
      .from(reviewReports)
      .where(and(eq(reviewReports.reviewId, review.id), eq(reviewReports.reporterUserId, actor.id)))
      .limit(1);
    if (existingReport[0]) {
      throw conflict('ALREADY_REPORTED', 'تم استلام بلاغك على هذا التقييم مسبقاً');
    }

    const now = new Date();
    const report = {
      id: randomUUID(),
      reviewId: review.id,
      reporterUserId: actor.id,
      reason: body.reason,
      details: body.details || null,
      status: 'open',
      reviewedByUserId: null,
      reviewedAt: null,
      createdAt: now,
    };
    try {
      await app.db.insert(reviewReports).values(report);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('ALREADY_REPORTED', 'تم استلام بلاغك على هذا التقييم مسبقاً');
      }
      throw err;
    }

    await app.db
      .update(reviews)
      .set({ reportCount: review.reportCount + 1, updatedAt: now })
      .where(eq(reviews.id, review.id));

    reply.code(201);
    return { reported: true, reportId: report.id };
  });

  // Admin moderation: list reviews
  app.get('/admin/reviews', async (req) => {
    const { user: admin } = requireRole(req, 'admin');
    const query = parse(adminReviewsQuerySchema, req.query);
    const allRows = await app.db.select().from(reviews).orderBy(desc(reviews.createdAt));

    const filtered = allRows.filter((r) => {
      if (query.status !== 'all' && r.moderationStatus !== query.status) return false;
      if (query.reported === 'true' && r.reportCount <= 0) return false;
      if (query.reported === 'false' && r.reportCount > 0) return false;
      return true;
    });

    const userIds = [...new Set(filtered.map((r) => r.userId))];
    const productIds = [...new Set(filtered.map((r) => r.productId).filter((x): x is string => Boolean(x)))];
    const storeIds = [...new Set(filtered.map((r) => r.storeId).filter((x): x is string => Boolean(x)))];

    const [userRows, prodRows, storeRows] = await Promise.all([
      userIds.length ? app.db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, userIds)) : [],
      productIds.length ? app.db.select({ id: products.id, title: products.title, slug: products.slug }).from(products).where(inArray(products.id, productIds)) : [],
      storeIds.length ? app.db.select({ id: stores.id, name: stores.name, slug: stores.slug }).from(stores).where(inArray(stores.id, storeIds)) : [],
    ]);

    const userMap = new Map(userRows.map((u) => [u.id, u.displayName]));
    const prodMap = new Map(prodRows.map((p) => [p.id, p]));
    const storeMap = new Map(storeRows.map((s) => [s.id, s]));

    return {
      reviews: filtered.map((r) => {
        const prod = r.productId ? prodMap.get(r.productId) : null;
        const st = r.storeId ? storeMap.get(r.storeId) : null;
        return {
          ...serializePublicReview(r, userMap.get(r.userId) ?? 'مستخدم', admin.id),
          moderationNote: r.moderationNote,
          reportCount: r.reportCount,
          productTitle: prod?.title ?? null,
          productSlug: prod?.slug ?? null,
          storeName: st?.name ?? null,
          storeSlug: st?.slug ?? null,
        };
      }),
    };
  });

  // Admin moderation: moderate review
  app.patch('/admin/reviews/:id', async (req) => {
    const { user: admin } = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const body = parse(moderateReviewSchema, req.body);
    const rows = await app.db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) throw notFound('REVIEW_NOT_FOUND', 'review not found');

    const now = new Date();
    await app.db
      .update(reviews)
      .set({
        moderationStatus: body.moderationStatus,
        moderationNote: body.moderationNote ?? existing.moderationNote,
        moderatedByUserId: admin.id,
        moderatedAt: now,
        updatedAt: now,
      })
      .where(eq(reviews.id, existing.id));

    await writeAudit(app.db, {
      actorUserId: admin.id,
      action: 'review_moderated',
      entity: 'review',
      entityId: existing.id,
      ip: auditIp(req),
      details: { status: body.moderationStatus, note: body.moderationNote ?? null },
    });

    return {
      updated: true,
      id: existing.id,
      moderationStatus: body.moderationStatus,
      moderationNote: body.moderationNote ?? existing.moderationNote,
    };
  });

  // Admin moderation: list review reports
  app.get('/admin/review-reports', async (req) => {
    requireRole(req, 'admin');
    const query = parse(adminReportsQuerySchema, req.query);
    const allReports = await app.db
      .select()
      .from(reviewReports)
      .orderBy(desc(reviewReports.createdAt));

    const filtered = query.status === 'all'
      ? allReports
      : allReports.filter((rep) => rep.status === query.status);

    const reviewIds = [...new Set(filtered.map((rep) => rep.reviewId))];
    const reporterIds = [...new Set(filtered.map((rep) => rep.reporterUserId))];
    const [reviewRows, reporterRows] = await Promise.all([
      reviewIds.length ? app.db.select().from(reviews).where(inArray(reviews.id, reviewIds)) : [],
      reporterIds.length ? app.db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, reporterIds)) : [],
    ]);

    const reviewMap = new Map(reviewRows.map((r) => [r.id, r]));
    const reporterMap = new Map(reporterRows.map((u) => [u.id, u.displayName]));

    return {
      reports: filtered.map((rep) => {
        const rev = reviewMap.get(rep.reviewId);
        return {
          id: rep.id,
          reviewId: rep.reviewId,
          reporterName: reporterMap.get(rep.reporterUserId) ?? 'مستخدم',
          reason: rep.reason,
          details: rep.details ?? '',
          status: rep.status,
          createdAt: rep.createdAt instanceof Date ? rep.createdAt.toISOString() : String(rep.createdAt),
          review: rev
            ? {
                id: rev.id,
                targetType: rev.targetType,
                rating: rev.rating,
                title: rev.title ?? '',
                comment: rev.comment ?? '',
                moderationStatus: rev.moderationStatus,
              }
            : null,
        };
      }),
    };
  });

  // Admin moderation: resolve/dismiss report (optionally hide review)
  app.patch('/admin/review-reports/:id', async (req) => {
    const { user: admin } = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const body = parse(updateReportSchema, req.body);
    const rows = await app.db.select().from(reviewReports).where(eq(reviewReports.id, id)).limit(1);
    const report = rows[0];
    if (!report) throw notFound('REPORT_NOT_FOUND', 'review report not found');

    const now = new Date();
    await app.db
      .update(reviewReports)
      .set({
        status: body.status,
        reviewedByUserId: admin.id,
        reviewedAt: now,
      })
      .where(eq(reviewReports.id, report.id));

    if (body.hideReview) {
      await app.db
        .update(reviews)
        .set({
          moderationStatus: 'hidden',
          moderationNote: body.moderationNote ?? 'تم إخفاء التقييم بعد مراجعة البلاغ',
          moderatedByUserId: admin.id,
          moderatedAt: now,
          updatedAt: now,
        })
        .where(eq(reviews.id, report.reviewId));
    }

    await writeAudit(app.db, {
      actorUserId: admin.id,
      action: 'review_report_updated',
      entity: 'review_report',
      entityId: report.id,
      ip: auditIp(req),
      details: { status: body.status, hideReview: Boolean(body.hideReview) },
    });

    return { updated: true, id: report.id, status: body.status };
  });
}
