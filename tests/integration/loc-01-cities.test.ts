import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { cities, products } from '../../src/db/schema.mysql.js';
import { bootstrapCatalogWorld, enableVendor, type World } from '../support/fixtures.js';
import { createHarness, type Harness } from '../support/harness.js';

let h: Harness;
let world: World;
let vendor: { cookie: string; storeId: string };
let cityId: string;
let productId: string;
const headers = () => ({ cookie: world.adminCookie });
beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);
  vendor = await enableVendor(h, world.adminCookie, 'loc', 'loc-store', world.cityId);
});
afterAll(async () => { await h?.close(); });

describe('LOC-01 — managed cities and historical assignment integrity', () => {
  it('deletes an unused city and returns a clear missing-city response', async () => {
    const create = await h.app.inject({ method: 'POST', url: '/api/admin/cities', headers: headers(), payload: { name: 'مدينة غير مرتبطة', slug: 'unused-city' } });
    expect(create.statusCode).toBe(201);
    const id = create.json().city.id;
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/cities/${id}`, headers: headers() })).statusCode).toBe(204);
    expect((await h.app.inject({ method: 'GET', url: `/api/cities/by-id/${id}` })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'PATCH', url: `/api/admin/cities/${id}`, headers: headers(), payload: { isActive: true } })).statusCode).toBe(404);
  });
  it('guards every management action and validates names without side effects', async () => {
    for (const method of ['GET', 'POST', 'PATCH', 'DELETE'] as const) {
      const url = `/api/admin/cities${['PATCH', 'DELETE'].includes(method) ? `/${world.cityId}` : ''}`;
      expect((await h.app.inject({ method, url, headers: { cookie: vendor.cookie }, ...(method === 'POST' || method === 'PATCH' ? { payload: { name: 'محظورة', slug: 'denied' } } : {}) })).statusCode).toBe(403);
    }
    expect((await h.app.inject({ method: 'POST', url: '/api/admin/cities', headers: headers(), payload: { name: '   ', slug: 'blank' } })).statusCode).toBe(400);
    const create = await h.app.inject({ method: 'POST', url: '/api/admin/cities', headers: headers(), payload: { name: '  مدينة   الاختبار  ', slug: 'loc-test', position: 17 } });
    expect(create.statusCode).toBe(201);
    expect(create.json().city.name).toBe('مدينة الاختبار');
    cityId = create.json().city.id;
    const duplicates = await Promise.all(['dup-one', 'dup-two'].map((slug) => h.app.inject({ method: 'POST', url: '/api/admin/cities', headers: headers(), payload: { name: 'مدينة    الاختبار', slug } })));
    expect(duplicates.map((r) => r.statusCode)).toEqual([409, 409]);
    // Database uniqueness also protects callers that bypass API normalization.
    await expect(h.app.db.insert(cities).values({ name: '\tمدينة    الاختبار ', slug: 'direct-duplicate' })).rejects.toThrow();
  });
  it('assigns active cities, inherits store city and reports effective counts', async () => {
    const changed = await h.app.inject({ method: 'PATCH', url: '/api/vendor/store', headers: { cookie: vendor.cookie }, payload: { cityId } });
    expect(changed.statusCode).toBe(200);
    const create = await h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: vendor.cookie }, payload: {
      title: 'منتج الموقع', slug: 'loc-product', categoryId: world.categoryId, variants: [{ sku: 'LOC-001', priceMinor: 12345, stockOnHand: 4 }],
    } });
    expect(create.statusCode).toBe(201);
    productId = create.json().product.id;
    await h.app.db.update(products).set({ editorialStatus: 'published' }).where(eq(products.id, productId));
    const detail = await h.app.inject({ method: 'GET', url: '/api/products/loc-product' });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().product.city.name).toBe('مدينة الاختبار');
    const list = await h.app.inject({ method: 'GET', url: '/api/admin/cities?q=الاختبار&sort=products', headers: headers() });
    expect(list.json().cities).toHaveLength(1);
    expect(list.json().cities[0]).toMatchObject({ id: cityId, storeCount: 1, productCount: 1 });
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/cities/${cityId}`, headers: headers() })).statusCode).toBe(409);
  });
  it('deactivates without resetting order or breaking history; rejects new assignments', async () => {
    const patch = await h.app.inject({ method: 'PATCH', url: `/api/admin/cities/${cityId}`, headers: headers(), payload: { isActive: false } });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().city).toMatchObject({ isActive: false, position: 17 });
    const publicList = await h.app.inject({ method: 'GET', url: '/api/cities' });
    expect(publicList.json().cities.some((city: { id: string }) => city.id === cityId)).toBe(false);
    expect((await h.app.inject({ method: 'GET', url: `/api/cities/by-id/${cityId}` })).json().city.isActive).toBe(false);
    expect((await h.app.inject({ method: 'PATCH', url: '/api/vendor/store', headers: { cookie: vendor.cookie }, payload: { cityId, description: 'احتفاظ بالرابط السابق' } })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/products/loc-product' })).json().product.city.name).toBe('مدينة الاختبار');
    const productPatch = await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: { cookie: vendor.cookie }, payload: { cityId } });
    expect(productPatch.statusCode).toBe(400);
    expect(productPatch.json().error.code).toBe('CITY_INACTIVE');
    const registration = await h.app.inject({ method: 'POST', url: '/api/auth/register-vendor', payload: {
      email: 'inactive@loc.test', password: 'test-password-123', displayName: 'تاجر', storeName: 'متجر', slug: 'inactive-store', cityId,
    } });
    expect(registration.statusCode).toBe(400);
    expect(registration.json().error.code).toBe('CITY_INACTIVE');
  });
  it('retains direct inactive product links, allows clearing, and rejects unknown IDs atomically', async () => {
    await h.app.db.update(products).set({ cityId }).where(eq(products.id, productId));
    expect((await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: { cookie: vendor.cookie }, payload: { cityId, title: 'عنوان محفوظ' } })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: { cookie: vendor.cookie }, payload: { cityId: '00000000-0000-4000-8000-000000000000', title: 'لا يحفظ' } })).statusCode).toBe(400);
    const product = (await h.app.db.select().from(products).where(eq(products.id, productId)))[0]!;
    expect(product.title).toBe('عنوان محفوظ'); expect(product.cityId).toBe(cityId);
    expect((await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: { cookie: vendor.cookie }, payload: { cityId: null } })).statusCode).toBe(200);
  });
  it('serializes concurrent assignment and deletion without losing the link', async () => {
    const create = await h.app.inject({ method: 'POST', url: '/api/admin/cities', headers: headers(), payload: { name: 'مدينة التزامن', slug: 'loc-race' } });
    const id = create.json().city.id;
    const [assignment, deletion] = await Promise.all([
      h.app.inject({ method: 'PATCH', url: '/api/vendor/store', headers: { cookie: vendor.cookie }, payload: { cityId: id } }),
      h.app.inject({ method: 'DELETE', url: `/api/admin/cities/${id}`, headers: headers() }),
    ]);
    expect([[200, 409], [400, 204]]).toContainEqual([assignment.statusCode, deletion.statusCode]);
    const store = (await h.app.inject({ method: 'GET', url: '/api/vendor/store', headers: { cookie: vendor.cookie } })).json().store;
    if (assignment.statusCode === 200) expect(store.cityId).toBe(id);
    else expect(store.cityId).toBe(cityId);
  });
  it('initializes Saudi options idempotently without reactivating or overwriting existing cities', async () => {
    await h.app.inject({ method: 'PATCH', url: `/api/admin/cities/${world.cityId}`, headers: headers(), payload: { name: 'الرياض المحفوظة', position: 777, isActive: false } });
    const calls = await Promise.all([0, 1].map(() => h.app.inject({ method: 'POST', url: '/api/admin/cities/initialize-saudi', headers: headers() })));
    expect(calls.map((res) => res.statusCode)).toEqual([200, 200]);
    const all = (await h.app.inject({ method: 'GET', url: '/api/admin/cities', headers: headers() })).json().cities;
    expect(all.filter((city: { slug: string }) => city.slug === 'jeddah')).toHaveLength(1);
    expect(all.find((city: { id: string }) => city.id === world.cityId)).toMatchObject({ name: 'الرياض المحفوظة', position: 777, isActive: false });
    await h.restart();
    expect((await h.app.inject({ method: 'GET', url: `/api/cities/by-id/${world.cityId}` })).json().city.name).toBe('الرياض المحفوظة');
  });
});
