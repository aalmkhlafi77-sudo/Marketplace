import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  type AnyMySqlColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  int,
  json,
  index,
  mysqlTable,
  primaryKey,
  text,
  datetime,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/mysql-core';

/**
 * Users — roles: admin | vendor | customer (guest = no session).
 * Emails are stored lowercased by the application and indexed uniquely.
 */
export const users = mysqlTable(
  'users',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    email: varchar('email', { length: 254 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull(),
    displayName: text('display_name').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    emailUq: uniqueIndex('users_email_key').on(t.email),
    roleChk: check('users_role_chk', sql`${t.role} in ('admin', 'vendor', 'customer')`),
    statusChk: check('users_status_chk', sql`${t.status} in ('active', 'disabled')`),
  }),
);

/** Server-side sessions; only the SHA-256 of the cookie token is stored. */
export const sessions = mysqlTable(
  'sessions',
  {
    tokenHash: varchar('token_hash', { length: 64 }).primaryKey(),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    expiresAt: datetime('expires_at', { mode: 'date', fsp: 3 }).notNull(),
    lastSeenAt: datetime('last_seen_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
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
export const platformProfile = mysqlTable(
  'platform_profile',
  {
    id: int('id').primaryKey().default(1),
    availabilityMode: text('availability_mode').notNull(),
    commerceMode: text('commerce_mode').notNull(),
    revenueMode: text('revenue_mode').notNull(),
    currency: text('currency').notNull(),
    shippingEnabled: boolean('shipping_enabled').notNull(),
    paymentMethods: json('payment_methods')
      .$type<string[]>()
      .notNull()
      .$defaultFn(() => []),
    commissionBps: int('commission_bps'),
    version: int('version').notNull().default(1),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    createdBy: varchar('created_by', { length: 36 }).references(() => users.id, {
      onDelete: 'set null',
    }),
    lockedAt: datetime('locked_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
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
export const categories = mysqlTable(
  'categories',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    // Self-reference typed to avoid the TS inference cycle while preserving the FK.
    parentId: varchar('parent_id', { length: 36 }).references(
      (): AnyMySqlColumn => categories.id,
      { onDelete: 'set null' },
    ),
    name: text('name').notNull(),
    slug: varchar('slug', { length: 191 }).notNull().unique(),
    icon: text('icon'),
    imagePath: text('image_path'),
    position: int('position').notNull().default(0),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
);

/** Reusable catalog metadata maintained by platform admins. */
export const brands = mysqlTable(
  'brands',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    name: text('name').notNull(),
    slug: varchar('slug', { length: 191 }).notNull().unique(),
    logoPath: text('logo_path'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
);

export const measurementUnits = mysqlTable(
  'measurement_units',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    name: text('name').notNull(),
    slug: varchar('slug', { length: 191 }).notNull().unique(),
    symbol: text('symbol').notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
);

export const catalogAttributes = mysqlTable(
  'catalog_attributes',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    name: text('name').notNull(),
    slug: varchar('slug', { length: 191 }).notNull().unique(),
    valueType: text('value_type').notNull().default('text'),
    options: json('options').$type<string[]>().notNull().$defaultFn(() => []),
    displayType: varchar('display_type', { length: 16 }).notNull().default('select'),
    showOnProduct: boolean('show_on_product').notNull().default(true),
    useInFilters: boolean('use_in_filters').notNull().default(true),
    useInVariants: boolean('use_in_variants').notNull().default(false),
    swatchSize: varchar('swatch_size', { length: 16 }).notNull().default('medium'),
    optionMetadata: json('option_metadata').$type<Record<string, { colorHex?: string; imagePath?: string }>>().notNull().$defaultFn(() => ({})),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    valueTypeChk: check('catalog_attributes_type_chk', sql`${t.valueType} in ('text', 'number', 'boolean', 'select')`),
    displayTypeChk: check('catalog_attributes_display_chk', sql`${t.displayType} in ('select', 'buttons', 'color', 'image')`),
    swatchSizeChk: check('catalog_attributes_swatch_size_chk', sql`${t.swatchSize} in ('small', 'medium', 'large')`),
  }),
);

export const categoryAttributes = mysqlTable(
  'category_attributes',
  {
    categoryId: varchar('category_id', { length: 36 }).notNull().references(() => categories.id, { onDelete: 'cascade' }),
    attributeId: varchar('attribute_id', { length: 36 }).notNull().references(() => catalogAttributes.id, { onDelete: 'cascade' }),
    position: int('position').notNull().default(0),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.categoryId, t.attributeId] }),
    attributeIdx: index('category_attributes_attribute_idx').on(t.attributeId, t.categoryId),
  }),
);

/** Products — vendor-owned; editorial state is separate from store eligibility. */
export const products = mysqlTable(
  'products',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    storeId: varchar('store_id', { length: 36 })
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    slug: varchar('slug', { length: 191 }).notNull().unique(),
    description: text('description').notNull().default(''),
    editorialStatus: text('editorial_status').notNull().default('draft'),
    shortDescription: text('short_description').notNull().default(''),
    attributeSettings: json('attribute_settings').$type<Array<{ attributeId: string; showOnProduct: boolean; useInVariants: boolean }>>(),
    reviewNote: text('review_note'),
    reviewedBy: varchar('reviewed_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: datetime('reviewed_at', { mode: 'date', fsp: 3 }),
    productType: text('product_type').notNull().default('simple'),
    showPrice: boolean('show_price').notNull().default(true),
    categoryId: varchar('category_id', { length: 36 }).references(() => categories.id, {
      onDelete: 'set null',
    }),
    brandId: varchar('brand_id', { length: 36 }).references(() => brands.id, { onDelete: 'set null' }),
    unitId: varchar('unit_id', { length: 36 }).references(() => measurementUnits.id, { onDelete: 'set null' }),
    cityId: varchar('city_id', { length: 36 }).references(() => cities.id, { onDelete: 'set null' }),
    availabilityState: text('availability_state').notNull().default('available'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    editorialChk: check(
      'products_editorial_chk',
      sql`${t.editorialStatus} in ('draft', 'pending_review', 'published', 'rejected', 'archived')`,
    ),
    productTypeChk: check('products_type_chk', sql`${t.productType} in ('simple', 'variable')`),
    availabilityChk: check(
      'products_availability_chk',
      sql`${t.availabilityState} in ('available', 'unavailable_hidden', 'coming_soon')`,
    ),
    storeIdx: index('products_store_idx').on(t.storeId),
    categoryIdx: index('products_category_idx').on(t.categoryId),
  }),
);

/** Variants — prices in integer minor units; stock columns only in QuantityTracked mode. */
export const variants = mysqlTable(
  'variants',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    productId: varchar('product_id', { length: 36 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: varchar('sku', { length: 191 }).notNull(),
    color: text('color'),
    size: text('size'),
    priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
    compareAtPriceMinor: bigint('compare_at_price_minor', { mode: 'number' }),
    stockOnHand: int('stock_on_hand'),
    stockReserved: int('stock_reserved'),
    position: int('position').notNull().default(0),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    skuUq: uniqueIndex('variants_product_sku_key').on(t.productId, t.sku),
    priceChk: check('variants_price_chk', sql`${t.priceMinor} between 0 and 9007199254740991`),
    compareAtPriceChk: check('variants_compare_at_price_chk', sql`${t.compareAtPriceMinor} IS NULL OR (${t.compareAtPriceMinor} > ${t.priceMinor} AND ${t.compareAtPriceMinor} <= 9007199254740991)`),
    stockChk: check(
      'variants_stock_pair_chk',
      sql`(${t.stockOnHand} IS NULL AND ${t.stockReserved} IS NULL) OR (${t.stockOnHand} IS NOT NULL AND ${t.stockReserved} IS NOT NULL AND ${t.stockOnHand} >= 0 AND ${t.stockReserved} >= 0)`,
    ),
  }),
);

/** Storefront presentation revisions are isolated from catalog and operating rules. */
export const variantAttributeValues = mysqlTable(
  'variant_attribute_values',
  {
    variantId: varchar('variant_id', { length: 36 }).notNull().references(() => variants.id, { onDelete: 'cascade' }),
    attributeId: varchar('attribute_id', { length: 36 }).notNull().references(() => catalogAttributes.id, { onDelete: 'restrict' }),
    value: varchar('value', { length: 500 }).notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.variantId, t.attributeId] }),
    attributeValueIdx: index('variant_attribute_values_filter_idx').on(t.attributeId, t.value, t.variantId),
  }),
);

