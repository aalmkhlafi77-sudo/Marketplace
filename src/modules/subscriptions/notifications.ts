import { createHash, randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  stores,
  subscriptionNotificationLogs,
  vendorSubscriptions,
} from '../../db/schema.mysql.js';
import type { Db } from '../../server/db.js';
import { isUniqueViolation, withSnapshotRetry } from '../../server/mysql-errors.js';
import {
  resolveSystemNotificationSenderTx,
  sendSystemThreadMessageTx,
} from '../messaging/system-messages.js';
import { DEFAULT_NOTIFICATION_TEMPLATES } from './constants.js';
import { evaluateStoreEntitlement } from './lifecycle.js';
import { getNotificationSettings } from './settings.js';

function interpolateTemplate(
  template: string,
  vars: Record<string, string | number | undefined | null>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, key: string) => {
    const value = vars[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

export interface DispatchSubscriptionNotificationInput {
  storeId: string;
  subscriptionId?: string | null;
  eventType:
    | 'expiring_soon'
    | 'expired'
    | 'suspended'
    | 'reactivated'
    | 'request_approved'
    | 'request_rejected'
    | 'downgrade_over_limit'
    | 'document_approved'
    | 'document_rejected';
  dedupeKey: string;
  actorUserId?: string | null;
  respectCooldown?: boolean;
  variables?: Record<string, string | number | undefined | null>;
}

export interface DispatchResult {
  sent: boolean;
  skippedReason?: string;
  logId?: string;
  threadId?: string | null;
  messageEntryId?: string | null;
}

export async function notifyPostCommit(db: Db, input: DispatchSubscriptionNotificationInput): Promise<void> {
  try {
    await dispatchSubscriptionNotification(db, input);
  } catch {
    console.error('[subscriptions] post-commit notification dispatch failed', {
      storeId: input.storeId,
      eventType: input.eventType,
    });
  }
}

/**
 * Dispatches subscription notifications atomically through the existing `vendor_admin`
 * messaging threads & `message_notifications` table inside one DB transaction so notification logs
 * never record `'sent'` without a matching committed message entry.
 */
export async function dispatchSubscriptionNotification(
  db: Db,
  input: DispatchSubscriptionNotificationInput,
): Promise<DispatchResult> {
  const settings = await getNotificationSettings(db);
  if (!settings.enabled) {
    return { sent: false, skippedReason: 'NOTIFICATIONS_DISABLED' };
  }

  let failedDelivery: typeof subscriptionNotificationLogs.$inferInsert | undefined;

  try {
    return await withSnapshotRetry(() => db.transaction(async (tx) => {
      const [store] = await tx
        .select({ id: stores.id, name: stores.name, ownerUserId: stores.ownerUserId })
        .from(stores)
        .where(eq(stores.id, input.storeId))
        .for('update')
        .limit(1);
      if (!store) return { sent: false, skippedReason: 'STORE_NOT_FOUND' };

      const [existing] = await tx
        .select()
        .from(subscriptionNotificationLogs)
        .where(eq(subscriptionNotificationLogs.dedupeKey, input.dedupeKey))
        .for('update')
        .limit(1);
      if (existing && existing.status !== 'failed') {
        return { sent: false, skippedReason: 'DEDUPED' };
      }
      if (existing && (existing.storeId !== store.id || existing.eventType !== input.eventType)) {
        return { sent: false, skippedReason: 'DEDUPED' };
      }

      if (input.respectCooldown) {
        const recentLogs = await tx
          .select({ sentAt: subscriptionNotificationLogs.sentAt })
          .from(subscriptionNotificationLogs)
          .where(
            and(
              eq(subscriptionNotificationLogs.storeId, input.storeId),
              eq(subscriptionNotificationLogs.eventType, input.eventType),
              eq(subscriptionNotificationLogs.status, 'sent'),
            ),
          )
          .orderBy(desc(subscriptionNotificationLogs.sentAt))
          .limit(1);
        const latest = recentLogs[0];
        if (latest) {
          const cooldownMs = settings.repeatCooldownHours * 60 * 60 * 1000;
          if (Date.now() - new Date(latest.sentAt).getTime() < cooldownMs) {
            return { sent: false, skippedReason: 'COOLDOWN_ACTIVE' };
          }
        }
      }

      const tpl = settings.templates[input.eventType] ?? DEFAULT_NOTIFICATION_TEMPLATES[input.eventType as keyof typeof DEFAULT_NOTIFICATION_TEMPLATES];
      const vars = {
        storeName: store.name,
        ...(input.variables ?? {}),
      };
      const title = existing?.title ?? interpolateTemplate(tpl?.title ?? input.eventType, vars).slice(0, 255);
      const body = existing?.body ?? interpolateTemplate(tpl?.body ?? title, vars);
      const fullMessageBody = `${title}\n${body}`;

      const now = new Date();
      const logId = existing?.id ?? randomUUID();
      failedDelivery = {
        id: logId,
        subscriptionId: input.subscriptionId ?? null,
        storeId: store.id,
        vendorUserId: store.ownerUserId,
        eventType: input.eventType,
        dedupeKey: input.dedupeKey,
        channel: 'in_app',
        status: 'failed',
        title,
        body,
        sentAt: now,
      };
      let threadId: string | null = null;
      let messageEntryId: string | null = null;
      let logStatus: 'sent' | 'skipped' | 'failed' = 'skipped';

      if (!settings.channelsConfig.inApp && existing) {
        return { sent: false, skippedReason: 'CHANNEL_DISABLED' };
      }
      if (settings.channelsConfig.inApp) {
        const senderUserId = await resolveSystemNotificationSenderTx(
          tx,
          input.actorUserId,
          store.ownerUserId,
        );
        if (!senderUserId) {
          logStatus = 'failed';
        } else {
          const idempotencyKey = `sub-notif:${createHash('sha256').update(input.dedupeKey).digest('hex').slice(0, 48)}`;
          const delivered = await sendSystemThreadMessageTx(tx, {
            storeId: store.id,
            vendorUserId: store.ownerUserId,
            senderUserId,
            body: fullMessageBody,
            idempotencyKey,
            now,
          });
          threadId = delivered.threadId;
          messageEntryId = delivered.entryId;
          logStatus = 'sent';
        }
      }

      const delivery = { status: logStatus, threadId, messageEntryId, sentAt: now };
      if (existing) {
        await tx.update(subscriptionNotificationLogs).set(delivery).where(eq(subscriptionNotificationLogs.id, existing.id));
      } else {
        await tx.insert(subscriptionNotificationLogs).values({ ...failedDelivery, ...delivery });
      }

      return {
        sent: logStatus === 'sent',
        ...(logStatus !== 'sent' ? { skippedReason: logStatus === 'failed' ? 'NO_SENDER_AVAILABLE' : 'CHANNEL_DISABLED' } : {}),
        logId,
        threadId,
        messageEntryId,
      };
    }));
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { sent: false, skippedReason: 'DEDUPED' };
    }
    if (failedDelivery) {
      // The message transaction rolled back. Retain one retryable row under
      // the original key, leaving any concurrently committed delivery intact.
      await db.insert(subscriptionNotificationLogs).values(failedDelivery)
        .onDuplicateKeyUpdate({ set: { id: sql`${subscriptionNotificationLogs.id}` } });
    }
    throw err;
  }
}

/**
 * Evaluates all active/trial subscriptions and emits idempotent expiry warnings
 * (`daysBeforeExpiry`) and expiration transitions + alerts.
 */
export async function sweepSubscriptionExpiryNotifications(
  db: Db,
  options?: { actorUserId?: string | null; now?: Date },
): Promise<{
  checked: number;
  transitionedExpired: number;
  warningsSent: number;
  expiredAlertsSent: number;
}> {
  const now = options?.now ?? new Date();
  const settings = await getNotificationSettings(db);
  const subs = await db
    .select()
    .from(vendorSubscriptions)
    .where(inArray(vendorSubscriptions.status, ['active', 'trial_active', 'expired']));

  let transitionedExpired = 0;
  let warningsSent = 0;
  let expiredAlertsSent = 0;

  for (const sub of subs) {
    const beforeStatus = sub.status;
    const entitlement = await evaluateStoreEntitlement(db, sub.storeId, {
      now,
      syncExpired: true,
      actorUserId: options?.actorUserId ?? null,
    });

    if (beforeStatus !== 'expired' && entitlement.isExpired) {
      transitionedExpired += 1;
    }

    if (!settings.enabled) continue;

    if (entitlement.isExpired) {
      const expiresIso = new Date(sub.expiresAt).toISOString().slice(0, 10);
      const res = await dispatchSubscriptionNotification(db, {
        storeId: sub.storeId,
        subscriptionId: sub.id,
        eventType: 'expired',
        dedupeKey: `expired:${sub.id}:${expiresIso}`,
        actorUserId: options?.actorUserId ?? null,
        variables: {
          planName: sub.planNameSnapshot,
          expiresAt: expiresIso,
        },
      });
      if (res.sent) expiredAlertsSent += 1;
      continue;
    }

    if (
      (entitlement.rawStatus === 'active' || entitlement.rawStatus === 'trial_active') &&
      entitlement.daysRemaining !== null
    ) {
      const matchingBuckets = settings.daysBeforeExpiry
        .filter((days) => entitlement.daysRemaining! <= days)
        .sort((a, b) => a - b);
      const bucket = matchingBuckets[0];
      if (bucket !== undefined) {
        const expiresIso = new Date(sub.expiresAt).toISOString().slice(0, 10);
        const res = await dispatchSubscriptionNotification(db, {
          storeId: sub.storeId,
          subscriptionId: sub.id,
          eventType: 'expiring_soon',
          dedupeKey: `warn:${sub.id}:${expiresIso}:d${bucket}`,
          actorUserId: options?.actorUserId ?? null,
          respectCooldown: true,
          variables: {
            planName: sub.planNameSnapshot,
            daysRemaining: entitlement.daysRemaining,
            expiresAt: expiresIso,
          },
        });
        if (res.sent) warningsSent += 1;
      }
    }
  }

  return {
    checked: subs.length,
    transitionedExpired,
    warningsSent,
    expiredAlertsSent,
  };
}
