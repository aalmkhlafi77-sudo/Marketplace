import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { bootstrapCatalogWorld, enableVendor, PNG_BYTES, type World } from '../support/fixtures.js';
import { createHarness, type Harness } from '../support/harness.js';

let h: Harness;
let world: World;
let browser: Browser;
let adminContext: BrowserContext;
let sellerContext: BrowserContext;
let adminPage: Page;
let sellerPage: Page;
let vite: ViteDevServer;
let baseUrl = '';
let apiTargetBefore: string | undefined;
let docsRoot = '';
let prevDocsRoot: string | undefined;

async function attachCookies(context: BrowserContext, cookie: string) {
  await context.addCookies(
    cookie.split(';').map((part) => {
      const [name, ...values] = part.trim().split('=');
      return { name: name!, value: values.join('='), url: baseUrl, sameSite: 'Lax' as const };
    }),
  );
}

describe('M08 Subscriptions, Payments Ledger, Customization & Reports Browser Acceptance', () => {
  beforeAll(async () => {
    docsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'm08-browser-docs-'));
    prevDocsRoot = process.env.VENDOR_DOCS_PRIVATE_ROOT;
    process.env.VENDOR_DOCS_PRIVATE_ROOT = docsRoot;

    h = await createHarness();
    await h.reset();
    world = await bootstrapCatalogWorld(h, {
      availabilityMode: 'quantity',
      commerceMode: 'direct_contact',
      revenueMode: 'subscription',
      shippingEnabled: false,
      paymentMethods: [],
      commissionBps: null,
    });

    const apiAddress = await h.app.listen({ host: '127.0.0.1', port: 0 });
    const apiOrigin = new URL(apiAddress).origin;
    apiTargetBefore = process.env.API_TARGET;
    process.env.API_TARGET = apiAddress;

    vite = await createServer({
      configFile: path.resolve('vite.config.ts'),
      server: {
        host: '127.0.0.1',
        port: 0,
        strictPort: false,
        proxy: {
          '/api': {
            target: apiAddress,
            changeOrigin: true,
            configure: (proxy) => proxy.on('proxyReq', (request) => request.setHeader('origin', apiOrigin)),
          },
          '/uploads': { target: apiAddress, changeOrigin: true },
        },
      },
      logLevel: 'error',
    });
    await vite.listen();
    const address = vite.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('Vite server address missing');
    baseUrl = `http://127.0.0.1:${address.port}`;

    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    sellerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await attachCookies(adminContext, world.adminCookie);
    adminPage = await adminContext.newPage();
    sellerPage = await sellerContext.newPage();
  }, 90_000);

  afterAll(async () => {
    await browser?.close();
    await vite?.close();
    if (apiTargetBefore === undefined) delete process.env.API_TARGET;
    else process.env.API_TARGET = apiTargetBefore;
    if (prevDocsRoot === undefined) delete process.env.VENDOR_DOCS_PRIVATE_ROOT;
    else process.env.VENDOR_DOCS_PRIVATE_ROOT = prevDocsRoot;
    if (docsRoot) await fs.rm(docsRoot, { recursive: true, force: true });
    await h?.close();
  });

  it('customizes plans with live preview & reload persistence, completes vendor request -> unpaid approval -> confirmed collection -> reports & comparison across viewports', async () => {
    type ConsoleErrorRecord = {
      page: 'admin' | 'seller';
      authenticated: boolean;
      pagePathname: string;
      locationPathname: string;
      text: string;
    };

    let sellerAuthenticated = false;
    const errors: string[] = [];
    const consoleErrorEvents: ConsoleErrorRecord[] = [];
    const expectedAnonAuthResponses: string[] = [];
    const unexpected401Responses: string[] = [];
    const apiTrace: Array<{ page: 'admin' | 'seller'; method: string; path: string; status: number; summary?: string }> = [];
    const screenshotRoot = process.env.RUNNER_TEMP ?? os.tmpdir();

    const safePathname = (rawUrl: string): string => {
      if (!rawUrl) return '';
      try {
        return new URL(rawUrl).pathname;
      } catch {
        return '';
      }
    };

    const isExpectedAnonMeConsoleError = (entry: ConsoleErrorRecord): boolean =>
      entry.page === 'seller' &&
      !entry.authenticated &&
      entry.pagePathname === '/plans' &&
      /Failed to load resource:.*status of 401/i.test(entry.text) &&
      (entry.locationPathname === '/api/auth/me' || entry.locationPathname === '');

    const attachDiagnostics = (pageName: 'admin' | 'seller', page: Page) => {
      page.on('pageerror', (err) => errors.push(`[${pageName}] ${err.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          consoleErrorEvents.push({
            page: pageName,
            authenticated: pageName === 'admin' ? true : sellerAuthenticated,
            pagePathname: safePathname(page.url()),
            locationPathname: safePathname(msg.location().url ?? ''),
            text: msg.text(),
          });
        }
      });
      page.on('response', async (res) => {
        const pathname = safePathname(res.url());
        if (!pathname.startsWith('/api/')) return;
        const pageAuthenticated = pageName === 'admin' ? true : sellerAuthenticated;
        const pagePathname = safePathname(page.url());
        const sessionStatus = res.headers()['x-session-status'] ?? '';

        if (res.status() === 401) {
          const isExpectedAnonSessionCheck =
            pageName === 'seller' &&
            !pageAuthenticated &&
            res.request().method() === 'GET' &&
            pathname === '/api/auth/me' &&
            sessionStatus === 'cookie_missing' &&
            pagePathname === '/plans';
          if (isExpectedAnonSessionCheck) {
            expectedAnonAuthResponses.push(`${res.request().method()} ${pathname} -> 401 (${sessionStatus})`);
          } else {
            unexpected401Responses.push(
              `[${pageName} auth=${String(pageAuthenticated)} page=${pagePathname || 'unknown'}] ${res.request().method()} ${pathname} -> 401 (${sessionStatus || 'none'})`,
            );
          }
        }

        const entry: { page: 'admin' | 'seller'; method: string; path: string; status: number; summary?: string } = {
          page: pageName,
          method: res.request().method(),
          path: pathname,
          status: res.status(),
        };
        if (res.status() >= 400 || pathname.startsWith('/api/admin/subscriptions/requests') || pathname.startsWith('/api/vendor/subscription/requests')) {
          try {
            const text = await res.text();
            entry.summary = text.slice(0, 400);
          } catch {
            // ignore unreadable body after navigation/close
          }
        }
        apiTrace.push(entry);
        if (apiTrace.length > 60) apiTrace.shift();
      });
    };

    attachDiagnostics('admin', adminPage);
    attachDiagnostics('seller', sellerPage);

    let expectedStep = 'initial';
    try {
      expectedStep = 'open /admin/subscriptions';
      await adminPage.goto(`${baseUrl}/admin/subscriptions`, { waitUntil: 'networkidle' });
      await expect(adminPage.getByRole('heading', { name: 'الباقات والاشتراكات' })).toBeVisible();

      // Customize plan visual identity + verify live preview before save
      expectedStep = 'create customized paid plan with live preview';
      await adminPage.getByLabel('اسم الباقة').fill('باقة برو الاختبارية');
      await adminPage.getByLabel('الوصف المختصر للبطاقة (سطر تعريفي سريع)').fill('وصف مختصر يظهر فوراً في المعاينة');
      await adminPage.getByLabel('الوصف التفصيلي للباقة').fill('وصف تفصيلي كامل لباقة الاختبار مع مزايا التوسع.');
      await adminPage.getByLabel(/السعر/).fill('149');
      await adminPage.getByLabel('المدة', { exact: true }).fill('1');
      await adminPage.getByLabel('الحد الأقصى للمنتجات (1 منتج = 1)').fill('10');
      await adminPage.getByLabel('أيام التجربة المجانية (تُمنح مرة واحدة)').fill('7');
      await adminPage.getByRole('button', { name: /تاج \/ احترافي/ }).click();
      await adminPage.getByRole('button', { name: 'اختيار اللون #1D4ED8' }).click();

      const previewPanel = adminPage.getByLabel('معاينة بطاقة الباقة قبل الحفظ');
      await expect(previewPanel.getByText('باقة برو الاختبارية')).toBeVisible();
      await expect(previewPanel.getByText('وصف مختصر يظهر فوراً في المعاينة')).toBeVisible();

      const createPlanRes = adminPage.waitForResponse(
        (res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/admin/subscriptions/plans',
      );
      await adminPage.getByRole('button', { name: 'إنشاء الباقة' }).click();
      expect((await createPlanRes).status()).toBe(201);
      await expect(adminPage.locator('table').getByText('باقة برو الاختبارية', { exact: true })).toBeVisible();

      // Verify visual customization survives full reload
      expectedStep = 'reload admin plans and verify persistence';
      await adminPage.reload({ waitUntil: 'networkidle' });
      await expect(adminPage.locator('table').getByText('وصف مختصر يظهر فوراً في المعاينة').first()).toBeVisible();
      await expect(adminPage.locator('table').getByText('#1D4ED8').first()).toBeVisible();

      // Ensure at least 2 public plans exist on a fresh MariaDB so PlanComparisonTable renders
      expectedStep = 'create second public free plan';
      const secondPlanRes = await h.app.inject({
        method: 'POST',
        url: '/api/admin/subscriptions/plans',
        headers: { cookie: world.adminCookie },
        payload: {
          slug: 'm08-ui-starter',
          name: 'باقة الانطلاق المجانية',
          shortDescription: 'انطلاق مجاني للمتاجر الجديدة',
          icon: 'sparkles',
          accentColor: '#0F766E',
          planKind: 'free',
          priceMinor: 0,
          durationValue: 1,
          durationUnit: 'months',
          trialDays: 0,
          maxProducts: 3,
        },
      });
      expect(secondPlanRes.statusCode).toBe(201);

      // Public /plans shows custom plan + comparison table
      expectedStep = 'verify public /plans and comparison table';
      await sellerPage.goto(`${baseUrl}/plans`, { waitUntil: 'networkidle' });
      await expect(sellerPage.locator('.m08-plans-grid').getByText('باقة برو الاختبارية', { exact: true })).toBeVisible();
      await expect(sellerPage.locator('.m08-plans-grid').getByText('وصف مختصر يظهر فوراً في المعاينة', { exact: true })).toBeVisible();
      await expect(sellerPage.getByRole('heading', { name: 'مقارنة تفصيلية بين الباقات' })).toBeVisible();

      expectedStep = 'enable vendor and open /seller/subscription';
      const seller = await enableVendor(h, world.adminCookie, 'ui', 'm08-ui-store', world.cityId);
      await attachCookies(sellerContext, seller.cookie);
      sellerAuthenticated = true;

      await sellerPage.goto(`${baseUrl}/seller/subscription`, { waitUntil: 'networkidle' });
      await expect(sellerPage.getByRole('heading', { name: 'اشتراكي والباقات والتوثيق' })).toBeVisible();
      await expect(sellerPage.getByRole('heading', { name: 'مقارنة تفصيلية بين الباقات' })).toBeVisible();

      // Submit paid plan request (so unpaid -> paid collection flow is tested E2E)
      expectedStep = 'submit paid subscription request from seller session';
      await sellerPage.getByRole('button', { name: 'طلب الاشتراك' }).first().click();
      const submitReqRes = sellerPage.waitForResponse(
        (res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/vendor/subscription/requests',
      );
      await sellerPage.getByRole('button', { name: 'إرسال الطلب للمراجعة الإدارية' }).click();
      expect((await submitReqRes).status()).toBe(201);
      await expect(sellerPage.getByText(/تم إرسال الطلب رقم/)).toBeVisible();

      expectedStep = 'upload verification document from seller session';
      await sellerPage.getByLabel('ملف الوثيقة').setInputFiles({
        name: 'doc-check.png',
        mimeType: 'image/png',
        buffer: PNG_BYTES,
      });
      const uploadDocRes = sellerPage.waitForResponse(
        (res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/vendor/documents',
      );
      await sellerPage.getByRole('button', { name: 'رفع الوثيقة للتوثيق' }).click();
      expect((await uploadDocRes).status()).toBe(201);
      await expect(sellerPage.getByText('تم رفع الوثيقة بنجاح وتخزينها في المجلد الخاص بانتظار المراجعة.')).toBeVisible();

      // Admin requests tab: refresh on tab switch and approve defaulting paid request to 'unpaid'
      expectedStep = 'open admin requests tab without full reload and see pending request for متجر m08-ui-store';
      const requestsRefreshRes = adminPage.waitForResponse(
        (res) => res.request().method() === 'GET' && new URL(res.url()).pathname === '/api/admin/subscriptions/requests',
      );
      await adminPage.getByRole('button', { name: /مركز الطلبات/ }).click();
      expect((await requestsRefreshRes).status()).toBe(200);
      await expect(adminPage.getByRole('heading', { name: 'مركز طلبات الاشتراك والتجديد' })).toBeVisible();
      const requestRow = adminPage.locator('table tbody tr').filter({ hasText: 'متجر m08-ui-store' }).first();
      await expect(requestRow).toBeVisible();
      await expect(requestRow.getByText('قيد المراجعة')).toBeVisible();

      expectedStep = 'approve pending request as unpaid';
      await requestRow.getByRole('button', { name: 'اعتماد' }).click();
      await expect(adminPage.locator('#req-pay-status')).toHaveValue('unpaid');
      const approveRes = adminPage.waitForResponse(
        (res) => res.request().method() === 'POST' && /\/api\/admin\/subscriptions\/requests\/[^/]+\/approve$/.test(new URL(res.url()).pathname),
      );
      await adminPage.getByRole('button', { name: 'تأكيد الإجراء' }).click();
      expect((await approveRes).status()).toBe(200);
      await expect(adminPage.getByText(/تم اعتماد الطلب/)).toBeVisible();

      // Record confirmed collection via Subscriptions tab with explicit collected amount
      expectedStep = 'open subscriptions tab and record confirmed manual collection';
      const subsRefreshRes = adminPage.waitForResponse(
        (res) => res.request().method() === 'GET' && new URL(res.url()).pathname === '/api/admin/subscriptions',
      );
      await adminPage.getByRole('button', { name: /اشتراكات المتاجر/ }).click();
      expect((await subsRefreshRes).status()).toBe(200);
      const subRow = adminPage.locator('table tbody tr').filter({ hasText: 'متجر m08-ui-store' }).first();
      await expect(subRow).toBeVisible();
      await subRow.getByRole('button', { name: 'تسجيل تحصيل' }).click();
      await adminPage.locator('#sub-pay-amount').fill('149.00');
      await adminPage.locator('#sub-pay-ref').fill('UI-BANK-9001');
      const recordPaymentRes = adminPage.waitForResponse(
        (res) => res.request().method() === 'POST' && /\/api\/admin\/subscriptions\/[^/]+\/payments$/.test(new URL(res.url()).pathname),
      );
      await adminPage.getByRole('button', { name: 'تأكيد وحفظ' }).click();
      expect((await recordPaymentRes).status()).toBe(200);
      await expect(adminPage.getByText(/تم تسجيل الحركة المالية/)).toBeVisible();

      // Reports & financial ledger tab reflects confirmed revenue & server-paginated ledger
      expectedStep = 'verify reports and financial ledger tab';
      const paymentsRefreshRes = adminPage.waitForResponse(
        (res) => res.request().method() === 'GET' && new URL(res.url()).pathname === '/api/admin/subscriptions/payments',
      );
      await adminPage.getByRole('button', { name: /التقارير والمدفوعات/ }).click();
      expect((await paymentsRefreshRes).status()).toBe(200);
      await expect(adminPage.getByRole('heading', { name: 'التقارير المالية وسجل التحصيلات' })).toBeVisible();
      await expect(adminPage.locator('table').getByText('UI-BANK-9001').first()).toBeVisible();

      // Verify uploaded verification document is also visible on Documents tab
      expectedStep = 'verify uploaded verification document on admin documents tab';
      const docsRefreshRes = adminPage.waitForResponse(
        (res) => res.request().method() === 'GET' && new URL(res.url()).pathname === '/api/admin/vendors/documents',
      );
      await adminPage.getByRole('button', { name: /وثائق البائعين/ }).click();
      expect((await docsRefreshRes).status()).toBe(200);
      await expect(adminPage.locator('table tbody tr').filter({ hasText: 'doc-check.png' }).first()).toBeVisible();

      // Seller sees recorded confirmed payment in their payments ledger after reload
      expectedStep = 'reload seller subscription page and verify confirmed payment persistence';
      await sellerPage.reload({ waitUntil: 'networkidle' });
      await expect(sellerPage.getByRole('heading', { name: 'سجل المدفوعات والتحصيل' })).toBeVisible();
      await expect(sellerPage.locator('table').getByText('UI-BANK-9001').first()).toBeVisible();

      // Admin reports & ledger survive full reload
      expectedStep = 'reload admin subscriptions page and verify reports persistence';
      await adminPage.reload({ waitUntil: 'networkidle' });
      await adminPage.getByRole('button', { name: /التقارير والمدفوعات/ }).click();
      await expect(adminPage.locator('table').getByText('UI-BANK-9001').first()).toBeVisible();

      expectedStep = 'verify responsive viewports without horizontal overflow';
      for (const width of [1440, 1280, 768, 390, 360]) {
        await sellerPage.setViewportSize({ width, height: 840 });
        const sellerOverflow = await sellerPage.evaluate(() => document.documentElement.scrollWidth);
        expect(sellerOverflow).toBeLessThanOrEqual(width);

        await adminPage.setViewportSize({ width, height: 900 });
        const adminOverflow = await adminPage.evaluate(() => document.documentElement.scrollWidth);
        expect(adminOverflow).toBeLessThanOrEqual(width);
      }

      const matchedAnonConsoleErrors = consoleErrorEvents.filter(isExpectedAnonMeConsoleError);
      const unexpectedConsoleErrors = consoleErrorEvents
        .filter((entry) => !isExpectedAnonMeConsoleError(entry))
        .map((entry) => `[${entry.page} auth=${String(entry.authenticated)} loc=${entry.locationPathname || 'unknown'}] ${entry.text}`);

      expect(errors).toEqual([]);
      expect(unexpected401Responses).toEqual([]);
      expect(expectedAnonAuthResponses.length).toBeLessThanOrEqual(1);
      expect(matchedAnonConsoleErrors.length).toBeLessThanOrEqual(expectedAnonAuthResponses.length);
      expect(unexpectedConsoleErrors).toEqual([]);
    } catch (cause) {
      await fs.mkdir(screenshotRoot, { recursive: true }).catch(() => {});
      const adminShot = path.join(screenshotRoot, 'marketplace-m08-failure-admin.png');
      const sellerShot = path.join(screenshotRoot, 'marketplace-m08-failure-seller.png');
      await adminPage.screenshot({ path: adminShot, fullPage: true, animations: 'disabled' }).catch(() => {});
      await sellerPage.screenshot({ path: sellerShot, fullPage: true, animations: 'disabled' }).catch(() => {});

      const [adminTitle, sellerTitle, adminTabsText, adminTableText, adminAlertsText, requestsEndpoint] = await Promise.all([
        adminPage.title().catch(() => ''),
        sellerPage.title().catch(() => ''),
        adminPage.locator('.m08-tabs').allInnerTexts().catch(() => []),
        adminPage.locator('.m08-table').allInnerTexts().catch(() => []),
        adminPage.locator('[role="alert"], .m08-alert').allInnerTexts().catch(() => []),
        h.app
          .inject({
            method: 'GET',
            url: '/api/admin/subscriptions/requests?limit=25&offset=0',
            headers: { cookie: world.adminCookie },
          })
          .then((res) => ({
            statusCode: res.statusCode,
            body: (() => {
              try {
                const parsed = res.json() as { total?: number; items?: Array<Record<string, unknown>> };
                return {
                  total: parsed.total,
                  items: (parsed.items ?? []).map((item) => ({
                    refNumber: item.refNumber,
                    storeName: item.storeName,
                    requestType: item.requestType,
                    requestStatus: item.requestStatus,
                    paymentStatus: item.paymentStatus,
                  })),
                };
              } catch {
                return res.body.slice(0, 400);
              }
            })(),
          }))
          .catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })),
      ]);

      console.error('[M08 browser failure diagnostics]', JSON.stringify({
        expectedStep,
        adminUrl: adminPage.url(),
        adminTitle,
        sellerUrl: sellerPage.url(),
        sellerTitle,
        sellerAuthenticated,
        adminTabsText,
        adminAlertsText,
        adminTableText: adminTableText.map((t) => t.slice(0, 600)),
        requestsEndpoint,
        pageErrors: errors,
        expectedAnonAuthResponses,
        unexpected401Responses,
        consoleErrorEvents,
        recentApiTrace: apiTrace.slice(-20),
        screenshots: { adminShot, sellerShot },
      }, null, 2));
      throw cause;
    }
  });

  it('renders and captures the M08 acceptance surfaces at all five approved viewport sizes', async () => {
    const guest = await browser.newPage({ reducedMotion: 'reduce' });
    const evidenceRoot = process.env.RUNNER_TEMP ?? os.tmpdir();
    const errors: string[] = [];
    const observe = (page: Page) => {
      page.on('pageerror', (error) => errors.push(`${page.url()}: ${error.message}`));
      page.on('response', (res) => {
        const url = new URL(res.url());
        if (url.origin !== baseUrl || !url.pathname.startsWith('/api/') || res.status() < 400) return;
        if (page === guest && url.pathname === '/api/auth/me' && res.status() === 401
          && res.headers()['x-session-status'] === 'cookie_missing') return;
        errors.push(`${res.request().method()} ${url.pathname}: ${res.status()}`);
      });
    };
    for (const page of [guest, sellerPage, adminPage]) observe(page);

    const capture = async (page: Page, name: string, width: number, height: number) => {
      expect(await page.locator('html').evaluate(root => getComputedStyle(root).direction)).toBe('rtl');
      await expect.poll(() => page.locator('html').evaluate(root => root.scrollWidth - root.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: path.join(evidenceRoot, `marketplace-m08-${width}x${height}-${name}.png`), animations: 'disabled' });
    };

    try {
      for (const [width, height] of [[1440, 900], [1280, 800], [768, 1024], [390, 844], [360, 800]] as const) {
        for (const page of [guest, sellerPage, adminPage]) await page.setViewportSize({ width, height });

        await guest.goto(`${baseUrl}/`);
        await expect(guest.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible();
        await capture(guest, 'home', width, height);
        await guest.goto(`${baseUrl}/plans`);
        await expect(guest.getByRole('heading', { name: 'باقة برو الاختبارية', exact: true })).toBeVisible();
        await capture(guest, 'plans', width, height);
        const comparison = guest.getByRole('heading', { name: 'مقارنة تفصيلية بين الباقات' });
        await comparison.evaluate(node => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
        await expect(guest.locator('.m08-compare-table')).toBeVisible();
        if (width <= 390) {
          const scrollRegion = guest.getByRole('region', { name: 'جدول مقارنة الباقات' });
          await scrollRegion.press('ArrowLeft');
          await expect.poll(() => scrollRegion.evaluate(node => Math.abs(node.scrollLeft))).toBeGreaterThan(0);
          await scrollRegion.evaluate(node => node.scrollTo(0, 0));
        }
        await capture(guest, 'comparison', width, height);
        await guest.goto(`${baseUrl}/register/vendor`);
        await expect(guest.getByRole('heading', { name: 'بيانات الحساب' })).toBeVisible();
        await guest.keyboard.press('Tab');
        await expect(guest.locator(':focus')).toBeVisible();
        await capture(guest, 'vendor-registration', width, height);

        await sellerPage.goto(`${baseUrl}/seller`);
        await expect(sellerPage.getByRole('heading', { name: 'لوحة البائع', exact: true })).toBeVisible();
        await capture(sellerPage, 'seller-dashboard', width, height);
        await sellerPage.goto(`${baseUrl}/seller/subscription`);
        await expect(sellerPage.getByRole('heading', { name: 'اشتراكي والباقات والتوثيق' })).toBeVisible();
        await capture(sellerPage, 'seller-subscription', width, height);

        await adminPage.goto(`${baseUrl}/admin/subscriptions`);
        await expect(adminPage.getByRole('heading', { name: 'الباقات المعرّفة' })).toBeVisible();
        await capture(adminPage, 'admin-plans', width, height);
        const tabs = [
          ['admin-requests', /مركز الطلبات/, 'مركز طلبات الاشتراك والتجديد'],
          ['admin-subscriptions', /اشتراكات المتاجر/, 'قائمة اشتراكات المتاجر'],
          ['admin-reports', /التقارير والمدفوعات/, 'التقارير المالية وسجل التحصيلات'],
          ['admin-documents', /وثائق البائعين/, null],
          ['admin-registration', /إعدادات التسجيل/, 'إعدادات تسجيل البائعين والتوثيق'],
          ['admin-notifications', /التنبيهات والتدقيق/, 'إعدادات تنبيهات الاشتراكات'],
        ] as const;
        for (const [name, tab, heading] of tabs) {
          const button = adminPage.getByRole('button', { name: tab });
          await button.focus();
          await button.press('Enter');
          const panel = heading ? adminPage.getByRole('heading', { name: heading }) : adminPage.getByLabel('بحث بالمتجر أو الوثيقة');
          await expect(panel).toBeVisible();
          if (width <= 390) await panel.evaluate(node => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
          await capture(adminPage, name, width, height);
        }
      }
      expect(errors).toEqual([]);
    } finally {
      await guest.close();
    }
  }, 240_000);
});
