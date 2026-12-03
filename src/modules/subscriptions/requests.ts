import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import {
  stores,
  subscriptionHistory,
  subscriptionPayments,
  subscriptionPlans,
  subscriptionRequests,
  vendorSubscriptions,
} from '../../db/schema.mysql.js';
import type { Db } from '../../server/db.js';
import { isUniqueViolation, withSnapshotRetry } from '../../server/mysql-errors.js';
import { badRequest, conflict, notFound } from '../../shared/errors.js';
import type {
  DurationUnit,
  ManualPaymentStatus,
  SubscriptionPaymentMethod,
  SubscriptionRequestType,
} from './constants.js';
import { computeExpiryDate, countStoreProducts, type DbOrTx } from './lifecycle.js';
import { notifyPostCommit } from './notifications.js';
import {
  buildScopedPaymentIdempotencyKey,
  recordSubscriptionPaymentTx,
  validateConfirmedPaymentAmount,
} from './payments.js';
import {
  canRequestFreePlanAgain,
  resolveTrialDurationDays,
  SUBSCRIPTION_POLICIES,
} from './policies.js';

function generateRefNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  const randPart = randomUUID().slice(0, 6).toUpperCase();
  return `SUB-${datePart}-${randPart}`;
}

export interface SubmitRequestInput {
  storeId: string;
  requestedByUserId: string;
  targetPlanId: string;
  requestType: SubscriptionRequestType;
  vendorNotes?: string | null;
  paymentReference?: string | null;
}

export async function createSubscriptionRequestTx(
  tx: DbOrTx,
  input: SubmitRequestInput,
): Promise<typeof subscriptionRequests.$inferSelect> {
  const now = new Date();
  // Lock parent store first to maintain global lock order (stores -> vendor_subscriptions -> subscription_requests)
  await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, input.storeId)).for('update').limit(1);

  const planRows = await tx
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, input.targetPlanId))
    .limit(1);
  const subRows = await tx
    .select()
    .from(vendorSubscriptions)
    .where(eq(vendorSubscriptions.storeId, input.storeId))
    .for('update')
    .limit(1);
  const pendingRows = await tx
    .select({ id: subscriptionRequests.id })
    .from(subscriptionRequests)
    .where(
      and(
        eq(subscriptionRequests.storeId, input.storeId),
        eq(subscriptionRequests.requestStatus, 'pending_review'),
      ),
    )
    .limit(1);

  const targetPlan = planRows[0];
  if (!targetPlan || targetPlan.isArchived) {
    throw notFound('PLAN_NOT_FOUND', 'الباقة المطلوبة غير موجودة أو مؤرشفة.');
  }
  if (!targetPlan.isActive) {
    throw conflict('PLAN_INACTIVE', 'هذه الباقة غير نشطة حالياً.');
  }

  const currentSub = subRows[0] ?? null;

  if (pendingRows[0]) {
    throw conflict(
      'PENDING_REQUEST_EXISTS',
      'يوجد طلب اشتراك قيد المراجعة بالفعل لهذا المتجر. يمكنك إلغاء الطلب الحالي قبل تقديم طلب جديد.',
    );
  }

  const isSwitchingOrNew = !currentSub || currentSub.planId !== targetPlan.id;
  if (isSwitchingOrNew && !targetPlan.allowNewSignups && input.requestType !== 'renewal') {
    throw conflict('PLAN_SIGNUPS_CLOSED', 'هذه الباقة لا تقبل اشتراكات جديدة حالياً.');
  }

  if (input.requestType === 'trial') {
    if (targetPlan.trialDays <= 0) {
      throw badRequest('TRIAL_NOT_AVAILABLE', 'هذه الباقة لا تتضمن فترة تجريبية.');
    }
    if (!SUBSCRIPTION_POLICIES.allowRepeatSelfServiceTrial && currentSub?.trialConsumedAt) {
      throw conflict(
        'TRIAL_ALREADY_USED',
        'تم استهلاك الفترة التجريبية لهذا المتجر مسبقاً ولا يمكن تكرارها دون موافقة إدارية.',
      );
    }
  }

  if (input.requestType === 'free') {
    if (targetPlan.planKind !== 'free') {
      throw badRequest('NOT_FREE_PLAN', 'الباقة المختارة ليست باقة مجانية.');
    }
    if (currentSub && !canRequestFreePlanAgain(currentSub.freePlanActivatedCount ?? 0)) {
      throw conflict('FREE_PLAN_LIMIT_REACHED', 'تم استنفاد مرات تفعيل الباقة المجانية لهذا المتجر.');
    }
  }

  if (
    (input.requestType === 'renewal' ||
      input.requestType === 'upgrade' ||
      input.requestType === 'downgrade' ||
      input.requestType === 'reactivation') &&
    !currentSub
  ) {
    throw conflict('NO_ACTIVE_SUBSCRIPTION', 'لا يوجد اشتراك سابق لتنفيذ هذا النوع من الطلبات.');
  }

  if (input.requestType === 'upgrade' && currentSub) {
    const isHigher =
      targetPlan.maxProducts > currentSub.maxProductsSnapshot ||
      targetPlan.priceMinor > currentSub.priceMinorSnapshot ||
      (currentSub.planKindSnapshot === 'free' && targetPlan.planKind === 'paid');
    if (!isHigher) {
      throw badRequest('INVALID_UPGRADE_TARGET', 'الباقة المستهدفة ليست أعلى من الباقة الحالية.');
    }
  }

  if (input.requestType === 'downgrade' && currentSub) {
    const isLower =
      targetPlan.maxProducts < currentSub.maxProductsSnapshot ||
      targetPlan.priceMinor < currentSub.priceMinorSnapshot;
    if (!isLower) {
      throw badRequest('INVALID_DOWNGRADE_TARGET', 'الباقة المستهدفة ليست أقل من الباقة الحالية.');
    }
  }

  const isFreeOrTrial =
    input.requestType === 'trial' ||
    input.requestType === 'free' ||
    targetPlan.planKind === 'free';
  const amountMinor = input.requestType === 'trial' ? 0 : targetPlan.priceMinor;
  const cleanRef = input.paymentReference?.trim() || null;
  const paymentStatus: ManualPaymentStatus =
    isFreeOrTrial || amountMinor === 0
      ? 'not_required'
      : cleanRef
        ? 'pending'
        : 'unpaid';

  const requestId = randomUUID();
  const newRequest = {
    id: requestId,
    refNumber: generateRefNumber(),
    storeId: input.storeId,
    requestedByUserId: input.requestedByUserId,
    currentSubscriptionId: currentSub?.id ?? null,
    currentPlanId: currentSub?.planId ?? null,
    targetPlanId: targetPlan.id,
    requestType: input.requestType,
    requestStatus: 'pending_review' as const,
    paymentStatus,
    amountMinor,
    currency: targetPlan.currency,
    paymentReference: cleanRef,
    durationValueSnapshot:
      input.requestType === 'trial' ? targetPlan.trialDays : targetPlan.durationValue,
    durationUnitSnapshot:
      input.requestType === 'trial' ? 'days' : targetPlan.durationUnit,
    maxProductsSnapshot: targetPlan.maxProducts,
    planNameSnapshot: targetPlan.name,
    planKindSnapshot: targetPlan.planKind,
    featuresSnapshotJson: Array.isArray(targetPlan.featuresJson) ? targetPlan.featuresJson : [],
    termsSnapshot: targetPlan.termsText ?? '',
    trialDaysSnapshot: targetPlan.trialDays ?? 0,
    vendorNotes: input.vendorNotes?.trim() || null,
    rejectionReason: null,
    decisionNote: null,
    decidedByUserId: null,
    decidedAt: null,
    effectiveStartsAt: null,
    effectiveExpiresAt: null,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await tx.insert(subscriptionRequests).values(newRequest);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw conflict(
        'PENDING_REQUEST_EXISTS',
        'يوجد طلب اشتراك قيد المراجعة بالفعل لهذا المتجر.',
      );
    }
    throw err;
  }

  await tx.insert(subscriptionHistory).values({
    id: randomUUID(),
    subscriptionId: currentSub?.id ?? null,
    requestId,
    storeId: input.storeId,
    actorUserId: input.requestedByUserId,
    eventType: 'request_submitted',
    previousStatus: currentSub?.status ?? null,
    newStatus: currentSub?.status ?? null,
    previousPlanId: currentSub?.planId ?? null,
    newPlanId: targetPlan.id,
    detailsJson: {
      refNumber: newRequest.refNumber,
      requestType: input.requestType,
      amountMinor,
      planNameSnapshot: newRequest.planNameSnapshot,
      maxProductsSnapshot: newRequest.maxProductsSnapshot,
    },
    createdAt: now,
  });

  const rows = await tx
    .select()
    .from(subscriptionRequests)
    .where(eq(subscriptionRequests.id, requestId))
    .limit(1);
  return rows[0] ?? (newRequest as typeof subscriptionRequests.$inferSelect);
}

