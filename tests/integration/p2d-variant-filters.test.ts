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
let slug: string;

/**
 * Regression: color / size / price filters must match ONE variant
 * (linked conditions inside a single EXISTS) — never mix-and-match
 * across different variants of the same product.
 */
beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);
  vendor = await enableVendor(h, world.adminCookie, 'x', 'variant-filters', world.cityId);

  const created = await h.app.inject({
    method: 'POST',
    url: '/api/vendor/products',
    headers: { cookie: vendor.cookie },
    payload: {
      title: 'منتج بلونين ومقاسين',
      productType: 'variable',
      categoryId: world.categoryId,
      cityId: world.cityId,
      variants: [
        { sku: 'VF-RED-S', color: 'أحمر', size: 'S', priceMinor: 100, stockOnHand: 2 },
        { sku: 'VF-BLUE-L', color: 'أزرق', size: 'L', priceMinor: 1000, stockOnHand: 1 },
      ],
    },
  });
  expect(created.statusCode).toBe(201);
  slug = created.json().product.slug;
  const publish = await h.app.inject({
    method: 'POST',
    url: `/api/vendor/products/${created.json().product.id}/publish`,
    headers: { cookie: vendor.cookie },
  });
  expect(publish.statusCode).toBe(200);
  await approveSubmittedProduct(h, world.adminCookie, created.json().product.id);
});

afterAll(async () => {
  await h.close();
});

describe('P2d — variant-linked filter matching (single EXISTS)', () => {
  async function slugs(params: string): Promise<string[]> {
    const res = await h.app.inject({ method: 'GET', url: `/api/products${params}` });
    expect(res.statusCode).toBe(200);
    return res.json().items.map((i: { slug: string }) => i.slug);
  }

  it('matches a coherent variant: أحمر + S + price in range', async () => {
    expect(await slugs('?color=أحمر&size=S')).toEqual([slug]);
    expect(await slugs('?color=أحمر&priceMin=50&priceMax=150')).toEqual([slug]);
    expect(await slugs('?color=أزرق&size=L')).toEqual([slug]);
  });

  it('does NOT match أحمر + L (different variants)', async () => {
    expect(await slugs('?color=أحمر&size=L')).toEqual([]);
  });

  it('does NOT match أحمر with priceMin=900 (red variant costs 100)', async () => {
    expect(await slugs('?color=أحمر&priceMin=900')).toEqual([]);
  });

  it('does NOT match a price band 400–600 (100 and 1000 are outside it)', async () => {
    expect(await slugs('?priceMin=400&priceMax=600')).toEqual([]);
  });

  it('still matches linked price+color when one variant satisfies both', async () => {
    expect(await slugs('?color=أزرق&priceMin=900')).toEqual([slug]);
    expect(await slugs('?color=أحمر&priceMin=900&size=L')).toEqual([]);
  });
});
