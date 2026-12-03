import { expect } from 'vitest';
import { cookieHeader, type Harness } from './harness.js';

export interface World {
  adminCookie: string;
  cityId: string;
  categoryId: string;
}

export const adminCreds = {
  email: 'admin@catalog.test',
  password: 'admin-password-1',
  displayName: 'مدير الكتالوج',
};

export async function foundProfile(
  h: Harness,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const setup = await h.app.inject({
    method: 'POST',
    url: '/api/setup/admin',
    payload: adminCreds,
  });
  expect(setup.statusCode).toBe(201);
  const login = await h.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: adminCreds.email, password: adminCreds.password },
  });
  expect(login.statusCode).toBe(200);
  const adminCookie = cookieHeader(login);
  const profile = await h.app.inject({
    method: 'POST',
    url: '/api/admin/founding-profile',
    headers: { cookie: adminCookie },
    payload: {
      availabilityMode: 'quantity',
      commerceMode: 'orders',
      revenueMode: 'commission',
      currency: 'SAR',
      shippingEnabled: true,
      paymentMethods: ['manual'],
      commissionBps: 300,
      ...overrides,
    },
  });
  expect(
    profile.statusCode,
    `POST /api/admin/founding-profile failed (${profile.statusCode}): ${profile.body}`,
  ).toBe(201);
  return adminCookie;
}

export async function bootstrapCatalogWorld(
  h: Harness,
  profileOverrides: Record<string, unknown> = {},
): Promise<World> {
  const adminCookie = await foundProfile(h, profileOverrides);

  const city = await h.app.inject({
    method: 'POST',
    url: '/api/admin/cities',
    headers: { cookie: adminCookie },
    payload: { name: 'الرياض', slug: 'riyadh', position: 1 },
  });
  expect(city.statusCode).toBe(201);

  const category = await h.app.inject({
    method: 'POST',
    url: '/api/admin/categories',
    headers: { cookie: adminCookie },
    payload: { name: 'إلكترونيات', slug: 'electronics', position: 1 },
  });
  expect(category.statusCode).toBe(201);

  return {
    adminCookie,
    cityId: city.json().city.id,
    categoryId: category.json().category.id,
  };
}

/** Registers a vendor and walks them to selling_enabled. */
export async function enableVendor(
  h: Harness,
  adminCookie: string,
  suffix: string,
  slug: string,
  cityId: string,
): Promise<{ cookie: string; storeId: string }> {
  const reg = await h.app.inject({
    method: 'POST',
    url: '/api/auth/register-vendor',
    payload: {
      email: `vendor-${slug}@catalog.test`,
      password: 'vendor-password-1',
      displayName: `تاجر ${slug}`,
      storeName: `متجر ${slug}`,
      slug,
      cityId,
      contactChannels: [{ type: 'whatsapp', value: '+966500000000' }],
    },
  });
  expect(reg.statusCode).toBe(201);
  const cookie = cookieHeader(reg);
  const storeId = reg.json().store.id;

  expect(
    (
      await h.app.inject({
        method: 'POST',
        url: '/api/vendor/store/submit',
        headers: { cookie },
      })
    ).statusCode,
  ).toBe(200);
  expect(
    (
      await h.app.inject({
        method: 'POST',
        url: `/api/admin/stores/${storeId}/review`,
        headers: { cookie: adminCookie },
        payload: { action: 'approve' },
      })
    ).statusCode,
  ).toBe(200);
  expect(
    (
      await h.app.inject({
        method: 'POST',
        url: `/api/admin/stores/${storeId}/enable`,
        headers: { cookie: adminCookie },
      })
    ).statusCode,
  ).toBe(200);
  void suffix;
  return { cookie, storeId };
}

/** Admin approval is a separate mandatory step after a seller submits a product. */
export async function approveSubmittedProduct(h: Harness, adminCookie: string, productId: string) {
  const response = await h.app.inject({
    method: 'POST', url: `/api/admin/products/${productId}/review`,
    headers: { cookie: adminCookie }, payload: { action: 'approve' },
  });
  expect(response.statusCode).toBe(200);
  return response;
}

/** Builds a multipart/form-data body for image upload tests. */
export function multipartFile(
  field: string,
  filename: string,
  contentType: string,
  content: Buffer,
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----areaboundary7f3a9c';
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([head, content, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

export const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fake-png-body-for-tests-not-a-real-image'),
]);
