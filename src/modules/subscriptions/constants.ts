import type {
  RegistrationFieldMode,
  RegistrationFieldsConfig,
  SubscriptionNotificationChannels,
  SubscriptionNotificationTemplate,
} from '../../db/schema.mysql.js';

export const PLAN_KINDS = ['free', 'paid'] as const;
export type PlanKind = (typeof PLAN_KINDS)[number];

export const DURATION_UNITS = ['days', 'months', 'years'] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];

export const PLAN_ICONS = [
  'sparkles',
  'crown',
  'gem',
  'shield',
  'rocket',
  'award',
  'layers',
  'store',
] as const;
export type PlanIconKey = (typeof PLAN_ICONS)[number];
export const DEFAULT_PLAN_ICON: PlanIconKey = 'sparkles';
export const DEFAULT_PLAN_ACCENT_COLOR = '#134433';
export const ACCENT_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export const PAYMENT_METHODS = [
  'manual_bank_transfer',
  'cash',
  'pos',
  'online_gateway',
  'adjustment',
  'other',
] as const;
export type SubscriptionPaymentMethod = (typeof PAYMENT_METHODS)[number];

export const SUBSCRIPTION_STATUSES = ['active', 'trial_active', 'expired', 'suspended'] as const;
export type StoredSubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export type DerivedSubscriptionStatus =
  | StoredSubscriptionStatus
  | 'expiring_soon'
  | 'over_limit'
  | 'none';

export const REQUEST_TYPES = [
  'new',
  'free',
  'trial',
  'renewal',
  'upgrade',
  'downgrade',
  'reactivation',
] as const;
export type SubscriptionRequestType = (typeof REQUEST_TYPES)[number];

export const REQUEST_STATUSES = [
  'pending_review',
  'approved',
  'rejected',
  'cancelled',
  'completed',
] as const;
export type SubscriptionRequestStatus = (typeof REQUEST_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'not_required',
  'unpaid',
  'pending',
  'paid',
  'failed',
  'refunded',
] as const;
export type ManualPaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const DOC_TYPES = [
  'commercial_reg',
  'identity',
  'tax_certificate',
  'freelance_doc',
  'other',
] as const;
export type VendorDocType = (typeof DOC_TYPES)[number];

export const DOC_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type VendorDocStatus = (typeof DOC_STATUSES)[number];

export const FIELD_MODES = ['required', 'optional', 'not_required'] as const;

export const ALLOWED_DOC_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export const MAX_VENDOR_DOC_BYTES = 5 * 1024 * 1024;

export const DEFAULT_FIELDS_CONFIG: RegistrationFieldsConfig = {
  commercialRegNumber: 'optional',
  taxNumber: 'optional',
  nationalIdOrResidence: 'optional',
  businessAddress: 'optional',
  bankIban: 'optional',
  commercialRegDoc: 'optional',
  identityDoc: 'optional',
  city: 'optional',
  description: 'optional',
  contactChannel: 'optional',
};

export const DEFAULT_DAYS_BEFORE_EXPIRY = [14, 7, 3, 1];
export const DEFAULT_REPEAT_COOLDOWN_HOURS = 24;

export const DEFAULT_NOTIFICATION_CHANNELS: SubscriptionNotificationChannels = {
  inApp: true,
  emailReady: false,
  whatsappReady: false,
  smsReady: false,
};

