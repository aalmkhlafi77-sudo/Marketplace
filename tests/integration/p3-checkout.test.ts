import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq,
  like,
} from 'drizzle-orm';
import {
  orderItems,
  orders,
  paymentOperations,
  variants,
} from '../../src/db/schema.mysql.js';
import { createHarness, cookieHeader, type Harness } from '../support/harness.js';
import {
  approveSubmittedProduct,
  bootstrapCatalogWorld,
  enableVendor,
  type World,
} from '../support/fixtures.js';

let h: Harness;
let world: World;
let adminCookie: string;
let vendorA: { cookie: string; storeId: string };
let vendorB: { cookie: string; storeId: string };
let buyer: string;
let buyer2: string;
let variantA: string;
let variantB: string;
let productA: string;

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

async function stockOf(variantId: string) {
  const rows = await h.app.db
    .select({
      onHand: variants.stockOnHand,
      reserved: variants.stockReserved,
    })
    .from(variants)
    .where(eq(variants.id, variantId));
  return { onHand: rows[0]!.onHand!, reserved: rows[0]!.reserved! };
}

async function quote(cookie: string, items: object) {
  return h.app.inject({
    method: 'POST',
    url: '/api/checkout/quote',
    headers: { cookie },
    payload: { items },
  });
}

async function createOrder(
  cookie: string,
  body: Record<string, unknown>,
  idempotencyKey?: string,
) {
  const headers: Record<string, string> = { cookie };
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
  return h.app.inject({
    method: 'POST',
    url: '/api/checkout/orders',
    headers,
    payload: body,
  });
}

async function createPublishedProduct(
  cookie: string,
  sku: string,
  priceMinor: number,
  stockOnHand: number,
  title: string,
): Promise<{ productId: string; variantId: string }> {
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
  return { productId, variantId: created.json().variants[0].id };
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);
  adminCookie = world.adminCookie;
  vendorA = await enableVendor(h, adminCookie, 'a', 'checkout-vendor-a', world.cityId);
  vendorB = await enableVendor(h, adminCookie, 'b', 'checkout-vendor-b', world.cityId);
  buyer = await registerCustomer('buyer1@checkout.test');
  buyer2 = await registerCustomer('buyer2@checkout.test');

  const a = await createPublishedProduct(
    vendorA.cookie, 'CO-A', 10_000, 10, 'منتج السلة أ',
  );
  productA = a.productId;
  variantA = a.variantId;
  const b = await createPublishedProduct(
    vendorB.cookie, 'CO-B', 5_000, 5, 'منتج السلة ب',
  );
  variantB = b.variantId;
});

afterAll(async () => {
  await h.close();
});