export const storefrontCustomizationRevisions = mysqlTable(
  'storefront_customization_revisions',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    revision: int('revision').notNull().unique(),
    status: varchar('status', { length: 16 }).notNull(),
    document: json('document').$type<Record<string, unknown>>().notNull(),
    createdBy: varchar('created_by', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    publishedAt: datetime('published_at', { mode: 'date', fsp: 3 }),
  },
  (t) => ({
    statusChk: check('storefront_customization_revisions_status_chk', sql`${t.status} in ('draft', 'published', 'previous')`),
    statusIdx: index('storefront_customization_revisions_status_idx').on(t.status, t.revision),
  }),
);

export const storefrontCustomizationState = mysqlTable(
  'storefront_customization_state',
  {
    id: int('id').primaryKey(),
    draftRevisionId: varchar('draft_revision_id', { length: 36 }),
    publishedRevisionId: varchar('published_revision_id', { length: 36 }),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    draftRevisionFk: foreignKey({ name: 'customization_state_draft_fk', columns: [t.draftRevisionId], foreignColumns: [storefrontCustomizationRevisions.id] }).onDelete('set null'),
    publishedRevisionFk: foreignKey({ name: 'customization_state_published_fk', columns: [t.publishedRevisionId], foreignColumns: [storefrontCustomizationRevisions.id] }).onDelete('set null'),
  }),
);