export async function createSubscriptionRequest(
  db: Db,
  input: SubmitRequestInput,
): Promise<typeof subscriptionRequests.$inferSelect> {
  return withSnapshotRetry(() => db.transaction(async (tx) => createSubscriptionRequestTx(tx, input)));
}

export async function cancelSubscriptionRequest(
  db: Db,
  storeId: string,
  requestId: string,
  actorUserId: string,
): Promise<typeof subscriptionRequests.$inferSelect> {
  return withSnapshotRetry(() => db.transaction(async (tx) => {
    await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
    const rows = await tx
      .select()
      .from(subscriptionRequests)
      .where(
        and(
          eq(subscriptionRequests.id, requestId),
          eq(subscriptionRequests.storeId, storeId),
        ),
      )
      .for('update')
      .limit(1);
    const request = rows[0];
    if (!request) throw notFound('REQUEST_NOT_FOUND', 'طلب الاشتراك غير موجود.');
    if (request.requestStatus !== 'pending_review') {
      throw conflict('REQUEST_ALREADY_DECIDED', 'لا يمكن إلغاء طلب تمت مراجعته بالفعل.');
    }
    const now = new Date();
    await tx
      .update(subscriptionRequests)
      .set({
        requestStatus: 'cancelled',
        updatedAt: now,
      })
      .where(eq(subscriptionRequests.id, request.id));

    await tx.insert(subscriptionHistory).values({
      id: randomUUID(),
      subscriptionId: request.currentSubscriptionId ?? null,
      requestId: request.id,
      storeId,
      actorUserId,
      eventType: 'request_cancelled',
      previousPlanId: request.currentPlanId ?? null,
      newPlanId: request.targetPlanId,
      detailsJson: { refNumber: request.refNumber },
      createdAt: now,
    });

    const updated = await tx
      .select()
      .from(subscriptionRequests)
      .where(eq(subscriptionRequests.id, request.id))
      .limit(1);
    return updated[0]!;
  }));
}

export interface ApproveRequestOptions {
  decisionNote?: string | null;
  paymentStatus?: ManualPaymentStatus;
  paymentReference?: string | null;
  paidAmountMinor?: number | null;
  paymentMethod?: SubscriptionPaymentMethod | null;
  paymentNote?: string | null;
  idempotencyKey?: string | null;
  paidAt?: Date | null;
  adminNote?: string | null;
}

