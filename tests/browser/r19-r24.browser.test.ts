import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, type World } from '../support/fixtures.js';
import { quickMultipart, QUICK_PNG } from '../support/quick-product.js';
import { DEFAULT_CUSTOMIZATION, type CustomizationDocument } from '../../src/modules/customization/document.js';

let h: Harness, world: World, browser: Browser, vite: ViteDevServer, base = '';
let seller: { cookie: string; storeId: string }, pendingCookie = '', buyerCookie = '';
let fixture: CustomizationDocument;
const evidence = process.env.RUNNER_TEMP ?? '/tmp';
const errors: string[] = [];
async function admin(method: 'POST' | 'PUT', url: string, payload?: unknown, status = 200) {
  const response = await h.app.inject({ method, url, headers: { cookie: world.adminCookie }, ...(payload === undefined ? {} : { payload: payload as any }) });
  expect(response.statusCode, response.body).toBe(status); return response.json();
}
async function publish() { await admin('PUT', '/api/admin/storefront-customization/draft', fixture); await admin('POST', '/api/admin/storefront-customization/publish'); }
async function pageAt(width: number, cookie = '', motion: 'reduce' | 'no-preference' = 'reduce') {
  const context = await browser.newContext({ viewport: { width, height: width > 768 ? 1000 : 900 }, reducedMotion: motion, locale: 'ar-SA' });
  if (cookie) await context.addCookies(cookie.split(';').map(part => { const [name, ...value] = part.trim().split('='); return { name: name!, value: value.join('='), url: base }; }));
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => void dialog.accept());
  return page;
}
async function capture(page: Page, label: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.locator('.quick-photo img').evaluateAll(nodes => nodes.every(node => {
    const image = node as HTMLImageElement; return image.complete && image.naturalWidth > 0;
  })), { message: 'All image previews must decode before capture' }).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), label).toBeLessThanOrEqual(1);
  await fs.mkdir(evidence, { recursive: true });
  await page.screenshot({ path: path.join(evidence, `marketplace-r1924-${page.viewportSize()!.width}-${label}.png`), animations: 'disabled' });
}
beforeAll(async () => {
  h = await createHarness(); await h.reset();
  world = await bootstrapCatalogWorld(h);
  seller = await enableVendor(h, world.adminCookie, 'browser', 'quick-browser', world.cityId);
  const buyer = await h.app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'buyer@quick-browser.test', password: 'quick-password-1', displayName: 'متسوق تجريبي' } });
  expect(buyer.statusCode).toBe(201); buyerCookie = buyer.cookies.map(item => `${item.name}=${item.value}`).join('; ');
  await admin('POST', '/api/admin/cities', { name: 'جدة', slug: 'jeddah', position: 2 }, 201);
  const pending = await h.app.inject({ method: 'POST', url: '/api/auth/register-vendor', payload: { email: 'pending@quick-browser.test', password: 'quick-password-1', displayName: 'بائع جديد', storeName: 'متجر قيد المراجعة', slug: 'quick-browser-pending', cityId: world.cityId } });
  expect(pending.statusCode).toBe(201); pendingCookie = pending.cookies.map(item => `${item.name}=${item.value}`).join('; ');
  expect((await h.app.inject({ method: 'POST', url: '/api/vendor/store/submit', headers: { cookie: pendingCookie } })).statusCode).toBe(200);
  const body = quickMultipart({ title: 'سجادة تجريبية', categoryId: world.categoryId, shortDescription: 'وصف منتج تجريبي للمعاينة', variants: [{ sku: 'browser-seed', priceMinor: 12500, stockOnHand: 4 }] });
  const created = await h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: seller.cookie, 'idempotency-key': randomUUID(), ...body.headers }, payload: body.payload });
  expect(created.statusCode, created.body).toBe(201);
  expect((await h.app.inject({ method: 'POST', url: `/api/vendor/products/${created.json().product.id}/publish`, headers: { cookie: seller.cookie } })).statusCode).toBe(200);
  await admin('POST', `/api/admin/products/${created.json().product.id}/review`, { action: 'approve' });
  fixture = structuredClone(DEFAULT_CUSTOMIZATION);
  fixture.contact.channels = [{ type: 'phone', value: '+966500000111', enabled: true }, { type: 'whatsapp', value: '+966500000222', enabled: true }, { type: 'email', value: 'contact@example.test', enabled: true }];
  await publish();
  const apiBase = await h.app.listen({ host: '127.0.0.1', port: 0 });
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), logLevel: 'error', server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: apiBase, changeOrigin: true, configure: proxy => proxy.on('proxyReq', request => request.setHeader('origin', apiBase)) }, '/uploads': { target: apiBase, changeOrigin: true } } } });
  await vite.listen(); const address = vite.httpServer!.address(); if (!address || typeof address === 'string') throw Error('Vite address missing');
  base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
}, 90000);
afterAll(async () => { await browser?.close(); await vite?.close(); await h?.close(); });

