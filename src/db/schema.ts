/** Historical PostgreSQL schema retained for migration/rollback comparison only.
 * Active runtime and Drizzle configuration use schema.mysql.ts.
 */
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
    icon: text('icon'),
    imagePath: text('image_path'),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

/** Reusable catalog metadata maintained by platform admins. */
export const brands = pgTable(
  'brands',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    logoPath: text('logo_path'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

export const measurementUnits = pgTable(
  'measurement_units',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    symbol: text('symbol').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

export const catalogAttributes = pgTable(
  'catalog_attributes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    valueType: text('value_type').notNull().default('text'),
    options: jsonb('options').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    valueTypeChk: check('catalog_attributes_type_chk', sql`${t.valueType} in ('text', 'number', 'boolean', 'select')`),
  }),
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
    productType: text('product_type').notNull().default('simple'),
    showPrice: boolean('show_price').notNull().default(true),
    categoryId: uuid('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    brandId: uuid('brand_id').references(() => brands.id, { onDelete: 'set null' }),
    unitId: uuid('unit_id').references(() => measurementUnits.id, { onDelete: 'set null' }),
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

export const productAttributeValues = pgTable(
  'product_attribute_values',
  {
    productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
    attributeId: uuid('attribute_id').notNull().references(() => catalogAttributes.id, { onDelete: 'cascade' }),
    value: text('value').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.productId, t.attributeId] }),
    attributeIdx: index('product_attribute_values_attribute_idx').on(t.attributeId),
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

/* ── P3 — Money, ledger, payment attempts, outbox ──────────────────
 * Ledger = Journal × Posting × Account. Every money movement is one
 * balanced journal (sum(debits) == sum(credits), integer minor units,
 * positive amounts only). Receipts are NOT postings — a receipt is
 * evidence attached to a journal reference, never a ledger line.
 * PostgreSQL is the financial gate: journals post inside transactions.
 */

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull().unique(),
    kind: text('kind').notNull(),
    label: text('label').notNull(),
    currency: text('currency').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    kindChk: check(
      'accounts_kind_chk',
      sql`${t.kind} in ('asset', 'liability', 'equity', 'revenue', 'expense')`,
    ),
  }),
);

export const journals = pgTable(
  'journals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').notNull(),
    reference: text('reference'),
    currency: text('currency').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    metadata: jsonb('metadata'),
    // NULL idempotency keys are allowed many times; a set key posts ONCE.
    idempotencyKey: text('idempotency_key').unique(),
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

export const postings = pgTable(
  'postings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    journalId: uuid('journal_id')
      .notNull()
      .references(() => journals.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    side: text('side').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    sideChk: check('postings_side_chk', sql`${t.side} in ('debit', 'credit')`),
    amountChk: check('postings_amount_chk', sql`${t.amountMinor} > 0`),
    journalIdx: index('postings_journal_idx').on(t.journalId),
    accountIdx: index('postings_account_idx').on(t.accountId),
  }),
);

/** Single active PaymentOperation per attempt — state machine, no floats. */
/**
 * PaymentOperation — OUR money state for one commercial intent (single
 * active operation per intent, enforced by a partial unique index).
 * ProviderAttempt — one call to a provider; many attempts may exist per
 * operation and they never move money by themselves.
 */
export const paymentOperations = pgTable(
  'payment_operations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentType: text('intent_type').notNull(),
    intentId: uuid('intent_id').notNull(),
    method: text('method').notNull(),
    status: text('status').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    failureCode: text('failure_code'),
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    metadata: jsonb('metadata'),
  },
  (t) => ({
    statusChk: check(
      'payment_operations_status_chk',
      sql`${t.status} in ('pending', 'succeeded', 'failed', 'unknown')`,
    ),
    amountChk: check(
      'payment_operations_amount_chk',
      sql`${t.amountMinor} >= 0`,
    ),
    // Single ACTIVE operation per intent (pending|unknown are active).
    activeUq: uniqueIndex('payment_operations_active_uq').on(
      t.intentType,
      t.intentId,
    ).where(sql`${t.status} in ('pending', 'unknown')`),
  }),
);