export async function approveSubscriptionRequest(
  db: Db,
  requestId: string,
  adminUserId: string,
  options: ApproveRequestOptions = {},
): Promise<{
  request: typeof subscriptionRequests.$inferSelect;
  subscription: typeof vendorSubscriptions.$inferSelect;
  excessProductsCount: number;
}> {
  const peekRows = await db
    .select({ storeId: subscriptionRequests.storeId })
    .from(subscriptionRequests)
    .where(eq(subscriptionRequests.id, requestId))
    .limit(1);
  const storeId = peekRows[0]?.storeId;
  if (!storeId) throw notFound('REQUEST_NOT_FOUND', 'طلب الاشتراك غير موجود.');

  const result = await withSnapshotRetry(() => db.transaction(async (tx) => {
    // Canonical lock order: stores -> vendor_subscriptions -> subscription_requests
    await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
    const existingSubRows = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.storeId, storeId))
      .for('update')
      .limit(1);
    const reqRows = await tx
      .select()
      .from(subscriptionRequests)
      .where(eq(subscriptionRequests.id, requestId))
      .for('update')
      .limit(1);

    const request = reqRows[0];
    if (!request) throw notFound('REQUEST_NOT_FOUND', 'طلب الاشتراك غير موجود.');
    if (request.requestStatus !== 'pending_review') {
      throw conflict('REQUEST_ALREADY_DECIDED', 'تم البت في هذا الطلب مسبقاً.');
    }

    const quota = await countStoreProducts(tx, request.storeId);
    const existingSub = existingSubRows[0] ?? null;
    const now = new Date();
    const isTrial = request.requestType === 'trial';
    const isFree = !isTrial && request.planKindSnapshot === 'free';

    let startsAt = now;
    let expiresAt: Date;
    if (
      SUBSCRIPTION_POLICIES.planSwitchTiming === 'immediate_full_period_no_proration' &&
      request.requestType === 'renewal' &&
      existingSub &&
      existingSub.status === 'active' &&
      new Date(existingSub.expiresAt).getTime() > now.getTime()
    ) {
      startsAt = new Date(existingSub.startsAt);
      expiresAt = computeExpiryDate(
        new Date(existingSub.expiresAt),
        request.durationValueSnapshot,
        request.durationUnitSnapshot as DurationUnit,
      );
    } else {
      expiresAt = computeExpiryDate(
        now,
        request.durationValueSnapshot,
        request.durationUnitSnapshot as DurationUnit,
      );
    }

    const nextStatus = isTrial ? 'trial_active' : 'active';
    const excessProductsCount = Math.max(0, quota.countedProducts - request.maxProductsSnapshot);
    const isOverLimitBlocked = excessProductsCount > 0;

    // Check if an explicit confirmed payment was already logged against this request prior to approval
    const existingPaidForReqRows = await tx
      .select()
      .from(subscriptionPayments)
      .where(
        and(
          eq(subscriptionPayments.requestId, request.id),
          eq(subscriptionPayments.paymentStatus, 'paid'),
        ),
      )
      .limit(1);
    const existingPaidForReq = existingPaidForReqRows[0] ?? null;

    // R02: Approval does NOT auto-confirm payment. Free/trial plans require no payment;
    // paid requests default to 'unpaid' (or 'pending' if vendor submitted reference), never auto-'paid'.
    let paymentStatus: ManualPaymentStatus;
    if (isTrial || isFree || request.amountMinor === 0) {
      paymentStatus = options.paymentStatus === 'not_required' || !options.paymentStatus
        ? 'not_required'
        : options.paymentStatus;
    } else if (options.paymentStatus) {
      paymentStatus = options.paymentStatus;
    } else if (existingPaidForReq) {
      paymentStatus = 'paid';
    } else {
      paymentStatus = request.paymentStatus === 'pending' ? 'pending' : 'unpaid';
    }

    const paymentRef =
      isTrial || isFree || request.amountMinor === 0
        ? null
        : options.paymentReference !== undefined
          ? options.paymentReference?.trim() || null
          : existingPaidForReq?.paymentRef ?? request.paymentReference;

    let paidAmountMinor: number | null;
    if (isTrial || isFree || request.amountMinor === 0) {
      paidAmountMinor = 0;
    } else if (paymentStatus === 'paid') {
      if (existingPaidForReq && (options.paidAmountMinor === undefined || options.paidAmountMinor === null)) {
        paidAmountMinor = existingPaidForReq.amountMinor;
      } else {
        paidAmountMinor = validateConfirmedPaymentAmount('paid', options.paidAmountMinor);
      }
    } else {
      paidAmountMinor =
        options.paidAmountMinor !== undefined && options.paidAmountMinor !== null
          ? validateConfirmedPaymentAmount(paymentStatus, options.paidAmountMinor)
          : null;
    }

    const subscriptionId = existingSub?.id ?? randomUUID();
    const featuresSnapshot = Array.isArray(request.featuresSnapshotJson)
      ? request.featuresSnapshotJson
      : [];
    const termsSnapshot = request.termsSnapshot ?? '';

    const nextSubPayload = {
      storeId: request.storeId,
      planId: request.targetPlanId,
      status: nextStatus,
      planNameSnapshot: request.planNameSnapshot,
      planKindSnapshot: request.planKindSnapshot,
      priceMinorSnapshot: isTrial ? 0 : request.amountMinor,
      currencySnapshot: request.currency,
      durationValueSnapshot: request.durationValueSnapshot,
      durationUnitSnapshot: request.durationUnitSnapshot,
      maxProductsSnapshot: request.maxProductsSnapshot,
      featuresSnapshotJson: featuresSnapshot,
      termsSnapshot,
      startsAt,
      expiresAt,
      isFreePlan: isFree,
      isTrial,
      trialConsumedAt: isTrial ? (existingSub?.trialConsumedAt ?? now) : (existingSub?.trialConsumedAt ?? null),
      freePlanActivatedCount: isFree
        ? (existingSub?.freePlanActivatedCount ?? 0) + 1
        : (existingSub?.freePlanActivatedCount ?? 0),
      isOverLimitBlocked,
      excessProductsCount,
      manualPaymentStatus: paymentStatus,
      manualPaymentRef: paymentRef,
      paidAmountMinor,
      adminNote: options.adminNote ?? options.decisionNote ?? existingSub?.adminNote ?? null,
      suspensionReason: null,
      suspendedAt: null,
      lastRequestId: request.id,
      updatedAt: now,
    };

    if (existingSub) {
      await tx
        .update(vendorSubscriptions)
        .set(nextSubPayload)
        .where(eq(vendorSubscriptions.id, existingSub.id));
    } else {
      await tx.insert(vendorSubscriptions).values({
        id: subscriptionId,
        ...nextSubPayload,
        createdAt: now,
      });
    }

    await tx
      .update(subscriptionRequests)
      .set({
        requestStatus: 'completed',
        paymentStatus,
        paymentReference: paymentRef,
        decisionNote: options.decisionNote?.trim() || null,
        decidedByUserId: adminUserId,
        decidedAt: now,
        effectiveStartsAt: startsAt,
        effectiveExpiresAt: expiresAt,
        updatedAt: now,
      })
      .where(eq(subscriptionRequests.id, request.id));

    if (existingPaidForReq && !existingPaidForReq.subscriptionId) {
      await tx
        .update(subscriptionPayments)
        .set({ subscriptionId })
        .where(eq(subscriptionPayments.id, existingPaidForReq.id));
    }

    if (!isTrial && !isFree && request.amountMinor > 0 && paymentStatus !== 'not_required' && !(existingPaidForReq && paymentStatus === 'paid' && !options.idempotencyKey)) {
      await recordSubscriptionPaymentTx(tx, {
        subscriptionId,
        requestId: request.id,
        storeId: request.storeId,
        planId: request.targetPlanId,
        planNameSnapshot: request.planNameSnapshot,
        actorUserId: adminUserId,
        paymentStatus,
        amountMinor: paymentStatus === 'paid' ? paidAmountMinor! : (paidAmountMinor ?? request.amountMinor),
        currency: request.currency,
        paymentReference: paymentRef,
        paymentMethod: options.paymentMethod ?? null,
        note: options.paymentNote ?? options.decisionNote ?? `طلب اشتراك ${request.refNumber}`,
        idempotencyKey: options.idempotencyKey ?? `approve-req:${request.id}`,
        paidAt: options.paidAt ?? (paymentStatus === 'paid' ? now : null),
        now,
      });
    }

    await tx.insert(subscriptionHistory).values({
      id: randomUUID(),
      subscriptionId,
      requestId: request.id,
      storeId: request.storeId,
      actorUserId: adminUserId,
      eventType: `request_approved_${request.requestType}`,
      previousStatus: existingSub?.status ?? null,
      newStatus: nextStatus,
      previousPlanId: existingSub?.planId ?? null,
      newPlanId: request.targetPlanId,
      detailsJson: {
        refNumber: request.refNumber,
        requestType: request.requestType,
        maxProducts: request.maxProductsSnapshot,
        countedProducts: quota.countedProducts,
        excessProductsCount,
        isOverLimitBlocked,
        paymentStatus,
        paidAmountMinor,
        paymentReference: paymentRef,
        startsAt: startsAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
      },
      createdAt: now,
    });

    const [updatedRequestRows, updatedSubRows] = await Promise.all([
      tx
        .select()
        .from(subscriptionRequests)
        .where(eq(subscriptionRequests.id, request.id))
        .limit(1),
      tx
        .select()
        .from(vendorSubscriptions)
        .where(eq(vendorSubscriptions.id, subscriptionId))
        .limit(1),
    ]);

    return {
      request: updatedRequestRows[0]!,
      subscription: updatedSubRows[0]!,
      excessProductsCount,
      countedProducts: quota.countedProducts,
    };
  }));

  const expiresDateStr = new Date(result.subscription.expiresAt).toISOString().slice(0, 10);
  await notifyPostCommit(db, {
    storeId: result.request.storeId,
    subscriptionId: result.subscription.id,
    eventType: 'request_approved',
    dedupeKey: `req_approved:${result.request.id}`,
    actorUserId: adminUserId,
    variables: {
      refNumber: result.request.refNumber,
      planName: result.request.planNameSnapshot,
      expiresAt: expiresDateStr,
      maxProducts: result.request.maxProductsSnapshot,
    },
  });

  if (result.excessProductsCount > 0) {
    await notifyPostCommit(db, {
      storeId: result.request.storeId,
      subscriptionId: result.subscription.id,
      eventType: 'downgrade_over_limit',
      dedupeKey: `over_limit:${result.request.id}`,
      actorUserId: adminUserId,
      variables: {
        planName: result.request.planNameSnapshot,
        maxProducts: result.request.maxProductsSnapshot,
        usedProducts: result.countedProducts,
        excessCount: result.excessProductsCount,
      },
    });
  }

  return {
    request: result.request,
    subscription: result.subscription,
    excessProductsCount: result.excessProductsCount,
  };
}

