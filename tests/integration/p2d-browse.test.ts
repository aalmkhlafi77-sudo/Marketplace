import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asc } from 'drizzle-orm';
import { auditLog } from '../../src/db/schema.mysql.js';
import { createHarness, type Harness } from '../support/harness.js';
import {
  bootstrapCatalogWorld,
  enableVendor,
  type World,
} from '../support/fixtures.js';

let h: Harness;
let world: World;
let vendorA: { cookie: string; storeId: string };
let vendorB: { cookie: string; storeId: string };
const slugs: Record<string, string> = {};

async function createProduct(
  cookie: string,
  overrides: Record<string, unknown> = {},
) {
  return h.app.inject({
    method: 'POST',
    url: '/api/vendor/products',
    headers: { cookie },
    payload: {
      title: 'منتج تجريبي',
      description: 'وصف تجريبي',
      categoryId: world.categoryId,
      cityId: world.cityId,
      variants: [
        { sku: 'SKU-1', color: 'أزرق', size: 'M', priceMinor: 1000, stockOnHand: 2 },
      ],
      ...overrides,
    },
  });
}

async function publish(cookie: string, id: string) {
  const res = await h.app.inject({
    method: 'POST',
    url: `/api/vendor/products/${id}/publish`,
    headers: { cookie },
  });
  expect(res.statusCode).toBe(200);
  expect(res.json().product.editorialStatus).toBe('pending_review');
  const approval = await h.app.inject({ method: 'POST', url: `/api/admin/products/${id}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });
  expect(approval.statusCode).toBe(200);
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);

  const jeddah = await h.app.inject({
    method: 'POST',
    url: '/api/admin/cities',
    headers: { cookie: world.adminCookie },
    payload: { name: 'جدة', slug: 'jeddah', position: 2 },
  });
  expect(jeddah.statusCode).toBe(201);

  const carpets = await h.app.inject({
    method: 'POST',
    url: '/api/admin/categories',
    headers: { cookie: world.adminCookie },
    payload: { name: 'سجاد', slug: 'carpets', position: 2 },
  });
  expect(carpets.statusCode).toBe(201);
  const carpetRugs = await h.app.inject({
    method: 'POST',
    url: '/api/admin/categories',
    headers: { cookie: world.adminCookie },
    payload: { name: 'السجاد', slug: 'carpet-rugs', parentId: carpets.json().category.id, position: 1 },
  });
  expect(carpetRugs.statusCode).toBe(201);
  const woolRugs = await h.app.inject({
    method: 'POST',
    url: '/api/admin/categories',
    headers: { cookie: world.adminCookie },
    payload: { name: 'سجاد صوفي', slug: 'wool-rugs', parentId: carpetRugs.json().category.id, position: 1 },
  });
  expect(woolRugs.statusCode).toBe(201);
  const office = await h.app.inject({
    method: 'POST',
    url: '/api/admin/categories',
    headers: { cookie: world.adminCookie },
    payload: { name: 'مكاتب', slug: 'office', position: 3 },
  });
  expect(office.statusCode).toBe(201);

  vendorA = await enableVendor(h, world.adminCookie, 'a', 'browse-a', world.cityId);
  vendorB = await enableVendor(h, world.adminCookie, 'b', 'browse-b', world.cityId);

  // p1 — published, product city = جدة (explicit), category carpets.
  const p1 = await createProduct(vendorA.cookie, {
    title: 'سجادة صوفية فاخرة',
    description: 'سجادة مصنوعة يدوياً من الصوف الطبيعي',
    categoryId: woolRugs.json().category.id,
    cityId: jeddah.json().city.id,
    variants: [
      { sku: 'RUG-A', color: 'أحمر', size: '200x300', priceMinor: 50000, stockOnHand: 3 },
    ],
  });
  expect(p1.statusCode).toBe(201);
  slugs.p1 = p1.json().product.slug;
  await publish(vendorA.cookie, p1.json().product.id);

  // Draft — must never appear in browse.
  const draft = await createProduct(vendorA.cookie, {
    title: 'زربية مخفية',
    variants: [
      { sku: 'RUG-DRAFT', color: 'أخضر', priceMinor: 30000, stockOnHand: 1 },
    ],
  });
  expect(draft.statusCode).toBe(201);
  slugs.draft = draft.json().product.slug;

  // p3 — published, no product city → store fallback (الرياض), category office.
  const p3 = await createProduct(vendorB.cookie, {
    title: 'موكيت مكتب',
    description: 'موكيت مقاوم للاستخدام المكثف',
    categoryId: office.json().category.id,
    cityId: null,
    variants: [
      { sku: 'CAR-B', color: 'أزرق', size: '100x150', priceMinor: 15000, stockOnHand: 5 },
    ],
  });
  expect(p3.statusCode).toBe(201);
  slugs.p3 = p3.json().product.slug;
  await publish(vendorB.cookie, p3.json().product.id);
});

afterAll(async () => {
  await h.close();
});

describe('P2d — browse, search, filters, detail, inquiry (WA-01/02)', () => {
  async function list(params: string) {
    const res = await h.app.inject({ method: 'GET', url: `/api/products${params}` });
    expect(res.statusCode).toBe(200);
    return res.json() as {
      items: Array<{
        slug: string;
        title: string;
        priceMin: number | null;
        availabilityState: string;
        cityName: string | null;
        store: { slug: string; status: string };
        inquiry: {
          channels: Array<{ type: string; value: string }>;
          context: { productSlug: string };
        };
      }>;
      total: number;
      limit: number;
      offset: number;
      currency: string | null;
    };
  }

  it('lists only published products of publicly visible stores', async () => {
    const body = await list('');
    expect(body.items.map((i) => i.slug).sort()).toEqual([slugs.p1, slugs.p3].sort());
    expect(body.total).toBe(2);
    expect(body.currency).toBe('SAR');
    const draftItem = body.items.find((i) => i.slug === slugs.draft);
    expect(draftItem).toBeUndefined();
  });

  it('search q matches title/description of visible products only', async () => {
    expect((await list('?q=سجادة')).items.map((i) => i.slug)).toEqual([slugs.p1]);
    expect((await list('?q=موكيت')).items.map((i) => i.slug)).toEqual([slugs.p3]);
    const none = await list('?q=زربية-غير-موجودة');
    expect(none.items).toHaveLength(0);
    expect(none.total).toBe(0);
  });

  it('selecting a category includes all descendants; a leaf filters only its subtree', async () => {
    expect((await list('?category=carpets')).items.map((i) => i.slug)).toEqual([slugs.p1]);
    expect((await list('?category=carpet-rugs')).items.map((i) => i.slug)).toEqual([slugs.p1]);
    expect((await list('?category=wool-rugs')).items.map((i) => i.slug)).toEqual([slugs.p1]);
    expect((await list('?category=office')).items.map((i) => i.slug)).toEqual([slugs.p3]);
  });

  it('returns an honest empty result for an unknown category slug', async () => {
    expect((await list('?category=electronics')).items).toHaveLength(0);
    expect((await list('?category=no-such')).items).toHaveLength(0);
  });

  it('intersects multiple filters in one query (FEAT-LOC-05)', async () => {
    // category + color + price together: p1 matches all three.
    const hit = await list('?category=carpets&color=أحمر&priceMin=40000');
    expect(hit.items.map((i) => i.slug)).toEqual([slugs.p1]);
    // Same category but wrong color → empty (filters AND, not OR).
    const miss = await list('?category=carpets&color=أزرق');
    expect(miss.items).toHaveLength(0);
    // q + store together.
    const combined = await list('?q=صوف&store=browse-a');
    expect(combined.items.map((i) => i.slug)).toEqual([slugs.p1]);
  });

  it('filters by city: product city first, store city fallback', async () => {
    const jeddah = await list('?city=jeddah');
    expect(jeddah.items.map((i) => i.slug)).toEqual([slugs.p1]);
    expect(jeddah.items[0]?.cityName).toBe('جدة');

    const riyadh = await list('?city=riyadh');
    expect(riyadh.items.map((i) => i.slug)).toEqual([slugs.p3]);
    expect(riyadh.items[0]?.cityName).toBe('الرياض');

    expect((await list('?city=no-such-city')).items).toHaveLength(0);
  });

  it('filters by variant color and size (matching the variant itself)', async () => {
    expect((await list('?color=أحمر')).items.map((i) => i.slug)).toEqual([slugs.p1]);
    expect((await list('?color=أزرق')).items.map((i) => i.slug)).toEqual([slugs.p3]);
    expect((await list('?color=بنفسجي')).items).toHaveLength(0);
    expect((await list('?size=200x300')).items.map((i) => i.slug)).toEqual([slugs.p1]);
    expect((await list('?size=100x150')).items.map((i) => i.slug)).toEqual([slugs.p3]);
  });

  it('filters by integer price bounds and rejects invalid bounds', async () => {
    expect((await list('?priceMin=20000')).items.map((i) => i.slug)).toEqual([slugs.p1]);
    expect((await list('?priceMax=20000')).items.map((i) => i.slug)).toEqual([slugs.p3]);
    expect((await list('?priceMin=10000&priceMax=60000')).items).toHaveLength(2);
    const bad = await h.app.inject({
      method: 'GET',
      url: '/api/products?priceMin=-5',
    });
    expect(bad.statusCode).toBe(400);
  });

  it('filters by store slug and paginates with an honest total', async () => {
    expect((await list('?store=browse-a')).items.map((i) => i.slug)).toEqual([slugs.p1]);

    const page1 = await list('?limit=1&offset=0');
    expect(page1.items).toHaveLength(1);
    expect(page1.total).toBe(2);
    const page2 = await list('?limit=1&offset=1');
    expect(page2.items).toHaveLength(1);
    expect(page2.total).toBe(2);
    expect(page1.items[0]?.slug).not.toBe(page2.items[0]?.slug);

    const tooBig = await h.app.inject({
      method: 'GET',
      url: '/api/products?limit=500',
    });
    expect(tooBig.statusCode).toBe(400);
  });

  it('returns product detail with variants, store channels and inquiry context', async () => {
    const res = await h.app.inject({
      method: 'GET',
      url: `/api/products/${slugs.p1}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.product.title).toBe('سجادة صوفية فاخرة');
    expect(body.product.city.slug).toBe('jeddah');
    expect(body.variants).toHaveLength(1);
    expect(body.variants[0]).toMatchObject({
      sku: 'RUG-A',
      color: 'أحمر',
      size: '200x300',
      priceMinor: 50000,
      inStock: true,
    });
    expect(body.store.contactChannels).toContainEqual({
      type: 'whatsapp',
      value: '+966500000000',
    });
    expect(body.inquiry.context).toEqual({
      productId: expect.any(String),
      productTitle: 'سجادة صوفية فاخرة',
      productSlug: slugs.p1,
      storeName: 'متجر browse-a',
    });
    expect(body.images).toEqual([]);
  });

  it('hides drafts and unknown slugs from detail (404)', async () => {
    const draftRes = await h.app.inject({
      method: 'GET',
      url: `/api/products/${slugs.draft}`,
    });
    expect(draftRes.statusCode).toBe(404);
    expect(draftRes.json().error.code).toBe('PRODUCT_NOT_FOUND');

    const unknown = await h.app.inject({
      method: 'GET',
      url: '/api/products/no-such-product',
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('inquiry endpoints are read-only — no audits or commerce records are written', async () => {
    const countAudit = async () => {
      const rows = await h.app.db
        .select({ id: auditLog.id })
        .from(auditLog)
        .orderBy(asc(auditLog.id));
      return rows.length;
    };
    const beforeCount = await countAudit();

    await h.app.inject({ method: 'GET', url: `/api/products/${slugs.p1}` });
    await h.app.inject({ method: 'GET', url: '/api/products' });

    expect(await countAudit()).toBe(beforeCount);
  });

  it('on_hold store stays visible (DEC-16); disabled store disappears entirely', async () => {
    const hold = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${vendorA.storeId}/hold`,
      headers: { cookie: world.adminCookie },
      payload: { reason: 'تعليق رقابي مؤقت' },
    });
    expect(hold.statusCode).toBe(200);

    const onHoldList = await list('');
    expect(onHoldList.items.map((i) => i.slug).sort()).toEqual(
      [slugs.p1, slugs.p3].sort(),
    );
    const detail = await h.app.inject({
      method: 'GET',
      url: `/api/products/${slugs.p1}`,
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().store.status).toBe('on_hold');

    const disable = await h.app.inject({
      method: 'POST',
      url: `/api/admin/stores/${vendorA.storeId}/disable`,
      headers: { cookie: world.adminCookie },
      payload: { reason: 'مخالفة الشروط' },
    });
    expect(disable.statusCode).toBe(200);
    const afterDisable = await list('');
    expect(afterDisable.items.map((i) => i.slug)).toEqual([slugs.p3]);
    const detailAfter = await h.app.inject({
      method: 'GET',
      url: `/api/products/${slugs.p1}`,
    });
    expect(detailAfter.statusCode).toBe(404);
  });

  it('browse data persists across an app restart (P2 gate)', async () => {
    await h.close();
    h = await createHarness();
    const res = await h.app.inject({ method: 'GET', url: '/api/products' });
    expect(res.statusCode).toBe(200);
    expect(res.json().total).toBe(1); // only vendorB's store still active
    const detail = await h.app.inject({
      method: 'GET',
      url: `/api/products/${slugs.p3}`,
    });
    expect(detail.statusCode).toBe(200);
  });
});
