import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cookieHeader, createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, multipartFile, type World } from '../support/fixtures.js';

let h: Harness;
let world: World;
let sellerA: { cookie: string; storeId: string };
let sellerB: { cookie: string; storeId: string };
let customerCookie = '';

async function registerSeller(suffix: string) {
  const response = await h.app.inject({ method: 'POST', url: '/api/auth/register-vendor', payload: {
    email: `m04-${suffix}@seller.test`, password: 'seller-password-1', displayName: `بائع ${suffix}`,
    storeName: `متجر ${suffix}`, slug: `m04-${suffix}`, cityId: world.cityId,
    contactChannels: [{ type: 'whatsapp', value: '+966501234567' }],
  } });
  expect(response.statusCode).toBe(201);
  return { cookie: cookieHeader(response), storeId: response.json().store.id as string };
}

async function approveAndEnable(storeId: string, sellerCookie: string) {
  const ownStore = await h.app.inject({ method: 'GET', url: '/api/vendor/store', headers: { cookie: sellerCookie } });
  let status = ownStore.json().store.status as string;
  if (status === 'registered') {
    const submitted = await h.app.inject({ method: 'POST', url: '/api/vendor/store/submit', headers: { cookie: sellerCookie } });
    expect(submitted.statusCode).toBe(200);
    status = submitted.json().store.status;
  }
  if (status === 'pending_review') {
    const decision = await h.app.inject({ method: 'POST', url: `/api/admin/stores/${storeId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve', note: 'تم التحقق من الطلب' } });
    expect(decision.statusCode).toBe(200);
    status = decision.json().store.status;
  }
  if (status === 'approved') expect((await h.app.inject({ method: 'POST', url: `/api/admin/stores/${storeId}/enable`, headers: { cookie: world.adminCookie } })).statusCode).toBe(200);
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);
  sellerA = await registerSeller('alpha');
  sellerB = await registerSeller('bravo');
  const registeredCustomer = await h.app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'm04-customer@seller.test', password: 'customer-password-1', displayName: 'عميل' } });
  customerCookie = cookieHeader(registeredCustomer);
});

afterAll(async () => { await h?.close(); });

describe('M04 seller lifecycle and tenant isolation', () => {
  it('submits, rejects with reason, resubmits, and requires admin store approval before seller publishing', async () => {
    const ownStore = await h.app.inject({ method: 'GET', url: '/api/vendor/store', headers: { cookie: sellerA.cookie } });
    expect(ownStore.statusCode).toBe(200);
    expect(ownStore.json().store.status).toBe('registered');
    expect((await h.app.inject({ method: 'POST', url: '/api/vendor/store/submit', headers: { cookie: sellerA.cookie } })).json().store.status).toBe('pending_review');

    const reject = await h.app.inject({ method: 'POST', url: `/api/admin/stores/${sellerA.storeId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'reject', note: 'أكمل بيانات النشاط التجاري' } });
    expect(reject.statusCode).toBe(200);
    expect(reject.json().store.status).toBe('registered');
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/store', headers: { cookie: sellerA.cookie } })).json().store.reviewNote).toBe('أكمل بيانات النشاط التجاري');
    await h.app.inject({ method: 'PATCH', url: '/api/vendor/store', headers: { cookie: sellerA.cookie }, payload: { description: 'تم استكمال ملف المتجر' } });
    expect((await h.app.inject({ method: 'POST', url: '/api/vendor/store/submit', headers: { cookie: sellerA.cookie } })).json().store.status).toBe('pending_review');
    await approveAndEnable(sellerA.storeId, sellerA.cookie);
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/dashboard', headers: { cookie: sellerA.cookie } })).json().store.status).toBe('selling_enabled');
  });

  it('protects store and product resources from another vendor, a customer, and anonymous access', async () => {
    await approveAndEnable(sellerB.storeId, sellerB.cookie);
    const uploaded = multipartFile('file', 'seller-logo.png', 'image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]));
    const logo = await h.app.inject({ method: 'POST', url: '/api/vendor/store/media?kind=logo', headers: { ...uploaded.headers, cookie: sellerA.cookie }, payload: uploaded.payload });
    expect(logo.statusCode).toBe(200);
    expect(logo.json().media.path).toMatch(/^uploads\/stores\//);
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/store', headers: { cookie: sellerA.cookie } })).json().store.logoPath).toBe(logo.json().media.path);

    const created = await h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: sellerA.cookie }, payload: {
      title: 'منتج بائع ألف', slug: 'm04-alpha-product', productType: 'simple', categoryId: world.categoryId,
      variants: [{ sku: 'A-001', color: 'أزرق', size: 'M', priceMinor: 2300, stockOnHand: 5 }],
    } });
    expect(created.statusCode).toBe(201);
    const productId = created.json().product.id as string;
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/products', headers: { cookie: sellerA.cookie } })).json().total).toBe(1);
    expect((await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: { cookie: sellerB.cookie } })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: { cookie: sellerB.cookie }, payload: { title: 'اختراق' } })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/publish`, headers: { cookie: customerCookie } })).statusCode).toBe(403);
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/dashboard' })).statusCode).toBe(401);
  });

  it('routes product approval and rejection through admin review before public visibility', async () => {
    const created = await h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: sellerA.cookie }, payload: {
      title: 'منتج للمراجعة', slug: 'm04-reviewed-product', productType: 'variable', categoryId: world.categoryId,
      variants: [
        { sku: 'REVIEW-BLUE-S', color: 'أزرق', size: 'S', priceMinor: 3200, stockOnHand: 7 },
        { sku: 'REVIEW-RED-M', color: 'أحمر', size: 'M', priceMinor: 3500, stockOnHand: 4 },
      ],
    } });
    expect(created.statusCode).toBe(201);
    const productId = created.json().product.id as string;
    expect(created.json().product.productType).toBe('variable');
    const requestReview = await h.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/publish`, headers: { cookie: sellerA.cookie } });
    expect(requestReview.statusCode).toBe(200);
    expect(requestReview.json().product.editorialStatus).toBe('pending_review');
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m04-reviewed-product' })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/product-reviews', headers: { cookie: world.adminCookie } })).json().products.map((product: { id: string }) => product.id)).toContain(productId);

    const rejected = await h.app.inject({ method: 'POST', url: `/api/admin/products/${productId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'reject', note: 'أضف وصفاً واضحاً للخامات' } });
    expect(rejected.statusCode).toBe(200);
    expect(rejected.json().product.editorialStatus).toBe('rejected');
    expect((await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: { cookie: sellerA.cookie } })).json().product.reviewNote).toBe('أضف وصفاً واضحاً للخامات');
    await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: { cookie: sellerA.cookie }, payload: { description: 'وصف واضح لخامات المنتج' } });
    expect((await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: { cookie: sellerA.cookie } })).json().product.editorialStatus).toBe('draft');
    await h.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/publish`, headers: { cookie: sellerA.cookie } });
    const approved = await h.app.inject({ method: 'POST', url: `/api/admin/products/${productId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });
    expect(approved.statusCode).toBe(200);
    expect(approved.json().product.editorialStatus).toBe('published');
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m04-reviewed-product' })).statusCode).toBe(200);
  });

  it('records only externally initiated contact events and scopes dashboards to the owning store', async () => {
    const products = (await h.app.inject({ method: 'GET', url: '/api/vendor/products', headers: { cookie: sellerA.cookie } })).json().products as Array<{ id: string; title: string }>;
    const visible = products.find((product) => product.title === 'منتج للمراجعة');
    expect(visible).toBeTruthy();
    const event = await h.app.inject({ method: 'POST', url: '/api/inquiries/started', payload: { productId: visible!.id, channelType: 'whatsapp' } });
    expect(event.statusCode).toBe(201);
    const vendorEvents = await h.app.inject({ method: 'GET', url: '/api/vendor/inquiries', headers: { cookie: sellerA.cookie } });
    expect(vendorEvents.json().total).toBe(1);
    expect(vendorEvents.json().inquiries[0]).toMatchObject({ product: { title: 'منتج للمراجعة' }, channelType: 'whatsapp', deliveryStatus: 'unknown' });
    expect(vendorEvents.json().inquiries[0]).not.toHaveProperty('customer');
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/inquiries', headers: { cookie: sellerB.cookie } })).json().total).toBe(0);
    expect((await h.app.inject({ method: 'POST', url: '/api/inquiries/started', payload: { productId: visible!.id, channelType: 'url' } })).statusCode).toBe(400);
    const dashboard = await h.app.inject({ method: 'GET', url: '/api/vendor/dashboard', headers: { cookie: sellerA.cookie } });
    expect(dashboard.json().metrics).toMatchObject({ publishedProducts: 1, contactStartsRecorded: 1 });
    expect(dashboard.json().subscription).toEqual({ available: false, status: null });

    await h.restart();
    const persistedDashboard = await h.app.inject({ method: 'GET', url: '/api/vendor/dashboard', headers: { cookie: sellerA.cookie } });
    expect(persistedDashboard.statusCode).toBe(200);
    expect(persistedDashboard.json().metrics).toMatchObject({ publishedProducts: 1, contactStartsRecorded: 1 });
    expect((await h.app.inject({ method: 'GET', url: '/api/products/m04-reviewed-product' })).statusCode).toBe(200);
  });
});