export async function rejectSubscriptionRequest(
  db: Db,
  requestId: string,
  adminUserId: string,
  rejectionReason: string,
  decisionNote?: string | null,
): Promise<typeof subscriptionRequests.$inferSelect> {
  const reason = rejectionReason.trim();
  if (!reason) {
    throw badRequest('REJECTION_REASON_REQUIRED', 'سبب الرفض إلزامي.');
  }

  const peekRows = await db
    .select({ storeId: subscriptionRequests.storeId })
    .from(subscriptionRequests)
    .where(eq(subscriptionRequests.id, requestId))
    .limit(1);
  const storeId = peekRows[0]?.storeId;
  if (!storeId) throw notFound('REQUEST_NOT_FOUND', 'طلب الاشتراك غير موجود.');

  const updated = await withSnapshotRetry(() => db.transaction(async (tx) => {
    await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
    const reqRows = await tx
      .select()
      .from(subscriptionRequests)
      .where(eq(subscriptionRequests.id, requestId))
      .for('update')
      .limit(1);
    const request = reqRows[0];
    if (!request) throw notFound('REQUEST_NOT_FOUND', 'طلب الاشتراك غير موجود.');
    if (request.requestStatus !== 'pending_review') {
      throw conflict('REQUEST_ALREADY_DECIDED', 'تم البت في هذا الطلب مسبقاً.');
    }

    const now = new Date();
    await tx
      .update(subscriptionRequests)
      .set({
        requestStatus: 'rejected',
        rejectionReason: reason,
        decisionNote: decisionNote?.trim() || null,
        decidedByUserId: adminUserId,
        decidedAt: now,
        updatedAt: now,
      })
      .where(eq(subscriptionRequests.id, request.id));

    await tx.insert(subscriptionHistory).values({
      id: randomUUID(),
      subscriptionId: request.currentSubscriptionId ?? null,
      requestId: request.id,
      storeId: request.storeId,
      actorUserId: adminUserId,
      eventType: 'request_rejected',
      previousPlanId: request.currentPlanId ?? null,
      newPlanId: request.targetPlanId,
      detailsJson: {
        refNumber: request.refNumber,
        rejectionReason: reason,
        decisionNote: decisionNote?.trim() || null,
      },
      createdAt: now,
    });

    const rows = await tx
      .select()
      .from(subscriptionRequests)
      .where(eq(subscriptionRequests.id, request.id))
      .limit(1);
    return rows[0]!;
  }));

  await notifyPostCommit(db, {
    storeId: updated.storeId,
    subscriptionId: updated.currentSubscriptionId ?? null,
    eventType: 'request_rejected',
    dedupeKey: `req_rejected:${updated.id}`,
    actorUserId: adminUserId,
    variables: {
      refNumber: updated.refNumber,
      planName: updated.planNameSnapshot,
      reason,
    },
  });

  return updated;
}