export const DEFAULT_NOTIFICATION_TEMPLATES: Record<string, SubscriptionNotificationTemplate> = {
  expiring_soon: {
    title: 'تنبيه اقتراب انتهاء الاشتراك — {storeName}',
    body: 'تنبيه: سينتهي اشتراك متجرك "{storeName}" على باقة "{planName}" خلال {daysRemaining} يوم (تاريخ الانتهاء: {expiresAt}). يرجى تقديم طلب تجديد قبل انتهاء الصلاحية لتفادي إخفاء المتجر ومنتجاته تلقائياً.',
  },
  expired: {
    title: 'انتهت صلاحية اشتراك المتجر — {storeName}',
    body: 'انتهت صلاحية اشتراك متجرك "{storeName}" على باقة "{planName}". تم إخفاء المتجر ومنتجاته عن الظهور العام مؤقتاً مع الاحتفاظ الكامل بجميع بياناتك. يمكنك طلب التجديد من صفحة اشتراكي والباقات.',
  },
  suspended: {
    title: 'تم إيقاف الاشتراك مؤقتاً — {storeName}',
    body: 'تم إيقاف اشتراك متجرك "{storeName}" مؤقتاً من قبل الإدارة. السبب: {reason}. جميع منتجاتك محفوظة ولن تظهر للزوار حتى إعادة التفعيل.',
  },
  reactivated: {
    title: 'تم تفعيل اشتراك المتجر — {storeName}',
    body: 'تم تفعيل اشتراك متجرك "{storeName}" بنجاح على باقة "{planName}" (ساري حتى {expiresAt}، حد المنتجات: {maxProducts}).',
  },
  request_approved: {
    title: 'تمت الموافقة على طلب الاشتراك {refNumber}',
    body: 'تمت الموافقة على طلب الاشتراك رقم {refNumber} لمتجر "{storeName}" على باقة "{planName}". يسري الاشتراك حتى {expiresAt}.',
  },
  request_rejected: {
    title: 'تم رفض طلب الاشتراك {refNumber}',
    body: 'تم رفض طلب الاشتراك رقم {refNumber} لمتجر "{storeName}". السبب: {reason}. يمكنك مراجعة الملاحظات وتقديم طلب جديد.',
  },
  downgrade_over_limit: {
    title: 'تنبيه تجاوز حد المنتجات بعد تخفيض الباقة — {storeName}',
    body: 'تم تفعيل باقة "{planName}" بحد أقصى {maxProducts} منتج، لكن متجرك يحتوي حالياً على {usedProducts} منتج (فائض {excessCount}). جميع منتجاتك محفوظة، ولإعادة الظهور العام وإضافة منتجات جديدة يرجى حذف {excessCount} منتج أو طلب ترقية الباقة.',
  },
  document_approved: {
    title: 'تم قبول وثيقة التوثيق — {storeName}',
    body: 'تمت مراجعة وقبول وثيقة "{docLabel}" لمتجر "{storeName}" بنجاح.',
  },
  document_rejected: {
    title: 'ملاحظات على وثيقة التوثيق — {storeName}',
    body: 'تم رفض وثيقة "{docLabel}" لمتجر "{storeName}". السبب: {reason}. يرجى إعادة رفع الوثيقة من صفحة اشتراكي والباقات.',
  },
};

export function normalizeFieldMode(value: unknown, fallback: RegistrationFieldMode = 'optional'): RegistrationFieldMode {
  return value === 'required' || value === 'optional' || value === 'not_required' ? value : fallback;
}

export function normalizeFieldsConfig(raw: unknown): RegistrationFieldsConfig {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    commercialRegNumber: normalizeFieldMode(input.commercialRegNumber, DEFAULT_FIELDS_CONFIG.commercialRegNumber),
    taxNumber: normalizeFieldMode(input.taxNumber, DEFAULT_FIELDS_CONFIG.taxNumber),
    nationalIdOrResidence: normalizeFieldMode(input.nationalIdOrResidence, DEFAULT_FIELDS_CONFIG.nationalIdOrResidence),
    businessAddress: normalizeFieldMode(input.businessAddress, DEFAULT_FIELDS_CONFIG.businessAddress),
    bankIban: normalizeFieldMode(input.bankIban, DEFAULT_FIELDS_CONFIG.bankIban),
    commercialRegDoc: normalizeFieldMode(input.commercialRegDoc, DEFAULT_FIELDS_CONFIG.commercialRegDoc),
    identityDoc: normalizeFieldMode(input.identityDoc, DEFAULT_FIELDS_CONFIG.identityDoc),
    city: normalizeFieldMode(input.city, DEFAULT_FIELDS_CONFIG.city),
    description: normalizeFieldMode(input.description, DEFAULT_FIELDS_CONFIG.description),
    contactChannel: normalizeFieldMode(input.contactChannel, DEFAULT_FIELDS_CONFIG.contactChannel),
  };
}
