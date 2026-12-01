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
  for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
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
  await browser?.close();
  await vite?.close();
  if (apiTargetBefore === undefined) delete process.env.API_TARGET;
  else process.env.API_TARGET = apiTargetBefore;
  await h?.close();
});

describe('real browser seller console acceptance backed by isolated MariaDB', () => {
  it('registers, administers, manages media and product lifecycle, enforces ownership, and stays usable on mobile/desktop', async () => {
    await page.goto(`${baseUrl}/register/vendor`, { waitUntil: 'networkidle' });
    await page.getByLabel('الاسم المعروض').fill('M04 بائع قبول');
    await page.getByLabel('البريد الإلكتروني').fill('m04-browser-vendor@acceptance.test');
    await page.getByLabel(/كلمة المرور/).fill('m04-seller-password-1');
    await page.getByLabel('اسم المتجر', { exact: true }).fill('متجر قبول M04');
    await page.getByLabel(/الرابط المختصر/).fill('m04-browser-store');
    await page.getByLabel('المدينة (اختياري)').selectOption(world.cityId);
    await page.getByLabel(/نبذة عن المتجر/).fill('وصف قبل الاعتماد للاختبار الحقيقي.');
    await page.getByLabel('قيمة قناة التواصل').fill('+966501234567');
    await page.getByRole('button', { name: 'إنشاء حساب التاجر' }).click();
    await page.waitForURL('**/seller');
    await expect(page.getByRole('heading', { name: 'لوحة المتجر' })).toBeVisible();
    await expect(page.locator('.seller-status-badge.status-registered')).toContainText('مسجّل');
    await expect(page.getByText('إدارة الاشتراكات غير متاحة بعد ضمن المحرك الحالي.')).toBeVisible();

    await page.getByRole('button', { name: 'إدارة بيانات المتجر' }).click();
    await page.getByRole('heading', { name: 'بيانات المتجر وقنوات التواصل' }).waitFor();
    const storeEditor = page.locator('.seller-panel').filter({ has: page.getByRole('heading', { name: 'بيانات المتجر وقنوات التواصل' }) });
    await storeEditor.getByLabel('اسم المتجر').fill('متجر قبول M04 بعد التعديل');
    await storeEditor.locator('textarea').fill('وصف متجر محدث للاختبار الفعلي.');
    await page.getByLabel('واتساب', { exact: true }).fill('+966509876543');
    await page.getByLabel('شعار المتجر').setInputFiles({ name: 'seller-logo.png', mimeType: 'image/png', buffer: pixels });
    await page.getByLabel('صورة الغلاف').setInputFiles({ name: 'seller-cover.png', mimeType: 'image/png', buffer: pixels });
    await page.getByRole('button', { name: 'حفظ بيانات المتجر' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'حُفظ ملف المتجر' })).toBeVisible();
    await expect(page.locator('.seller-store-identity img')).toBeVisible();
    const savedStore = await page.evaluate(async () => (await (await fetch('/api/vendor/store')).json()).store);
    expect(savedStore).toMatchObject({ name: 'متجر قبول M04 بعد التعديل', description: 'وصف متجر محدث للاختبار الفعلي.', logoPath: expect.stringMatching(/^uploads\/stores\//), coverPath: expect.stringMatching(/^uploads\/stores\//) });

    await assertResponsive(page, 'marketplace-seller-console');
    await page.getByRole('button', { name: 'إرسال طلب الاعتماد' }).click();
    await expect(page.locator('.seller-status-badge.status-pending_review')).toContainText('قيد مراجعة الإدارة');
    await approveStoreFromAdmin('متجر قبول M04 بعد التعديل');
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('.seller-status-badge.status-approved')).toContainText('معتمد');

    const editor = page.locator('#seller-product-editor');
    await editor.getByLabel('اسم المنتج').fill('M04 منتج بسيط');
    await editor.getByLabel(/رابط المنتج اللاتيني/).fill('m04-simple-acceptance');
    await editor.getByLabel('التصنيف').selectOption(world.categoryId);
    await editor.getByLabel('رمز الصنف').fill('M04-SIMPLE-SKU');
    await editor.getByLabel('السعر بأصغر وحدة للعملة').fill('12900');
    await editor.getByLabel('الكمية').fill('6');
    await editor.getByLabel('صور المنتج').setInputFiles({ name: 'simple-product.png', mimeType: 'image/png', buffer: pixels });
    await editor.getByRole('button', { name: 'حفظ كمسودة' }).click();
    const simpleRow = page.locator('.seller-product-row').filter({ hasText: 'M04 منتج بسيط' });
    await expect(simpleRow).toBeVisible();
    const simpleDetail = await page.evaluate(async (slug) => {
      const list = await (await fetch('/api/vendor/products')).json();
      const product = list.products.find((item: { slug: string }) => item.slug === slug);
      return await (await fetch(`/api/vendor/products/${product.id}`)).json();
    }, 'm04-simple-acceptance');
    expect(simpleDetail.images).toHaveLength(1);
    expect(simpleDetail.images[0].variantId).toBeNull();
    await simpleRow.getByRole('button', { name: 'إرسال للمراجعة' }).click();
    await expect(simpleRow.locator('.product-pending_review')).toContainText('قيد مراجعة المنتج');
    await expect(page.getByText('أُرسل المنتج لمراجعة الإدارة؛ لن يظهر للعامة حتى اعتماده.')).toBeVisible();
    await approveProductFromAdmin('M04 منتج بسيط');
    await page.goto(`${baseUrl}/products/m04-simple-acceptance`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'M04 منتج بسيط' })).toBeVisible();

    await page.goto(`${baseUrl}/seller`, { waitUntil: 'networkidle' });
    const variableEditor = page.locator('#seller-product-editor');
    await variableEditor.getByLabel('نوع المنتج').selectOption('variable');
    await variableEditor.getByLabel('اسم المنتج').fill('M04 منتج متغير');
    await variableEditor.getByLabel(/رابط المنتج اللاتيني/).fill('m04-variable-acceptance');
    await variableEditor.getByLabel('التصنيف').selectOption(world.categoryId);
    const skuFields = variableEditor.getByLabel('رمز الصنف');
    await skuFields.nth(0).fill('M04-VARIANT-BLUE');
    await skuFields.nth(1).fill('M04-VARIANT-RED');
    const colorFields = variableEditor.getByLabel('اللون');
    await colorFields.nth(0).fill('أزرق');
    await colorFields.nth(1).fill('أحمر');
    const sizeFields = variableEditor.getByLabel('المقاس');
    await sizeFields.nth(0).fill('M');
    await sizeFields.nth(1).fill('L');
    const priceFields = variableEditor.getByLabel('السعر بأصغر وحدة للعملة');
    await priceFields.nth(0).fill('15000');
    await priceFields.nth(1).fill('17500');
    const stockFields = variableEditor.getByLabel('الكمية');
    await stockFields.nth(0).fill('4');
    await stockFields.nth(1).fill('3');
    await variableEditor.getByLabel('صور المنتج').setInputFiles([
      { name: 'variable-blue.png', mimeType: 'image/png', buffer: pixels },
      { name: 'variable-red.png', mimeType: 'image/png', buffer: pixels },
    ]);
    await variableEditor.getByLabel('متغير الصورة 1').selectOption('M04-VARIANT-BLUE');
    await variableEditor.getByLabel('متغير الصورة 2').selectOption('M04-VARIANT-RED');
    await variableEditor.getByRole('button', { name: 'حفظ كمسودة' }).click();
    const variableRow = page.locator('.seller-product-row').filter({ hasText: 'M04 منتج متغير' });
    await expect(variableRow).toBeVisible();
    const variableDetail = await page.evaluate(async () => {
      const list = await (await fetch('/api/vendor/products')).json();
      const product = list.products.find((item: { slug: string }) => item.slug === 'm04-variable-acceptance');
      return await (await fetch(`/api/vendor/products/${product.id}`)).json();
    });
    expect(variableDetail.product.productType).toBe('variable');
    expect(variableDetail.images).toHaveLength(2);
    expect(variableDetail.images[0].variantId).toBe(variableDetail.variants.find((variant: { sku: string }) => variant.sku === 'M04-VARIANT-BLUE').id);
    expect(variableDetail.images[1].variantId).toBe(variableDetail.variants.find((variant: { sku: string }) => variant.sku === 'M04-VARIANT-RED').id);
    await variableRow.getByRole('button', { name: 'إرسال للمراجعة' }).click();
    await approveProductFromAdmin('M04 منتج متغير');
    await page.goto(`${baseUrl}/products/m04-variable-acceptance`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'M04 منتج متغير' })).toBeVisible();
    const blueVariantId = variableDetail.variants.find((variant: { sku: string }) => variant.sku === 'M04-VARIANT-BLUE').id;
    const redVariantId = variableDetail.variants.find((variant: { sku: string }) => variant.sku === 'M04-VARIANT-RED').id;
    const blueImage = variableDetail.images.find((image: { variantId: string }) => image.variantId === blueVariantId);
    const redImage = variableDetail.images.find((image: { variantId: string }) => image.variantId === redVariantId);
    await expect(page.locator('.pdp-stage-media')).toHaveAttribute('src', `/${blueImage.path}`);
    await page.getByRole('group', { name: 'اللون', exact: true }).getByRole('button', { name: 'أحمر', exact: true }).click();
    await expect(page.getByRole('group', { name: 'المقاس', exact: true }).getByRole('button', { name: 'L', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.pdp-sku-code')).toHaveText('SKU: M04-VARIANT-RED');
    await expect(page.locator('.pdp-stage-media')).toHaveAttribute('src', `/${redImage.path}`);

    // Editing a published product revokes its published editorial state and requires a fresh admin decision.
    await page.goto(`${baseUrl}/seller`, { waitUntil: 'networkidle' });
    const publishedSimpleRow = page.locator('.seller-product-row').filter({ hasText: 'M04 منتج بسيط' });
    await publishedSimpleRow.getByRole('button', { name: 'تعديل' }).click();
    await page.locator('#seller-product-editor').getByLabel('وصف المنتج').fill('تعديل بعد النشر يتطلب مراجعة جديدة.');
    await page.locator('#seller-product-editor').getByRole('button', { name: 'حفظ التعديلات' }).click();
    await expect(page.locator('.seller-product-row').filter({ hasText: 'M04 منتج بسيط' }).locator('.product-draft')).toContainText('مسودة');
    const hiddenAfterEdit = await page.request.get(`${baseUrl}/api/products/m04-simple-acceptance`);
    expect(hiddenAfterEdit.status()).toBe(404);
    const editedSimpleRow = page.locator('.seller-product-row').filter({ hasText: 'M04 منتج بسيط' });
    await editedSimpleRow.getByRole('button', { name: 'إرسال للمراجعة' }).click();
    await approveProductFromAdmin('M04 منتج بسيط');
    const republished = await page.request.get(`${baseUrl}/api/products/m04-simple-acceptance`);
    expect(republished.status()).toBe(200);

    // Another browser session sees only its own products; a guessed foreign ID is denied by the server.
    const otherSeller = await h.app.inject({ method: 'POST', url: '/api/auth/register-vendor', payload: {
      email: 'm04-browser-other@acceptance.test', password: 'm04-other-password-1', displayName: 'بائع آخر',
      storeName: 'متجر آخر', slug: 'm04-other-store', cityId: world.cityId,
      contactChannels: [{ type: 'whatsapp', value: '+966501111111' }],
    } });
    expect(otherSeller.statusCode).toBe(201);
    const otherContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await attachCookies(otherContext, cookieHeader(otherSeller));
    const otherPage = await otherContext.newPage();
    await otherPage.goto(`${baseUrl}/seller`, { waitUntil: 'networkidle' });
    await expect(otherPage.getByRole('heading', { name: 'لوحة المتجر' })).toBeVisible();
    await expect(otherPage.getByText('M04 منتج بسيط', { exact: true })).toHaveCount(0);
    const foreignProduct = await otherPage.evaluate(async (id) => {
      const response = await fetch(`/api/vendor/products/${id}`);
      return response.status;
    }, variableDetail.product.id);
    expect(foreignProduct).toBe(404);
    await otherContext.close();

    await page.goto(`${baseUrl}/stores/m04-browser-store`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'متجر قبول M04 بعد التعديل' })).toBeVisible();
    await expect(page.locator('.store-profile img')).toBeVisible();
    const publicCoverBackground = await page.locator('.store-profile').evaluate((element) => getComputedStyle(element).backgroundImage);
    expect(publicCoverBackground).toContain(savedStore.coverPath);
    await expect(page.getByRole('link', { name: 'M04 منتج بسيط', exact: true })).toBeVisible();
    await assertResponsive(page, 'marketplace-seller-storefront');
  }, 90_000);
});