export async function adminAssignStorePlan(
  db: Db,
  input: {
    storeId: string;
    planId: string;
    adminUserId: string;
    isTrial?: boolean;
    durationDaysOverride?: number;
    manualPaymentStatus?: ManualPaymentStatus;
    manualPaymentRef?: string | null;
    paidAmountMinor?: number | null;
    paymentMethod?: SubscriptionPaymentMethod | null;
    paymentNote?: string | null;
    idempotencyKey?: string | null;
    paidAt?: Date | null;
    adminNote?: string | null;
  },
): Promise<typeof vendorSubscriptions.$inferSelect> {
  const result = await withSnapshotRetry(() => db.transaction(async (tx) => {
    // Lock store row first to serialize assignments and avoid race conditions
    const storeRows = await tx
      .select()
      .from(stores)
      .where(eq(stores.id, input.storeId))
      .for('update')
      .limit(1);
    if (!storeRows[0]) throw notFound('STORE_NOT_FOUND', 'المتجر غير موجود.');

    const planRows = await tx
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, input.planId))
      .limit(1);
    const plan = planRows[0];
    if (!plan || plan.isArchived) throw notFound('PLAN_NOT_FOUND', 'الباقة غير موجودة.');

    const subRows = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.storeId, input.storeId))
      .for('update')
      .limit(1);
    const quota = await countStoreProducts(tx, input.storeId);

    const existingSub = subRows[0] ?? null;
    const now = new Date();
    const isTrial = Boolean(input.isTrial);
    const isFree = !isTrial && plan.planKind === 'free';

    // R13: Never silently invent a 7-day trial when plan.trialDays === 0 and no override was given
    let resolvedTrialDays: number | null = null;
    if (isTrial) {
      resolvedTrialDays = resolveTrialDurationDays(plan.trialDays, input.durationDaysOverride);
      if (resolvedTrialDays === null) {
        throw badRequest(
          'TRIAL_NOT_AVAILABLE',
          'الباقة المختارة لا تتضمن أيام تجربة مجانية؛ يرجى تحديد مدة مخصصة بالأيام أو اختيار باقة تدعم الفترة التجريبية.',
        );
      }
    }

    const expiresAt = input.durationDaysOverride
      ? computeExpiryDate(now, input.durationDaysOverride, 'days')
      : isTrial
        ? computeExpiryDate(now, resolvedTrialDays!, 'days')
        : computeExpiryDate(now, plan.durationValue, plan.durationUnit as DurationUnit);

    const excess = Math.max(0, quota.countedProducts - plan.maxProducts);
    const status = isTrial ? 'trial_active' : 'active';
    const subId = existingSub?.id ?? randomUUID();

    // R02: Never default paid assignment to 'paid', never copy old manualPaymentRef,
    // and never auto-count revenue without explicit confirmed paid amount.
    let nextPaymentStatus: ManualPaymentStatus;
    let nextPaymentRef: string | null;
    let nextPaidAmountMinor: number | null;

    if (isTrial || isFree || plan.priceMinor === 0) {
      nextPaymentStatus =
        input.manualPaymentStatus === 'not_required' || !input.manualPaymentStatus
          ? 'not_required'
          : input.manualPaymentStatus;
      nextPaymentRef = null;
      nextPaidAmountMinor = 0;
    } else {
      nextPaymentStatus =
        input.manualPaymentStatus ?? SUBSCRIPTION_POLICIES.defaultPaidAssignmentPaymentStatus;
      nextPaymentRef = input.manualPaymentRef?.trim() || null;
      if (nextPaymentStatus === 'paid') {
        nextPaidAmountMinor = validateConfirmedPaymentAmount('paid', input.paidAmountMinor);
      } else {
        nextPaidAmountMinor =
          input.paidAmountMinor !== undefined && input.paidAmountMinor !== null
            ? validateConfirmedPaymentAmount(nextPaymentStatus, input.paidAmountMinor)
            : null;
      }
    }

    const payload = {
      storeId: input.storeId,
      planId: plan.id,
      status,
      planNameSnapshot: plan.name,
      planKindSnapshot: plan.planKind,
      priceMinorSnapshot: isTrial ? 0 : plan.priceMinor,
      currencySnapshot: plan.currency,
      durationValueSnapshot:
        input.durationDaysOverride ?? (isTrial ? resolvedTrialDays! : plan.durationValue),
      durationUnitSnapshot: input.durationDaysOverride || isTrial ? 'days' : plan.durationUnit,
      maxProductsSnapshot: plan.maxProducts,
      featuresSnapshotJson: plan.featuresJson ?? [],
      termsSnapshot: plan.termsText ?? '',
      startsAt: now,
      expiresAt,
      isFreePlan: isFree,
      isTrial,
      trialConsumedAt: isTrial ? now : (existingSub?.trialConsumedAt ?? null),
      freePlanActivatedCount: isFree
        ? (existingSub?.freePlanActivatedCount ?? 0) + 1
        : (existingSub?.freePlanActivatedCount ?? 0),
      isOverLimitBlocked: excess > 0,
      excessProductsCount: excess,
      manualPaymentStatus: nextPaymentStatus,
      manualPaymentRef: nextPaymentRef,
      paidAmountMinor: nextPaidAmountMinor,
      adminNote: input.adminNote ?? null,
      suspensionReason: null,
      suspendedAt: null,
      updatedAt: now,
    };

    if (existingSub) {
      await tx
        .update(vendorSubscriptions)
        .set(payload)
        .where(eq(vendorSubscriptions.id, existingSub.id));
    } else {
      await tx.insert(vendorSubscriptions).values({
        id: subId,
        ...payload,
        createdAt: now,
      });
    }

    if (!isTrial && !isFree && plan.priceMinor > 0 && nextPaymentStatus !== 'not_required') {
      const amountForLedger =
        nextPaymentStatus === 'paid'
          ? nextPaidAmountMinor!
          : (nextPaidAmountMinor ?? plan.priceMinor);
      const scopedAssignKey =
        input.idempotencyKey?.trim() ||
        buildScopedPaymentIdempotencyKey({
          scope: 'assign',
          storeId: input.storeId,
          subscriptionId: subId,
          paymentStatus: nextPaymentStatus,
          amountMinor: amountForLedger,
          currency: plan.currency,
          discriminator: `${existingSub ? new Date(existingSub.updatedAt).getTime() : 'init'}:${plan.id}:${nextPaymentRef ?? ''}`,
        });
      await recordSubscriptionPaymentTx(tx, {
        subscriptionId: subId,
        storeId: input.storeId,
        planId: plan.id,
        planNameSnapshot: plan.name,
        actorUserId: input.adminUserId,
        paymentStatus: nextPaymentStatus,
        amountMinor: amountForLedger,
        currency: plan.currency,
        paymentReference: nextPaymentRef,
        paymentMethod: input.paymentMethod ?? null,
        note: input.paymentNote ?? input.adminNote ?? `تعيين إداري لباقة ${plan.name}`,
        idempotencyKey: scopedAssignKey,
        paidAt: input.paidAt ?? (nextPaymentStatus === 'paid' ? now : null),
        now,
      });
    }

    await tx.insert(subscriptionHistory).values({
      id: randomUUID(),
      subscriptionId: subId,
      storeId: input.storeId,
      actorUserId: input.adminUserId,
      eventType: existingSub ? 'admin_plan_assigned' : 'admin_subscription_created',
      previousStatus: existingSub?.status ?? null,
      newStatus: status,
      previousPlanId: existingSub?.planId ?? null,
      newPlanId: plan.id,
      detailsJson: {
        isTrial,
        excessProductsCount: excess,
        expiresAt: expiresAt.toISOString(),
        manualPaymentStatus: nextPaymentStatus,
        paidAmountMinor: nextPaidAmountMinor,
        manualPaymentRef: nextPaymentRef,
        adminNote: input.adminNote ?? null,
      },
      createdAt: now,
    });

    const rows = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.id, subId))
      .limit(1);
    return { sub: rows[0]!, excess, counted: quota.countedProducts };
  }));

  const expStr = new Date(result.sub.expiresAt).toISOString().slice(0, 10);
  await notifyPostCommit(db, {
    storeId: input.storeId,
    subscriptionId: result.sub.id,
    eventType: 'reactivated',
    dedupeKey: `admin_assign:${result.sub.id}:${Date.now()}`,
    actorUserId: input.adminUserId,
    variables: {
      planName: result.sub.planNameSnapshot,
      expiresAt: expStr,
      maxProducts: result.sub.maxProductsSnapshot,
    },
  });

  if (result.excess > 0) {
    await notifyPostCommit(db, {
      storeId: input.storeId,
      subscriptionId: result.sub.id,
      eventType: 'downgrade_over_limit',
      dedupeKey: `admin_over_limit:${result.sub.id}:${Date.now()}`,
      actorUserId: input.adminUserId,
      variables: {
        planName: result.sub.planNameSnapshot,
        maxProducts: result.sub.maxProductsSnapshot,
        usedProducts: result.counted,
        excessCount: result.excess,
      },
    });
  }

  return result.sub;
}

