export {};
/**
 * Populate a brand-new, isolated local dev database with synthetic DirectContact demo data.
 * Never resets or deletes data. Credentials are provided only by environment variables.
 */
const base = (process.env.DEMO_API_BASE ?? 'http://127.0.0.1:4000/api').replace(/\/$/, '');
const targetHost = new URL(base).hostname;
if (!['127.0.0.1', 'localhost', '[::1]'].includes(targetHost)) {
  throw new Error('The demo seed is local-only: DEMO_API_BASE must resolve to loopback.');
}
const adminEmail = process.env.DEMO_ADMIN_EMAIL?.trim();
const adminPassword = process.env.DEMO_ADMIN_PASSWORD;
const vendorEmail = process.env.DEMO_VENDOR_EMAIL?.trim();
const vendorPassword = process.env.DEMO_VENDOR_PASSWORD;

if (!adminEmail || !adminPassword || !vendorEmail || !vendorPassword) {
  throw new Error(
    'Set DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD, DEMO_VENDOR_EMAIL, and DEMO_VENDOR_PASSWORD. Do not put these values in the repository.',
  );
}
if (adminPassword.length < 12 || vendorPassword.length < 12) {
  throw new Error('Demo passwords must each contain at least 12 characters.');
}

async function request(
  path: string,
  options: { method?: string; cookie?: string; body?: unknown } = {},
): Promise<{ data: any; cookie?: string }> {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await response.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    throw new Error(`${options.method ?? 'GET'} ${path} → ${response.status}: ${JSON.stringify(data)}`);
  }
  const setCookie = response.headers.getSetCookie?.() ?? [];
  const cookie = setCookie
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
  return { data, ...(cookie ? { cookie } : {}) };
}

async function post(path: string, body: unknown, cookie?: string) {
  return request(path, { method: 'POST', body, ...(cookie ? { cookie } : {}) });
}

const status = await request('/setup/status');
if (!status.data?.needsSetup) {
  throw new Error(
    'This database already contains a user. Seed only a fresh, isolated local database; this script never resets existing data.',
  );
}

await post('/setup/admin', {
  email: adminEmail,
  password: adminPassword,
  displayName: 'مدير تجريبي',
});
const adminLogin = await post('/auth/login', {
  email: adminEmail,
  password: adminPassword,
});
const adminCookie = adminLogin.cookie;
if (!adminCookie) throw new Error('Admin login succeeded without a session cookie.');

await post(
  '/admin/founding-profile',
  {
    availabilityMode: 'catalog',
    commerceMode: 'direct_contact',
    revenueMode: 'subscription',
    currency: 'SAR',
    shippingEnabled: false,
    paymentMethods: [],
    commissionBps: null,
  },
  adminCookie,
);
const city = await post('/admin/cities', { name: 'الرياض (تجريبي)', slug: 'riyadh-demo', position: 1 }, adminCookie);
const category = await post('/admin/categories', {
  name: 'منسوجات تجريبية',
  slug: 'demo-textiles',
  position: 1,
}, adminCookie);

const vendor = await post('/auth/register-vendor', {
  email: vendorEmail,
  password: vendorPassword,
  displayName: 'بائع تجريبي',
  storeName: 'متجر العرض التجريبي',
  slug: 'demo-showcase-store',
  description: 'بيانات اصطناعية محلية للمعاينة فقط.',
  cityId: city.data.city.id,
  contactChannels: [{ type: 'whatsapp', value: '+966500000000' }],
});
const vendorCookie = vendor.cookie;
if (!vendorCookie) throw new Error('Vendor registration succeeded without a session cookie.');

await post('/vendor/store/submit', {}, vendorCookie);
await post(`/admin/stores/${vendor.data.store.id}/review`, { action: 'approve' }, adminCookie);
await post(`/admin/stores/${vendor.data.store.id}/enable`, {}, adminCookie);
const product = await post('/vendor/products', {
  title: 'سجادة تجريبية',
  slug: 'demo-rug',
  description: 'منتج اصطناعي محفوظ في قاعدة البيانات المحلية لتجربة صفحة المنتج والتواصل.',
  categoryId: category.data.category.id,
  cityId: city.data.city.id,
  availabilityState: 'available',
  variants: [
    { sku: 'DEMO-RUG-01', color: 'أحمر', size: '200×300 سم', priceMinor: 125000 },
    { sku: 'DEMO-RUG-02', color: 'أزرق', size: '250×350 سم', priceMinor: 185000 },
  ],
}, vendorCookie);
await post(`/vendor/products/${product.data.product.id}/publish`, {}, vendorCookie);

console.log('Synthetic demo data created in the isolated local database.');
console.log(`Admin email: ${adminEmail}`);
console.log(`Vendor email: ${vendorEmail}`);
console.log(`Store URL: ${base.replace(/\/api$/, '')}/stores/${vendor.data.store.slug}`);
console.log(`Product URL: ${base.replace(/\/api$/, '')}/products/${product.data.product.slug}`);
console.log('Keep passwords in your local shell environment; they are not printed or stored by this script.');