export const productAttributeValues = mysqlTable(
  'product_attribute_values',
  {
    productId: varchar('product_id', { length: 36 }).notNull().references(() => products.id, { onDelete: 'cascade' }),
    attributeId: varchar('attribute_id', { length: 36 }).notNull().references(() => catalogAttributes.id, { onDelete: 'cascade' }),
    value: varchar('value', { length: 500 }).notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.productId, t.attributeId, t.value] }),
    attributeIdx: index('product_attribute_values_attribute_idx').on(t.attributeId),
  }),
);

/** Product images — files live under uploads/products/, references stay in DB. */
export const productImages = mysqlTable(
  'product_images',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    productId: varchar('product_id', { length: 36 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: int('byte_size').notNull(),
    sha256: text('sha256').notNull(),
    position: int('position').notNull().default(0),
    colorValue: varchar('color_value', { length: 80 }),
    variantId: varchar('variant_id', { length: 36 }).references(() => variants.id, { onDelete: 'set null' }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    productIdx: index('product_images_product_idx').on(t.productId),
  }),
);

/** Platform-defined cities for local discovery (admin-managed list). */
export const cities = mysqlTable(
  'cities',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    slug: varchar('slug', { length: 191 }).notNull().unique(),
    name: text('name').notNull(),
    normalizedName: varchar('normalized_name', { length: 191 })
      .generatedAlwaysAs(sql`lower(trim(regexp_replace(\`name\`, '[[:space:]]+', ' ')))`, { mode: 'stored' })
      .unique(),
    isActive: boolean('is_active').notNull().default(true),
    position: int('position').notNull().default(0),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
);

/** Stores — one per vendor user in v1; lifecycle enforced by store-state.ts. */
export const stores = mysqlTable(
  'stores',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    ownerUserId: varchar('owner_user_id', { length: 36 })
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: varchar('slug', { length: 191 }).notNull().unique(),
    description: text('description').notNull().default(''),
    logoPath: text('logo_path'),
    coverPath: text('cover_path'),
    status: text('status').notNull().default('registered'),
    cityId: varchar('city_id', { length: 36 }).references(() => cities.id, {
      onDelete: 'set null',
    }),
    contactChannels: json('contact_channels')
      .$type<Array<{ type: string; value: string }>>()
      .notNull()
      .$defaultFn(() => []),
    holdReason: text('hold_reason'),
    reviewNote: text('review_note'),
    reviewedBy: varchar('reviewed_by', { length: 36 }).references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: datetime('reviewed_at', { mode: 'date', fsp: 3 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    statusChk: check(
      'stores_status_chk',
      sql`${t.status} in ('registered', 'pending_review', 'approved', 'selling_enabled', 'on_hold', 'disabled')`,
    ),
    slugChk: check('stores_slug_chk', sql`length(${t.slug}) between 3 and 60`),
  }),
);

/** Aggregate-only customer contact-start events; never records message contents or customer identity. */
export const inquiryEvents = mysqlTable(
  'inquiry_events',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    storeId: varchar('store_id', { length: 36 }).notNull().references(() => stores.id, { onDelete: 'cascade' }),
    productId: varchar('product_id', { length: 36 }).notNull().references(() => products.id, { onDelete: 'cascade' }),
    variantId: varchar('variant_id', { length: 36 }).references(() => variants.id, { onDelete: 'set null' }),
    channelType: varchar('channel_type', { length: 24 }).notNull(),
    eventType: varchar('event_type', { length: 32 }).notNull().default('contact_started'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    storeDateIdx: index('inquiry_events_store_date_idx').on(t.storeId, t.createdAt),
    productDateIdx: index('inquiry_events_product_date_idx').on(t.productId, t.createdAt),
    eventTypeChk: check('inquiry_events_event_type_chk', sql`${t.eventType} = 'contact_started'`),
  }),
);

