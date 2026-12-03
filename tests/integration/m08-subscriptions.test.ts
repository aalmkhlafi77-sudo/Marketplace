import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { messageEntries, messageThreads, subscriptionNotificationLogs, vendorSubscriptions } from '../../src/db/schema.mysql.js';
import { dispatchSubscriptionNotification } from '../../src/modules/subscriptions/notifications.js';
import { SWEEP_LOCK_NAME } from '../../src/modules/subscriptions/scheduler.js';
import { createDb, createPool, withNamedLock } from '../../src/server/db.js';
import { loadConfig } from '../../src/server/config.js';
import {
  bootstrapCatalogWorld,
  enableVendor,
  multipartFile,
  PNG_BYTES,
  type World,
} from '../support/fixtures.js';
import { cookieHeader, createHarness, type Harness } from '../support/harness.js';

let h: Harness;
let world: World;
let privateDocsDir = '';
let prevDocsEnv: string | undefined;

beforeAll(async () => {
  privateDocsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'm08-int-docs-'));
  prevDocsEnv = process.env.VENDOR_DOCS_PRIVATE_ROOT;
  process.env.VENDOR_DOCS_PRIVATE_ROOT = privateDocsDir;
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h, {
    availabilityMode: 'quantity',
    commerceMode: 'orders',
    revenueMode: 'subscription',
    shippingEnabled: false,
    paymentMethods: ['manual'],
    commissionBps: null,
  });
});

afterAll(async () => {
  await h?.close();
  if (prevDocsEnv === undefined) delete process.env.VENDOR_DOCS_PRIVATE_ROOT;
  else process.env.VENDOR_DOCS_PRIVATE_ROOT = prevDocsEnv;
  if (privateDocsDir) await fs.rm(privateDocsDir, { recursive: true, force: true });
});

async function createPlan(payload: Record<string, unknown>) {
  const res = await h.app.inject({
    method: 'POST',
    url: '/api/admin/subscriptions/plans',
    headers: { cookie: world.adminCookie },
    payload,
  });
  expect(res.statusCode).toBe(201);
  return res.json().plan as {
    id: string;
    slug: string;
    name: string;
    maxProducts: number;
    shortDescription: string;
    description: string;
    icon: string;
    accentColor: string;
  };
}

