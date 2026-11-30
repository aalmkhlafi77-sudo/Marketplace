/**
 * Codex round-3 exposure tests — the six review items:
 *  1. multi-vendor split by per-line store snapshot (exact DEC-17 numbers)
 *  2. actor-scoped idempotency: isolation, replay-without-reprice
 *  3. store sell-eligibility ≠ visibility; DirectContact blocks checkout
 *  4. inbox mark+effect atomic per consumer (real effects, not row counts)
 *  5. admin-verified payment proof (unique scoped reference)
 *  6. late-success recording + Reservations TTL/cancel identities
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { createHarness, cookieHeader, type Harness } from '../support/harness.js';
import { mysqlRows } from '../support/mysql-result.js';
import { approveSubmittedProduct, bootstrapCatalogWorld, enableVendor, type World } from '../support/fixtures.js';
import { auditLog, orders, stores, variants } from '../../src/db/schema.mysql.js';
import { expireReservations } from '../../src/modules/commerce/routes/checkout.js';

let h: Harness;
let world: World;
let adminCookie = '';
let buyer1 = '';
let buyer2 = '';
let vendorA: { cookie: string; storeId: string };
let vendorB: { cookie: string; storeId: string };
let variantA = '';
let variantB = '';

async function registerCustomer(email: string): Promise<string> {
  await h.app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { email, password: 'buyer-password-1', displayName: 'مشترٍ' },
  });
  const login = await h.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password: 'buyer-password-1' },
  });
  expect(login.statusCode).toBe(200);
  return cookieHeader(login);
}

async function post(
  url: string,
  cookie: string,
  payload?: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  return h.app.inject({
    method: 'POST',
    url,
    headers: { cookie, ...headers },
    payload: payload ?? {},
  });
}

async function createOrder(
  cookie: string,
  body: Record<string, unknown>,
  key?: string,
) {
  const headers: Record<string, string> = {};
  if (key) headers['idempotency-key'] = key;
  return post('/api/checkout/orders', cookie, body, headers);
}

async function quote(cookie: string, items: Array<{ variantId: string; qty: number }>) {
  return post('/api/checkout/quote', cookie, { items });
}

async function createPublishedProduct(
  cookie: string,
  sku: string,
  priceMinor: number,
  stockOnHand: number,
  title: string,
): Promise<string> {
  const created = await h.app.inject({
    method: 'POST',
    url: '/api/vendor/products',
    headers: { cookie },
    payload: {
      title,
      categoryId: world.categoryId,
      cityId: world.cityId,
      variants: [{ sku, color: 'أزرق', size: 'M', priceMinor, stockOnHand }],
    },
  });
  expect(created.statusCode).toBe(201);
  const productId = created.json().product.id;
  const publish = await h.app.inject({
    method: 'POST',
    url: `/api/vendor/products/${productId}/publish`,
    headers: { cookie },
  });
  expect(publish.statusCode).toBe(200);
  await approveSubmittedProduct(h, adminCookie, productId);
  return created.json().variants[0].id as string;
}

async function balanceNet(accountCode: string): Promise<number> {
  const res = await h.app.db.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN postings.side = 'debit' THEN postings.amount_minor END), 0) -
      COALESCE(SUM(CASE WHEN postings.side = 'credit' THEN postings.amount_minor END), 0) AS d
    FROM postings
    JOIN journals ON postings.journal_id = journals.id
    JOIN accounts ON postings.account_id = accounts.id
    WHERE accounts.code = ${accountCode}`);
  const rows = mysqlRows<{ d: string | number }>(res);
  return Number(rows[0]?.d ?? 0);
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);
  adminCookie = world.adminCookie;
  vendorA = await enableVendor(h, adminCookie, 'a', 'r3-vendor-a', world.cityId);
  vendorB = await enableVendor(h, adminCookie, 'b', 'r3-vendor-b', world.cityId);
  buyer1 = await registerCustomer('buyer1@round3.test');
  buyer2 = await registerCustomer('buyer2@round3.test');
  // round-3 exact numbers: A=10000, B=5000
  variantA = await createPublishedProduct(vendorA.cookie, 'R3-A', 10_000, 10, 'منتج ر3 أ');
  variantB = await createPublishedProduct(vendorB.cookie, 'R3-B', 5_000, 5, 'منتج ر3 ب');
}, 60_000);

afterAll(async () => {
  await h?.close();
});

describe('R3-1 multi-vendor split (per-line store snapshot, DEC-17)', () => {
  it('A=10000 + B=5000 at 3%: capture 15000 → A 9700, B 4850, platform 450', async () => {
    const q = await quote(buyer1, [
      { variantId: variantA, qty: 1 },
      { variantId: variantB, qty: 1 },
    ]);
    expect(q.statusCode).toBe(200);
    const body = q.json();
    expect(body.totals.totalMinor).toBe(15_000);
    const orderRes = await createOrder(buyer1, {
      quoteHash: body.quoteHash,
      items: [
        { variantId: variantA, qty: 1 },
        { variantId: variantB, qty: 1 },
      ],
    });
    expect(orderRes.statusCode).toBe(201);
    const opId = orderRes.json().operation.id;
    const cap = await post(`/api/admin/payments/${opId}/confirm`, adminCookie, {
      proofRef: 'R3-SPLIT-1',
    });
    expect(cap.statusCode).toBe(200);

    expect(await balanceNet(`vendor_payable:${vendorA.storeId}`)).toBe(-9_700);
    expect(await balanceNet(`vendor_payable:${vendorB.storeId}`)).toBe(-4_850);
    expect(await balanceNet('platform_revenue')).toBe(-450);
    expect(await balanceNet('platform_cash')).toBe(15_000);
  });
});

describe('R3-2 actor-scoped idempotency', () => {
  it('same raw key, two buyers → two distinct orders (no cross-buyer leak)', async () => {
    const bodyA = (await quote(buyer1, [{ variantId: variantA, qty: 1 }])).json();
    const bodyB = (await quote(buyer2, [{ variantId: variantB, qty: 2 }])).json();
    const o1 = await createOrder(
      buyer1,
      { quoteHash: bodyA.quoteHash, items: [{ variantId: variantA, qty: 1 }] },
      'shared-key-iso',
    );
    const o2 = await createOrder(
      buyer2,
      { quoteHash: bodyB.quoteHash, items: [{ variantId: variantB, qty: 2 }] },
      'shared-key-iso',
    );
    expect(o1.statusCode).toBe(201);
    expect(o2.statusCode).toBe(201);
    expect(o1.json().order.id).not.toBe(o2.json().order.id);
    // buyer2 cannot read buyer1's order
    const cross = await h.app.inject({
      method: 'GET',
      url: `/api/checkout/orders/${o1.json().order.id}`,
      headers: { cookie: buyer2 },
    });
    expect(cross.statusCode).toBe(404);
  });

  it('concurrent exact replay recovers the winner without a second reservation', async () => {
    const q = await quote(buyer1, [{ variantId: variantA, qty: 1 }]);
    const body = {
      quoteHash: q.json().quoteHash,
      items: [{ variantId: variantA, qty: 1 }],
    };
    const [a, b] = await Promise.all([
      createOrder(buyer1, body, 'r3-concurrent-replay'),
      createOrder(buyer1, body, 'r3-concurrent-replay'),
    ]);
    expect([a.statusCode, b.statusCode].sort(), JSON.stringify([a.json(), b.json()])).toEqual([200, 201]);
    expect(a.json().order.id).toBe(b.json().order.id);
    const rows = await h.app.db.execute(sql`
      SELECT COUNT(*) AS n FROM reservations
      WHERE order_id = ${a.json().order.id} AND status = 'active'`);
    expect(Number(mysqlRows<{ n: string | number }>(rows)[0]!.n)).toBe(1);
  });

  it('exact replay after capture + price change → stored result, no reprice', async () => {
    const q = await quote(buyer1, [{ variantId: variantB, qty: 1 }]);
    const body = q.json();
    const orderRes = await createOrder(
      buyer1,
      { quoteHash: body.quoteHash, items: [{ variantId: variantB, qty: 1 }] },
      'replay-after-capture',
    );
    expect(orderRes.statusCode).toBe(201);
    const orderId = orderRes.json().order.id;
    const cap = await post(
      `/api/admin/payments/${orderRes.json().operation.id}/confirm`,
      adminCookie,
      { proofRef: 'R3-REPLAY-1' },
    );
    expect(cap.statusCode).toBe(200);

    // price changes AFTER capture — replay must NOT re-price the stored order
    await h.app.db
      .update(variants)
      .set({ priceMinor: 99_999 })
      .where(eq(variants.id, variantB));

    const replay = await createOrder(
      buyer1,
      { quoteHash: body.quoteHash, items: [{ variantId: variantB, qty: 1 }] },
      'replay-after-capture',
    );
    expect(replay.statusCode).toBe(200);
    expect(replay.json().replayed).toBe(true);
    expect(replay.json().order.id).toBe(orderId);
    const v = await h.app.db.select().from(variants).where(eq(variants.id, variantB));
    expect(v[0]!.priceMinor).toBe(99_999);
  });
});

describe('R3-5 payment proof (admin-verified, unique scoped reference)', () => {
  it('one transfer ref cannot capture two orders', async () => {
    const q1 = await quote(buyer1, [{ variantId: variantA, qty: 1 }]);
    const o1 = await createOrder(buyer1, {
      quoteHash: q1.json().quoteHash,
      items: [{ variantId: variantA, qty: 1 }],
    });
    const q2 = await quote(buyer1, [{ variantId: variantA, qty: 1 }]);
    const o2 = await createOrder(buyer1, {
      quoteHash: q2.json().quoteHash,
      items: [{ variantId: variantA, qty: 1 }],
    });
    const cap1 = await post(
      `/api/admin/payments/${o1.json().operation.id}/confirm`,
      adminCookie,
      { proofRef: 'ONE-TRANSFER-REF' },
    );
    expect(cap1.statusCode).toBe(200);
    const cap2 = await post(
      `/api/admin/payments/${o2.json().operation.id}/confirm`,
      adminCookie,
      { proofRef: 'ONE-TRANSFER-REF' },
    );
    expect(cap2.statusCode).toBe(409);
    expect(cap2.json().error.code).toBe('PROOF_REF_REUSED');

    // The same reference in live scope is distinct from Sandbox scope.
    const q3 = await quote(buyer1, [{ variantId: variantA, qty: 1 }]);
    const o3 = await createOrder(buyer1, {
      quoteHash: q3.json().quoteHash,
      items: [{ variantId: variantA, qty: 1 }],
    });
    const live = await post(
      `/api/admin/payments/${o3.json().operation.id}/confirm`,
      adminCookie,
      { proofRef: 'ONE-TRANSFER-REF', sandbox: false },
    );
    expect(live.statusCode).toBe(200);
  });

  it('confirm without proof refused; non-admin cannot confirm', async () => {
    const q = await quote(buyer1, [{ variantId: variantA, qty: 1 }]);
    const o = await createOrder(buyer1, {
      quoteHash: q.json().quoteHash,
      items: [{ variantId: variantA, qty: 1 }],
    });
    const opId = o.json().operation.id;
    const noProof = await post(`/api/admin/payments/${opId}/confirm`, adminCookie, {});
    expect(noProof.statusCode).toBe(400);
    const asBuyer = await post(`/api/admin/payments/${opId}/confirm`, buyer1, {
      proofRef: 'X-1',
    });
    expect(asBuyer.statusCode).toBe(403);
  });

  it('Unknown → failed requires matching evidence (reason alone refused)', async () => {
    const q = await quote(buyer1, [{ variantId: variantA, qty: 1 }]);
    const o = await createOrder(buyer1, {
      quoteHash: q.json().quoteHash,
      items: [{ variantId: variantA, qty: 1 }],
    });
    const opId = o.json().operation.id;
    const noProof = await post(`/api/admin/payments/${opId}/fail`, adminCookie, {
      reason: 'just because',
    });
    expect(noProof.statusCode).toBe(400);
    const withProof = await post(`/api/admin/payments/${opId}/fail`, adminCookie, {
      reason: 'transfer not received',
      proofRef: 'NF-001',
      sandbox: true,
    });
    expect(withProof.statusCode).toBe(200);
    expect(withProof.json().operation.status).toBe('failed');
  });
});

describe('R3-6 late success + reservations TTL/identity/cancel', () => {
  it('release A → B buys last unit → A pays late: recorded, no double sale', async () => {
    await h.app.db
      .update(variants)
      .set({ priceMinor: 10_000, stockOnHand: 1, stockReserved: 0 })
      .where(eq(variants.id, variantA));

    const qA = await quote(buyer1, [{ variantId: variantA, qty: 1 }]);
    const orderA = await createOrder(
      buyer1,
      { quoteHash: qA.json().quoteHash, items: [{ variantId: variantA, qty: 1 }] },
      'late-A',
    );
    expect(orderA.statusCode).toBe(201);
    const opA = orderA.json().operation.id;

    const fail = await post(`/api/admin/payments/${opA}/fail`, adminCookie, {
      reason: 'first attempt bounced',
      proofRef: 'LATE-FAIL-1',
    });
    expect(fail.statusCode).toBe(200);
    let v = await h.app.db.select().from(variants).where(eq(variants.id, variantA));
    expect(v[0]!.stockOnHand).toBe(1);
    expect(v[0]!.stockReserved).toBe(0);

    // B buys the LAST unit
    const qB = await quote(buyer2, [{ variantId: variantA, qty: 1 }]);
    const orderB = await createOrder(
      buyer2,
      { quoteHash: qB.json().quoteHash, items: [{ variantId: variantA, qty: 1 }] },
      'late-B',
    );
    expect(orderB.statusCode).toBe(201);
    const capB = await post(
      `/api/admin/payments/${orderB.json().operation.id}/confirm`,
      adminCookie,
      { proofRef: 'LATE-B-1' },
    );
    expect(capB.statusCode).toBe(200);
    v = await h.app.db.select().from(variants).where(eq(variants.id, variantA));
    expect(v[0]!.stockOnHand).toBe(0); // sold exactly once

    // A's money arrives LATE with proof + explicit resolution
    const late = await post(`/api/admin/payments/${opA}/confirm`, adminCookie, {
      proofRef: 'LATE-SUCCESS-1',
      resolution: 're_reserve',
    });
    if (late.statusCode === 409) {
      expect(late.json().error.code).toBe('STOCK_UNAVAILABLE');
      expect(late.json().error.details.recorded).toBe(true);
    } else {
      expect(late.statusCode).toBe(200);
      expect(late.json().path).toBe('settlement_required');
    }
    v = await h.app.db.select().from(variants).where(eq(variants.id, variantA));
    expect(v[0]!.stockOnHand).toBe(0); // B's sale untouched
    // capture evidence for A is not lost: attempt row with the proof exists
    const attempts = await h.app.db.execute(sql`
      SELECT id FROM payment_attempts
      WHERE operation_id = ${opA} AND provider_ref = 'LATE-SUCCESS-1'`);
    const attemptRows = mysqlRows(attempts);
    expect(attemptRows.length).toBeGreaterThan(0);
  });

  it('late success with free stock → atomic re-reserve + fresh capturable operation', async () => {
    await h.app.db
      .update(variants)
      .set({ priceMinor: 10_000, stockOnHand: 1, stockReserved: 0 })
      .where(eq(variants.id, variantA));
    const q = await quote(buyer1, [{ variantId: variantA, qty: 1 }]);
    const o = await createOrder(
      buyer1,
      { quoteHash: q.json().quoteHash, items: [{ variantId: variantA, qty: 1 }] },
      'late-free',
    );
    const opId = o.json().operation.id;
    const fail = await post(`/api/admin/payments/${opId}/fail`, adminCookie, {
      reason: 'timeout first',
      proofRef: 'LF-FAIL-1',
    });
    expect(fail.statusCode).toBe(200);

    const late = await post(`/api/admin/payments/${opId}/confirm`, adminCookie, {
      proofRef: 'LF-SUCCESS-1',
      resolution: 're_reserve',
    });
    expect(late.statusCode).toBe(200);
    expect(late.json().path).toBe('re_reserved');
    const newOp = late.json().newOperationId;
    const cap = await post(`/api/admin/payments/${newOp}/confirm`, adminCookie, {
      proofRef: 'LF-CAP-1',
    });
    expect(cap.statusCode).toBe(200);
    const v = await h.app.db.select().from(variants).where(eq(variants.id, variantA));
    expect(v[0]!.stockOnHand).toBe(0); // sold once
  });

  it('reservation rows have identity; buyer cancel releases stock explicitly', async () => {
    await h.app.db
      .update(variants)
      .set({ priceMinor: 10_000, stockOnHand: 1, stockReserved: 0 })
      .where(eq(variants.id, variantB));
    const q = await quote(buyer1, [{ variantId: variantB, qty: 1 }]);
    const o = await createOrder(
      buyer1,
      { quoteHash: q.json().quoteHash, items: [{ variantId: variantB, qty: 1 }] },
      'cancel-res',
    );
    const orderId = o.json().order.id;
    const before = await h.app.db.execute(sql`
      SELECT id, status FROM reservations WHERE order_id = ${orderId}`);
    expect(mysqlRows(before).length).toBe(1);

    const cancel = await post(`/api/checkout/orders/${orderId}/cancel`, buyer1);
    expect(cancel.statusCode).toBe(200);
    const after = await h.app.db.execute(sql`
      SELECT status FROM reservations WHERE order_id = ${orderId}`);
    const rows = mysqlRows<{ status: string }>(after);
    expect(rows[0]!.status).toBe('released');
    const v = await h.app.db.select().from(variants).where(eq(variants.id, variantB));
    expect(v[0]!.stockReserved).toBe(0);
    const ord = await h.app.db.select().from(orders).where(eq(orders.id, orderId));
    expect(ord[0]!.status).toBe('cancelled');
  });

  it('TTL expiry releases the hold and cancels the order with a reason', async () => {
    await h.app.db
      .update(variants)
      .set({ priceMinor: 10_000, stockOnHand: 1, stockReserved: 0 })
      .where(eq(variants.id, variantB));
    const q = await quote(buyer1, [{ variantId: variantB, qty: 1 }]);
    const o = await createOrder(
      buyer1,
      { quoteHash: q.json().quoteHash, items: [{ variantId: variantB, qty: 1 }] },
      'ttl-res',
    );
    const orderId = o.json().order.id;
    await h.app.db.execute(sql`
      UPDATE reservations SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
      WHERE order_id = ${orderId} AND status = 'active'`);
    const expired = await expireReservations(h.app.db);
    expect(expired).toBeGreaterThan(0);
    const rows = await h.app.db.execute(sql`
      SELECT status FROM reservations WHERE order_id = ${orderId}`);
    expect(
      mysqlRows<{ status: string }>(rows)[0]!.status,
    ).toBe('expired');
    const ord = await h.app.db.select().from(orders).where(eq(orders.id, orderId));
    expect(ord[0]!.status).toBe('cancelled');
    expect(ord[0]!.failureReason).toBe('reservation_expired');
    const v = await h.app.db.select().from(variants).where(eq(variants.id, variantB));
    expect(v[0]!.stockReserved).toBe(0); // stock freed
  });
});

describe('R3-4 inbox mark + effect atomically (real effects)', () => {
  it('crash before commit loses mark AND effect; consumers independent', async () => {
    const { withInbox, isProcessed, enqueueOutbox } = await import(
      '../../src/modules/finance/outbox.js'
    );
    const { id } = await enqueueOutbox(h.app.db, {
      topic: 'journal.posted',
      aggregateType: 'journal',
      aggregateId: 'r3-inbox',
      payload: {},
    });

    const effectCount = async (consumerId: string) => {
      const rows = await h.app.db
        .select({ id: auditLog.id })
        .from(auditLog)
        .where(eq(auditLog.entityId, `${id}:${consumerId}`));
      return rows.length;
    };
    const effect = (consumerId: string) => async (tx: typeof h.app.db) => {
      await tx.insert(auditLog).values({
        action: 'test.inbox_effect',
        entity: 'outbox_event',
        entityId: `${id}:${consumerId}`,
        details: { consumerId },
      });
    };

    // crash inside the effect → whole txn rolls back: NO mark, NO DB effect
    const crashed = await withInbox(
      h.app.db,
      id,
      'journal.posted',
      'consumer-1',
      async (tx) => {
        await effect('consumer-1')(tx);
        throw new Error('simulated crash before commit');
      },
    ).catch(() => 'crashed' as const);
    expect(crashed).toBe('crashed');
    expect(await isProcessed(h.app.db, id, 'consumer-1')).toBe(false);
    expect(await effectCount('consumer-1')).toBe(0);

    // successful delivery: mark + DB effect together
    const applied = await withInbox(
      h.app.db,
      id,
      'journal.posted',
      'consumer-1',
      effect('consumer-1'),
    );
    expect(applied.status).toBe('applied');
    expect(await isProcessed(h.app.db, id, 'consumer-1')).toBe(true);
    expect(await effectCount('consumer-1')).toBe(1);

    // redelivery → duplicate, effect NOT re-applied
    const dup = await withInbox(
      h.app.db,
      id,
      'journal.posted',
      'consumer-1',
      effect('consumer-1'),
    );
    expect(dup.status).toBe('duplicate');
    expect(await effectCount('consumer-1')).toBe(1);

    // second consumer applies its own DB effect on the SAME event
    const second = await withInbox(
      h.app.db,
      id,
      'journal.posted',
      'consumer-2',
      effect('consumer-2'),
    );
    expect(second.status).toBe('applied');
    expect(await effectCount('consumer-2')).toBe(1);
    expect(await isProcessed(h.app.db, id, 'consumer-2')).toBe(true);
  });
});



describe('R3-3 store selling eligibility is not public visibility', () => {
  it('blocks on_hold, approved, disabled after quote; prior order remains unchanged', async () => {
    const suspendedVariant = await createPublishedProduct(
      vendorA.cookie,
      'R3-HOLD',
      2_500,
      5,
      'منتج تعليق المتجر',
    );
    const firstQuote = await quote(buyer1, [{ variantId: suspendedVariant, qty: 1 }]);
    expect(firstQuote.statusCode).toBe(200);
    const first = await createOrder(buyer1, {
      quoteHash: firstQuote.json().quoteHash,
      items: [{ variantId: suspendedVariant, qty: 1 }],
    });
    expect(first.statusCode).toBe(201);

    const staleQuote = await quote(buyer1, [{ variantId: suspendedVariant, qty: 1 }]);
    expect(staleQuote.statusCode).toBe(200);
    for (const status of ['on_hold', 'approved', 'disabled'] as const) {
      await h.app.db
        .update(stores)
        .set({ status })
        .where(eq(stores.id, vendorA.storeId));
      const blockedQuote = await quote(buyer1, [{ variantId: suspendedVariant, qty: 1 }]);
      expect(blockedQuote.statusCode).toBe(400);
      expect(blockedQuote.json().error.code).toBe('STORE_NOT_SELLING');
      const blockedOrder = await createOrder(buyer1, {
        quoteHash: staleQuote.json().quoteHash,
        items: [{ variantId: suspendedVariant, qty: 1 }],
      });
      expect(blockedOrder.statusCode).toBe(400);
      expect(blockedOrder.json().error.code).toBe('STORE_NOT_SELLING');
      // The earlier order was not implicitly cancelled by the store change.
      const existing = await h.app.db
        .select()
        .from(orders)
        .where(eq(orders.id, first.json().order.id));
      expect(existing[0]!.status).toBe('pending_payment');
    }
  });
});

// ── R3-3: eligibility in its own DirectContact founding world ──────────────
describe('R3-3 profile / sell-eligibility enforcement', () => {
  let dcH: Harness;
  let dcWorld: World;
  let dcBuyer = '';
  let dcVariant = '';

  beforeAll(async () => {
    dcH = await createHarness();
    await dcH.reset();
    dcWorld = await bootstrapCatalogWorld(dcH, {
      commerceMode: 'direct_contact',
      paymentMethods: [],
      availabilityMode: 'quantity',
      revenueMode: 'subscription',
      shippingEnabled: false,
      commissionBps: null,
    });
    const reg = await dcH.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'buyer1@direct.test',
        password: 'buyer-password-1',
        displayName: 'مشترٍ',
      },
    });
    expect(reg.statusCode).toBe(201);
    const login1 = await dcH.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'buyer1@direct.test', password: 'buyer-password-1' },
    });
    dcBuyer = cookieHeader(login1);
    // product for the quote attempt
    const dcVendor = await enableVendor(dcH, dcWorld.adminCookie, 'a', 'dc-vendor-a', dcWorld.cityId);
    const created = await dcH.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: dcVendor.cookie },
      payload: {
        title: 'منتج مباشر',
        categoryId: dcWorld.categoryId,
        cityId: dcWorld.cityId,
        variants: [{ sku: 'DC-1', color: 'أزرق', size: 'M', priceMinor: 1000, stockOnHand: 3 }],
      },
    });
    expect(created.statusCode).toBe(201);
    dcVariant = created.json().variants[0].id;
    const submission = await dcH.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${created.json().product.id}/publish`,
      headers: { cookie: dcVendor.cookie },
    });
    expect(submission.statusCode).toBe(200);
    const decision = await dcH.app.inject({
      method: 'POST', url: `/api/admin/products/${created.json().product.id}/review`,
      headers: { cookie: dcWorld.adminCookie }, payload: { action: 'approve' },
    });
    expect(decision.statusCode).toBe(200);
  }, 60_000);

  afterAll(async () => {
    await dcH?.close();
  });

  it('DirectContact mode blocks quote and order creation entirely', async () => {
    const q = await dcH.app.inject({
      method: 'POST',
      url: '/api/checkout/quote',
      headers: { cookie: dcBuyer },
      payload: { items: [{ variantId: dcVariant, qty: 1 }] },
    });
    expect(q.statusCode).toBe(400);
    expect(q.json().error.code).toBe('DIRECT_CONTACT_NO_CHECKOUT');
    const o = await dcH.app.inject({
      method: 'POST',
      url: '/api/checkout/orders',
      headers: { cookie: dcBuyer },
      payload: {
        quoteHash: 'x'.repeat(64),
        items: [{ variantId: dcVariant, qty: 1 }],
      },
    });
    expect(o.statusCode).toBe(400);
    expect(o.json().error.code).toBe('DIRECT_CONTACT_NO_CHECKOUT');
  });
});