describe('R19–R24 real-data browser acceptance', () => {
  it('shows exact RTL navigation, working city synchronization, reduced motion and separate floating actions', async () => {
    for (const width of [320, 390, 768, 1440]) {
      const page = await pageAt(width, seller.cookie);
      try {
        await page.goto(base + '/products');
        await expect(page.locator('.product-card')).toHaveCount(1);
        await expect(page.getByRole('link', { name: 'منتج سريع', exact: true })).toBeVisible();
        if (width <= 768) {
          const nav = page.getByRole('navigation', { name: 'شريط التنقل السفلي' });
          await expect(nav.getByRole('link')).toHaveText(['الرئيسية', 'المنتجات', 'المفضلة', 'لوحة البائع', 'حسابي']);
          await expect(nav.getByRole('link', { name: 'المنتجات' })).toHaveAttribute('aria-current', 'page');
          expect(await nav.locator('.spotlight-label').evaluateAll(nodes => nodes.every(node => node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1))).toBe(true);
          const boxes = await nav.getByRole('link').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().x));
          expect(boxes).toEqual([...boxes].sort((a, b) => b - a));
          const filter = page.locator('.mobile-floating-filter-btn');
          await expect(filter).toBeVisible();
          expect(await filter.evaluate(node => getComputedStyle(node, '::before').animationName)).toBe('none');
          const floating = await filter.boundingBox(), quick = await page.locator('.quick-product-floating').boundingBox(), bottom = await nav.boundingBox();
          expect(floating!.x).toBeGreaterThan(quick!.x + quick!.width);
          expect(floating!.y + floating!.height).toBeLessThan(bottom!.y);
          expect(quick!.y + quick!.height).toBeLessThan(bottom!.y);
          const city = page.getByRole('combobox', { name: 'اختر منطقتك', exact: true });
          await city.selectOption('riyadh'); await expect(page).toHaveURL(/city=riyadh/);
          await page.getByRole('button', { name: 'تصفية متقدمة' }).click();
          const drawer = page.getByRole('dialog', { name: 'خيارات البحث والسمات' });
          await expect(drawer.getByRole('combobox', { name: 'المدينة (درج الجوال)' })).toHaveValue('riyadh');
          await drawer.getByRole('combobox', { name: 'المدينة (درج الجوال)' }).selectOption('jeddah');
          await drawer.getByRole('button', { name: /عرض النتائج|تطبيق الفلاتر/ }).click();
          await expect(city).toHaveValue('jeddah'); await expect(page.locator('.product-card')).toHaveCount(0);
          await city.selectOption(''); await expect(page.locator('.product-card')).toHaveCount(1);
          await city.selectOption('riyadh');
          await page.locator('.product-card a').first().click(); await page.goBack();
          await expect(city).toHaveValue('riyadh');
        }
        await capture(page, 'navigation-filters');
      } finally { await page.context().close(); }
    }
  }, 90000);
  it('routes guests and pending sellers correctly and hides unauthorized quick creation', async () => {
    for (const [cookie, label, href] of [['', 'التسجيل كبائع', '/register/vendor'], [buyerCookie, 'التسجيل كبائع', '/register/vendor'], [pendingCookie, 'الطلب قيد المراجعة', '/seller']]) {
      const page = await pageAt(390, cookie);
      try {
        await page.goto(base + '/products');
        const nav = page.getByRole('navigation', { name: 'شريط التنقل السفلي' });
        await expect(nav.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', href!);
        await expect(page.locator('.quick-product-floating')).toHaveCount(0);
        await nav.getByRole('link', { name: label, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(href! + '$'));
        await capture(page, cookie === pendingCookie ? 'pending-seller' : 'vendor-registration');
      } finally { await page.context().close(); }
    }
  });
  it('retains draft files, explains each next step, validates data, saves once and opens the full editor', async () => {
    for (const width of [390, 1440]) {
      const page = await pageAt(width, seller.cookie);
      try {
        await page.goto(base + '/seller/quick-product');
        await expect(page.getByRole('heading', { name: 'اسم المنتج', exact: true })).toBeVisible();
        await expect(page.locator('.quick-guidance')).toContainText('الخطوة التالية: اختيار التصنيف');
        await page.getByRole('button', { name: 'التالي: التصنيف', exact: true }).click();
        await expect(page.getByRole('alert')).toContainText('حرفين');
        await page.getByLabel('اسم المنتج', { exact: true }).fill(`منتج سريع ${width}`);
        await page.getByRole('button', { name: 'التالي: التصنيف', exact: true }).click();
        await capture(page, 'quick-category');
        await page.getByLabel('التصنيف', { exact: true }).selectOption(world.categoryId);
        await page.getByRole('button', { name: 'التالي: السعر', exact: true }).click();
        await page.getByLabel('السعر', { exact: true }).fill('149.50');
        await page.getByLabel('الكمية المتاحة', { exact: true }).fill('4');
        await page.getByRole('button', { name: 'التالي: وصف مختصر', exact: true }).click();
        await page.getByLabel('الوصف المختصر', { exact: true }).fill('منتج تجريبي بوصف واضح وصور محفوظة.');
        await page.getByRole('button', { name: 'التالي: الصورة الرئيسية', exact: true }).click();
        await page.getByLabel('اختيار الصورة الرئيسية من المعرض', { exact: true }).setInputFiles({ name: 'main.png', mimeType: 'image/png', buffer: QUICK_PNG });
        await page.getByRole('button', { name: 'حفظ مسودة واستكمال لاحقاً' }).click();
        await expect(page.getByRole('status')).toContainText('حُفظت المسودة');
        await page.reload();
        await expect(page.getByRole('img', { name: 'معاينة الصورة الرئيسية' })).toBeVisible();
        await page.getByRole('button', { name: 'السابق', exact: true }).click();
        await expect(page.getByLabel('الوصف المختصر')).toHaveValue('منتج تجريبي بوصف واضح وصور محفوظة.');
        await page.getByRole('button', { name: 'التالي: الصورة الرئيسية', exact: true }).click();
        await capture(page, 'quick-photo');
        await page.getByRole('button', { name: 'التالي: صور إضافية', exact: true }).click();
        await page.getByLabel('صور إضافية (اختياري)', { exact: true }).setInputFiles({ name: 'gallery.png', mimeType: 'image/png', buffer: QUICK_PNG });
        await page.getByRole('button', { name: 'حذف الصورة 1', exact: true }).click();
        await expect(page.getByRole('button', { name: 'تخطي إلى المراجعة' })).toBeVisible();
        if (width === 390) {
          await page.getByLabel('صور إضافية (اختياري)', { exact: true }).setInputFiles({ name: 'gallery.png', mimeType: 'image/png', buffer: QUICK_PNG });
          await page.getByRole('button', { name: 'التالي: مراجعة وحفظ', exact: true }).click();
        } else await page.getByRole('button', { name: 'تخطي إلى المراجعة' }).click();
        await capture(page, 'quick-review');
        let creates = 0;
        page.on('request', request => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/vendor/products') creates++; });
        await page.getByRole('button', { name: 'حفظ المنتج', exact: true }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
        await expect(page.getByRole('heading', { name: 'حُفظ منتجك كمسودة' })).toBeVisible();
        expect(creates).toBe(1);
        await capture(page, 'quick-saved');
        await page.getByRole('link', { name: 'فتح المحرر الكامل' }).click();
        await expect(page.getByLabel('اسم المنتج', { exact: true })).toHaveValue(`منتج سريع ${width}`);
        await page.getByRole('tab', { name: 'الصور والوسائط' }).click();
        await expect(page.locator('.vendor-media-card')).toHaveCount(width === 390 ? 2 : 1);
      } finally { await page.context().close(); }
    }
  }, 90000);
  it('recovers a lost save response after reload without a duplicate product or image', async () => {
    const page = await pageAt(390, seller.cookie);
    try {
      await page.goto(base + '/seller/quick-product');
      await expect(page.getByLabel('اسم المنتج', { exact: true })).toBeVisible();
      const requestId = randomUUID();
      // Persist a complete local draft, including a real File, just as Save Draft does.
      await page.evaluate(async ({ bytes, categoryId, id }) => {
        const user = (await (await fetch('/api/auth/me')).json()).user;
        await new Promise<void>((resolve, reject) => {
          const request = indexedDB.open('marketplace-quick-product', 1);
          request.onsuccess = () => {
            const db = request.result, transaction = db.transaction('drafts', 'readwrite');
            transaction.objectStore('drafts').put({ requestId: id, step: 6, title: 'استعادة حفظ غير مؤكد', categoryId, price: '75.25', description: 'اختبار استكمال آمن بعد انقطاع الرد', unitId: '', stock: '2', main: new File([new Uint8Array(bytes)], 'recover.png', { type: 'image/png' }), gallery: [], attempted: false }, user.id);
            transaction.oncomplete = () => { db.close(); resolve(); }; transaction.onerror = () => reject(transaction.error);
          };
          request.onerror = () => reject(request.error);
        });
      }, { bytes: [...QUICK_PNG], categoryId: world.categoryId, id: requestId });
      await page.reload();
      let interrupted = false;
      await page.route('**/api/vendor/products', async route => {
        if (!interrupted && route.request().method() === 'POST') {
          interrupted = true; const response = await route.fetch(); expect(response.status()).toBe(201); await route.abort('failed');
        } else await route.continue();
      });
      await page.getByRole('button', { name: 'حفظ المنتج', exact: true }).click();
      await expect(page.getByRole('alert')).toContainText('تعذر الاتصال');
      await expect(page.getByRole('heading', { name: 'حُفظ منتجك كمسودة' })).toHaveCount(0);
      await page.reload();
      await page.getByRole('button', { name: 'إعادة محاولة الحفظ', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'حُفظ منتجك كمسودة' })).toBeVisible();
      const listing = await h.app.inject({ method: 'GET', url: '/api/vendor/products?q=' + encodeURIComponent('استعادة حفظ غير مؤكد'), headers: { cookie: seller.cookie } });
      expect(listing.json().products).toHaveLength(1); expect(listing.json().products[0].images).toHaveLength(1);
    } finally { await page.context().close(); }
  });
  it('opens contact from each navigation surface and persists appearance and channel visibility controls', async () => {
    const mobile = await pageAt(390, '', 'no-preference'), desktop = await pageAt(1440), editor = await pageAt(1440, world.adminCookie);
    try {
      await mobile.goto(base + '/products');
      const filter = mobile.locator('.mobile-floating-filter-btn');
      await expect(filter).toBeVisible();
      expect(await filter.evaluate(node => getComputedStyle(node, '::before').animationName)).toBe('filter-light');
      await mobile.getByRole('button', { name: 'فتح القائمة', exact: true }).click();
      await mobile.getByRole('navigation', { name: 'التنقل عبر الجوال' }).getByRole('link', { name: 'تواصل معنا' }).click();
      let dialog = mobile.getByRole('dialog', { name: 'تواصل معنا' });
      await expect(dialog.locator('a[href="tel:+966500000111"]')).toBeVisible();
      await expect(dialog.locator('a[href="https://wa.me/966500000222"]')).toBeVisible();
      await expect(dialog.locator('a[href="mailto:contact@example.test"]')).toBeVisible();
      await capture(mobile, 'contact'); await mobile.keyboard.press('Escape'); await expect(dialog).not.toBeVisible();
      await desktop.goto(base + '/products');
      await desktop.getByRole('navigation', { name: 'التنقل الرئيسي', exact: true }).getByRole('link', { name: 'تواصل معنا' }).click();
      await expect(desktop.getByRole('dialog', { name: 'تواصل معنا' })).toBeVisible(); await capture(desktop, 'contact');
      await desktop.keyboard.press('Escape');
      await desktop.getByRole('navigation', { name: 'روابط السوق' }).getByRole('link', { name: 'تواصل معنا' }).click();
      await expect(desktop.getByRole('dialog', { name: 'تواصل معنا' })).toBeVisible();
      await editor.goto(base + '/admin/customization');
      await editor.getByLabel('لون نص التصفية', { exact: true }).fill('#123456');
      await editor.getByLabel('لون أيقونة التصفية', { exact: true }).fill('#234567');
      await editor.getByLabel('لون توهج التصفية', { exact: true }).fill('#abcdef');
      await editor.getByLabel('عتامة زجاج التصفية', { exact: true }).fill('35');
      await editor.getByLabel('تفعيل حركة وتوهج التصفية', { exact: true }).uncheck();
      await editor.getByLabel('إظهار رقم الاتصال المباشر', { exact: true }).uncheck();
      await editor.getByRole('button', { name: 'حفظ ونشر', exact: true }).click();
      await expect(editor.locator('.success')).toBeVisible();
      await editor.reload(); await expect(editor.getByLabel('عتامة زجاج التصفية', { exact: true })).toHaveValue('35');
      await editor.getByLabel('لون نص التصفية', { exact: true }).scrollIntoViewIfNeeded(); await capture(editor, 'customization');
      await mobile.reload(); await expect(filter).toHaveCSS('color', 'rgb(18, 52, 86)');
      await expect(filter.locator('svg')).toHaveCSS('color', 'rgb(35, 69, 103)');
      expect(await filter.evaluate(node => getComputedStyle(node, '::before').animationName)).toBe('none');
      expect(await filter.evaluate(node => getComputedStyle(node).backgroundColor)).toMatch(/0\.35/);
      await mobile.getByRole('navigation', { name: 'روابط السوق' }).getByRole('link', { name: 'تواصل معنا' }).click();
      dialog = mobile.getByRole('dialog', { name: 'تواصل معنا' });
      await expect(dialog.locator('a[href^="tel:"]')).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally { await mobile.context().close(); await desktop.context().close(); await editor.context().close(); }
  }, 90000);
});
