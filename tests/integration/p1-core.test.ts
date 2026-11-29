import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { auditLog } from '../../src/db/schema.mysql.js';
import { cookieHeader, createHarness, type Harness } from '../support/harness.js';

let h: Harness;

const adminCreds = {
  email: 'Admin@Example.COM',
  password: 'strong-password-1',
  displayName: 'مدير الاختبار',
};

const validProfile = {
  availabilityMode: 'quantity',
  commerceMode: 'orders',
  revenueMode: 'commission',
  currency: 'SAR',
  shippingEnabled: true,
  paymentMethods: ['manual'],
  commissionBps: 500,
};

async function loginAdmin(): Promise<string> {
  const res = await h.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: adminCreds.email, password: adminCreds.password },
  });
  expect(res.statusCode).toBe(200);
  return cookieHeader(res);
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
});

afterAll(async () => {
  await h.close();
});

describe('P1 — setup, auth, founding profile, audit', () => {
  it('starts with needsSetup=true', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/api/setup/status' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ needsSetup: true });
  });

  it('rejects weak administrator password', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/setup/admin',
      payload: { ...adminCreds, password: 'short' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION');
  });

  it('creates the first administrator exactly once', async () => {
    const first = await h.app.inject({
      method: 'POST',
      url: '/api/setup/admin',
      payload: adminCreds,
    });
    expect(first.statusCode).toBe(201);

    const again = await h.app.inject({
      method: 'POST',
      url: '/api/setup/admin',
      payload: adminCreds,
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('SETUP_DONE');

    const status = await h.app.inject({ method: 'GET', url: '/api/setup/status' });
    expect(status.json().needsSetup).toBe(false);
  });

  it('login rejects unknown email and wrong password with a generic message', async () => {
    const unknown = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'nobody@example.com', password: 'whatever-123' },
    });
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json().error.message).toBe('invalid email or password');

    const wrong = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: adminCreds.email, password: 'wrong-password-1' },
    });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().error.message).toBe('invalid email or password');
  });

  it('login → me → logout → me cycle works', async () => {
    const cookie = await loginAdmin();

    const me = await h.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.role).toBe('admin');
    expect(me.json().user.email).toBe(adminCreds.email.toLowerCase());

    const logout = await h.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });
    expect(logout.statusCode).toBe(204);

    const meAfter = await h.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(meAfter.statusCode).toBe(401);
  });

  it('public registration creates a customer session', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'customer@example.com',
        password: 'customer-pass-1',
        displayName: 'عميل',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().user.role).toBe('customer');

    const cookie = cookieHeader(res);
    const me = await h.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.role).toBe('customer');
  });

  it('enforces authentication and roles on admin endpoints', async () => {
    const anon = await h.app.inject({
      method: 'POST',
      url: '/api/admin/founding-profile',
      payload: validProfile,
    });
    expect(anon.statusCode).toBe(401);

    const register = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'customer2@example.com',
        password: 'customer-pass-2',
        displayName: 'عميل آخر',
      },
    });
    const customerCookie = cookieHeader(register);
    const asCustomer = await h.app.inject({
      method: 'POST',
      url: '/api/admin/founding-profile',
      headers: { cookie: customerCookie },
      payload: validProfile,
    });
    expect(asCustomer.statusCode).toBe(403);
    expect(asCustomer.json().error.code).toBe('FORBIDDEN');
  });

  it('rejects incompatible founding configurations (DEC-28 and matrix rules)', async () => {
    const admin = await loginAdmin();

    const dec28 = await h.app.inject({
      method: 'POST',
      url: '/api/admin/founding-profile',
      headers: { cookie: admin },
      payload: {
        availabilityMode: 'catalog',
        commerceMode: 'direct_contact',
        revenueMode: 'commission',
        currency: 'SAR',
        shippingEnabled: false,
        paymentMethods: [],
        commissionBps: 100,
      },
    });
    expect(dec28.statusCode).toBe(400);
    expect(dec28.json().error.code).toBe('PROFILE_INCOMPATIBLE');
    const dec28Codes = dec28.json().error.details.map((d: { code: string }) => d.code);
    expect(dec28Codes).toContain('DEC28_CONFLICT');

    const noPath = await h.app.inject({
      method: 'POST',
      url: '/api/admin/founding-profile',
      headers: { cookie: admin },
      payload: { ...validProfile, paymentMethods: [] },
    });
    expect(noPath.statusCode).toBe(400);
    const noPathCodes = noPath.json().error.details.map((d: { code: string }) => d.code);
    expect(noPathCodes).toContain('ORDERS_NO_PAYMENT_PATH');

    const directWithCheckout = await h.app.inject({
      method: 'POST',
      url: '/api/admin/founding-profile',
      headers: { cookie: admin },
      payload: {
        availabilityMode: 'quantity',
        commerceMode: 'direct_contact',
        revenueMode: 'subscription',
        currency: 'SAR',
        shippingEnabled: true,
        paymentMethods: ['manual'],
        commissionBps: null,
      },
    });
    expect(directWithCheckout.statusCode).toBe(400);
    const directCodes = directWithCheckout
      .json()
      .error.details.map((d: { code: string }) => d.code);
    expect(directCodes).toContain('DIRECT_CONTACT_NO_CHECKOUT');
    expect(directCodes).toContain('DIRECT_CONTACT_NO_SHIPPING');
  });

  it('founds the profile once, replays idempotently, then locks', async () => {
    const admin = await loginAdmin();

    const first = await h.app.inject({
      method: 'POST',
      url: '/api/admin/founding-profile',
      headers: { cookie: admin, 'idempotency-key': 'founding-key-1' },
      payload: validProfile,
    });
    expect(first.statusCode).toBe(201);
    expect(first.json().profile.commissionBps).toBe(500);

    const replay = await h.app.inject({
      method: 'POST',
      url: '/api/admin/founding-profile',
      headers: { cookie: admin, 'idempotency-key': 'founding-key-1' },
      payload: validProfile,
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.json()).toEqual(first.json());

    const reusedKey = await h.app.inject({
      method: 'POST',
      url:'/api/admin/founding-profile',
      headers: { cookie: admin, 'idempotency-key': 'founding-key-1' },
      payload: { ...validProfile, commissionBps: 700 },
    });
    expect(reusedKey.statusCode).toBe(409);
    expect(reusedKey.json().error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    const noKey = await h.app.inject({
      method: 'POST',
      url: '/api/admin/founding-profile',
      headers: { cookie: admin },
      payload: validProfile,
    });
    expect(noKey.statusCode).toBe(409);
    expect(noKey.json().error.code).toBe('PROFILE_EXISTS');

    const patch = await h.app.inject({
      method: 'PATCH',
      url: '/api/admin/founding-profile',
      headers: { cookie: admin },
      payload: { revenueMode: 'subscription' },
    });
    expect(patch.statusCode).toBe(409);
    expect(patch.json().error.code).toBe('PROFILE_LOCKED');

    const publicView = await h.app.inject({ method: 'GET', url: '/api/profile' });
    expect(publicView.statusCode).toBe(200);
    expect(publicView.json().founded).toBe(true);
    expect(publicView.json().profile.commerceMode).toBe('orders');
    expect(publicView.json().profile.version).toBe(1);
  });

  it('records audit rows for setup, login, failures and founding', async () => {
    const rows = await h.app.db
      .select({ action: auditLog.action })
      .from(auditLog)
      .orderBy(asc(auditLog.id));
    const actions = rows.map((r) => r.action);
    expect(actions).toContain('setup.admin_created');
    expect(actions).toContain('auth.login');
    expect(actions).toContain('auth.login_failed');
    expect(actions).toContain('profile.founded');

    // No password material may ever land in audit details.
    const all = await h.app.db.select().from(auditLog);
    for (const row of all) {
      expect(JSON.stringify(row.details ?? null)).not.toContain(
        adminCreds.password,
      );
    }
  });

  it('persists data across a fresh application instance (restart)', async () => {
    const config = (await import('../../src/server/config.js')).loadConfig(
      process.env,
    );
    const { createDb, createPool } = await import('../../src/server/db.js');
    const { buildApp } = await import('../../src/server/app.js');
    const pool = createPool(config.databaseUrl, 3);
    const app2 = await buildApp({ config, db: createDb(pool), pool });
    try {
      const status = await app2.inject({ method: 'GET', url: '/api/setup/status' });
      expect(status.json().needsSetup).toBe(false);
      const profile = await app2.inject({ method: 'GET', url: '/api/profile' });
      expect(profile.json().founded).toBe(true);
      const login = await app2.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: adminCreds.email, password: adminCreds.password },
      });
      expect(login.statusCode).toBe(200);
    } finally {
      await app2.close();
      await pool.end();
    }
    void eq;
  });
});