export async function recordAdminSubscriptionPayment(
  db: Db,
  subscriptionId: string,
  adminUserId: string,
  input: {
    paymentStatus: ManualPaymentStatus;
    paidAmountMinor?: number | null;
    paymentReference?: string | null;
    paymentMethod?: SubscriptionPaymentMethod | null;
    note?: string | null;
    adminNote?: string | null;
    idempotencyKey?: string | null;
    paidAt?: Date | null;
  },
) {
  const peek = await db
    .select({ storeId: vendorSubscriptions.storeId })
    .from(vendorSubscriptions)
    .where(eq(vendorSubscriptions.id, subscriptionId))
    .limit(1);
  const storeId = peek[0]?.storeId;
  if (!storeId) throw notFound('SUBSCRIPTION_NOT_FOUND', 'الاشتراك غير موجود.');

  return withSnapshotRetry(() => db.transaction(async (tx) => {
    await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
    const existingRows = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.id, subscriptionId))
      .for('update')
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw notFound('SUBSCRIPTION_NOT_FOUND', 'الاشتراك غير موجود.');

    const now = new Date();
    const amountForEntry =
      input.paymentStatus === 'paid'
        ? validateConfirmedPaymentAmount('paid', input.paidAmountMinor)
        : validateConfirmedPaymentAmount(
            input.paymentStatus,
            input.paidAmountMinor ?? existing.priceMinorSnapshot ?? 0,
          );
    const resolvedRef =
      input.paymentReference !== undefined
        ? input.paymentReference?.trim() || null
        : existing.manualPaymentRef;
    const scopedPayKey =
      input.idempotencyKey?.trim() ||
      buildScopedPaymentIdempotencyKey({
        scope: 'subpay',
        storeId: existing.storeId,
        subscriptionId: existing.id,
        requestId: existing.lastRequestId ?? null,
        paymentStatus: input.paymentStatus,
        amountMinor: amountForEntry,
        currency: existing.currencySnapshot || 'SAR',
        discriminator: `${new Date(existing.updatedAt).getTime()}:${existing.paidAmountMinor ?? 0}:${resolvedRef ?? ''}`,
      });

    const { payment, created } = await recordSubscriptionPaymentTx(tx, {
      subscriptionId: existing.id,
      requestId: existing.lastRequestId ?? null,
      storeId: existing.storeId,
      planId: existing.planId,
      planNameSnapshot: existing.planNameSnapshot,
      actorUserId: adminUserId,
      paymentStatus: input.paymentStatus,
      amountMinor: amountForEntry,
      currency: existing.currencySnapshot || 'SAR',
      paymentReference: resolvedRef,
      paymentMethod: input.paymentMethod ?? null,
      note: input.note ?? input.adminNote ?? null,
      idempotencyKey: scopedPayKey,
      paidAt: input.paidAt ?? (input.paymentStatus === 'paid' ? now : null),
      now,
    });

    if (created) {
      const currentPaid = Math.max(0, existing.paidAmountMinor ?? 0);
      const nextSubPaidMinor =
        input.paymentStatus === 'paid'
          ? currentPaid + amountForEntry
          : input.paymentStatus === 'refunded'
            ? Math.max(0, currentPaid - amountForEntry)
            : input.paymentStatus === 'not_required'
              ? 0
              : (input.paidAmountMinor !== undefined ? input.paidAmountMinor : existing.paidAmountMinor);

      await tx
        .update(vendorSubscriptions)
        .set({
          manualPaymentStatus: input.paymentStatus,
          ...(input.paymentReference !== undefined
            ? { manualPaymentRef: input.paymentReference?.trim() || null }
            : {}),
          paidAmountMinor: nextSubPaidMinor,
          ...(input.adminNote !== undefined ? { adminNote: input.adminNote } : {}),
          updatedAt: now,
        })
        .where(eq(vendorSubscriptions.id, existing.id));

      await tx.insert(subscriptionHistory).values({
        id: randomUUID(),
        subscriptionId: existing.id,
        storeId: existing.storeId,
        actorUserId: adminUserId,
        eventType: 'manual_payment_updated',
        previousStatus: existing.status,
        newStatus: existing.status,
        previousPlanId: existing.planId,
        newPlanId: existing.planId,
        detailsJson: {
          paymentId: payment.id,
          manualPaymentStatus: input.paymentStatus,
          manualPaymentRef: payment.paymentRef,
          paymentMethod: input.paymentMethod ?? null,
          paidAmountMinor: payment.amountMinor,
          totalPaidAmountMinor: nextSubPaidMinor,
          currency: payment.currency,
        },
        createdAt: now,
      });
    }

    const updated = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.id, existing.id))
      .limit(1);

    return {
      subscription: updated[0]!,
      payment,
      duplicate: !created,
    };
  }));
}

