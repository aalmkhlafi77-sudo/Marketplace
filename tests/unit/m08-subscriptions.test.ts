import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_FIELDS_CONFIG,
  PAYMENT_STATUSES,
  normalizeFieldsConfig,
} from '../../src/modules/subscriptions/constants.js';
import {
  computeExpiryDate,
  deriveWarningThresholdDays,
} from '../../src/modules/subscriptions/lifecycle.js';
import {
  buildScopedPaymentIdempotencyKey,
  summarizePaymentLedger,
  validateConfirmedPaymentAmount,
} from '../../src/modules/subscriptions/payments.js';
import {
  SUBSCRIPTION_POLICIES,
  canRequestFreePlanAgain,
  resolveTrialDurationDays,
} from '../../src/modules/subscriptions/policies.js';
import {
  getPrivateVendorDocsRoot,
  resolvePrivateVendorDocFile,
  sanitizeVendorDocFilename,
  sniffVendorDocMime,
} from '../../src/modules/subscriptions/private-docs.js';
import {
  isSubscriptionSweepEnabled,
  isSweepLockContention,
  parseSweepIntervalMs,
  runProtectedSubscriptionSweep,
} from '../../src/modules/subscriptions/scheduler.js';
import {
  normalizeChannelsConfig,
  normalizeDaysBeforeExpiry,
  normalizeTemplates,
} from '../../src/modules/subscriptions/settings.js';
import type { Db } from '../../src/server/db.js';
import {
  PAYMENT_STATUS_LABELS,
  createIdempotencyKey,
  formatCurrencyTotalsList,
  formatPlanDuration,
  formatPlanPrice,
  normalizeHexAccent,
} from '../../web/src/lib/subscriptions.js';

