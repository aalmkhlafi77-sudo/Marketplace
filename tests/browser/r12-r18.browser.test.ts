import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, multipartFile, type World } from '../support/fixtures.js';
import { DEFAULT_CUSTOMIZATION, sectionSchema, type CustomizationDocument } from '../../src/modules/customization/document.js';
import { applyUiStudioPreset } from '../../web/src/lib/ui-studio-preset.js';
import { openCatalogFilters } from '../support/catalog-filters.js';

let h: Harness, world: World, browser: Browser, vite: ViteDevServer;
let base = '', heroImage = '';
let fixture: CustomizationDocument;
const categoryIds: string[] = [];
const productIds: string[] = [];
const errors: string[] = [];
const evidence = process.env.RUNNER_TEMP ?? '/tmp';

async function call(method: 'POST' | 'PUT' | 'PATCH' | 'GET', url: string, payload?: unknown, status = 200) {
  const result = await h.app.inject({ method, url, headers: { cookie: world.adminCookie }, ...(payload === undefined ? {} : { payload: payload as any }) });
  expect(result.statusCode, `${method} ${url}: ${result.body}`).toBe(status);
  return result.json();
}
async function upload(url: string, bytes: Buffer, name: string, type: string, status = 200) {
  const file = multipartFile('file', name, type, bytes);
  const result = await h.app.inject({ method: 'POST', url, headers: { cookie: world.adminCookie, ...file.headers }, payload: file.payload });
  expect(result.statusCode, result.body).toBe(status);
  return result.json();
}
async function publish(document = fixture) {
  await call('PUT', '/api/admin/storefront-customization/draft', document);
  await call('POST', '/api/admin/storefront-customization/publish');
}
async function authenticate(context: BrowserContext) {
  await context.addCookies(world.adminCookie.split(';').map(part => {
    const [name, ...value] = part.trim().split('=');
    return { name: name!, value: value.join('='), url: base };
  }));
}
async function pageAt(width: number, admin = false, motion: 'reduce' | 'no-preference' = 'reduce') {
  const context = await browser.newContext({ viewport: { width, height: width === 1920 ? 1080 : width === 768 ? 1024 : width < 768 ? 844 : 900 }, hasTouch: width < 1024, reducedMotion: motion, locale: 'ar-SA' });
  if (admin) await authenticate(context);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  return page;
}
async function capture(page: Page, label: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), { message: label }).toBeLessThanOrEqual(1);
  await fs.mkdir(evidence, { recursive: true });
  await page.screenshot({ path: path.join(evidence, `marketplace-r1218-${page.viewportSize()!.width}-${label}.png`), animations: 'disabled' });
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);
  const vendor = await enableVendor(h, world.adminCookie, 'r1218', 'r1218-store', world.cityId);
  const pixel = await fs.readFile('tests/support/browser-pixel.png');
  const mediaRoot = process.env.R1218_VISUAL_MEDIA_ROOT;
  const hero = mediaRoot ? await fs.readFile(path.join(mediaRoot, 'hero.webp')) : pixel;
  const category = mediaRoot ? await fs.readFile(path.join(mediaRoot, 'category.png')) : pixel;
  heroImage = (await upload('/api/admin/storefront-customization/media', hero, mediaRoot ? 'hero.webp' : 'hero.png', mediaRoot ? 'image/webp' : 'image/png')).imagePath;
  categoryIds.push(world.categoryId);
  const names = ['المفروشات', 'الديكور والإكسسوارات', 'خدمات التركيب والصيانة', 'الأرضيات وتغطياتها', 'السجاد والمصلّيات', 'أغطية الجدران والواجهات'];
  for (let index = 0; index < names.length; index++) {
    const id = index === 0 ? world.categoryId : (await call('POST', '/api/admin/categories', { name: names[index], slug: `r1218-category-${index}` }, 201)).category.id;
    if (index > 0) categoryIds.push(id);
    else await call('PATCH', `/api/admin/categories/${id}`, { name: names[index] });
    await upload(`/api/admin/categories/${id}/image`, category, 'category.png', 'image/png');
  }
  await call('POST', '/api/admin/categories', { name: 'تصنيف فرعي للمعاينة', slug: 'r1218-child', parentId: world.categoryId }, 201);
  for (let index = 0; index < 25; index++) {
    const product = await call('POST', '/api/admin/products', { storeId: vendor.storeId, title: `منتج التكامل ${index}`, slug: `r1218-product-${index}`, productType: 'simple', categoryId: world.categoryId, editorialStatus: 'published', showPrice: true, variants: [{ sku: `R1218-${index}`, priceMinor: (index + 1) * 1000, stockOnHand: 3 }] }, 201);
    productIds.push(product.product.id);
    if (index < 4) await upload(`/api/admin/products/${product.product.id}/images`, category, 'product.png', 'image/png', 201);
  }
  fixture = structuredClone(DEFAULT_CUSTOMIZATION);
  fixture.sections = [
    sectionSchema.parse({ id: randomUUID(), type: 'announcement-ticker', enabled: true, body: 'مرحباً بكم في السوق — منتجات المتاجر المعتمدة', speedSeconds: '8' }),
    sectionSchema.parse({ id: randomUUID(), type: 'hero', enabled: true, title: 'عنوان رئيسي تجريبي', body: 'منصة متكاملة للسجاد والمفروشات والديكور وأرضيات المساحات، تجمع بين الجودة والتنوع وأفضل المتاجر في مكان واحد.', image: heroImage, mediaItems: [{ type: 'image', path: heroImage, alt: 'صورة الهيرو الأصلية' }], heroMode: 'background', fullScreen: true, heightDesktop: 760, heightTablet: 600, heightMobile: 520, titleSize: 76, actionLabel: 'تصفح المنتجات', actionPath: '/products' }),
    sectionSchema.parse({ id: randomUUID(), type: 'category-carousel', enabled: true, title: 'تصنيفات مختارة', categoryIds, itemsPerView: '6', gap: '24', limit: 12, autoplay: true, circleSize: 160 }),
    sectionSchema.parse({ id: randomUUID(), type: 'product-carousel', enabled: true, title: 'منتجات مختارة', categoryId: null, limit: 10 }),
    sectionSchema.parse({ id: randomUUID(), type: 'product-carousel', enabled: true, title: '', categoryId: null, limit: 10 }),
    sectionSchema.parse({ id: randomUUID(), type: 'product-carousel', enabled: true, title: 'اختيارات إضافية مقصودة', categoryId: world.categoryId, limit: 4 }),
    sectionSchema.parse({ id: randomUUID(), type: 'partner-carousel', enabled: true, title: 'متاجر الشركاء', limit: 8 }),
    sectionSchema.parse({ id: randomUUID(), type: 'promo-banner', enabled: true, title: 'عروض السوق', body: 'عروض المتاجر الحالية', image: heroImage, actionLabel: 'تصفح العروض', actionPath: '/products' }),
  ];
  fixture = { ...fixture, brandIdentity: applyUiStudioPreset(fixture).brandIdentity, tokens: applyUiStudioPreset(fixture).tokens };
  await publish();
  const apiBase = await h.app.listen({ host: '127.0.0.1', port: 0 });
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), logLevel: 'error', server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: apiBase, changeOrigin: true, configure: proxy => proxy.on('proxyReq', req => req.setHeader('origin', apiBase)) }, '/uploads': { target: apiBase, changeOrigin: true } } } });
  await vite.listen();
  const address = vite.httpServer!.address();
  if (!address || typeof address === 'string') throw Error('Vite address missing');
  base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
}, 90000);

