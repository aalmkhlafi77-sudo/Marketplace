import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { auditLog } from '../../src/db/schema.mysql.js';
import { cookieHeader, createHarness, type Harness } from '../support/harness.js';

let h: Harness;
let adminCookie: string;
let cityId: string;

const adminCreds = {
  email: 'admin@vendors.test',
  password: 'admin-password-1',
  displayName: 'مدير',
};

async function login(email: string, password: string): Promise<string> {
  const res = await h.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password },
  });
  expect(res.statusCode).toBe(200);
  return cookieHeader(res);
}

async function registerVendor(
  suffix: string,
  slug: string,
): Promise<{ cookie: string; storeId: string }> {
  const res = await h.app.inject({
    method: 'POST',
    url: '/api/auth/register-vendor',
    payload: {
      email: `vendor-${suffix}@vendors.test`,
      password: 'vendor-password-1',
      displayName: `تاجر ${suffix}`,
      storeName: `متجر ${suffix}`,
      slug,
      cityId,
      description: 'وصف تجريبي',
      contactChannels: [{ type: 'whatsapp', value: `+9665000000${suffix.replace(/\D/g, '').padStart(2, '0').slice(-2)}` }],
    },
  });
  expect(res.statusCode).toBe(201);
  return { cookie: cookieHeader(res), storeId: res.json().store.id };
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();

  const setup = await h.app.inject({
    method: 'POST',
    url: '/api/setup/admin',
    payload: adminCreds,
  });
  expect(setup.statusCode).toBe(201);
  adminCookie = await login(adminCreds.email, adminCreds.password);

  const city = await h.app.inject({
    method: 'POST',
    url: '/api/admin/cities',
    headers: { cookie: adminCookie },
    payload: { name: 'الرياض', slug: 'riyadh', position: 1 },
  });
  expect(city.statusCode).toBe(201);
  cityId = city.json().city.id;
});

afterAll(async () => {
  await h.close();
});

