import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { sessions } from '../../src/db/schema.mysql.js';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import { cookieHeader, createHarness, type Harness } from '../support/harness.js';

let h: Harness;

beforeAll(async () => {
  h = await createHarness({
    ...process.env,
    SESSION_COOKIE_SAME_SITE: 'none',
    SESSION_COOKIE_SECURE: 'true',
    SESSION_COOKIE_PARTITIONED: 'true',
    SESSION_TTL_DAYS: '14',
  });
  await h.reset();
});

afterAll(async () => { await h.close(); });

describe('M02 embedded-admin session regression', () => {
  it('sets an iframe-compatible secure cookie, diagnoses auth state and preserves valid sessions', async () => {
    const anonymousMe = await h.app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(anonymousMe.statusCode).toBe(401);
    expect(anonymousMe.headers['x-session-status']).toBe('cookie_missing');
    const setup = await h.app.inject({ method: 'POST', url: '/api/setup/admin', payload: { email: 'embed-admin@example.test', password: 'embed-admin-password', displayName: 'مدير الاختبار' } });
    expect(setup.statusCode).toBe(201);
    const host = 'marketplace-preview.example.test';
    const originHeaders = { host, origin: `https://${host}` };
    const login = await h.app.inject({ method: 'POST', url: '/api/auth/login', headers: originHeaders, payload: { email: 'embed-admin@example.test', password: 'embed-admin-password' } });
    expect(login.statusCode).toBe(200);
    const setCookie = String(login.headers['set-cookie']);
    expect(setCookie).toMatch(/SameSite=None/i);
    expect(setCookie).toMatch(/; Secure/i);
    expect(setCookie).toMatch(/; HttpOnly/i);
    expect(setCookie).toMatch(/; Partitioned/i);
    expect(setCookie).toMatch(/; Path=\//i);
    expect(setCookie).not.toMatch(/; Domain=/i);
    expect(setCookie).toMatch(/Max-Age=1209600/i);
    expect(setCookie).toMatch(/Expires=/i);
    expect(h.app.config.sessionTtlDays).toBe(14);
    const rawTokenForExpiry = cookieHeader(login).match(/^sid=([^;]+)/)?.[1];
    const storedSession = await h.app.db.select().from(sessions).where(eq(sessions.tokenHash, createHash('sha256').update(rawTokenForExpiry!).digest('hex')));
    expect(storedSession).toHaveLength(1);
    expect(storedSession[0]!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 13 * 86_400_000);
    expect(storedSession[0]!.expiresAt.getTime()).toBeLessThan(Date.now() + 15 * 86_400_000);
    const adminCookie = cookieHeader(login);

    const me = await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { host, cookie: adminCookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.role).toBe('admin');
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/categories', headers: { host, cookie: adminCookie } })).statusCode).toBe(200);

    const originalNow = Date.now();
    vi.setSystemTime(originalNow + 30 * 60_000);
    try {
      const parallel = await Promise.all(Array.from({ length: 6 }, (_, index) => h.app.inject({ method: 'GET', url: index % 2 ? '/api/auth/me' : '/api/admin/categories', headers: { host, cookie: adminCookie } })));
      expect(parallel.every((response) => response.statusCode === 200)).toBe(true);
    } finally { vi.useRealTimers(); }

    const restartedApp = await buildApp({ config: h.app.config, db: h.app.db, pool: h.app.pool });
    try {
      const afterRestart = await restartedApp.inject({ method: 'GET', url: '/api/auth/me', headers: { host, cookie: adminCookie } });
      expect(afterRestart.statusCode).toBe(200);
      expect(afterRestart.json().user.role).toBe('admin');
    } finally { await restartedApp.close(); }

    const blockedMissingOrigin = await h.app.inject({ method: 'POST', url: '/api/admin/categories', headers: { host, cookie: adminCookie }, payload: { name: 'محظور', slug: 'blocked-category' } });
    expect(blockedMissingOrigin.statusCode).toBe(403);
    expect(blockedMissingOrigin.json().error.code).toBe('ORIGIN_REQUIRED');
    const blockedForeignOrigin = await h.app.inject({ method: 'POST', url: '/api/admin/categories', headers: { host, cookie: adminCookie, origin: 'https://attacker.example' }, payload: { name: 'محظور', slug: 'blocked-category' } });
    expect(blockedForeignOrigin.statusCode).toBe(403);
    const created = await h.app.inject({ method: 'POST', url: '/api/admin/categories', headers: { ...originHeaders, cookie: adminCookie }, payload: { name: 'تصنيف عبر iframe', slug: 'iframe-category' } });
    expect(created.statusCode).toBe(201);

    const anonymous = await h.app.inject({ method: 'GET', url: '/api/admin/categories', headers: { host } });
    expect(anonymous.statusCode).toBe(401);
    const customer = await h.app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'embed-customer@example.test', password: 'embed-customer-password', displayName: 'عميل' } });
    expect(customer.statusCode).toBe(201);
    const customerRead = await h.app.inject({ method: 'GET', url: '/api/admin/categories', headers: { host, cookie: cookieHeader(customer) } });
    expect(customerRead.statusCode).toBe(403);

    const rawToken = adminCookie.match(/^sid=([^;]+)/)?.[1];
    expect(rawToken).toBeTruthy();
    await h.app.db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.tokenHash, createHash('sha256').update(rawToken!).digest('hex')));
    const expiredResponse = await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { host, cookie: adminCookie } });
    expect(expiredResponse.statusCode).toBe(401);
    expect(expiredResponse.headers['x-session-status']).toBe('session_expired');
    const relogin = await h.app.inject({ method: 'POST', url: '/api/auth/login', headers: originHeaders, payload: { email: 'embed-admin@example.test', password: 'embed-admin-password' } });
    expect(relogin.statusCode).toBe(200);
    const reloginCookie = cookieHeader(relogin);
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { host, cookie: reloginCookie } })).json().user.role).toBe('admin');
    const logoutResponse = await h.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { ...originHeaders, cookie: reloginCookie } });
    expect(logoutResponse.statusCode).toBe(204);
    expect(String(logoutResponse.headers['set-cookie'])).toMatch(/; Partitioned/i);
    const loggedOut = await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { host, cookie: reloginCookie } });
    expect(loggedOut.statusCode).toBe(401);
    expect(loggedOut.headers['x-session-status']).toBe('session_unknown');
  });
});

