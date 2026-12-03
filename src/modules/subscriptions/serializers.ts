import type {
  subscriptionHistory,
  subscriptionNotificationLogs,
  subscriptionPayments,
  subscriptionPlans,
  subscriptionRequests,
  vendorCommercialProfiles,
  vendorDocuments,
  vendorSubscriptions,
} from '../../db/schema.mysql.js';
import { DEFAULT_PLAN_ACCENT_COLOR, DEFAULT_PLAN_ICON } from './constants.js';
import type { StoreEntitlement } from './lifecycle.js';

export function serializePlan(row: typeof subscriptionPlans.$inferSelect) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    shortDescription: row.shortDescription ?? '',
    description: row.description,
    icon: row.icon || DEFAULT_PLAN_ICON,
    accentColor: row.accentColor || DEFAULT_PLAN_ACCENT_COLOR,
    planKind: row.planKind,
    priceMinor: row.priceMinor,
    currency: row.currency,
    durationValue: row.durationValue,
    durationUnit: row.durationUnit,
    trialDays: row.trialDays,
    maxProducts: row.maxProducts,
    features: Array.isArray(row.featuresJson) ? row.featuresJson : [],
    termsText: row.termsText ?? '',
    sortOrder: row.sortOrder,
    isActive: Boolean(row.isActive),
    allowNewSignups: Boolean(row.allowNewSignups),
    isPublic: Boolean(row.isPublic),
    isFeatured: Boolean(row.isFeatured),
    isArchived: Boolean(row.isArchived),
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function serializeSubscription(
  row: typeof vendorSubscriptions.$inferSelect,
  entitlement?: Partial<StoreEntitlement>,
) {
  return {
    id: row.id,
    storeId: row.storeId,
    planId: row.planId,
    status: row.status,
    effectiveStatus: entitlement?.effectiveStatus ?? row.status,
    planNameSnapshot: row.planNameSnapshot,
    planKindSnapshot: row.planKindSnapshot,
    priceMinorSnapshot: row.priceMinorSnapshot,
    currencySnapshot: row.currencySnapshot,
    durationValueSnapshot: row.durationValueSnapshot,
    durationUnitSnapshot: row.durationUnitSnapshot,
    maxProductsSnapshot: row.maxProductsSnapshot,
    featuresSnapshot: Array.isArray(row.featuresSnapshotJson) ? row.featuresSnapshotJson : [],
    termsSnapshot: row.termsSnapshot ?? '',
    startsAt: new Date(row.startsAt).toISOString(),
    expiresAt: new Date(row.expiresAt).toISOString(),
    daysRemaining:
      entitlement?.daysRemaining ??
      Math.max(0, Math.ceil((new Date(row.expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000))),
    isFreePlan: Boolean(row.isFreePlan),
    isTrial: Boolean(row.isTrial),
    trialConsumedAt: row.trialConsumedAt ? new Date(row.trialConsumedAt).toISOString() : null,
    freePlanActivatedCount: row.freePlanActivatedCount ?? 0,
    isOverLimitBlocked: entitlement?.isOverLimitBlocked ?? Boolean(row.isOverLimitBlocked),
    excessProductsCount: entitlement?.excessProductsCount ?? row.excessProductsCount ?? 0,
    manualPaymentStatus: row.manualPaymentStatus,
    manualPaymentRef: row.manualPaymentRef,
    paidAmountMinor: row.paidAmountMinor ?? null,
    adminNote: row.adminNote ?? null,
    suspensionReason: row.suspensionReason ?? null,
    suspendedAt: row.suspendedAt ? new Date(row.suspendedAt).toISOString() : null,
    lastRequestId: row.lastRequestId ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function serializeRequest(row: typeof subscriptionRequests.$inferSelect) {
  return {
    id: row.id,
    refNumber: row.refNumber,
    storeId: row.storeId,
    requestedByUserId: row.requestedByUserId,
    currentSubscriptionId: row.currentSubscriptionId,
    currentPlanId: row.currentPlanId,
    targetPlanId: row.targetPlanId,
    requestType: row.requestType,
    requestStatus: row.requestStatus,
    paymentStatus: row.paymentStatus,
    amountMinor: row.amountMinor,
    currency: row.currency,
    paymentReference: row.paymentReference,
    durationValueSnapshot: row.durationValueSnapshot,
    durationUnitSnapshot: row.durationUnitSnapshot,
    maxProductsSnapshot: row.maxProductsSnapshot,
    planNameSnapshot: row.planNameSnapshot,
    planKindSnapshot: row.planKindSnapshot,
    featuresSnapshot: Array.isArray(row.featuresSnapshotJson) ? row.featuresSnapshotJson : [],
    termsSnapshot: row.termsSnapshot ?? '',
    trialDaysSnapshot: row.trialDaysSnapshot ?? 0,
    vendorNotes: row.vendorNotes,
    rejectionReason: row.rejectionReason,
    decisionNote: row.decisionNote,
    decidedByUserId: row.decidedByUserId,
    decidedAt: row.decidedAt ? new Date(row.decidedAt).toISOString() : null,
    effectiveStartsAt: row.effectiveStartsAt ? new Date(row.effectiveStartsAt).toISOString() : null,
    effectiveExpiresAt: row.effectiveExpiresAt ? new Date(row.effectiveExpiresAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function serializeHistory(row: typeof subscriptionHistory.$inferSelect) {
  return {
    id: row.id,
    subscriptionId: row.subscriptionId,
    requestId: row.requestId,
    storeId: row.storeId,
    actorUserId: row.actorUserId,
    eventType: row.eventType,
    previousStatus: row.previousStatus,
    newStatus: row.newStatus,
    previousPlanId: row.previousPlanId,
    newPlanId: row.newPlanId,
    details: row.detailsJson ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export function serializePayment(row: typeof subscriptionPayments.$inferSelect) {
  return {
    id: row.id,
    subscriptionId: row.subscriptionId,
    requestId: row.requestId,
    storeId: row.storeId,
    planId: row.planId,
    planNameSnapshot: row.planNameSnapshot,
    actorUserId: row.recordedByUserId,
    paymentStatus: row.paymentStatus,
    amountMinor: row.amountMinor,
    currency: row.currency,
    paymentReference: row.paymentRef,
    note: row.note,
    idempotencyKey: row.idempotencyKey,
    paidAt: row.paidAt ? new Date(row.paidAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.createdAt).toISOString(),
  };
}

export function serializeCommercialProfile(
  row: typeof vendorCommercialProfiles.$inferSelect | null | undefined,
) {
  if (!row) return null;
  return {
    storeId: row.storeId,
    commercialRegNumber: row.commercialRegNumber ?? '',
    taxNumber: row.taxNumber ?? '',
    nationalIdOrResidence: row.nationalIdOrResidence ?? '',
    businessAddress: row.businessAddress ?? '',
    bankIban: row.bankIban ?? '',
    extraFields: row.extraFieldsJson ?? {},
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function serializeDocument(row: typeof vendorDocuments.$inferSelect) {
  return {
    id: row.id,
    storeId: row.storeId,
    docType: row.docType,
    label: row.label,
    originalName: row.originalName,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    status: row.status,
    rejectionReason: row.rejectionReason,
    reviewedByUserId: row.reviewedByUserId,
    reviewedAt: row.reviewedAt ? new Date(row.reviewedAt).toISOString() : null,
    uploadedByUserId: row.uploadedByUserId,
    downloadUrl: `/api/vendor-documents/${row.id}`,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function serializeNotificationLog(row: typeof subscriptionNotificationLogs.$inferSelect) {
  return {
    id: row.id,
    subscriptionId: row.subscriptionId,
    storeId: row.storeId,
    vendorUserId: row.vendorUserId,
    eventType: row.eventType,
    channel: row.channel,
    status: row.status,
    title: row.title,
    body: row.body,
    threadId: row.threadId,
    messageEntryId: row.messageEntryId,
    sentAt: new Date(row.sentAt).toISOString(),
  };
}