/**
 * ProviderAttempt storage (table kept as `payment_attempts` for migration
 * continuity — rows are PROVIDER calls, never money state by themselves).
 */
export const providerAttempts = pgTable(
  'payment_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    operationId: uuid('operation_id').references(
      () => paymentOperations.id,
      { onDelete: 'cascade' },
    ),
    provider: text('provider').notNull(),
    providerRef: text('provider_ref'),
    status: text('status').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    failureCode: text('failure_code'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    metadata: jsonb('metadata'),
  },
  (t) => ({
    statusChk: check(
      'provider_attempts_status_chk',
      sql`${t.status} in ('pending', 'succeeded', 'failed', 'unknown')`,
    ),
    amountChk: check('provider_attempts_amount_chk', sql`${t.amountMinor} >= 0`),
    opIdx: index('provider_attempts_op_idx').on(t.operationId),
  }),
);

/**
 * Consumer inbox — atomic processed marker scoped PER CONSUMER; dedupes
 * at-least-once redelivery for each consumer independently.
 */
export const inboxProcessed = pgTable(
  'inbox_processed',
  {
    eventId: uuid('event_id').notNull(),
    consumerId: text('consumer_id').notNull(),
    topic: text('topic').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.eventId, t.consumerId] }),
  }),
);

/** Explicit reservation identity — one row per held variant quantity. */
export const reservations = pgTable(
  'reservations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'restrict' }),
    qty: integer('qty').notNull(),
    status: text('status').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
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

/** At-least-once outbox — rows are claimed with SKIP LOCKED and deduped by consumers. */
export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    topic: text('topic').notNull(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    // Lease-based claim: a worker holds (claimToken, leaseUntil) until it
    // dispatches or the lease expires — crashed workers recover automatically.
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    claimToken: text('claim_token'),
  },
  (t) => ({
    topicIdx: index('outbox_events_topic_idx').on(t.topic, t.createdAt),
    pendingIdx: index('outbox_events_pending_idx').on(t.dispatchedAt),
    leaseIdx: index('outbox_events_lease_idx').on(t.leaseUntil),
  }),
);

/* ── P3 — Orders & checkout (commercial journey) ─────────────────── */
export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'restrict' }),
    buyerUserId: uuid('buyer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: text('status').notNull(),
    totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    commissionBps: integer('commission_bps').notNull(),
    vendorShareMinor: bigint('vendor_share_minor', { mode: 'number' }).notNull(),
    platformShareMinor: bigint('platform_share_minor', { mode: 'number' }).notNull(),
    quoteHash: text('quote_hash').notNull(),
    idempotencyKey: text('idempotency_key').unique(),
    failureReason: text('failure_reason'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    statusChk: check(
      'orders_status_chk',
      sql`${t.status} in ('pending_payment', 'paid', 'cancelled')`,
    ),
    sharesChk: check(
      'orders_shares_chk',
      sql`${t.vendorShareMinor} + ${t.platformShareMinor} = ${t.totalMinor}`,
    ),
    storeIdx: index('orders_store_idx').on(t.storeId),
    buyerIdx: index('orders_buyer_idx').on(t.buyerUserId),
  }),
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'restrict' }),
    qty: integer('qty').notNull(),
    unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
    lineTotalMinor: bigint('line_total_minor', { mode: 'number' }).notNull(),
    // Fixed per-line store snapshot — multi-vendor carts split shares by
    // this identity (never by the order's first line).
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'restrict' }),
  },
  (t) => ({
    qtyChk: check('order_items_qty_chk', sql`${t.qty} > 0`),
    storeIdx: index('order_items_store_idx').on(t.storeId),
    priceChk: check(
      'order_items_price_chk',
      sql`${t.unitPriceMinor} >= 0 and ${t.lineTotalMinor} >= 0`,
    ),
    variantUq: uniqueIndex('order_items_variant_uq').on(t.orderId, t.variantId),
    variantIdx: index('order_items_variant_idx').on(t.variantId),
  }),
);