export async function updateSubscriptionRequestPayment(
  db: Db,
  requestId: string,
  adminUserId: string,
  input: {
    paymentStatus: ManualPaymentStatus;
    paymentReference?: string | null;
    paidAmountMinor?: number | null;
    paymentMethod?: SubscriptionPaymentMethod | null;
    note?: string | null;
    idempotencyKey?: string | null;
  },
) {
  const peek = await db
    .select({ storeId: subscriptionRequests.storeId })
    .from(subscriptionRequests)
    .where(eq(subscriptionRequests.id, requestId))
    .limit(1);
  const storeId = peek[0]?.storeId;
  if (!storeId) throw notFound('REQUEST_NOT_FOUND', 'الطلب غير موجود.');

  return withSnapshotRetry(() => db.transaction(async (tx) => {
    await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
    const subRows = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.storeId, storeId))
      .for('update')
      .limit(1);
    const reqRows = await tx
      .select()
      .from(subscriptionRequests)
      .where(eq(subscriptionRequests.id, requestId))
      .for('update')
      .limit(1);
    const request = reqRows[0];
    if (!request) throw notFound('REQUEST_NOT_FOUND', 'الطلب غير موجود.');

    const amountForEntry =
      input.paymentStatus === 'paid'
        ? validateConfirmedPaymentAmount('paid', input.paidAmountMinor)
        : validateConfirmedPaymentAmount(
            input.paymentStatus,
            input.paidAmountMinor ?? request.amountMinor ?? 0,
          );

    const now = new Date();
    const resolvedRef =
      input.paymentReference !== undefined
        ? input.paymentReference?.trim() || null
        : request.paymentReference;

    const linkedSub =
      subRows[0] &&
      (subRows[0].lastRequestId === request.id || subRows[0].id === request.currentSubscriptionId)
        ? subRows[0]
        : null;

    let recordedPayment: typeof subscriptionPayments.$inferSelect | null = null;
    let duplicate = false;

    if (request.amountMinor > 0 && input.paymentStatus !== 'not_required') {
      const scopedKey =
        input.idempotencyKey?.trim() ||
        buildScopedPaymentIdempotencyKey({
          scope: 'reqpay',
          storeId: request.storeId,
          subscriptionId: linkedSub?.id ?? null,
          requestId: request.id,
          paymentStatus: input.paymentStatus,
          amountMinor: amountForEntry,
          currency: request.currency || 'SAR',
          discriminator: `${new Date(request.updatedAt).getTime()}:${resolvedRef ?? ''}`,
        });
      const payRes = await recordSubscriptionPaymentTx(tx, {
        subscriptionId: request.requestStatus === 'completed' ? (linkedSub?.id ?? null) : null,
        requestId: request.id,
        storeId: request.storeId,
        planId: request.targetPlanId,
        planNameSnapshot: request.planNameSnapshot,
        actorUserId: adminUserId,
        paymentStatus: input.paymentStatus,
        amountMinor: amountForEntry,
        currency: request.currency || 'SAR',
        paymentReference: resolvedRef,
        paymentMethod: input.paymentMethod ?? null,
        note: input.note ?? `دفع طلب ${request.refNumber}`,
        idempotencyKey: scopedKey,
        paidAt: input.paymentStatus === 'paid' || input.paymentStatus === 'refunded' ? now : null,
        now,
      });
      recordedPayment = payRes.payment;
      duplicate = !payRes.created;
    }

    if (!duplicate) {
      await tx
        .update(subscriptionRequests)
        .set({
          paymentStatus: input.paymentStatus,
          ...(input.paymentReference !== undefined ? { paymentReference: resolvedRef } : {}),
          updatedAt: now,
        })
        .where(eq(subscriptionRequests.id, request.id));

      if (request.requestStatus === 'completed' && linkedSub) {
        const currentPaid = Math.max(0, linkedSub.paidAmountMinor ?? 0);
        const nextPaidMinor =
          input.paymentStatus === 'paid'
            ? currentPaid + amountForEntry
            : input.paymentStatus === 'refunded'
              ? Math.max(0, currentPaid - amountForEntry)
              : input.paymentStatus === 'not_required'
                ? 0
                : (input.paidAmountMinor !== undefined ? input.paidAmountMinor : linkedSub.paidAmountMinor);
        await tx
          .update(vendorSubscriptions)
          .set({
            manualPaymentStatus: input.paymentStatus,
            ...(input.paymentReference !== undefined ? { manualPaymentRef: resolvedRef } : {}),
            paidAmountMinor: nextPaidMinor,
            updatedAt: now,
          })
          .where(eq(vendorSubscriptions.id, linkedSub.id));
      }

      await tx.insert(subscriptionHistory).values({
        id: randomUUID(),
        subscriptionId: request.requestStatus === 'completed' ? (linkedSub?.id ?? null) : (request.currentSubscriptionId ?? null),
        requestId: request.id,
        storeId: request.storeId,
        actorUserId: adminUserId,
        eventType: 'request_payment_updated',
        previousPlanId: request.currentPlanId ?? null,
        newPlanId: request.targetPlanId,
        detailsJson: {
          refNumber: request.refNumber,
          paymentId: recordedPayment?.id ?? null,
          paymentStatus: input.paymentStatus,
          paymentReference: resolvedRef,
          paymentMethod: input.paymentMethod ?? null,
          paidAmountMinor: recordedPayment?.amountMinor ?? amountForEntry,
        },
        createdAt: now,
      });
    }

    const updated = await tx
      .select()
      .from(subscriptionRequests)
      .where(eq(subscriptionRequests.id, request.id))
      .limit(1);

    return {
      request: updated[0]!,
      payment: recordedPayment,
      duplicate,
    };
  }));
}

