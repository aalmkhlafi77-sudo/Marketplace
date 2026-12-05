import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, type World } from '../support/fixtures.js';
import { QUICK_PNG, quickMultipart } from '../support/quick-product.js';
import { productImages, products, vendorSubscriptions } from '../../src/db/schema.mysql.js';
import { resolveUploadPath } from '../../src/server/uploads.js';
import { DEFAULT_CUSTOMIZATION } from '../../src/modules/customization/document.js';

let h: Harness, world: World, seller: { cookie: string; storeId: string };
beforeAll(async () => {
  h = await createHarness(); await h.reset();
  world = await bootstrapCatalogWorld(h, { revenueMode: 'subscription', commissionBps: null });
  seller = await enableVendor(h, world.adminCookie, 'quick', 'quick-tests', world.cityId);
});
afterAll(async () => { vi.restoreAllMocks(); await h?.close(); });
function product() { return { title: 'منتج سريع للاختبار', categoryId: world.categoryId, shortDescription: 'وصف تجريبي واضح', variants: [{ sku: randomUUID(), priceMinor: 12950, stockOnHand: 3 }] }; }
function save(payload = product(), key = randomUUID(), cookie = seller.cookie, images = [QUICK_PNG]) {
  const multipart = quickMultipart(payload, images);
  return h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { ...multipart.headers, cookie, 'idempotency-key': key }, payload: multipart.payload });
}
describe('R19–R24 targeted persistence and permissions', () => {
  it('atomically saves real images, replays concurrent submissions, and exposes the same editable draft', async () => {
    const payload = product(), key = randomUUID();
    const replies = await Promise.all([save(payload, key, seller.cookie, [QUICK_PNG, QUICK_PNG]), save(payload, key, seller.cookie, [QUICK_PNG, QUICK_PNG])]);
    for (const response of replies) expect(response.statusCode, response.body).toBe(201);
    const id = replies[0]!.json().product.id;
    expect(replies[1]!.json().product.id).toBe(id);
    const detail = await h.app.inject({ method: 'GET', url: `/api/vendor/products/${id}`, headers: { cookie: seller.cookie } });
    expect(detail.json().product).toMatchObject({ title: payload.title, editorialStatus: 'draft', productType: 'simple' });
    expect(detail.json().images).toHaveLength(2);
    expect(detail.json().variants[0].priceMinor).toBe(12950);
    for (const image of detail.json().images) expect(await fs.readFile(resolveUploadPath(image.path))).toEqual(QUICK_PNG);
    const changed = await save({ ...payload, title: 'تعديل الطلب نفسه' }, key, seller.cookie, [QUICK_PNG, QUICK_PNG]);
    expect(changed.statusCode).toBe(409);
    const patch = await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${id}`, headers: { cookie: seller.cookie }, payload: { title: 'تعديل من المحرر الكامل' } });
    expect(patch.statusCode, patch.body).toBe(200);
  });
  it('rejects missing main photo, invalid bytes, invalid required fields and unauthenticated writes', async () => {
    expect((await save(product(), randomUUID(), seller.cookie, [])).statusCode).toBe(400);
    expect((await save(product(), randomUUID(), seller.cookie, [Buffer.from('not an image')])).statusCode).toBe(400);
    expect((await save({ ...product(), categoryId: '' })).statusCode).toBe(400);
    expect((await save({ ...product(), shortDescription: '' })).statusCode).toBe(400);
    expect((await save(product(), randomUUID(), '')).statusCode).toBe(401);
    expect((await save(product(), randomUUID(), world.adminCookie)).statusCode).toBe(403);
  });
  it('rolls back product, variants and image references and removes files when the second image write fails', async () => {
    const before = await h.app.db.select().from(products);
    const beforeImages = await h.app.db.select().from(productImages);
    const actualWrite = fs.writeFile.bind(fs), written: string[] = [];
    const spy = vi.spyOn(fs, 'writeFile').mockImplementation(async (...args) => {
      if (String(args[0]).includes('products')) { if (written.length) throw new Error('simulated image storage failure'); written.push(String(args[0])); }
      return actualWrite(...args);
    });
    try { expect((await save(product(), randomUUID(), seller.cookie, [QUICK_PNG, QUICK_PNG])).statusCode).toBe(500); }
    finally { spy.mockRestore(); }
    expect(await h.app.db.select().from(products)).toHaveLength(before.length);
    expect(await h.app.db.select().from(productImages)).toHaveLength(beforeImages.length);
    expect(written).toHaveLength(1);
    await expect(fs.access(written[0]!)).rejects.toThrow();
  });
  it('rejects pending sellers and isolates another seller from the saved product', async () => {
    const registration = await h.app.inject({ method: 'POST', url: '/api/auth/register-vendor', payload: { email: 'pending@quick.test', password: 'quick-password-1', displayName: 'بائع قيد المراجعة', storeName: 'متجر جديد', slug: 'quick-pending', cityId: world.cityId } });
    expect(registration.statusCode, registration.body).toBe(201);
    const cookie = registration.cookies.map(item => `${item.name}=${item.value}`).join('; ');
    const response = await save(product(), randomUUID(), cookie);
    expect(response.statusCode).toBe(409); expect(response.json().error.code).toBe('STORE_NOT_APPROVED');
    const saved = await save();
    expect((await h.app.inject({ method: 'GET', url: `/api/vendor/products/${saved.json().product.id}`, headers: { cookie } })).statusCode).toBe(404);
  });
  it('enforces quota under concurrent quick saves and blocks expired or suspended subscriptions', async () => {
    const limited = await enableVendor(h, world.adminCookie, 'limited', 'quick-limited', world.cityId);
    const plan = await h.app.inject({ method: 'POST', url: '/api/admin/subscriptions/plans', headers: { cookie: world.adminCookie }, payload: { slug: 'quick-one', name: 'خطة اختبار', planKind: 'free', priceMinor: 0, durationValue: 1, durationUnit: 'months', maxProducts: 1 } });
    expect(plan.statusCode, plan.body).toBe(201);
    const assignment = await h.app.inject({ method: 'POST', url: '/api/admin/subscriptions/assign', headers: { cookie: world.adminCookie }, payload: { storeId: limited.storeId, planId: plan.json().plan.id } });
    expect(assignment.statusCode, assignment.body).toBe(200);
    const responses = await Promise.all([save(product(), randomUUID(), limited.cookie), save(product(), randomUUID(), limited.cookie)]);
    expect(responses.map(response => response.statusCode).sort()).toEqual([201, 409]);
    const subId = assignment.json().subscription.id;
    await h.app.db.update(vendorSubscriptions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(vendorSubscriptions.id, subId));
    const expired = await save(product(), randomUUID(), limited.cookie);
    expect(expired.statusCode).toBe(409); expect(expired.json().error.code).toMatch(/EXPIRED/);
    await h.app.db.update(vendorSubscriptions).set({ status: 'suspended', expiresAt: new Date(Date.now() + 86400000) }).where(eq(vendorSubscriptions.id, subId));
    const suspended = await save(product(), randomUUID(), limited.cookie);
    expect(suspended.statusCode).toBe(409); expect(suspended.json().error.code).toMatch(/SUSPENDED/);
  });
  it('persists filter appearance and contact channels only through authenticated customization', async () => {
    const draft = structuredClone(DEFAULT_CUSTOMIZATION);
    draft.filterButton = { textColor: '#123456', iconColor: '#234567', glowColor: '#abcdef', glassOpacity: 35, effectsEnabled: false };
    draft.contact.channels = [{ type: 'phone', value: '+966500000111', enabled: true }, { type: 'email', value: 'test@example.test', enabled: false }];
    expect((await h.app.inject({ method: 'PUT', url: '/api/admin/storefront-customization/draft', headers: { cookie: seller.cookie }, payload: draft })).statusCode).toBe(403);
    const result = await h.app.inject({ method: 'PUT', url: '/api/admin/storefront-customization/draft', headers: { cookie: world.adminCookie }, payload: draft });
    expect(result.statusCode, result.body).toBe(200);
    expect((await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/publish', headers: { cookie: world.adminCookie } })).statusCode).toBe(200);
    const saved = await h.app.inject({ method: 'GET', url: '/api/admin/storefront-customization', headers: { cookie: world.adminCookie } });
    expect(saved.json().published.filterButton).toEqual(draft.filterButton);
    expect(saved.json().published.contact.channels).toEqual(draft.contact.channels);
  });
});