describe('P3 — checkout journey: reserve → capture → ledger → isolated shares', () => {
  let hash = '';
  let orderId = '';
  let operationId = '';

  it('quote is read-only and returns a hash + exact totals', async () => {
    const before = await stockOf(variantA);
    const res = await quote(buyer, [{ variantId: variantA, qty: 2 }]);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.quoteHash).toBeTypeOf('string');
    expect(body.totals.totalMinor).toBe(20_000);
    expect(body.totals.commissionBps).toBe(300);
    expect(body.totals.commissionMinor).toBe(600); // 3% exact
    expect(body.totals.vendorShareMinor).toBe(19_400);
    hash = body.quoteHash;
    const after = await stockOf(variantA);
    expect(after).toEqual(before); // no side effects
  });

  it('rejects a stale/tampered quote hash with 422', async () => {
    const res = await createOrder(buyer, {
      quoteHash: 'deadbeefdeadbeefdeadbeef',
      items: [{ variantId: variantA, qty: 2 }],
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('QUOTE_MISMATCH');
    expect((await stockOf(variantA)).reserved).toBe(0);
  });

  it('creates an order: reserves stock + pending operation atomically', async () => {
    const res = await createOrder(
      buyer,
      { quoteHash: hash, items: [{ variantId: variantA, qty: 2 }] },
      'checkout-key-1',
    );
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.replayed).toBe(false);
    orderId = body.order.id;
    operationId = body.operation.id;
    expect(body.order.status).toBe('pending_payment');
    expect(body.order.vendorShareMinor).toBe(19_400);
    expect(body.operation.status).toBe('pending');
    expect(body.operation.method).toBe('manual');

    const stock = await stockOf(variantA);
    expect(stock).toEqual({ onHand: 10, reserved: 2 }); // held, not consumed
  });

  it('idempotent order creation: same key replays, never double-reserves', async () => {
    const replay = await createOrder(
      buyer,
      { quoteHash: hash, items: [{ variantId: variantA, qty: 2 }] },
      'checkout-key-1',
    );
    expect(replay.statusCode).toBe(200);
    expect(replay.json().replayed).toBe(true);
    expect(replay.json().order.id).toBe(orderId);
    expect((await stockOf(variantA)).reserved).toBe(2); // unchanged

    const rows = await h.app.db
      .select({ id: orders.id })
      .from(orders)
      .where(like(orders.idempotencyKey, '%checkout-key-1'));
    expect(rows).toHaveLength(1);

    // same key, different items → rejected
    const conflict = await createOrder(
      buyer,
      { quoteHash: hash, items: [{ variantId: variantA, qty: 1 }] },
      'checkout-key-1',
    );
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('order visibility: owner and admin only', async () => {
    const mine = await h.app.inject({
      method: 'GET',
      url: `/api/checkout/orders/${orderId}`,
      headers: { cookie: buyer },
    });
    expect(mine.statusCode).toBe(200);

    const other = await h.app.inject({
      method: 'GET',
      url: `/api/checkout/orders/${orderId}`,
      headers: { cookie: buyer2 },
    });
    expect(other.statusCode).toBe(404);

    const asAdmin = await h.app.inject({
      method: 'GET',
      url: `/api/checkout/orders/${orderId}`,
      headers: { cookie: adminCookie },
    });
    expect(asAdmin.statusCode).toBe(200);

    const anon = await h.app.inject({
      method: 'GET',
      url: `/api/checkout/orders/${orderId}`,
    });
    expect(anon.statusCode).toBe(401);
  });

  it('confirm (PlatformAdmin): commits stock, balanced journal, isolated vendor share', async () => {
    const beforeJournals = await h.app.db
      .select({ id: (await import('../../src/db/schema.mysql.js')).journals.id })
      .from((await import('../../src/db/schema.mysql.js')).journals);

    const res = await h.app.inject({
      method: 'POST',
      url: `/api/admin/payments/${operationId}/confirm`,
      headers: { cookie: adminCookie },
      payload: { proofRef: 'TRF-001' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().alreadyCaptured).toBe(false);
    expect(res.json().operation.status).toBe('succeeded');

    const stock = await stockOf(variantA);
    expect(stock).toEqual({ onHand: 8, reserved: 0 }); // committed

    const orderRows = await h.app.db
      .select()
      .from(orders)
      .where(eq(orders.id, orderId));
    expect(orderRows[0]!.status).toBe('paid');

    // balanced journal with exact shares on ISOLATED accounts
    const journalsMod = await import('../../src/db/schema.mysql.js');
    const sale = await h.app.db
      .select()
      .from(journalsMod.journals)
      .where(eq(journalsMod.journals.reference, `order:${orderId}`));
    expect(sale).toHaveLength(1);

    const bal = async (code: string) => {
      const acc = await h.app.db
        .select()
        .from(journalsMod.accounts)
        .where(eq(journalsMod.accounts.code, code));
      if (!acc[0]) return null;
      const posts = await h.app.db
        .select()
        .from(journalsMod.postings)
        .where(eq(journalsMod.postings.accountId, acc[0].id));
      return posts.reduce(
        (acc2, p) =>
          p.side === 'debit'
            ? { ...acc2, d: acc2.d + p.amountMinor }
            : { ...acc2, c: acc2.c + p.amountMinor },
        { d: 0, c: 0 },
      );
    };
    expect(await bal('platform_cash')).toEqual({ d: 20_000, c: 0 });
    expect(await bal(`vendor_payable:${vendorA.storeId}`)).toEqual({
      d: 0,
      c: 19_400,
    });
    expect(await bal('platform_revenue')).toEqual({ d: 0, c: 600 });

    // ProviderAttempt recorded SEPARATELY from the operation
    const attempts = await h.app.db
      .select()
      .from(journalsMod.providerAttempts)
      .where(eq(journalsMod.providerAttempts.operationId, operationId));
    expect(attempts).toHaveLength(1);
    expect(attempts[0]!.provider).toBe('manual');
    expect(attempts[0]!.status).toBe('succeeded');

    expect(
      (await h.app.db.select().from(journalsMod.journals)).length,
    ).toBe(beforeJournals.length + 1);
  });

  it('capture is final — a second confirm never captures again', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: `/api/admin/payments/${operationId}/confirm`,
      headers: { cookie: adminCookie },
      payload: { proofRef: 'TRF-002' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().alreadyCaptured).toBe(true);

    const stock = await stockOf(variantA);
    expect(stock).toEqual({ onHand: 8, reserved: 0 }); // no double decrement
    const journalsMod = await import('../../src/db/schema.mysql.js');
    const sale = await h.app.db
      .select()
      .from(journalsMod.journals)
      .where(eq(journalsMod.journals.reference, `order:${orderId}`));
    expect(sale).toHaveLength(1); // exactly one journal
  });

  it('Unknown holds the reservation; confirm resolves it once', async () => {
    const q = await quote(buyer, [{ variantId: variantA, qty: 1 }]);
    const orderRes = await createOrder(buyer, {
      quoteHash: q.json().quoteHash,
      items: [{ variantId: variantA, qty: 1 }],
    });
    expect(orderRes.statusCode).toBe(201);
    const op2 = orderRes.json().operation.id;
    expect((await stockOf(variantA)).reserved).toBe(1);

    const unknown = await h.app.inject({
      method: 'POST',
      url: `/api/admin/payments/${op2}/unknown`,
      headers: { cookie: adminCookie },
      payload: { reason: 'timeout provider' },
    });
    expect(unknown.statusCode).toBe(200);
    // NO release on uncertainty — reservation stays held
    expect((await stockOf(variantA))).toEqual({ onHand: 8, reserved: 1 });

    const confirm = await h.app.inject({
      method: 'POST',
      url: `/api/admin/payments/${op2}/confirm`,
      headers: { cookie: adminCookie },
      payload: { proofRef: 'TRF-003' },
    });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.json().operation.status).toBe('succeeded');
    expect(await stockOf(variantA)).toEqual({ onHand: 7, reserved: 0 });
  });

  it('failure releases the reservation only (no restock, no journal)', async () => {
    const q = await quote(buyer, [{ variantId: variantA, qty: 1 }]);
    const orderRes = await createOrder(buyer, {
      quoteHash: q.json().quoteHash,
      items: [{ variantId: variantA, qty: 1 }],
    });
    const op3 = orderRes.json().operation.id;
    const order3 = orderRes.json().order.id;
    expect(await stockOf(variantA)).toEqual({ onHand: 7, reserved: 1 });

    const fail = await h.app.inject({
      method: 'POST',
      url: `/api/admin/payments/${op3}/fail`,
      headers: { cookie: adminCookie },
      payload: { reason: 'payment rejected', proofRef: 'REJ-001' },
    });
    expect(fail.statusCode).toBe(200);
    expect(fail.json().operation.status).toBe('failed');
    // reservation released, on_hand untouched (DEC-15: no auto-restock)
    expect(await stockOf(variantA)).toEqual({ onHand: 7, reserved: 0 });

    const orderRows = await h.app.db
      .select()
      .from(orders)
      .where(eq(orders.id, order3));
    expect(orderRows[0]!.status).toBe('cancelled'); // explicit admin act

    const journalsMod = await import('../../src/db/schema.mysql.js');
    const sale = await h.app.db
      .select()
      .from(journalsMod.journals)
      .where(eq(journalsMod.journals.reference, `order:${order3}`));
    expect(sale).toHaveLength(0); // no money moved

    // late provider success after failure → explicit decision only
    const late = await h.app.inject({
      method: 'POST',
      url: `/api/admin/payments/${op3}/confirm`,
      headers: { cookie: adminCookie },
      payload: { proofRef: 'TRF-004' },
    });
    expect(late.statusCode).toBe(409);
    expect(late.json().error.code).toBe('PROVIDER_LATE_SUCCESS');
    expect(await stockOf(variantA)).toEqual({ onHand: 7, reserved: 0 });
  });

  it('vendor shares stay isolated across vendors', async () => {
    const q = await quote(buyer2, [{ variantId: variantB, qty: 2 }]);
    expect(q.statusCode).toBe(200);
    const orderRes = await createOrder(buyer2, {
      quoteHash: q.json().quoteHash,
      items: [{ variantId: variantB, qty: 2 }],
    });
    expect(orderRes.statusCode).toBe(201);
    const confirm = await h.app.inject({
      method: 'POST',
      url: `/api/admin/payments/${orderRes.json().operation.id}/confirm`,
      headers: { cookie: adminCookie },
      payload: { proofRef: 'TRF-005' },
    });
    expect(confirm.statusCode).toBe(200);

    const journalsMod = await import('../../src/db/schema.mysql.js');
    const balanceOf = async (code: string) => {
      const acc = await h.app.db
        .select()
        .from(journalsMod.accounts)
        .where(eq(journalsMod.accounts.code, code));
      if (!acc[0]) return 0;
      const posts = await h.app.db
        .select()
        .from(journalsMod.postings)
        .where(eq(journalsMod.postings.accountId, acc[0].id));
      return posts.reduce(
        (s, p) => (p.side === 'credit' ? s + p.amountMinor : s - p.amountMinor),
        0,
      );
    };
    // vendor B: 2×5000 = 10000, commission 300 → share 9700 (own account)
    expect(await balanceOf(`vendor_payable:${vendorB.storeId}`)).toBe(9_700);
    // vendor A: order1 (19400) + unknown-resolved order (9700) — B's order
    // never touches A's account (isolation proven by B landing separately)
    expect(await balanceOf(`vendor_payable:${vendorA.storeId}`)).toBe(19_400 + 9_700);
    expect(await balanceOf('platform_revenue')).toBe(600 + 300 + 300);
    // helper returns net CREDIT — platform_cash is debit-heavy (3× captures)
    expect(await balanceOf('platform_cash')).toBe(-(20_000 + 10_000 + 10_000));
  });

  it('stock and role guards on checkout', async () => {
    const tooMany = await quote(buyer, [{ variantId: variantA, qty: 11 }]);
    expect(tooMany.statusCode).toBe(400);
    expect(tooMany.json().error.code).toBe('INSUFFICIENT_STOCK');

    const vendorTrying = await quote(vendorA.cookie, [
      { variantId: variantA, qty: 1 },
    ]);
    expect(vendorTrying.statusCode).toBe(403); // role guard

    const anon = await h.app.inject({
      method: 'POST',
      url: '/api/checkout/quote',
      payload: { items: [{ variantId: variantA, qty: 1 }] },
    });
    expect(anon.statusCode).toBe(401);
  });

  it('order items and operation rows are consistent', async () => {
    const items = await h.app.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId));
    expect(items).toHaveLength(1);
    expect(items[0]!.qty).toBe(2);
    expect(items[0]!.lineTotalMinor).toBe(20_000);

    const ops = await h.app.db
      .select()
      .from(paymentOperations)
      .where(eq(paymentOperations.intentId, orderId));
    expect(ops).toHaveLength(1);
    expect(ops[0]!.amountMinor).toBe(20_000);
  });
});

void and;
