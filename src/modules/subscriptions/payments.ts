import { createHash, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { subscriptionPayments } from '../../db/schema.mysql.js';
import { isUniqueViolation } from '../../server/mysql-errors.js';
import { badRequest, conflict } from '../../shared/errors.js';
import type { ManualPaymentStatus, SubscriptionPaymentMethod } from './constants.js';
import type { DbOrTx } from './lifecycle.js';
import { SUBSCRIPTION_POLICIES } from './policies.js';

const PAYMENT_METHOD_AR: Record<SubscriptionPaymentMethod, string> = {
  manual_bank_transfer: 'تحويل بنكي',
  cash: 'نقدي',
  pos: 'نقطة بيع',
  online_gateway: 'بوابة إلكترونية',
  adjustment: 'تسوية إدارية',
  other: 'أخرى',
};

export interface RecordPaymentInput {
  subscriptionId: string | null;
  requestId?: string | null;
  storeId: string;
  planId?: string | null;
  planNameSnapshot?: string | null;
  actorUserId: string;
  paymentStatus: ManualPaymentStatus;
  amountMinor: number;
  currency: string;
  paymentReference?: string | null;
  paymentMethod?: SubscriptionPaymentMethod | null;
  note?: string | null;
  idempotencyKey?: string | null;
  paidAt?: Date | null;
  now?: Date;
}

export function validateConfirmedPaymentAmount(
  paymentStatus: ManualPaymentStatus,
  amountMinor: number | null | undefined,
): number {
  const normalized = amountMinor ?? 0;
  if (!Number.isInteger(normalized) || normalized < 0) {
    throw badRequest('INVALID_PAYMENT_AMOUNT', 'مبلغ الدفع يجب أن يكون رقماً صحيحاً غير سالب.');
  }
  if (
    paymentStatus === 'paid' &&
    SUBSCRIPTION_POLICIES.requireExplicitPaidAmountForConfirmedPayment &&
    normalized <= 0
  ) {
    throw badRequest(
      'PAID_AMOUNT_REQUIRED',
      'يجب إدخال مبلغ سداد مؤكد أكبر من صفر عند توثيق حالة الدفع كـ مدفوع.',
    );
  }
  return normalized;
}

export function buildScopedPaymentIdempotencyKey(parts: {
  scope: string;
  storeId: string;
  subscriptionId?: string | null;
  requestId?: string | null;
  paymentStatus: ManualPaymentStatus;
  amountMinor: number;
  currency: string;
  discriminator?: string | number | null;
}): string {
  const digest = createHash('sha256')
    .update(
      [
        parts.scope,
        parts.storeId,
        parts.subscriptionId ?? '',
        parts.requestId ?? '',
        parts.paymentStatus,
        String(parts.amountMinor),
        parts.currency.toUpperCase(),
        parts.discriminator !== undefined && parts.discriminator !== null ? String(parts.discriminator) : '',
      ].join('|'),
    )
    .digest('hex')
    .slice(0, 40);
  return `${parts.scope}:${digest}`;
}

function assertIdempotencyPayloadCompatible(
  existing: typeof subscriptionPayments.$inferSelect,
  expected: {
    storeId: string;
    subscriptionId: string | null;
    requestId: string | null;
    paymentStatus: ManualPaymentStatus;
    amountMinor: number;
    currency: string;
  },
): void {
  const existingCurrency = (existing.currency || 'SAR').trim().toUpperCase();
  const sameStore = existing.storeId === expected.storeId;
  const sameStatus = existing.paymentStatus === expected.paymentStatus;
  const sameAmount = Number(existing.amountMinor) === expected.amountMinor;
  const sameCurrency = existingCurrency === expected.currency;
  const sameSub =
    !expected.subscriptionId ||
    !existing.subscriptionId ||
    existing.subscriptionId === expected.subscriptionId;
  const sameReq =
    !expected.requestId ||
    !existing.requestId ||
    existing.requestId === expected.requestId;

  if (!sameStore || !sameStatus || !sameAmount || !sameCurrency || !sameSub || !sameReq) {
    throw conflict(
      'IDEMPOTENCY_CONFLICT',
      'مفتاح منع التكرار مستخدم مسبقاً ببيانات مالية أو سياق مختلف. يرجى استخدام مفتاح جديد للعملية الجديدة.',
    );
  }
}

function formatPaymentNote(
  note: string | null | undefined,
  paymentMethod: SubscriptionPaymentMethod | null | undefined,
): string | null {
  const cleanNote = note?.trim() || '';
  const methodLabel = paymentMethod ? PAYMENT_METHOD_AR[paymentMethod] : '';
  if (methodLabel && cleanNote) {
    return cleanNote.includes(methodLabel) ? cleanNote : `[${methodLabel}] ${cleanNote}`;
  }
  if (methodLabel) return `[${methodLabel}]`;
  return cleanNote || null;
}

export async function recordSubscriptionPaymentTx(
  tx: DbOrTx,
  input: RecordPaymentInput,
): Promise<{ payment: typeof subscriptionPayments.$inferSelect; created: boolean }> {
  const now = input.now ?? new Date();
  const amountMinor = validateConfirmedPaymentAmount(input.paymentStatus, input.amountMinor);
  const normalizedCurrency = (input.currency || 'SAR').trim().toUpperCase().slice(0, 8);
  const cleanIdem =
    input.idempotencyKey?.trim() ||
    buildScopedPaymentIdempotencyKey({
      scope: input.requestId ? 'req-pay' : 'sub-pay',
      storeId: input.storeId,
      subscriptionId: input.subscriptionId,
      requestId: input.requestId ?? null,
      paymentStatus: input.paymentStatus,
      amountMinor,
      currency: normalizedCurrency,
      discriminator: input.paymentReference?.trim() || input.planId || '',
    });

  const existing = await tx
    .select()
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.idempotencyKey, cleanIdem))
    .limit(1);
  if (existing[0]) {
    assertIdempotencyPayloadCompatible(existing[0], {
      storeId: input.storeId,
      subscriptionId: input.subscriptionId ?? null,
      requestId: input.requestId ?? null,
      paymentStatus: input.paymentStatus,
      amountMinor,
      currency: normalizedCurrency,
    });
    return { payment: existing[0], created: false };
  }

  const id = randomUUID();
  const paidAt =
    input.paymentStatus === 'paid' || input.paymentStatus === 'refunded'
      ? (input.paidAt ?? now)
      : null;

  const row = {
    id,
    subscriptionId: input.subscriptionId ?? null,
    requestId: input.requestId ?? null,
    storeId: input.storeId,
    planId: input.planId ?? null,
    planNameSnapshot: input.planNameSnapshot?.trim() || 'Subscription',
    recordedByUserId: input.actorUserId,
    paymentStatus: input.paymentStatus,
    amountMinor,
    currency: normalizedCurrency,
    paymentRef: input.paymentReference?.trim() || null,
    note: formatPaymentNote(input.note, input.paymentMethod),
    idempotencyKey: cleanIdem,
    paidAt,
    createdAt: now,
  };

  try {
    await tx.insert(subscriptionPayments).values(row);
  } catch (err) {
    if (isUniqueViolation(err)) {
      const raced = await tx
        .select()
        .from(subscriptionPayments)
        .where(eq(subscriptionPayments.idempotencyKey, cleanIdem))
        .limit(1);
      if (raced[0]) {
        assertIdempotencyPayloadCompatible(raced[0], {
          storeId: input.storeId,
          subscriptionId: input.subscriptionId ?? null,
          requestId: input.requestId ?? null,
          paymentStatus: input.paymentStatus,
          amountMinor,
          currency: normalizedCurrency,
        });
        return { payment: raced[0], created: false };
      }
    }
    throw err;
  }

  const fetched = await tx
    .select()
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.id, id))
    .limit(1);
  return { payment: fetched[0] ?? (row as typeof subscriptionPayments.$inferSelect), created: true };
}