describe('P2b — cities, vendor registration, store lifecycle (DEC-16)', () => {
  it('admin manages cities; other roles cannot', async () => {
    const dup = await h.app.inject({
      method: 'POST',
      url: '/api/admin/cities',
      headers: { cookie: adminCookie },
      payload: { name: 'جدة', slug: 'riyadh' },
    });
    expect(dup.statusCode).toBe(409);

    const customer = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'c1@vendors.test',
        password: 'customer-pass-1',
        displayName: 'زبون',
      },
    });
    const cCookie = cookieHeader(customer);
    const forbidden = await h.app.inject({
      method: 'POST',
      url: '/api/admin/cities',
      headers: { cookie: cCookie },
      payload: { name: 'جدة', slug: 'jeddah' },
    });
    expect(forbidden.statusCode).toBe(403);

    const anonAdminData = await h.app.inject({ method: 'GET', url: '/api/admin/stores' });
    expect(anonAdminData.statusCode).toBe(401);
    const customerAdminData = await h.app.inject({
      method: 'GET', url: '/api/admin/stores', headers: { cookie: cCookie },
    });
    expect(customerAdminData.statusCode).toBe(403);

    const publicList = await h.app.inject({ method: 'GET', url: '/api/cities' });
    expect(publicList.statusCode).toBe(200);
    expect(publicList.json().cities.map((c: { slug: string }) => c.slug)).toContain(
      'riyadh',
    );
  });

  it('registers a vendor with a store (unique email/slug, valid city)', async () => {
    const invalidChannel = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register-vendor',
      payload: {
        email: 'vendor-invalid-contact@vendors.test',
        password: 'vendor-password-1',
        displayName: 'تواصل غير صالح',
        storeName: 'متجر تواصل غير صالح',
        slug: 'vendor-invalid-contact',
        contactChannels: [{ type: 'whatsapp', value: 'not-a-phone-number' }],
      },
    });
    expect(invalidChannel.statusCode).toBe(400);

    const first = await registerVendor('01', 'vendor-one');
    expect(first.storeId).toBeTruthy();

    const dupEmail = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register-vendor',
      payload: {
        email: 'vendor-01@vendors.test',
        password: 'vendor-password-1',
        displayName: 'مكرر',
        storeName: 'متجر مكرر',
        slug: 'vendor-other',
        cityId,
      },
    });
    expect(dupEmail.statusCode).toBe(409);
    expect(dupEmail.json().error.code).toBe('EMAIL_TAKEN');

    const dupSlug = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register-vendor',
      payload: {
        email: 'vendor-02@vendors.test',
        password: 'vendor-password-1',
        displayName: 'آخر',
        storeName: 'متجر آخر',
        slug: 'vendor-one',
        cityId,
      },
    });
    expect(dupSlug.statusCode).toBe(409);
    expect(dupSlug.json().error.code).toBe('SLUG_TAKEN');

    const badCity = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register-vendor',
      payload: {
        email: 'vendor-03@vendors.test',
        password: 'vendor-password-1',
        displayName: 'ثالث',
        storeName: 'متجر ثالث',
        slug: 'vendor-three',
        cityId: '00000000-0000-4000-8000-000000000000',
      },
    });
    expect(badCity.statusCode).toBe(400);
    expect(badCity.json().error.code).toBe('CITY_NOT_FOUND');
  });

  it('scopes vendor endpoints to the signed-in vendor', async () => {
    const { cookie } = await registerVendor('04', 'vendor-four');
    const own = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/store',
      headers: { cookie },
    });
    expect(own.statusCode).toBe(200);
    expect(own.json().store.slug).toBe('vendor-four');
    expect(own.json().store.status).toBe('registered');

    const anon = await h.app.inject({ method: 'GET', url: '/api/vendor/store' });
    expect(anon.statusCode).toBe(401);

    const customerRes = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'c2@vendors.test',
        password: 'customer-pass-1',
        displayName: 'زبون',
      },
    });
    const asCustomer = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/store',
      headers: { cookie: cookieHeader(customerRes) },
    });
    expect(asCustomer.statusCode).toBe(403);
  });

  it('walks the full lifecycle with explicit transitions only', async () => {
    const { cookie, storeId } = await registerVendor('05', 'vendor-five');

    // registered → pending_review (vendor submit)
    const submit = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/store/submit',
      headers: { cookie },
    });
    expect(submit.statusCode).toBe(200);
    expect(submit.json().store.status).toBe('pending_review');

    const submitAgain = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/store/submit',
      headers: { cookie },
    });
    expect(submitAgain.statusCode).toBe(409);

    // enable is invalid before approval
    const earlyEnable = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/enable`,
      headers: { cookie: adminCookie },
    });
    expect(earlyEnable.statusCode).toBe(409);
    expect(earlyEnable.json().error.code).toBe('INVALID_TRANSITION');

    // pending_review → approved → selling_enabled
    const approve = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/review`,
      headers: { cookie: adminCookie },
      payload: { action: 'approve' },
    });
    expect(approve.statusCode).toBe(200);
    expect(approve.json().store.status).toBe('approved');

    const enable = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/enable`,
      headers: { cookie: adminCookie },
    });
    expect(enable.statusCode).toBe(200);
    expect(enable.json().store.status).toBe('selling_enabled');

    // DEC-16 (أ): hold requires a reason and does not touch anything else
    const holdNoReason = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/hold`,
      headers: { cookie: adminCookie },
      payload: {},
    });
    expect(holdNoReason.statusCode).toBe(400);

    const hold = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/hold`,
      headers: { cookie: adminCookie },
      payload: { reason: 'انتظار مستندات' },
    });
    expect(hold.statusCode).toBe(200);
    expect(hold.json().store.status).toBe('on_hold');
    expect(hold.json().store.holdReason).toBe('انتظار مستندات');

    const holdAgain = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/hold`,
      headers: { cookie: adminCookie },
      payload: { reason: 'مرة أخرى' },
    });
    expect(holdAgain.statusCode).toBe(409);

    // re-enable is an explicit audited admin action
    const resume = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/resume`,
      headers: { cookie: adminCookie },
    });
    expect(resume.statusCode).toBe(200);
    expect(resume.json().store.status).toBe('selling_enabled');

    const disable = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/disable`,
      headers: { cookie: adminCookie },
      payload: { reason: 'مخالفة شروط الاستخدام' },
    });
    expect(disable.statusCode).toBe(200);
    expect(disable.json().store.status).toBe('disabled');

    const editDisabled = await h.app.inject({
      method: 'PATCH',
      url: '/api/vendor/store',
      headers: { cookie },
      payload: { description: 'محاولة تعديل' },
    });
    expect(editDisabled.statusCode).toBe(409);
    expect(editDisabled.json().error.code).toBe('STORE_DISABLED');

    const auditRows = await h.app.db
      .select({ action: auditLog.action, details: auditLog.details })
      .from(auditLog)
      .orderBy(asc(auditLog.id));
    const actions = auditRows.map((r) => r.action);
    expect(actions).toContain('store.created');
    expect(actions).toContain('store.submitted');
    expect(actions).toContain('store.review_approve');
    expect(actions).toContain('store.enable');
    expect(actions).toContain('store.hold');
    expect(actions).toContain('store.resume');
    expect(actions).toContain('store.disable');
    const holdRow = auditRows.find((r) => r.action === 'store.hold');
    expect(holdRow?.details).toMatchObject({ reason: 'انتظار مستندات' });
  });

  it('public store visibility follows status (DEC-16: on_hold stays visible)', async () => {
    const { cookie, storeId } = await registerVendor('06', 'vendor-six');

    const hiddenBefore = await h.app.inject({
      method: 'GET',
      url: '/api/stores/vendor-six',
    });
    expect(hiddenBefore.statusCode).toBe(404);

    await h.app.inject({
      method: 'POST',
      url: '/api/vendor/store/submit',
      headers: { cookie },
    });
    await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/review`,
      headers: { cookie: adminCookie },
      payload: { action: 'approve' },
    });
    const visible = await h.app.inject({
      method: 'GET',
      url: '/api/stores/vendor-six',
    });
    expect(visible.statusCode).toBe(200);
    expect(visible.json().store.status).toBe('approved');

    await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/hold`,
      headers: { cookie: adminCookie },
      payload: { reason: 'تعليق مؤقت' },
    });
    const heldVisible = await h.app.inject({
      method: 'GET',
      url: '/api/stores/vendor-six',
    });
    expect(heldVisible.statusCode).toBe(200);
    expect(heldVisible.json().store.status).toBe('on_hold');

    await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${storeId}/disable`,
      headers: { cookie: adminCookie },
      payload: { reason: 'إغلاق نهائي' },
    });
    const disabledHidden = await h.app.inject({
      method: 'GET',
      url: '/api/stores/vendor-six',
    });
    expect(disabledHidden.statusCode).toBe(404);
  });

  it('rejects unknown store slugs without leaking existence', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/api/stores/nope-none' });
    expect(res.statusCode).toBe(404);
    void eq;
  });

  it('accepts vendor registration without a city (FEAT-LOC-01: city optional)', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register-vendor',
      payload: {
        email: 'vendor-nocity@catalog.test',
        password: 'vendor-password-1',
        displayName: 'تاجر بلا مدينة',
        storeName: 'متجر بلا مدينة',
        slug: 'vendor-nocity',
        contactChannels: [{ type: 'whatsapp', value: '+966500000009' }],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().store.cityId).toBeNull();

    const cookie = cookieHeader(res);
    const store = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/store',
      headers: { cookie },
    });
    expect(store.statusCode).toBe(200);
    expect(store.json().store.cityId).toBeNull();

    // Unknown city still rejected when provided.
    const bad = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register-vendor',
      payload: {
        email: 'vendor-badcity@catalog.test',
        password: 'vendor-password-1',
        displayName: 'تاجر مدينة خاطئة',
        storeName: 'متجر مدينة خاطئة',
        slug: 'vendor-badcity',
        cityId: '00000000-0000-4000-8000-000000000000',
      },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('CITY_NOT_FOUND');
  });
  it('lists only public stores with live search, city, pagination, and lifecycle visibility', async () => {
    const registered = await registerVendor('directory', 'directory-store');
    const beforeApproval = await h.app.inject({ method: 'GET', url: '/api/stores?q=متجر%20directory' });
    expect(beforeApproval.statusCode).toBe(200);
    expect(beforeApproval.json().total).toBe(0);

    const submit = await h.app.inject({
      method: 'POST', url: '/api/vendor/store/submit', headers: { cookie: registered.cookie },
    });
    expect(submit.statusCode).toBe(200);
    const approve = await h.app.inject({
      method: 'POST', url: `/api/admin/stores/${registered.storeId}/review`,
      headers: { cookie: adminCookie }, payload: { action: 'approve' },
    });
    expect(approve.statusCode).toBe(200);
    const enable = await h.app.inject({
      method: 'POST', url: `/api/admin/stores/${registered.storeId}/enable`, headers: { cookie: adminCookie },
    });
    expect(enable.statusCode).toBe(200);

    const visible = await h.app.inject({
      method: 'GET', url: `/api/stores?q=${encodeURIComponent('متجر directory')}&city=riyadh&limit=1`,
    });
    expect(visible.statusCode).toBe(200);
    expect(visible.json().total).toBe(1);
    expect(visible.json().stores[0]).toMatchObject({
      slug: 'directory-store', status: 'selling_enabled', city: { slug: 'riyadh' },
    });

    const hold = await h.app.inject({
      method: 'POST', url: `/api/admin/stores/${registered.storeId}/hold`,
      headers: { cookie: adminCookie }, payload: { reason: 'إيقاف اختباري' },
    });
    expect(hold.statusCode).toBe(200);
    const stillVisible = await h.app.inject({
      method: 'GET', url: `/api/stores?q=${encodeURIComponent('متجر directory')}`,
    });
    expect(stillVisible.json().stores[0]?.status).toBe('on_hold');

    const disable = await h.app.inject({
      method: 'POST', url: `/api/admin/stores/${registered.storeId}/disable`,
      headers: { cookie: adminCookie }, payload: { reason: 'إغلاق اختباري' },
    });
    expect(disable.statusCode).toBe(200);
    const hidden = await h.app.inject({
      method: 'GET', url: `/api/stores?q=${encodeURIComponent('متجر directory')}`,
    });
    expect(hidden.json().total).toBe(0);
  });
});