/** Append-only audit trail for sensitive actions. */
export const auditLog = mysqlTable('audit_log', {
  id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
  at: datetime('at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  actorUserId: varchar('actor_user_id', { length: 36 }),
  action: text('action').notNull(),
  entity: text('entity'),
  entityId: text('entity_id'),
  details: json('details'),
  ip: text('ip'),
});

/** Idempotency records for state-changing API calls (core contract, P1+). */
export const idempotencyKeys = mysqlTable(
  'idempotency_keys',
  {
    scope: varchar('scope', { length: 64 }).notNull(),
    key: varchar('key', { length: 191 }).notNull(),
    requestHash: text('request_hash').notNull(),
    responseStatus: int('response_status').notNull(),
    responseBody: json('response_body'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    expiresAt: datetime('expires_at', { mode: 'date', fsp: 3 }).notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.scope, t.key] }),
    statusChk: check(
      'idempotency_status_chk',
      sql`${t.responseStatus} between 100 and 599`,
    ),
  }),
);

/* ── P3 — Money, ledger, payment attempts, outbox ──────────────────
 * Ledger = Journal × Posting × Account. Every money movement is one
 * balanced journal (sum(debits) == sum(credits), integer minor units,
 * positive amounts only). Receipts are NOT postings — a receipt is
 * evidence attached to a journal reference, never a ledger line.
 * The database is the financial gate: journals post inside transactions.
 */

export const accounts = mysqlTable(
  'accounts',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    code: varchar('code', { length: 64 }).notNull().unique(),
    kind: text('kind').notNull(),
    label: text('label').notNull(),
    currency: text('currency').notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    kindChk: check(
      'accounts_kind_chk',
      sql`${t.kind} in ('asset', 'liability', 'equity', 'revenue', 'expense')`,
    ),
  }),
);

export const journals = mysqlTable(
  'journals',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    kind: text('kind').notNull(),
    reference: text('reference'),
    currency: text('currency').notNull(),
    occurredAt: datetime('occurred_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    metadata: json('metadata'),
    // NULL idempotency keys are allowed many times; a set key posts ONCE.
    idempotencyKey: varchar('idempotency_key', { length: 191 }).unique(),
    // Semantic fingerprint of {kind, reference, lines} — a replay with the
    // same key but different semantics is rejected, never silently accepted.
    idempotencyFingerprint: text('idempotency_fingerprint'),
  },
  (t) => ({
    kindChk: check(
      'journals_kind_chk',
      sql`${t.kind} in ('sale', 'refund', 'commission', 'subscription', 'withdrawal', 'adjustment')`,
    ),
  }),
);

export const postings = mysqlTable(
  'postings',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    journalId: varchar('journal_id', { length: 36 })
      .notNull()
      .references(() => journals.id, { onDelete: 'cascade' }),
    accountId: varchar('account_id', { length: 36 })
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    side: text('side').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    sideChk: check('postings_side_chk', sql`${t.side} in ('debit', 'credit')`),
    amountChk: check('postings_amount_chk', sql`${t.amountMinor} between 1 and 9007199254740991`),
    journalIdx: index('postings_journal_idx').on(t.journalId),
    accountIdx: index('postings_account_idx').on(t.accountId),
  }),
);