export interface CurrencyTotals {
  [currency: string]: number;
}

export interface RevenueSummary {
  confirmedByCurrency: CurrencyTotals;
  pendingByCurrency: CurrencyTotals;
  unpaidByCurrency: CurrencyTotals;
  refundedByCurrency: CurrencyTotals;
  paidTransactionsCount: number;
  totalTransactionsCount: number;
}

export function summarizePaymentLedger(
  rows: ReadonlyArray<{
    paymentStatus: string;
    amountMinor: number;
    currency: string;
  }>,
): RevenueSummary {
  const confirmedByCurrency: CurrencyTotals = {};
  const pendingByCurrency: CurrencyTotals = {};
  const unpaidByCurrency: CurrencyTotals = {};
  const refundedByCurrency: CurrencyTotals = {};
  let paidTransactionsCount = 0;

  for (const row of rows) {
    const currency = (row.currency || 'SAR').toUpperCase();
    const amount = Number.isFinite(row.amountMinor) ? Math.max(0, row.amountMinor) : 0;
    if (row.paymentStatus === 'paid') {
      confirmedByCurrency[currency] = (confirmedByCurrency[currency] ?? 0) + amount;
      paidTransactionsCount += 1;
    } else if (row.paymentStatus === 'pending') {
      pendingByCurrency[currency] = (pendingByCurrency[currency] ?? 0) + amount;
    } else if (row.paymentStatus === 'unpaid') {
      unpaidByCurrency[currency] = (unpaidByCurrency[currency] ?? 0) + amount;
    } else if (row.paymentStatus === 'refunded') {
      refundedByCurrency[currency] = (refundedByCurrency[currency] ?? 0) + amount;
    }
  }

  return {
    confirmedByCurrency,
    pendingByCurrency,
    unpaidByCurrency,
    refundedByCurrency,
    paidTransactionsCount,
    totalTransactionsCount: rows.length,
  };
}
