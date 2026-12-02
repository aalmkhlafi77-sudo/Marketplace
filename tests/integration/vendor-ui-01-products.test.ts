import fs from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { orders, orderItems, products, users, variants } from '../../src/db/schema.mysql.js';
import { insertAndFetch } from '../../src/server/mysql-queries.js';
import { resolveUploadPath } from '../../src/server/uploads.js';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, multipartFile, PNG_BYTES, type World } from '../support/fixtures.js';

let h: Harness, world: World;
let owner: { cookie: string; storeId: string }, other: { cookie: string; storeId: string };
let colorId: string, materialId: string, productId: string, duplicateId: string;
let variantIds: string[] = [];
let imageRows: Array<{ id: string; path: string; variantId: string | null; colorValue: string | null }> = [];
const headers = () => ({ cookie: owner.cookie });
const settings = () => [{ attributeId: colorId, showOnProduct: true, useInVariants: true }, { attributeId: materialId, showOnProduct: false, useInVariants: false }];
beforeAll(async () => {
  h = await createHarness(); await h.reset(); world = await bootstrapCatalogWorld(h);
  owner = await enableVendor(h, world.adminCookie, 'editor', 'editor-owner', world.cityId);
  other = await enableVendor(h, world.adminCookie, 'other', 'editor-other', world.cityId);
  for (const [slug, name, options, axis] of [['color', 'اللون', ['أحمر', 'أزرق'], true], ['material', 'الخامة', ['صوف', 'حرير'], false]] as const) {
    const response = await h.app.inject({ method: 'POST', url: '/api/admin/attributes', headers: { cookie: world.adminCookie }, payload: { name, slug, valueType: 'select', options: [...options], useInVariants: axis, useInFilters: true, categoryIds: [world.categoryId] } });
    expect(response.statusCode).toBe(201);
    if (slug === 'color') colorId = response.json().attribute.id; else materialId = response.json().attribute.id;
  }
});
afterAll(async () => { await h?.close(); });

