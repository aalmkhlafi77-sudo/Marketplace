import { randomUUID } from 'node:crypto';
import { and, count, eq, inArray, ne } from 'drizzle-orm';
import {
  products,
  stores,
  subscriptionHistory,
  subscriptionPlans,
  vendorSubscriptions,
} from '../../db/schema.mysql.js';
import type { Db } from '../../server/db.js';
import { conflict } from '../../shared/errors.js';
import type { DerivedSubscriptionStatus, DurationUnit } from './constants.js';
import { getNotificationSettings, getRegistrationSettings } from './settings.js';

export type DbOrTx = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;

export interface StoreProductQuotaCount {
  countedProducts: number;
  archivedProducts: number;
  totalProducts: number;
}

export interface StoreEntitlement {
  storeId: string;
  subscriptionModuleActive: boolean;
  requireActiveSubscription: boolean;
  hasSubscription: boolean;
  subscription: typeof vendorSubscriptions.$inferSelect | null;
  effectiveStatus: DerivedSubscriptionStatus;
  rawStatus: string | null;
  isExpiringSoon: boolean;
  isExpired: boolean;
  isSuspended: boolean;
  isOverLimitBlocked: boolean;
  daysRemaining: number | null;
  quota: StoreProductQuotaCount;
  maxProducts: number | null;
  remainingProducts: number | null;
  excessProductsCount: number;
  canBePublic: boolean;
  canMutateCatalog: boolean;
  canCreateProducts: boolean;
  canDeleteProducts: boolean;
  blockCode: string | null;
  blockReason: string | null;
}

function getAffectedRows(result: unknown): number {
  if (Array.isArray(result) && result[0] && typeof result[0] === 'object' && 'affectedRows' in result[0]) {
    return Number((result[0] as { affectedRows?: number }).affectedRows ?? 0);
  }
  if (result && typeof result === 'object' && 'affectedRows' in result) {
    return Number((result as { affectedRows?: number }).affectedRows ?? 0);
  }
  return 0;
}

/**
 * Adds duration cleanly in UTC while clamping calendar month-end / leap-day boundaries.
 */
export function computeExpiryDate(
  startsAt: Date,
  durationValue: number,
  durationUnit: DurationUnit,
): Date {
  const result = new Date(startsAt.getTime());
  if (durationUnit === 'days') {
    result.setUTCDate(result.getUTCDate() + durationValue);
    return result;
  }
  if (durationUnit === 'months') {
    const startDay = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + durationValue);
    const maxDayInMonth = new Date(
      Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
    ).getUTCDate();
    result.setUTCDate(Math.min(startDay, maxDayInMonth));
    return result;
  }
  const startMonth = result.getUTCMonth();
  const startDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCFullYear(result.getUTCFullYear() + durationValue);
  result.setUTCMonth(startMonth);
  const maxDayInMonth = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(startDay, maxDayInMonth));
  return result;
}

/**
 * Immutable product quota rule:
 * 1 simple product = 1; 1 variable product = 1 regardless of how many variants it has.
 * Archived products do not consume active plan quota; all non-archived rows count.
 */
export async function countStoreProducts(
  dbOrTx: DbOrTx,
  storeId: string,
): Promise<StoreProductQuotaCount> {
  const rows = await dbOrTx
    .select({ editorialStatus: products.editorialStatus })
    .from(products)
    .where(eq(products.storeId, storeId));
  let countedProducts = 0;
  let archivedProducts = 0;
  for (const row of rows) {
    if (row.editorialStatus === 'archived') {
      archivedProducts += 1;
    } else {
      countedProducts += 1;
    }
  }
  return {
    countedProducts,
    archivedProducts,
    totalProducts: rows.length,
  };
}

export function deriveWarningThresholdDays(daysBeforeExpiry: number[]): number {
  if (!daysBeforeExpiry.length) return 0;
  return Math.max(0, ...daysBeforeExpiry);
}

