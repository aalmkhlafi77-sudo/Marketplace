import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { createHarness, cookieHeader, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, type World } from '../support/fixtures.js';

let h: Harness;
let world: World;
let browser: Browser;
let sellerContext: BrowserContext;
let adminContext: BrowserContext;
let page: Page;
let adminPage: Page;
let vite: ViteDevServer;
let baseUrl = '';
let apiTargetBefore: string | undefined;
let pixels: Buffer;
const screenshotRoot = process.env.RUNNER_TEMP ?? '/tmp';

async function attachCookies(context: BrowserContext, cookie: string) {
  await context.addCookies(cookie.split(';').map((part) => {
    const [name, ...values] = part.trim().split('=');
    return { name: name!, value: values.join('='), url: baseUrl, sameSite: 'Lax' as const };
  }));
}

async function assertResponsive(target: Page, prefix: string) {
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 1280, height: 720 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 360, height: 800 }]) {
    await target.setViewportSize(viewport);
    await target.evaluate(() => window.scrollTo(0, 0));
    const widths = await target.evaluate(() => ({ html: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    expect(widths.html, `${prefix} document overflow at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width);
    expect(widths.body, `${prefix} body overflow at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width);
    await target.screenshot({ path: path.join(screenshotRoot, `${prefix}-${viewport.width}.png`), fullPage: true });
  }
  await target.setViewportSize({ width: 390, height: 844 });
}

async function approveStoreFromAdmin(storeName: string) {
  await adminPage.goto(`${baseUrl}/admin/vendors`, { waitUntil: 'networkidle' });
  const row = adminPage.locator('tr').filter({ hasText: storeName });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'اعتماد' }).click();
  await expect(adminPage.getByText('تم اعتماد المتجر. فعّله للسماح بالنشر.', { exact: true })).toBeVisible();
}

async function approveProductFromAdmin(title: string) {
  await adminPage.goto(`${baseUrl}/admin/product-reviews`, { waitUntil: 'networkidle' });
  const card = adminPage.locator('.admin-review-card').filter({ hasText: title });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'اعتماد ونشر' }).click();
  await expect(adminPage.getByText(`تم اعتماد «${title}» ونشره.`, { exact: true })).toBeVisible();
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h, {
    availabilityMode: 'quantity', commerceMode: 'direct_contact', revenueMode: 'subscription',
    shippingEnabled: false, paymentMethods: [], commissionBps: null,
  });
  pixels = await fs.readFile(path.resolve('tests/support/browser-pixel.png'));
  const apiAddress = await h.app.listen({ host: '127.0.0.1', port: 0 });
  const apiOrigin = new URL(apiAddress).origin;
  apiTargetBefore = process.env.API_TARGET;
  process.env.API_TARGET = apiAddress;
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), server: {
    host: '127.0.0.1', port: 0, strictPort: false,
    proxy: {
      '/api': { target: apiAddress, changeOrigin: true, configure: (proxy) => proxy.on('proxyReq', (request) => request.setHeader('origin', apiOrigin)) },
      '/uploads': { target: apiAddress, changeOrigin: true },
    },
  }, logLevel: 'error' });
  await vite.listen();
  const address = vite.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('Vite seller acceptance server has no TCP address');
  baseUrl = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  sellerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await attachCookies(adminContext, world.adminCookie);
  page = await sellerContext.newPage();
  adminPage = await adminContext.newPage();
  await fs.mkdir(screenshotRoot, { recursive: true });
}, 90_000);

afterAll(async () => {
  if(page && !page.isClosed()) { await page.screenshot({path:path.join(screenshotRoot,'seller-latest.png'),fullPage:true}); await fs.writeFile(path.join(screenshotRoot,'seller-latest-dom.html'),await page.content()); }
  await browser?.close();
  await vite?.close();
  if (apiTargetBefore === undefined) delete process.env.API_TARGET;
  else process.env.API_TARGET = apiTargetBefore;
  await h?.close();
});

