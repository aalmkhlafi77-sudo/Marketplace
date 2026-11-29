import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { categories } from '../../src/db/schema.mysql.js';
import { createHarness, type Harness } from '../support/harness.js';
import {
  bootstrapCatalogWorld,
  enableVendor,
  type World,
} from '../support/fixtures.js';

let h: Harness;
let world: World;
let vendor: { cookie: string; storeId: string };

async function createCategory(
  payload: Record<string, unknown>,
): Promise<{ status: number; body: Record<string, any> }> {
  const res = await h.app.inject({
    method: 'POST',
    url: '/api/admin/categories',
    headers: { cookie: world.adminCookie },
    payload,
  });
  return { status: res.statusCode, body: res.json() };
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h);
  vendor = await enableVendor(h, world.adminCookie, 't', 'tree-vendor', world.cityId);
});

afterAll(async () => {
  await h.close();
});

describe('P2c — category tree: DB reference, unknown parent, delete policy, cycles', () => {
  let parentId = '';
  let childId = '';

  it('rejects an unknown parent category', async () => {
    const res = await createCategory({
      name: 'بلا أب',
      slug: 'orphan-cat',
      parentId: '00000000-0000-4000-8000-000000000000',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
  });

  it('creates parent and child, then moves the child to root (parentId null)', async () => {
    const parent = await createCategory({ name: 'أب', slug: 'cat-parent' });
    expect(parent.status).toBe(201);
    parentId = parent.body.category.id;

    const child = await createCategory({
      name: 'طفل',
      slug: 'cat-child',
      parentId,
    });
    expect(child.status).toBe(201);
    childId = child.body.category.id;
    expect(child.body.category.parentId).toBe(parentId);

    const move = await h.app.inject({
      method: 'PATCH',
      url: `/api/admin/categories/${childId}`,
      headers: { cookie: world.adminCookie },
      payload: { parentId: null },
    });
    expect(move.statusCode).toBe(200);
    expect(move.json().category.parentId).toBeNull();

    // put it back under the parent for the cycle test
    const back = await h.app.inject({
      method: 'PATCH',
      url: `/api/admin/categories/${childId}`,
      headers: { cookie: world.adminCookie },
      payload: { parentId },
    });
    expect(back.statusCode).toBe(200);
    expect(back.json().category.parentId).toBe(parentId);
  });

  it('rejects moves that would create a cycle (self or ancestor)', async () => {
    // self-parent
    const self = await h.app.inject({
      method: 'PATCH',
      url: `/api/admin/categories/${parentId}`,
      headers: { cookie: world.adminCookie },
      payload: { parentId },
    });
    expect(self.statusCode).toBe(400);
    expect(self.json().error.code).toBe('CATEGORY_CYCLE');

    // parent under its own child
    const cycle = await h.app.inject({
      method: 'PATCH',
      url: `/api/admin/categories/${parentId}`,
      headers: { cookie: world.adminCookie },
      payload: { parentId: childId },
    });
    expect(cycle.statusCode).toBe(400);
    expect(cycle.json().error.code).toBe('CATEGORY_CYCLE');

    // nothing changed in the DB
    const rows = await h.app.db
      .select()
      .from(categories)
      .where(eq(categories.id, parentId));
    expect(rows[0]?.parentId).toBeNull();
  });

  it('delete policy: children and product links are SET NULL by the DB', async () => {
    // product under the child category
    const product = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: vendor.cookie },
      payload: {
        title: 'منتج ضمن تصنيف',
        categoryId: childId,
        cityId: world.cityId,
        variants: [{ sku: 'TREE-1', priceMinor: 100, stockOnHand: 1 }],
      },
    });
    expect(product.statusCode).toBe(201);

    // second child so deleting `childId` must null ITS child too
    const grand = await createCategory({
      name: 'حفيد',
      slug: 'cat-grand',
      parentId: childId,
    });
    expect(grand.status).toBe(201);

    const del = await h.app.inject({
      method: 'DELETE',
      url: `/api/admin/categories/${childId}`,
      headers: { cookie: world.adminCookie },
    });
    expect(del.statusCode).toBe(204);

    // grandchild reparented to null by FK ON DELETE SET NULL (migration 0005)
    const grandRows = await h.app.db
      .select()
      .from(categories)
      .where(eq(categories.id, grand.body.category.id));
    expect(grandRows[0]?.parentId).toBeNull();

    // product link nulled by FK (migration 0003) — product itself untouched
    const list = await h.app.inject({
      method: 'GET',
      url: '/api/vendor/products',
      headers: { cookie: vendor.cookie },
    });
    expect(list.statusCode).toBe(200);
    const row = list
      .json()
      .products.find((p: { id: string }) => p.id === product.json().product.id);
    expect(row).toBeDefined();
    expect(row.categoryId).toBeNull();

    // deleting an unknown id is an honest 404
    const missing = await h.app.inject({
      method: 'DELETE',
      url: '/api/admin/categories/00000000-0000-4000-8000-000000000000',
      headers: { cookie: world.adminCookie },
    });
    expect(missing.statusCode).toBe(404);
  });
});