/**
 * Computes authoritative subscription entitlement and atomically synchronizes
 * lapsed active/trial_active rows -> `expired` and over-limit clears inside a single
 * locked transaction so concurrent requests cannot emit duplicate history records.
 */
export async function evaluateStoreEntitlement(
  db: Db,
  storeId: string,
  options?: { now?: Date; syncExpired?: boolean; actorUserId?: string | null },
): Promise<StoreEntitlement> {
  const now = options?.now ?? new Date();
  const [regSettings, notifSettings, initialSubRows, initialQuota, activePlans] = await Promise.all([
    getRegistrationSettings(db),
    getNotificationSettings(db),
    db
      .select()
      .from(vendorSubscriptions)
      .where(eq(vendorSubscriptions.storeId, storeId))
      .limit(1),
    countStoreProducts(db, storeId),
    db
      .select({ id: subscriptionPlans.id })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isArchived, false))
      .limit(1),
  ]);

  let sub = initialSubRows[0] ?? null;
  let quota = initialQuota;
  const subscriptionModuleActive = activePlans.length > 0 || Boolean(sub) || regSettings.requireActiveSubscription;

  if (!sub) {
    const mustRequire = regSettings.requireActiveSubscription;
    return {
      storeId,
      subscriptionModuleActive,
      requireActiveSubscription: regSettings.requireActiveSubscription,
      hasSubscription: false,
      subscription: null,
      effectiveStatus: 'none',
      rawStatus: null,
      isExpiringSoon: false,
      isExpired: false,
      isSuspended: false,
      isOverLimitBlocked: false,
      daysRemaining: null,
      quota,
      maxProducts: null,
      remainingProducts: null,
      excessProductsCount: 0,
      canBePublic: !mustRequire,
      canMutateCatalog: !mustRequire,
      canCreateProducts: !mustRequire,
      canDeleteProducts: true,
      blockCode: mustRequire ? 'SUBSCRIPTION_REQUIRED' : null,
      blockReason: mustRequire
        ? 'يتطلب هذا المتجر اشتراكاً مفعلاً للظهور العام وإدارة المنتجات.'
        : null,
    };
  }

  const initialExpiresMs = new Date(sub.expiresAt).getTime();
  const initialTimeExpired = initialExpiresMs <= now.getTime();
  const initialExcess = Math.max(0, quota.countedProducts - Math.max(0, sub.maxProductsSnapshot));
  const needsExpirySync =
    options?.syncExpired !== false &&
    (sub.status === 'active' || sub.status === 'trial_active') &&
    initialTimeExpired;
  const needsOverLimitSync =
    options?.syncExpired !== false &&
    ((sub.isOverLimitBlocked && initialExcess === 0) ||
      (sub.isOverLimitBlocked && sub.excessProductsCount !== initialExcess));

  if (needsExpirySync || needsOverLimitSync) {
    const synced = await db.transaction(async (tx) => {
      // Lock store row first to preserve canonical lock hierarchy across all modules
      await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
      const lockedSubRows = await tx
        .select()
        .from(vendorSubscriptions)
        .where(eq(vendorSubscriptions.storeId, storeId))
        .for('update')
        .limit(1);
      let lockedSub = lockedSubRows[0] ?? null;
      if (!lockedSub) return { sub: null, quota: await countStoreProducts(tx, storeId) };

      const txQuota = await countStoreProducts(tx, storeId);
      const lockedExpiresMs = new Date(lockedSub.expiresAt).getTime();
      const lockedTimeExpired = lockedExpiresMs <= now.getTime();

      if ((lockedSub.status === 'active' || lockedSub.status === 'trial_active') && lockedTimeExpired) {
        const prevStatus = lockedSub.status;
        const updateRes = await tx
          .update(vendorSubscriptions)
          .set({ status: 'expired', updatedAt: now })
          .where(
            and(
              eq(vendorSubscriptions.id, lockedSub.id),
              inArray(vendorSubscriptions.status, ['active', 'trial_active']),
            ),
          );
        if (getAffectedRows(updateRes) > 0) {
          await tx.insert(subscriptionHistory).values({
            id: randomUUID(),
            subscriptionId: lockedSub.id,
            storeId,
            actorUserId: options?.actorUserId ?? null,
            eventType: 'expired',
            previousStatus: prevStatus,
            newStatus: 'expired',
            previousPlanId: lockedSub.planId,
            newPlanId: lockedSub.planId,
            detailsJson: {
              expiredAt: new Date(lockedSub.expiresAt).toISOString(),
              detectedAt: now.toISOString(),
            },
            createdAt: now,
          });
          lockedSub = { ...lockedSub, status: 'expired', updatedAt: now };
        }
      }

      const txExcess = Math.max(0, txQuota.countedProducts - Math.max(0, lockedSub.maxProductsSnapshot));
      if (lockedSub.isOverLimitBlocked && txExcess === 0) {
        const clearRes = await tx
          .update(vendorSubscriptions)
          .set({
            isOverLimitBlocked: false,
            excessProductsCount: 0,
            updatedAt: now,
          })
          .where(
            and(
              eq(vendorSubscriptions.id, lockedSub.id),
              eq(vendorSubscriptions.isOverLimitBlocked, true),
            ),
          );
        if (getAffectedRows(clearRes) > 0) {
          await tx.insert(subscriptionHistory).values({
            id: randomUUID(),
            subscriptionId: lockedSub.id,
            storeId,
            actorUserId: options?.actorUserId ?? null,
            eventType: 'over_limit_cleared',
            previousStatus: lockedSub.status,
            newStatus: lockedSub.status,
            previousPlanId: lockedSub.planId,
            newPlanId: lockedSub.planId,
            detailsJson: {
              countedProducts: txQuota.countedProducts,
              maxProducts: Math.max(0, lockedSub.maxProductsSnapshot),
            },
            createdAt: now,
          });
          lockedSub = {
            ...lockedSub,
            isOverLimitBlocked: false,
            excessProductsCount: 0,
            updatedAt: now,
          };
        }
      } else if (lockedSub.isOverLimitBlocked && lockedSub.excessProductsCount !== txExcess) {
        await tx
          .update(vendorSubscriptions)
          .set({ excessProductsCount: txExcess, updatedAt: now })
          .where(eq(vendorSubscriptions.id, lockedSub.id));
        lockedSub = { ...lockedSub, excessProductsCount: txExcess, updatedAt: now };
      }

      return { sub: lockedSub, quota: txQuota };
    });

    if (synced.sub) {
      sub = synced.sub;
      quota = synced.quota;
    }
  }

  const expiresMs = new Date(sub.expiresAt).getTime();
  const isTimeExpired = expiresMs <= now.getTime();
  const isSuspended = sub.status === 'suspended';
  const isExpired = sub.status === 'expired' || isTimeExpired;
  const maxProducts = Math.max(0, sub.maxProductsSnapshot);
  const liveExcess = Math.max(0, quota.countedProducts - maxProducts);
  const isOverLimitBlocked = liveExcess > 0;

  const msRemaining = expiresMs - now.getTime();
  const daysRemaining = isExpired ? 0 : Math.max(0, Math.ceil(msRemaining / (24 * 60 * 60 * 1000)));
  const warnWindowDays = deriveWarningThresholdDays(notifSettings.daysBeforeExpiry);
  const isExpiringSoon =
    !isSuspended &&
    !isExpired &&
    warnWindowDays > 0 &&
    daysRemaining <= warnWindowDays;

  let effectiveStatus: DerivedSubscriptionStatus = sub.status as DerivedSubscriptionStatus;
  if (isSuspended) {
    effectiveStatus = 'suspended';
  } else if (isExpired) {
    effectiveStatus = 'expired';
  } else if (isOverLimitBlocked) {
    effectiveStatus = 'over_limit';
  } else if (isExpiringSoon) {
    effectiveStatus = 'expiring_soon';
  }

  const remainingProducts = Math.max(0, maxProducts - quota.countedProducts);
  const canBePublic = !isSuspended && !isExpired && !isOverLimitBlocked;
  const canMutateCatalog = !isSuspended && !isExpired;
  const canCreateProducts = canMutateCatalog && quota.countedProducts < maxProducts;

  let blockCode: string | null = null;
  let blockReason: string | null = null;
  if (isSuspended) {
    blockCode = 'SUBSCRIPTION_SUSPENDED';
    blockReason = sub.suspensionReason
      ? `اشتراك المتجر موقوف مؤقتاً: ${sub.suspensionReason}`
      : 'اشتراك المتجر موقوف مؤقتاً من قبل الإدارة.';
  } else if (isExpired) {
    blockCode = 'SUBSCRIPTION_EXPIRED';
    blockReason = 'انتهت صلاحية الاشتراك. تم إخفاء المتجر ومنتجاته عن الزوار مع بقاء بياناتك محفوظة.';
  } else if (isOverLimitBlocked) {
    blockCode = 'SUBSCRIPTION_OVER_LIMIT';
    blockReason = `يتجاوز عدد المنتجات الحالية (${quota.countedProducts}) حد الباقة (${maxProducts}). احذف أو أرشف ${liveExcess} منتج أو اطلب ترقية الباقة لاستعادة الظهور العام.`;
  }

  return {
    storeId,
    subscriptionModuleActive,
    requireActiveSubscription: regSettings.requireActiveSubscription,
    hasSubscription: true,
    subscription: sub,
    effectiveStatus,
    rawStatus: sub.status,
    isExpiringSoon,
    isExpired,
    isSuspended,
    isOverLimitBlocked,
    daysRemaining,
    quota,
    maxProducts,
    remainingProducts,
    excessProductsCount: liveExcess,
    canBePublic,
    canMutateCatalog,
    canCreateProducts,
    canDeleteProducts: true,
    blockCode,
    blockReason,
  };
}