describe('VENDOR-UI-01 — atomic editor, media and lifecycle', () => {
  it('creates a variable product with multiple approved values and exact sale minor units', async () => {
    const response = await h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: headers(), payload: {
      title: 'منتج السمات', slug: 'editor-product', description: 'تفاصيل المنتج', shortDescription: 'وصف مختصر محفوظ', productType: 'variable', categoryId: world.categoryId,
      attributeSettings: settings(), attributeValues: [{ attributeId: colorId, value: 'أحمر' }, { attributeId: colorId, value: 'أزرق' }, { attributeId: materialId, value: 'صوف' }, { attributeId: materialId, value: 'حرير' }],
      variants: ['أحمر', 'أزرق'].map((color, index) => ({ sku: `EDITOR-${index}`, color, priceMinor: 12345 + index, compareAtPriceMinor: 15000, stockOnHand: 10, attributeValues: [{ attributeId: colorId, value: color }] })),
    } });
    expect(response.statusCode).toBe(201);
    productId = response.json().product.id; variantIds = response.json().variants.map((item: { id: string }) => item.id);
    const detail = (await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: headers() })).json();
    expect(detail.product.shortDescription).toBe('وصف مختصر محفوظ');
    expect(detail.product.attributeSettings).toEqual(settings());
    expect(detail.attributeValues).toHaveLength(4);
    expect(detail.variants[0]).toMatchObject({ priceMinor: 12345, compareAtPriceMinor: 15000 });
  });
  it('rejects invalid discounts, unapproved values and tenant-crossing IDs without partial saves', async () => {
    const existing = (await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: headers() })).json();
    for (const patch of [
      { title: 'لا يحفظ', variants: existing.variants.map((variant: any) => ({ ...variant, compareAtPriceMinor: 1 })) },
      { title: 'لا يحفظ', attributeValues: [{ attributeId: materialId, value: 'قيمة غير معتمدة' }] },
      { title: 'لا يحفظ', attributeSettings: settings().map(item => ({ ...item, useInVariants: true })) },
      { title: 'لا يحفظ', variants: existing.variants.map((variant: any) => ({ ...variant, sku: 'REPEATED' })) },
    ]) expect((await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: headers(), payload: patch })).statusCode).toBe(400);
    expect((await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: headers() })).json().product.title).toBe('منتج السمات');
    for (const [method, suffix] of [['GET', ''], ['PATCH', ''], ['POST', '/duplicate'], ['POST', '/reactivate'], ['DELETE', ''], ['PATCH', '/media']] as const) {
      const response = await h.app.inject({ method, url: `/api/vendor/products/${productId}${suffix}`, headers: { cookie: other.cookie }, ...(method === 'PATCH' ? { payload: suffix ? { images: [] } : { title: 'ممنوع' } } : {}) });
      expect(response.statusCode).toBe(404);
    }
    await expect(h.app.db.update(variants).set({ compareAtPriceMinor: 1 }).where(eq(variants.id, variantIds[0]!))).rejects.toThrow();
  });
  it('updates variants atomically while retaining IDs, selections and reserved quantities', async () => {
    await h.app.db.update(variants).set({ stockReserved: 2 }).where(eq(variants.id, variantIds[0]!));
    const detail = (await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: headers() })).json();
    const response = await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: headers(), payload: { title: 'منتج محرر', variants: detail.variants.map((variant: any, index: number) => ({ ...variant, priceMinor: 12400 + index, sku: `UPDATED-${index}` })) } });
    expect(response.statusCode).toBe(200);
    const saved = (await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: headers() })).json();
    expect(saved.variants.map((variant: any) => variant.id)).toEqual(variantIds);
    expect(saved.variants[0].stockReserved).toBe(2);
    expect(saved.variants.flatMap((variant: any) => variant.attributeValues)).toHaveLength(2);
    expect(saved.attributeValues).toHaveLength(4);
  });
  it('keeps display visibility separate from actual public filters and hides all prices when requested', async () => {
    await h.app.db.update(products).set({ editorialStatus: 'published' }).where(eq(products.id, productId));
    let detail = (await h.app.inject({ method: 'GET', url: '/api/products/editor-product' })).json();
    expect(detail.product.shortDescription).toBe('وصف مختصر محفوظ');
    expect(detail.product.attributes.some((attribute: any) => attribute.slug === 'material')).toBe(false);
    expect(detail.variants[0]).toMatchObject({ priceMinor: 12400, compareAtPriceMinor: 15000 });
    const facets = (await h.app.inject({ method: 'GET', url: '/api/facets?category=electronics' })).json();
    expect(facets.attributes.material).toEqual(expect.arrayContaining(['صوف', 'حرير']));
    const patch = await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: headers(), payload: { showPrice: false } });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().product.editorialStatus).toBe('draft');
    await h.app.db.update(products).set({ editorialStatus: 'published' }).where(eq(products.id, productId));
    detail = (await h.app.inject({ method: 'GET', url: '/api/products/editor-product' })).json();
    expect(detail.variants.every((variant: any) => variant.priceMinor === null && variant.compareAtPriceMinor === null)).toBe(true);
    const current = (await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: headers() })).json();
    const stockChange = await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}`, headers: headers(), payload: { variants: current.variants.map((variant: any) => ({ ...variant, stockOnHand: 11 })) } });
    expect(stockChange.statusCode).toBe(409); expect(stockChange.json().error.code).toBe('STOCK_LOCKED');
  });
  it('uploads, reorders, maps and replaces media while preserving image and variant IDs', async () => {
    for (const variantId of variantIds) {
      const file = multipartFile('file', 'fixture.png', 'image/png', PNG_BYTES);
      const response = await h.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/images?variantId=${variantId}`, headers: { ...headers(), ...file.headers }, payload: file.payload });
      expect(response.statusCode).toBe(201);
    }
    imageRows = (await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: headers() })).json().images;
    const first = imageRows[0]!;
    const patch = await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}/media`, headers: headers(), payload: { images: [...imageRows].reverse().map((image, index) => ({ id: image.id, variantId: image.variantId, colorValue: index === 0 ? 'أزرق' : 'أحمر' })) } });
    expect(patch.statusCode).toBe(200); expect(patch.json().images[1].id).toBe(first.id);
    const file = multipartFile('file', 'replacement.png', 'image/png', Buffer.concat([PNG_BYTES, Buffer.from('replacement')]));
    const replaced = await h.app.inject({ method: 'PUT', url: `/api/vendor/images/${first.id}`, headers: { ...headers(), ...file.headers }, payload: file.payload });
    expect(replaced.statusCode).toBe(200); expect(replaced.json().image).toMatchObject({ id: first.id, variantId: first.variantId, position: 1 });
    expect(replaced.json().image.path).not.toBe(first.path);
    await expect(fs.access(resolveUploadPath(first.path))).rejects.toThrow();
    await fs.access(resolveUploadPath(replaced.json().image.path));
    const denied = await h.app.inject({ method: 'PATCH', url: `/api/vendor/products/${productId}/media`, headers: headers(), payload: { images: imageRows.map(image => ({ id: image.id, variantId: '00000000-0000-4000-8000-000000000000', colorValue: null })) } });
    expect(denied.statusCode).toBe(400);
  });
  it('searches SKUs and applies real city, type, state, sorting and pagination filters', async () => {
    const found = await h.app.inject({ method: 'GET', url: `/api/vendor/products?q=UPDATED-1&city=${world.cityId}&productType=variable&sort=price&direction=asc&limit=1&offset=0`, headers: headers() });
    expect(found.statusCode).toBe(200); expect(found.json().total).toBe(1); expect(found.json().products[0].id).toBe(productId);
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/products?offset=1&limit=1', headers: headers() })).json().products).toHaveLength(0);
    expect((await h.app.inject({ method: 'GET', url: '/api/vendor/products?q=UPDATED-1', headers: { cookie: other.cookie } })).json().total).toBe(0);
  });
  it('duplicates a new draft with independent media without duplicating stock reservations', async () => {
    const response = await h.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/duplicate`, headers: headers() });
    expect(response.statusCode).toBe(201); duplicateId = response.json().product.id;
    const original = (await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: headers() })).json();
    const copy = (await h.app.inject({ method: 'GET', url: `/api/vendor/products/${duplicateId}`, headers: headers() })).json();
    expect(copy.product.editorialStatus).toBe('draft'); expect(copy.product.slug).not.toBe(original.product.slug);
    expect(copy.attributeValues.map((item: any) => [item.attributeId, item.value]).sort()).toEqual(original.attributeValues.map((item: any) => [item.attributeId, item.value]).sort());
    expect(copy.variants.every((variant: any) => !variantIds.includes(variant.id) && variant.stockOnHand === 0 && variant.stockReserved === 0)).toBe(true);
    expect(copy.images).toHaveLength(2);
    for (const image of copy.images) {
      expect(original.images.some((old: any) => old.path === image.path)).toBe(false);
      await fs.access(resolveUploadPath(image.path));
      expect(copy.variants.some((variant: any) => variant.id === image.variantId)).toBe(true);
    }
    await h.restart();
    expect((await h.app.inject({ method: 'GET', url: `/api/vendor/products/${duplicateId}`, headers: headers() })).json().images).toHaveLength(2);
  });
  it('reactivates only into draft and safely deletes only history-free products and their copied media', async () => {
    expect((await h.app.inject({ method: 'POST', url: `/api/vendor/products/${duplicateId}/archive`, headers: headers() })).statusCode).toBe(200);
    const restored = await h.app.inject({ method: 'POST', url: `/api/vendor/products/${duplicateId}/reactivate`, headers: headers() });
    expect(restored.statusCode).toBe(200); expect(restored.json().product.editorialStatus).toBe('draft');
    const copy = (await h.app.inject({ method: 'GET', url: `/api/vendor/products/${duplicateId}`, headers: headers() })).json();
    const deleted = await h.app.inject({ method: 'DELETE', url: `/api/vendor/products/${duplicateId}`, headers: headers() });
    expect(deleted.statusCode).toBe(200); expect(deleted.json()).toEqual({ deleted: true, mediaCleanupPending: false });
    for (const image of copy.images) await expect(fs.access(resolveUploadPath(image.path))).rejects.toThrow();
    const [buyer] = await h.app.db.select().from(users).where(eq(users.role, 'admin')).limit(1);
    const [order] = await insertAndFetch(h.app.db, orders, { storeId: owner.storeId, buyerUserId: buyer!.id, status: 'cancelled', totalMinor: 12400, vendorShareMinor: 12400, platformShareMinor: 0, commissionBps: 0, currency: 'SAR', quoteHash: 'isolated-history-fixture' });
    await h.app.db.insert(orderItems).values({ orderId: order.id, variantId: variantIds[0]!, qty: 1, unitPriceMinor: 12400, lineTotalMinor: 12400, storeId: owner.storeId });
    await h.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/archive`, headers: headers() });
    const denied = await h.app.inject({ method: 'DELETE', url: `/api/vendor/products/${productId}`, headers: headers() });
    expect(denied.statusCode).toBe(409); expect(denied.json().error.code).toBe('PRODUCT_HAS_HISTORY');
    expect((await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: headers() })).statusCode).toBe(200);
  });
});
