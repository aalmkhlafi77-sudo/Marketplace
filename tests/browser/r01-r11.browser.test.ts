import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { chromium, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, it } from 'vitest';
import { approveSubmittedProduct, bootstrapCatalogWorld, enableVendor } from '../support/fixtures.js';
import { cookieHeader, createHarness, type Harness } from '../support/harness.js';

let harness: Harness;
let browser: Browser;
let vite: ViteDevServer;
let baseUrl: string;
let adminCookie: string;
let sellerCookie: string;
let buyerCookie: string;
let threadId: string;
const productSlug = 'r0111-heritage';

beforeAll(async () => {
  harness = await createHarness();
  await harness.reset();
  const world = await bootstrapCatalogWorld(harness);
  adminCookie = world.adminCookie;
  const seller = await enableVendor(harness, adminCookie, 'r0111', 'r0111-store', world.cityId);
  sellerCookie = seller.cookie;
  const product = await harness.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: sellerCookie }, payload: {
    title: 'منتج معاينة التكامل', slug: productSlug, categoryId: world.categoryId,
    variants: [{ sku: 'R0111-1', priceMinor: 12000, stockOnHand: 4 }],
  } });
  expect(product.statusCode, product.body).toBe(201);
  const productId = product.json().product.id;
  const submit = await harness.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/publish`, headers: { cookie: sellerCookie } });
  expect(submit.statusCode, submit.body).toBe(200);
  await approveSubmittedProduct(harness, adminCookie, productId);
  const customization = await harness.app.inject({ method: 'GET', url: '/api/admin/storefront-customization', headers: { cookie: adminCookie } });
  const source = customization.json().draft ?? customization.json().published;
  const carousel = { type: 'product-carousel', enabled: true, title: 'منتجات مختارة', categoryId: null, limit: 8 };
  const draft = await harness.app.inject({ method: 'PUT', url: '/api/admin/storefront-customization/draft', headers: { cookie: adminCookie }, payload: {
    ...source,
    sections: [...source.sections.filter((section: { type: string }) => section.type !== 'product-carousel'),
      { ...carousel, id: randomUUID() }, { ...carousel, id: randomUUID(), title: '' },
      { ...carousel, id: randomUUID(), categoryId: world.categoryId, title: 'اختيارات القسم' }],
    bottomNav: { ...source.bottomNav, enabled: true },
  } });
  expect(draft.statusCode, draft.body).toBe(200);
  const publish = await harness.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/publish', headers: { cookie: adminCookie } });
  expect(publish.statusCode, publish.body).toBe(200);
  const buyer = await harness.app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'r0111-buyer@catalog.test', displayName: 'عميل المعاينة', password: 'fixture-buyer-123' } });
  expect(buyer.statusCode, buyer.body).toBe(201);
  buyerCookie = cookieHeader(buyer);
  const thread = await harness.app.inject({ method: 'POST', url: '/api/messages/threads', headers: { cookie: buyerCookie }, payload: { kind: 'customer_vendor', storeId: seller.storeId } });
  expect(thread.statusCode, thread.body).toBeLessThan(300);
  threadId = thread.json().thread.id;
  const message = await harness.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/messages`, headers: { cookie: sellerCookie, 'idempotency-key': 'r0111-browser-message-1' }, payload: { body: 'رسالة معاينة جديدة' } });
  expect(message.statusCode, message.body).toBe(201);
  const apiAddress = await harness.app.listen({ host: '127.0.0.1', port: 0 });
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), logLevel: 'error', server: {
    host: '127.0.0.1', port: 0, proxy: {
      '/api': { target: apiAddress, changeOrigin: true, configure: proxy => proxy.on('proxyReq', req => req.setHeader('origin', apiAddress)) },
      '/uploads': { target: apiAddress, changeOrigin: true },
    },
  } });
  await vite.listen();
  const address = vite.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('Vite server address missing');
  baseUrl = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
}, 90000);