/**
 * Enforces subscription + immutable 1-product=1-slot quota inside a mutation transaction.
 * Locks the parent `stores` row FOR UPDATE FIRST sequentially to eliminate concurrent
 * 0-row / gap-lock creation races before locking `vendor_subscriptions` and counting products.
 */
export async function assertCanCreateProductTx(
  tx: DbOrTx,
  storeId: string,
  options?: { now?: Date },
): Promise<void> {
  const now = options?.now ?? new Date();
  await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
  const regSettings = await getRegistrationSettings(tx as Db);
  const subRows = await tx
    .select()
    .from(vendorSubscriptions)
    .where(eq(vendorSubscriptions.storeId, storeId))
    .for('update')
    .limit(1);
  const quota = await countStoreProducts(tx, storeId);

  const sub = subRows[0] ?? null;
  if (!sub) {
    if (regSettings.requireActiveSubscription) {
      throw conflict(
        'SUBSCRIPTION_REQUIRED',
        'يجب تفعيل باقة اشتراك قبل إضافة أو تفعيل المنتجات.',
      );
    }
    return;
  }

  if (sub.status === 'suspended') {
    throw conflict(
      'SUBSCRIPTION_SUSPENDED',
      'لا يمكن إضافة منتجات أثناء إيقاف الاشتراك.',
    );
  }
  if (sub.status === 'expired' || new Date(sub.expiresAt).getTime() <= now.getTime()) {
    throw conflict(
      'SUBSCRIPTION_EXPIRED',
      'انتهت صلاحية الاشتراك. يرجى تقديم طلب تجديد قبل إضافة منتجات جديدة.',
    );
  }
  if (quota.countedProducts >= sub.maxProductsSnapshot) {
    throw conflict(
      'PRODUCT_LIMIT_REACHED',
      `تم بلوغ الحد الأقصى للمنتجات (${sub.maxProductsSnapshot} منتج). كل منتج بسيط أو متغير يُحتسب كمنتج واحد.`,
      {
        countedProducts: quota.countedProducts,
        maxProducts: sub.maxProductsSnapshot,
      },
    );
  }
}