afterAll(async () => { await browser?.close(); await vite?.close(); await h?.close(); });

describe('R12–R18 actual storefront integration', () => {
  it('matches floating hero composition, transparent category backgrounds, filter order, gallery placement and designer credit at seven widths', async () => {
    await publish();
    for (const width of [320, 390, 430, 768, 1024, 1440, 1920]) {
      const page = await pageAt(width);
      try {
        const catalogRequests: string[] = [];
        page.on('request', request => { if (request.url().includes('/api/products?')) catalogRequests.push(request.url()); });
        await page.goto(base, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('.hero-floating-categories .cinematic-cat-circle').first()).toBeVisible();
        await capture(page, 'hero');
        const hero = (await page.locator('.custom-home-hero').boundingBox())!;
        const categories = (await page.locator('.hero-floating-categories').boundingBox())!;
        const copy = (await page.locator('.custom-home-hero .custom-home-copy').boundingBox())!;
        const circle = (await page.locator('.hero-floating-categories .cinematic-cat-circle').first().boundingBox())!;
        const arrow = (await page.locator('.hero-floating-categories .cinematic-cat-arrow').first().boundingBox())!;
        expect(Math.abs(circle.y + circle.height / 2 - arrow.y - arrow.height / 2), `arrow alignment at ${width}`).toBeLessThanOrEqual(2);
        expect(copy.y + copy.height, `copy/category collision at ${width}`).toBeLessThanOrEqual(categories.y);
        expect(categories.y + categories.height).toBeLessThanOrEqual(hero.y + hero.height);
        if (width <= 768) expect(await page.evaluate(() => {
          const filter = document.querySelector('.mobile-floating-filter-btn')!.getBoundingClientRect();
          return [...document.querySelectorAll('.hero-floating-categories .cinematic-cat-title')].filter(element => {
            const rect = element.getBoundingClientRect();
            return rect.left < filter.right && rect.right > filter.left && rect.top < filter.bottom && rect.bottom > filter.top;
          }).length;
        }), `filter covers category labels at ${width}`).toBe(0);
        if (width === 390) {
          const viewport = page.locator('.hero-floating-categories .cinematic-cat-viewport');
          const bounds = (await viewport.boundingBox())!;
          const before = await viewport.evaluate(element => element.scrollLeft);
          const session = await page.context().newCDPSession(page);
          const x = bounds.x + bounds.width / 2, y = circle.y + circle.height / 2;
          await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
          for (const distance of [20, 40, 60, 80]) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + distance, y }] });
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await expect.poll(() => viewport.evaluate(element => element.scrollLeft), { message: 'Touch swipe must scroll the reduced-motion category row' }).not.toBe(before);
          await session.detach();
        }
        for (const selector of ['.hero-floating-categories', '.is-hero-overlay', '.is-hero-overlay .cinematic-cat-viewport']) await expect(page.locator(selector)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(page.locator('.home-immediate-categories')).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'منتجات مختارة', exact: true })).toHaveCount(1);
        await expect(page.getByRole('heading', { name: 'اختيارات إضافية مقصودة', exact: true })).toHaveCount(1);
        await expect(page.getByRole('heading', { name: 'متاجر الشركاء', exact: true })).toHaveCount(0);
        await expect(page.locator('.discovery-hierarchy-section')).toHaveCount(0);
        const filters = await openCatalogFilters(page);
        const labels = await filters.locator('select').evaluateAll(elements => elements.slice(0, 5).map(element => element.getAttribute('aria-label')?.replace(' (درج الجوال)', '')));
        expect(labels).toEqual(['المدينة', 'التصنيف', 'المتجر', 'العلامة التجارية', 'حالة التوفر']);
        if (width <= 768) { await capture(page, 'filter-drawer'); await page.keyboard.press('Escape'); }
        else { await filters.scrollIntoViewIfNeeded(); await capture(page, 'filters'); }
        const gallery = page.locator('.home-product-gallery');
        await expect(gallery.locator('.product-card')).toHaveCount(10);
        const promo = (await page.getByRole('heading', { name: 'عروض السوق', exact: true }).boundingBox())!;
        expect((await gallery.boundingBox())!.y).toBeGreaterThan(promo.y + promo.height);
        await gallery.scrollIntoViewIfNeeded(); await capture(page, 'gallery');
        expect(catalogRequests.filter(url => { const query = new URL(url).searchParams; return query.get('limit') === '10' && query.get('offset') === '0' && !query.has('category'); })).toHaveLength(1);
        const credit = page.getByRole('link', { name: 'تصميم وتطوير — عبدالله المخلافي © 2026', exact: true });
        await expect(credit).toHaveCount(1);
        await expect(credit).toHaveAttribute('href', 'https://almkhlafi.carpetbazar.org/');
        await expect(credit).toHaveAttribute('rel', 'noopener noreferrer');
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        await capture(page, 'footer');
        if (width <= 768) expect((await credit.boundingBox())!.y + (await credit.boundingBox())!.height).toBeLessThanOrEqual((await page.getByRole('navigation', { name: 'شريط التنقل السفلي' }).boundingBox())!.y);
      } finally { await page.context().close(); }
    }
    expect(errors).toEqual([]);
  }, 150000);
  it('persists hero, categories and gallery controls, restores optional sections and keeps unrelated customization', async () => {
    await publish();
    const admin = await pageAt(1440, true);
    const guest = await pageAt(390);
    try {
      await admin.goto(base + '/admin/customization', { waitUntil: 'domcontentloaded' });
      await admin.getByLabel('عنوان معرض المنتجات', { exact: true }).fill('معرض قابل للتخصيص');
      await admin.getByLabel('عدد المنتجات الأولي', { exact: true }).fill('4');
      await admin.getByLabel('عدد المنتجات عند عرض المزيد', { exact: true }).fill('3');
      await admin.getByLabel('ترتيب معرض المنتجات', { exact: true }).selectOption('price_asc');
      await admin.getByLabel('عرض معرض المنتجات', { exact: true }).selectOption('custom');
      await admin.getByLabel('عرض المعرض المخصص بالبكسل', { exact: true }).fill('1040');
      await admin.getByLabel('أعمدة المعرض على الجوال', { exact: true }).fill('1');
      await admin.getByLabel('أعمدة المعرض على التابلت', { exact: true }).fill('2');
      await admin.getByLabel('أعمدة المعرض على الكمبيوتر', { exact: true }).fill('4');
      await admin.getByLabel('إظهار أقسام المتاجر المفعّلة في الرئيسية', { exact: true }).check();
      await admin.getByLabel('إظهار دليل التصنيفات السفلي', { exact: true }).check();
      await admin.getByLabel('حجم دوائر التصنيفات بالبكسل', { exact: true }).fill('96');
      await admin.getByLabel(/^حجم العنوان/).evaluate((element: HTMLInputElement) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, '60');
        element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await admin.getByRole('button', { name: 'حفظ ونشر', exact: true }).click();
      await expect(admin.locator('.success')).toBeVisible();
      await admin.reload({ waitUntil: 'domcontentloaded' });
      await expect(admin.getByLabel('عنوان معرض المنتجات', { exact: true })).toHaveValue('معرض قابل للتخصيص');
      await expect(admin.getByLabel('حجم دوائر التصنيفات بالبكسل', { exact: true })).toHaveValue('96');
      await admin.locator('#customization-gallery').scrollIntoViewIfNeeded();
      await capture(admin, 'gallery-settings');
      const stored = (await call('GET', '/api/admin/storefront-customization')).published as CustomizationDocument;
      expect(stored.homePage.gallery).toMatchObject({ title: 'معرض قابل للتخصيص', initialCount: 4, batchSize: 3, sort: 'price_asc', width: 'custom', customWidth: 1040, columnsMobile: 1 });
      expect(stored.sections.find(section => section.type === 'hero')).toMatchObject({ titleSize: 60 });
      expect(stored.tokens).toEqual(fixture.tokens);
      expect(stored.aboutPage).toEqual(fixture.aboutPage);
      expect(stored.bottomNav).toEqual(fixture.bottomNav);
      await guest.goto(base, { waitUntil: 'domcontentloaded' });
      await expect(guest.locator('.home-product-gallery .product-card')).toHaveCount(4);
      for (const [width, columns] of [[390, 1], [768, 2], [1440, 4]]) {
        await guest.setViewportSize({ width: width!, height: 900 });
        expect(await guest.locator('.home-product-gallery .product-grid').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(columns);
      }
      await guest.setViewportSize({ width: 390, height: 844 });
      await expect(guest.getByRole('heading', { name: 'متاجر الشركاء', exact: true })).toBeVisible();
      await expect(guest.locator('.discovery-hierarchy-section')).toHaveCount(1);
      await admin.getByLabel('إظهار معرض المنتجات', { exact: true }).uncheck();
      await admin.getByRole('button', { name: 'حفظ ونشر', exact: true }).click(); await expect(admin.locator('.success')).toBeVisible();
      await guest.reload({ waitUntil: 'domcontentloaded' }); await expect(guest.locator('.home-product-gallery')).toHaveCount(0);
      await admin.getByLabel('إظهار معرض المنتجات', { exact: true }).check();
      await admin.getByLabel('إظهار أقسام المتاجر المفعّلة في الرئيسية', { exact: true }).uncheck();
      await admin.getByLabel('إظهار دليل التصنيفات السفلي', { exact: true }).uncheck();
      await admin.getByRole('button', { name: 'حفظ ونشر', exact: true }).click(); await expect(admin.locator('.success')).toBeVisible();
      await guest.reload({ waitUntil: 'domcontentloaded' });
      await expect(guest.locator('.home-product-gallery .product-card')).toHaveCount(4);
      await expect(guest.locator('.discovery-hierarchy-section')).toHaveCount(0);
      await expect(guest.getByRole('heading', { name: 'متاجر الشركاء', exact: true })).toHaveCount(0);
    } finally { await admin.context().close(); await guest.context().close(); }
  }, 90000);

  it('retries failed gallery pages, consumes raw offsets, deduplicates cards and ignores late responses after a sort change', async () => {
    const document = structuredClone(fixture);
    Object.assign(document.homePage.gallery, { initialCount: 4, batchSize: 3, sort: 'price_asc' });
    await publish(document);
    const page = await pageAt(1440);
    let fail = true, offsetFour = 0, release: (() => void) | undefined;
    let firstProduct: unknown;
    const offsets: number[] = [];
    await page.route('**/api/products?*', async route => {
      const query = new URL(route.request().url()).searchParams;
      if (query.get('sort') !== 'price_asc' || query.has('category')) return route.continue();
      const offset = Number(query.get('offset')); offsets.push(offset);
      if (offset === 4) {
        offsetFour += 1;
        if (fail) { fail = false; return route.fulfill({ status: 503, json: { error: { code: 'TEMPORARY_TEST_FAILURE', message: 'Temporary isolated failure' } } }); }
        const response = await route.fetch(); const body = await response.json();
        body.items[0] = firstProduct;
        return route.fulfill({ response, json: body });
      }
      if (offset === 10) await new Promise<void>(resolve => { release = resolve; });
      const response = await route.fetch();
      const body = await response.json();
      if (offset === 0) firstProduct = body.items[0];
      return route.fulfill({ response, json: body });
    });
    try {
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      const gallery = page.locator('.home-product-gallery');
      await expect(gallery.locator('.product-card')).toHaveCount(4);
      await gallery.getByRole('button', { name: 'عرض المزيد', exact: true }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
      await expect(gallery.getByRole('alert')).toBeVisible(); await expect(gallery.locator('.product-card')).toHaveCount(4);
      expect(offsetFour).toBe(1);
      await gallery.getByRole('button', { name: 'إعادة المحاولة', exact: true }).click();
      await expect(gallery.locator('.product-card')).toHaveCount(6);
      await gallery.getByRole('button', { name: 'عرض المزيد', exact: true }).click();
      await expect(gallery.locator('.product-card')).toHaveCount(9);
      expect(offsets).toContain(7); expect(offsets).not.toContain(6);
      await gallery.getByRole('button', { name: 'عرض المزيد', exact: true }).click();
      await expect.poll(() => Boolean(release)).toBe(true);
      document.homePage.gallery.sort = 'price_desc'; await publish(document);
      await page.evaluate(() => dispatchEvent(new Event('marketplace:customization-published')));
      await expect(gallery.locator('.product-card')).toHaveCount(4);
      await expect(gallery).toContainText('منتج التكامل 24');
      release!();
      await expect(gallery.getByRole('button', { name: 'عرض المزيد', exact: true })).toBeEnabled();
      expect(await gallery.locator('.product-card h3').allTextContents()).toHaveLength(4);
      await gallery.scrollIntoViewIfNeeded(); await capture(page, 'gallery-after-retry');
    } finally { release?.(); await page.context().close(); }
  }, 60000);

  it('keeps hero and category settings across modes, supports real video playback and retains menu and Spotlight navigation', async () => {
    await publish();
    const page = await pageAt(1440, false, 'no-preference');
    try {
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      const track = page.locator('.hero-floating-categories .cinematic-cat-track');
      await expect(track).toBeVisible(); await page.mouse.move(0, 0);
      const transform = await track.evaluate(element => getComputedStyle(element).transform);
      await expect.poll(() => track.evaluate(element => getComputedStyle(element).transform)).not.toBe(transform);
      const viewport = page.locator('.hero-floating-categories .cinematic-cat-viewport');
      await viewport.hover();
      const beforeArrow = await track.getAttribute('style');
      await page.getByRole('button', { name: 'تصنيفات مختارة — التالي', exact: true }).click();
      await expect.poll(() => track.getAttribute('style')).not.toBe(beforeArrow);
      const box = (await viewport.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
      const beforeDrag = await track.getAttribute('style');
      await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2, { steps: 8 }); await page.mouse.up();
      expect(await track.getAttribute('style')).not.toBe(beforeDrag);
      // Encode a short valid WebM fixture in Chromium from the existing isolated image.
      const bytes = await page.evaluate(async source => {
        const image = new Image(); image.src = source; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360;
        const ctx = canvas.getContext('2d')!;
        const stream = canvas.captureStream(10);
        const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
        const parts: Blob[] = [];
        recorder.ondataavailable = event => parts.push(event.data);
        const stopped = new Promise<void>((resolve, reject) => { recorder.onstop = () => resolve(); recorder.onerror = () => reject(Error('Fixture video encoding failed')); });
        recorder.start();
        for (let frame = 0; frame < 10; frame++) { ctx.drawImage(image, 0, 0, 640, 360); await new Promise(resolve => setTimeout(resolve, 80)); }
        recorder.stop(); await stopped; stream.getTracks().forEach(item => item.stop());
        return Array.from(new Uint8Array(await new Blob(parts, { type: 'video/webm' }).arrayBuffer()));
      }, heroImage);
      const video = (await upload('/api/admin/storefront-customization/media/video', Buffer.from(bytes), 'hero-test.webm', 'video/webm')).videoPath;
      const videoDocument = structuredClone(fixture);
      const hero = videoDocument.sections.find(section => section.type === 'hero')!;
      if (hero.type !== 'hero') throw Error('Hero missing');
      hero.heroMode = 'carousel'; hero.mediaItems.push({ type: 'video', path: video, poster: heroImage, alt: 'فيديو اختبار معزول' });
      await publish(videoDocument);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'عرض الشريحة 2', exact: true }).click();
      const player = page.locator('.custom-home-hero video');
      await expect.poll(() => player.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(2);
      await player.evaluate((element: HTMLVideoElement) => element.play());
      await expect.poll(() => player.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0);
      await capture(page, 'hero-video');
      for (const appearance of ['transparent', 'glass', 'solid'] as const) for (const ticker of [false, true]) {
        const variant = structuredClone(videoDocument);
        variant.brandIdentity.headerAppearance = appearance;
        variant.sections.find(section => section.type === 'announcement-ticker')!.enabled = ticker;
        const section = variant.sections.find(section => section.type === 'hero')!;
        if (section.type !== 'hero') throw Error('Hero missing');
        Object.assign(section, { fullScreen: false, heightDesktop: 640, titleSize: 40, contentAlign: appearance === 'glass' ? 'center' : appearance === 'solid' ? 'end' : 'start', focalX: 30, focalY: 70, overlayOpacity: 35 });
        const categories = variant.sections.find(section => section.type === 'category-carousel')!;
        if (categories.type === 'category-carousel') Object.assign(categories, { circleSize: 96, itemsPerView: '4', gap: '12' });
        await publish(variant); await page.reload({ waitUntil: 'domcontentloaded' });
        const heading = page.locator('.custom-home-hero h1');
        await expect(heading).toHaveCSS('font-size', '40px');
        await expect(page.locator('.custom-home-hero')).toHaveCSS('--hero-focus-x', '30%');
        await expect(page.locator('.hero-floating-categories .cinematic-cat-circle').first()).toHaveCSS('width', '96px');
        const copy = (await page.locator('.custom-home-hero .custom-home-copy').boundingBox())!;
        const categoriesBounds = (await page.locator('.hero-floating-categories').boundingBox())!;
        expect(copy.y + copy.height).toBeLessThanOrEqual(categoriesBounds.y);
        const controls = (await page.locator('.custom-hero-media-controls').boundingBox())!;
        expect(controls.x + controls.width <= copy.x || controls.x >= copy.x + copy.width || controls.y + controls.height <= copy.y || controls.y >= copy.y + copy.height, `media controls cover copy in ${appearance}`).toBe(true);
        if (!ticker) await capture(page, `hero-${appearance}-custom`);
      }
      const shortHero = structuredClone(videoDocument);
      Object.assign(shortHero.sections.find(section => section.type === 'hero')!, { fullScreen: false, heightMobile: 320, titleSize: 48, contentAlign: 'center' });
      await publish(shortHero); await page.setViewportSize({ width: 390, height: 720 }); await page.reload({ waitUntil: 'domcontentloaded' });
      const shortCopy = (await page.locator('.custom-home-hero .custom-home-copy').boundingBox())!;
      const shortCategories = (await page.locator('.hero-floating-categories').boundingBox())!;
      expect(shortCopy.y + shortCopy.height).toBeLessThanOrEqual(shortCategories.y);
      const shortBounds = (await page.locator('.custom-home-hero').boundingBox())!;
      expect(shortCategories.y + shortCategories.height).toBeLessThanOrEqual(shortBounds.y + shortBounds.height);
      await capture(page, 'hero-short-custom');
      await page.setViewportSize({ width: 1440, height: 900 });
      for (const mode of ['hero-off', 'categories-off', 'grid', 'split'] as const) {
        const variant = structuredClone(fixture);
        if (mode === 'hero-off') variant.sections.find(section => section.type === 'hero')!.enabled = false;
        if (mode === 'categories-off') variant.sections.find(section => section.type === 'category-carousel')!.enabled = false;
        if (mode === 'split') Object.assign(variant.sections.find(section => section.type === 'hero')!, { heroMode: 'split', fullScreen: false });
        if (mode === 'grid') {
          const index = variant.sections.findIndex(section => section.type === 'category-carousel');
          variant.sections[index] = sectionSchema.parse({ ...variant.sections[index], type: 'category-grid' });
        }
        await publish(variant); await page.reload({ waitUntil: 'domcontentloaded' });
        await expect(page.locator('.hero-floating-categories')).toHaveCount(0);
        await expect(page.locator('.home-immediate-categories')).toHaveCount(mode === 'categories-off' ? 0 : 1);
        if (mode === 'hero-off' || mode === 'split') await expect(page.locator('.home-immediate-categories .cinematic-cat-circle').first()).toHaveCSS('width', '160px');
      }
      await publish(); await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(base + '/products?category=electronics&q=منتج', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /فتح القائمة/ }).click();
      const menu = page.locator('.mobile-dropdown-drawer');
      await expect(menu.locator('a[aria-current="page"]')).toHaveCount(1);
      await expect(menu.getByRole('link', { name: 'المنتجات', exact: true })).not.toHaveAttribute('aria-current', 'page');
      await capture(page, 'menu-category-active');
      await page.keyboard.press('Escape');
      await page.goto(base + '/products/r1218-product-0', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /فتح القائمة/ }).click();
      await expect(menu.getByRole('link', { name: 'المنتجات', exact: true })).toHaveAttribute('aria-current', 'page');
      await expect(menu.getByRole('link', { name: 'المنتجات', exact: true })).toHaveClass(/is-current/);
      await page.keyboard.press('Escape');
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /فتح القائمة/ }).click(); await expect(menu.locator('a[aria-current="page"]')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('navigation', { name: 'شريط التنقل السفلي' })).toBeVisible();
      const paddingWithNav = await page.locator('.site-footer').evaluate(element => parseFloat(getComputedStyle(element).paddingBottom));
      const withoutNav = structuredClone(fixture); withoutNav.bottomNav.enabled = false;
      await publish(withoutNav); await page.goto(base, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('navigation', { name: 'شريط التنقل السفلي' })).toHaveCount(0);
      expect(await page.locator('.site-footer').evaluate(element => parseFloat(getComputedStyle(element).paddingBottom))).toBeLessThan(paddingWithNav);
      for (const id of productIds) await call('PATCH', `/api/admin/products/${id}`, { editorialStatus: 'draft' });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('.home-product-gallery')).toContainText('لا توجد منتجات متاحة في المعرض حالياً');
      await capture(page, 'empty-gallery-without-spotlight');
      expect(errors).toEqual([]);
    } finally { await page.context().close(); }
  }, 150000);
});
