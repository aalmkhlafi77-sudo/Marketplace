import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, multipartFile, type World } from '../support/fixtures.js';
import { openCatalogFilters } from '../support/catalog-filters.js';

let h: Harness;
let world: World;
let browser: Browser;
let vite: ViteDevServer;
let page: Page;
let baseUrl: string;
let apiTargetBefore: string | undefined;
let productSlug = 'browser-variant-proof';
let productTitle = 'اختبار خيارات المنتج';
let firstImagePath = '';
let secondImagePath = '';
let categorySlug = 'electronics';
let brandId = '';
let productId = '';

const profile = {
  availabilityMode: 'quantity',
  commerceMode: 'direct_contact',
  revenueMode: 'subscription',
  commissionBps: null,
  shippingEnabled: false,
  paymentMethods: [],
};

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h, profile);
  const vendor = await enableVendor(h, world.adminCookie, 'browser-catalog', 'browser-catalog-store', world.cityId);
  const categoriesResponse = await h.app.inject({ method: 'GET', url: '/api/categories' });
  categorySlug = categoriesResponse.json().categories.find((item: { id: string }) => item.id === world.categoryId).slug;
  const brandResponse = await h.app.inject({ method: 'POST', url: '/api/admin/brands', headers: { cookie: world.adminCookie }, payload: { name: 'علامة متصفح الاختبار', slug: 'browser-brand' } });
  expect(brandResponse.statusCode).toBe(201);
  brandId = brandResponse.json().brand.id as string;

  const createAttribute = async (payload: Record<string, unknown>) => {
    const response = await h.app.inject({ method: 'POST', url: '/api/admin/attributes', headers: { cookie: world.adminCookie }, payload });
    expect(response.statusCode).toBe(201);
    return response.json().attribute as { id: string };
  };
  const color = await createAttribute({ name: 'اللون', slug: 'color', valueType: 'select', options: ['أحمر', 'أزرق'], displayType: 'color', useInFilters: true, useInVariants: true, categoryIds: [world.categoryId], optionMetadata: { 'أحمر': { colorHex: '#D12B32' }, 'أزرق': { colorHex: '#2255AA' } } });
  const size = await createAttribute({ name: 'المقاس', slug: 'size', valueType: 'select', options: ['S', 'M'], displayType: 'buttons', useInFilters: true, useInVariants: true, categoryIds: [world.categoryId] });
  const weave = await createAttribute({ name: 'النسج', slug: 'weave', valueType: 'select', options: ['يدوي', 'آلي'], displayType: 'buttons', useInFilters: true, useInVariants: true, categoryIds: [world.categoryId] });
  const origin = await createAttribute({ name: 'المنشأ', slug: 'origin', valueType: 'select', options: ['محلي', 'مستورد'], displayType: 'select', useInFilters: true, useInVariants: true, categoryIds: [world.categoryId] });

  const created = await h.app.inject({
    method: 'POST', url: '/api/admin/products', headers: { cookie: world.adminCookie },
    payload: {
      storeId: vendor.storeId, title: productTitle, slug: productSlug, categoryId: world.categoryId, brandId,
      productType: 'variable', showPrice: false, availabilityState: 'available', editorialStatus: 'published',
      variants: [
        { sku: 'BROWSER-RED-S', color: 'أحمر', size: 'S', priceMinor: 12900, stockOnHand: 7, attributeValues: [{ attributeId: color.id, value: 'أحمر' }, { attributeId: size.id, value: 'S' }, { attributeId: weave.id, value: 'يدوي' }, { attributeId: origin.id, value: 'محلي' }] },
        { sku: 'BROWSER-BLUE-M', color: 'أزرق', size: 'M', priceMinor: 14900, stockOnHand: 0, attributeValues: [{ attributeId: color.id, value: 'أزرق' }, { attributeId: size.id, value: 'M' }, { attributeId: weave.id, value: 'آلي' }, { attributeId: origin.id, value: 'مستورد' }] },
      ],
      attributeValues: [],
    },
  });
  expect(created.statusCode).toBe(201);
  productId = created.json().product.id;
  const detail = await h.app.inject({ method: 'GET', url: `/api/admin/products/${created.json().product.id}`, headers: { cookie: world.adminCookie } });
  expect(detail.statusCode).toBe(200);
  const variants = detail.json().product.variants as Array<{ id: string }>;
  for (const [index, variant] of variants.entries()) {
    const image = multipartFile('file', `browser-variant-${index}.png`, 'image/png', await fs.readFile('tests/support/browser-pixel.png'));
    const uploaded = await h.app.inject({ method: 'POST', url: `/api/admin/products/${created.json().product.id}/images?variantId=${variant.id}`, headers: { ...image.headers, cookie: world.adminCookie }, payload: image.payload });
    expect(uploaded.statusCode).toBe(201);
    if (index === 0) firstImagePath = uploaded.json().image.path;
    else secondImagePath = uploaded.json().image.path;
  }

  const apiAddress = await h.app.listen({ host: '127.0.0.1', port: 0 });
  apiTargetBefore = process.env.API_TARGET;
  process.env.API_TARGET = apiAddress;
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'error' });
  await vite.listen();
  const webAddress = vite.httpServer?.address();
  if (!webAddress || typeof webAddress === 'string') throw new Error('Vite browser test server did not expose a TCP address');
  baseUrl = `http://127.0.0.1:${webAddress.port}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
}, 90_000);

afterAll(async () => {
  await browser?.close();
  await vite?.close();
  if (apiTargetBefore === undefined) delete process.env.API_TARGET;
  else process.env.API_TARGET = apiTargetBefore;
  await h?.close();
});

describe('real-data browser acceptance for catalog attributes and variants', () => {
  it('switches variant media and sends the selected options in the WhatsApp inquiry', async () => {
    await page.goto(`${baseUrl}/products/${productSlug}`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: productTitle, level: 1, exact: true }).waitFor();
    const colors = page.getByRole('group', { name: 'اللون', exact: true });
    await expect(colors.getByRole('button')).toHaveCount(2);
    await expect(colors.getByRole('button', { name: 'أحمر', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.pdp-stage-media')).toHaveAttribute('src', `/${firstImagePath}`);
    await expect(colors.getByRole('button', { name: 'أزرق', exact: true })).toBeDisabled();
    // Keep the sold-out acceptance check, then replenish through the real admin API before selecting it.
    const existing = (await h.app.inject({ method: 'GET', url: `/api/admin/products/${productId}`, headers: { cookie: world.adminCookie } })).json().product;
    const replenished = await h.app.inject({ method: 'PATCH', url: `/api/admin/products/${productId}`, headers: { cookie: world.adminCookie }, payload: {
      variants: existing.variants.map((variant: { stockOnHand: number }) => ({ ...variant, stockOnHand: 7 })),
    } });
    expect(replenished.statusCode).toBe(200);
    await page.reload({ waitUntil: 'networkidle' });
    await colors.getByRole('button', { name: 'أزرق', exact: true }).click();
    await expect(colors.getByRole('button', { name: 'أزرق', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: 'المقاس', exact: true }).getByRole('button', { name: 'M', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: 'النسج', exact: true }).getByRole('button', { name: 'آلي', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('combobox', { name: 'المنشأ', exact: true })).toHaveValue('مستورد');
    await expect(page.locator('.pdp-sku-code')).toHaveText('SKU: BROWSER-BLUE-M');
    await expect(page.locator('.pdp-price-request')).toContainText('عند الاستفسار');
    await expect(page.locator('.pdp-stage-media')).toHaveAttribute('src', `/${secondImagePath}`);

    await page.getByRole('button', { name: 'استفسر عبر واتساب' }).click();
    const href = await page.locator('dialog a.button').getAttribute('href');
    expect(href).toContain('wa.me');
    const message = decodeURIComponent(href!.split('text=')[1]!);
    expect(message).toContain('أزرق');
    expect(message).toContain('M');
    expect(message).toContain('BROWSER-BLUE-M');

    await fs.mkdir(process.env.RUNNER_TEMP ?? '/tmp', { recursive: true });
    await page.screenshot({ path: path.join(process.env.RUNNER_TEMP ?? '/tmp', 'marketplace-product-mobile.png'), fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });

  it('applies real category-scoped, multi-select filters through the URL on mobile and desktop', async () => {
    await page.goto(`${baseUrl}/products?category=${encodeURIComponent(categorySlug)}`, { waitUntil: 'networkidle' });
    const productCard = page.locator(`.product-card a[href="/products/${productSlug}"]`);
    await productCard.first().waitFor();
    let drawer = await openCatalogFilters(page);
    await drawer.getByRole('button', { name: /سمات ومواصفات إضافية/ }).click();
    const weaveChoice = drawer.getByRole('group', { name: 'النسج', exact: true }).getByRole('button', { name: 'يدوي', exact: true });
    await weaveChoice.click();
    await expect(weaveChoice).toHaveAttribute('aria-pressed', 'true');
    await drawer.locator('.mobile-filter-apply-cta').click();
    await page.waitForURL(/attribute=weave%3A%D9%8A%D8%AF%D9%88%D9%8A/);
    drawer = await openCatalogFilters(page);
    await expect(drawer.getByRole('group', { name: 'النسج', exact: true }).getByRole('button', { name: 'يدوي', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const originChoice = drawer.getByRole('group', { name: 'المنشأ', exact: true }).getByRole('button', { name: 'محلي', exact: true });
    await originChoice.click();
    await expect(originChoice).toHaveAttribute('aria-pressed', 'true');
    await drawer.locator('.mobile-filter-apply-cta').click();
    await page.waitForURL(/attribute=origin%3A%D9%85%D8%AD%D9%84%D9%8A/);
    expect(new URL(page.url()).searchParams.getAll('attribute')).toEqual(expect.arrayContaining(['weave:يدوي', 'origin:محلي']));
    await expect(productCard.first()).toBeVisible();
    await expect(page.locator('.active-filters')).toContainText('النسج: يدوي');
    await expect(page.locator('.active-filters')).toContainText('المنشأ: محلي');
    await page.screenshot({ path: path.join(process.env.RUNNER_TEMP ?? '/tmp', 'marketplace-browse-mobile.png'), fullPage: true });

    const splitCombination = `${baseUrl}/products?category=${encodeURIComponent(categorySlug)}&attribute=${encodeURIComponent('weave:يدوي')}&attribute=${encodeURIComponent('origin:مستورد')}`;
    await page.goto(splitCombination, { waitUntil: 'networkidle' });
    await expect(page.getByText('لا توجد نتائج مطابقة')).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/products?category=${encodeURIComponent(categorySlug)}&color=${encodeURIComponent('أزرق')}&size=M`, { waitUntil: 'networkidle' });
    await expect(page.locator(`.product-card a[href="/products/${productSlug}"]`).first()).toBeVisible();
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(desktopOverflow).toBe(false);
    await page.screenshot({ path: path.join(process.env.RUNNER_TEMP ?? '/tmp', 'marketplace-browse-desktop.png'), fullPage: true });
  });

  it('applies UI-05 home filters to real data, preserves their catalog URL, and rejects imprecise price bounds', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const priced = await h.app.inject({method:'PATCH',url:`/api/admin/products/${productId}`,headers:{cookie:world.adminCookie},payload:{showPrice:true}});
    expect(priced.statusCode).toBe(200);
    await page.goto(baseUrl+'/',{waitUntil:'networkidle'});
    const form=page.getByRole('form',{name:'فلاتر المنتجات الموحدة'});
    await expect(form).toBeVisible();
    await form.getByLabel('المدينة',{exact:true}).selectOption('riyadh');
    await form.getByLabel('المتجر',{exact:true}).selectOption('browser-catalog-store');
    await form.getByLabel('التصنيف',{exact:true}).selectOption(categorySlug);
    await form.getByLabel('العلامة التجارية',{exact:true}).selectOption('browser-brand');
    await form.getByLabel('حالة التوفر',{exact:true}).selectOption('available');
    await form.locator('input[name="color"][value="أحمر"]').check();
    await form.locator('input[name="size"][value="S"]').check();
    await form.locator('input[name="attribute"][value="weave:يدوي"]').check();
    await form.locator('input[name="attribute"][value="origin:محلي"]').check();
    await form.getByLabel('كلمات البحث',{exact:true}).fill(productTitle);
    await form.locator('input[name="min"]').fill('129.00');
    await form.locator('input[name="max"]').fill('129.00');
    const request=page.waitForResponse(r=>r.url().includes('/api/products?')&&new URL(r.url()).searchParams.get('priceMin')==='12900');
    await form.getByRole('button',{name:'تطبيق الفلاتر',exact:true}).click();
    const response=await request;expect(response.status()).toBe(200);
    const query=new URL(response.url()).searchParams;
    for(const [key,value] of Object.entries({q:productTitle,city:'riyadh',store:'browser-catalog-store',category:categorySlug,brand:'browser-brand',state:'available',priceMin:'12900',priceMax:'12900',color:'أحمر',size:'S'})) expect(query.get(key)).toBe(value);
    expect(query.getAll('attribute')).toEqual(expect.arrayContaining(['weave:يدوي','origin:محلي']));
    expect((await response.json()).items.map((item:{slug:string})=>item.slug)).toEqual([productSlug]);
    const section=page.locator('.unified-filters-section.is-home-mode');
    await expect(section.locator(`.product-card a[href="/products/${productSlug}"]`).first()).toBeVisible();
    const catalog=section.getByRole('link',{name:/فتح الكتالوج الكامل/});
    const href=await catalog.getAttribute('href');expect(href).toContain('min=129.00');expect(href).toContain('max=129.00');
    await form.locator('input[name="min"]').fill('0.291');
    await form.getByRole('button',{name:'تطبيق الفلاتر',exact:true}).click();await expect(form.getByRole('alert')).toBeVisible();
    await form.locator('input[name="min"]').fill('130');
    await form.getByRole('button',{name:'تطبيق الفلاتر',exact:true}).click();await expect(form.getByRole('alert')).toBeVisible();
    await page.goto(baseUrl+href!,{waitUntil:'networkidle'});
    await expect(page.locator('.unified-filters-section.is-browse-mode input[name="min"]')).toHaveValue('129.00');
    await expect(page.locator(`.product-card a[href="/products/${productSlug}"]`).first()).toBeVisible();
  });

  it('intersects the complete city → store → product → category → brand → variant-attribute chain against isolated MariaDB data', async () => {
    const query = new URLSearchParams({
      city: 'riyadh', store: 'browser-catalog-store', category: categorySlug, brand: 'browser-brand',
      color: 'أزرق', size: 'M',
    });
    query.append('attribute', 'weave:آلي');
    query.append('attribute', 'origin:مستورد');
    const response = await page.request.get(`${baseUrl}/api/products?${query.toString()}`);
    expect(response.status()).toBe(200);
    const result = await response.json();
    expect(result.total).toBe(1);
    expect(result.items.map((item: { slug: string }) => item.slug)).toEqual([productSlug]);

    for (const mismatch of [
      { city: 'jeddah' }, { store: 'another-store' }, { category: 'unknown-category' },
      { brand: 'unknown-brand' }, { color: 'أحمر' }, { size: 'S' },
    ]) {
      const narrowed = new URLSearchParams(query);
      for (const [key, value] of Object.entries(mismatch)) narrowed.set(key, value);
      const miss = await page.request.get(`${baseUrl}/api/products?${narrowed.toString()}`);
      expect(miss.status()).toBe(200);
      expect((await miss.json()).items).toHaveLength(0);
    }
  });
});
