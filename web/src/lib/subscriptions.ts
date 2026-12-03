import { formatMinor, formatNumber } from './catalog';

export type PlanKind = 'free' | 'paid';
export type DurationUnit = 'days' | 'months' | 'years';
export type FieldMode = 'required' | 'optional' | 'not_required';
export type DerivedSubscriptionStatus =
  | 'active'
  | 'trial_active'
  | 'expiring_soon'
  | 'expired'
  | 'suspended'
  | 'over_limit'
  | 'none';

export type ManualPaymentStatus =
  | 'not_required'
  | 'unpaid'
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refunded';

export type SubscriptionPaymentMethod =
  | 'manual_bank_transfer'
  | 'cash'
  | 'pos'
  | 'online_gateway'
  | 'adjustment'
  | 'other';

export const PLAN_ICON_OPTIONS = [
  { key: 'sparkles', label: 'شرارة / مميز' },
  { key: 'crown', label: 'تاج / احترافي' },
  { key: 'gem', label: 'جوهرة / متقدم' },
  { key: 'shield', label: 'درع / موثوق' },
  { key: 'rocket', label: 'صاروخ / نمو' },
  { key: 'award', label: 'وسام / النخبة' },
  { key: 'layers', label: 'طبقات / شامل' },
  { key: 'store', label: 'متجر / أساسي' },
] as const;

export type PlanIconKey = (typeof PLAN_ICON_OPTIONS)[number]['key'];
export const DEFAULT_PLAN_ICON: PlanIconKey = 'sparkles';
export const DEFAULT_PLAN_ACCENT_COLOR = '#134433';
export const ACCENT_COLOR_PRESETS = [
  '#134433',
  '#1E5B45',
  '#9A6B2F',
  '#1D4ED8',
  '#6D28D9',
  '#B45309',
  '#0F766E',
  '#9F1239',
] as const;

export type SubscriptionPlanDto = {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  icon: PlanIconKey | string;
  accentColor: string;
  planKind: PlanKind;
  priceMinor: number;
  currency: string;
  durationValue: number;
  durationUnit: DurationUnit;
  trialDays: number;
  maxProducts: number;
  features: string[];
  termsText: string;
  sortOrder: number;
  isActive: boolean;
  allowNewSignups: boolean;
  isPublic: boolean;
  isFeatured: boolean;
  isArchived: boolean;
  subscribersCount?: number;
  createdAt: string;
  updatedAt: string;
};

