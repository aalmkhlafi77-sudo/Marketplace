import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { messageEntries } from '../../src/db/schema.mysql.js';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, PNG_BYTES, type World } from '../support/fixtures.js';

let h: Harness;
let world: World;
let browser: Browser;
let customerContext: BrowserContext;
let vendorContext: BrowserContext;
let isolatedVendorContext: BrowserContext;
let adminContext: BrowserContext;
let customerPage: Page;
let vendorPage: Page;
let isolatedVendorPage: Page;
let adminPage: Page;
let vite: ViteDevServer;
let baseUrl = '';
let vendorStoreId = '';
let otherStoreId = '';
let productId = '';
let productSlug = 'm07-browser-product';
let threadId = '';
let attachmentUrl = '';
let privateRoot = '';
let oldChatRoot: string | undefined;
let oldApiTarget: string | undefined;
let oldRunnerTemp: string | undefined;
let storeSlug = 'm07-browser-store';
const customerEmail = 'm07-browser-customer@acceptance.test';
const customerPassword = 'customer-password-1';
const vendorEmail = `vendor-${storeSlug}@catalog.test`;
const vendorPassword = 'vendor-password-1';
const otherVendorEmail = 'vendor-m07-isolated-store@catalog.test';
const otherVendorPassword = 'vendor-password-1';
const adminEmail = 'admin@catalog.test';
const adminPassword = 'admin-password-1';

async function bootWebProxy() {
  const apiAddress = await h.app.listen({ host: '127.0.0.1', port: 0 });
  process.env.API_TARGET = apiAddress;
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false, proxy: { '/api': { changeOrigin: false }, '/uploads': { changeOrigin: false } } }, logLevel: 'error' });
  await vite.listen();
  const address = vite.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('Vite browser server did not expose a TCP address');
  baseUrl = `http://127.0.0.1:${address.port}`;
}

async function login(page: Page, email: string, password: string, next = '/messages') {
  await page.goto(`${baseUrl}/login?next=${encodeURIComponent(next)}`, { waitUntil: 'networkidle' });
  await page.getByLabel('البريد الإلكتروني').fill(email);
  await page.getByLabel('كلمة المرور').fill(password);
  await page.getByRole('button', { name: 'تسجيل الدخول' }).click();
  const expected = new URL(next, 'http://arena.test');
  await page.waitForURL((url) => url.pathname === expected.pathname && url.search === expected.search, { timeout: 15000 });
}

beforeAll(async () => {
  oldChatRoot = process.env.CHAT_PRIVATE_ROOT;
  oldApiTarget = process.env.API_TARGET;
  oldRunnerTemp = process.env.RUNNER_TEMP;
  privateRoot = path.join(os.tmpdir(), `m07-private-browser-${process.pid}`);
  process.env.CHAT_PRIVATE_ROOT = privateRoot;
  process.env.RUNNER_TEMP = process.env.RUNNER_TEMP ?? os.tmpdir();
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h, { availabilityMode: 'quantity', commerceMode: 'direct_contact', revenueMode: 'subscription', commissionBps: null, shippingEnabled: false, paymentMethods: [] });
  const vendor = await enableVendor(h, world.adminCookie, 'm07-browser', storeSlug, world.cityId);
  vendorStoreId = vendor.storeId;
  const isolatedVendor = await enableVendor(h, world.adminCookie, 'm07-isolated', 'm07-isolated-store', world.cityId);
  otherStoreId = isolatedVendor.storeId;
  const registeredCustomer = await h.app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: customerEmail, password: customerPassword, displayName: 'عميل اختبار المراسلة' } });
  expect(registeredCustomer.statusCode).toBe(201);

  const created = await h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: vendor.cookie }, payload: {
    title: 'منتج اختبار المراسلة', description: 'سياق محفوظ في المحادثة', slug: productSlug, categoryId: world.categoryId, cityId: world.cityId,
    variants: [{ sku: 'M07-BROWSER-ONE', color: 'أخضر', size: 'M', priceMinor: 1800, stockOnHand: 4 }],
  } });
  expect(created.statusCode).toBe(201);
  productId = created.json().product.id;
  expect((await h.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/publish`, headers: { cookie: vendor.cookie } })).statusCode).toBe(200);
  expect((await h.app.inject({ method: 'POST', url: `/api/admin/products/${productId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } })).statusCode).toBe(200);

  await bootWebProxy();
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  customerContext = await browser.newContext({ viewport: { width: 412, height: 915 } });
  vendorContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  isolatedVendorContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  adminContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  customerPage = await customerContext.newPage();
  vendorPage = await vendorContext.newPage();
  isolatedVendorPage = await isolatedVendorContext.newPage();
  adminPage = await adminContext.newPage();
}, 90_000);

