import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, it } from 'vitest';
import { DEFAULT_CUSTOMIZATION, sectionSchema } from '../../src/modules/customization/document.js';
import { approveSubmittedProduct, bootstrapCatalogWorld, enableVendor } from '../support/fixtures.js';
import { createHarness, type Harness } from '../support/harness.js';
import { randomUUID } from 'node:crypto';

let harness: Harness, browser: Browser, vite: ViteDevServer, base: string;

beforeAll(async () => {
  harness = await createHarness();
  await harness.reset();
  const { adminCookie, cityId, categoryId } = await bootstrapCatalogWorld(harness);
  const admin = (method: 'POST' | 'PUT', url: string, payload?: object) =>
    harness.app.inject({ method, url, payload, headers: { cookie: adminCookie } });
  const jeddah = await admin('POST', '/api/admin/cities', { name: 'جدة', slug: 'jeddah', position: 2 });
  expect(jeddah.statusCode, jeddah.body).toBe(201);
  for (const [slug, city, name, count] of [
    ['riyadh', cityId, 'الرياض', 12], ['jeddah', jeddah.json().city.id, 'جدة', 3],
  ] as const) {
    const { cookie } = await enableVendor(harness, adminCookie, slug, slug, city);
    for (let index = 0; index < count; index++) {
      const product = await harness.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie }, payload: {
        title: `منتج ${name} ${index + 1}`, slug: `${slug}-product-${index + 1}`, categoryId,
        variants: [{ sku: `${slug}-${index}`, priceMinor: (index + 1) * 1000, stockOnHand: 3 }],
      } });
      expect(product.statusCode, product.body).toBe(201);
      const id = product.json().product.id;
      const submit = await harness.app.inject({ method: 'POST', url: `/api/vendor/products/${id}/publish`, headers: { cookie } });
      expect(submit.statusCode, submit.body).toBe(200);
      await approveSubmittedProduct(harness, adminCookie, id);
    }
  }
  const customization = { ...DEFAULT_CUSTOMIZATION, sections: [
    ...DEFAULT_CUSTOMIZATION.sections,
    sectionSchema.parse({ id: randomUUID(), type: 'product-carousel', enabled: true, title: 'اختيارات الكتالوج', categoryId, limit: 5 }),
  ] };
  expect((await admin('PUT', '/api/admin/storefront-customization/draft', customization)).statusCode).toBe(200);
  expect((await admin('POST', '/api/admin/storefront-customization/publish')).statusCode).toBe(200);
  const target = await harness.app.listen({ host: '127.0.0.1', port: 0 });
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), logLevel: 'error', server: {
    host: '127.0.0.1', port: 0, proxy: { '/api': { target, changeOrigin: true } },
  } });
  await vite.listen();
  const address = vite.httpServer!.address();
  if (!address || typeof address === 'string') throw new Error('Vite server did not bind a TCP port');
  base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch();
});

afterAll(async () => { await browser?.close(); await vite?.close(); await harness?.close(); });

const cityPicker = (page: Page) => page.getByRole('combobox', { name: 'اختر منطقتك', exact: true });
const scrollY = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollTop);
const bottom = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollTo({ top: document.scrollingElement!.scrollHeight, behavior: 'instant' }));
const atTop = (page: Page) => expect.poll(() => scrollY(page)).toBe(0);
const cards = (page: Page) => page.locator('.product-card');
const productsFooter = (page: Page) => page.locator('.site-footer').getByRole('link', { name: 'كل المنتجات', exact: true });

async function openCatalogProduct(product: ReturnType<Page['locator']>) {
  await product.evaluate(node => {
    node.addEventListener('click', () => sessionStorage.setItem('r26-test-scroll', String(document.scrollingElement!.scrollTop)), { once: true });
  });
  await product.click();
  const position = await product.page().evaluate(() => Number(sessionStorage.getItem('r26-test-scroll')));
  expect(position).toBeGreaterThan(400);
  return position;
}

async function capturePicker(page: Page, route: string) {
  const picker = page.locator('.mobile-filter-quick-head');
  await expect(picker.getByRole('button', { name: /تصفية متقدمة/ })).toBeVisible();
  expect(await picker.evaluate(node => {
    const boxes = Array.from(node.children).slice(0, 2).map(child => child.getBoundingClientRect());
    return boxes.every(box => box.left >= 0 && box.right <= innerWidth) && boxes[0]!.left >= boxes[1]!.right;
  })).toBe(true);
  const out = process.env.RUNNER_TEMP ?? os.tmpdir();
  await fs.mkdir(out, { recursive: true });
  await picker.screenshot({ path: path.join(out, `marketplace-r2526-${page.viewportSize()!.width}-${route}.png`), animations: 'disabled' });
}

