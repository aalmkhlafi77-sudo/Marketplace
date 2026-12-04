import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { platformVisibilitySettings, stores } from '../../db/schema.mysql.js';
import type { Db } from '../../server/db.js';
import {
  isSafeSocialUrl,
  SOCIAL_PLATFORMS,
} from '../customization/document.js';

export type VisibilityMode = 'always_public' | 'vendor_choice' | 'hidden';

export const VISIBILITY_FIELD_KEYS = [
  'name',
  'slug',
  'description',
  'logoPath',
  'coverPath',
  'city',
  'publicRegion',
  'publicAddress',
  'contactWhatsapp',
  'contactPhone',
  'contactEmail',
  'websiteUrl',
  'workingHours',
  'storeSocialLinks',
  'productCount',
  'ratingSummary',
  'joinedDate',
] as const;

export type VisibilityFieldKey = (typeof VISIBILITY_FIELD_KEYS)[number];
export type VisibilityPolicyMap = Record<VisibilityFieldKey, VisibilityMode>;
export type EffectiveVisibilityMap = Record<VisibilityFieldKey, boolean>;

export const VISIBILITY_FIELD_META: Array<{
  key: VisibilityFieldKey;
  label: string;
  group: 'identity' | 'location' | 'contact' | 'metrics';
  hint: string;
}> = [
  { key: 'name', label: 'اسم المتجر', group: 'identity', hint: 'الاسم التجاري الظاهر للزوار في الكتالوج وصفحة المتجر' },
  { key: 'slug', label: 'الرابط المختصر للمتجر', group: 'identity', hint: 'المعرّف اللاتيني المستخدم في روابط المتجر العامة' },
  { key: 'description', label: 'وصف المتجر', group: 'identity', hint: 'النبذة التعريفية التي يكتبها البائع لمتجره' },
  { key: 'logoPath', label: 'شعار المتجر', group: 'identity', hint: 'الصورة الدائرية أو الشعار الرسمي للمتجر' },
  { key: 'coverPath', label: 'صورة غلاف المتجر', group: 'identity', hint: 'البانر الخلفي في صفحة المتجر' },
  { key: 'city', label: 'المدينة', group: 'location', hint: 'اسم المدينة المرتبطة بالمتجر' },
  { key: 'publicRegion', label: 'المنطقة المعلنة', group: 'location', hint: 'المنطقة الجغرافية العامة لخدمة العملاء' },
  { key: 'publicAddress', label: 'العنوان المعلن للزوار', group: 'location', hint: 'العنوان التفصيلي الظاهر اختيارياً للجمهور (منفصل عن بيانات التسجيل الخاصة)' },
  { key: 'contactWhatsapp', label: 'رقم واتساب', group: 'contact', hint: 'قناة التواصل المباشر عبر واتساب' },
  { key: 'contactPhone', label: 'رقم الهاتف', group: 'contact', hint: 'رقم الاتصال الهاتفي المباشر' },
  { key: 'contactEmail', label: 'البريد الإلكتروني العام', group: 'contact', hint: 'بريد التواصل المعلن للعملاء' },
  { key: 'websiteUrl', label: 'الموقع الإلكتروني الخارجي', group: 'contact', hint: 'رابط المتجر أو الموقع الخارجي الآمن (HTTPS/HTTP)' },
  { key: 'workingHours', label: 'ساعات العمل', group: 'location', hint: 'أوقات الدوام والاستقبال المعلنة' },
  { key: 'storeSocialLinks', label: 'روابط التواصل الاجتماعي للمتجر', group: 'contact', hint: 'حسابات المتجر الاجتماعية الخاصة به' },
  { key: 'productCount', label: 'عدد المنتجات المنشورة', group: 'metrics', hint: 'إجمالي المنتجات النشطة المعروضة في المتجر' },
  { key: 'ratingSummary', label: 'ملخص التقييمات', group: 'metrics', hint: 'متوسط النجوم وعدد التقييمات المنشورة' },
  { key: 'joinedDate', label: 'تاريخ الانضمام', group: 'metrics', hint: 'تاريخ تسجيل المتجر في المنصة' },
];

export const DEFAULT_PLATFORM_VISIBILITY_POLICY: VisibilityPolicyMap = {
  name: 'always_public',
  slug: 'always_public',
  description: 'always_public',
  logoPath: 'always_public',
  coverPath: 'always_public',
  city: 'always_public',
  publicRegion: 'vendor_choice',
  publicAddress: 'vendor_choice',
  contactWhatsapp: 'vendor_choice',
  contactPhone: 'vendor_choice',
  contactEmail: 'vendor_choice',
  websiteUrl: 'vendor_choice',
  workingHours: 'vendor_choice',
  storeSocialLinks: 'vendor_choice',
  productCount: 'always_public',
  ratingSummary: 'always_public',
  joinedDate: 'always_public',
};

const modeSchema = z.enum(['always_public', 'vendor_choice', 'hidden']);

export const visibilityPolicyUpdateSchema = z.object({
  policy: z.record(z.string(), modeSchema),
});

export function sanitizeExternalUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500 || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export const storeSocialLinkSchema = z.object({
  platform: z.enum(SOCIAL_PLATFORMS),
  url: z
    .string()
    .trim()
    .min(5)
    .max(400)
    .refine(isSafeSocialUrl, 'يجب أن يكون الرابط بصيغة https أو http أو mailto صالحة'),
  label: z.string().trim().max(60).optional(),
});