afterAll(async () => {
  await browser?.close();
  await vite?.close();
  await h?.close();
  await fs.rm(privateRoot, { recursive: true, force: true }).catch(() => undefined);
  if (oldChatRoot === undefined) delete process.env.CHAT_PRIVATE_ROOT; else process.env.CHAT_PRIVATE_ROOT = oldChatRoot;
  if (oldApiTarget === undefined) delete process.env.API_TARGET; else process.env.API_TARGET = oldApiTarget;
  if (oldRunnerTemp === undefined) delete process.env.RUNNER_TEMP; else process.env.RUNNER_TEMP = oldRunnerTemp;
});

describe('M07 messaging real-account browser acceptance on MariaDB', () => {
  it('keeps the customer, vendor and admin message links reachable through the UI-05 header', async () => {
    for (const [page, email, password, destination] of [
      [customerPage, customerEmail, customerPassword, '/messages'],
      [vendorPage, vendorEmail, vendorPassword, '/messages'],
      [adminPage, adminEmail, adminPassword, '/admin/messages'],
    ] as const) {
      await login(page, email, password, destination);
      for (const width of [390, 1440]) {
        await page.setViewportSize({width,height:900});
        await page.goto(baseUrl+'/',{waitUntil:'networkidle'});
        await page.getByRole('button',{name:/قائمة حساب /}).click();
        const messages=page.getByRole('menuitem',{name:/صندوق المراسلات/});
        await expect(messages).toHaveAttribute('href',destination);
        await messages.click();await page.waitForURL(url=>url.pathname===destination);
        await expect(page.locator('.messaging-page')).toBeVisible();
      }
      await page.setViewportSize(page===customerPage?{width:412,height:915}:{width:1280,height:900});
    }
  });

  it('covers customer-to-vendor messaging, unread notifications, private attachments, report/block, tenant isolation, and restart persistence', async () => {
    await login(customerPage, customerEmail, customerPassword, `/products/${productSlug}`);
    await customerPage.goto(`${baseUrl}/products/${productSlug}`, { waitUntil: 'networkidle' });
    await expect(customerPage.getByRole('heading', { name: 'منتج اختبار المراسلة', level: 1, exact: true })).toBeVisible();
    await expect(customerPage.getByRole('button', { name: 'استفسر عبر واتساب' })).toBeVisible();
    await customerPage.goto(`${baseUrl}/stores/${storeSlug}`, { waitUntil: 'networkidle' });
    await expect(customerPage.getByRole('button', { name: 'مراسلة البائع' })).toBeVisible();
    await expect(customerPage.getByRole('link', { name: /واتساب/ })).toBeVisible();
    await customerPage.goto(`${baseUrl}/products/${productSlug}`, { waitUntil: 'networkidle' });
    await customerPage.getByRole('button', { name: 'مراسلة البائع' }).click();
    await customerPage.waitForURL(/\/messages\?thread=/);
    threadId = new URL(customerPage.url()).searchParams.get('thread') ?? '';
    expect(threadId).toMatch(/^[0-9a-f-]{36}$/i);
    await customerPage.getByRole('heading', { name: 'المراسلات' }).waitFor();
    await expect(customerPage.getByLabel('اكتب رسالة')).toBeVisible();
    await expect(customerPage.locator('.conversation-header')).toContainText('منتج اختبار المراسلة');
    await expect(customerPage.getByRole('button', { name: 'العودة إلى قائمة المحادثات' })).toBeVisible();
    await expect(customerPage.locator('.message-sidebar')).toBeHidden();
    for (const width of [360, 390, 412]) {
      await customerPage.setViewportSize({ width, height: 915 });
      await expect(customerPage.locator('.conversation-title h2')).toBeVisible();
      await expect(customerPage.locator('.conversation-title')).toContainText('منتج اختبار المراسلة');
      await expect(customerPage.locator('.conversation-actions a')).toBeVisible();
      expect(await customerPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await customerPage.screenshot({ path: path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), `marketplace-m07-messaging-mobile-conversation-${width}.png`), fullPage: true });
    }
    await customerPage.getByRole('button', { name: 'العودة إلى قائمة المحادثات' }).click();
    await expect(customerPage.locator('.message-sidebar')).toBeVisible();
    await expect(customerPage.locator('.message-conversation')).toBeHidden();
    for (const width of [360, 390, 412]) {
      await customerPage.setViewportSize({ width, height: 915 });
      const inboxLayout = await customerPage.evaluate(() => {
        const workspace = document.querySelector('.message-workspace')!.getBoundingClientRect();
        const sidebar = document.querySelector('.message-sidebar')!.getBoundingClientRect();
        const threadList = document.querySelector('.thread-list')!;
        return { workspaceHeight: workspace.height, sidebarHeight: sidebar.height, viewportHeight: window.innerHeight, overflowY: getComputedStyle(threadList).overflowY };
      });
      expect(inboxLayout.workspaceHeight).toBeLessThan(inboxLayout.viewportHeight * 0.55);
      expect(Math.abs(inboxLayout.workspaceHeight - inboxLayout.sidebarHeight)).toBeLessThanOrEqual(2);
      expect(inboxLayout.overflowY).toBe('auto');
      expect(await customerPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await customerPage.screenshot({ path: path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), `marketplace-m07-messaging-mobile-list-${width}.png`), fullPage: true });
    }
    await customerPage.locator('.thread-list-item.is-selected').click();
    await expect(customerPage.locator('.message-conversation')).toBeVisible();
    await customerPage.keyboard.press('Tab');
    const skipLink = customerPage.locator('.skip-link');
    await skipLink.focus();
    const skipBounds = await skipLink.boundingBox();
    expect(skipBounds).not.toBeNull();
    expect(skipBounds!.x).toBeGreaterThanOrEqual(0);
    expect(skipBounds!.x + skipBounds!.width).toBeLessThanOrEqual(412);
    const headingBounds = await customerPage.locator('.messaging-heading h1').boundingBox();
    expect(headingBounds).not.toBeNull();
    const overlapsHeading = skipBounds!.x < headingBounds!.x + headingBounds!.width
      && skipBounds!.x + skipBounds!.width > headingBounds!.x
      && skipBounds!.y < headingBounds!.y + headingBounds!.height
      && skipBounds!.y + skipBounds!.height > headingBounds!.y;
    expect(overlapsHeading).toBe(false);
    expect(await skipLink.evaluate((element) => getComputedStyle(element).zIndex)).toBe('10000');

    let dropCommittedResponse = true;
    await customerPage.route(`**/api/messages/threads/${threadId}/messages`, async (route) => {
      if (dropCommittedResponse) {
        dropCommittedResponse = false;
        await route.fetch(); // Let MariaDB commit, then simulate a lost response to the browser.
        await route.abort('failed');
      } else await route.continue();
    });
    await customerPage.getByLabel('اكتب رسالة').fill('مرحباً، هل المنتج متوفر؟');
    await customerPage.getByRole('button', { name: 'إرسال الرسالة' }).click();
    await expect(customerPage.getByRole('button', { name: 'إعادة محاولة الإرسال' })).toBeEnabled();
    await customerPage.getByRole('button', { name: 'إعادة محاولة الإرسال' }).click();
    await expect(customerPage.getByText('مرحباً، هل المنتج متوفر؟')).toBeVisible();
    await customerPage.unroute(`**/api/messages/threads/${threadId}/messages`);
    expect(await h.app.db.select().from(messageEntries).where(eq(messageEntries.threadId, threadId))).toHaveLength(1);
    await customerPage.locator('input[type="file"]').setInputFiles({ name: 'دليل-خاص.png', mimeType: 'image/png', buffer: PNG_BYTES });
    await expect(customerPage.getByRole('link', { name: 'دليل-خاص.png' })).toBeVisible();
    await customerPage.getByLabel('اكتب رسالة').fill('أرفقت صورة توضيحية خاصة.');
    await customerPage.getByRole('button', { name: 'إرسال الرسالة' }).click();
    await expect(customerPage.getByText('أرفقت صورة توضيحية خاصة.')).toBeVisible();
    const attachmentLink = customerPage.getByRole('link', { name: 'دليل-خاص.png' }).last();
    const attachmentHref = await attachmentLink.getAttribute('href');
    expect(attachmentHref).toBeTruthy();
    attachmentUrl = attachmentHref!;
    const servedAttachment = await customerPage.request.get(new URL(attachmentUrl, baseUrl).toString());
    expect(servedAttachment.status()).toBe(200);
    expect(servedAttachment.headers()['cache-control']).toContain('no-store');
    expect(Buffer.from(await servedAttachment.body()).equals(PNG_BYTES)).toBe(true);

    await login(vendorPage, vendorEmail, vendorPassword);
    await expect(vendorPage.getByRole('heading', { name: 'المراسلات' })).toBeVisible();
    const customerThread = vendorPage.locator('.thread-list-item').filter({ hasText: 'عميل اختبار المراسلة' });
    await expect(customerThread).toBeVisible({ timeout: 20000 });
    await expect(customerThread.locator('.thread-unread')).toHaveText('2');
    const unreadNotification = await vendorPage.request.get(`${baseUrl}/api/messages/unread-count`);
    expect((await unreadNotification.json()).count).toBe(2);
    await vendorPage.getByRole('button', { name: /الإشعارات/ }).click();
    await expect(vendorPage.getByRole('heading', { name: 'آخر الإشعارات' })).toBeVisible();
    await expect(vendorPage.locator('.message-notification')).toHaveCount(2);
    await vendorPage.getByRole('button', { name: 'إغلاق' }).click();
    await customerThread.click();
    await expect(vendorPage.getByText('هل المنتج متوفر؟')).toBeVisible();
    await expect(vendorPage.getByRole('link', { name: 'دليل-خاص.png' })).toBeVisible();
    await vendorPage.getByLabel('اكتب رسالة').fill('نعم، متوفر ويسعدنا مساعدتك.');
    await vendorPage.getByRole('button', { name: 'إرسال الرسالة' }).click();
    await expect(vendorPage.getByText('نعم، متوفر ويسعدنا مساعدتك.')).toBeVisible();
    await expect(customerPage.getByText('نعم، متوفر ويسعدنا مساعدتك.')).toBeVisible({ timeout: 12000 });

    await login(isolatedVendorPage, otherVendorEmail, otherVendorPassword);
    await expect(isolatedVendorPage.getByText('لا توجد محادثات بعد')).toBeVisible({ timeout: 12000 });
    const isolatedList = await isolatedVendorPage.request.get(`${baseUrl}/api/messages/threads`);
    expect((await isolatedList.json()).threads).toHaveLength(0);
    expect(otherStoreId).not.toBe(vendorStoreId);

    await vendorPage.getByRole('button', { name: 'مراسلة الإدارة' }).click();
    await expect(vendorPage.locator('.conversation-header')).toContainText('دعم');
    await vendorPage.getByLabel('اكتب رسالة').fill('أحتاج مساعدة في إدارة المتجر.');
    await vendorPage.getByRole('button', { name: 'إرسال الرسالة' }).click();
    await expect(vendorPage.locator('.message-stream').getByText('أحتاج مساعدة في إدارة المتجر.')).toBeVisible();
    await login(adminPage, adminEmail, adminPassword, '/admin/messages');
    await expect(adminPage.getByRole('heading', { name: 'صندوق مراسلات المنصة' })).toBeVisible();
    const supportItem = adminPage.locator('.thread-list-item').filter({ hasText: 'دعم الإدارة' });
    await expect(supportItem).toBeVisible({ timeout: 15000 });
    await supportItem.click();
    await expect(adminPage.locator('.message-stream').getByText('أحتاج مساعدة في إدارة المتجر.')).toBeVisible();
    await expect(adminPage.getByText('مرحباً، هل المنتج متوفر؟')).toHaveCount(0);
    await adminPage.getByLabel('اكتب رسالة').fill('وصل طلب الدعم إلى فريق الإدارة.');
    await adminPage.getByRole('button', { name: 'إرسال الرسالة' }).click();
    await expect(vendorPage.locator('.message-stream').getByText('وصل طلب الدعم إلى فريق الإدارة.')).toBeVisible({ timeout: 12000 });

    await customerPage.getByText('خيارات الأمان').click();
    await customerPage.getByLabel('إبلاغ عن المحادثة').fill('اختبار بلاغ من واجهة العميل');
    await customerPage.getByRole('button', { name: 'إرسال البلاغ' }).click();
    await expect(customerPage.getByText('تم إرسال البلاغ إلى فريق الإشراف المصرح.')).toBeVisible();
    await customerPage.getByRole('button', { name: 'حظر الطرف الآخر' }).click();
    await expect(customerPage.getByText('المراسلة متوقفة بسبب الحظر. ارفع الحظر للمتابعة.')).toBeVisible();

    const reportItem = adminPage.locator('.report-queue-item').filter({ hasText: 'اختبار بلاغ من واجهة العميل' });
    await expect(reportItem).toBeVisible({ timeout: 20000 });
    await reportItem.click();
    await expect(adminPage.getByText('أرفقت صورة توضيحية خاصة.')).toBeVisible();
    await expect(adminPage.getByRole('link', { name: 'دليل-خاص.png' })).toBeVisible();
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await adminPage.setViewportSize({ width, height: 900 });
      const overflow = await adminPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `admin messaging viewport overflow at ${width}px`).toBe(false);
    }
    await adminPage.setViewportSize({ width: 1280, height: 900 });
    await adminPage.getByLabel('ملاحظة المراجعة').fill('تم التحقق من البلاغ ضمن نطاقه المصرح.');
    await adminPage.getByRole('button', { name: 'تسجيل المراجعة' }).click();
    await expect(reportItem).toHaveCount(0);

    const privateFilesBeforeRestart = await fs.readdir(privateRoot);
    expect(privateFilesBeforeRestart.length).toBeGreaterThan(0);

    const customerCookies = await customerContext.cookies(baseUrl);
    const vendorCookies = await vendorContext.cookies(baseUrl);
    await vite.close();
    await h.restart();
    await bootWebProxy();
    await customerContext.addCookies(customerCookies);
    await vendorContext.addCookies(vendorCookies);
    await customerPage.goto(`${baseUrl}/messages?thread=${threadId}`, { waitUntil: 'networkidle' });
    await expect(customerPage.getByText('مرحباً، هل المنتج متوفر؟')).toBeVisible({ timeout: 15000 });
    await expect(customerPage.getByText('أرفقت صورة توضيحية خاصة.')).toBeVisible();
    const persisted = await customerPage.request.get(`${baseUrl}${attachmentUrl}`);
    expect(persisted.status()).toBe(200);
    expect(Buffer.from(await persisted.body()).equals(PNG_BYTES)).toBe(true);
    await customerPage.screenshot({ path: path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), 'marketplace-m07-messaging-mobile.png'), fullPage: true });
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await customerPage.setViewportSize({ width, height: 900 });
      const overflow = await customerPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `messaging viewport overflow at ${width}px`).toBe(false);
    }
    await customerPage.setViewportSize({ width: 412, height: 915 });

    await vendorPage.goto(`${baseUrl}/messages?thread=${threadId}`, { waitUntil: 'networkidle' });
    await expect(vendorPage.getByText('نعم، متوفر ويسعدنا مساعدتك.')).toBeVisible();
    await expect(vendorPage.getByRole('link', { name: 'دليل-خاص.png' })).toBeVisible();
    const publicPath = await vendorPage.request.get(`${baseUrl}/uploads/${path.basename(new URL(attachmentUrl, baseUrl).pathname)}`);
    expect(Buffer.from(await publicPath.body()).equals(PNG_BYTES)).toBe(false);
    expect(await fs.readdir(privateRoot)).toEqual(expect.arrayContaining(privateFilesBeforeRestart));
  }, 120_000);
});