export type SubscriptionDto = {
  id: string;
  storeId: string;
  planId: string;
  status: string;
  effectiveStatus: DerivedSubscriptionStatus;
  planNameSnapshot: string;
  planKindSnapshot: PlanKind;
  priceMinorSnapshot: number;
  currencySnapshot: string;
  durationValueSnapshot: number;
  durationUnitSnapshot: DurationUnit;
  maxProductsSnapshot: number;
  featuresSnapshot: string[];
  termsSnapshot: string;
  startsAt: string;
  expiresAt: string;
  daysRemaining: number;
  isFreePlan: boolean;
  isTrial: boolean;
  trialConsumedAt: string | null;
  freePlanActivatedCount: number;
  isOverLimitBlocked: boolean;
  excessProductsCount: number;
  manualPaymentStatus: ManualPaymentStatus;
  manualPaymentRef: string | null;
  paidAmountMinor: number | null;
  adminNote: string | null;
  suspensionReason: string | null;
  suspendedAt: string | null;
  lastRequestId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SubscriptionRequestDto = {
  id: string;
  refNumber: string;
  storeId: string;
  requestedByUserId: string;
  currentSubscriptionId: string | null;
  currentPlanId: string | null;
  targetPlanId: string;
  requestType: 'new' | 'free' | 'trial' | 'renewal' | 'upgrade' | 'downgrade' | 'reactivation';
  requestStatus: 'pending_review' | 'approved' | 'rejected' | 'cancelled' | 'completed';
  paymentStatus: ManualPaymentStatus;
  amountMinor: number;
  currency: string;
  paymentReference: string | null;
  durationValueSnapshot: number;
  durationUnitSnapshot: DurationUnit;
  maxProductsSnapshot: number;
  planNameSnapshot: string;
  planKindSnapshot?: PlanKind;
  featuresSnapshot?: string[];
  termsSnapshot?: string;
  trialDaysSnapshot?: number;
  vendorNotes: string | null;
  rejectionReason: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  effectiveStartsAt: string | null;
  effectiveExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SubscriptionHistoryDto = {
  id: string;
  subscriptionId: string | null;
  requestId: string | null;
  storeId: string;
  storeName?: string;
  storeSlug?: string;
  actorUserId: string | null;
  eventType: string;
  previousStatus: string | null;
  newStatus: string | null;
  previousPlanId: string | null;
  newPlanId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
};

export type SubscriptionPaymentDto = {
  id: string;
  subscriptionId: string | null;
  requestId: string | null;
  storeId: string;
  planId: string | null;
  planNameSnapshot: string;
  actorUserId: string | null;
  paymentStatus: ManualPaymentStatus;
  amountMinor: number;
  currency: string;
  paymentReference: string | null;
  note: string | null;
  idempotencyKey: string;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  storeName?: string;
  storeSlug?: string;
  cityName?: string | null;
  planName?: string;
};

export type CurrencyTotals = Record<string, number>;

export type RevenueSummaryDto = {
  confirmedByCurrency: CurrencyTotals;
  pendingByCurrency: CurrencyTotals;
  unpaidByCurrency: CurrencyTotals;
  refundedByCurrency: CurrencyTotals;
  paidTransactionsCount: number;
  totalTransactionsCount: number;
};

export type AdminReportsDto = {
  currency: string;
  revenue: RevenueSummaryDto;
  byStatus: Record<string, number>;
  byRequestType: Record<string, number>;
  byPlan: Array<{
    planId: string;
    planName: string;
    planKind: string;
    subscriptionsCount: number;
    confirmedByCurrency: CurrencyTotals;
  }>;
  byCity: Array<{
    cityId: string | null;
    cityName: string;
    subscriptionsCount: number;
    confirmedByCurrency: CurrencyTotals;
  }>;
};

export type CommercialProfileDto = {
  storeId: string;
  commercialRegNumber: string;
  taxNumber: string;
  nationalIdOrResidence: string;
  businessAddress: string;
  bankIban: string;
  updatedAt: string;
};

export type VendorDocumentDto = {
  id: string;
  storeId: string;
  docType: 'commercial_reg' | 'identity' | 'tax_certificate' | 'freelance_doc' | 'other';
  label: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  reviewedAt: string | null;
  downloadUrl: string;
  createdAt: string;
};

export type NotificationLogDto = {
  id: string;
  subscriptionId: string | null;
  storeId: string;
  eventType: string;
  channel: string;
  status: string;
  title: string;
  body: string;
  threadId: string | null;
  sentAt: string;
};

export type RegistrationFieldsConfig = {
  commercialRegNumber: FieldMode;
  taxNumber: FieldMode;
  nationalIdOrResidence: FieldMode;
  businessAddress: FieldMode;
  bankIban: FieldMode;
  commercialRegDoc: FieldMode;
  identityDoc: FieldMode;
  city: FieldMode;
  description: FieldMode;
  contactChannel: FieldMode;
};

export type RegistrationSettingsDto = {
  fieldsConfig: RegistrationFieldsConfig;
  requireActiveSubscription: boolean;
  allowPublicPlanSelectionOnRegister: boolean;
  requireDocumentsBeforeStoreApproval: boolean;
  maxDocumentSizeBytes: number;
};

export type NotificationSettingsDto = {
  enabled: boolean;
  daysBeforeExpiry: number[];
  repeatCooldownHours: number;
  templates: Record<string, { title: string; body: string }>;
  channelsConfig: {
    inApp: boolean;
    emailReady: boolean;
    whatsappReady: boolean;
    smsReady: boolean;
  };
};

export type StoreEntitlementSummary = {
  effectiveStatus: DerivedSubscriptionStatus;
  rawStatus: string | null;
  subscriptionModuleActive: boolean;
  requireActiveSubscription: boolean;
  hasSubscription: boolean;
  isExpiringSoon: boolean;
  isExpired: boolean;
  isSuspended: boolean;
  isOverLimitBlocked: boolean;
  daysRemaining: number | null;
  quota: { countedProducts: number; archivedProducts: number; totalProducts: number };
  maxProducts: number | null;
  remainingProducts: number | null;
  excessProductsCount: number;
  canBePublic: boolean;
  canMutateCatalog: boolean;
  canCreateProducts: boolean;
  canDeleteProducts: boolean;
  blockCode: string | null;
  blockReason: string | null;
  trialEligible?: boolean;
};

export const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  active: 'نشط',
  trial_active: 'تجريبي نشط',
  expiring_soon: 'قرب الانتهاء',
  expired: 'منتهي الصلاحية',
  suspended: 'موقوف من الإدارة',
  over_limit: 'متجاوز للحد',
  none: 'دون اشتراك',
};

export const REQUEST_TYPE_LABELS: Record<string, string> = {
  new: 'اشتراك جديد',
  free: 'باقة مجانية',
  trial: 'تجربة مجانية',
  renewal: 'تجديد الاشتراك',
  upgrade: 'ترقية الباقة',
  downgrade: 'تخفيض الباقة',
  reactivation: 'إعادة تفعيل',
};

export const REQUEST_STATUS_LABELS: Record<string, string> = {
  pending_review: 'قيد المراجعة',
  approved: 'معتمد',
  rejected: 'مرفوض',
  cancelled: 'ملغي',
  completed: 'مكتمل',
};

export const PAYMENT_STATUS_LABELS: Record<ManualPaymentStatus, string> = {
  not_required: 'غير مطلوب (مجاني / تجريبي)',
  unpaid: 'غير مدفوع',
  pending: 'بانتظار التحصيل / المراجعة',
  paid: 'مدفوع ومؤكد',
  failed: 'فشل السداد',
  refunded: 'مسترد',
};

export const PAYMENT_METHOD_LABELS: Record<SubscriptionPaymentMethod, string> = {
  manual_bank_transfer: 'تحويل بنكي',
  cash: 'نقدي',
  pos: 'نقطة بيع',
  online_gateway: 'بوابة إلكترونية',
  adjustment: 'تسوية إدارية',
  other: 'أخرى',
};

export const DOC_TYPE_LABELS: Record<string, string> = {
  commercial_reg: 'السجل التجاري',
  identity: 'الهوية الوطنية / الإقامة',
  tax_certificate: 'الشهادة الضريبية',
  freelance_doc: 'وثيقة العمل الحر',
  other: 'وثيقة إضافية',
};

export const DOC_STATUS_LABELS: Record<string, string> = {
  pending: 'بانتظار المراجعة',
  approved: 'معتمدة',
  rejected: 'مرفوضة',
};

export const DURATION_UNIT_LABELS: Record<DurationUnit, string> = {
  days: 'يوم',
  months: 'شهر',
  years: 'سنة',
};

export const HISTORY_EVENT_LABELS: Record<string, string> = {
  request_submitted: 'تقديم طلب اشتراك',
  request_cancelled: 'إلغاء طلب اشتراك',
  request_approved: 'اعتماد طلب اشتراك',
  request_rejected: 'رفض طلب اشتراك',
  admin_assigned: 'تعيين باقة من الإدارة',
  admin_subscription_created: 'تعيين اشتراك من الإدارة',
  suspended: 'إيقاف اشتراك',
  reactivated: 'إعادة تفعيل / تمديد اشتراك',
  expired: 'انتهاء صلاحية الاشتراك',
  over_limit_detected: 'تجاوز حد المنتجات بعد التخفيض',
  over_limit_cleared: 'عودة الالتزام بحد المنتجات',
  manual_payment_updated: 'تحديث التحصيل اليدوي',
  request_payment_updated: 'تحديث دفع الطلب',
};

export const FIELD_LABEL_MAP: Record<keyof RegistrationFieldsConfig, string> = {
  commercialRegNumber: 'رقم السجل التجاري / العمل الحر',
  taxNumber: 'الرقم الضريبي',
  nationalIdOrResidence: 'رقم الهوية الوطنية أو الإقامة',
  businessAddress: 'عنوان النشاط التجاري',
  bankIban: 'رقم الآيبان البنكي (IBAN)',
  commercialRegDoc: 'ملف السجل التجاري (تنويه توثيق)',
  identityDoc: 'ملف إثبات الهوية (تنويه توثيق)',
  city: 'المدينة',
  description: 'نبذة عن المتجر',
  contactChannel: 'قناة التواصل العامة',
};

export function normalizeHexAccent(value: string | null | undefined): string {
  if (!value) return DEFAULT_PLAN_ACCENT_COLOR;
  const trimmed = value.trim();
  return /^#[0-9A-Fa-f]{6}$/.test(trimmed) ? trimmed : DEFAULT_PLAN_ACCENT_COLOR;
}

export function createIdempotencyKey(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'pay';
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${safePrefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${safePrefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Formats multi-currency totals separately without ever summing values across currencies.
 */
export function formatCurrencyTotalsList(
  totals: CurrencyTotals | undefined | null,
  fallbackCurrency = 'SAR',
): Array<{ currency: string; amountMinor: number; formatted: string }> {
  if (!totals) {
    return [
      {
        currency: fallbackCurrency.toUpperCase(),
        amountMinor: 0,
        formatted: formatMinor(0, fallbackCurrency),
      },
    ];
  }
  const entries = Object.entries(totals)
    .filter(([, amount]) => Number.isFinite(amount) && amount > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) {
    return [
      {
        currency: fallbackCurrency.toUpperCase(),
        amountMinor: 0,
        formatted: formatMinor(0, fallbackCurrency),
      },
    ];
  }
  return entries.map(([currency, amountMinor]) => ({
    currency,
    amountMinor,
    formatted: formatMinor(amountMinor, currency),
  }));
}

export function formatPlanPrice(planKind: PlanKind, priceMinor: number, currency: string): string {
  if (planKind === 'free' || priceMinor === 0) return 'مجانية';
  return formatMinor(priceMinor, currency);
}

export function formatPlanDuration(value: number, unit: DurationUnit): string {
  return `${formatNumber(value)} ${DURATION_UNIT_LABELS[unit] ?? unit}`;
}

export function formatDateAr(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${formatNumber(bytes)} بايت`;
  if (bytes < 1024 * 1024) return `${formatNumber(Math.round(bytes / 102.4) / 10)} ك.ب`;
  return `${formatNumber(Math.round((bytes / (1024 * 1024)) * 10) / 10)} م.ب`;
}
