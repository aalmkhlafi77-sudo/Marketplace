import { eq } from 'drizzle-orm';
import {
  subscriptionNotificationSettings,
  vendorRegistrationSettings,
  type RegistrationFieldsConfig,
  type SubscriptionNotificationChannels,
  type SubscriptionNotificationTemplate,
} from '../../db/schema.mysql.js';
import type { Db } from '../../server/db.js';
import {
  DEFAULT_DAYS_BEFORE_EXPIRY,
  DEFAULT_FIELDS_CONFIG,
  DEFAULT_NOTIFICATION_CHANNELS,
  DEFAULT_NOTIFICATION_TEMPLATES,
  DEFAULT_REPEAT_COOLDOWN_HOURS,
  MAX_VENDOR_DOC_BYTES,
  normalizeFieldsConfig,
} from './constants.js';

export interface RegistrationSettingsData {
  fieldsConfig: RegistrationFieldsConfig;
  requireActiveSubscription: boolean;
  allowPublicPlanSelectionOnRegister: boolean;
  requireDocumentsBeforeStoreApproval: boolean;
  maxDocumentSizeBytes: number;
  updatedAt: string | null;
}

export interface NotificationSettingsData {
  enabled: boolean;
  daysBeforeExpiry: number[];
  repeatCooldownHours: number;
  templates: Record<string, SubscriptionNotificationTemplate>;
  channelsConfig: SubscriptionNotificationChannels;
  updatedAt: string | null;
}

export async function getRegistrationSettings(db: Db): Promise<RegistrationSettingsData> {
  const rows = await db
    .select()
    .from(vendorRegistrationSettings)
    .where(eq(vendorRegistrationSettings.id, 1))
    .limit(1);
  const row = rows[0];
  if (!row) {
    return {
      fieldsConfig: { ...DEFAULT_FIELDS_CONFIG },
      requireActiveSubscription: false,
      allowPublicPlanSelectionOnRegister: true,
      requireDocumentsBeforeStoreApproval: false,
      maxDocumentSizeBytes: MAX_VENDOR_DOC_BYTES,
      updatedAt: null,
    };
  }
  return {
    fieldsConfig: normalizeFieldsConfig(row.fieldsConfigJson),
    requireActiveSubscription: Boolean(row.requireActiveSubscription),
    allowPublicPlanSelectionOnRegister: Boolean(row.allowPublicPlanSelectionOnRegister),
    requireDocumentsBeforeStoreApproval: Boolean(row.requireDocumentsBeforeStoreApproval),
    maxDocumentSizeBytes: row.maxDocumentSizeBytes ?? MAX_VENDOR_DOC_BYTES,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

export async function upsertRegistrationSettings(
  db: Db,
  patch: Partial<{
    fieldsConfig: Partial<RegistrationFieldsConfig>;
    requireActiveSubscription: boolean;
    allowPublicPlanSelectionOnRegister: boolean;
    requireDocumentsBeforeStoreApproval: boolean;
    maxDocumentSizeBytes: number;
  }>,
  adminUserId: string,
): Promise<RegistrationSettingsData> {
  const current = await getRegistrationSettings(db);
  const nextFields = normalizeFieldsConfig({
    ...current.fieldsConfig,
    ...(patch.fieldsConfig ?? {}),
  });
  const nextValues = {
    fieldsConfigJson: nextFields,
    requireActiveSubscription: patch.requireActiveSubscription ?? current.requireActiveSubscription,
    allowPublicPlanSelectionOnRegister:
      patch.allowPublicPlanSelectionOnRegister ?? current.allowPublicPlanSelectionOnRegister,
    requireDocumentsBeforeStoreApproval:
      patch.requireDocumentsBeforeStoreApproval ?? current.requireDocumentsBeforeStoreApproval,
    maxDocumentSizeBytes: patch.maxDocumentSizeBytes ?? current.maxDocumentSizeBytes,
    updatedByUserId: adminUserId,
    updatedAt: new Date(),
  };

  await db
    .insert(vendorRegistrationSettings)
    .values({ id: 1, ...nextValues })
    .onDuplicateKeyUpdate({ set: nextValues });

  return getRegistrationSettings(db);
}

export function normalizeDaysBeforeExpiry(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [...DEFAULT_DAYS_BEFORE_EXPIRY];
  const valid = [...new Set(raw.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 90))];
  return valid.length > 0 ? valid.sort((a, b) => b - a) : [...DEFAULT_DAYS_BEFORE_EXPIRY];
}

export function normalizeTemplates(raw: unknown): Record<string, SubscriptionNotificationTemplate> {
  const merged: Record<string, SubscriptionNotificationTemplate> = {};
  for (const [key, def] of Object.entries(DEFAULT_NOTIFICATION_TEMPLATES)) {
    merged[key] = { ...def };
  }
  if (raw && typeof raw === 'object') {
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (val && typeof val === 'object') {
        const rec = val as Record<string, unknown>;
        const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : merged[key]?.title;
        const body = typeof rec.body === 'string' && rec.body.trim() ? rec.body.trim() : merged[key]?.body;
        if (title && body) merged[key] = { title, body };
      }
    }
  }
  return merged;
}

