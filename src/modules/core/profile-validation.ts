/**
 * Founding profile validation — the five platform axes are chosen once at
 * founding and locked (workorder §5.1). These rules implement the approved
 * compatibility matrix of v4 §5, including approved DEC-28 (option أ).
 * Pure function: unit-tested against the full matrix before any DB write.
 */

export interface FoundingProfileInput {
  availabilityMode: 'quantity' | 'catalog';
  commerceMode: 'orders' | 'direct_contact';
  revenueMode: 'commission' | 'subscription';
  currency: string;
  shippingEnabled: boolean;
  paymentMethods: string[];
  commissionBps?: number | null;
}

/** Supported founding currencies (fixture list — production choice is the owner's). */
export const SUPPORTED_CURRENCIES = [
  'SAR',
  'AED',
  'USD',
  'EUR',
  'KWD',
  'QAR',
  'BHD',
  'OMR',
  'JOD',
  'EGP',
] as const;

export interface ValidationIssue {
  code: string;
  message: string;
}

/** Payment integrations qualified for v1 — only manual is executable now. */
export const QUALIFIED_PAYMENT_METHODS = ['manual'] as const;

export function validateFoundingProfile(
  input: FoundingProfileInput,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!['quantity', 'catalog'].includes(input.availabilityMode)) {
    issues.push({
      code: 'INVALID_AVAILABILITY_MODE',
      message: 'availabilityMode must be quantity or catalog',
    });
  }
  if (!['orders', 'direct_contact'].includes(input.commerceMode)) {
    issues.push({
      code: 'INVALID_COMMERCE_MODE',
      message: 'commerceMode must be orders or direct_contact',
    });
  }
  if (!['commission', 'subscription'].includes(input.revenueMode)) {
    issues.push({
      code: 'INVALID_REVENUE_MODE',
      message: 'revenueMode must be commission or subscription',
    });
  }
  if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(input.currency)) {
    issues.push({
      code: 'CURRENCY_NOT_SUPPORTED',
      message: `currency "${input.currency}" is not in the supported founding list`,
    });
  }

  // DEC-28 (approved أ): direct contact never carries commission.
  if (
    input.commerceMode === 'direct_contact' &&
    input.revenueMode === 'commission'
  ) {
    issues.push({
      code: 'DEC28_CONFLICT',
      message:
        'direct_contact-only platform cannot charge commission (no proven sale event); choose subscription or orders',
    });
  }

  for (const method of input.paymentMethods) {
    if (!(QUALIFIED_PAYMENT_METHODS as readonly string[]).includes(method)) {
      issues.push({
        code: 'PAYMENT_NOT_QUALIFIED',
        message: `payment method "${method}" is not an executed qualified integration`,
      });
    }
  }

  if (input.commerceMode === 'direct_contact') {
    if (input.paymentMethods.length > 0) {
      issues.push({
        code: 'DIRECT_CONTACT_NO_CHECKOUT',
        message:
          'direct_contact platform has no customer checkout: paymentMethods must be empty',
      });
    }
    if (input.shippingEnabled) {
      issues.push({
        code: 'DIRECT_CONTACT_NO_SHIPPING',
        message:
          'direct_contact platform has no orders to ship: shipping must be off',
      });
    }
  }

  if (input.commerceMode === 'orders') {
    if (!input.paymentMethods.includes('manual')) {
      issues.push({
        code: 'ORDERS_NO_PAYMENT_PATH',
        message:
          'orders platform requires at least one payment path (manual is the only qualified path in v1)',
      });
    }
  }

  if (input.revenueMode === 'commission') {
    const bps = input.commissionBps;
    if (bps === null || bps === undefined || !Number.isInteger(bps)) {
      issues.push({
        code: 'COMMISSION_BPS_REQUIRED',
        message:
          'commission platform requires an explicit founding commissionBps (integer basis points, 0 allowed with reason)',
      });
    } else if (bps < 0 || bps > 10_000) {
      issues.push({
        code: 'COMMISSION_BPS_RANGE',
        message: 'commissionBps must be between 0 and 10000',
      });
    }
  } else if (
    input.commissionBps !== null &&
    input.commissionBps !== undefined
  ) {
    issues.push({
      code: 'SUBSCRIPTION_NO_COMMISSION_BPS',
      message: 'subscription platform must not carry a commission rate',
    });
  }

  return issues;
}