/**
 * Enforces store subscription status before catalog/store mutations (edit, publish, archive, store_edit).
 * Deleting existing products is deliberately NEVER blocked by this helper.
 * During `over_limit`, `edit` and `publish` are blocked while `archive`, `store_edit`, and `delete` remain allowed.
 */
export async function assertCanMutateCatalog(
  dbOrTx: DbOrTx,
  storeId: string,
  action: 'edit' | 'publish' | 'archive' | 'store_edit',
  options?: { now?: Date; lockStore?: boolean },
): Promise<void> {
  const now = options?.now ?? new Date();
  if (options?.lockStore) {
    await dbOrTx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
  }
  const regSettings = await getRegistrationSettings(dbOrTx as Db);
  const subQuery = dbOrTx
    .select()
    .from(vendorSubscriptions)
    .where(eq(vendorSubscriptions.storeId, storeId));
  const subRows = await (options?.lockStore ? subQuery.for('update').limit(1) : subQuery.limit(1));

  const sub = subRows[0] ?? null;
  if (!sub) {
    if (regSettings.requireActiveSubscription && action !== 'store_edit') {
      throw conflict(
        'SUBSCRIPTION_REQUIRED',
        'يتطلب هذا الإجراء اشتراكاً مفعلاً للمتجر.',
      );
    }
    return;
  }

  if (sub.status === 'suspended') {
    throw conflict(
      'SUBSCRIPTION_SUSPENDED',
      'لا يمكن تعديل المتجر أو منتجاته أثناء إيقاف الاشتراك.',
    );
  }
  if (sub.status === 'expired' || new Date(sub.expiresAt).getTime() <= now.getTime()) {
    throw conflict(
      'SUBSCRIPTION_EXPIRED',
      'انتهت صلاحية اشتراك المتجر. يمكنك عرض المنتجات أو حذفها أو تقديم طلب تجديد فقط.',
    );
  }

  if (action === 'edit' || action === 'publish') {
    const quota = await countStoreProducts(dbOrTx, storeId);
    if (quota.countedProducts > sub.maxProductsSnapshot) {
      throw conflict(
        'SUBSCRIPTION_OVER_LIMIT',
        `يتجاوز المتجر حد الباقة الحالية (${quota.countedProducts} من ${sub.maxProductsSnapshot}). احذف أو أرشف المنتجات الزائدة أو اطلب ترقية الباقة أولاً.`,
      );
    }
  }
}