afterAll(async () => {
  await browser?.close();
  await vite?.close();
  await harness?.close();
});

async function authenticate(context: BrowserContext, cookie: string) {
  await context.addCookies(cookie.split(';').map(part => {
    const [name, ...value] = part.trim().split('=');
    return { name: name!, value: value.join('='), url: baseUrl };
  }));
}

async function capture(page: Page, label: string) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), `marketplace-r0111-${page.viewportSize()?.width}-${label}.png`), animations: 'disabled' });
}

it('shows Spotlight navigation and favorites on mobile, preserves unread messages, filters in RTL and renders content and administration', async () => {
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const buyer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const seller = await browser.newPage({ viewport: { width: 768, height: 1024 } });
  const admin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors: string[] = [];
  for (const page of [guest, buyer, seller, admin]) page.on('pageerror', error => errors.push(error.message));
  await authenticate(buyer.context(), buyerCookie);
  await authenticate(seller.context(), sellerCookie);
  await authenticate(admin.context(), adminCookie);
  await guest.goto(`${baseUrl}/`);
  await expect(guest.getByRole('navigation', { name: 'شريط التنقل السفلي' })).toBeVisible();
  await guest.emulateMedia({ reducedMotion: 'reduce' });
  await expect(guest.locator('.spotlight-light')).toHaveCSS('transition-duration', '0s');
  await expect(guest.getByRole('heading', { name: 'منتجات مختارة', exact: true })).toHaveCount(1);
  await expect(guest.getByRole('heading', { name: 'اختيارات القسم', exact: true })).toBeVisible();
  await capture(guest, 'home');
  await guest.goto(`${baseUrl}/products`);
  const trigger = guest.getByRole('button', { name: /فتح فلاتر البحث/ });
  await expect(trigger).toBeVisible();
  await expect(guest.locator('.unified-filters-form')).toBeHidden();
  await trigger.click();
  const drawer = guest.getByRole('dialog', { name: 'خيارات البحث والسمات' });
  await expect(drawer).toBeVisible();
  await expect.poll(async () => Math.round((await drawer.boundingBox())?.x ?? -1)).toBeGreaterThanOrEqual(0);
  await capture(guest, 'filter-drawer');
  await guest.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await drawer.getByRole('button', { name: /كلمات البحث ونطاق السعر/ }).click();
  await drawer.getByRole('searchbox', { name: 'كلمات البحث' }).fill('معاينة التكامل');
  await drawer.getByRole('button', { name: /عرض النتائج/ }).click();
  await expect.poll(() => new URL(guest.url()).searchParams.get('q')).toBe('معاينة التكامل');
  await guest.getByRole('combobox', { name: 'ترتيب المنتجات' }).selectOption('price_desc');
  await expect.poll(() => new URL(guest.url()).searchParams.get('sort')).toBe('price_desc');
  const filteredUrl = guest.url();
  await guest.getByRole('heading', { name: 'منتج معاينة التكامل', exact: true }).getByRole('link').click();
  await expect(guest).toHaveURL(/\/products\/r0111-heritage/);
  const listingLink = guest.getByRole('navigation', { name: 'مسار التنقل' }).getByRole('link', { name: 'المنتجات', exact: true });
  await expect(listingLink).toHaveAttribute('href', new URL(filteredUrl).pathname + new URL(filteredUrl).search);
  await guest.goBack();
  await expect.poll(() => guest.url(), { message: `Back should restore ${filteredUrl}` }).toBe(filteredUrl);
  await expect(guest.getByRole('combobox', { name: 'ترتيب المنتجات' })).toHaveValue('price_desc');
  await capture(guest, 'filtered-catalog');
  await guest.getByRole('button', { name: /إضافة منتج معاينة التكامل إلى المفضلة/ }).click();
  await guest.getByRole('navigation', { name: 'شريط التنقل السفلي' }).getByRole('link', { name: /المفضلة/ }).click();
  await expect(guest.getByRole('link', { name: 'منتج معاينة التكامل' }).first()).toBeVisible();
  await capture(guest, 'favorites');

  await buyer.bringToFront();
  await buyer.goto(`${baseUrl}/stores`);
  const nav = buyer.getByRole('navigation', { name: 'شريط التنقل السفلي' });
  // R19 removes stores/messages from this bar only; their routes and unread state remain.
  await expect(nav.getByRole('link', { name: 'المنتجات' })).toHaveAttribute('href', '/products');
  await expect(nav.getByRole('link', { name: /الرسائل/ })).toHaveCount(0);
  await expect.poll(async () => (await harness.app.inject({ method: 'GET', url: '/api/messages/unread-count', headers: { cookie: buyerCookie } })).json().count).toBe(1);
  const incoming = await harness.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/messages`, headers: { cookie: sellerCookie, 'idempotency-key': 'r0111-browser-message-2' }, payload: { body: 'رسالة لاحقة أثناء التصفح' } });
  expect(incoming.statusCode, incoming.body).toBe(201);
  await expect.poll(async () => (await harness.app.inject({ method: 'GET', url: '/api/messages/unread-count', headers: { cookie: buyerCookie } })).json().count).toBe(2);
  await capture(buyer, 'spotlight-navigation');
  await buyer.goto(`${baseUrl}/messages?thread=${threadId}`);
  await expect(buyer.getByText('رسالة معاينة جديدة').last()).toBeVisible();
  await expect(nav).toHaveCount(0);
  await expect.poll(async () => (await harness.app.inject({ method: 'GET', url: '/api/messages/unread-count', headers: { cookie: buyerCookie } })).json().count).toBe(0);
  await buyer.goto(`${baseUrl}/products/${productSlug}`);
  await expect(buyer.getByRole('heading', { name: 'منتج معاينة التكامل', level: 1, exact: true })).toBeVisible();
  await expect(buyer.getByRole('heading', { name: 'تقييمات منتج معاينة التكامل', exact: true })).toBeVisible();
  await capture(buyer, 'product');

  await seller.goto(`${baseUrl}/seller/store`);
  await expect(seller.getByRole('heading', { name: 'ملف المتجر' })).toBeVisible();
  await capture(seller, 'seller-privacy');
  await seller.getByLabel('المنطقة المعلنة للزوار').fill('منطقة المعاينة المعزولة');
  const privacySave = seller.getByRole('button', { name: 'حفظ إعدادات الظهور والخصوصية', exact: true });
  await privacySave.scrollIntoViewIfNeeded();
  // Put the save action above fixed navigation through actual scrolling, without hiding either control.
  await seller.evaluate(() => window.scrollBy(0, 200));
  await expect(privacySave).toBeVisible();
  const saveBounds = (await privacySave.boundingBox())!;
  const navBounds = (await seller.getByRole('navigation', { name: 'شريط التنقل السفلي' }).boundingBox())!;
  expect(saveBounds.y + saveBounds.height).toBeLessThanOrEqual(navBounds.y);
  await privacySave.click();
  await expect(seller.getByRole('status')).toContainText('تم حفظ بيانات الظهور');
  await seller.reload();
  await expect(seller.getByLabel('المنطقة المعلنة للزوار')).toHaveValue('منطقة المعاينة المعزولة');
  await seller.locator('.vendor-visibility-grid').scrollIntoViewIfNeeded();
  await capture(seller, 'seller-privacy-saved');
  await seller.goto(`${baseUrl}/stores/r0111-store`);
  await expect(seller.getByRole('heading', { level: 1 })).toBeVisible();
  await capture(seller, 'store');

  for (const [slug, label] of [['/about', 'about'], ['/help', 'help'], ['/policies', 'policies'], ['/admin/content', 'admin-content'], ['/admin/customization', 'admin-customization']] as const) {
    await admin.goto(`${baseUrl}${slug}`);
    await expect(admin.locator('main h1').first()).toBeVisible();
    await capture(admin, label);
  }
  expect(errors).toEqual([]);
}, 150000);
