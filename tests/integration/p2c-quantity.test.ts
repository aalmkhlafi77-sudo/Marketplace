import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { auditLog } from '../../src/db/schema.mysql.js';
import { resolveUploadPath } from '../../src/server/uploads.js';
import { createHarness, cookieHeader, type Harness } from '../support/harness.js';
import {
  bootstrapCatalogWorld,
  enableVendor,
  multipartFile,
  PNG_BYTES,
  type World,
} from '../support/fixtures.js';

let h: Harness;
let world: World;
let vendorA: { cookie: string; storeId: string };
let vendorB: { cookie: string; storeId: string };

async function createProduct(
  cookie: string,
  overrides: Record<string, unknown> = {},
) {
  const res = await h.app.inject({
    method: 'POST',
    url: '/api/vendor/products',
    headers: { cookie },
    payload: {
      title: 'منتج تجريبي',
      description: 'وصف المنتج التجريبي',
      categoryId: world.categoryId,
      cityId: world.cityId,
      variants: [
        {
          sku: 'SKU-1',
          color: 'أزرق',
          size: 'M',
          priceMinor: 12_500,
          stockOnHand: 10,
        },
        {
          sku: 'SKU-2',
          color: 'أحمر',
          size: 'L',
          priceMinor: 15_000,
          stockOnHand: 5,
        },
      ],
      ...overrides,
      productType: overrides.productType ?? (Array.isArray(overrides.variants) && overrides.variants.length === 1 ? 'simple' : 'variable'),
    },
  });
  return res;
}

async function submitAndApprove(cookie: string, productId: string) {
  const submitted = await h.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/publish`, headers: { cookie } });
  expect(submitted.statusCode).toBe(200);
  expect(submitted.json().product.editorialStatus).toBe('pending_review');
  const decision = await h.app.inject({ method: 'POST', url: `/api/admin/products/${productId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });
  expect(decision.statusCode).toBe(200);
  return decision;
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);
  vendorA = await enableVendor(h, world.adminCookie, 'a', 'vendor-one', world.cityId);
  vendorB = await enableVendor(h, world.adminCookie, 'b', 'vendor-two', world.cityId);
});

afterAll(async () => {
  await h.close();
});