/**
 * Called inside DELETE / archive / admin-product mutations so quota flags and public
 * visibility remain strictly synchronized without manual intervention.
 */
export async function syncStoreOverLimitAfterDeletionTx(
  tx: DbOrTx,
  storeId: string,
  actorUserId: string,
): Promise<{ cleared: boolean; countedProducts: number; excessProductsCount: number }> {
  await tx.select({ id: stores.id }).from(stores).where(eq(stores.id, storeId)).for('update').limit(1);
  const subRows = await tx
    .select()
    .from(vendorSubscriptions)
    .where(eq(vendorSubscriptions.storeId, storeId))
    .for('update')
    .limit(1);
  const sub = subRows[0];
  if (!sub) {
    return { cleared: false, countedProducts: 0, excessProductsCount: 0 };
  }
  const quota = await countStoreProducts(tx, storeId);
  const nextExcess = Math.max(0, quota.countedProducts - Math.max(0, sub.maxProductsSnapshot));
  const nextBlocked = nextExcess > 0;
  const cleared = Boolean(sub.isOverLimitBlocked && !nextBlocked);
  const now = new Date();

  if (sub.isOverLimitBlocked !== nextBlocked || sub.excessProductsCount !== nextExcess) {
    await tx
      .update(vendorSubscriptions)
      .set({
        isOverLimitBlocked: nextBlocked,
        excessProductsCount: nextExcess,
        updatedAt: now,
      })
      .where(eq(vendorSubscriptions.id, sub.id));

    if (cleared) {
      await tx.insert(subscriptionHistory).values({
        id: randomUUID(),
        subscriptionId: sub.id,
        storeId,
        actorUserId,
        eventType: 'over_limit_cleared',
        previousStatus: sub.status,
        newStatus: sub.status,
        previousPlanId: sub.planId,
        newPlanId: sub.planId,
        detailsJson: {
          countedProducts: quota.countedProducts,
          maxProducts: sub.maxProductsSnapshot,
          clearedBy: 'catalog_quota_sync',
        },
        createdAt: now,
      });
    }
  }

  return { cleared, countedProducts: quota.countedProducts, excessProductsCount: nextExcess };
}