describe('M02 admin vendor/store lifecycle and catalog journey', () => {
  it('creates and manages a vendor store, then exposes it for product creation and public browsing', async () => {
    // Reset/create a fresh world after the session regression assertions.
    await h.reset();
    const adminOrigin = { host: 'marketplace-preview.example.test', origin: 'https://marketplace-preview.example.test' };
    const setup = await h.app.inject({ method: 'POST', url: '/api/setup/admin', payload: { email: 'journey-admin@example.test', password: 'journey-admin-password', displayName: 'مدير الرحلة' } });
    expect(setup.statusCode).toBe(201);
    const login = await h.app.inject({ method: 'POST', url: '/api/auth/login', headers: adminOrigin, payload: { email: 'journey-admin@example.test', password: 'journey-admin-password' } });
    expect(login.statusCode).toBe(200);
    const adminCookie = cookieHeader(login);
    const authHeaders = { ...adminOrigin, cookie: adminCookie };
    const profile = await h.app.inject({ method: 'POST', url: '/api/admin/founding-profile', headers: authHeaders, payload: { availabilityMode: 'catalog', commerceMode: 'direct_contact', revenueMode: 'subscription', currency: 'SAR', commissionBps: null, shippingEnabled: false, paymentMethods: [] } });
    expect(profile.statusCode).toBe(201);
    const city = await h.app.inject({ method: 'POST', url: '/api/admin/cities', headers: authHeaders, payload: { name: 'الرياض', slug: 'journey-riyadh' } });
    expect(city.statusCode).toBe(201);
    const category = await h.app.inject({ method: 'POST', url: '/api/admin/categories', headers: authHeaders, payload: { name: 'تصنيف رحلة', slug: 'journey-category' } });
    expect(category.statusCode).toBe(201);
    const world = { adminCookie, cityId: city.json().city.id as string, categoryId: category.json().category.id as string };

    const noSession = await h.app.inject({ method: 'GET', url: '/api/admin/vendors' });
    expect(noSession.statusCode).toBe(401);
    const vendorCreate = await h.app.inject({ method: 'POST', url: '/api/admin/vendors', headers: authHeaders, payload: {
      email: 'new-vendor@example.test', password: 'vendor-initial-password', displayName: 'بائع تجريبي',
      storeName: 'متجر الرحلة', storeSlug: 'journey-store', description: 'وصف المتجر', cityId: world.cityId,
      phone: '+966511111111', whatsapp: '+966522222222',
    } });
    expect(vendorCreate.statusCode).toBe(201);
    const createdVendor = vendorCreate.json().vendor;
    const vendorId = createdVendor.id as string;
    const storeId = createdVendor.store.id as string;
    expect(createdVendor).toMatchObject({ email: 'new-vendor@example.test', displayName: 'بائع تجريبي', status: 'active', store: { name: 'متجر الرحلة', status: 'pending_review', cityId: world.cityId, phone: '+966511111111', whatsapp: '+966522222222' } });
    expect(JSON.stringify(createdVendor)).not.toContain('vendor-initial-password');
    const vendorLogin = await h.app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'new-vendor@example.test', password: 'vendor-initial-password' } });
    expect(vendorLogin.statusCode).toBe(200);
    expect(vendorLogin.json().user.role).toBe('vendor');
    const vendorCookie = cookieHeader(vendorLogin);
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: vendorCookie } })).json().user.role).toBe('vendor');
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/store', headers: { cookie: vendorCookie } })).json().store.id).toBe(storeId);

    const approved = await h.app.inject({ method: 'POST', url: `/api/admin/stores/${storeId}/review`, headers: authHeaders, payload: { action: 'approve', note: 'مطابقة بيانات المتجر' } });
    expect(approved.statusCode).toBe(200);
    const enabled = await h.app.inject({ method: 'POST', url: `/api/admin/stores/${storeId}/enable`, headers: authHeaders });
    expect(enabled.statusCode).toBe(200);
    const listedVendors = await h.app.inject({ method: 'GET', url: '/api/admin/vendors', headers: { host: adminOrigin.host, cookie: world.adminCookie } });
    expect(listedVendors.json().vendors.find((vendor: { id: string }) => vendor.id === vendorId).store.status).toBe('selling_enabled');

    const parent = await h.app.inject({ method: 'POST', url: '/api/admin/categories', headers: authHeaders, payload: { name: 'منزل', slug: 'home-main' } });
    expect(parent.statusCode).toBe(201);
    const child = await h.app.inject({ method: 'POST', url: '/api/admin/categories', headers: authHeaders, payload: { name: 'سجاد', slug: 'home-rugs', parentId: parent.json().category.id } });
    expect(child.statusCode).toBe(201);
    const categoryId = child.json().category.id;
    const categoryEdit = await h.app.inject({ method: 'PATCH', url: `/api/admin/categories/${categoryId}`, headers: authHeaders, payload: { name: 'سجاد منزلي', icon: '⌂' } });
    expect(categoryEdit.statusCode).toBe(200);
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/categories/${parent.json().category.id}`, headers: { ...adminOrigin, cookie: world.adminCookie } })).statusCode).toBe(204);
    const reparented = await h.app.inject({ method: 'GET', url: '/api/admin/categories', headers: { host: adminOrigin.host, cookie: world.adminCookie } });
    expect(reparented.json().categories.find((item: { id: string }) => item.id === categoryId).parentId).toBeNull();

    const brandCreate = await h.app.inject({ method: 'POST', url: '/api/admin/brands', headers: authHeaders, payload: { name: 'علامة الرحلة', slug: 'journey-brand' } });
    expect(brandCreate.statusCode).toBe(201);
    const brandId = brandCreate.json().brand.id;
    const logo = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('brand-logo')]);
    const boundary = '----admin-vendor-session-test';
    const multipart = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="logo.png"\r\nContent-Type: image/png\r\n\r\n`), logo, Buffer.from(`\r\n--${boundary}--\r\n`)]);
    const logoUpload = await h.app.inject({ method: 'POST', url: `/api/admin/brands/${brandId}/logo`, headers: { ...authHeaders, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload: multipart });
    expect(logoUpload.statusCode).toBe(200);

    const attributeCreate = await h.app.inject({ method: 'POST', url: '/api/admin/attributes', headers: authHeaders, payload: { name: 'الخامة', slug: 'material', valueType: 'select', options: ['صوف', 'قطن', 'حرير'] } });
    expect(attributeCreate.statusCode).toBe(201);
    const attributeId = attributeCreate.json().attribute.id;
    const attributeEdit = await h.app.inject({ method: 'PATCH', url: `/api/admin/attributes/${attributeId}`, headers: authHeaders, payload: { options: ['صوف', 'قطن', 'حرير', 'كتان'] } });
    expect(attributeEdit.statusCode, JSON.stringify(attributeEdit.json())).toBe(200);
    const unitCreate = await h.app.inject({ method: 'POST', url: '/api/admin/units', headers: authHeaders, payload: { name: 'قطعة', slug: 'piece', symbol: 'قطعة' } });
    expect(unitCreate.statusCode).toBe(201);
    const unitId = unitCreate.json().unit.id;
    expect((await h.app.inject({ method: 'PATCH', url: `/api/admin/units/${unitId}`, headers: authHeaders, payload: { symbol: 'pcs' } })).statusCode).toBe(200);

    const lookup = await h.app.inject({ method: 'GET', url: '/api/admin/products', headers: { host: adminOrigin.host, cookie: world.adminCookie } });
    expect(lookup.statusCode).toBe(200);
    const storeList = await h.app.inject({ method: 'GET', url: '/api/admin/stores', headers: { host: adminOrigin.host, cookie: world.adminCookie } });
    expect(storeList.json().stores.find((store: { id: string }) => store.id === storeId).status).toBe('selling_enabled');
    const simple = await h.app.inject({ method: 'POST', url: '/api/admin/products', headers: authHeaders, payload: {
      storeId, title: 'سجادة الرحلة', slug: 'journey-rug', categoryId, brandId, unitId, productType: 'simple',
      showPrice: true, availabilityState: 'available', editorialStatus: 'draft', variants: [{ sku: 'JOURNEY-RUG-1', priceMinor: 12550 }],
      attributeValues: [{ attributeId, value: 'صوف' }],
    } });
    expect(simple.statusCode).toBe(201);
    const productId = simple.json().product.id as string;
    const productImage = await h.app.inject({ method: 'POST', url: `/api/admin/products/${productId}/images`, headers: { ...authHeaders, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload: multipart });
    expect(productImage.statusCode).toBe(201);
    const productImagePath = productImage.json().image.path as string;
    const publish = await h.app.inject({ method: 'PATCH', url: `/api/admin/products/${productId}`, headers: authHeaders, payload: { editorialStatus: 'published' } });
    expect(publish.statusCode).toBe(200);
    const publicProduct = await h.app.inject({ method: 'GET', url: '/api/products/journey-rug' });
    expect(publicProduct.statusCode).toBe(200);
    expect(publicProduct.json().product.title).toBe('سجادة الرحلة');
    expect(publicProduct.json().images[0].path).toBe(productImagePath);

    const variable = await h.app.inject({ method: 'POST', url: '/api/admin/products', headers: authHeaders, payload: {
      storeId, title: 'غطاء متغير', slug: 'journey-variable-cover', productType: 'variable', editorialStatus: 'published',
      variants: [{ sku: 'COVER-RED', color: 'أحمر', size: 'صغير', priceMinor: 12550 }, { sku: 'COVER-BLUE', color: 'أزرق', size: 'كبير', priceMinor: 13990 }],
    } });
    expect(variable.statusCode).toBe(201);
    const variableProductId = variable.json().product.id as string;
    const variablePublic = await h.app.inject({ method: 'GET', url: '/api/products/journey-variable-cover' });
    expect(variablePublic.statusCode).toBe(200);
    expect(variablePublic.json().variants).toHaveLength(2);
    const variantEdit = await h.app.inject({ method: 'PATCH', url: `/api/admin/products/${variableProductId}`, headers: authHeaders, payload: { variants: [{ sku: 'COVER-RED', color: 'أحمر', size: 'صغير', priceMinor: 13000 }, { sku: 'COVER-BLUE', color: 'أزرق', size: 'كبير', priceMinor: 14000 }] } });
    expect(variantEdit.statusCode).toBe(200);
    const adminVariableReload = await h.app.inject({ method: 'GET', url: `/api/admin/products/${variableProductId}`, headers: { host: adminOrigin.host, cookie: world.adminCookie } });
    expect(adminVariableReload.statusCode, JSON.stringify(adminVariableReload.json())).toBe(200);
    expect(adminVariableReload.json().product).toMatchObject({ slug: 'journey-variable-cover', editorialStatus: 'published', availabilityState: 'available' });
    const variableReload = await h.app.inject({ method: 'GET', url: '/api/products/journey-variable-cover' });
    expect(variableReload.statusCode, JSON.stringify(variableReload.json())).toBe(200);
    expect(variableReload.json().variants[1].priceMinor).toBe(14000);

    const productEdit = await h.app.inject({ method: 'PATCH', url: `/api/admin/products/${productId}`, headers: authHeaders, payload: { title: 'سجادة الرحلة المعدلة' } });
    expect(productEdit.statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/products/journey-rug' })).json().product.title).toBe('سجادة الرحلة المعدلة');

    const reloadedVendorRows = await h.app.inject({ method: 'GET', url: '/api/admin/vendors', headers: { host: adminOrigin.host, cookie: world.adminCookie } });
    expect(reloadedVendorRows.json().vendors[0].store.name).toBe('متجر الرحلة');
    const changed = await h.app.inject({ method: 'PATCH', url: `/api/admin/vendors/${vendorId}`, headers: authHeaders, payload: { displayName: 'بائع معدل', storeName: 'متجر معدل', description: 'وصف معدل', phone: '+966533333333' } });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().vendor).toMatchObject({ displayName: 'بائع معدل', store: { name: 'متجر معدل', description: 'وصف معدل', phone: '+966533333333' } });
    const persisted = await h.app.inject({ method: 'GET', url: `/api/admin/products/${productId}`, headers: { host: adminOrigin.host, cookie: world.adminCookie } });
    expect(persisted.statusCode).toBe(200);
    expect(persisted.json().product.categoryId).toBe(categoryId);
    const disabledVendor = await h.app.inject({ method: 'PATCH', url: `/api/admin/vendors/${vendorId}`, headers: authHeaders, payload: { status: 'disabled' } });
    expect(disabledVendor.statusCode).toBe(200);
    expect(disabledVendor.json().vendor.store.status).toBe('on_hold');
    const activeVendor = await h.app.inject({ method: 'PATCH', url: `/api/admin/vendors/${vendorId}`, headers: authHeaders, payload: { status: 'active' } });
    expect(activeVendor.statusCode).toBe(200);
    expect((await h.app.inject({ method: 'POST', url: `/api/admin/stores/${storeId}/resume`, headers: authHeaders })).statusCode).toBe(200);

    const blockedDelete = await h.app.inject({ method: 'DELETE', url: `/api/admin/vendors/${vendorId}`, headers: authHeaders });
    expect(blockedDelete.statusCode).toBe(409);
    for (const id of [productId, variableProductId]) {
      expect((await h.app.inject({ method: 'PATCH', url: `/api/admin/products/${id}`, headers: authHeaders, payload: { editorialStatus: 'archived' } })).statusCode).toBe(200);
      expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/products/${id}`, headers: authHeaders })).statusCode).toBe(204);
    }
    expect(fs.existsSync(path.resolve(productImagePath))).toBe(false);
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/categories/${categoryId}`, headers: authHeaders })).statusCode).toBe(204);
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/attributes/${attributeId}`, headers: authHeaders })).statusCode).toBe(204);
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/units/${unitId}`, headers: authHeaders })).statusCode).toBe(204);
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/brands/${brandId}`, headers: authHeaders })).statusCode).toBe(204);
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/vendors/${vendorId}`, headers: authHeaders })).statusCode).toBe(204);
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/vendors', headers: { host: adminOrigin.host, cookie: world.adminCookie } })).json().vendors).toHaveLength(0);
  });
});