it('R25 shares the mobile city picker and filters the home sections and catalog', async () => {
  for (const width of [320, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: true });
    try {
      await page.goto(base);
      await expect(cityPicker(page)).toBeVisible();
      await cityPicker(page).selectOption('jeddah');
      await expect(page.locator('.home-product-gallery .product-card')).toHaveCount(3);
      await expect(cards(page).filter({ hasText: 'منتج الرياض' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'اختيارات الكتالوج' })).toBeVisible();
      await capturePicker(page, 'home');
      await productsFooter(page).click();
      await expect(cityPicker(page)).toHaveValue('jeddah');
      await expect(cards(page)).toHaveCount(3);
      await capturePicker(page, 'catalog');
      await page.getByRole('button', { name: /تصفية متقدمة/ }).click();
      const drawer = page.getByRole('dialog', { name: 'خيارات البحث والسمات' });
      const advanced = drawer.getByRole('combobox', { name: 'المدينة (درج الجوال)' });
      await expect(advanced).toHaveValue('jeddah');
      await advanced.selectOption('riyadh');
      await drawer.getByRole('button', { name: /عرض النتائج|تطبيق الفلاتر/ }).click();
      await expect(cards(page)).toHaveCount(12);
      await page.locator('.spotlight-list a[href="/"]').click();
      await expect(cityPicker(page)).toHaveValue('riyadh');
      await expect(page.locator('.home-product-gallery .product-card')).toHaveCount(10);
      await cityPicker(page).selectOption('');
      await expect(cityPicker(page)).toHaveValue('');
      await productsFooter(page).click();
      await expect(cards(page)).toHaveCount(15);
    } finally { await page.context().close(); }
  }
});

it('R26 resets route navigation, preserves filters and restores the catalog position', async () => {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: width < 768 ? 840 : 760 }, hasTouch: width < 768 });
    try {
      await page.goto(base);
      await expect(page.locator('.home-product-gallery .product-card').first()).toBeVisible();
      expect(await page.evaluate(() => document.scrollingElement?.tagName)).toBe('HTML');
      await bottom(page);
      await expect.poll(() => scrollY(page)).toBeGreaterThan(100);
      await productsFooter(page).click();
      await expect(cards(page)).toHaveCount(15);
      await atTop(page);
      await bottom(page);
      const footerHome = page.locator('.site-footer a[href="/"]').first();
      await footerHome.click();
      await expect(page).toHaveURL(base + '/');
      await atTop(page);
      await bottom(page);
      await footerHome.click();
      await atTop(page);
      await productsFooter(page).click();
      await expect(cards(page)).toHaveCount(15);
      const city = width < 768 ? cityPicker(page) : page.getByRole('combobox', { name: 'المدينة', exact: true });
      await city.evaluate(() => document.scrollingElement!.scrollTo({ top: 140, behavior: 'instant' }));
      await city.selectOption('riyadh');
      await expect(cards(page)).toHaveCount(12);
      await expect.poll(() => scrollY(page)).toBeGreaterThan(100);
      const sort = page.getByRole('combobox', { name: 'ترتيب المنتجات' });
      await sort.evaluate(node => document.scrollingElement!.scrollTo({
        top: Math.max(140, node.getBoundingClientRect().top + window.scrollY - 180), behavior: 'instant',
      }));
      await expect.poll(() => scrollY(page)).toBeGreaterThan(80);
      const beforeSort = await scrollY(page);
      const sorted = page.waitForResponse(response => new URL(response.url()).pathname === '/api/products' && new URL(response.url()).searchParams.get('sort') === 'price_asc');
      await sort.selectOption('price_asc');
      await sorted;
      await expect(page.locator('.product-grid[aria-busy="false"]')).toBeVisible();
      await expect(cards(page).last().locator('.product-card-title a')).toHaveText('منتج الرياض 12');
      const afterSort = await scrollY(page);
      expect(Math.abs(afterSort - beforeSort)).toBeLessThanOrEqual(4);
      const product = page.locator('.product-card-title').getByRole('link', { name: 'منتج الرياض 12', exact: true });
      await product.evaluate(node => document.scrollingElement!.scrollTo({
        top: node.getBoundingClientRect().top + window.scrollY - 300, behavior: 'instant',
      }));
      const previous = await openCatalogProduct(product);
      await expect(page.getByRole('heading', { name: 'منتج الرياض 12', exact: true })).toBeVisible();
      await atTop(page);
      await page.goBack();
      await expect(page).toHaveURL(/city=riyadh.*sort=price_asc/);
      await expect.poll(async () => Math.abs(await scrollY(page) - previous)).toBeLessThanOrEqual(24);
      await expect(product).toBeInViewport();
      const beforeBreadcrumb = await openCatalogProduct(product);
      await page.getByRole('navigation', { name: 'مسار التنقل' }).getByRole('link', { name: 'المنتجات', exact: true }).click();
      await expect(page).toHaveURL(/city=riyadh.*sort=price_asc/);
      await expect.poll(async () => Math.abs(await scrollY(page) - beforeBreadcrumb)).toBeLessThanOrEqual(24);
      await expect(product).toBeInViewport();
      await page.goto(base + '/#home-product-gallery-heading');
      await expect.poll(() => scrollY(page)).toBeGreaterThan(150);
      await expect(page.locator('#home-product-gallery-heading')).toBeInViewport();
    } finally { await page.context().close(); }
  }
});
