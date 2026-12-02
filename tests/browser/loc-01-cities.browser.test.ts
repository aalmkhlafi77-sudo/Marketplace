import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, type World } from '../support/fixtures.js';

let h: Harness, world: World, browser: Browser, vite: ViteDevServer, admin: Page, seller: Page;
let baseUrl = '';
const errors: string[] = [];
const sizes = [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [768, 1024], [390, 844], [360, 800]] as const;
const evidence = path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), 'loc-01');
beforeAll(async () => {
  h = await createHarness(); await h.reset(); world = await bootstrapCatalogWorld(h);
  const apiAddress = await h.app.listen({ host: '127.0.0.1', port: 0 });
  const origin = new URL(apiAddress).origin;
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), server: {
    host: '127.0.0.1', port: 0, strictPort: false,
    proxy: { '/api': { target: apiAddress, changeOrigin: true, configure: (proxy) => proxy.on('proxyReq', (request) => request.setHeader('origin', origin)) }, '/uploads': { target: apiAddress, changeOrigin: true } },
  }, logLevel: 'error' });
  await vite.listen(); const address = vite.httpServer!.address();
  if (!address || typeof address === 'string') throw new Error('No local Vite listener');
  baseUrl = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await adminContext.addCookies(world.adminCookie.split(';').map((part) => { const [name, ...value] = part.trim().split('='); return { name: name!, value: value.join('='), url: baseUrl }; }));
  admin = await adminContext.newPage(); seller = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const page of [admin, seller]) page.on('pageerror', (error) => errors.push(error.message));
  await fs.mkdir(evidence, { recursive: true });
}, 90_000);
afterAll(async () => { await browser?.close(); await vite?.close(); await h?.close(); });

it('manages cities through real forms, preserves inactive assignments and renders all seven viewports', async () => {
  await admin.goto(`${baseUrl}/admin`, { waitUntil: 'networkidle' });
  await admin.getByRole('link', { name: 'المدن والمواقع', exact: true }).click();
  await expect(admin.getByRole('heading', { name: 'المدن والمواقع', exact: true })).toBeVisible();
  await admin.getByLabel('اسم المدينة', { exact: true }).fill('جدة');
  await admin.getByLabel('رابط المدينة', { exact: true }).fill('jeddah');
  await admin.getByLabel('ترتيب المدينة', { exact: true }).fill('5');
  await admin.getByRole('button', { name: 'حفظ المدينة', exact: true }).click();
  await expect(admin.getByRole('button', { name: 'تعديل جدة', exact: true })).toBeVisible();
  for (const [width, height] of sizes) {
    await admin.setViewportSize({ width, height });
    await admin.evaluate(() => window.scrollTo(0, 0));
    await expect(admin.getByRole('button', { name: 'حفظ المدينة', exact: true })).toBeVisible();
    expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const table = admin.getByRole('table');
    await expect(table).toBeVisible();
    await admin.screenshot({ path: path.join(evidence, `cities-${width}.png`), fullPage: true });
  }
  await seller.goto(`${baseUrl}/register/vendor`, { waitUntil: 'networkidle' });
  await seller.getByLabel('البحث عن اسم مدينة', { exact: true }).fill('جدة');
  const citySelector = seller.getByLabel('المدينة (اختياري)', { exact: true });
  await expect(citySelector.locator('option')).toHaveCount(2);
  await citySelector.selectOption({ label: 'جدة' });
  const cityId = await citySelector.inputValue();
  await seller.getByLabel('الاسم المعروض', { exact: true }).fill('تاجر المدن');
  await seller.getByLabel('البريد الإلكتروني').fill('loc-browser@fixtures.test');
  await seller.getByLabel('كلمة المرور (10 أحرف على الأقل)', { exact: true }).fill('city-password-123');
  await seller.getByLabel('اسم المتجر', { exact: true }).fill('متجر المدن');
  await seller.getByLabel('الرابط المختصر (اختياري، أحرف لاتينية وأرقام وشرطات)', { exact: true }).fill('loc-browser-store');
  await seller.getByRole('button', { name: 'إنشاء حساب التاجر', exact: true }).click();
  await expect(seller).toHaveURL(`${baseUrl}/seller`);
  await admin.setViewportSize({ width: 1440, height: 900 });
  await admin.getByRole('button', { name: 'تعطيل جدة', exact: true }).click();
  await expect(admin.getByRole('button', { name: 'تفعيل جدة', exact: true })).toBeVisible();
  await expect(admin.getByRole('button', { name: 'حذف جدة', exact: true })).toBeDisabled();
  await seller.reload({ waitUntil: 'networkidle' });
  await seller.getByRole('button', { name: 'إدارة بيانات المتجر', exact: true }).click();
  const retained = seller.getByLabel('المدينة', { exact: true });
  await expect(retained).toHaveValue(cityId);
  await expect(retained.locator('option:checked')).toHaveText('جدة (غير نشطة — اختيار سابق)');
  for (const [width, height] of sizes) {
    await seller.setViewportSize({ width, height });
    expect(await seller.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await seller.screenshot({ path: path.join(evidence, `retained-city-${width}.png`), fullPage: true });
  }
  expect(errors).toEqual([]);
}, 180_000);