describe('M08 Vendor Subscriptions, Financial Ledger, Customization & Reporting', () => {
  it('supports Admin plans CRUD with visual customization, blocks hard delete when referenced, and keeps existing subscriptions non-retroactive', async () => {
    const unusedPlan = await createPlan({
      slug: 'm08-unused',
      name: 'باقة مؤقتة',
      planKind: 'paid',
      priceMinor: 5000,
      durationValue: 1,
      durationUnit: 'months',
      trialDays: 0,
      maxProducts: 5,
    });
    expect(
      (
        await h.app.inject({
          method: 'DELETE',
          url: `/api/admin/subscriptions/plans/${unusedPlan.id}`,
          headers: { cookie: world.adminCookie },
        })
      ).statusCode,
    ).toBe(200);

    // Invalid accentColor rejected cleanly
    const badColor = await h.app.inject({
      method: 'POST',
      url: '/api/admin/subscriptions/plans',
      headers: { cookie: world.adminCookie },
      payload: {
        slug: 'm08-bad-color',
        name: 'باقة غير صالحة',
        planKind: 'paid',
        priceMinor: 10000,
        durationValue: 1,
        durationUnit: 'months',
        maxProducts: 5,
        accentColor: 'red',
      },
    });
    expect(badColor.statusCode).toBe(400);

    const growthPlan = await createPlan({
      slug: 'm08-growth',
      name: 'باقة النمو الأصلية',
      shortDescription: 'وصف مختصر للنمو',
      description: 'وصف تفصيلي كامل لباقة النمو الأصلية.',
      icon: 'crown',
      accentColor: '#1D4ED8',
      planKind: 'paid',
      priceMinor: 19900,
      durationValue: 1,
      durationUnit: 'months',
      trialDays: 14,
      maxProducts: 5,
      features: ['دعم مباشر'],
    });
    expect(growthPlan.shortDescription).toBe('وصف مختصر للنمو');
    expect(growthPlan.icon).toBe('crown');
    expect(growthPlan.accentColor).toBe('#1D4ED8');

    const publicPlans = await h.app.inject({ method: 'GET', url: '/api/plans' });
    expect(publicPlans.statusCode).toBe(200);
    const listedGrowth = (publicPlans.json().plans as Array<{ slug: string; icon: string; accentColor: string; shortDescription: string }>).find(
      (p) => p.slug === 'm08-growth',
    );
    expect(listedGrowth?.icon).toBe('crown');
    expect(listedGrowth?.accentColor).toBe('#1D4ED8');
    expect(listedGrowth?.shortDescription).toBe('وصف مختصر للنمو');

    const seller = await enableVendor(h, world.adminCookie, 'alpha', 'm08-alpha', world.cityId);

    // Default paid assignment MUST be 'unpaid' with null paidAmountMinor, NOT auto-'paid'
    const defaultAssigned = await h.app.inject({
      method: 'POST',
      url: '/api/admin/subscriptions/assign',
      headers: { cookie: world.adminCookie },
      payload: {
        storeId: seller.storeId,
        planId: growthPlan.id,
      },
    });
    expect(defaultAssigned.statusCode).toBe(200);
    expect(defaultAssigned.json().subscription.manualPaymentStatus).toBe('unpaid');
    expect(defaultAssigned.json().subscription.paidAmountMinor).toBeNull();
    expect(defaultAssigned.json().subscription.maxProductsSnapshot).toBe(5);
    expect(defaultAssigned.json().subscription.planNameSnapshot).toBe('باقة النمو الأصلية');

    // Recording confirmed payment with amountMinor: 0 MUST fail
    const zeroPay = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/${defaultAssigned.json().subscription.id}/payments`,
      headers: { cookie: world.adminCookie },
      payload: { paymentStatus: 'paid', amountMinor: 0 },
    });
    expect(zeroPay.statusCode).toBe(400);
    expect(zeroPay.json().error.code).toBe('PAID_AMOUNT_REQUIRED');

    // Update plan price, visual props & limit -> must NOT retroactively mutate existing subscription snapshot
    const patched = await h.app.inject({
      method: 'PATCH',
      url: `/api/admin/subscriptions/plans/${growthPlan.id}`,
      headers: { cookie: world.adminCookie },
      payload: {
        name: 'باقة النمو المحدثة',
        priceMinor: 39900,
        maxProducts: 20,
        shortDescription: 'وصف محدث',
        icon: 'rocket',
        accentColor: '#6D28D9',
      },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().plan.icon).toBe('rocket');

    const vendorSubAfter = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/subscription',
      headers: { cookie: seller.cookie },
    });
    expect(vendorSubAfter.statusCode).toBe(200);
    expect(vendorSubAfter.json().subscription.planNameSnapshot).toBe('باقة النمو الأصلية');
    expect(vendorSubAfter.json().subscription.priceMinorSnapshot).toBe(19900);
    expect(vendorSubAfter.json().subscription.maxProductsSnapshot).toBe(5);

    // Hard delete blocked while referenced
    const deleteInUse = await h.app.inject({
      method: 'DELETE',
      url: `/api/admin/subscriptions/plans/${growthPlan.id}`,
      headers: { cookie: world.adminCookie },
    });
    expect(deleteInUse.statusCode).toBe(409);
    expect(deleteInUse.json().error.code).toBe('PLAN_IN_USE');
  });

  it('enforces payment ledger idempotency, conflict guard, installment accumulation, refund deduction, and history preservation across renewals', async () => {
    const basicPlan = await createPlan({
      slug: 'm08-ledger-basic',
      name: 'باقة السجل الأساسية',
      planKind: 'paid',
      priceMinor: 10000,
      durationValue: 1,
      durationUnit: 'months',
      trialDays: 0,
      maxProducts: 5,
    });
    const proPlan = await createPlan({
      slug: 'm08-ledger-pro',
      name: 'باقة السجل المتقدمة',
      planKind: 'paid',
      priceMinor: 25000,
      durationValue: 1,
      durationUnit: 'months',
      trialDays: 0,
      maxProducts: 20,
    });

    const seller = await enableVendor(h, world.adminCookie, 'ledger', 'm08-ledger-store', world.cityId);

    const assignRes = await h.app.inject({
      method: 'POST',
      url: '/api/admin/subscriptions/assign',
      headers: { cookie: world.adminCookie },
      payload: {
        storeId: seller.storeId,
        planId: basicPlan.id,
        idempotencyKey: 'assign-ledger-001',
      },
    });
    expect(assignRes.statusCode).toBe(200);
    const subId = assignRes.json().subscription.id as string;

    // Installment #1 with explicit idempotencyKey
    const pay1 = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/${subId}/payments`,
      headers: { cookie: world.adminCookie, 'idempotency-key': 'inst-1-key' },
      payload: {
        paymentStatus: 'paid',
        amountMinor: 4000,
        paymentReference: 'BNK-001',
        paymentMethod: 'manual_bank_transfer',
        note: 'الدفعة الأولى',
      },
    });
    expect(pay1.statusCode).toBe(200);
    expect(pay1.json().duplicate).toBe(false);
    expect(pay1.json().subscription.paidAmountMinor).toBe(4000);

    // Retry exact same idempotencyKey -> returns duplicate=true and MUST NOT double count
    const pay1Retry = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/${subId}/payments`,
      headers: { cookie: world.adminCookie, 'idempotency-key': 'inst-1-key' },
      payload: {
        paymentStatus: 'paid',
        amountMinor: 4000,
        paymentReference: 'BNK-001',
        paymentMethod: 'manual_bank_transfer',
      },
    });
    expect(pay1Retry.statusCode).toBe(200);
    expect(pay1Retry.json().duplicate).toBe(true);
    expect(pay1Retry.json().subscription.paidAmountMinor).toBe(4000);

    // Reusing same idempotencyKey for DIFFERENT amount/status -> 409 IDEMPOTENCY_CONFLICT
    const payConflict = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/${subId}/payments`,
      headers: { cookie: world.adminCookie, 'idempotency-key': 'inst-1-key' },
      payload: {
        paymentStatus: 'paid',
        amountMinor: 9000,
        paymentReference: 'BNK-001',
      },
    });
    expect(payConflict.statusCode).toBe(409);
    expect(payConflict.json().error.code).toBe('IDEMPOTENCY_CONFLICT');

    // Installment #2 -> accumulates cleanly to 10000
    const pay2 = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/${subId}/payments`,
      headers: { cookie: world.adminCookie, 'idempotency-key': 'inst-2-key' },
      payload: {
        paymentStatus: 'paid',
        amountMinor: 6000,
        paymentReference: 'BNK-002',
        paymentMethod: 'pos',
      },
    });
    expect(pay2.statusCode).toBe(200);
    expect(pay2.json().subscription.paidAmountMinor).toBe(10000);

    // Partial refund -> reduces paidAmountMinor cleanly without deleting prior payment rows
    const refundRes = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/${subId}/payments`,
      headers: { cookie: world.adminCookie, 'idempotency-key': 'refund-1-key' },
      payload: {
        paymentStatus: 'refunded',
        amountMinor: 2000,
        paymentReference: 'REFUND-001',
      },
    });
    expect(refundRes.statusCode).toBe(200);
    expect(refundRes.json().subscription.paidAmountMinor).toBe(8000);

    // Upgrade via vendor request & pay separately on request -> preserves ALL prior historical rows
    const upReq = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/subscription/requests',
      headers: { cookie: seller.cookie },
      payload: { targetPlanId: proPlan.id, requestType: 'upgrade' },
    });
    expect(upReq.statusCode).toBe(201);
    const reqId = upReq.json().request.id as string;

    const reqPay = await h.app.inject({
      method: 'PATCH',
      url: `/api/admin/subscriptions/requests/${reqId}/payment`,
      headers: { cookie: world.adminCookie },
      payload: {
        paymentStatus: 'paid',
        paidAmountMinor: 25000,
        paymentReference: 'REQ-PREPAID-1',
        idempotencyKey: 'req-prepay-001',
      },
    });
    expect(reqPay.statusCode).toBe(200);

    // Approving already-paid request reuses the request's payment without creating duplicate 'paid' row
    const appUp = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/requests/${reqId}/approve`,
      headers: { cookie: world.adminCookie },
      payload: { decisionNote: 'اعتماد الترقية المدفوعة مسبقاً' },
    });
    expect(appUp.statusCode).toBe(200);
    expect(appUp.json().subscription.manualPaymentStatus).toBe('paid');
    expect(appUp.json().subscription.paidAmountMinor).toBe(25000);

    // Store history and seller ledger preserve all historical entries
    const hist = await h.app.inject({
      method: 'GET',
      url: `/api/admin/subscriptions/${subId}/history`,
      headers: { cookie: world.adminCookie },
    });
    expect(hist.statusCode).toBe(200);
    const ledgerPayments = hist.json().payments as Array<{ paymentStatus: string; amountMinor: number }>;
    expect(ledgerPayments.length).toBeGreaterThanOrEqual(5);
    expect(ledgerPayments.filter((p) => p.paymentStatus === 'paid').length).toBe(3);

    const sellerView = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/subscription',
      headers: { cookie: seller.cookie },
    });
    expect(sellerView.statusCode).toBe(200);
    expect((sellerView.json().payments as unknown[]).length).toBeGreaterThanOrEqual(5);

    // Admin reports & server-filtered payments ledger reflect accurate totals and city/plan filtering
    const reportsRes = await h.app.inject({
      method: 'GET',
      url: `/api/admin/subscriptions/reports?cityId=${world.cityId}`,
      headers: { cookie: world.adminCookie },
    });
    expect(reportsRes.statusCode).toBe(200);
    expect(reportsRes.json().revenue.confirmedByCurrency.SAR).toBeGreaterThanOrEqual(35000);
    expect(reportsRes.json().revenue.refundedByCurrency.SAR).toBeGreaterThanOrEqual(2000);
    expect((reportsRes.json().byCity as Array<{ cityId: string | null }>).some((c) => c.cityId === world.cityId)).toBe(true);
    expect((reportsRes.json().byPlan as Array<{ planId: string }>).some((p) => p.planId === proPlan.id)).toBe(true);

    const paymentsPage = await h.app.inject({
      method: 'GET',
      url: `/api/admin/subscriptions/payments?cityId=${world.cityId}&paymentStatus=paid&sortBy=amountMinor&sortDir=desc&limit=2&offset=0`,
      headers: { cookie: world.adminCookie },
    });
    expect(paymentsPage.statusCode).toBe(200);
    expect(paymentsPage.json().items.length).toBeLessThanOrEqual(2);
    expect(paymentsPage.json().total).toBeGreaterThanOrEqual(3);
  });

  it('enforces immutable 1-product = 1-slot rule under concurrent quota races, concurrent request approvals, unified storefront hiding, and expiry/sweep deduplication', async () => {
    const starterPlan = await createPlan({
      slug: 'm08-starter-3',
      name: 'باقة انطلاق ٣',
      planKind: 'free',
      priceMinor: 0,
      durationValue: 1,
      durationUnit: 'months',
      trialDays: 0,
      maxProducts: 3,
    });
    const smallPlan = await createPlan({
      slug: 'm08-tiny-1',
      name: 'باقة محدودة ١',
      planKind: 'paid',
      priceMinor: 4900,
      durationValue: 1,
      durationUnit: 'months',
      trialDays: 0,
      maxProducts: 1,
    });

    const seller = await enableVendor(h, world.adminCookie, 'quota', 'm08-quota', world.cityId);

    // Assign free plan -> defaults to 'not_required'
    const freeAssign = await h.app.inject({
      method: 'POST',
      url: '/api/admin/subscriptions/assign',
      headers: { cookie: world.adminCookie },
      payload: { storeId: seller.storeId, planId: starterPlan.id },
    });
    expect(freeAssign.statusCode).toBe(200);
    expect(freeAssign.json().subscription.manualPaymentStatus).toBe('not_required');

    // Create 1 variable product with 4 variants -> consumes ONLY 1 slot
    const varRes = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: seller.cookie },
      payload: {
        title: 'سجادة فاخرة متعددة',
        slug: 'm08-var-rug',
        productType: 'variable',
        categoryId: world.categoryId,
        variants: [
          { sku: 'RUG-1', color: 'أحمر', size: 'S', priceMinor: 10000, stockOnHand: 5 },
          { sku: 'RUG-2', color: 'أحمر', size: 'M', priceMinor: 12000, stockOnHand: 5 },
          { sku: 'RUG-3', color: 'أزرق', size: 'S', priceMinor: 10000, stockOnHand: 5 },
          { sku: 'RUG-4', color: 'أزرق', size: 'M', priceMinor: 12000, stockOnHand: 5 },
        ],
      },
    });
    expect(varRes.statusCode).toBe(201);
    const varProductId = varRes.json().product.id as string;

    await h.app.inject({ method: 'POST', url: `/api/vendor/products/${varProductId}/publish`, headers: { cookie: seller.cookie } });
    await h.app.inject({ method: 'POST', url: `/api/admin/products/${varProductId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });

    // Create 2nd rejected product (must NOT appear publicly even after recovery)
    const rejRes = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: seller.cookie },
      payload: {
        title: 'منتج مرفوض',
        slug: 'm08-rejected-prod',
        productType: 'simple',
        categoryId: world.categoryId,
        variants: [{ sku: 'REJ-1', priceMinor: 8000, stockOnHand: 3 }],
      },
    });
    expect(rejRes.statusCode).toBe(201);
    const rejId = rejRes.json().product.id as string;
    await h.app.inject({ method: 'POST', url: `/api/vendor/products/${rejId}/publish`, headers: { cookie: seller.cookie } });
    await h.app.inject({ method: 'POST', url: `/api/admin/products/${rejId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'reject', note: 'مرفوض إدارياً' } });

    // Concurrent quota race at maxProducts=3 (currently 2/3 used -> race 3 simultaneous creates: strictly 1 succeeds, 2 blocked)
    const raceCreates = await Promise.all(
      [1, 2, 3].map((idx) =>
        h.app.inject({
          method: 'POST',
          url: '/api/vendor/products',
          headers: { cookie: seller.cookie },
          payload: {
            title: `سباق الحد ${idx}`,
            slug: `m08-race-prod-${idx}`,
            productType: 'simple',
            categoryId: world.categoryId,
            variants: [{ sku: `RC-${idx}`, priceMinor: 5000, stockOnHand: 2 }],
          },
        }),
      ),
    );
    const createdWinners = raceCreates.filter((r) => r.statusCode === 201);
    const quotaRejected = raceCreates.filter((r) => r.statusCode === 409);
    expect(createdWinners.length).toBe(1);
    expect(quotaRejected.length).toBe(2);
    const thirdId = createdWinners[0]!.json().product.id as string;

    // Confirm published variable product is public across detail & store browse before downgrade
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-var-rug' })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/stores/m08-quota' })).statusCode).toBe(200);

    // Vendor requests downgrade to 1-product plan
    const req1 = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/subscription/requests',
      headers: { cookie: seller.cookie },
      payload: { targetPlanId: smallPlan.id, requestType: 'downgrade' },
    });
    expect(req1.statusCode).toBe(201);
    const reqId = req1.json().request.id as string;

    // Concurrent duplicate request submission blocked
    const dupReq = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/subscription/requests',
      headers: { cookie: seller.cookie },
      payload: { targetPlanId: starterPlan.id, requestType: 'renewal' },
    });
    expect(dupReq.statusCode).toBe(409);

    // Concurrent duplicate request approval -> strictly ONE succeeds (200), ONE conflicts (409)
    const [appA, appB] = await Promise.all([
      h.app.inject({
        method: 'POST',
        url: `/api/admin/subscriptions/requests/${reqId}/approve`,
        headers: { cookie: world.adminCookie },
        payload: {}, // No payment passed -> paid plan defaults to 'unpaid'
      }),
      h.app.inject({
        method: 'POST',
        url: `/api/admin/subscriptions/requests/${reqId}/approve`,
        headers: { cookie: world.adminCookie },
        payload: {},
      }),
    ]);
    const approvals = [appA, appB];
    const approvalSummary = approvals
      .map((r, idx) => `req#${idx}(${r.statusCode}): ${r.body}`)
      .join(' | ');
    expect(
      approvals.map((r) => r.statusCode).sort((a, b) => a - b),
      `Concurrent approvals must return strictly [200, 409]; got: ${approvalSummary}`,
    ).toEqual([200, 409]);
    const okApprove = approvals.find((r) => r.statusCode === 200)!;
    const conflictApprove = approvals.find((r) => r.statusCode === 409)!;
    expect(conflictApprove.json().error.code).toBe('REQUEST_ALREADY_DECIDED');
    expect(okApprove.json().excessProductsCount).toBe(2);
    expect(okApprove.json().subscription.manualPaymentStatus).toBe('unpaid');

    const raceHistRes = await h.app.inject({
      method: 'GET',
      url: `/api/admin/subscriptions/${okApprove.json().subscription.id}/history`,
      headers: { cookie: world.adminCookie },
    });
    expect(raceHistRes.statusCode).toBe(200);
    const raceHist = raceHistRes.json().history as Array<{ requestId: string | null; eventType: string }>;
    const racePays = raceHistRes.json().payments as Array<{ requestId: string | null }>;
    expect(raceHist.filter((entry) => entry.requestId === reqId && entry.eventType.startsWith('request_approved_')).length).toBe(1);
    expect(racePays.filter((pay) => pay.requestId === reqId).length).toBe(1);

    // Public endpoints hide store & products while over_limit, yet data remains intact
    expect((await h.app.inject({ method: 'GET', url: '/api/stores/m08-quota' })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-var-rug' })).statusCode).toBe(404);
    const browseWhileHidden = await h.app.inject({ method: 'GET', url: '/api/products?q=سجادة' });
    expect(browseWhileHidden.statusCode).toBe(200);
    expect((browseWhileHidden.json().items as Array<{ slug: string }>).some((p) => p.slug === 'm08-var-rug')).toBe(false);

    // Editing published product blocked while over_limit
    expect(
      (
        await h.app.inject({
          method: 'PATCH',
          url: `/api/vendor/products/${varProductId}`,
          headers: { cookie: seller.cookie },
          payload: { title: 'محاولة تعديل وقت التجاوز' },
        })
      ).statusCode,
    ).toBe(409);

    // Safe deletion remains enabled while over_limit and preserves legacy { deleted, mediaCleanupPending } contract
    const delThird = await h.app.inject({
      method: 'DELETE',
      url: `/api/vendor/products/${thirdId}`,
      headers: { cookie: seller.cookie },
    });
    expect(delThird.statusCode).toBe(200);
    expect(delThird.json()).toEqual({ deleted: true, mediaCleanupPending: false });
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-var-rug' })).statusCode).toBe(404);

    const delRej = await h.app.inject({
      method: 'DELETE',
      url: `/api/vendor/products/${rejId}`,
      headers: { cookie: seller.cookie },
    });
    expect(delRej.statusCode).toBe(200);
    expect(delRej.json()).toEqual({ deleted: true, mediaCleanupPending: false });
    const recoveredSub = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/subscription',
      headers: { cookie: seller.cookie },
    });
    expect(recoveredSub.statusCode).toBe(200);
    expect(recoveredSub.json().entitlement.isOverLimitBlocked).toBe(false);
    expect(recoveredSub.json().entitlement.excessProductsCount).toBe(0);
    expect((await h.app.inject({ method: 'GET', url: '/api/stores/m08-quota' })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-var-rug' })).statusCode).toBe(200);

    // Suspend hides store & blocks checkout/messaging/inquiries; reactivate restores
    const subId = okApprove!.json().subscription.id as string;
    await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/${subId}/suspend`,
      headers: { cookie: world.adminCookie },
      payload: { reason: 'مراجعة إدارية' },
    });
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-var-rug' })).statusCode).toBe(404);

    const customerReg = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'm08-cust@test.local', password: 'customer-password-1', displayName: 'عميل M08' },
    });
    expect(customerReg.statusCode).toBe(201);
    const customerCookie = cookieHeader(customerReg);
    const customerMe = await h.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: customerCookie },
    });
    expect(customerMe.statusCode).toBe(200);
    expect(customerMe.json().user.role).toBe('customer');

    const blockedMsgRes = await h.app.inject({
      method: 'POST',
      url: '/api/messages/threads',
      headers: { cookie: customerCookie },
      payload: { kind: 'customer_vendor', storeId: seller.storeId },
    });
    expect(blockedMsgRes.statusCode).toBe(404);
    expect(blockedMsgRes.json().error.code).toBe('STORE_NOT_FOUND');

    await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/${subId}/reactivate`,
      headers: { cookie: world.adminCookie },
      payload: { extendDays: 30 },
    });
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-var-rug' })).statusCode).toBe(200);

    // Force expiry in DB and trigger concurrent expiry sweeps -> deduped alert sent ONCE
    const cfg = loadConfig(process.env);
    const pool = createPool(cfg.databaseUrl, 2);
    const db = createDb(pool);
    try {
      await db.update(vendorSubscriptions).set({ expiresAt: new Date(Date.now() - 3600_000) }).where(eq(vendorSubscriptions.id, subId));
      await withNamedLock(pool, SWEEP_LOCK_NAME, 0, async () => {
        const blockedSweep = await h.app.inject({
          method: 'POST', url: '/api/admin/subscriptions/notifications/sweep', headers: { cookie: world.adminCookie },
        });
        expect(blockedSweep.statusCode).toBe(409);
        expect(blockedSweep.json().error.code).toBe('SWEEP_ALREADY_RUNNING');
      });
    } finally {
      await pool.end();
    }

    const [sw1, sw2] = await Promise.all([
      h.app.inject({
        method: 'POST',
        url: '/api/admin/subscriptions/notifications/sweep',
        headers: { cookie: world.adminCookie },
      }),
      h.app.inject({
        method: 'POST',
        url: '/api/admin/subscriptions/notifications/sweep',
        headers: { cookie: world.adminCookie },
      }),
    ]);
    const sweepOk = [sw1, sw2].find((r) => r.statusCode === 200);
    expect(sweepOk).toBeDefined();
    expect(sweepOk!.json().summary.transitionedExpired).toBeGreaterThanOrEqual(1);
    expect(sweepOk!.json().summary.expiredAlertsSent).toBeGreaterThanOrEqual(1);

    // Expired store is hidden publicly
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-var-rug' })).statusCode).toBe(404);

    // A newly initialized worker can sweep but cannot duplicate the committed alert.
    await h.restart();
    const sweep3 = await h.app.inject({
      method: 'POST',
      url: '/api/admin/subscriptions/notifications/sweep',
      headers: { cookie: world.adminCookie },
    });
    expect(sweep3.statusCode).toBe(200);
    expect(sweep3.json().summary.expiredAlertsSent).toBe(0);

    // Renewal extends expired/active subscription cleanly
    const renewReq = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/subscription/requests',
      headers: { cookie: seller.cookie },
      payload: { targetPlanId: smallPlan.id, requestType: 'renewal' },
    });
    expect(renewReq.statusCode).toBe(201);
    const renewApprove = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/requests/${renewReq.json().request.id}/approve`,
      headers: { cookie: world.adminCookie },
      payload: { paymentStatus: 'paid', paidAmountMinor: 4900, idempotencyKey: 'renew-paid-001' },
    });
    expect(renewApprove.statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-var-rug' })).statusCode).toBe(200);
  });

  it('enforces configurable registration fields, private verification documents ACL, and store approval doc gate', async () => {
    // Create peer vendor before enabling strict registration & document approval gates
    const otherVendor = await enableVendor(h, world.adminCookie, 'otherdoc', 'm08-otherdoc', world.cityId);

    const updateReg = await h.app.inject({
      method: 'PATCH',
      url: '/api/admin/subscriptions/registration-settings',
      headers: { cookie: world.adminCookie },
      payload: {
        requireDocumentsBeforeStoreApproval: true,
        fieldsConfig: {
          commercialRegNumber: 'required',
          taxNumber: 'not_required',
        },
      },
    });
    expect(updateReg.statusCode).toBe(200);

    // Registration missing required commercialRegNumber fails cleanly
    const badReg = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register-vendor',
      payload: {
        email: 'm08-doc-vendor@test.local',
        password: 'vendor-password-1',
        displayName: 'تاجر وثائق',
        storeName: 'متجر الوثائق',
        slug: 'm08-doc-store',
        cityId: world.cityId,
      },
    });
    expect(badReg.statusCode).toBe(400);

    // Registration with commercialRegNumber succeeds
    const goodReg = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register-vendor',
      payload: {
        email: 'm08-doc-vendor@test.local',
        password: 'vendor-password-1',
        displayName: 'تاجر وثائق',
        storeName: 'متجر الوثائق',
        slug: 'm08-doc-store',
        cityId: world.cityId,
        commercialRegNumber: 'CR-1010123456',
      },
    });
    expect(goodReg.statusCode).toBe(201);
    const vendorCookie = cookieHeader(goodReg);
    const storeId = goodReg.json().store.id as string;

    // Submit store for approval -> admin approve blocked until an approved document exists
    await h.app.inject({ method: 'POST', url: '/api/vendor/store/submit', headers: { cookie: vendorCookie } });
    const blockedApprove = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/review`,
      headers: { cookie: world.adminCookie },
      payload: { action: 'approve' },
    });
    expect(blockedApprove.statusCode).toBe(409);

    // Upload private PNG verification doc
    const invalidUpload = multipartFile('file', 'cr.pdf', 'application/pdf', PNG_BYTES);
    const rejectedUpload = await h.app.inject({
      method: 'POST', url: '/api/vendor/documents?docType=commercial_reg&label=السجل%20التجاري',
      headers: { ...invalidUpload.headers, cookie: vendorCookie }, payload: invalidUpload.payload,
    });
    expect(rejectedUpload.statusCode).toBe(400);
    const upload = multipartFile('file', 'cr.png', 'image/png', PNG_BYTES);
    const upRes = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/documents?docType=commercial_reg&label=السجل%20التجاري',
      headers: { ...upload.headers, cookie: vendorCookie },
      payload: upload.payload,
    });
    expect(upRes.statusCode).toBe(201);
    const doc = upRes.json().document as { id: string; downloadUrl: string };
    expect(doc.downloadUrl).toBe(`/api/vendor-documents/${doc.id}`);

    // Unauthenticated & other users cannot read private document
    expect((await h.app.inject({ method: 'GET', url: doc.downloadUrl })).statusCode).toBe(401);
    expect((await h.app.inject({ method: 'GET', url: doc.downloadUrl, headers: { cookie: otherVendor.cookie } })).statusCode).toBe(404);

    // Owner and admin CAN download private document
    const ownerDownload = await h.app.inject({ method: 'GET', url: doc.downloadUrl, headers: { cookie: vendorCookie } });
    expect(ownerDownload.statusCode).toBe(200);
    expect(ownerDownload.rawPayload).toEqual(PNG_BYTES);
    expect(ownerDownload.headers['content-disposition']).toMatch(/^attachment;/);
    expect(ownerDownload.headers['cache-control']).toContain('no-store');
    expect((await h.app.inject({ method: 'GET', url: doc.downloadUrl, headers: { cookie: world.adminCookie } })).statusCode).toBe(200);

    // Admin approves document -> now store approval succeeds
    const docApprove = await h.app.inject({
      method: 'POST',
      url: `/api/admin/vendors/documents/${doc.id}/review`,
      headers: { cookie: world.adminCookie },
      payload: { status: 'approved' },
    });
    expect(docApprove.statusCode).toBe(200);

    const storeApprove = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/review`,
      headers: { cookie: world.adminCookie },
      payload: { action: 'approve' },
    });
    expect(storeApprove.statusCode).toBe(200);
  });

  it('covers A03/A04/A08/A12/A13/A16/A20/A23/A24/A26/A27/A34/A35/A36 end-to-end', async () => {
    // Restore optional registration settings for clean legacy store setup
    expect(
      (
        await h.app.inject({
          method: 'PATCH',
          url: '/api/admin/subscriptions/registration-settings',
          headers: { cookie: world.adminCookie },
          payload: {
            requireActiveSubscription: false,
            requireDocumentsBeforeStoreApproval: false,
            fieldsConfig: { commercialRegNumber: 'optional', taxNumber: 'optional' },
          },
        })
      ).statusCode,
    ).toBe(200);

    // A27: Unauthorized users cannot mutate subscription plans or assignments
    const unauthPlan = await h.app.inject({
      method: 'POST',
      url: '/api/admin/subscriptions/plans',
      payload: { slug: 'unauth-plan', name: 'ممنوع', planKind: 'free', priceMinor: 0, durationValue: 1, durationUnit: 'months', maxProducts: 1 },
    });
    expect(unauthPlan.statusCode).toBe(401);

    // A35: Pre-existing store without a subscription keeps full access while requireActiveSubscription=false
    const legacy = await enableVendor(h, world.adminCookie, 'legacy', 'm08-legacy', world.cityId);
    const peer = await enableVendor(h, world.adminCookie, 'peer', 'm08-peer', world.cityId);

    const vendorUnauthorizedAdmin = await h.app.inject({
      method: 'POST',
      url: '/api/admin/subscriptions/plans',
      headers: { cookie: legacy.cookie },
      payload: { slug: 'vendor-forbidden', name: 'ممنوع', planKind: 'free', priceMinor: 0, durationValue: 1, durationUnit: 'months', maxProducts: 1 },
    });
    expect(vendorUnauthorizedAdmin.statusCode).toBe(403);

    const legacyBefore = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/subscription',
      headers: { cookie: legacy.cookie },
    });
    expect(legacyBefore.statusCode).toBe(200);
    expect(legacyBefore.json().entitlement.hasSubscription).toBe(false);
    expect(legacyBefore.json().entitlement.canBePublic).toBe(true);
    expect(legacyBefore.json().entitlement.canCreateProducts).toBe(true);
    expect((await h.app.inject({ method: 'GET', url: '/api/stores/m08-legacy' })).statusCode).toBe(200);

    // A08: Simple product consumes 1 slot; A34: Rejected product stays hidden after renewal
    const pubCreate = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: legacy.cookie },
      payload: {
        title: 'منتج منشور قديم',
        slug: 'm08-legacy-pub',
        productType: 'simple',
        categoryId: world.categoryId,
        variants: [{ sku: 'LEG-PUB-1', priceMinor: 9500, stockOnHand: 4 }],
      },
    });
    expect(pubCreate.statusCode).toBe(201);
    const pubId = pubCreate.json().product.id as string;
    const photo = multipartFile('file', 'product.png', 'image/png', PNG_BYTES);
    const uploadedPhoto = await h.app.inject({
      method: 'POST', url: `/api/vendor/products/${pubId}/images`,
      headers: { ...photo.headers, cookie: legacy.cookie }, payload: photo.payload,
    });
    expect(uploadedPhoto.statusCode).toBe(201);
    const productPhoto = uploadedPhoto.json().image;
    await h.app.inject({ method: 'POST', url: `/api/vendor/products/${pubId}/publish`, headers: { cookie: legacy.cookie } });
    await h.app.inject({ method: 'POST', url: `/api/admin/products/${pubId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });

    const rejCreate = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: legacy.cookie },
      payload: {
        title: 'منتج مرفوض محفوظ',
        slug: 'm08-legacy-rej',
        productType: 'simple',
        categoryId: world.categoryId,
        variants: [{ sku: 'LEG-REJ-1', priceMinor: 5500, stockOnHand: 2 }],
      },
    });
    expect(rejCreate.statusCode).toBe(201);
    const rejProdId = rejCreate.json().product.id as string;
    await h.app.inject({ method: 'POST', url: `/api/vendor/products/${rejProdId}/publish`, headers: { cookie: legacy.cookie } });
    await h.app.inject({ method: 'POST', url: `/api/admin/products/${rejProdId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'reject', note: 'مخالف للسياسة' } });

    const freeThreePlan = await createPlan({
      slug: 'm08-free-3',
      name: 'مجانية ٣ منتجات',
      planKind: 'free',
      priceMinor: 0,
      durationValue: 1,
      durationUnit: 'months',
      trialDays: 0,
      maxProducts: 3,
    });
    const twoSlotPlan = await createPlan({
      slug: 'm08-paid-2',
      name: 'باقة منتجين',
      planKind: 'paid',
      priceMinor: 7500,
      durationValue: 1,
      durationUnit: 'months',
      trialDays: 0,
      maxProducts: 2,
    });

    // A03 + A04 + A26: Free plan request, cross-vendor access blocked, admin rejection with reason
    const freeReq = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/subscription/requests',
      headers: { cookie: legacy.cookie },
      payload: { targetPlanId: freeThreePlan.id, requestType: 'free' },
    });
    expect(freeReq.statusCode).toBe(201);
    expect(freeReq.json().request.paymentStatus).toBe('not_required');
    const freeReqId = freeReq.json().request.id as string;

    const crossCancel = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/subscription/requests/${freeReqId}/cancel`,
      headers: { cookie: peer.cookie },
    });
    expect(crossCancel.statusCode).toBe(404);

    const rejReqRes = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/requests/${freeReqId}/reject`,
      headers: { cookie: world.adminCookie },
      payload: { rejectionReason: 'يرجى استكمال وصف المتجر أولاً' },
    });
    expect(rejReqRes.statusCode).toBe(200);
    expect(rejReqRes.json().request.requestStatus).toBe('rejected');
    expect(rejReqRes.json().request.rejectionReason).toBe('يرجى استكمال وصف المتجر أولاً');

    // Re-submit free plan and approve (2 of 3 slots counted)
    const freeReq2 = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/subscription/requests',
      headers: { cookie: legacy.cookie },
      payload: { targetPlanId: freeThreePlan.id, requestType: 'free' },
    });
    expect(freeReq2.statusCode).toBe(201);
    const freeApp2 = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/requests/${freeReq2.json().request.id}/approve`,
      headers: { cookie: world.adminCookie },
      payload: {},
    });
    expect(freeApp2.statusCode).toBe(200);
    const legacySubId = freeApp2.json().subscription.id as string;

    // A20: Downgrade to smaller plan within quota (2/2) succeeds without over-limit block
    const downOkReq = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/subscription/requests',
      headers: { cookie: legacy.cookie },
      payload: { targetPlanId: twoSlotPlan.id, requestType: 'downgrade' },
    });
    expect(downOkReq.statusCode).toBe(201);
    const downOkApp = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/requests/${downOkReq.json().request.id}/approve`,
      headers: { cookie: world.adminCookie },
      payload: {},
    });
    expect(downOkApp.statusCode).toBe(200);
    expect(downOkApp.json().excessProductsCount).toBe(0);
    expect((await h.app.inject({ method: 'GET', url: '/api/stores/m08-legacy' })).statusCode).toBe(200);

    // A36: Duplicating a product at quota limit (2/2) is blocked server-side
    const dupBlocked = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${pubId}/duplicate`,
      headers: { cookie: legacy.cookie },
    });
    expect(dupBlocked.statusCode).toBe(409);
    const peerProduct = await h.app.inject({
      method: 'POST', url: '/api/vendor/products', headers: { cookie: peer.cookie },
      payload: { title: 'منتج لمتجر آخر', slug: 'm08-peer-product', categoryId: world.categoryId,
        productType: 'simple', variants: [{ sku: 'PEER-1', priceMinor: 4000, stockOnHand: 1 }] },
    });
    expect(peerProduct.statusCode).toBe(201);
    const forbiddenTransfer = await h.app.inject({
      method: 'PATCH', url: `/api/admin/products/${peerProduct.json().product.id}`,
      headers: { cookie: world.adminCookie }, payload: { storeId: legacy.storeId },
    });
    expect(forbiddenTransfer.statusCode).toBe(409);

    // A24: Expiring-soon notification sent once inside warning window (+3 days)
    const cfg = loadConfig(process.env);
    const pool = createPool(cfg.databaseUrl, 2);
    const db = createDb(pool);
    try {
      await db
        .update(vendorSubscriptions)
        .set({ expiresAt: new Date(Date.now() + 3 * 24 * 3600_000) })
        .where(eq(vendorSubscriptions.id, legacySubId));

      const warnSweep = await h.app.inject({
        method: 'POST',
        url: '/api/admin/subscriptions/notifications/sweep',
        headers: { cookie: world.adminCookie },
      });
      expect(warnSweep.statusCode).toBe(200);
      expect(warnSweep.json().summary.warningsSent).toBeGreaterThanOrEqual(1);

      const notifRes = await h.app.inject({
        method: 'GET',
        url: '/api/vendor/subscription/notifications',
        headers: { cookie: legacy.cookie },
      });
      expect(notifRes.statusCode).toBe(200);
      expect((notifRes.json().notifications as Array<{ eventType: string }>).some((n) => n.eventType === 'expiring_soon')).toBe(true);

      // A12, A13, A16, A23: Expired vendor can sign in & read own products, cannot create/edit, data stays intact
      await db
        .update(vendorSubscriptions)
        .set({ expiresAt: new Date(Date.now() - 3600_000) })
        .where(eq(vendorSubscriptions.id, legacySubId));
    } finally {
      await pool.end();
    }

    await h.restart();
    const expiredLogin = await h.app.inject({
      method: 'POST', url: '/api/auth/login',
      payload: { email: 'vendor-m08-legacy@catalog.test', password: 'vendor-password-1' },
    });
    expect(expiredLogin.statusCode).toBe(200);
    const expiredCookie = cookieHeader(expiredLogin);
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/subscription', headers: { cookie: expiredCookie } })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/dashboard', headers: { cookie: expiredCookie } })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-legacy-pub' })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'GET', url: '/api/stores/m08-legacy' })).statusCode).toBe(404);
    const retainedPhoto = await h.app.inject({ method: 'GET', url: `/${productPhoto.path}` });
    expect(retainedPhoto.statusCode).toBe(200);
    expect(retainedPhoto.rawPayload).toEqual(PNG_BYTES);

    const blockedCreate = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: legacy.cookie },
      payload: {
        title: 'منتج ممنوع بعد الانتهاء',
        slug: 'm08-expired-new',
        productType: 'simple',
        categoryId: world.categoryId,
        variants: [{ sku: 'EXP-1', priceMinor: 4000, stockOnHand: 1 }],
      },
    });
    expect(blockedCreate.statusCode).toBe(409);

    const blockedEdit = await h.app.inject({
      method: 'PATCH',
      url: `/api/vendor/products/${pubId}`,
      headers: { cookie: legacy.cookie },
      payload: { title: 'تعديل مرفوض' },
    });
    expect(blockedEdit.statusCode).toBe(409);

    // Products remain preserved (not deleted automatically)
    const retainedProduct = await h.app.inject({ method: 'GET', url: `/api/vendor/products/${pubId}`, headers: { cookie: expiredCookie } });
    expect(retainedProduct.statusCode).toBe(200);
    expect(retainedProduct.json().images).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: productPhoto.id, path: productPhoto.path }),
    ]));
    expect((await h.app.inject({ method: 'GET', url: `/api/vendor/products/${rejProdId}`, headers: { cookie: legacy.cookie } })).statusCode).toBe(200);

    // A18 & A34: After renewal approval, published product returns 200 while rejected product remains hidden (404)
    const legacyRenew = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/subscription/requests',
      headers: { cookie: legacy.cookie },
      payload: { targetPlanId: twoSlotPlan.id, requestType: 'renewal' },
    });
    expect(legacyRenew.statusCode).toBe(201);
    const legacyRenewApp = await h.app.inject({
      method: 'POST',
      url: `/api/admin/subscriptions/requests/${legacyRenew.json().request.id}/approve`,
      headers: { cookie: world.adminCookie },
      payload: { paymentStatus: 'paid', paidAmountMinor: 7500, idempotencyKey: 'legacy-renew-001' },
    });
    expect(legacyRenewApp.statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-legacy-pub' })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m08-legacy-rej' })).statusCode).toBe(404);
    const rejAfterRenew = await h.app.inject({
      method: 'GET',
      url: `/api/vendor/products/${rejProdId}`,
      headers: { cookie: legacy.cookie },
    });
    expect(rejAfterRenew.statusCode).toBe(200);
    expect(rejAfterRenew.json().product.editorialStatus).toBe('rejected');
  });

  it('retains one failed notification and lets only an admin recover it exactly once', async () => {
    const seller = await enableVendor(h, world.adminCookie, 'retry', 'm08-notification-retry', world.cityId);
    const pool = createPool(loadConfig(process.env).databaseUrl, 4);
    const db = createDb(pool);
    try {
      const input = { storeId: seller.storeId, eventType: 'request_approved' as const, dedupeKey: 'm08-retry-original' };
      const initial = await dispatchSubscriptionNotification(db, { ...input, dedupeKey: 'm08-retry-thread-setup' });
      expect(initial.sent).toBe(true);
      expect(initial.threadId).toBeTruthy();
      const threadId = initial.threadId!;
      await db.update(messageThreads).set({ status: 'closed' }).where(eq(messageThreads.id, threadId));
      await expect(dispatchSubscriptionNotification(db, input)).rejects.toMatchObject({ code: 'THREAD_CLOSED' });

      const list = '/api/admin/subscriptions/notifications/failed';
      expect((await h.app.inject({ method: 'GET', url: list, headers: { cookie: seller.cookie } })).statusCode).toBe(403);
      const failedList = await h.app.inject({ method: 'GET', url: list, headers: { cookie: world.adminCookie } });
      expect(failedList.statusCode).toBe(200);
      const failures = failedList.json().notifications.filter((row: { storeId: string }) => row.storeId === seller.storeId);
      expect(failures).toHaveLength(1);
      expect(failures[0].messageEntryId).toBeNull();
      const retryUrl = `/api/admin/subscriptions/notifications/${failures[0].id}/retry`;

      await db.update(messageThreads).set({ status: 'open' }).where(eq(messageThreads.id, threadId));
      const results = await Promise.all([1, 2].map(() => h.app.inject({
        method: 'POST', url: retryUrl, headers: { cookie: world.adminCookie },
      })));
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 409]);
      const rows = await db.select().from(subscriptionNotificationLogs).where(eq(subscriptionNotificationLogs.dedupeKey, input.dedupeKey));
      expect(rows).toEqual([expect.objectContaining({ id: failures[0].id, status: 'sent', threadId, messageEntryId: expect.any(String) })]);
      const threadMessages = await db.select({ id: messageEntries.id }).from(messageEntries).where(eq(messageEntries.threadId, threadId));
      expect(threadMessages.map(row => row.id).sort()).toEqual([initial.messageEntryId, rows[0]!.messageEntryId].sort());
    } finally {
      await pool.end();
    }
  });

  it('remains strictly deterministic ([200, 409], single subscription/payment/history) across repeated concurrent approval rounds on MariaDB', async () => {
    const repeatPlan = await createPlan({
      slug: 'm08-repeat-race-plan',
      name: 'باقة اختبار التزامن المتكرر',
      planKind: 'paid',
      priceMinor: 8900,
      durationValue: 1,
      durationUnit: 'months',
      trialDays: 0,
      maxProducts: 5,
    });
    const vendor = await enableVendor(h, world.adminCookie, 'repeatrace', 'm08-repeat-race', world.cityId);

    const initAssign = await h.app.inject({
      method: 'POST',
      url: '/api/admin/subscriptions/assign',
      headers: { cookie: world.adminCookie },
      payload: { storeId: vendor.storeId, planId: repeatPlan.id },
    });
    expect(initAssign.statusCode).toBe(200);
    const subId = initAssign.json().subscription.id as string;

    for (let round = 1; round <= 6; round += 1) {
      const submitRes = await h.app.inject({
        method: 'POST',
        url: '/api/vendor/subscription/requests',
        headers: { cookie: vendor.cookie },
        payload: { targetPlanId: repeatPlan.id, requestType: 'renewal' },
      });
      expect(submitRes.statusCode, `round ${round} request submit`).toBe(201);
      const roundReqId = submitRes.json().request.id as string;

      const [resA, resB] = await Promise.all([
        h.app.inject({
          method: 'POST',
          url: `/api/admin/subscriptions/requests/${roundReqId}/approve`,
          headers: { cookie: world.adminCookie },
          payload: {},
        }),
        h.app.inject({
          method: 'POST',
          url: `/api/admin/subscriptions/requests/${roundReqId}/approve`,
          headers: { cookie: world.adminCookie },
          payload: {},
        }),
      ]);

      const pair = [resA, resB];
      const diag = pair.map((r, i) => `req#${i}(${r.statusCode}): ${r.body}`).join(' | ');
      expect(
        pair.map((r) => r.statusCode).sort((a, b) => a - b),
        `round ${round} concurrent approval failed: ${diag}`,
      ).toEqual([200, 409]);

      const winner = pair.find((r) => r.statusCode === 200)!;
      const loser = pair.find((r) => r.statusCode === 409)!;
      expect(loser.json().error.code).toBe('REQUEST_ALREADY_DECIDED');
      expect(winner.json().subscription.id).toBe(subId);
      expect(winner.json().subscription.manualPaymentStatus).toBe('unpaid');

      const histRes = await h.app.inject({
        method: 'GET',
        url: `/api/admin/subscriptions/${subId}/history`,
        headers: { cookie: world.adminCookie },
      });
      expect(histRes.statusCode).toBe(200);
      const historyRows = histRes.json().history as Array<{ requestId: string | null; eventType: string }>;
      const paymentRows = histRes.json().payments as Array<{ requestId: string | null }>;
      expect(
        historyRows.filter((entry) => entry.requestId === roundReqId && entry.eventType.startsWith('request_approved_')).length,
        `round ${round} must write exactly 1 approval history row`,
      ).toBe(1);
      expect(
        paymentRows.filter((pay) => pay.requestId === roundReqId).length,
        `round ${round} must write exactly 1 payment ledger row`,
      ).toBe(1);
    }

    const cfg = loadConfig(process.env);
    const pool = createPool(cfg.databaseUrl, 2);
    const db = createDb(pool);
    try {
      const storeSubs = await db
        .select({ id: vendorSubscriptions.id })
        .from(vendorSubscriptions)
        .where(eq(vendorSubscriptions.storeId, vendor.storeId));
      expect(storeSubs.length).toBe(1);
    } finally {
      await pool.end();
    }
  });
});
