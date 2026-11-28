import type { FastifyInstance } from 'fastify';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  lte,
  or,
  gte,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import {
  categories,
  cities,
  productImages,
  products,
  stores,
  variants,
} from '../../../db/schema.js';
import { notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { getProfile } from '../../core/profile-read.js';
import { storeVisiblePublicly } from '../../vendors/store-state.js';

const listQuerySchema = z.object({
  q: z.string().min(1).max(120).optional(),
  category: z.string().min(1).max(60).optional(),
  city: z.string().min(1).max(60).optional(),
  color: z.string().min(1).max(60).optional(),
  size: z.string().min(1).max(60).optional(),
  priceMin: z.coerce.number().int().min(0).optional(),
  priceMax: z.coerce.number().int().min(0).optional(),
  store: z.string().min(1).max(60).optional(),
  state: z.enum(['available', 'coming_soon']).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

type ListQuery = z.infer<typeof listQuerySchema>;

const PUBLIC_STORE_STATES = ['approved', 'selling_enabled', 'on_hold'];

/** Shared eligibility: published + visible store + not hidden-from-catalog. */
function baseConditions() {
  return [
    eq(products.editorialStatus, 'published'),
    inArray(stores.status, PUBLIC_STORE_STATES),
    sql`${products.availabilityState} <> 'unavailable_hidden'`,
  ];
}

async function buildFilters(app: FastifyInstance, query: ListQuery) {
  const conds = baseConditions();

  if (query.q) {
    const like = `%${query.q}%`;
    conds.push(
      or(ilike(products.title, like), ilike(products.description, like))!,
    );
  }
  if (query.category) {
    const rows = await app.db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, query.category))
      .limit(1);
    if (rows[0]) conds.push(eq(products.categoryId, rows[0].id));
    else conds.push(sql`FALSE`); // unknown category slug → honest empty result
  }
  if (query.city) {
    const rows = await app.db
      .select({ id: cities.id })
      .from(cities)
      .where(eq(cities.slug, query.city))
      .limit(1);
    if (!rows[0]) {
      conds.push(sql`FALSE`); // unknown city slug → empty, not an error
    } else {
      const cityId = rows[0].id;
      // Local discovery: product's own city, falling back to the store's city.
      conds.push(
        sql`COALESCE(${products.cityId}, ${stores.cityId}) = ${cityId}`,
      );
    }
  }
  if (query.store) {
    conds.push(eq(stores.slug, query.store));
  }
  if (query.state) {
    conds.push(eq(products.availabilityState, query.state));
  }
  if (query.color) {
    conds.push(
      exists(
        app.db
          .select({ one: sql`1` })
          .from(variants)
          .where(
            and(
              eq(variants.productId, products.id),
              eq(variants.color, query.color),
            ),
          ),
      ),
    );
  }
  if (query.size) {
    conds.push(
      exists(
        app.db
          .select({ one: sql`1` })
          .from(variants)
          .where(
            and(
              eq(variants.productId, products.id),
              eq(variants.size, query.size),
            ),
          ),
      ),
    );
  }
  if (query.priceMin !== undefined) {
    conds.push(
      exists(
        app.db
          .select({ one: sql`1` })
          .from(variants)
          .where(
            and(
              eq(variants.productId, products.id),
              gte(variants.priceMinor, query.priceMin),
            ),
          ),
      ),
    );
  }
  if (query.priceMax !== undefined) {
    conds.push(
      exists(
        app.db
          .select({ one: sql`1` })
          .from(variants)
          .where(
            and(
              eq(variants.productId, products.id),
              lte(variants.priceMinor, query.priceMax),
            ),
          ),
      ),
    );
  }
  return conds;
}

export function registerBrowseRoutes(app: FastifyInstance): void {
  app.get('/products', async (req) => {
    const query = parse(listQuerySchema, req.query);
    const profile = await getProfile(app.db);
    const conds = await buildFilters(app, query);

    const countRows = await app.db
      .select({ n: count() })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .where(and(...conds));
    const total = countRows[0]?.n ?? 0;

    const rows = await app.db
      .select({
        product: products,
        storeSlug: stores.slug,
        storeName: stores.name,
        storeStatus: stores.status,
        storeChannels: stores.contactChannels,
        storeCityId: stores.cityId,
      })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .where(and(...conds))
      .orderBy(desc(products.createdAt), asc(products.slug))
      .limit(query.limit)
      .offset(query.offset);

    const ids = rows.map((r) => r.product.id);
    const variantRows = ids.length
      ? await app.db.select().from(variants).where(inArray(variants.productId, ids))
      : [];
    const imageRows = ids.length
      ? await app.db
          .select()
          .from(productImages)
          .where(inArray(productImages.productId, ids))
          .orderBy(asc(productImages.position))
      : [];
    const cityIds = [
      ...new Set(
        rows
          .map((r) => r.product.cityId ?? r.storeCityId)
          .filter((x): x is string => x !== null),
      ),
    ];
    const cityRows = cityIds.length
      ? await app.db.select().from(cities).where(inArray(cities.id, cityIds))
      : [];
    const cityNameById = new Map(cityRows.map((c) => [c.id, c.name]));

    const currency = profile?.currency ?? null;
    const items = rows.map((r) => {
      const vs = variantRows.filter((v) => v.productId === r.product.id);
      const prices = vs.map((v) => v.priceMinor);
      const firstImage = imageRows.find((i) => i.productId === r.product.id);
      const effectiveCity = r.product.cityId ?? r.storeCityId;
      return {
        slug: r.product.slug,
        title: r.product.title,
        availabilityState: r.product.availabilityState,
        priceMin: prices.length ? Math.min(...prices) : null,
        priceMax: prices.length ? Math.max(...prices) : null,
        currency,
        store: { slug: r.storeSlug, name: r.storeName, status: r.storeStatus },
        cityName: effectiveCity ? (cityNameById.get(effectiveCity) ?? null) : null,
        imagePath: firstImage?.path ?? null,
        inStock:
          profile?.availabilityMode === 'quantity'
            ? vs.some(
                (v) =>
                  v.stockOnHand !== null &&
                  v.stockReserved !== null &&
                  v.stockOnHand - v.stockReserved > 0,
              )
            : null,
        inquiry: {
          channels: r.storeChannels,
          context: { productTitle: r.product.title, productSlug: r.product.slug },
        },
      };
    });

    return { items, total, limit: query.limit, offset: query.offset, currency };
  });

  app.get('/products/:slug', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const profile = await getProfile(app.db);
    const rows = await app.db
      .select({
        product: products,
        store: stores,
        categoryName: categories.name,
        categorySlug: categories.slug,
      })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.slug, slug))
      .limit(1);
    const row = rows[0];
    let cityInfo: { name: string; slug: string } | null = null;
    if (row) {
      const effectiveCity = row.product.cityId ?? row.store.cityId;
      if (effectiveCity) {
        const cityRows = await app.db
          .select()
          .from(cities)
          .where(eq(cities.id, effectiveCity))
          .limit(1);
        if (cityRows[0]) {
          cityInfo = { name: cityRows[0].name, slug: cityRows[0].slug };
        }
      }
    }
    const eligible =
      row &&
      row.product.editorialStatus === 'published' &&
      storeVisiblePublicly(row.store.status) &&
      row.product.availabilityState !== 'unavailable_hidden';
    if (!row || !eligible) {
      reply.code(404);
      return { error: { code: 'PRODUCT_NOT_FOUND', message: 'product not found' } };
    }

    const variantRows = await app.db
      .select()
      .from(variants)
      .where(eq(variants.productId, row.product.id))
      .orderBy(asc(variants.position));
    const imageRows = await app.db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, row.product.id))
      .orderBy(asc(productImages.position));

    const quantity = profile?.availabilityMode === 'quantity';
    return {
      product: {
        slug: row.product.slug,
        title: row.product.title,
        description: row.product.description,
        availabilityState: row.product.availabilityState,
        editorialStatus: row.product.editorialStatus,
        category: row.categoryName
          ? { name: row.categoryName, slug: row.categorySlug }
          : null,
        city: cityInfo,
        currency: profile?.currency ?? null,
        createdAt: row.product.createdAt.toISOString(),
      },
      store: {
        slug: row.store.slug,
        name: row.store.name,
        status: row.store.status,
        contactChannels: row.store.contactChannels,
      },
      variants: variantRows.map((v) => ({
        sku: v.sku,
        color: v.color,
        size: v.size,
        priceMinor: v.priceMinor,
        inStock: quantity
          ? v.stockOnHand !== null &&
            v.stockReserved !== null &&
            v.stockOnHand - v.stockReserved > 0
          : null,
      })),
      images: imageRows.map((i) => ({ path: i.path, position: i.position })),
      inquiry: {
        channels: row.store.contactChannels,
        context: {
          productTitle: row.product.title,
          productSlug: row.product.slug,
        },
      },
    };
  });
}