export function normalizePolicy(raw: Record<string, string> | null | undefined): VisibilityPolicyMap {
  const out: VisibilityPolicyMap = { ...DEFAULT_PLATFORM_VISIBILITY_POLICY };
  if (!raw) return out;
  for (const key of VISIBILITY_FIELD_KEYS) {
    const val = raw[key];
    if (val === 'always_public' || val === 'vendor_choice' || val === 'hidden') {
      out[key] = val;
    }
  }
  return out;
}

export async function getVisibilityPolicy(db: Db): Promise<VisibilityPolicyMap> {
  const rows = await db
    .select()
    .from(platformVisibilitySettings)
    .where(eq(platformVisibilitySettings.id, 1))
    .limit(1);
  return normalizePolicy(rows[0]?.policyJson ?? null);
}

export async function upsertVisibilityPolicy(
  db: Db,
  incoming: Record<string, VisibilityMode>,
  actorUserId: string,
): Promise<VisibilityPolicyMap> {
  const current = await getVisibilityPolicy(db);
  const next: VisibilityPolicyMap = { ...current };
  for (const key of VISIBILITY_FIELD_KEYS) {
    const val = incoming[key];
    if (val === 'always_public' || val === 'vendor_choice' || val === 'hidden') {
      next[key] = val;
    }
  }
  const now = new Date();
  await db
    .insert(platformVisibilitySettings)
    .values({
      id: 1,
      policyJson: next,
      updatedByUserId: actorUserId,
      updatedAt: now,
    })
    .onDuplicateKeyUpdate({
      set: {
        policyJson: next,
        updatedByUserId: actorUserId,
        updatedAt: now,
      },
    });
  return next;
}

export function resolveEffectiveVisibility(
  policy: VisibilityPolicyMap,
  vendorFlags: Record<string, boolean> | null | undefined,
): EffectiveVisibilityMap {
  const effective = {} as EffectiveVisibilityMap;
  for (const key of VISIBILITY_FIELD_KEYS) {
    const mode = policy[key];
    if (mode === 'always_public') {
      effective[key] = true;
    } else if (mode === 'hidden') {
      effective[key] = false;
    } else {
      effective[key] = vendorFlags?.[key] !== false;
    }
  }
  return effective;
}

export function publicStoreFieldCondition(policy: VisibilityPolicyMap, field: VisibilityFieldKey) {
  if (policy[field] === 'always_public') return sql`TRUE`;
  if (policy[field] === 'hidden') return sql`FALSE`;
  return sql`COALESCE(JSON_UNQUOTE(JSON_EXTRACT(${stores.publicVisibilityJson}, ${`$.${field}`})), 'true') <> 'false'`;
}

export function filterChannelsByVisibility(
  channels: Array<{ type: string; value: string }>,
  effective: EffectiveVisibilityMap,
): Array<{ type: string; value: string }> {
  return channels.filter((channel) => {
    if (channel.type === 'whatsapp') return effective.contactWhatsapp;
    if (channel.type === 'phone') return effective.contactPhone;
    if (channel.type === 'email') return effective.contactEmail;
    if (channel.type === 'url') {
      return effective.websiteUrl && Boolean(sanitizeExternalUrl(channel.value));
    }
    return false;
  });
}

export function sanitizeStoreSocialLinks(
  rawLinks: Array<{ platform: string; url: string; label?: string }> | null | undefined,
): Array<{ platform: string; url: string; label?: string }> {
  if (!Array.isArray(rawLinks)) return [];
  const clean: Array<{ platform: string; url: string; label?: string }> = [];
  for (const item of rawLinks) {
    if (!item || typeof item.url !== 'string' || typeof item.platform !== 'string') continue;
    if (!isSafeSocialUrl(item.url)) continue;
    clean.push({
      platform: item.platform,
      url: item.url.trim(),
      ...(item.label?.trim() ? { label: item.label.trim().slice(0, 60) } : {}),
    });
  }
  return clean;
}

export function applyPublicStoreVisibility(params: {
  store: typeof stores.$inferSelect;
  city: { name: string; slug: string } | null;
  productCount: number;
  ratingAvg: number | null;
  ratingCount: number;
  policy: VisibilityPolicyMap;
}) {
  const { store, city, productCount, ratingAvg, ratingCount, policy } = params;
  const effective = resolveEffectiveVisibility(policy, store.publicVisibilityJson);

  const out: Record<string, unknown> = {
    id: store.id,
    status: store.status,
  };

  if (effective.name) out.name = store.name;
  if (effective.slug) out.slug = store.slug;
  if (effective.description) out.description = store.description;
  if (effective.logoPath) out.logoPath = store.logoPath ?? null;
  if (effective.coverPath) out.coverPath = store.coverPath ?? null;
  if (effective.city) out.city = city ? { name: city.name, slug: city.slug } : null;
  if (effective.publicRegion && store.publicRegion) out.publicRegion = store.publicRegion;
  if (effective.publicAddress && store.publicAddress) out.publicAddress = store.publicAddress;

  const safeWebsite = sanitizeExternalUrl(store.websiteUrl);
  if (effective.websiteUrl && safeWebsite) {
    out.websiteUrl = safeWebsite;
  }

  if (effective.workingHours && store.workingHours) {
    out.workingHours = store.workingHours;
  }

  if (effective.storeSocialLinks) {
    out.storeSocialLinks = sanitizeStoreSocialLinks(store.storeSocialLinksJson);
  }

  out.contactChannels = filterChannelsByVisibility(store.contactChannels ?? [], effective);

  if (effective.productCount) {
    out.productCount = productCount;
  }

  if (effective.ratingSummary) {
    out.ratingAvg = ratingAvg;
    out.ratingCount = ratingCount;
  }

  if (effective.joinedDate) {
    out.createdAt =
      store.createdAt instanceof Date
        ? store.createdAt.toISOString()
        : String(store.createdAt);
  }

  return out;
}
