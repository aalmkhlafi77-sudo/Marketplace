import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { auditLog, variants } from '../../src/db/schema.mysql.js';
import { createHarness, cookieHeader, type Harness } from '../support/harness.js';
import {
  bootstrapCatalogWorld,
  enableVendor,
  type World,
} from '../support/fixtures.js';

let h: Harness;
let world: World;
let vendor: { cookie: string; storeId: string };
let variantId: string;
let productId: string;

async function adjust(
  payload: Record<string, unknown>,
  idempotencyKey?: string,
) {
  const headers: Record<string, string> = { cookie: world.adminCookie };
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
  return h.app.inject({
    method: 'POST',
    url: '/api/admin/inventory/adjust',
    headers,
    payload: { reason: 'جرد تجريبي موثّق', evidenceRef: 'ev-test-1', ...payload },
  });
}

async function stock(): Promise<{ onHand: number | null; reserved: number | null }> {
  const rows = await h.app.db
    .select({
      onHand: variants.stockOnHand,
      reserved: variants.stockReserved,
    })
    .from(variants)
    .where(eq(variants.id, variantId));
  return { onHand: rows[0]?.onHand ?? null, reserved: rows[0]?.reserved ?? null };
}

async function setStock(onHand: number, reserved: number) {
  await h.app.db
    .update(variants)
    .set({ stockOnHand: onHand, stockReserved: reserved })
    .where(eq(variants.id, variantId));
}

async function auditCount(): Promise<number> {
  const rows = await h.app.db
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(eq(auditLog.action, 'inventory.adjust'));
  return rows.length;
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);
  vendor = await enableVendor(h, world.adminCookie, 'i', 'inv-concurrency', world.cityId);

  const created = await h.app.inject({
    method: 'POST',
    url: '/api/vendor/products',
    headers: { cookie: vendor.cookie },
    payload: {
      title: 'منتج لاختبار الجرد',
      categoryId: world.categoryId,
      cityId: world.cityId,
      variants: [{ sku: 'INV-1', color: 'أزرق', size: 'M', priceMinor: 5000, stockOnHand: 5 }],
    },
  });
  expect(created.statusCode).toBe(201);
  productId = created.json().product.id;
  variantId = created.json().variants[0].id;
});

afterAll(async () => {
  await h.close();
});

describe('P2c — inventory adjust: atomicity, concurrency, idempotency', () => {
  it('serializes concurrent adjustments — no lost update (5 +2 +3 = 10)', async () => {
    await setStock(5, 0);
    const before = await auditCount();

    const [a, b] = await Promise.all([
      adjust({ variantId, delta: 2 }, 'adj-key-1'),
      adjust({ variantId, delta: 3 }, 'adj-key-2'),
    ]);
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);

    const after = await stock();
    expect(after.onHand).toBe(10); // both applied — neither overwrote the other
    expect(await auditCount()).toBe(before + 2); // both movements audited
  });

  it('same Idempotency-Key concurrently applies exactly once', async () => {
    await setStock(5, 0);
    const payload = { variantId, delta: 2 };

    const [a, b] = await Promise.all([
      adjust(payload, 'same-key-race'),
      adjust(payload, 'same-key-race'),
    ]);
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);
    expect(a.json()).toEqual(b.json());

    const after = await stock();
    expect(after.onHand).toBe(7); // +2 applied once, not twice
  });

  it('sequential retry with the same key replays without re-applying', async () => {
    const payload = { variantId, delta: 2 };
    const first = await adjust(payload, 'same-key-retry');
    expect(first.statusCode).toBe(200);
    expect((await stock()).onHand).toBe(9); // 7 + 2

    const retry = await adjust(payload, 'same-key-retry');
    expect(retry.statusCode).toBe(200);
    expect(retry.json()).toEqual(first.json());
    expect((await stock()).onHand).toBe(9); // unchanged on retry
  });

  it('same key with a different payload → 409 IDEMPOTENCY_KEY_REUSED', async () => {
    const res = await adjust({ variantId, delta: 2 }, 'reuse-key');
    expect(res.statusCode).toBe(200);
    const reuse = await adjust({ variantId, delta: 5 }, 'reuse-key');
    expect(reuse.statusCode).toBe(409);
    expect(reuse.json().error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect((await stock()).onHand).toBe(11); // only +2 applied
  });

  it('a failed audit insert rolls the stock change back (no orphan movement)', async () => {
    await setStock(5, 0);
    const beforeAudit = await auditCount();

    // Force every inventory.adjust audit insert to fail — the transaction
    // must abort as a whole, leaving stock untouched.
    await h.app.db.execute(sql`
      CREATE OR REPLACE FUNCTION fail_inv_audit_fn() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'forced audit failure'; END; $$ LANGUAGE plpgsql
    `);
    await h.app.db.execute(sql`
      CREATE TRIGGER fail_inv_audit_trg
      BEFORE INSERT ON audit_log
      FOR EACH ROW WHEN (NEW.action = 'inventory.adjust')
      EXECUTE FUNCTION fail_inv_audit_fn()
    `);
    try {
      const res = await adjust({ variantId, delta: 4 });
      expect(res.statusCode).toBeGreaterThanOrEqual(500);

      const after = await stock();
      expect(after.onHand).toBe(5); // unchanged — audit failure took stock with it
      expect(await auditCount()).toBe(beforeAudit);
    } finally {
      await h.app.db.execute(sql`DROP TRIGGER IF EXISTS fail_inv_audit_trg ON audit_log`);
      await h.app.db.execute(sql`DROP FUNCTION IF EXISTS fail_inv_audit_fn()`);
    }

    // Endpoint works again once the failure injection is removed.
    const ok = await adjust({ variantId, delta: 1 });
    expect(ok.statusCode).toBe(200);
    expect((await stock()).onHand).toBe(6);
  });

  it('negative adjustment may never consume reserved quantity', async () => {
    await setStock(5, 4);
    const res = await adjust({ variantId, delta: -2 }); // would leave 3 < reserved 4
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('STOCK_BELOW_RESERVED');
    expect((await stock()).onHand).toBe(5);

    // A decrease that stays within available stock is fine.
    const ok = await adjust({ variantId, delta: -1 });
    expect(ok.statusCode).toBe(200);
    expect((await stock()).onHand).toBe(4); // == reserved, never below
  });

  it('product patch/archive never zeroes stockReserved', async () => {
    await setStock(6, 3);

    const patch = await h.app.inject({
      method: 'PATCH',
      url: `/api/vendor/products/${productId}`,
      headers: { cookie: vendor.cookie },
      payload: { title: 'منتج معدَّل العنوان' },
    });
    expect(patch.statusCode).toBe(200);
    expect((await stock()).reserved).toBe(3);

    const archive = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${productId}/archive`,
      headers: { cookie: vendor.cookie },
    });
    expect(archive.statusCode).toBe(200);
    expect((await stock()).reserved).toBe(3);
    expect((await stock()).onHand).toBe(6);
  });
});

void cookieHeader;