/** Single active PaymentOperation per attempt — state machine, no floats. */
/**
 * PaymentOperation — OUR money state for one commercial intent (single
 * active operation per intent, enforced by an indexed generated guard column.
 * ProviderAttempt — one call to a provider; many attempts may exist per
 * operation and they never move money by themselves.
 */
export const paymentOperations = mysqlTable(
  'payment_operations',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    intentType: varchar('intent_type', { length: 64 }).notNull(),
    intentId: varchar('intent_id', { length: 36 }).notNull(),
    method: text('method').notNull(),
    status: text('status').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    failureCode: text('failure_code'),
    capturedAt: datetime('captured_at', { mode: 'date', fsp: 3 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    metadata: json('metadata'),
    // MySQL/MariaDB do not have partial unique indexes. Inactive rows yield NULL
    // (which permits multiple terminal rows in UNIQUE); active rows yield 1.
    activeGuard: int('active_guard').generatedAlwaysAs(
      sql`CASE WHEN status IN ('pending', 'unknown') THEN 1 ELSE NULL END`,
    ),
  },
  (t) => ({
    statusChk: check(
      'payment_operations_status_chk',
      sql`${t.status} in ('pending', 'succeeded', 'failed', 'unknown')`,
    ),
    amountChk: check(
      'payment_operations_amount_chk',
      sql`${t.amountMinor} between 0 and 9007199254740991`,
    ),
    // Single ACTIVE operation per intent (pending|unknown are active).
    activeUq: uniqueIndex('payment_operations_active_uq').on(
      t.intentType,
      t.intentId,
      t.activeGuard,
    ),
  }),
);

/**
 * ProviderAttempt storage (table kept as `payment_attempts` for migration
 * continuity — rows are PROVIDER calls, never money state by themselves).
 */
export const providerAttempts = mysqlTable(
  'payment_attempts',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    operationId: varchar('operation_id', { length: 36 }).references(
      () => paymentOperations.id,
      { onDelete: 'cascade' },
    ),
    provider: text('provider').notNull(),
    providerRef: text('provider_ref'),
    status: text('status').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 191 }).notNull().unique(),
    failureCode: text('failure_code'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    metadata: json('metadata'),
  },
  (t) => ({
    statusChk: check(
      'provider_attempts_status_chk',
      sql`${t.status} in ('pending', 'succeeded', 'failed', 'unknown')`,
    ),
    amountChk: check('provider_attempts_amount_chk', sql`${t.amountMinor} between 0 and 9007199254740991`),
    opIdx: index('provider_attempts_op_idx').on(t.operationId),
  }),
);

/**
 * Consumer inbox — atomic processed marker scoped PER CONSUMER; dedupes
 * at-least-once redelivery for each consumer independently.
 */
export const inboxProcessed = mysqlTable(
  'inbox_processed',
  {
    eventId: varchar('event_id', { length: 36 }).notNull(),
    consumerId: varchar('consumer_id', { length: 128 }).notNull(),
    topic: text('topic').notNull(),
    processedAt: datetime('processed_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.eventId, t.consumerId] }),
  }),
);

/** Explicit reservation identity — one row per held variant quantity. */
export const reservations = mysqlTable(
  'reservations',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    orderId: varchar('order_id', { length: 36 })
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: varchar('variant_id', { length: 36 })
      .notNull()
      .references(() => variants.id, { onDelete: 'restrict' }),
    qty: int('qty').notNull(),
    status: varchar('status', { length: 32 }).notNull(),
    expiresAt: datetime('expires_at', { mode: 'date', fsp: 3 }).notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    releasedAt: datetime('released_at', { mode: 'date', fsp: 3 }),
  },
  (t) => ({
    statusChk: check(
      'reservations_status_chk',
      sql`${t.status} in ('active', 'committed', 'released', 'expired')`,
    ),
    qtyChk: check('reservations_qty_chk', sql`${t.qty} > 0`),
    orderIdx: index('reservations_order_idx').on(t.orderId),
    variantIdx: index('reservations_variant_idx').on(t.variantId),
    activeIdx: index('reservations_active_idx').on(t.status, t.expiresAt),
  }),
);

