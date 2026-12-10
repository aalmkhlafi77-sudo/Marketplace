import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import { approveSubmittedProduct, bootstrapCatalogWorld, enableVendor } from '../support/fixtures.js';
import { quickMultipart, QUICK_PNG } from '../support/quick-product.js';
import { DEFAULT_CUSTOMIZATION } from '../../src/modules/customization/document.js';
import type { ProductImageMotionConfig } from '../../src/modules/customization/product-image-motion.js';

let harness: Harness, browser: Browser, vite: ViteDevServer, base: string, adminCookie: string;
const output = process.env.RUNNER_TEMP ?? os.tmpdir();

// A second, visibly different, valid PNG: alternating blue bands.
function alternatePng() {
  const width = 480, height = 320;
  const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * (width * 3 + 1) + 1 + x * 3;
    const band = Math.floor(x / 40) % 2;
    raw[i] = band ? 32 : 195; raw[i + 1] = band ? 78 : 218; raw[i + 2] = band ? 140 : 231;
  }
  function chunk(type: string, data: Buffer) {
    const payload = Buffer.concat([Buffer.from(type), data]); let crc = 0xffffffff;
    for (const byte of payload) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
    const length = Buffer.alloc(4), checksum = Buffer.alloc(4);
    length.writeUInt32BE(data.length); checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([length, payload, checksum]);
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function publish(productImageMotion: ProductImageMotionConfig) {
  const put = await harness.app.inject({ method: 'PUT', url: '/api/admin/storefront-customization/draft', headers: { cookie: adminCookie }, payload: { ...DEFAULT_CUSTOMIZATION, productImageMotion } });
  expect(put.statusCode, put.body).toBe(200);
  const result = await harness.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/publish', headers: { cookie: adminCookie } });
  expect(result.statusCode, result.body).toBe(200);
}

beforeAll(async () => {
  harness = await createHarness(); await harness.reset();
  const world = await bootstrapCatalogWorld(harness); adminCookie = world.adminCookie;
  const seller = await enableVendor(harness, adminCookie, 'r27', 'r27-store', world.cityId);
  for (const [title, slug, images] of [['منتج بصورتين', 'r27-two', [QUICK_PNG, alternatePng()]], ['منتج بصورة واحدة', 'r27-one', [QUICK_PNG]]] as const) {
    const body = quickMultipart({ title, slug, categoryId: world.categoryId, shortDescription: 'اختبار حركة صور المنتج', variants: [{ sku: slug, priceMinor: 12500, stockOnHand: 4 }] }, [...images]);
    const created = await harness.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: seller.cookie, 'idempotency-key': randomUUID(), ...body.headers }, payload: body.payload });
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json().product.id;
    const submit = await harness.app.inject({ method: 'POST', url: `/api/vendor/products/${id}/publish`, headers: { cookie: seller.cookie } });
    expect(submit.statusCode, submit.body).toBe(200);
    await approveSubmittedProduct(harness, adminCookie, id);
  }
  const apiBase = await harness.app.listen({ host: '127.0.0.1', port: 0 });
  vite = await createServer({ configFile: path.resolve('vite.config.ts'), logLevel: 'error', server: {
    host: '127.0.0.1', port: 0, proxy: { '/api': { target: apiBase, changeOrigin: true, configure: proxy => proxy.on('proxyReq', req => req.setHeader('origin', apiBase)) }, '/uploads': { target: apiBase, changeOrigin: true } },
  } });
  await vite.listen();
  const address = vite.httpServer!.address();
  if (!address || typeof address === 'string') throw Error('Vite address missing');
  base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
}, 90000);

afterAll(async () => { await browser?.close(); await vite?.close(); await harness?.close(); });

async function open(page: Page) {
  await page.goto(base + '/products');
  const two = page.locator('.product-card').filter({ hasText: 'منتج بصورتين' });
  await expect(two).toBeVisible();
  await two.scrollIntoViewIfNeeded();
  const media = two.locator('.product-card-media');
  await expect(media).toHaveClass(/has-secondary/);
  await expect.poll(() => media.locator('img').evaluateAll(nodes => nodes.every(node => (node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth > 0))).toBe(true);
  return { two, media, front: media.locator('.product-media-primary'), back: media.locator('.product-media-secondary') };
}

it('R27 rotates only the images and reverses with the configured direction and duration', async () => {
  for (const [direction, speed, duration, angle] of [['right', 'medium', '0.65s', '180deg'], ['left', 'slow', '0.9s', '-180deg'], ['right', 'fast', '0.4s', '180deg']] as const) {
    await publish({ effect: 'flip', direction, speed, enabled: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference' });
    try {
      const { two, media, front, back } = await open(page);
      await expect(two).toHaveAttribute('data-image-motion', 'flip');
      await expect(front).toHaveCSS('transition-duration', duration);
      await expect(front).toHaveCSS('backface-visibility', 'hidden');
      expect(await two.evaluate(node => getComputedStyle(node).getPropertyValue('--product-flip-angle').trim())).toBe(angle);
      const body = two.locator('.product-card-body');
      const before = await body.boundingBox();
      await fs.mkdir(output, { recursive: true });
      if (speed === 'medium') await two.screenshot({ path: path.join(output, 'marketplace-r27-before.png') });
      await media.hover();
      await expect.poll(() => front.evaluate(node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m11)).toBeLessThan(-0.99);
      await expect.poll(() => back.evaluate(node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m11)).toBeGreaterThan(0.99);
      await expect(two).toHaveCSS('transform', 'none');
      expect(await body.boundingBox()).toEqual(before);
      if (speed === 'medium') await two.screenshot({ path: path.join(output, 'marketplace-r27-rotated.png') });
      await page.mouse.move(0, 0);
      await expect.poll(() => front.evaluate(node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m11)).toBeGreaterThan(0.99);
      await expect.poll(() => back.evaluate(node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m11)).toBeLessThan(-0.99);
      const single = page.locator('.product-card').filter({ hasText: 'منتج بصورة واحدة' });
      await single.locator('.product-card-media').hover();
      await expect.poll(() => single.locator('.product-media-primary').evaluate(node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m11)).toBeGreaterThan(1.01);
      await expect(single.locator('.product-media-secondary')).toHaveCount(0);
    } finally { await page.context().close(); }
  }
});

it('R27 respects fade, disabled motion, reduced motion and touch navigation', async () => {
  for (const [effect, enabled] of [['fade', true], ['flip', false]] as const) {
    await publish({ effect, direction: 'right', speed: 'medium', enabled });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference' });
    try {
      const { two, media, front, back } = await open(page);
      await media.hover();
      await expect(two).toHaveAttribute('data-image-motion', enabled ? effect : 'off');
      await expect(back).toHaveCSS('opacity', enabled ? '1' : '0');
      if (!enabled) await expect(front).toHaveCSS('transform', 'none');
    } finally { await page.context().close(); }
  }
  await publish({ effect: 'flip', direction: 'right', speed: 'medium', enabled: true });
  const reduced = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  try {
    const { media, front, back } = await open(reduced);
    await media.hover();
    await expect(front).toHaveCSS('transform', 'none');
    await expect(back).toHaveCSS('opacity', '0');
  } finally { await reduced.context().close(); }
  const touch = await browser.newPage({ viewport: { width: 390, height: 840 }, hasTouch: true, isMobile: true });
  try {
    const { media, front, back } = await open(touch);
    await expect(front).toHaveCSS('transform', 'none');
    await expect(back).toHaveCSS('opacity', '0');
    const href = await media.getAttribute('href');
    await media.tap();
    await expect(touch).toHaveURL(base + href);
  } finally { await touch.context().close(); }
});