describe('P2c quantity mode — products, variants, editorial, stock, media', () => {
  it('creates a product with integer prices and stock pairs', async () => {
    const res = await createProduct(vendorA.cookie);
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.product.editorialStatus).toBe('draft');
    expect(body.variants).toHaveLength(2);
    expect(body.variants[0].priceMinor).toBe(12_500);
    expect(body.variants[0].stockOnHand).toBe(10);
    expect(body.variants[0].stockReserved).toBe(0);
    expect(body.variants[0].color).toBe('أزرق');
    expect(body.variants[0].size).toBe('M');
  });

  it('enforces vendor ownership across products and variants', async () => {
    const created = await createProduct(vendorA.cookie, {
      title: 'منتج الملكية',
      variants: [{ sku: 'OWN-1', priceMinor: 1000, stockOnHand: 1 }],
    });
    expect(created.statusCode).toBe(201);
    const productId = created.json().product.id;
    const variantId = created.json().variants[0].id;

    const patchByB = await h.app.inject({
      method: 'PATCH',
      url: `/api/vendor/products/${productId}`,
      headers: { cookie: vendorB.cookie },
      payload: { title: 'اختراق' },
    });
    expect(patchByB.statusCode).toBe(404);

    const getByB = await h.app.inject({
      method: 'GET',
      url: `/api/vendor/products/${productId}`,
      headers: { cookie: vendorB.cookie },
    });
    expect(getByB.statusCode).toBe(404);

    const variantPatchByB = await h.app.inject({
      method: 'PATCH',
      url: `/api/vendor/variants/${variantId}`,
      headers: { cookie: vendorB.cookie },
      payload: { priceMinor: 1 },
    });
    expect(variantPatchByB.statusCode).toBe(404);

    const adjustByB = await h.app.inject({
      method: 'POST',
      url: '/api/admin/inventory/adjust',
      headers: { cookie: vendorB.cookie },
      payload: { variantId, delta: 100, reason: 'محاولة تاجر', evidenceRef: 'x-1' },
    });
    expect(adjustByB.statusCode).toBe(403);
  });

  it('publish/archive follows store eligibility (pending store cannot publish)', async () => {
    const pending = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register-vendor',
      payload: {
        email: 'vendor-pending@catalog.test',
        password: 'vendor-password-1',
        displayName: 'تاجر معلق',
        storeName: 'متجر معلق',
        slug: 'vendor-pending',
        cityId: world.cityId,
      },
    });
    expect(pending.statusCode).toBe(201);
    const pendingCookie = cookieHeader(pending);

    const draft = await createProduct(pendingCookie, {
      title: 'منتج معلق',
      variants: [{ sku: 'PEND-1', priceMinor: 500, stockOnHand: 1 }],
    });
    expect(draft.statusCode).toBe(201);
    const pendingPublish = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${draft.json().product.id}/publish`,
      headers: { cookie: pendingCookie },
    });
    expect(pendingPublish.statusCode).toBe(409);
    expect(pendingPublish.json().error.code).toBe('STORE_NOT_PUBLISHABLE');

    const created = await createProduct(vendorB.cookie, {
      title: 'منتج النشر',
      variants: [{ sku: 'PUB-1', priceMinor: 900, stockOnHand: 2 }],
    });
    const id = created.json().product.id;
    const publish = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${id}/publish`,
      headers: { cookie: vendorB.cookie },
    });
    expect(publish.statusCode).toBe(200);
    expect(publish.json().product.editorialStatus).toBe('pending_review');
    const approval = await h.app.inject({ method: 'POST', url: `/api/admin/products/${id}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });
    expect(approval.statusCode).toBe(200);
    expect(approval.json().product.editorialStatus).toBe('published');

    const again = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${id}/publish`,
      headers: { cookie: vendorB.cookie },
    });
    expect(again.statusCode).toBe(409);

    const archive = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${id}/archive`,
      headers: { cookie: vendorB.cookie },
    });
    expect(archive.statusCode).toBe(200);
    expect(archive.json().product.editorialStatus).toBe('archived');

    const republish = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${id}/publish`,
      headers: { cookie: vendorB.cookie },
    });
    expect(republish.statusCode).toBe(200);
    expect(republish.json().product.editorialStatus).toBe('pending_review');
    const secondApproval = await h.app.inject({ method: 'POST', url: `/api/admin/products/${id}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });
    expect(secondApproval.statusCode).toBe(200);
    expect(secondApproval.json().product.editorialStatus).toBe('published');
  });

  it('DEC-16 (أ): on_hold store keeps editorial publish rights', async () => {
    const hold = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${vendorA.storeId}/hold`,
      headers: { cookie: world.adminCookie },
      payload: { reason: 'فحص مستندات' },
    });
    expect(hold.statusCode).toBe(200);

    const created = await createProduct(vendorA.cookie, {
      title: 'منتج أثناء التعليق',
      variants: [{ sku: 'HOLD-1', priceMinor: 700, stockOnHand: 3 }],
    });
    expect(created.statusCode).toBe(201);
    const publish = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${created.json().product.id}/publish`,
      headers: { cookie: vendorA.cookie },
    });
    expect(publish.statusCode).toBe(200);
    expect(publish.json().product.editorialStatus).toBe('pending_review');
    const approved = await h.app.inject({ method: 'POST', url: `/api/admin/products/${created.json().product.id}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });
    expect(approved.statusCode).toBe(200);
    expect(approved.json().product.editorialStatus).toBe('published');

    const resume = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${vendorA.storeId}/resume`,
      headers: { cookie: world.adminCookie },
    });
    expect(resume.statusCode).toBe(200);
  });

  it('locks stock on published products; admin adjust with evidence (DEC-15)', async () => {
    const created = await createProduct(vendorA.cookie, {
      title: 'منتج المخزون',
      variants: [{ sku: 'STK-1', priceMinor: 1_000, stockOnHand: 5 }],
    });
    const productId = created.json().product.id;
    const variantId = created.json().variants[0].id;

    const draftEdit = await h.app.inject({
      method: 'PATCH',
      url: `/api/vendor/variants/${variantId}`,
      headers: { cookie: vendorA.cookie },
      payload: { stockOnHand: 7 },
    });
    expect(draftEdit.statusCode).toBe(200);
    expect(draftEdit.json().variant.stockOnHand).toBe(7);

    await submitAndApprove(vendorA.cookie, productId);

    const publishedEdit = await h.app.inject({
      method: 'PATCH',
      url: `/api/vendor/variants/${variantId}`,
      headers: { cookie: vendorA.cookie },
      payload: { stockOnHand: 9 },
    });
    expect(publishedEdit.statusCode).toBe(409);
    expect(publishedEdit.json().error.code).toBe('STOCK_LOCKED');

    const noEvidence = await h.app.inject({
      method: 'POST',
      url: '/api/admin/inventory/adjust',
      headers: { cookie: world.adminCookie },
      payload: { variantId, delta: 7, reason: 'إعادة تخزين' },
    });
    expect(noEvidence.statusCode).toBe(400);
    expect(noEvidence.json().error.code).toBe('VALIDATION');

    const restock = await h.app.inject({
      method: 'POST',
      url: '/api/admin/inventory/adjust',
      headers: { cookie: world.adminCookie },
      payload: {
        variantId,
        delta: 7,
        reason: 'استلام بضاعة جديدة',
        evidenceRef: 'GRN-2026-001',
      },
    });
    expect(restock.statusCode).toBe(200);
    expect(restock.json().variant.stockOnHand).toBe(14);

    const correction = await h.app.inject({
      method: 'POST',
      url: '/api/admin/inventory/adjust',
      headers: { cookie: world.adminCookie },
      payload: { variantId, delta: -2, reason: 'تصحيح جرد', evidenceRef: 'ADJ-9' },
    });
    expect(correction.statusCode).toBe(200);
    expect(correction.json().variant.stockOnHand).toBe(12);

    const negative = await h.app.inject({
      method: 'POST',
      url: '/api/admin/inventory/adjust',
      headers: { cookie: world.adminCookie },
      payload: { variantId, delta: -999, reason: 'خطأ متعمد', evidenceRef: 'ADJ-X' },
    });
    expect(negative.statusCode).toBe(400);
    expect(negative.json().error.code).toBe('STOCK_NEGATIVE');

    const rows = await h.app.db
      .select()
      .from(auditLog)
      .orderBy(asc(auditLog.id));
    const adjust = rows.filter((r) => r.action === 'inventory.adjust');
    expect(adjust).toHaveLength(2);
    expect(JSON.stringify(adjust[0]!.details)).toContain('GRN-2026-001');
  });

  it('restricts availability states in quantity mode', async () => {
    const created = await createProduct(vendorA.cookie, {
      title: 'منتج التوفر',
      variants: [{ sku: 'AV-1', priceMinor: 100, stockOnHand: 1 }],
    });
    const res = await h.app.inject({
      method: 'PATCH',
      url: `/api/vendor/products/${created.json().product.id}`,
      headers: { cookie: vendorA.cookie },
      payload: { availabilityState: 'coming_soon' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('PROFILE_RULE');
  });

  it('rejects duplicate SKUs within a product and invalid prices', async () => {
    const created = await createProduct(vendorA.cookie, {
      title: 'منتج SKU',
      variants: [{ sku: 'DUP-1', priceMinor: 100, stockOnHand: 1 }],
    });
    const productId = created.json().product.id;

    const dup = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${productId}/variants`,
      headers: { cookie: vendorA.cookie },
      payload: { sku: 'DUP-1', priceMinor: 200, stockOnHand: 1 },
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('SKU_TAKEN');

    const negative = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${productId}/variants`,
      headers: { cookie: vendorA.cookie },
      payload: { sku: 'DUP-2', priceMinor: -5, stockOnHand: 1 },
    });
    expect(negative.statusCode).toBe(400);
    expect(negative.json().error.code).toBe('VALIDATION');
  });

  it('uploads, validates, serves and deletes product images', async () => {
    const created = await createProduct(vendorA.cookie, {
      title: 'منتج الصور',
      variants: [{ sku: 'IMG-1', priceMinor: 100, stockOnHand: 1 }],
    });
    const productId = created.json().product.id;

    async function upload(cookie: string, pid: string, file: ReturnType<typeof multipartFile>) {
      const res = await h.app.inject({
        method: 'POST',
        url: `/api/vendor/products/${pid}/images`,
        headers: { ...file.headers, cookie },
        payload: file.payload,
      });
      return res;
    }

    const ok = await upload(
      vendorA.cookie,
      productId,
      multipartFile('file', 'photo.png', 'image/png', PNG_BYTES),
    );
    expect(ok.statusCode).toBe(201);
    const imagePath = ok.json().image.path as string;
    expect(fs.existsSync(resolveUploadPath(imagePath))).toBe(true);

    const served = await h.app.inject({
      method: 'GET',
      url: `/${imagePath}`,
    });
    // Must be the actual image bytes — a status-only check would also pass
    // on an SPA HTML fallback (the exact CI bug in run 46183053087).
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toContain('image/png');
    expect(Buffer.from(served.rawPayload).equals(PNG_BYTES)).toBe(true);

    // A missing upload path must404 honestly, not return the SPA shell.
    const missing = await h.app.inject({
      method: 'GET',
      url: '/uploads/products/definitely-missing-file.png',
    });
    expect(missing.statusCode).toBe(404);

    const wrongType = await upload(
      vendorA.cookie,
      productId,
      multipartFile('file', 'notes.txt', 'text/plain', Buffer.from('hello')),
    );
    expect(wrongType.statusCode).toBe(400);
    expect(wrongType.json().error.code).toBe('UNSUPPORTED_IMAGE');

    const spoofed = await upload(
      vendorA.cookie,
      productId,
      multipartFile(
        'file',
        'evil.png',
        'image/png',
        Buffer.from('MZ\x90\x00-not-really-a-png-executable'),
      ),
    );
    expect(spoofed.statusCode).toBe(400);
    expect(spoofed.json().error.code).toBe('IMAGE_CONTENT_MISMATCH');

    // Another vendor cannot delete this image.
    const createdB = await createProduct(vendorB.cookie, {
      title: 'منتج ب',
      variants: [{ sku: 'B-1', priceMinor: 100, stockOnHand: 1 }],
    });
    const imageB = await upload(
      vendorB.cookie,
      createdB.json().product.id,
      multipartFile('file', 'b.png', 'image/png', PNG_BYTES),
    );
    expect(imageB.statusCode).toBe(201);
    const crossDelete = await h.app.inject({
      method: 'DELETE',
      url: `/api/vendor/images/${imageB.json().image.id}`,
      headers: { cookie: vendorA.cookie },
    });
    expect(crossDelete.statusCode).toBe(404);

    const del = await h.app.inject({
      method: 'DELETE',
      url: `/api/vendor/images/${ok.json().image.id}`,
      headers: { cookie: vendorA.cookie },
    });
    expect(del.statusCode).toBe(204);
    expect(fs.existsSync(resolveUploadPath(imagePath))).toBe(false);
  });

  it('lists only the signed-in vendor products', async () => {
    const listA = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/products',
      headers: { cookie: vendorA.cookie },
    });
    expect(listA.statusCode).toBe(200);
    const slugsA = listA.json().products.map((p: { slug: string }) => p.slug);
    expect(slugsA.length).toBeGreaterThan(0);

    const listB = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/products',
      headers: { cookie: vendorB.cookie },
    });
    const productsB = listB.json().products;
    const storeIds = new Set(productsB.map((p: { storeId: string }) => p.storeId));
    expect(storeIds).toEqual(new Set([vendorB.storeId]));
    void eq;
  });
});
