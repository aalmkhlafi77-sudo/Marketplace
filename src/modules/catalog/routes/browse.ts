import type { FastifyInstance } from 'fastify';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  lte,
  or,
  gte,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import {
  categories,
  brands,
  catalogAttributes,
  cities,
  measurementUnits,
  productAttributeValues,
  productImages,
  products,
  stores,
  variants,
} from '../../../db/schema.mysql.js';
import { notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { getProfile } from '../../core/profile-read.js';
import { storeVisiblePublicly } from '../../vendors/store-state.js';
import { containsLike } from '../../../server/mysql-search.js';

const listQuerySchema = z.object({
  q: z.string().min(1).max(120).optional(),
  category: z.string().min(1).max(60).optional(),
  brand: z.string().min(1).max(60).optional(),
  attribute: z.string().min(3).max(140).optional(),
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
    conds.push(or(containsLike(products.title, query.q), containsLike(products.description, query.q))!);
  }
  if (query.category) {
    const rows = await app.db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, query.category))
      .limit(1);
    if (rows[0]) {
      // Declared browse policy: selecting a category includes all descendants.
      // UNION (not UNION ALL) also prevents malformed legacy cycles from looping.
      const descendants = await app.db.execute(sql`
        WITH RECURSIVE descendant_ids(id) AS (
          SELECT CAST(${rows[0].id} AS CHAR(36))
          UNION
          SELECT child.id
          FROM categories AS child
          INNER JOIN descendant_ids AS parent ON child.parent_id = parent.id
        )
        SELECT id FROM descendant_ids
      `);
      const [descendantRows] = descendants as unknown as [Array<{ id: string }>, unknown];
      const descendantIds = descendantRows.map((row) => row.id);
      conds.push(descendantIds.length ? inArray(products.categoryId, descendantIds) : sql`FALSE`);
    } else {
      conds.push(sql`FALSE`); // unknown category slug → honest empty result
    }
  }
  if (query.brand) {
    const rows = await app.db.select({ id: brands.id }).from(brands).where(eq(brands.slug, query.brand)).limit(1);
    if (rows[0]) conds.push(eq(products.brandId, rows[0].id));
    else conds.push(sql`FALSE`);
  }
  if (query.attribute) {
    const splitAt = query.attribute.indexOf(':');
    const attributeSlug = splitAt > 0 ? query.attribute.slice(0, splitAt) : '';
    const attributeValue = splitAt > 0 ? query.attribute.slice(splitAt + 1) : '';
    if (!attributeSlug || !attributeValue) {
      conds.push(sql`FALSE`);
    } else {
      conds.push(exists(
        app.db.select({ one: sql`1` })
          .from(productAttributeValues)
          .innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id))
          .where(and(
            eq(productAttributeValues.productId, products.id),
            eq(catalogAttributes.slug, attributeSlug),
            eq(productAttributeValues.value, attributeValue),
          )),
      ));
    }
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
  // Color / size / price bounds must all match the SAME variant — a single
  // EXISTS with the variant conditions ANDed together (never per-filter
  // EXISTS that could mix different variants of one product).
  const variantConds = [];
  if (query.color) variantConds.push(eq(variants.color, query.color));
  if (query.size) variantConds.push(eq(variants.size, query.size));
  if (query.priceMin !== undefined) {
    variantConds.push(gte(variants.priceMinor, query.priceMin));
  }
  if (query.priceMax !== undefined) {
    variantConds.push(lte(variants.priceMinor, query.priceMax));
  }
  if (variantConds.length > 0) {
    conds.push(eq(products.showPrice, true));
    conds.push(
      exists(
        app.db
          .select({ one: sql`1` })
          .from(variants)
          .where(
            and(
              eq(variants.productId, products.id),
              ...variantConds,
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
        brandName: brands.name,
        brandSlug: brands.slug,
        brandLogoPath: brands.logoPath,
      })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .leftJoin(brands, eq(products.brandId, brands.id))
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
        showPrice: r.product.showPrice,
        priceMin: r.product.showPrice && prices.length ? Math.min(...prices) : null,
        priceMax: r.product.showPrice && prices.length ? Math.max(...prices) : null,
        currency,
        brand: r.brandName ? { name: r.brandName, slug: r.brandSlug, logoPath: r.brandLogoPath } : null,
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
          context: { productTitle: r.product.title, productSlug: r.product.slug, storeName: r.storeName },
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
        categoryIcon: categories.icon,
        categoryImagePath: categories.imagePath,
        brandName: brands.name,
        brandSlug: brands.slug,
        brandLogoPath: brands.logoPath,
        unitName: measurementUnits.name,
        unitSymbol: measurementUnits.symbol,
      })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(brands, eq(products.brandId, brands.id))
      .leftJoin(measurementUnits, eq(products.unitId, measurementUnits.id))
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
    const attributeRows = await app.db
      .select({ value: productAttributeValues.value, attribute: catalogAttributes })
      .from(productAttributeValues)
      .innerJoin(catalogAttributes, eq(productAttributeValues.attributeId, catalogAttributes.id))
      .where(eq(productAttributeValues.productId, row.product.id))
      .orderBy(asc(catalogAttributes.name));

    const quantity = profile?.availabilityMode === 'quantity';
    return {
      product: {
        slug: row.product.slug,
        title: row.product.title,
        description: row.product.description,
        availabilityState: row.product.availabilityState,
        editorialStatus: row.product.editorialStatus,
        productType: row.product.productType,
        showPrice: row.product.showPrice,
        brand: row.brandName ? { name: row.brandName, slug: row.brandSlug, logoPath: row.brandLogoPath } : null,
        unit: row.unitName ? { name: row.unitName, symbol: row.unitSymbol } : null,
        category: row.categoryName
          ? { name: row.categoryName, slug: row.categorySlug, icon: row.categoryIcon, imagePath: row.categoryImagePath }
          : null,
        attributes: attributeRows.map(({ value, attribute }) => ({ name: attribute.name, slug: attribute.slug, valueType: attribute.valueType, value })),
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
        priceMinor: row.product.showPrice ? v.priceMinor : null,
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
          storeName: row.store.name,
        },
      },
    };
  });
}