/** At-least-once outbox — serialized InnoDB lease claims and inbox dedupe. */
export const outboxEvents = mysqlTable(
  'outbox_events',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    topic: varchar('topic', { length: 191 }).notNull(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    payload: json('payload').notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    dispatchedAt: datetime('dispatched_at', { mode: 'date', fsp: 3 }),
    attempts: int('attempts').notNull().default(0),
    // Lease-based claim: a worker holds (claimToken, leaseUntil) until it
    // dispatches or the lease expires — crashed workers recover automatically.
    leaseUntil: datetime('lease_until', { mode: 'date', fsp: 3 }),
    claimToken: text('claim_token'),
  },
  (t) => ({
    topicIdx: index('outbox_events_topic_idx').on(t.topic, t.createdAt),
    pendingIdx: index('outbox_events_pending_idx').on(t.dispatchedAt),
    leaseIdx: index('outbox_events_lease_idx').on(t.leaseUntil),
  }),
);

/** Private message threads; threadKey is a non-null canonical hash for race-safe deduplication. */
export const messageThreads = mysqlTable(
  'message_threads',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    threadKey: varchar('thread_key', { length: 64 }).notNull(),
    kind: varchar('kind', { length: 32 }).notNull(),
    storeId: varchar('store_id', { length: 36 }).notNull().references(() => stores.id, { onDelete: 'restrict' }),
    customerUserId: varchar('customer_user_id', { length: 36 }).references(() => users.id, { onDelete: 'restrict' }),
    productId: varchar('product_id', { length: 36 }).references(() => products.id, { onDelete: 'set null' }),
    variantId: varchar('variant_id', { length: 36 }).references(() => variants.id, { onDelete: 'set null' }),
    productTitleSnapshot: text('product_title_snapshot'),
    variantSkuSnapshot: varchar('variant_sku_snapshot', { length: 191 }),
    createdByUserId: varchar('created_by_user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    status: varchar('status', { length: 16 }).notNull().default('open'),
    lastSequence: bigint('last_sequence', { mode: 'number', unsigned: true }).notNull().default(0),
    lastMessageAt: datetime('last_message_at', { mode: 'date', fsp: 3 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    threadKeyUq: uniqueIndex('message_threads_key_uq').on(t.threadKey),
    storeDateIdx: index('message_threads_store_date_idx').on(t.storeId, t.lastMessageAt),
    customerDateIdx: index('message_threads_customer_date_idx').on(t.customerUserId, t.lastMessageAt),
    kindStatusIdx: index('message_threads_kind_status_idx').on(t.kind, t.status, t.lastMessageAt),
    kindChk: check('message_threads_kind_chk', sql`${t.kind} in ('customer_vendor', 'vendor_admin')`),
    statusChk: check('message_threads_status_chk', sql`${t.status} in ('open', 'closed')`),
    sequenceChk: check('message_threads_sequence_chk', sql`${t.lastSequence} >= 0`),
    customerKindChk: check('message_threads_customer_kind_chk', sql`(${t.kind} = 'customer_vendor' AND ${t.customerUserId} IS NOT NULL) OR (${t.kind} = 'vendor_admin' AND ${t.customerUserId} IS NULL)`),
  }),
);

/** Per-user membership and durable read cursor. */
export const messageParticipants = mysqlTable(
  'message_participants',
  {
    threadId: varchar('thread_id', { length: 36 }).notNull().references(() => messageThreads.id, { onDelete: 'restrict' }),
    userId: varchar('user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    role: varchar('role', { length: 16 }).notNull(),
    lastReadSequence: bigint('last_read_sequence', { mode: 'number', unsigned: true }).notNull().default(0),
    lastReadAt: datetime('last_read_at', { mode: 'date', fsp: 3 }),
    joinedAt: datetime('joined_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.threadId, t.userId] }),
    userThreadIdx: index('message_participants_user_thread_idx').on(t.userId, t.threadId),
    roleChk: check('message_participants_role_chk', sql`${t.role} in ('customer', 'vendor', 'admin')`),
    readChk: check('message_participants_read_chk', sql`${t.lastReadSequence} >= 0`),
  }),
);

/** Ordered, idempotent message records; sequence is allocated under the thread row lock. */
export const messageEntries = mysqlTable(
  'message_entries',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    threadId: varchar('thread_id', { length: 36 }).notNull().references(() => messageThreads.id, { onDelete: 'restrict' }),
    sequenceNo: bigint('sequence_no', { mode: 'number', unsigned: true }).notNull(),
    senderUserId: varchar('sender_user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    body: text('body').notNull().default(''),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    sequenceUq: uniqueIndex('message_entries_sequence_uq').on(t.threadId, t.sequenceNo),
    idempotencyUq: uniqueIndex('message_entries_idempotency_uq').on(t.threadId, t.senderUserId, t.idempotencyKey),
    senderDateIdx: index('message_entries_sender_date_idx').on(t.senderUserId, t.createdAt),
    sequenceChk: check('message_entries_sequence_chk', sql`${t.sequenceNo} > 0`),
    bodyLengthChk: check('message_entries_body_length_chk', sql`char_length(${t.body}) <= 10000`),
  }),
);

/** Private opaque files. storageKey is never served by the public static route. */
export const messageAttachments = mysqlTable(
  'message_attachments',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    threadId: varchar('thread_id', { length: 36 }).notNull().references(() => messageThreads.id, { onDelete: 'restrict' }),
    entryId: varchar('entry_id', { length: 36 }).references(() => messageEntries.id, { onDelete: 'restrict' }),
    uploaderUserId: varchar('uploader_user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    storageKey: varchar('storage_key', { length: 80 }).notNull(),
    displayName: varchar('display_name', { length: 180 }).notNull(),
    mimeType: varchar('mime_type', { length: 32 }).notNull(),
    byteSize: int('byte_size').notNull(),
    sha256: varchar('sha256', { length: 64 }).notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    expiresAt: datetime('expires_at', { mode: 'date', fsp: 3 }),
  },
  (t) => ({
    entryIdx: index('message_attachments_entry_idx').on(t.entryId),
    threadUploaderIdx: index('message_attachments_thread_uploader_idx').on(t.threadId, t.uploaderUserId),
    storageUq: uniqueIndex('message_attachments_storage_uq').on(t.storageKey),
    sizeChk: check('message_attachments_size_chk', sql`${t.byteSize} between 1 and 5242880`),
    mimeChk: check('message_attachments_mime_chk', sql`${t.mimeType} in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')`),
  }),
);

/** Durable in-app notification rows, written atomically with a message. */
export const messageNotifications = mysqlTable(
  'message_notifications',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    recipientUserId: varchar('recipient_user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    threadId: varchar('thread_id', { length: 36 }).notNull().references(() => messageThreads.id, { onDelete: 'restrict' }),
    entryId: varchar('entry_id', { length: 36 }).notNull().references(() => messageEntries.id, { onDelete: 'restrict' }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    readAt: datetime('read_at', { mode: 'date', fsp: 3 }),
  },
  (t) => ({
    recipientEntryUq: uniqueIndex('message_notifications_recipient_entry_uq').on(t.recipientUserId, t.entryId),
    recipientUnreadIdx: index('message_notifications_recipient_unread_idx').on(t.recipientUserId, t.readAt, t.createdAt),
    threadDateIdx: index('message_notifications_thread_date_idx').on(t.threadId, t.createdAt),
  }),
);

/** User-submitted reports; one report per reporter and thread (no duplicate open rows). */
export const messageReports = mysqlTable(
  'message_reports',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    threadId: varchar('thread_id', { length: 36 }).notNull().references(() => messageThreads.id, { onDelete: 'restrict' }),
    reporterUserId: varchar('reporter_user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    reason: varchar('reason', { length: 2000 }).notNull(),
    status: varchar('status', { length: 16 }).notNull().default('open'),
    reviewedByUserId: varchar('reviewed_by_user_id', { length: 36 }).references(() => users.id, { onDelete: 'restrict' }),
    reviewedAt: datetime('reviewed_at', { mode: 'date', fsp: 3 }),
    reviewNote: varchar('review_note', { length: 2000 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    reporterThreadUq: uniqueIndex('message_reports_reporter_thread_uq').on(t.reporterUserId, t.threadId),
    statusDateIdx: index('message_reports_status_date_idx').on(t.status, t.createdAt),
    threadDateIdx: index('message_reports_thread_date_idx').on(t.threadId, t.createdAt),
    statusChk: check('message_reports_status_chk', sql`${t.status} in ('open', 'reviewed', 'dismissed')`),
    reasonChk: check('message_reports_reason_chk', sql`char_length(trim(${t.reason})) between 1 and 2000`),
  }),
);

/** Directional, thread-scoped blocking; any active block pauses both directions. */
export const messageBlocks = mysqlTable(
  'message_blocks',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    threadId: varchar('thread_id', { length: 36 }).notNull().references(() => messageThreads.id, { onDelete: 'restrict' }),
    blockerUserId: varchar('blocker_user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    blockedUserId: varchar('blocked_user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    relationshipUq: uniqueIndex('message_blocks_relationship_uq').on(t.threadId, t.blockerUserId, t.blockedUserId),
    threadIdx: index('message_blocks_thread_idx').on(t.threadId),
    actorIdx: index('message_blocks_actor_idx').on(t.blockerUserId, t.blockedUserId),
    distinctUsersChk: check('message_blocks_distinct_users_chk', sql`${t.blockerUserId} <> ${t.blockedUserId}`),
  }),
);

/** Cross-process fixed-window counters; app memory is never the rate-limit authority. */
export const messageRateLimits = mysqlTable(
  'message_rate_limits',
  {
    actorUserId: varchar('actor_user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'restrict' }),
    action: varchar('action', { length: 24 }).notNull(),
    windowStart: datetime('window_start', { mode: 'date', fsp: 3 }).notNull(),
    hits: int('hits').notNull().default(0),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.actorUserId, t.action, t.windowStart] }),
    cleanupIdx: index('message_rate_limits_updated_idx').on(t.updatedAt),
    hitsChk: check('message_rate_limits_hits_chk', sql`${t.hits} >= 0`),
  }),
);

