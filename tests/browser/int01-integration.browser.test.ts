import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { beforeAll, afterAll, describe, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, multipartFile, type World } from '../support/fixtures.js';
import { DEFAULT_CUSTOMIZATION, sectionSchema } from '../../src/modules/customization/document.js';
import { openCatalogFilters } from '../support/catalog-filters.js';

let h: Harness, world: World, browser: Browser, vite: ViteDevServer;
let referenceVite: ViteDevServer | undefined;
let base = '', reference = '', sellerCookie = '';
const root = process.env.RUNNER_TEMP ?? '/tmp';
const widths = [360, 390, 768, 1024, 1440, 1920];
async function cookies(context: BrowserContext, value: string) {
  await context.addCookies(value.split(';').map(p => { const [name, ...v] = p.trim().split('='); return { name: name!, value: v.join('='), url: base, sameSite: 'Lax' as const }; }));
}
async function screenshot(page: Page, name: string, width: number) {
  await page.evaluate(() => document.fonts.ready);
  await page.locator('img').evaluateAll(async (images) => {
    await Promise.all((images as HTMLImageElement[]).map(async (image) => { image.loading = 'eager'; await image.decode().catch(() => {}); }));
  });
  expect(await page.locator('img[src*="uploads/"]').evaluateAll(images => (images as HTMLImageElement[]).every(image => image.naturalWidth > 0)), name + ' managed images').toBe(true);
  await expect(page.locator('body')).toBeVisible();
  const overflow = await page.evaluate(() => ({ html: document.documentElement.scrollWidth, body: document.body.scrollWidth, width: innerWidth }));
  expect(overflow.html, name + ' html overflow').toBeLessThanOrEqual(overflow.width);
  expect(overflow.body, name + ' body overflow').toBeLessThanOrEqual(overflow.width);
  await page.screenshot({ path: path.join(root, `marketplace-int01-${name}-${width}.png`), fullPage: true, animations: 'disabled' });
}
beforeAll(async () => {
  h = await createHarness(); await h.reset();
  world = await bootstrapCatalogWorld(h, { availabilityMode: 'quantity', commerceMode: 'direct_contact', revenueMode: 'subscription', shippingEnabled: false, paymentMethods: [], commissionBps: null });
  const vendor = await enableVendor(h, world.adminCookie, 'int01', 'int01-store', world.cityId); sellerCookie = vendor.cookie;
  const child = await h.app.inject({ method: 'POST', url: '/api/admin/categories', headers: { cookie: world.adminCookie }, payload: { name: 'اختيارات المنزل', slug: 'int01-child', parentId: world.categoryId, position: 1 } });
  expect(child.statusCode).toBe(201);
  const png = await fs.readFile(path.resolve('tests/support/browser-pixel.png'));
  for (let n = 0; n < 10; n++) {
    const product = await h.app.inject({ method: 'POST', url: '/api/admin/products', headers: { cookie: world.adminCookie }, payload: {
      storeId: vendor.storeId, title: `INT-01 منتج اختبار ${n + 1}`, slug: `int01-product-${n}`, categoryId: n % 2 ? child.json().category.id : world.categoryId,
      productType: 'simple', showPrice: true, availabilityState: 'available', editorialStatus: 'published',
      variants: [{ sku: `INT01-${n}`, priceMinor: 12500 + n * 100, stockOnHand: 5, color: 'أخضر', size: 'M' }], attributeValues: [],
    } });
    expect(product.statusCode).toBe(201);
    const image = multipartFile('file', 'int01.png', 'image/png', png);
    const upload = await h.app.inject({ method: 'POST', url: `/api/admin/products/${product.json().product.id}/images`, headers: { cookie: world.adminCookie, ...image.headers }, payload: image.payload });
    expect(upload.statusCode).toBe(201);
  }
  const media = multipartFile('file', 'int01-hero.png', 'image/png', png);
  const uploaded = await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/media', headers: { cookie: world.adminCookie, ...media.headers }, payload: media.payload });
  expect(uploaded.statusCode).toBe(200);
  const mediaPath = uploaded.json().imagePath;
  const document = structuredClone(DEFAULT_CUSTOMIZATION);
  document.brandIdentity.businessName = 'سوق INT-01';
  document.brandIdentity.headerAppearance = 'glass'; document.brandIdentity.headerPosition = 'fixed'; document.brandIdentity.headerForeground = 'light';
  document.brandIdentity.headerBackground = '#183f33';
  document.sections = [
    sectionSchema.parse({ id: '00000000-0000-4000-8000-000000000001', type: 'announcement-ticker', enabled: true, title: 'إعلان التكامل', body: 'تواصل مباشر مع المتاجر • منتجات اختبار محفوظة', width: 'full' }),
    sectionSchema.parse({ id: '00000000-0000-4000-8000-000000000002', type: 'hero', enabled: true, title: 'اختيارات قريبة، وتفاصيل تصنع الفرق', body: 'اختبار تكامل التصميم مع بيانات MariaDB الفعلية.', image: mediaPath, mediaItems: [{ type: 'image', path: mediaPath, alt: 'صورة اختبار التكامل' }], heroMode: 'background', fullScreen: true, actionLabel: 'اكتشف المنتجات', actionPath: '/products', width: 'full' }),
    sectionSchema.parse({ id: '00000000-0000-4000-8000-000000000003', type: 'product-carousel', enabled: true, title: 'منتجات المتاجر', categoryId: null, limit: 10, width: 'wide' }),
  ];
  const save = await h.app.inject({ method: 'PUT', url: '/api/admin/storefront-customization/draft', headers: { cookie: world.adminCookie }, payload: document });
  expect(save.statusCode, save.body).toBe(200);
  expect((await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/publish', headers: { cookie: world.adminCookie } })).statusCode).toBe(200);
  await h.restart();
  const api = await h.app.listen({ host: '127.0.0.1', port: 0 });
  const apiOrigin = new URL(api).origin;
  const config = { host: '127.0.0.1', port: 0, strictPort: false, proxy: {
    '/api': { target: api, changeOrigin: true, configure: (proxy: any) => proxy.on('proxyReq', (request: any) => request.setHeader('origin', apiOrigin)) },
    '/uploads': { target: api, changeOrigin: true },
  } };
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), server: config, logLevel: 'error' }); await vite.listen();
  const address = vite.httpServer!.address() as { port: number }; base = `http://127.0.0.1:${address.port}`;
  if (process.env.INT01_REFERENCE_DIR) {
    referenceVite = await createServer({
      root: path.join(process.env.INT01_REFERENCE_DIR, 'web'), configFile: false, plugins: [react()],
      cacheDir: path.resolve('node_modules/.vite-int01-reference'),
      resolve: { alias: [
        { find: /^react$/, replacement: path.resolve('node_modules/react/index.js') },
        { find: /^react\/jsx-runtime$/, replacement: path.resolve('node_modules/react/jsx-runtime.js') },
        { find: /^react\/jsx-dev-runtime$/, replacement: path.resolve('node_modules/react/jsx-dev-runtime.js') },
        { find: /^react-dom\/client$/, replacement: path.resolve('node_modules/react-dom/client.js') },
        { find: /^react-dom$/, replacement: path.resolve('node_modules/react-dom/index.js') },
        { find: /^react-router$/, replacement: path.resolve('node_modules/react-router/dist/development/index.js') },
      ] },
      server: { ...config, fs: { allow: [process.env.INT01_REFERENCE_DIR, process.cwd()] } }, logLevel: 'error',
    });
    await referenceVite.listen(); reference = `http://127.0.0.1:${(referenceVite.httpServer!.address() as {port: number}).port}`;
  }
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  await fs.mkdir(root, { recursive: true });
}, 120_000);
afterAll(async () => { await browser?.close(); await referenceVite?.close(); await vite?.close(); await h?.close(); });

