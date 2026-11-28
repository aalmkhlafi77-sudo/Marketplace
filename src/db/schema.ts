import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  bigserial,
  boolean,
  check,
  integer,
  jsonb,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Users — roles: admin | vendor | customer (guest = no session).
 * Emails are stored lowercased by the application and indexed uniquely.
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull(),
    displayName: text('display_name').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    emailUq: uniqueIndex('users_email_key').on(t.email),
    roleChk: check('users_role_chk', sql`${t.role} in ('admin', 'vendor', 'customer')`),
    statusChk: check('users_status_chk', sql`${t.status} in ('active', 'disabled')`),
  }),
);

/** Server-side sessions; only the SHA-256 of the cookie token is stored. */
export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    userIdIdx: index('sessions_user_id_idx').on(t.userId),
  }),
);

/**
 * PlatformOperatingProfile — singleton (id = 1), chosen once at founding and
 * locked forever (no runtime mode switch — workorder §5.1). DB checks mirror
 * the application validation as defence in depth (DEC-28 included).
 */
export const platformProfile = pgTable(
  'platform_profile',
  {
    id: integer('id').primaryKey().default(1),
    availabilityMode: text('availability_mode').notNull(),
    commerceMode: text('commerce_mode').notNull(),
    revenueMode: text('revenue_mode').notNull(),
    currency: text('currency').notNull(),
    shippingEnabled: boolean('shipping_enabled').notNull(),
    paymentMethods: jsonb('payment_methods')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    commissionBps: integer('commission_bps'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    lockedAt: timestamp('locked_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    singletonChk: check('platform_profile_singleton', sql`${t.id} = 1`),
    availabilityChk: check(
      'platform_profile_availability_chk',
      sql`${t.availabilityMode} in ('quantity', 'catalog')`,
    ),
    commerceChk: check(
      'platform_profile_commerce_chk',
      sql`${t.commerceMode} in ('orders', 'direct_contact')`,
    ),
    revenueChk: check(
      'platform_profile_revenue_chk',
      sql`${t.revenueMode} in ('commission', 'subscription')`,
    ),
    currencyChk: check(
      'platform_profile_currency_chk',
      sql`${t.currency} in ('SAR', 'AED', 'USD', 'EUR', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'EGP')`,
    ),
    commissionBpsChk: check(
      'platform_profile_commission_bps_chk',
      sql`(${t.revenueMode} = 'commission' AND ${t.commissionBps} IS NOT NULL AND ${t.commissionBps} BETWEEN 0 AND 10000) OR (${t.revenueMode} = 'subscription' AND ${t.commissionBps} IS NULL)`,
    ),
  }),
);

/** Product categories — admin-managed tree. */
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Self-reference typed via AnyPgColumn: breaks the TS inference cycle
    // (TS7022) while KEEPING the real DB foreign key (ON DELETE SET NULL,
    // re-introduced by migration 0005 after 0004 dropped it as a stopgap).
    parentId: uuid('parent_id').references(
      (): AnyPgColumn => categories.id,
      { onDelete: 'set null' },
    ),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

/** Products — vendor-owned; editorial state is separate from store eligibility. */
export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description').notNull().default(''),
    editorialStatus: text('editorial_status').notNull().default('draft'),
    categoryId: uuid('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    cityId: uuid('city_id').references(() => cities.id, { onDelete: 'set null' }),
    availabilityState: text('availability_state').notNull().default('available'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    editorialChk: check(
      'products_editorial_chk',
      sql`${t.editorialStatus} in ('draft', 'published', 'archived')`,
    ),
    availabilityChk: check(
      'products_availability_chk',
      sql`${t.availabilityState} in ('available', 'unavailable_hidden', 'coming_soon')`,
    ),
    storeIdx: index('products_store_idx').on(t.storeId),
    categoryIdx: index('products_category_idx').on(t.categoryId),
  }),
);

/** Variants — prices in integer minor units; stock columns only in QuantityTracked mode. */
export const variants = pgTable(
  'variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull(),
    color: text('color'),
    size: text('size'),
    priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
    stockOnHand: integer('stock_on_hand'),
    stockReserved: integer('stock_reserved'),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    skuUq: uniqueIndex('variants_product_sku_key').on(t.productId, t.sku),
    priceChk: check('variants_price_chk', sql`${t.priceMinor} >= 0`),
    stockChk: check(
      'variants_stock_pair_chk',
      sql`(${t.stockOnHand} IS NULL AND ${t.stockReserved} IS NULL) OR (${t.stockOnHand} IS NOT NULL AND ${t.stockReserved} IS NOT NULL AND ${t.stockOnHand} >= 0 AND ${t.stockReserved} >= 0)`,
    ),
  }),
);

/** Product images — files live under uploads/products/, references stay in DB. */
export const productImages = pgTable(
  'product_images',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    sha256: text('sha256').notNull(),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    productIdx: index('product_images_product_idx').on(t.productId),
  }),
);

/** Platform-defined cities for local discovery (admin-managed list). */
export const cities = pgTable(
  'cities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

/** Stores — one per vendor user in v1; lifecycle enforced by store-state.ts. */
export const stores = pgTable(
  'stores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('registered'),
    cityId: uuid('city_id').references(() => cities.id, {
      onDelete: 'set null',
    }),
    contactChannels: jsonb('contact_channels')
      .$type<Array<{ type: string; value: string }>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    holdReason: text('hold_reason'),
    reviewNote: text('review_note'),
    reviewedBy: uuid('reviewed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    statusChk: check(
      'stores_status_chk',
      sql`${t.status} in ('registered', 'pending_review', 'approved', 'selling_enabled', 'on_hold', 'disabled')`,
    ),
    slugChk: check('stores_slug_chk', sql`length(${t.slug}) between 3 and 60`),
  }),
);

/** Append-only audit trail for sensitive actions. */
export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  actorUserId: uuid('actor_user_id'),
  action: text('action').notNull(),
  entity: text('entity'),
  entityId: text('entity_id'),
  details: jsonb('details'),
  ip: text('ip'),
});

/** Idempotency records for state-changing API calls (core contract, P1+). */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    scope: text('scope').notNull(),
    key: text('key').notNull(),
    requestHash: text('request_hash').notNull(),
    responseStatus: integer('response_status').notNull(),
    responseBody: jsonb('response_body'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.scope, t.key] }),
    statusChk: check(
      'idempotency_status_chk',
      sql`${t.responseStatus} between 100 and 599`,
    ),
  }),
);