export const syncStoreQuotaFlagsTx = syncStoreOverLimitAfterDeletionTx;

/**
 * Returns the Set of store IDs that MUST remain hidden from public storefront endpoints
 * due to expired, suspended, live over-limit product count, or missing-required subscription states.
 * Live non-archived product counts are evaluated per store so stale flags never leak over-limit stores.
 */
export async function getPubliclyBlockedStoreIds(
  db: Db,
  now: Date = new Date(),
): Promise<Set<string>> {
  const [regSettings, allSubs, liveCountRows] = await Promise.all([
    getRegistrationSettings(db),
    db
      .select({
        storeId: vendorSubscriptions.storeId,
        status: vendorSubscriptions.status,
        expiresAt: vendorSubscriptions.expiresAt,
        maxProductsSnapshot: vendorSubscriptions.maxProductsSnapshot,
        isOverLimitBlocked: vendorSubscriptions.isOverLimitBlocked,
        excessProductsCount: vendorSubscriptions.excessProductsCount,
      })
      .from(vendorSubscriptions),
    db
      .select({
        storeId: products.storeId,
        total: count(),
      })
      .from(products)
      .where(ne(products.editorialStatus, 'archived'))
      .groupBy(products.storeId),
  ]);

  const liveCountsByStore = new Map<string, number>(
    liveCountRows.map((row) => [row.storeId, Number(row.total ?? 0)]),
  );

  const blocked = new Set<string>();
  const activeSubscribedIds = new Set<string>();

  for (const sub of allSubs) {
    const timeExpired = new Date(sub.expiresAt).getTime() <= now.getTime();
    const liveCount = liveCountsByStore.get(sub.storeId) ?? 0;
    const liveOverLimit = liveCount > Math.max(0, sub.maxProductsSnapshot);

    if (
      sub.status === 'suspended' ||
      sub.status === 'expired' ||
      timeExpired ||
      sub.isOverLimitBlocked ||
      sub.excessProductsCount > 0 ||
      liveOverLimit
    ) {
      blocked.add(sub.storeId);
    } else {
      activeSubscribedIds.add(sub.storeId);
    }
  }

  if (regSettings.requireActiveSubscription) {
    const allStores = await db.select({ id: stores.id }).from(stores).where(ne(stores.status, 'disabled'));
    for (const st of allStores) {
      if (!activeSubscribedIds.has(st.id)) {
        blocked.add(st.id);
      }
    }
  }

  return blocked;
}

/**
 * Convenience helper for single-store public visibility checks (store page, product page, checkout, messaging).
 */
export async function isStoreBlockedBySubscription(
  db: Db,
  storeId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const entitlement = await evaluateStoreEntitlement(db, storeId, { now, syncExpired: true });
  return !entitlement.canBePublic;
}
