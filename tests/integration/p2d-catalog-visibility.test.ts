import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import {
  bootstrapCatalogWorld,
  enableVendor,
  type World,
} from '../support/fixtures.js';

let h: Harness;
let world: World;
let vendor: { cookie: string; storeId: string };
const slugs: Record<string, string> = {};

async function create(
  slugKey: string,
  payload: Record<string, unknown>,
) {
  const res = await h.app.inject({
    method: 'POST',
    url: '/api/vendor/products',
    headers: { cookie: vendor.cookie },
    payload,
  });
  expect(res.statusCode).toBe(201);
  slugs[slugKey] = res.json().product.slug as string;
  const publish = await h.app.inject({
    method: 'POST',
    url: `/api/vendor/products/${res.json().product.id}/publish`,
    headers: { cookie: vendor.cookie },
  });
  expect(publish.statusCode).toBe(200);
  expect(publish.json().product.editorialStatus).toBe('pending_review');
  const approval = await h.app.inject({ method: 'POST', url: `/api/admin/products/${res.json().product.id}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });
  expect(approval.statusCode).toBe(200);
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h, {
    availabilityMode: 'catalog',
    revenueMode: 'subscription',
    commissionBps: null,
    shippingEnabled: false,
  });
  vendor = await enableVendor(h, world.adminCookie, 'v', 'visibility-a', world.cityId);

  await create('available', {
    title: 'سجادة متاحة',
    availabilityState: 'available',
    variants: [{ sku: 'V-1', priceMinor: 20000 }],
  });
  await create('hidden', {
    title: 'سجادة مخفية عن النتائج',
    availabilityState: 'unavailable_hidden',
    variants: [{ sku: 'V-2', priceMinor: 21000 }],
  });
  await create('soon', {
    title: 'سجادة قادمة قريباً',
    availabilityState: 'coming_soon',
    variants: [{ sku: 'V-3', priceMinor: 22000 }],
  });
});

afterAll(async () => {
  await h.close();
});

describe('P2d — catalog-mode availability visibility in browse', () => {
  it('excludes unavailable_hidden from browse and detail; keeps coming_soon visible', async () => {
    const list = await h.app.inject({ method: 'GET', url: '/api/products' });
    expect(list.statusCode).toBe(200);
    const slugsInList = list.json().items.map((i: { slug: string }) => i.slug);
    expect(slugsInList).toContain(slugs.available);
    expect(slugsInList).toContain(slugs.soon);
    expect(slugsInList).not.toContain(slugs.hidden);
    expect(list.json().total).toBe(2);

    const hiddenDetail = await h.app.inject({
      method: 'GET',
      url: `/api/products/${slugs.hidden}`,
    });
    expect(hiddenDetail.statusCode).toBe(404);

    const soonDetail = await h.app.inject({
      method: 'GET',
      url: `/api/products/${slugs.soon}`,
    });
    expect(soonDetail.statusCode).toBe(200);
    expect(soonDetail.json().product.availabilityState).toBe('coming_soon');
  });

  it('state filter narrows browse to one availability state', async () => {
    const soonOnly = await h.app.inject({
      method: 'GET',
      url: '/api/products?state=coming_soon',
    });
    expect(soonOnly.json().items.map((i: { slug: string }) => i.slug)).toEqual([
      slugs.soon,
    ]);

    const availableOnly = await h.app.inject({
      method: 'GET',
      url: '/api/products?state=available',
    });
    expect(availableOnly.json().items.map((i: { slug: string }) => i.slug)).toEqual([
      slugs.available,
    ]);

    const invalid = await h.app.inject({
      method: 'GET',
      url: '/api/products?state=unavailable_hidden',
    });
    expect(invalid.statusCode).toBe(400); // hidden is not a browsable filter value
  });
});