describe('INT-01 selective integration on persisted MariaDB data', () => {
  for (const width of widths) it(`preserves storefront, product, seller and admin surfaces at ${width}px`, async () => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await cookies(context, world.adminCookie); const page = await context.newPage(); page.setDefaultTimeout(15_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await expect(page.locator('.custom-home-hero')).toBeVisible();
    const hero = await page.locator('.custom-home-hero').boundingBox();
    const ticker = await page.locator('.site-top-ticker-slot').boundingBox();
    expect(hero!.height + ticker!.height).toBeGreaterThanOrEqual(890);
    expect(hero!.y).toBeCloseTo(ticker!.y + ticker!.height, 0);
    // Exercise the legacy/configured-height contract separately without mutating shared persisted data.
    await page.route('**/api/storefront/customization', async route => {
      const response = await route.fetch();
      const payload = await response.json();
      payload.customization.sections = payload.customization.sections.map((section: { type: string }) =>
        section.type === 'hero' ? { ...section, fullScreen: false } : section);
      await route.fulfill({ response, json: payload });
    });
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('.custom-home-hero')).toBeVisible();
    const configuredHeight = width <= 620 ? 380 : width <= 1024 ? 480 : 620;
    const configuredHero = await page.locator('.custom-home-hero').boundingBox();
    expect(configuredHero!.height).toBeGreaterThanOrEqual(configuredHeight);
    expect(configuredHero!.height).toBeLessThan(890);
    await page.unroute('**/api/storefront/customization');
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('.custom-home-hero.is-fullscreen')).toBeVisible();
    if (width >= 768) {
      const rail = page.locator('.custom-carousel').first();
      const viewport = await rail.locator('.custom-carousel-viewport').boundingBox();
      const item = await rail.locator('.custom-carousel-item').first().boundingBox();
      const visible = width < 1024 ? 3 : 4;
      expect(item!.width, 'carousel honors configured responsive density').toBeLessThanOrEqual(viewport!.width / visible + 1);
    }
    await screenshot(page, 'home', width);
    if (width < 1024) await page.getByRole('button', { name: /فتح القائمة/ }).click();
    else await page.locator('.site-navigation-inline .category-menu > summary').click();
    await expect(width < 1024 ? page.locator('.mobile-dropdown-drawer') : page.getByRole('region', { name: 'قائمة التصنيفات البصرية' })).toBeVisible();
    await screenshot(page, 'mega', width);
    await page.goto(base + '/products', { waitUntil: 'networkidle' });
    await expect(page.locator('.product-card')).toHaveCount(10);
    const columns = await page.locator('.product-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    if (width <= 390) expect(columns).toBe(2);
    if (width >= 1440) expect(columns).toBe(5);
    await openCatalogFilters(page);
    await screenshot(page, 'filters', width);
    await page.goto(base + '/products/int01-product-0', { waitUntil: 'networkidle' });
    await expect(page.locator('h1')).toContainText('INT-01');
    await screenshot(page, 'product', width);
    await page.goto(base + '/admin', { waitUntil: 'networkidle' }); await expect(page.locator('.admin-layout')).toBeVisible();
    await screenshot(page, 'admin', width);
    await page.goto(base + '/admin/customization', { waitUntil: 'domcontentloaded' }); await expect(page.getByLabel('الاسم التجاري')).toBeVisible();
    await screenshot(page, 'customization', width);
    await cookies(context, sellerCookie);
    await page.goto(base + '/seller', { waitUntil: 'networkidle' }); await expect(page.locator('.seller-dashboard')).toBeVisible();
    await screenshot(page, 'seller', width);
    expect(errors, 'integration JavaScript errors').toEqual([]);
    if (reference) {
      await cookies(context, world.adminCookie);
      await page.goto(reference + '/', { waitUntil: 'networkidle' }); await expect(page.locator('.custom-home-hero')).toBeVisible(); await screenshot(page, 'reference-home', width);
      await page.goto(reference + '/products', { waitUntil: 'networkidle' }); await screenshot(page, 'reference-browse', width);
    }
    await context.close();
  }, 120_000);
});