describe('M08 subscriptions pure unit logic', () => {
  it('computes UTC expiry dates accurately across days, months, and leap years', () => {
    const start = new Date('2026-01-31T12:00:00.000Z');
    expect(computeExpiryDate(start, 14, 'days').toISOString()).toBe('2026-02-14T12:00:00.000Z');
    // Jan 31 + 1 month clamps to Feb 28 in non-leap year 2026
    expect(computeExpiryDate(start, 1, 'months').toISOString()).toBe('2026-02-28T12:00:00.000Z');
    // Leap day Feb 29 + 1 year clamps to Feb 28
    const leap = new Date('2024-02-29T08:30:00.000Z');
    expect(computeExpiryDate(leap, 1, 'years').toISOString()).toBe('2025-02-28T08:30:00.000Z');
  });

  it('derives expiry warning threshold and normalizes notification schedules & templates', () => {
    expect(deriveWarningThresholdDays([14, 7, 3, 1])).toBe(14);
    expect(deriveWarningThresholdDays([])).toBe(0);

    expect(normalizeDaysBeforeExpiry([3, 14, 3, -5, 999, 7])).toEqual([14, 7, 3]);
    expect(normalizeDaysBeforeExpiry([])).toEqual([14, 7, 3, 1]);

    const templates = normalizeTemplates({
      expired: { title: 'عنوان مخصص', body: 'نص {storeName}' },
    });
    expect(templates.expired).toEqual({ title: 'عنوان مخصص', body: 'نص {storeName}' });
    expect(templates.expiring_soon?.title).toContain('{storeName}');

    expect(normalizeChannelsConfig({ inApp: true, whatsappReady: true })).toEqual({
      inApp: true,
      emailReady: false,
      whatsappReady: true,
      smsReady: false,
    });
  });

  it('normalizes vendor registration field configuration safely', () => {
    const normalized = normalizeFieldsConfig({
      commercialRegNumber: 'required',
      taxNumber: 'invalid-value',
      city: 'not_required',
    });
    expect(normalized.commercialRegNumber).toBe('required');
    expect(normalized.taxNumber).toBe(DEFAULT_FIELDS_CONFIG.taxNumber);
    expect(normalized.city).toBe('not_required');
  });

  it('validates private document storage isolation, magic bytes, and UUID-only file resolution', async () => {
    await expect(getPrivateVendorDocsRoot({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).rejects.toThrow(
      /not configured/,
    );
    await expect(
      getPrivateVendorDocsRoot({ VENDOR_DOCS_PRIVATE_ROOT: 'relative/path' } as NodeJS.ProcessEnv),
    ).rejects.toThrow(/absolute path/);

    const uploadLeakPath = path.resolve('uploads', 'vendor-docs-leak');
    await expect(
      getPrivateVendorDocsRoot({
        VENDOR_DOCS_PRIVATE_ROOT: uploadLeakPath,
        UPLOAD_ROOT: path.resolve('uploads'),
      } as NodeJS.ProcessEnv),
    ).rejects.toThrow(/outside public static roots/);

    const chatRoot = path.join(os.tmpdir(), 'm08-unit-private-chat');
    await expect(getPrivateVendorDocsRoot({
      VENDOR_DOCS_PRIVATE_ROOT: path.join(chatRoot, 'vendor-docs'),
      CHAT_PRIVATE_ROOT: chatRoot,
    })).rejects.toThrow(/private chat root/);

    const safeTempRoot = path.join(os.tmpdir(), 'm08-unit-private-docs-check');
    const resolvedRoot = await getPrivateVendorDocsRoot({
      VENDOR_DOCS_PRIVATE_ROOT: safeTempRoot,
      UPLOAD_ROOT: path.resolve('uploads'),
    } as NodeJS.ProcessEnv);
    expect(resolvedRoot).toContain('m08-unit-private-docs-check');

    expect(() => resolvePrivateVendorDocFile(resolvedRoot, 'invalid-document-id')).toThrow(/not found/);
    const validKey = '123e4567-e89b-42d3-a456-426614174000';
    expect(resolvePrivateVendorDocFile(resolvedRoot, validKey)).toBe(path.join(resolvedRoot, validKey));

    expect(sniffVendorDocMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffVendorDocMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffVendorDocMime(Buffer.from('RIFF1234WEBP'))).toBe('image/webp');
    expect(sniffVendorDocMime(Buffer.from('%PDF-1.7\n'))).toBe('application/pdf');
    expect(sniffVendorDocMime(Buffer.from('plain text'))).toBeNull();

    expect(sanitizeVendorDocFilename('../../my\u0000doc.pdf')).toBe('mydoc.pdf');
  });

  it('keeps scheduler completely portable from Studio-only modules and strictly distinguishes lock contention from real errors', async () => {
    const schedulerSrc = fs.readFileSync(
      path.resolve('src/modules/subscriptions/scheduler.ts'),
      'utf8',
    );
    expect(schedulerSrc).not.toContain('isStudioPreview');
    expect(schedulerSrc).not.toContain('studio-preview');
    expect(schedulerSrc).not.toMatch(/import\s+(?!type\s)[^;]*from\s+['"][^'"]*db\.js['"]/);

    expect(parseSweepIntervalMs(undefined)).toBe(15 * 60 * 1000);
    expect(parseSweepIntervalMs('500')).toBe(5_000);
    expect(parseSweepIntervalMs('120000')).toBe(120_000);

    expect(isSubscriptionSweepEnabled({ NODE_ENV: 'production', SUBSCRIPTION_SWEEP_ENABLED: 'true' })).toBe(true);
    expect(isSubscriptionSweepEnabled({ NODE_ENV: 'production', SUBSCRIPTION_SWEEP_ENABLED: 'false' })).toBe(false);
    expect(isSubscriptionSweepEnabled({ NODE_ENV: 'test', SUBSCRIPTION_SWEEP_ENABLED: 'true' })).toBe(false);

    // Genuine lock busy / timeout errors ARE contention
    expect(isSweepLockContention(new Error('DATABASE_LOCK_BUSY'))).toBe(true);
    expect(isSweepLockContention({ code: 'ER_LOCK_WAIT_TIMEOUT', message: 'wait timeout' })).toBe(true);
    expect(isSweepLockContention({ cause: { errno: 1205, message: 'Lock wait timeout exceeded' } })).toBe(true);

    // Deadlocks and generic errors containing the word "lock" are REAL errors, not contention
    expect(isSweepLockContention({ code: 'ER_LOCK_DEADLOCK', errno: 1213, message: 'Deadlock found' })).toBe(false);
    expect(isSweepLockContention(new Error('Cannot unlock corrupted table column'))).toBe(false);
    expect(isSweepLockContention(new Error('clock skew failure'))).toBe(false);

    // Lock contention skips gracefully while real error logs/rethrows
    const mockDb = {} as Db;
    const lockBusyOutcome = await runProtectedSubscriptionSweep({
      db: mockDb,
      acquireLock: async () => {
        throw new Error('DATABASE_LOCK_BUSY');
      },
      rethrowErrors: true,
    });
    expect(lockBusyOutcome).toEqual({ executed: false, skippedReason: 'lock_busy' });

    const errorSpy = vi.fn();
    await expect(
      runProtectedSubscriptionSweep({
        db: mockDb,
        acquireLock: async () => {
          throw new Error('Table unlock failed unexpectedly');
        },
        logger: { error: errorSpy },
        rethrowErrors: true,
      }),
    ).rejects.toThrow('Table unlock failed unexpectedly');
    expect(errorSpy).toHaveBeenCalledTimes(1);

    // Single-flight deduplicates overlapping calls against the same db instance
    let calls = 0;
    const slowDb = {} as Db;
    const lockRunner = async <T>(_name: string, _timeout: number, _run: () => Promise<T>): Promise<T> => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 25));
      return { checked: 1, transitionedExpired: 0, warningsSent: 0, expiredAlertsSent: 0 } as T;
    };
    const [r1, r2] = await Promise.all([
      runProtectedSubscriptionSweep({
        db: slowDb,
        acquireLock: lockRunner,
      }),
      runProtectedSubscriptionSweep({
        db: slowDb,
        acquireLock: lockRunner,
      }),
    ]);
    expect(calls).toBe(1);
    expect(r1.executed).toBe(true);
    expect(r2).toEqual(r1);
  });

  it('validates payment amounts, deterministic idempotency keys, and multi-currency ledger summaries', () => {
    expect(() => validateConfirmedPaymentAmount('paid', 0)).toThrow();
    expect(() => validateConfirmedPaymentAmount('paid', -100)).toThrow();
    expect(() => validateConfirmedPaymentAmount('paid', null)).toThrow();
    expect(validateConfirmedPaymentAmount('paid', 19900)).toBe(19900);
    expect(validateConfirmedPaymentAmount('unpaid', 0)).toBe(0);
    expect(validateConfirmedPaymentAmount('not_required', 0)).toBe(0);

    const k1 = buildScopedPaymentIdempotencyKey({
      scope: 'subpay',
      storeId: 'store-1',
      subscriptionId: 'sub-1',
      paymentStatus: 'paid',
      amountMinor: 10000,
      currency: 'SAR',
      discriminator: 'REF-1',
    });
    const k2 = buildScopedPaymentIdempotencyKey({
      scope: 'subpay',
      storeId: 'store-1',
      subscriptionId: 'sub-1',
      paymentStatus: 'paid',
      amountMinor: 10000,
      currency: 'sar',
      discriminator: 'REF-1',
    });
    const k3 = buildScopedPaymentIdempotencyKey({
      scope: 'subpay',
      storeId: 'store-1',
      subscriptionId: 'sub-1',
      paymentStatus: 'paid',
      amountMinor: 15000,
      currency: 'SAR',
      discriminator: 'REF-1',
    });
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);

    const summary = summarizePaymentLedger([
      { paymentStatus: 'paid', amountMinor: 19900, currency: 'SAR' },
      { paymentStatus: 'paid', amountMinor: 5000, currency: 'SAR' },
      { paymentStatus: 'paid', amountMinor: 4900, currency: 'USD' },
      { paymentStatus: 'pending', amountMinor: 9900, currency: 'SAR' },
      { paymentStatus: 'unpaid', amountMinor: 12000, currency: 'SAR' },
      { paymentStatus: 'refunded', amountMinor: 3000, currency: 'SAR' },
      { paymentStatus: 'failed', amountMinor: 7500, currency: 'SAR' },
    ]);
    expect(summary.confirmedByCurrency).toEqual({ SAR: 24900, USD: 4900 });
    expect(summary.pendingByCurrency).toEqual({ SAR: 9900 });
    expect(summary.unpaidByCurrency).toEqual({ SAR: 12000 });
    expect(summary.refundedByCurrency).toEqual({ SAR: 3000 });
    expect(summary.paidTransactionsCount).toBe(3);
    expect(summary.totalTransactionsCount).toBe(7);
  });

  it('keeps unapproved operating policies isolated and validates unified UI contract helpers', () => {
    expect(SUBSCRIPTION_POLICIES.defaultPaidAssignmentPaymentStatus).toBe('unpaid');
    expect(SUBSCRIPTION_POLICIES.requireExplicitPaidAmountForConfirmedPayment).toBe(true);
    expect(resolveTrialDurationDays(0, undefined)).toBeNull();
    expect(resolveTrialDurationDays(7, undefined)).toBe(7);
    expect(resolveTrialDurationDays(0, 10)).toBe(10);
    expect(canRequestFreePlanAgain(2)).toBe(true);

    // Unified 6 payment statuses without waived or pending_verification
    expect(Object.keys(PAYMENT_STATUS_LABELS).sort()).toEqual([...PAYMENT_STATUSES].sort());
    expect('waived' in PAYMENT_STATUS_LABELS).toBe(false);
    expect('pending_verification' in PAYMENT_STATUS_LABELS).toBe(false);

    const currencyPills = formatCurrencyTotalsList({ USD: 5000, SAR: 19900, EUR: 0 }, 'SAR');
    expect(currencyPills.map((c) => c.currency)).toEqual(['SAR', 'USD']);
    expect(normalizeHexAccent('#1D4ED8')).toBe('#1D4ED8');
    expect(normalizeHexAccent('not-a-color')).toBe('#134433');
    expect(createIdempotencyKey('pay test')).toMatch(/^paytest-/);

    expect(formatPlanPrice('free', 0, 'SAR')).toBe('مجانية');
    expect(formatPlanPrice('paid', 19900, 'SAR')).toContain('199');
    expect(formatPlanDuration(12, 'months')).toBe('12 شهر');
    expect(formatPlanDuration(14, 'days')).toBe('14 يوم');
  });
});