export function normalizeChannelsConfig(raw: unknown): SubscriptionNotificationChannels {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    inApp: rec.inApp === undefined ? DEFAULT_NOTIFICATION_CHANNELS.inApp : Boolean(rec.inApp),
    emailReady: rec.emailReady === undefined ? DEFAULT_NOTIFICATION_CHANNELS.emailReady : Boolean(rec.emailReady),
    whatsappReady: rec.whatsappReady === undefined ? DEFAULT_NOTIFICATION_CHANNELS.whatsappReady : Boolean(rec.whatsappReady),
    smsReady: rec.smsReady === undefined ? DEFAULT_NOTIFICATION_CHANNELS.smsReady : Boolean(rec.smsReady),
  };
}

export async function getNotificationSettings(db: Db): Promise<NotificationSettingsData> {
  const rows = await db
    .select()
    .from(subscriptionNotificationSettings)
    .where(eq(subscriptionNotificationSettings.id, 1))
    .limit(1);
  const row = rows[0];
  if (!row) {
    return {
      enabled: true,
      daysBeforeExpiry: [...DEFAULT_DAYS_BEFORE_EXPIRY],
      repeatCooldownHours: DEFAULT_REPEAT_COOLDOWN_HOURS,
      templates: normalizeTemplates(null),
      channelsConfig: { ...DEFAULT_NOTIFICATION_CHANNELS },
      updatedAt: null,
    };
  }
  return {
    enabled: Boolean(row.enabled),
    daysBeforeExpiry: normalizeDaysBeforeExpiry(row.daysBeforeExpiryJson),
    repeatCooldownHours: row.repeatCooldownHours ?? DEFAULT_REPEAT_COOLDOWN_HOURS,
    templates: normalizeTemplates(row.templatesJson),
    channelsConfig: normalizeChannelsConfig(row.channelsConfigJson),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

export async function upsertNotificationSettings(
  db: Db,
  patch: Partial<{
    enabled: boolean;
    daysBeforeExpiry: number[];
    repeatCooldownHours: number;
    templates: Record<string, SubscriptionNotificationTemplate>;
    channelsConfig: Partial<SubscriptionNotificationChannels>;
  }>,
  adminUserId: string,
): Promise<NotificationSettingsData> {
  const current = await getNotificationSettings(db);
  const nextValues = {
    enabled: patch.enabled ?? current.enabled,
    daysBeforeExpiryJson: patch.daysBeforeExpiry
      ? normalizeDaysBeforeExpiry(patch.daysBeforeExpiry)
      : current.daysBeforeExpiry,
    repeatCooldownHours: patch.repeatCooldownHours ?? current.repeatCooldownHours,
    templatesJson: patch.templates ? normalizeTemplates({ ...current.templates, ...patch.templates }) : current.templates,
    channelsConfigJson: normalizeChannelsConfig({
      ...current.channelsConfig,
      ...(patch.channelsConfig ?? {}),
    }),
    updatedByUserId: adminUserId,
    updatedAt: new Date(),
  };

  await db
    .insert(subscriptionNotificationSettings)
    .values({ id: 1, ...nextValues })
    .onDuplicateKeyUpdate({ set: nextValues });

  return getNotificationSettings(db);
}
