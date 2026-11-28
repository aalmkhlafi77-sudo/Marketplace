import { describe, expect, it } from 'vitest';
import {
  validateFoundingProfile,
  type FoundingProfileInput,
} from '../../src/modules/core/profile-validation.js';

const base: FoundingProfileInput = {
  availabilityMode: 'quantity',
  commerceMode: 'orders',
  revenueMode: 'commission',
  currency: 'SAR',
  shippingEnabled: false,
  paymentMethods: ['manual'],
  commissionBps: 500,
};

const codes = (input: FoundingProfileInput) =>
  validateFoundingProfile(input).map((i) => i.code);

describe('founding profile validation (v4 §5 matrix + DEC-28)', () => {
  it('accepts orders + quantity + commission + manual + shipping', () => {
    expect(validateFoundingProfile({ ...base, shippingEnabled: true })).toEqual(
      [],
    );
  });

  it('accepts orders + catalog + subscription without commission rate', () => {
    expect(
      validateFoundingProfile({
        ...base,
        availabilityMode: 'catalog',
        revenueMode: 'subscription',
        commissionBps: null,
      }),
    ).toEqual([]);
  });

  it('accepts direct_contact + subscription with no checkout/shipping', () => {
    expect(
      validateFoundingProfile({
        availabilityMode: 'catalog',
        commerceMode: 'direct_contact',
        revenueMode: 'subscription',
        currency: 'SAR',
        shippingEnabled: false,
        paymentMethods: [],
        commissionBps: null,
      }),
    ).toEqual([]);
  });

  it('rejects direct_contact × commission (DEC-28 approved أ)', () => {
    const issues = codes({
      ...base,
      commerceMode: 'direct_contact',
      paymentMethods: [],
      shippingEnabled: false,
    });
    expect(issues).toContain('DEC28_CONFLICT');
  });

  it('rejects orders without any payment path', () => {
    expect(codes({ ...base, paymentMethods: [] })).toContain(
      'ORDERS_NO_PAYMENT_PATH',
    );
  });

  it('rejects unqualified payment integrations', () => {
    expect(
      codes({ ...base, paymentMethods: ['manual', 'stripe_like'] }),
    ).toContain('PAYMENT_NOT_QUALIFIED');
  });

  it('rejects direct_contact with payments or shipping', () => {
    const issues = codes({
      availabilityMode: 'quantity',
      commerceMode: 'direct_contact',
      revenueMode: 'subscription',
      currency: 'SAR',
      shippingEnabled: true,
      paymentMethods: ['manual'],
      commissionBps: null,
    });
    expect(issues).toContain('DIRECT_CONTACT_NO_CHECKOUT');
    expect(issues).toContain('DIRECT_CONTACT_NO_SHIPPING');
  });

  it('requires an explicit founding commission rate within bounds', () => {
    expect(codes({ ...base, commissionBps: null })).toContain(
      'COMMISSION_BPS_REQUIRED',
    );
    expect(codes({ ...base, commissionBps: 10_001 })).toContain(
      'COMMISSION_BPS_RANGE',
    );
    expect(codes({ ...base, commissionBps: 0 })).toEqual([]);
  });

  it('forbids a commission rate on subscription', () => {
    expect(
      codes({
        ...base,
        revenueMode: 'subscription',
        commissionBps: 300,
      }),
    ).toContain('SUBSCRIPTION_NO_COMMISSION_BPS');
  });

  it('rejects currencies outside the founding support list', () => {
    expect(codes({ ...base, currency: 'XXX' })).toContain(
      'CURRENCY_NOT_SUPPORTED',
    );
    expect(codes({ ...base, currency: 'SAR' })).not.toContain(
      'CURRENCY_NOT_SUPPORTED',
    );
  });

  it('flags invalid enum values', () => {
    const issues = codes({
      ...base,
      availabilityMode: 'virtual' as FoundingProfileInput['availabilityMode'],
    });
    expect(issues).toContain('INVALID_AVAILABILITY_MODE');
  });
});