/* ── P3 — Orders & checkout (commercial journey) ─────────────────── */
export const orders = mysqlTable(
  'orders',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    storeId: varchar('store_id', { length: 36 })
      .notNull()
      .references(() => stores.id, { onDelete: 'restrict' }),
    buyerUserId: varchar('buyer_user_id', { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: text('status').notNull(),
    totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    commissionBps: int('commission_bps').notNull(),
    vendorShareMinor: bigint('vendor_share_minor', { mode: 'number' }).notNull(),
    platformShareMinor: bigint('platform_share_minor', { mode: 'number' }).notNull(),
    quoteHash: text('quote_hash').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 191 }).unique(),
    failureReason: text('failure_reason'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => ({
    statusChk: check(
      'orders_status_chk',
      sql`${t.status} in ('pending_payment', 'paid', 'cancelled')`,
    ),
    sharesChk: check(
      'orders_shares_chk',
      sql`${t.totalMinor} between 0 and 9007199254740991 AND ${t.vendorShareMinor} between 0 and 9007199254740991 AND ${t.platformShareMinor} between 0 and 9007199254740991 AND ${t.vendorShareMinor} + ${t.platformShareMinor} = ${t.totalMinor}`,
    ),
    storeIdx: index('orders_store_idx').on(t.storeId),
    buyerIdx: index('orders_buyer_idx').on(t.buyerUserId),
  }),
);

export const orderItems = mysqlTable(
  'order_items',
  {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID()),
    orderId: varchar('order_id', { length: 36 })
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: varchar('variant_id', { length: 36 })
      .notNull()
      .references(() => variants.id, { onDelete: 'restrict' }),
    qty: int('qty').notNull(),
    unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
    lineTotalMinor: bigint('line_total_minor', { mode: 'number' }).notNull(),
    // Fixed per-line store snapshot — multi-vendor carts split shares by
    // this identity (never by the order's first line).
    storeId: varchar('store_id', { length: 36 })
      .notNull()
      .references(() => stores.id, { onDelete: 'restrict' }),
  },
  (t) => ({
    qtyChk: check('order_items_qty_chk', sql`${t.qty} > 0`),
    storeIdx: index('order_items_store_idx').on(t.storeId),
    priceChk: check(
      'order_items_price_chk',
      sql`${t.unitPriceMinor} between 0 and 9007199254740991 and ${t.lineTotalMinor} between 0 and 9007199254740991`,
    ),
    variantUq: uniqueIndex('order_items_variant_uq').on(t.orderId, t.variantId),
    variantIdx: index('order_items_variant_idx').on(t.variantId),
  }),
);
