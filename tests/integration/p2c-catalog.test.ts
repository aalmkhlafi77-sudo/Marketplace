import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import {
  approveSubmittedProduct,
  bootstrapCatalogWorld,
  enableVendor,
  type World,
} from '../support/fixtures.js';

let h: Harness;
let world: World;
let vendor: { cookie: string; storeId: string };

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h, {
    availabilityMode: 'catalog',
    revenueMode: 'subscription',
    commissionBps: null,
    shippingEnabled: false,
  });
  vendor = await enableVendor(h, world.adminCookie, 'c', 'vendor-catalog', world.cityId);
});

afterAll(async () => {
  await h.close();
});

describe('P2c catalog mode — no fake stock, three availability states', () => {
  it('rejects stock numbers in CatalogAvailability mode', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: vendor.cookie },
      payload: {
        title: 'منتج بكمية وهمية',
        categoryId: world.categoryId,
        variants: [
          { sku: 'FAKE-1', priceMinor: 100, stockOnHand: 10 },
        ],
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('STOCK_NOT_ALLOWED');
  });

  it('creates variants without stock and allows the three states', async () => {
    const created = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: vendor.cookie },
      payload: {
        title: 'منتج كتالوج قادم',
        categoryId: world.categoryId,
        availabilityState: 'coming_soon',
        variants: [{ sku: 'CAT-1', color: 'أسود', size: 'L', priceMinor: 2_000 }],
      },
    });
    expect(created.statusCode).toBe(201);
    const body = created.json();
    expect(body.product.availabilityState).toBe('coming_soon');
    expect(body.variants[0].stockOnHand).toBeNull();
    expect(body.variants[0].stockReserved).toBeNull();

    const hidden = await h.app.inject({
      method: 'PATCH',
      url: `/api/vendor/products/${body.product.id}`,
      headers: { cookie: vendor.cookie },
      payload: { availabilityState: 'unavailable_hidden' },
    });
    expect(hidden.statusCode).toBe(200);
    expect(hidden.json().product.availabilityState).toBe('unavailable_hidden');

    const available = await h.app.inject({
      method: 'PATCH',
      url: `/api/vendor/products/${body.product.id}`,
      headers: { cookie: vendor.cookie },
      payload: { availabilityState: 'available' },
    });
    expect(available.statusCode).toBe(200);

    const publish = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${body.product.id}/publish`,
      headers: { cookie: vendor.cookie },
    });
    expect(publish.statusCode).toBe(200);
    expect(publish.json().product.editorialStatus).toBe('pending_review');
    await approveSubmittedProduct(h, world.adminCookie, body.product.id);
  });

  it('admin inventory adjust is rejected for untracked stock', async () => {
    const created = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: vendor.cookie },
      payload: {
        title: 'منتج بدون مخزون',
        variants: [{ sku: 'CAT-2', priceMinor: 500 }],
      },
    });
    expect(created.statusCode).toBe(201);
    const variantId = created.json().variants[0].id;
    const adjust = await h.app.inject({
      method: 'POST',
      url: '/api/admin/inventory/adjust',
      headers: { cookie: world.adminCookie },
      payload: { variantId, delta: 5, reason: 'محاولة', evidenceRef: 'EV-1' },
    });
    expect(adjust.statusCode).toBe(400);
    expect(adjust.json().error.code).toBe('STOCK_NOT_TRACKED');
  });
});