describe('real browser seller console acceptance backed by isolated MariaDB', () => {
  it('registers, administers, manages media and product lifecycle, enforces ownership, and stays usable on mobile/desktop', async () => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    adminPage.on('pageerror', error => errors.push(error.message));
    await page.goto(baseUrl + '/register/vendor', { waitUntil: 'networkidle' });
    await page.getByLabel('الاسم المعروض', { exact: true }).fill('M04 بائع قبول');
    await page.getByLabel('البريد الإلكتروني', { exact: true }).fill('m04-browser-vendor@acceptance.test');
    await page.getByLabel(/كلمة المرور/).fill('m04-seller-password-1');
    await page.getByLabel('اسم المتجر', { exact: true }).fill('متجر قبول M04');
    await page.getByLabel(/الرابط المختصر/).fill('m04-browser-store');
    await page.getByLabel('المدينة (اختياري)', { exact: true }).selectOption(world.cityId);
    await page.getByLabel(/نبذة عن المتجر/).fill('وصف قبل الاعتماد للاختبار الحقيقي.');
    await page.getByLabel('قيمة قناة التواصل').fill('+966501234567');
    await page.getByRole('button', { name: 'إنشاء حساب التاجر', exact: true }).click();
    await expect(page).toHaveURL(baseUrl + '/seller');
    await expect(page.getByRole('heading', { name: 'لوحة البائع', exact: true })).toBeVisible();
    await expect(page.locator('.seller-status-badge.status-registered')).toContainText('مسجّل');
    await expect(page.getByRole('link', { name: 'المحادثات والإشعارات', exact: true }).last()).toBeVisible();
    await page.getByRole('link', { name: 'إدارة بيانات المتجر', exact: true }).click();
    const storeEditor = page.locator('.seller-store-form');
    await storeEditor.getByLabel('اسم المتجر', { exact: true }).fill('متجر قبول M04 بعد التعديل');
    await storeEditor.getByRole('textbox', { name: 'وصف المتجر', exact: true }).fill('وصف متجر محدث للاختبار الفعلي.');
    await storeEditor.getByLabel('واتساب', { exact: true }).fill('+966509876543');
    await storeEditor.getByLabel('شعار المتجر', { exact: true }).setInputFiles({ name: 'seller-logo.png', mimeType: 'image/png', buffer: pixels });
    await storeEditor.getByLabel('غلاف المتجر', { exact: true }).setInputFiles({ name: 'seller-cover.png', mimeType: 'image/png', buffer: pixels });
    await storeEditor.getByRole('button', { name: 'حفظ ملف المتجر', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'حُفظ ملف المتجر' })).toBeVisible();
    await expect(page.getByAltText('شعار المتجر الحالي')).toBeVisible();
    const savedStore = await page.evaluate(async () => (await (await fetch('/api/vendor/store')).json()).store);
    expect(savedStore).toMatchObject({ name: 'متجر قبول M04 بعد التعديل', description: 'وصف متجر محدث للاختبار الفعلي.', logoPath: expect.stringMatching(/^uploads\/stores\//), coverPath: expect.stringMatching(/^uploads\/stores\//) });
    await assertResponsive(page, 'marketplace-seller-store-editor');
    await page.getByRole('button', { name: 'إرسال طلب المتجر للمراجعة', exact: true }).click();
    await expect(page.getByText('طلب المتجر قيد مراجعة الإدارة', { exact: true })).toBeVisible();
    await approveStoreFromAdmin('متجر قبول M04 بعد التعديل');
    await page.goto(baseUrl + '/seller', { waitUntil: 'networkidle' });
    await expect(page.locator('.seller-status-badge.status-approved')).toContainText('معتمد');
    await assertResponsive(page, 'marketplace-seller-console');

    // Approved, category-scoped attributes come from administration, never frontend fixtures.
    for (const [slug, name, options] of [['color', 'اللون', ['أزرق', 'أحمر']], ['size', 'المقاس', ['M', 'L']], ['material', 'الخامة', ['صوف', 'حرير']]] as const) {
      const response = await h.app.inject({ method: 'POST', url: '/api/admin/attributes', headers: { cookie: world.adminCookie }, payload: { name, slug, valueType: 'select', displayType: slug === 'color' ? 'color' : 'buttons', options: [...options], useInVariants: slug !== 'material', categoryIds: [world.categoryId] } });
      expect(response.statusCode).toBe(201);
    }
    await page.goto(baseUrl + '/seller/products/new', { waitUntil: 'networkidle' });
    await page.getByLabel('اسم المنتج', { exact: true }).fill('M04 منتج بسيط');
    await page.getByLabel('رابط المنتج (اختياري)', { exact: true }).fill('m04-simple-acceptance');
    await page.getByLabel('رمز المنتج SKU', { exact: true }).fill('M04-SIMPLE-SKU');
    await page.getByLabel('الوصف المختصر', { exact: true }).fill('وصف مختصر حقيقي محفوظ');
    await page.getByRole('tab', { name: 'التصنيف', exact: true }).click();
    await page.getByRole('radio', { name: 'إلكترونيات', exact: true }).check();
    await page.getByRole('tab', { name: 'الأسعار', exact: true }).click();
    await page.getByLabel('السعر الأساسي', { exact: true }).fill('150.00');
    await page.getByLabel('سعر التخفيض (اختياري)', { exact: true }).fill('129.00');
    await page.getByLabel('الكمية المتاحة', { exact: true }).fill('6');
    await page.getByRole('tab', { name: 'الصور والوسائط', exact: true }).click();
    await page.getByLabel('إضافة صور المنتج', { exact: true }).setInputFiles({ name: 'simple-product.png', mimeType: 'image/png', buffer: pixels });
    await page.getByRole('button', { name: 'حفظ كمسودة', exact: true }).click();
    await expect(page).toHaveURL(/\/seller\/products\/[^/]+\/edit/);
    await expect(page.getByText('حُفظ المنتج كمسودة.', { exact: true })).toBeVisible();
    const simpleId = new URL(page.url()).pathname.split('/')[3]!;
    const simpleDetail = await page.evaluate(async id => (await (await fetch('/api/vendor/products/' + id)).json()), simpleId);
    expect(simpleDetail.images).toHaveLength(1); expect(simpleDetail.images[0].variantId).toBeNull();
    expect(simpleDetail.variants[0]).toMatchObject({ priceMinor: 12900, compareAtPriceMinor: 15000 });
    await page.getByRole('link', { name: 'العودة للمنتجات', exact: true }).click();
    let simpleRow = page.locator('tbody tr').filter({ hasText: 'M04 منتج بسيط' });
    await simpleRow.getByRole('button', { name: 'إرسال للمراجعة', exact: true }).click();
    await expect(simpleRow.locator('.status-pending_review')).toContainText('قيد مراجعة المنتج');
    await approveProductFromAdmin('M04 منتج بسيط');
    await page.goto(baseUrl + '/products/m04-simple-acceptance', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'M04 منتج بسيط', exact: true })).toBeVisible();
    await expect(page.getByText('وصف مختصر حقيقي محفوظ', { exact: true })).toBeVisible();
    await expect(page.locator('.pdp-original-price')).toContainText('150');

    await page.goto(baseUrl + '/seller/products/new', { waitUntil: 'networkidle' });
    await page.getByLabel('نوع المنتج', { exact: true }).selectOption('variable');
    await page.getByLabel('اسم المنتج', { exact: true }).fill('M04 منتج متغير');
    await page.getByLabel('رابط المنتج (اختياري)', { exact: true }).fill('m04-variable-acceptance');
    await page.getByLabel('رمز المتغير الأول SKU', { exact: true }).fill('M04-VARIANT-BLUE');
    await page.getByRole('tab', { name: 'التصنيف', exact: true }).click();
    await page.getByRole('radio', { name: 'إلكترونيات', exact: true }).check();
    await page.getByRole('tab', { name: 'الأسعار', exact: true }).click();
    await page.getByLabel('السعر الأساسي', { exact: true }).fill('150');
    await page.getByRole('tab', { name: 'السمات والمواصفات', exact: true }).click();
    for (const name of ['اللون', 'المقاس', 'الخامة']) {
      const card = page.getByRole('region', { name: 'سمة ' + name, exact: true });
      await card.getByRole('checkbox', { name: 'تفعيل سمة ' + name, exact: true }).check();
      await card.getByRole('button', { name: 'تحديد الكل', exact: true }).click();
      if (name !== 'الخامة') await card.getByRole('checkbox', { name: 'استخدام في إنشاء المتغيرات', exact: true }).check();
    }
    await assertResponsive(page, 'marketplace-vendor-attributes');
    await page.getByRole('tab', { name: 'المتغيرات', exact: true }).click();
    await expect(page.getByText('معاينة 4 تركيبة ممكنة', { exact: true })).toBeVisible();
    await page.locator('.vendor-combination-preview').getByRole('checkbox', { name: 'أزرق / L', exact: true }).uncheck();
    await page.locator('.vendor-combination-preview').getByRole('checkbox', { name: 'أحمر / M', exact: true }).uncheck();
    await page.getByRole('button', { name: 'إضافة التركيبات المختارة', exact: true }).click();
    await expect(page.locator('.vendor-variants-table tbody tr')).toHaveCount(2);
    await page.getByLabel('SKU المتغير 1', { exact: true }).fill('M04-VARIANT-BLUE');
    await page.getByLabel('SKU المتغير 2', { exact: true }).fill('M04-VARIANT-RED');
    await page.getByLabel('السعر الأساسي للمتغير 2', { exact: true }).fill('175');
    await page.getByLabel('كمية المتغير 1', { exact: true }).fill('4');
    await page.getByLabel('كمية المتغير 2', { exact: true }).fill('3');
    await page.getByRole('tab', { name: 'الصور والوسائط', exact: true }).click();
    await page.getByLabel('إضافة صور المنتج', { exact: true }).setInputFiles([{ name: 'variable-blue.png', mimeType: 'image/png', buffer: pixels }, { name: 'variable-red.png', mimeType: 'image/png', buffer: pixels }]);
    await page.getByLabel('متغير الصورة 1', { exact: true }).selectOption({ label: 'M04-VARIANT-BLUE' });
    await page.getByLabel('متغير الصورة 2', { exact: true }).selectOption({ label: 'M04-VARIANT-RED' });
    await page.getByRole('button', { name: 'حفظ كمسودة', exact: true }).click();
    await expect(page).toHaveURL(/\/seller\/products\/[^/]+\/edit/);
    const variableId = new URL(page.url()).pathname.split('/')[3]!;
    const variableDetail = await page.evaluate(async id => (await (await fetch('/api/vendor/products/' + id)).json()), variableId);
    expect(variableDetail.product.productType).toBe('variable'); expect(variableDetail.images).toHaveLength(2);
    const blueVariant = variableDetail.variants.find((variant: any) => variant.sku === 'M04-VARIANT-BLUE');
    const redVariant = variableDetail.variants.find((variant: any) => variant.sku === 'M04-VARIANT-RED');
    expect(variableDetail.images[0].variantId).toBe(blueVariant.id); expect(variableDetail.images[1].variantId).toBe(redVariant.id);
    expect(variableDetail.attributeValues).toHaveLength(6);
    await page.getByRole('link', { name: 'العودة للمنتجات', exact: true }).click();
    const variableRow = page.locator('tbody tr').filter({ hasText: 'M04 منتج متغير' });
    await variableRow.getByRole('button', { name: 'إرسال للمراجعة', exact: true }).click();
    await approveProductFromAdmin('M04 منتج متغير');
    await page.goto(baseUrl + '/products/m04-variable-acceptance', { waitUntil: 'networkidle' });
    await expect(page.locator('.pdp-sku-code')).toHaveText('SKU: M04-VARIANT-BLUE');
    await expect(page.locator('.pdp-stage-media')).toHaveAttribute('src', '/' + variableDetail.images[0].path);
    await page.getByRole('group', { name: 'اللون', exact: true }).getByRole('button', { name: 'أحمر', exact: true }).click();
    await expect(page.getByRole('group', { name: 'المقاس', exact: true }).getByRole('button', { name: 'L', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.pdp-sku-code')).toHaveText('SKU: M04-VARIANT-RED');
    await expect(page.locator('.pdp-stage-media')).toHaveAttribute('src', '/' + variableDetail.images[1].path);
    await page.goto(baseUrl + '/seller/products?q=M04-SIMPLE-SKU', { waitUntil: 'networkidle' });
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await page.locator('tbody tr').getByRole('link', { name: 'تعديل', exact: true }).click();
    await page.getByLabel('الوصف التفصيلي', { exact: true }).fill('تعديل بعد النشر يتطلب مراجعة جديدة.');
    await page.getByRole('button', { name: 'حفظ كمسودة', exact: true }).click();
    await expect(page.getByText('حُفظ المنتج كمسودة.', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'العودة للمنتجات', exact: true }).click();
    await expect(page).toHaveURL(/q=M04-SIMPLE-SKU/);
    simpleRow = page.locator('tbody tr'); await expect(simpleRow.locator('.status-draft')).toContainText('مسودة');
    expect((await page.request.get(baseUrl + '/api/products/m04-simple-acceptance')).status()).toBe(404);
    await simpleRow.getByRole('button', { name: 'إرسال للمراجعة', exact: true }).click();
    await approveProductFromAdmin('M04 منتج بسيط');
    expect((await page.request.get(baseUrl + '/api/products/m04-simple-acceptance')).status()).toBe(200);
    await assertResponsive(page, 'marketplace-vendor-products');
    const otherSeller = await h.app.inject({ method: 'POST', url: '/api/auth/register-vendor', payload: { email: 'm04-browser-other@acceptance.test', password: 'm04-other-password-1', displayName: 'بائع آخر', storeName: 'متجر آخر', slug: 'm04-other-store', cityId: world.cityId, contactChannels: [{ type: 'whatsapp', value: '+966501111111' }] } });
    expect(otherSeller.statusCode).toBe(201);
    const otherContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await attachCookies(otherContext, cookieHeader(otherSeller)); const otherPage = await otherContext.newPage();
    await otherPage.goto(baseUrl + '/seller/products', { waitUntil: 'networkidle' });
    await expect(otherPage.locator('tbody tr')).toHaveCount(0);
    expect(await otherPage.evaluate(async id => (await fetch('/api/vendor/products/' + id)).status, variableId)).toBe(404);
    await otherContext.close();
    await page.goto(baseUrl + '/stores/m04-browser-store', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'متجر قبول M04 بعد التعديل', exact: true })).toBeVisible();
    await expect(page.locator('.store-profile img')).toBeVisible();
    expect(await page.locator('.store-profile').evaluate(element => getComputedStyle(element).backgroundImage)).toContain(savedStore.coverPath);
    await expect(page.getByRole('link', { name: 'M04 منتج بسيط', exact: true })).toBeVisible();
    await assertResponsive(page, 'marketplace-seller-storefront');
    expect(errors).toEqual([]);
  }, 240_000);
});
