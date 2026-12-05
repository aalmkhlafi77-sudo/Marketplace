import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, multipartFile, type World } from '../support/fixtures.js';
import { resolveUploadPath } from '../../src/server/uploads.js';

let h: Harness;
let world: World;
let browser: Browser;
let vite: ViteDevServer;
let page: Page;
let baseUrl: string;
let apiTargetBefore: string | undefined;
let apiPort = 0;
let storeId = '';
let categoryName = '';
let brandId = '';
let categorySlug = '';
let browserPngBytes: Buffer;
let colorAttributeId = '';
let sizeAttributeId = '';
const screenshots = process.env.RUNNER_TEMP ?? '/tmp';
const approvedViewportWidths = [360, 390, 768, 1024, 1440, 1920];
const browserErrors: string[] = [];

async function captureResponsiveEvidence(targetPage: Page, prefix: string): Promise<void> {
  for (const width of approvedViewportWidths) {
    await targetPage.setViewportSize({ width, height: 900 });
    await targetPage.evaluate(() => window.scrollTo(0, 0));
    const dimensions = await targetPage.evaluate(() => ({ document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    expect(dimensions.document).toBeLessThanOrEqual(width);
    expect(dimensions.body).toBeLessThanOrEqual(width);
    await targetPage.screenshot({ path: path.join(screenshots, `${prefix}-${width}.png`), fullPage: true });
  }
  await targetPage.setViewportSize({ width: 390, height: 844 });
}

const videoBytes = () => {
  const bytes = Buffer.alloc(24);
  bytes.writeUInt32BE(bytes.length, 0); bytes.write('ftyp', 4, 'ascii'); bytes.write('isom', 8, 'ascii');
  return bytes;
};

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  browserPngBytes = await fs.readFile(path.resolve('tests/support/browser-pixel.png'));
  world = await bootstrapCatalogWorld(h, { availabilityMode: 'quantity', commerceMode: 'direct_contact', revenueMode: 'subscription', shippingEnabled: false, paymentMethods: [], commissionBps: null });
  const vendor = await enableVendor(h, world.adminCookie, 'storefront-e2e', 'storefront-e2e', world.cityId);
  storeId = vendor.storeId;
  const categories = (await h.app.inject({ method: 'GET', url: '/api/categories' })).json().categories as Array<{ id: string; name: string; slug: string }>;
  const category = categories.find((item) => item.id === world.categoryId)!;
  categoryName = category.name; categorySlug = category.slug;

  const createAttribute = async (payload: Record<string, unknown>) => {
    const result = await h.app.inject({ method: 'POST', url: '/api/admin/attributes', headers: { cookie: world.adminCookie }, payload });
    expect(result.statusCode).toBe(201);
    return result.json().attribute as { id: string };
  };
  colorAttributeId = (await createAttribute({ name: 'اللون', slug: 'color', valueType: 'select', options: ['أحمر', 'أزرق'], displayType: 'color', useInFilters: true, useInVariants: true, categoryIds: [world.categoryId], optionMetadata: { 'أحمر': { colorHex: '#D12B32' }, 'أزرق': { colorHex: '#2255AA' } } })).id;
  sizeAttributeId = (await createAttribute({ name: 'المقاس', slug: 'size', valueType: 'select', options: ['S', 'M'], displayType: 'buttons', useInFilters: true, useInVariants: true, categoryIds: [world.categoryId] })).id;
  const brandResponse = await h.app.inject({ method: 'POST', url: '/api/admin/brands', headers: { cookie: world.adminCookie }, payload: { name: 'علامة الاختبار', slug: 'browser-brand' } });
  expect(brandResponse.statusCode).toBe(201);
  brandId = brandResponse.json().brand.id as string;

  const apiAddress = await h.app.listen({ host: '127.0.0.1', port: 0 });
  apiPort = Number(new URL(apiAddress).port);
  apiTargetBefore = process.env.API_TARGET;
  process.env.API_TARGET = apiAddress;
  const apiOrigin = new URL(apiAddress).origin;
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), server: {
    host: '127.0.0.1', port: 0, strictPort: false,
    proxy: {
      '/api': { target: apiAddress, changeOrigin: true, configure: (proxy) => proxy.on('proxyReq', (request) => request.setHeader('origin', apiOrigin)) },
      '/uploads': { target: apiAddress, changeOrigin: true },
    },
  }, logLevel: 'error' });
  await vite.listen();
  const webAddress = vite.httpServer?.address();
  if (!webAddress || typeof webAddress === 'string') throw new Error('Vite browser test server did not expose a TCP address');
  baseUrl = `http://127.0.0.1:${webAddress.port}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await context.addCookies(world.adminCookie.split(';').map((cookie) => {
    const [name, ...parts] = cookie.trim().split('=');
    return { name: name!, value: parts.join('='), url: baseUrl, sameSite: 'Lax' as const };
  }));
  page = await context.newPage();
  page.on('pageerror', error => browserErrors.push(error.message));
  await fs.mkdir(screenshots, { recursive: true });
}, 90_000);

afterAll(async () => {
  await browser?.close();
  await vite?.close();
  if (apiTargetBefore === undefined) delete process.env.API_TARGET;
  else process.env.API_TARGET = apiTargetBefore;
  await h?.close();
});

describe('MariaDB-backed storefront admin acceptance', () => {
  it('edits brand/header and homepage sections, persists media, publishes, and restores a revision', async () => {
    const publicCustomizationResponse = await page.request.get(`${baseUrl}/api/storefront/customization`);
    expect(publicCustomizationResponse.status()).toBe(200);
    expect(publicCustomizationResponse.headers()['cache-control']).toContain('no-store');
    await expect(publicCustomizationResponse.json()).resolves.toMatchObject({ customization: { schemaVersion: 1 } });
    await page.goto(`${baseUrl}/admin/customization`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'تخصيص الواجهة' }).waitFor();
    const draftPreview = page.frameLocator('iframe[title="معاينة واجهة المتجر حسب مقاس الشاشة"]');
    await draftPreview.locator('.customization-preview-storefront').waitFor();
    await captureResponsiveEvidence(page, 'marketplace-admin-customization');
    await page.getByLabel('الاسم التجاري').fill('سوق الاختبار المرئي');
    await page.locator('.customization-brand-asset').first().locator('input[type="file"]').setInputFiles({ name: 'brand-logo.png', mimeType: 'image/png', buffer: browserPngBytes });
    await expect(page.locator('.brand-asset-preview').first().locator('img')).toBeVisible();
    await expect(page.getByLabel('أيقونة المتجر')).toBeEnabled();
    await page.getByLabel('أيقونة المتجر').setInputFiles({ name: 'brand-icon.png', mimeType: 'image/png', buffer: browserPngBytes });
    await expect(page.locator('.brand-asset-preview.is-icon img')).toBeVisible();
    await page.getByLabel('موضع الهيدر').selectOption('sticky');
    await page.getByLabel('نمط الهيدر').selectOption('transparent');
    await expect(draftPreview.locator('.site-header')).toHaveCSS('position', 'sticky');
    await page.getByLabel(/ارتفاع الشعار/).fill('68');
    await expect(draftPreview.locator('.site-header .brand-logo')).toHaveCSS('height', '68px');
    await page.getByLabel('نمط الهيدر').selectOption('glass');
    await expect(draftPreview.locator('.site-header')).toHaveCSS('backdrop-filter', 'blur(12px)');
    await page.getByLabel(/شفافية قبل التمرير/).fill('92');
    await page.getByLabel('لون بعد التمرير').fill('#183f33');
    await page.getByLabel('لون النص بعد التمرير').selectOption('light');
    await page.getByLabel('اللون الرئيسي', { exact: true }).fill('#165b47');
    await page.getByLabel('استدارة البطاقات').selectOption('20px');
    await page.getByLabel('الخط').selectOption('noto-sans-arabic');
    await page.getByLabel('المسافة بين العناصر').selectOption('20px');
    await page.getByLabel('عرض محتوى الصفحة').selectOption('1320px');
    await page.getByLabel('عدد التصنيفات الرئيسية في القائمة').selectOption('6');
    await page.getByLabel('إظهار رابط المتاجر').uncheck();
    await page.getByLabel('وصف السوق').fill('سوق متنوع بخيارات تجارية مصممة لكل مجال.');
    await page.getByRole('button', { name: 'إضافة رابط داخلي' }).click();
    await page.getByLabel('عنوان الرابط', { exact: true }).fill('اكتشف الكتالوج');
    await page.getByLabel('مسار داخلي', { exact: true }).fill('/products');
    await page.getByLabel('قالب الرسالة الموحد').fill('تحية: {{productTitle}} | {{storeName}} | {{variant}} | {{note}} | {{productUrl}}');
    await expect(draftPreview.locator('.customization-preview-storefront')).toHaveCSS('--brand', '#165b47');
    await expect(draftPreview.locator('.customization-preview-storefront')).toHaveCSS('--radius-md', '20px');
    await expect(draftPreview.locator('.site-footer .footer-brand p')).toHaveText('سوق متنوع بخيارات تجارية مصممة لكل مجال.');
    await expect(draftPreview.getByRole('navigation', { name: 'روابط إضافية' }).getByRole('link', { name: 'اكتشف الكتالوج' })).toHaveAttribute('href', '/products');

    await page.getByRole('button', { name: 'واجهة رئيسية', exact: true }).click();
    const hero = page.locator('.customization-section-item').last();
    await hero.getByRole('textbox', { name: 'العنوان', exact: true }).fill('واجهة السوق الحقيقية');
    await hero.locator('label').filter({ hasText: 'النص' }).locator('textarea').fill('اكتشف منتجات المتاجر القريبة منك.');
    await hero.locator('input[type="file"]').setInputFiles({ name: 'hero-proof.png', mimeType: 'image/png', buffer: browserPngBytes });
    await expect(hero.locator('.customization-hero-media-row')).toHaveCount(1);
    await expect(hero.locator('input[type="file"]')).toBeEnabled();
    await hero.locator('input[type="file"]').setInputFiles({ name: 'hero-proof.mp4', mimeType: 'video/mp4', buffer: videoBytes() });
    await expect(hero.locator('.customization-hero-media-row')).toHaveCount(2);
    await hero.locator('.customization-hero-media-row').nth(1).getByLabel('صورة Poster للفيديو (اختيارية)').setInputFiles({ name: 'hero-poster.png', mimeType: 'image/png', buffer: browserPngBytes });
    await draftPreview.getByRole('button', { name: 'الوسيط التالي' }).click();
    await expect(draftPreview.locator('.custom-home-hero video')).toHaveAttribute('poster', /\/uploads\/storefront\//);
    await hero.locator('.customization-settings-grid input[type="range"]').nth(2).fill('420');
    await hero.locator('.customization-settings-grid input[type="range"]').nth(3).fill('65');
    await hero.locator('.customization-settings-grid input[type="range"]').nth(5).fill('55');
    await hero.locator('.customization-settings-grid input[type="range"]').nth(6).fill('64');
    await expect(draftPreview.locator('.custom-home-hero')).toHaveCSS('min-height', '420px');
    await hero.locator('label').filter({ hasText: 'نمط عرض الهيرو' }).locator('select').selectOption('carousel');

    await page.getByRole('button', { name: 'إعلان', exact: true }).click();
    const campaign = page.locator('.customization-section-item').last();
    await campaign.locator('label').filter({ hasText: 'العنوان' }).locator('input').fill('حملة مجدولة للاختبار');
    await campaign.locator('label').filter({ hasText: 'النص' }).locator('textarea').fill('تظهر الحملة ضمن المعاينة عندما تكون مجدولة.');
    await campaign.locator('input[type="datetime-local"]').nth(0).fill('2099-01-01T00:00');
    await campaign.locator('input[type="datetime-local"]').nth(1).fill('2099-01-02T00:00');
    await expect(draftPreview.locator('.customization-preview-storefront .preview-campaign-status')).toContainText('مجدولة لوقت لاحق');

    await page.getByRole('button', { name: 'شريط إعلاني متحرك', exact: true }).click();
    const ticker = page.locator('.customization-section-item').last();
    await ticker.locator('label').filter({ hasText: 'العنوان' }).locator('input').fill('تنبيه المتجر');
    await ticker.locator('label').filter({ hasText: 'النص' }).locator('textarea').fill('شحن محلي وخيارات متعددة — اكتشفها الآن');
    await ticker.locator('label').filter({ hasText: 'سرعة الحركة' }).locator('select').selectOption('12');
    await expect(draftPreview.locator('.customization-preview-storefront .custom-announcement-ticker-track')).toHaveCSS('animation-duration', '12s');

    await page.getByRole('button', { name: 'كروسيل تصنيفات', exact: true }).click();
    const categoryCarousel = page.locator('.customization-section-item').last();
    await categoryCarousel.locator('label').filter({ hasText: 'العنوان' }).locator('input').fill('تسوق حسب التصنيف');
    await categoryCarousel.locator('.customization-category-options input[type="checkbox"]').first().check();
    const categoryCarouselSettings = categoryCarousel.locator('.customization-settings-grid select');
    await categoryCarouselSettings.nth(0).selectOption('3');
    await categoryCarouselSettings.nth(1).selectOption('20');
    await categoryCarouselSettings.nth(2).selectOption('15');
    await categoryCarousel.locator('.customization-settings-grid input[type="checkbox"]').check();
    const previewCategoryRail = draftPreview.locator('.customization-preview-storefront .custom-home-content .cinematic-cat-carousel').first();
    await expect.poll(() => previewCategoryRail.evaluate((element) => getComputedStyle(element).getPropertyValue('--cat-items').trim())).toBe('3');
    await expect.poll(() => previewCategoryRail.evaluate((element) => getComputedStyle(element).getPropertyValue('--cat-gap').trim())).toBe('20px');
    await expect(previewCategoryRail.locator('.cinematic-cat-controls')).toHaveCount(0);
    await categoryCarousel.locator('.customization-section-layout-fields select').selectOption('custom');
    await categoryCarousel.locator('.customization-section-layout-fields input[type="range"]').fill('900');
    await page.getByLabel('مقاس معاينة المسودة').selectOption('desktop');
    await expect(draftPreview.locator('.custom-home-block-custom').first()).toHaveCSS('width', '900px');
    await page.getByLabel('مقاس معاينة المسودة').selectOption('mobile');
    const previewMenuButton = draftPreview.getByRole('button', { name: 'فتح القائمة' });
    await previewMenuButton.focus();
    await previewMenuButton.press('Enter');
    await expect(draftPreview.getByRole('navigation', { name: 'التنقل عبر الجوال' })).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(draftPreview.locator('.custom-announcement-ticker-track')).toHaveCSS('animation-name', 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    await page.getByRole('button', { name: 'كروسيل متاجر', exact: true }).click();
    const partnerCarousel = page.locator('.customization-section-item').last();
    await partnerCarousel.locator('label').filter({ hasText: 'العنوان' }).locator('input').fill('متاجرنا الشريكة');
    await page.getByLabel('إظهار أقسام المتاجر المفعّلة في الرئيسية', { exact: true }).check();

    await page.getByRole('button', { name: 'كروسيل منتجات', exact: true }).click();
    const productCarousel = page.locator('.customization-section-item').last();
    await productCarousel.locator('label').filter({ hasText: 'العنوان' }).locator('input').fill('منتجات مختارة');

    await page.getByRole('button', { name: 'كروسيل بنرات', exact: true }).click();
    const bannerCarousel = page.locator('.customization-section-item').last();
    await bannerCarousel.locator('label').filter({ hasText: 'العنوان' }).locator('input').first().fill('حملات المتجر');
    await bannerCarousel.locator('input[type="file"]').setInputFiles({ name: 'banner-proof.png', mimeType: 'image/png', buffer: browserPngBytes });
    await expect(bannerCarousel.locator('.preview-section-image')).toBeVisible();
    await bannerCarousel.locator('label').filter({ hasText: 'العنوان' }).last().locator('input').fill('عرض حقيقي');

    await page.getByRole('button', { name: 'حفظ كمسودة' }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('حُفظت المسودة');
    const draftState = await h.app.inject({ method: 'GET', url: '/api/admin/storefront-customization', headers: { cookie: world.adminCookie } });
    expect(draftState.statusCode).toBe(200);
    const draft = draftState.json().draft;
    expect(draft.brandIdentity).toMatchObject({ businessName: 'سوق الاختبار المرئي', headerPosition: 'sticky', headerOpacity: 92 });
    expect(draft.sections.map((section: { type: string }) => section.type)).toEqual(expect.arrayContaining(['hero', 'promo-banner', 'announcement-ticker', 'category-carousel', 'partner-carousel', 'product-carousel', 'banner-carousel']));
    expect(draft.sections.find((section: { type: string; title: string }) => section.type === 'promo-banner' && section.title === 'حملة مجدولة للاختبار')).toMatchObject({ startsAt: expect.any(String), endsAt: expect.any(String) });
    const heroMedia = draft.sections.find((section: { type: string }) => section.type === 'hero').mediaItems as Array<{ path: string; type: string }>;
    expect(heroMedia.map((item) => item.type)).toEqual(['image', 'video']);
    for (const media of [draft.brandIdentity.logoPath, draft.brandIdentity.iconPath, ...heroMedia.map((item) => item.path), draft.sections.find((section: { type: string }) => section.type === 'banner-carousel').slides[0].image]) {
      expect((await fs.stat(resolveUploadPath(media.slice(1)))).size).toBeGreaterThan(0);
    }

    await page.getByRole('button', { name: 'حفظ ونشر' }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('نُشرت الإعدادات الجديدة');
    const firstPublished = (await h.app.inject({ method: 'GET', url: '/api/admin/storefront-customization', headers: { cookie: world.adminCookie } })).json();
    const firstRevision = firstPublished.publishedRevision as number;
    expect(firstPublished.published.brandIdentity.businessName).toBe('سوق الاختبار المرئي');
    expect(firstPublished.published.tokens).toMatchObject({ brand: '#165b47', radius: '20px', font: 'noto-sans-arabic', spacing: '20px', contentWidth: '1320px' });
    expect(firstPublished.published.navigation.showStores).toBe(false);
    expect(firstPublished.published.footer).toMatchObject({ tagline: 'سوق متنوع بخيارات تجارية مصممة لكل مجال.', links: [{ label: 'اكتشف الكتالوج', path: '/products' }] });
    expect(firstPublished.published.contact.whatsappTemplate).toContain('{{productTitle}}');

    await page.getByLabel('الاسم التجاري').fill('إصدار لاحق للاختبار');
    await page.getByRole('button', { name: 'حفظ ونشر' }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('نُشرت الإعدادات الجديدة');
    const historicalRevision = page.locator('.customization-history li').filter({ hasText: `الإصدار ${firstRevision}` });
    await expect(historicalRevision).toBeVisible();
    await historicalRevision.getByRole('button', { name: 'استعادة كمسودة' }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('استُعيد الإصدار كمسودة');
    const restored = (await h.app.inject({ method: 'GET', url: '/api/admin/storefront-customization', headers: { cookie: world.adminCookie } })).json();
    expect(restored.draft.brandIdentity.businessName).toBe('سوق الاختبار المرئي');
    expect(restored.published.brandIdentity.businessName).toBe('إصدار لاحق للاختبار');
    expect(restored.draft.sections.find((section: { type: string; title: string }) => section.type === 'promo-banner' && section.title === 'حملة مجدولة للاختبار')).toMatchObject({ startsAt: expect.any(String), endsAt: expect.any(String) });

    await page.getByRole('button', { name: 'حفظ ونشر' }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('نُشرت الإعدادات الجديدة');
    const finalPublished = (await h.app.inject({ method: 'GET', url: '/api/admin/storefront-customization', headers: { cookie: world.adminCookie } })).json();
    const scheduledCampaign = finalPublished.published.sections.find((section: { type: string; title: string }) => section.type === 'promo-banner' && section.title === 'حملة مجدولة للاختبار');
    expect(Date.parse(scheduledCampaign.startsAt)).toBeGreaterThan(Date.now());
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await expect(page.locator('.site-header .brand-name')).toHaveText('سوق الاختبار المرئي');
    await expect(page.locator('.site-header .brand-logo')).toBeVisible();
    await expect(page.locator('.site-header')).toHaveCSS('position', 'sticky');
    await expect(page.getByRole('heading', { name: 'واجهة السوق الحقيقية' })).toBeVisible();
    await expect(page.locator('.site-header a[href="/stores"]')).toHaveCount(0);
    await expect(page.locator('.site-footer .footer-brand p')).toHaveText('سوق متنوع بخيارات تجارية مصممة لكل مجال.');
    await expect(page.getByRole('link', { name: 'اكتشف الكتالوج' })).toHaveAttribute('href', '/products');
    await expect(page.locator('.app-frame')).toHaveCSS('--brand', '#165b47');
    await expect(page.locator('.custom-home-hero .custom-hero-slide.is-active .custom-hero-media-content')).toBeVisible();
    await page.getByRole('button', { name: 'الوسيط التالي' }).click();
    await expect(page.locator('.custom-home-hero .custom-hero-slide.is-active video')).toBeVisible();
    await expect(page.locator('.custom-home-hero video')).toHaveAttribute('src', /\.mp4$/);
    await page.getByRole('button', { name: 'الوسيط السابق' }).click();
    await expect(page.locator('.custom-home-hero img')).toBeVisible();
    await expect(page.getByLabel('إعلان متحرك')).toContainText('شحن محلي وخيارات متعددة');
    await expect(page.getByRole('region', { name: 'تسوق حسب التصنيف', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'متاجرنا الشريكة' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'منتجات مختارة' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'حملات المتجر' })).toBeVisible();
    await expect(page.getByText('حملة مجدولة للاختبار')).toHaveCount(0);
    await expect(page.locator('.site-top-ticker-slot .custom-announcement-ticker-track')).toHaveCSS('animation-duration', '12s');
    const liveCategoryRail = page.locator('.custom-home-content .cinematic-cat-carousel').first();
    await expect.poll(() => liveCategoryRail.evaluate((element) => getComputedStyle(element).getPropertyValue('--cat-items').trim())).toBe('3');
    await expect.poll(() => liveCategoryRail.evaluate((element) => getComputedStyle(element).getPropertyValue('--cat-gap').trim())).toBe('20px');
    await expect(page.locator('.category-menu')).toHaveClass(/has-mega-menu/);
    await page.getByRole('button', { name: 'فتح القائمة' }).click();
    await expect(page.locator('.mobile-dropdown-drawer .mega-mobile-explorer')).toBeVisible();
    await expect(page.locator('.mobile-dropdown-drawer a[href="/stores"]')).toHaveCount(0);

    await page.screenshot({ path: path.join(screenshots, 'marketplace-home-customization-mobile.png'), fullPage: true });
    const headerBg = await page.locator('.site-header').evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(headerBg).toContain('0.92');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('.site-header')).toHaveClass(/is-scrolled/);
    await page.screenshot({ path: path.join(screenshots, 'marketplace-home-customization-scrolled.png'), fullPage: true });
    await captureResponsiveEvidence(page, 'marketplace-home-customization');
    expect(browserErrors).toEqual([]);
  }, 120_000);

  it('creates simple shared options and variable combinations in the admin UI, uploads linked media, filters, searches and confirms WhatsApp selections', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/admin/attributes`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1, name: 'السمات والعينات' }).waitFor();
    await page.getByLabel('الاسم', { exact: true }).fill('خامة الواجهة');
    await page.getByLabel('المعرّف اللاتيني').fill('browser-fabric');
    for (const value of ['قطن', 'كتان']) {
      await page.getByPlaceholder('اسم القيمة الجديدة (مثال: زمردي، مقاس 60، صوف)').fill(value);
      await page.getByRole('button', { name: '+ إضافة قيمة', exact: true }).click();
    }
    await page.getByLabel('طريقة العرض').selectOption('image');
    await page.getByLabel('حجم العينة').selectOption('large');
    await page.getByLabel('إظهار في فلاتر التصفح').check();
    await page.getByLabel('استخدامها في تركيبات المتغيرات').check();
    await page.locator('.admin-resource-form fieldset').last().getByLabel(categoryName).check();
    await page.getByRole('button', { name: 'إضافة سمة', exact: true }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('تم حفظ سمة بنجاح');
    const fabricRow = page.locator('.admin-attr-table tbody tr').filter({ hasText: 'خامة الواجهة' });
    await fabricRow.getByRole('button', { name: 'تعديل وإدارة القيم' }).click();
    await page.locator('.admin-attr-value-row').first().locator('input[type="file"]').setInputFiles({ name: 'fabric-cotton.png', mimeType: 'image/png', buffer: browserPngBytes });
    await expect(page.locator('p.success[role="status"]')).toContainText('تم رفع الصورة وربطها بنجاح');
    const attributes = (await h.app.inject({ method: 'GET', url: '/api/admin/attributes', headers: { cookie: world.adminCookie } })).json().attributes;
    const fabric = attributes.find((attribute: { slug: string }) => attribute.slug === 'browser-fabric');
    expect(fabric).toMatchObject({ displayType: 'image', swatchSize: 'large', useInFilters: true, useInVariants: true, categoryIds: [world.categoryId] });
    expect(fabric.optionMetadata['قطن'].imagePath).toMatch(/^uploads\/attributes\//);
    expect((await fs.stat(resolveUploadPath(fabric.optionMetadata['قطن'].imagePath))).size).toBeGreaterThan(0);

    await page.goto(`${baseUrl}/admin/products`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1, name: 'المنتجات', exact: true }).waitFor();
    await page.getByRole('button', { name: 'منتج جديد' }).click();
    await page.getByRole('textbox', { name: 'اسم المنتج', exact: true }).fill('قميص واجهة متصفح');
    await page.getByLabel('الرابط اللاتيني (اختياري)').fill('browser-ui-simple-shirt');
    await page.getByLabel('متجر مؤهّل للنشر').selectOption(storeId);
    await page.locator('.admin-product-form').getByLabel('التصنيف').selectOption(world.categoryId);
    await page.locator('.admin-product-form').getByLabel('العلامة التجارية').selectOption(brandId);
    await page.getByRole('tab', { name: 'المتغيرات والسمات' }).click();
    const colorOptions = page.locator('.admin-attribute-values').filter({ hasText: 'اللون' });
    const sizeOptions = page.locator('.admin-attribute-values').filter({ hasText: 'المقاس' });
    await colorOptions.getByLabel('أحمر').check();
    await colorOptions.getByLabel('أزرق').check();
    await sizeOptions.getByLabel('S').check();
    await sizeOptions.getByLabel('M').check();
    const simpleRow = page.locator('.admin-variant-row').first();
    await simpleRow.locator('label').filter({ hasText: 'رمز SKU' }).locator('input').fill('BROWSER-UI-SIMPLE');
    await simpleRow.locator('label').filter({ hasText: 'السعر' }).locator('input').fill('79.00');
    await simpleRow.locator('label').filter({ hasText: 'المخزون الأولي' }).locator('input').fill('12');
    await page.getByRole('button', { name: 'حفظ المنتج' }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('تم حفظ بيانات المنتج');
    await page.getByRole('button', { name: 'نشر', exact: true }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('تم نشر المنتج');
    await page.getByRole('tab', { name: 'الصور' }).click();
    await page.getByLabel(/ربط الصورة باللون/).selectOption('أحمر');
    await page.locator('.media-upload-zone input[type="file"]').setInputFiles({ name: 'simple-red.png', mimeType: 'image/png', buffer: browserPngBytes });
    await Promise.race([
      page.locator('.admin-media-grid figure').first().waitFor({ state: 'visible' }),
      page.locator('p.error[role="alert"]').waitFor({ state: 'visible' }),
    ]);
    await expect(page.locator('p.error[role="alert"]')).toHaveCount(0);
    await expect(page.locator('.admin-media-grid figure')).toHaveCount(1);
    await page.getByLabel(/ربط الصورة باللون/).selectOption('أزرق');
    await page.locator('.media-upload-zone input[type="file"]').setInputFiles({ name: 'simple-blue.png', mimeType: 'image/png', buffer: browserPngBytes });
    await expect(page.locator('.admin-media-grid figure')).toHaveCount(2);
    const simple = (await h.app.inject({ method: 'GET', url: '/api/admin/products?editorialStatus=published', headers: { cookie: world.adminCookie } })).json().products.find((product: { slug: string }) => product.slug === 'browser-ui-simple-shirt');
    expect(simple.productType).toBe('simple');
    const simpleDetail = (await h.app.inject({ method: 'GET', url: `/api/admin/products/${simple.id}`, headers: { cookie: world.adminCookie } })).json().product;
    expect(simpleDetail.attributeValues).toHaveLength(4);
    expect(simpleDetail.images.map((image: { colorValue: string | null }) => image.colorValue)).toEqual(['أحمر', 'أزرق']);
    await page.goto(`${baseUrl}/products/browser-ui-simple-shirt`, { waitUntil: 'networkidle' });
    const simpleColor = page.locator('.pdp-configurator .pdp-color-btn');
    await expect(simpleColor).toHaveCount(2);
    await simpleColor.filter({ hasText: 'أزرق' }).click();
    await expect(simpleColor.filter({ hasText: 'أزرق' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.pdp-stage-media')).toHaveAttribute('src', new RegExp(simpleDetail.images[1].path));
    await page.locator('.pdp-configurator').getByRole('button', { name: 'M', exact: true }).click();
    await expect(page.locator('.pdp-configurator').getByRole('button', { name: 'M', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'استفسر عبر واتساب' }).click();
    const simpleWhatsApp = await page.locator('dialog a.button').getAttribute('href');
    expect(decodeURIComponent(simpleWhatsApp!.split('text=')[1]!)).toContain('أزرق');
    expect(decodeURIComponent(simpleWhatsApp!.split('text=')[1]!)).toContain('M');

    await page.goto(`${baseUrl}/admin/products`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1, name: 'المنتجات', exact: true }).waitFor();
    await page.getByRole('button', { name: 'منتج جديد' }).click();
    await page.getByRole('textbox', { name: 'اسم المنتج', exact: true }).fill('Browser UI Variable Coat');
    await page.getByLabel('الرابط اللاتيني (اختياري)').fill('browser-ui-variable-coat');
    await page.getByLabel('متجر مؤهّل للنشر').selectOption(storeId);
    await page.locator('.admin-product-form').getByLabel('التصنيف').selectOption(world.categoryId);
    await page.locator('.admin-product-form').getByLabel('العلامة التجارية').selectOption(brandId);
    await page.getByLabel('الوصف').fill('وصف مفصل للمعطف مع معلومات الخامة والعناية به.\nيظهر هذا النص داخل صندوق واضح على الجوال وسطح المكتب.');
    await page.getByRole('tab', { name: 'المتغيرات والسمات' }).click();
    const variableColors = page.locator('.admin-attribute-values').filter({ hasText: 'اللون' });
    const variableSizes = page.locator('.admin-attribute-values').filter({ hasText: 'المقاس' });
    await variableColors.getByLabel('أحمر').check();
    await variableColors.getByLabel('أزرق').check();
    await variableSizes.getByLabel('S').check();
    await variableSizes.getByLabel('M').check();
    await page.getByRole('radio', { name: 'متغير (خياران أو أكثر)' }).check();
    await page.getByRole('button', { name: 'توليد التركيبات من السمات' }).click();
    await expect(page.locator('.admin-variant-row')).toHaveCount(4);
    await page.getByLabel('تعديل جماعي للسعر (SAR)').fill('129.50');
    await page.getByLabel('تعديل جماعي للمخزون').fill('8');
    await page.getByRole('button', { name: 'تطبيق على جميع التركيبات' }).click();
    let excludedCombination: ReturnType<typeof page.locator> | undefined;
    for (let index = 0; index < await page.locator('.admin-variant-row').count(); index += 1) {
      const candidate = page.locator('.admin-variant-row').nth(index);
      const values = await candidate.locator('select').evaluateAll((selects) => selects.map((select) => (select as HTMLSelectElement).value));
      if (values.includes('أحمر') && values.includes('M')) excludedCombination = candidate;
    }
    expect(excludedCombination).toBeDefined();
    await excludedCombination!.getByRole('button', { name: 'حذف المتغير' }).click();
    await expect(page.locator('.admin-variant-row')).toHaveCount(3);
    await page.getByRole('button', { name: 'حفظ المنتج' }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('تم حفظ بيانات المنتج');
    await page.getByRole('button', { name: 'نشر', exact: true }).click();
    await expect(page.locator('p.success[role="status"]')).toContainText('تم نشر المنتج');
    await page.getByRole('tab', { name: 'الصور' }).click();
    const variantImageSelector = page.getByLabel(/ربط الصورة بتركيبة محددة/);
    const firstVariantId = await variantImageSelector.locator('option').evaluateAll((options) => (options as HTMLOptionElement[]).find((option) => option.textContent?.includes('أحمر') && option.textContent.includes('S'))?.value);
    expect(firstVariantId).toBeTruthy();
    await variantImageSelector.selectOption(firstVariantId!);
    await page.locator('.media-upload-zone input[type="file"]').setInputFiles({ name: 'variable-red.png', mimeType: 'image/png', buffer: browserPngBytes });
    await expect(page.locator('.admin-media-grid figure')).toHaveCount(1);
    const secondVariantId = await variantImageSelector.locator('option').evaluateAll((options) => (options as HTMLOptionElement[]).find((option) => option.textContent?.includes('أزرق') && option.textContent.includes('M'))?.value);
    expect(secondVariantId).toBeTruthy();
    await variantImageSelector.selectOption(secondVariantId!);
    await page.locator('.media-upload-zone input[type="file"]').setInputFiles({ name: 'variable-blue.png', mimeType: 'image/png', buffer: browserPngBytes });
    await expect(page.locator('.admin-media-grid figure')).toHaveCount(2);

    const variable = (await h.app.inject({ method: 'GET', url: '/api/admin/products?editorialStatus=published', headers: { cookie: world.adminCookie } })).json().products.find((product: { slug: string }) => product.slug === 'browser-ui-variable-coat');
    expect(variable.productType).toBe('variable');
    expect(variable.variants).toHaveLength(3);
    expect(variable.variants.every((variant: { priceMinor: number; stockOnHand: number }) => variant.priceMinor === 12950 && variant.stockOnHand === 8)).toBe(true);
    const variableDetail = (await h.app.inject({ method: 'GET', url: `/api/admin/products/${variable.id}`, headers: { cookie: world.adminCookie } })).json().product;
    expect(variableDetail.images).toHaveLength(2);
    expect(variableDetail.images.every((image: { variantId: string | null }) => image.variantId !== null)).toBe(true);

    await page.goto(`${baseUrl}/products?category=${encodeURIComponent(categorySlug)}&city=riyadh&brand=browser-brand&color=${encodeURIComponent('أحمر')}&color=${encodeURIComponent('أزرق')}&size=M`, { waitUntil: 'networkidle' });
    await expect(page.locator('.product-card a[href="/products/browser-ui-simple-shirt"]').first()).toBeVisible();
    await expect(page.locator('.product-card a[href="/products/browser-ui-variable-coat"]').first()).toBeVisible();
    await page.getByRole('button', { name: 'بحث في السوق' }).click();
    await page.locator('#site-search').fill('Browser UI Variable Coat');
    await page.locator('#site-search').press('Enter');
    await page.waitForURL(/q=/);
    await expect(page.locator('.product-card a[href="/products/browser-ui-variable-coat"]').first()).toBeVisible();

    await page.goto(`${baseUrl}/products/browser-ui-variable-coat`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Browser UI Variable Coat', level: 1, exact: true })).toBeVisible();
    const blueMediumVariant = variableDetail.variants.find((variant: { color: string; size: string }) => variant.color === 'أزرق' && variant.size === 'M');
    const blueMediumImage = variableDetail.images.find((image: { variantId: string }) => image.variantId === blueMediumVariant.id);
    expect(blueMediumImage).toBeTruthy();
    await page.getByRole('group', { name: 'اللون', exact: true }).getByRole('button', { name: 'أزرق', exact: true }).click();
    await page.getByRole('group', { name: 'المقاس', exact: true }).getByRole('button', { name: 'M', exact: true }).click();
    await expect(page.getByRole('group', { name: 'اللون', exact: true }).getByRole('button', { name: 'أزرق', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.pdp-sku-code')).toHaveText('SKU: '+blueMediumVariant.sku);
    await expect(page.locator('.pdp-price-bar')).toContainText('129');
    await expect(page.locator('.pdp-price-bar')).toContainText('متوفر');
    await expect(page.locator('.pdp-stage-media')).toHaveAttribute('src', new RegExp(blueMediumImage.path));
    await page.getByRole('button', { name: 'استفسر عبر واتساب' }).click();
    const whatsappHref = await page.locator('dialog a.button').getAttribute('href');
    expect(whatsappHref).toContain('wa.me');
    const whatsappMessage = decodeURIComponent(whatsappHref!.split('text=')[1]!);
    expect(whatsappMessage).toContain('browser-ui-variable-coat');
    expect(whatsappMessage).toContain(blueMediumVariant.sku);
    expect(whatsappMessage).toContain('أزرق'); expect(whatsappMessage).toContain('M');
    await page.getByRole('button', { name: 'إغلاق نافذة الاستفسار' }).click();
    await expect(page.locator('.pdp-description-panel')).toContainText('معلومات الخامة والعناية به');
    const mobileDescriptionWidth = await page.locator('.pdp-description-panel').evaluate((element) => element.getBoundingClientRect().width);
    expect(mobileDescriptionWidth).toBeLessThanOrEqual(390);
    await page.screenshot({ path: path.join(screenshots, 'marketplace-variable-product-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: path.join(screenshots, 'marketplace-variable-product-desktop.png'), fullPage: true });
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await expect(page.locator('.home-content .product-card a[href="/products/browser-ui-variable-coat"]').first()).toBeVisible();
    await captureResponsiveEvidence(page, 'marketplace-home-with-catalog');

    await page.goto(`${baseUrl}/admin/customization`, { waitUntil: 'networkidle' });
    const adminCustomizationResponse = await page.request.get(`${baseUrl}/api/admin/storefront-customization`);
    expect(adminCustomizationResponse.status()).toBe(200);
    const reloadedCustomization = await adminCustomizationResponse.json();
    expect(reloadedCustomization.publishedRevision).toBeGreaterThan(0);
    expect(reloadedCustomization.published.sections.some((section: { type: string; title: string }) => section.type === 'promo-banner' && section.title === 'حملة مجدولة للاختبار')).toBe(true);
    await expect(page.locator('.customization-version')).toContainText('منشور');
    const previewFrame = page.frameLocator('iframe[title="معاينة واجهة المتجر حسب مقاس الشاشة"]');
    await expect(previewFrame.locator('.customization-preview-storefront[data-preview-mode="draft"]')).toBeVisible();
    await expect(previewFrame.locator('.customization-preview-storefront .product-card a[href="/products/browser-ui-variable-coat"]').first()).toBeVisible();
    await expect(previewFrame.locator('.customization-preview-storefront .custom-home-promo').filter({ hasText: 'حملة مجدولة للاختبار' })).toBeVisible();
    await expect(previewFrame.locator('.customization-preview-storefront .preview-campaign-status')).toContainText('مجدولة لوقت لاحق');
    const previewViewport = page.getByLabel('مقاس معاينة المسودة');
    await previewViewport.selectOption('desktop');
    await expect(previewFrame.locator('.customization-preview-storefront')).toHaveCSS('width', '1200px');
    await previewViewport.selectOption('mobile');
    await expect(previewFrame.locator('.customization-preview-storefront')).toHaveCSS('width', '390px');
    const savedCategoryRail = previewFrame.locator('.customization-preview-storefront .cinematic-cat-carousel').first();
    await expect.poll(() => savedCategoryRail.evaluate((element) => getComputedStyle(element).getPropertyValue('--cat-items').trim())).toBe('3');
    await expect.poll(() => savedCategoryRail.evaluate((element) => getComputedStyle(element).getPropertyValue('--cat-gap').trim())).toBe('20px');
    await previewFrame.locator('.customization-preview-storefront').screenshot({ path: path.join(screenshots, 'marketplace-draft-preview-mobile.png'), animations: 'disabled' });

    const persistedRows = (await h.app.inject({ method: 'GET', url: `/api/products/${variable.slug}` })).json();
    expect(persistedRows.variants).toHaveLength(3);
    expect(persistedRows.variants.some((variant: { sku: string; color: string; size: string }) => variant.color === 'أحمر' && variant.size === 'M')).toBe(false);
    expect(persistedRows.images).toHaveLength(2);
    expect(colorAttributeId).toBeTruthy(); expect(sizeAttributeId).toBeTruthy();

    const productImagePaths = persistedRows.images.map((image: { path: string }) => image.path);
    await h.close();
    h = await createHarness();
    await h.app.listen({ host: '127.0.0.1', port: apiPort });
    const productAfterRestart = await h.app.inject({ method: 'GET', url: `/api/products/${variable.slug}` });
    expect(productAfterRestart.statusCode).toBe(200);
    expect(productAfterRestart.json().variants).toHaveLength(3);
    expect(productAfterRestart.json().images).toHaveLength(2);
    const customizationAfterRestart = (await h.app.inject({ method: 'GET', url: '/api/admin/storefront-customization', headers: { cookie: world.adminCookie } })).json();
    expect(customizationAfterRestart.published.brandIdentity.businessName).toBe('سوق الاختبار المرئي');
    const publicCustomizationAfterRestart = await h.app.inject({ method: 'GET', url: '/api/storefront/customization' });
    expect(publicCustomizationAfterRestart.statusCode).toBe(200);
    expect(publicCustomizationAfterRestart.json().customization.brandIdentity.businessName).toBe('سوق الاختبار المرئي');
    expect(publicCustomizationAfterRestart.json().publishedRevision).toBe(customizationAfterRestart.publishedRevision);
    const customizationMediaPaths = [
      customizationAfterRestart.published.brandIdentity.logoPath,
      customizationAfterRestart.published.brandIdentity.iconPath,
      ...customizationAfterRestart.published.sections.flatMap((section: { mediaItems?: Array<{ path: string }>; slides?: Array<{ image: string }> }) => [
        ...(section.mediaItems ?? []).map((item) => item.path),
        ...(section.slides ?? []).map((slide) => slide.image),
      ]),
    ].filter((mediaPath: string | null): mediaPath is string => Boolean(mediaPath));
    for (const mediaPath of [...productImagePaths, ...customizationMediaPaths]) {
      expect((await fs.stat(resolveUploadPath(mediaPath.startsWith('/') ? mediaPath.slice(1) : mediaPath))).size).toBeGreaterThan(0);
    }
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await expect(page.locator('.site-header .brand-name')).toHaveText('سوق الاختبار المرئي');
    await expect(page.getByRole('heading', { name: 'واجهة السوق الحقيقية' })).toBeVisible();
    const nameBox = await page.locator('.site-header .brand-name').boundingBox();
    const searchBox = await page.locator('.site-header .glass-search-toggle').boundingBox();
    expect(nameBox!.x, 'long persisted brand name must clear the search control').toBeGreaterThanOrEqual(searchBox!.x + searchBox!.width);
    await page.getByRole('button', { name: 'الوسيط التالي' }).click();
    await expect(page.locator('.custom-home-hero video')).toHaveAttribute('src', new RegExp('/uploads/storefront/.+\\.mp4$'));
    await page.screenshot({ path: path.join(screenshots, 'marketplace-customization-after-server-restart.png'), fullPage: true });
    expect(browserErrors).toEqual([]);
  }, 120_000);
});