export async function adminSuspendSubscription(
  db: Db,
  subscriptionId: string,
  adminUserId: string,
  reason: string,
): Promise<typeof vendorSubscriptions.$inferSelect> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw badRequest('SUSPENSION_REASON_REQUIRED', 'سبب الإيقاف المؤقت إلزامي.');
  }

  const peek = await db
    .select({ storeId: vendorSubscriptions.storeId })
    .from(vendorSubscriptions)
    .where(eq(vendorSubscriptions.id, subscriptionId))
    .limit(1);
  const storeId = peek[0]?.storeId;
  if (!storeId) throw notFound('SUBSCRIPTION_NOT_FOUND', 'الاشتراك غير موجود.');

  const sub = await withSnapshotRetry(() => db.transaction(async (tx) => {
    await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
    const rows = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.id, subscriptionId))
      .for('update')
      .limit(1);
    const existing = rows[0];
    if (!existing) throw notFound('SUBSCRIPTION_NOT_FOUND', 'الاشتراك غير موجود.');

    const now = new Date();
    await tx
      .update(vendorSubscriptions)
      .set({
        status: 'suspended',
        suspensionReason: cleanReason,
        suspendedAt: now,
        updatedAt: now,
      })
      .where(eq(vendorSubscriptions.id, existing.id));

    await tx.insert(subscriptionHistory).values({
      id: randomUUID(),
      subscriptionId: existing.id,
      storeId: existing.storeId,
      actorUserId: adminUserId,
      eventType: 'admin_suspended',
      previousStatus: existing.status,
      newStatus: 'suspended',
      previousPlanId: existing.planId,
      newPlanId: existing.planId,
      detailsJson: { reason: cleanReason },
      createdAt: now,
    });

    const updated = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.id, existing.id))
      .limit(1);
    return updated[0]!;
  }));

  await notifyPostCommit(db, {
    storeId: sub.storeId,
    subscriptionId: sub.id,
    eventType: 'suspended',
    dedupeKey: `suspended:${sub.id}:${Date.now()}`,
    actorUserId: adminUserId,
    variables: { reason: cleanReason, planName: sub.planNameSnapshot },
  });

  return sub;
}

export async function adminReactivateOrExtendSubscription(
  db: Db,
  subscriptionId: string,
  adminUserId: string,
  options: { extendDays?: number; extendMonths?: number; adminNote?: string | null },
): Promise<typeof vendorSubscriptions.$inferSelect> {
  const peek = await db
    .select({ storeId: vendorSubscriptions.storeId })
    .from(vendorSubscriptions)
    .where(eq(vendorSubscriptions.id, subscriptionId))
    .limit(1);
  const storeId = peek[0]?.storeId;
  if (!storeId) throw notFound('SUBSCRIPTION_NOT_FOUND', 'الاشتراك غير موجود.');

  const sub = await withSnapshotRetry(() => db.transaction(async (tx) => {
    await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
    const rows = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.id, subscriptionId))
      .for('update')
      .limit(1);
    const existing = rows[0];
    if (!existing) throw notFound('SUBSCRIPTION_NOT_FOUND', 'الاشتراك غير موجود.');

    const now = new Date();
    const baseDate =
      new Date(existing.expiresAt).getTime() > now.getTime()
        ? new Date(existing.expiresAt)
        : now;

    let nextExpiresAt = baseDate;
    if (options.extendDays && options.extendDays > 0) {
      nextExpiresAt = computeExpiryDate(nextExpiresAt, options.extendDays, 'days');
    } else if (options.extendMonths && options.extendMonths > 0) {
      nextExpiresAt = computeExpiryDate(nextExpiresAt, options.extendMonths, 'months');
    } else if (new Date(existing.expiresAt).getTime() <= now.getTime()) {
      nextExpiresAt = computeExpiryDate(
        now,
        existing.durationValueSnapshot,
        existing.durationUnitSnapshot as DurationUnit,
      );
    }

    const quota = await countStoreProducts(tx, existing.storeId);
    const excess = Math.max(0, quota.countedProducts - existing.maxProductsSnapshot);
    const nextStatus = existing.isTrial ? 'trial_active' : 'active';

    await tx
      .update(vendorSubscriptions)
      .set({
        status: nextStatus,
        expiresAt: nextExpiresAt,
        suspensionReason: null,
        suspendedAt: null,
        isOverLimitBlocked: excess > 0,
        excessProductsCount: excess,
        adminNote: options.adminNote ?? existing.adminNote,
        updatedAt: now,
      })
      .where(eq(vendorSubscriptions.id, existing.id));

    await tx.insert(subscriptionHistory).values({
      id: randomUUID(),
      subscriptionId: existing.id,
      storeId: existing.storeId,
      actorUserId: adminUserId,
      eventType: 'admin_reactivated_or_extended',
      previousStatus: existing.status,
      newStatus: nextStatus,
      previousPlanId: existing.planId,
      newPlanId: existing.planId,
      detailsJson: {
        extendDays: options.extendDays ?? null,
        extendMonths: options.extendMonths ?? null,
        nextExpiresAt: nextExpiresAt.toISOString(),
        adminNote: options.adminNote ?? null,
      },
      createdAt: now,
    });

    const updated = await tx
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.id, existing.id))
      .limit(1);
    return updated[0]!;
  }));

  await notifyPostCommit(db, {
    storeId: sub.storeId,
    subscriptionId: sub.id,
    eventType: 'reactivated',
    dedupeKey: `reactivated:${sub.id}:${Date.now()}`,
    actorUserId: adminUserId,
    variables: {
      planName: sub.planNameSnapshot,
      expiresAt: new Date(sub.expiresAt).toISOString().slice(0, 10),
      maxProducts: sub.maxProductsSnapshot,
    },
  });

  return sub;
}

export async function listStoreRequestsAndHistory(db: Db, storeId: string) {
  const [requests, history] = await Promise.all([
    db
      .select()
      .from(subscriptionRequests)
      .where(eq(subscriptionRequests.storeId, storeId))
      .orderBy(desc(subscriptionRequests.createdAt)),
    db
      .select()
      .from(subscriptionHistory)
      .where(eq(subscriptionHistory.storeId, storeId))
      .orderBy(desc(subscriptionHistory.createdAt)),
  ]);
  return { requests, history };
}
