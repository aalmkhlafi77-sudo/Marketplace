import type { FastifyInstance } from 'fastify';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  accounts,
  orderItems,
  orders,
  paymentOperations,
  products,
  providerAttempts,
  reservations,
  stores,
  variants,
  outboxEvents,
} from '../../../db/schema.js';
import { AppError, badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/pg-errors.js';
import { stableHash } from '../../../server/idempotency.js';
import type { Db } from '../../../server/db.js';
import { applyBps, assertMinorInt, largestRemainder } from '../../../shared/money.js';
import { getProfile } from '../../core/profile-read.js';
import { postJournal } from '../../finance/ledger.js';
import { enqueueOutbox } from '../../finance/outbox.js';

const MAX = BigInt(Number.MAX_SAFE_INTEGER);
/** Reservation TTL — expired holds are released by expireReservations(). */
const RESERVATION_TTL_MS = 15 * 60_000;

const itemsSchema = z
  .array(
    z.object({
      variantId: z.string().uuid(),
      qty: z.number().int().min(1).max(1000),
    }),
  )
  .min(1)
  .max(50);

const quoteSchema = z.object({ items: itemsSchema });
const orderSchema = z.object({
  quoteHash: z.string().min(8).max(200),
  items: itemsSchema,
});

interface ResolvedQuote {
  currency: string;
  commissionBps: number;
  lines: Array<{
    variantId: string;
    qty: number;
    unitPriceMinor: number;
    lineTotalMinor: number;
    storeId: string;
    storeSlug: string;
  }>;
  totalMinor: number;
  commissionMinor: number;
  vendorShareMinor: number;
  quoteHash: string;
}

/**
 * Resolves a quote against CURRENT data — optionally locking variant rows
 * (FOR UPDATE, sorted by id to avoid deadlocks) so stock checks and the
 * quote hash are valid under concurrency.
 */
async function resolveQuote(
  db: Db,
  items: Array<{ variantId: string; qty: number }>,
  options: { lock: boolean },
): Promise<ResolvedQuote> {
  const seen = new Set<string>();
  for (const it of items) {
    if (seen.has(it.variantId)) {
      throw badRequest('DUPLICATE_VARIANT', 'each variant appears at most once');
    }
    seen.add(it.variantId);
  }
  const ordered = [...items].sort((a, b) =>
    a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0,
  );
  const ids = ordered.map((i) => i.variantId);

  const profile = await getProfile(db);
  if (!profile) throw badRequest('NOT_FOUNDED', 'platform profile not founded');
  if (profile.commerceMode === 'direct_contact') {
    // DirectContact has no in-platform checkout/reservations at all.
    throw badRequest(
      'DIRECT_CONTACT_NO_CHECKOUT',
      'DirectContact mode blocks quote/order/reservation',
    );
  }
  if (profile.availabilityMode !== 'quantity') {
    throw badRequest('CHECKOUT_NOT_SUPPORTED', 'checkout requires QuantityTracked mode');
  }
  if (!profile.paymentMethods.includes('manual')) {
    throw badRequest(
      'PAYMENT_NOT_QUALIFIED',
      'no enabled payment method for this platform',
    );
  }
  const currency = profile.currency;
  const commissionBps =
    profile.revenueMode === 'commission' ? (profile.commissionBps ?? 0) : 0;

  let query = db
    .select({
      variant: variants,
      product: products,
      store: stores,
    })
    .from(variants)
    .innerJoin(products, eq(variants.productId, products.id))
    .innerJoin(stores, eq(products.storeId, stores.id))
    .where(inArray(variants.id, ids));
  if (options.lock) {
    query = query.orderBy(asc(variants.id)).for('update') as typeof query;
  }
  const rows = await query;
  if (rows.length !== ids.length) {
    throw badRequest('VARIANT_NOT_FOUND', 'one or more variants do not exist');
  }

  let total = 0n;
  const lines: ResolvedQuote['lines'] = [];
  for (const it of ordered) {
    const row = rows.find((r) => r.variant.id === it.variantId)!;
    if (row.product.editorialStatus !== 'published') {
      throw badRequest('PRODUCT_NOT_PUBLISHED', 'product is not published');
    }
    // storeVisiblePublicly is a VISIBILITY rule, not a purchase permission:
    // only selling_enabled stores may sell NEW orders (on_hold/approved/
    // disabled are blocked even though on_hold stays publicly visible).
    if (row.store.status !== 'selling_enabled') {
      throw badRequest('STORE_NOT_SELLING', 'store is not enabled for sales');
    }
    if (row.product.availabilityState !== 'available') {
      throw badRequest('NOT_AVAILABLE', 'product is not available for purchase');
    }
    const onHand = row.variant.stockOnHand;
    const reserved = row.variant.stockReserved;
    if (onHand === null || reserved === null) {
      throw badRequest('STOCK_NOT_TRACKED', 'variant has no tracked stock');
    }
    if (onHand - reserved < it.qty) {
      throw badRequest(
        'INSUFFICIENT_STOCK',
        `variant ${row.variant.sku}: available ${onHand - reserved}, requested ${it.qty}`,
      );
    }
    const unit = row.variant.priceMinor;
    const lineTotal = unit * it.qty;
    assertMinorInt(lineTotal, 'line total');
    total += BigInt(lineTotal);
    lines.push({
      variantId: it.variantId,
      qty: it.qty,
      unitPriceMinor: unit,
      lineTotalMinor: lineTotal,
      storeId: row.store.id,
      storeSlug: row.store.slug,
    });
  }
  if (total > MAX) {
    throw badRequest('AMOUNT_OVERFLOW', 'order total exceeds safe integer range');
  }
  if (total === 0n) {
    throw badRequest('ORDER_ZERO_TOTAL', 'zero-total orders are not supported');
  }

  const totalMinor = Number(total);
  const commissionMinor = commissionBps > 0 ? applyBps(totalMinor, commissionBps) : 0;
  const vendorShareMinor = totalMinor - commissionMinor;
  if (vendorShareMinor < 0) {
    throw badRequest('COMMISSION_EXCEEDS_TOTAL', 'commission exceeds order total');
  }

  const quoteHash = stableHash({
    currency,
    commissionBps,
    lines: lines.map((l) => ({
      variantId: l.variantId,
      qty: l.qty,
      unitPriceMinor: l.unitPriceMinor,
    })),
  });

  return {
    currency,
    commissionBps,
    lines,
    totalMinor,
    commissionMinor,
    vendorShareMinor,
    quoteHash,
  };
}

async function ensureAccount(
  db: Db,
  code: string,
  kind: string,
  label: string,
  currency: string,
): Promise<string> {
  // SELECT first: a unique violation inside an open PostgreSQL transaction
  // aborts it (25P02), so we must not probe-by-insert mid-txn.
  const existing = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.code, code))
    .limit(1);
  if (existing[0]) return existing[0].id;
  try {
    const [row] = await db
      .insert(accounts)
      .values({ code, kind, label, currency })
      .returning({ id: accounts.id });
    return row!.id;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    throw conflict('ACCOUNT_RACE', 'account created concurrently — retry');
  }
}

function serializeOrder(row: typeof orders.$inferSelect, items: typeof orderItems.$inferSelect[]) {
  return {
    id: row.id,
    storeId: row.storeId,
    status: row.status,
    totalMinor: row.totalMinor,
    currency: row.currency,
    commissionBps: row.commissionBps,
    vendorShareMinor: row.vendorShareMinor,
    platformShareMinor: row.platformShareMinor,
    quoteHash: row.quoteHash,
    failureReason: row.failureReason,
    createdAt: row.createdAt.toISOString(),
    items: items.map((i) => ({
      variantId: i.variantId,
      qty: i.qty,
      unitPriceMinor: i.unitPriceMinor,
      lineTotalMinor: i.lineTotalMinor,
    })),
  };
}

function serializeOperation(row: typeof paymentOperations.$inferSelect) {
  return {
    id: row.id,
    intentType: row.intentType,
    intentId: row.intentId,
    method: row.method,
    status: row.status,
    amountMinor: row.amountMinor,
    currency: row.currency,
    failureCode: row.failureCode,
    capturedAt: row.capturedAt?.toISOString() ?? null,
  };
}

export function registerCheckoutRoutes(app: FastifyInstance): void {
  // ── Quote (read-only, no side effects) ─────────────────────────────
  app.post('/checkout/quote', async (req) => {
    requireRole(req, 'customer');
    const input = parse(quoteSchema, req.body);
    const quote = await resolveQuote(app.db, input.items, { lock: false });
    return {
      quoteHash: quote.quoteHash,
      currency: quote.currency,
      lines: quote.lines.map((l) => ({
        variantId: l.variantId,
        qty: l.qty,
        unitPriceMinor: l.unitPriceMinor,
        lineTotalMinor: l.lineTotalMinor,
      })),
      totals: {
        totalMinor: quote.totalMinor,
        commissionBps: quote.commissionBps,
        commissionMinor: quote.commissionMinor,
        vendorShareMinor: quote.vendorShareMinor,
      },
    };
  });

  // ── Order creation (reserve stock + pending operation, one txn) ────
  app.post('/checkout/orders', async (req, reply) => {
    const auth = requireRole(req, 'customer');
    const input = parse(orderSchema, req.body);
    const rawKey = req.headers['idempotency-key'];
    // Scope = actor + purpose: two buyers may use the same raw key and each
    // gets their OWN order; a key can never leak across owners.
    const key =
      typeof rawKey === 'string' && rawKey.trim().length >= 1
        ? `cust:${auth.user.id}:checkout:${rawKey.trim().slice(0, 160)}`
        : null;

    type OrderBody = {
      order: ReturnType<typeof serializeOrder>;
      operation: ReturnType<typeof serializeOperation>;
      replayed: boolean;
    };

    async function create(attempt = 0): Promise<OrderBody> {
      try {
        return await app.db.transaction(async (tx): Promise<OrderBody> => {
          if (key) {
            const existing = await tx
              .select()
              .from(orders)
              .where(eq(orders.idempotencyKey, key))
              .for('update')
              .limit(1);
            const row = existing[0];
            if (row) {
              // Exact replay: stored result returned as-is — NO re-pricing,
              // NO current stock check. Payload equality = hash match AND
              // (variant,qty) tuples equal to the stored items (pure
              // comparison — never re-reads current prices).
              const items = await tx
                .select()
                .from(orderItems)
                .where(eq(orderItems.orderId, row.id));
              const storedTuples = items
                .map((i) => `${i.variantId}x${i.qty}`)
                .sort()
                .join('|');
              const submittedTuples = input.items
                .map((i) => `${i.variantId}x${i.qty}`)
                .sort()
                .join('|');
              if (
                row.quoteHash !== input.quoteHash ||
                row.buyerUserId !== auth.user.id ||
                storedTuples !== submittedTuples
              ) {
                throw conflict(
                  'IDEMPOTENCY_KEY_REUSED',
                  'idempotency key already used with a different order',
                );
              }
              const opRows = await tx
                .select()
                .from(paymentOperations)
                .where(
                  and(
                    eq(paymentOperations.intentType, 'order'),
                    eq(paymentOperations.intentId, row.id),
                  ),
                )
                .limit(1);
              return {
                order: serializeOrder(row, items),
                operation: serializeOperation(opRows[0]!),
                replayed: true,
              };
            }
          }

          const quote = await resolveQuote(tx as unknown as Db, input.items, {
            lock: true,
          });
          if (quote.quoteHash !== input.quoteHash) {
            // workorder/17v2: stale or tampered quote → 422
            throw new AppError(422, 'QUOTE_MISMATCH', 'quote hash does not match current prices');
          }

          const [order] = await tx
            .insert(orders)
            .values({
              storeId: quote.lines[0]!.storeId,
              buyerUserId: auth.user.id,
              status: 'pending_payment',
              totalMinor: quote.totalMinor,
              currency: quote.currency,
              commissionBps: quote.commissionBps,
              vendorShareMinor: quote.vendorShareMinor,
              platformShareMinor: quote.commissionMinor,
              quoteHash: quote.quoteHash,
              idempotencyKey: key,
            })
            .returning();
          if (!order) throw badRequest('ORDER_FAILED', 'order insert failed');

          for (const line of quote.lines) {
            await tx.insert(orderItems).values({
              orderId: order.id,
              variantId: line.variantId,
              qty: line.qty,
              unitPriceMinor: line.unitPriceMinor,
              lineTotalMinor: line.lineTotalMinor,
              storeId: line.storeId, // fixed per-line snapshot
            });
            // Reserve stock (quantity held, NOT consumed — commit happens
            // only on capture; release on failure/expiry/cancel).
            await tx
              .update(variants)
              .set({
                stockReserved: sql`${variants.stockReserved} + ${line.qty}`,
              })
              .where(eq(variants.id, line.variantId));
            // Every reservation has its own identity + TTL.
            await tx.insert(reservations).values({
              orderId: order.id,
              variantId: line.variantId,
              qty: line.qty,
              status: 'active',
              expiresAt: new Date(Date.now() + RESERVATION_TTL_MS),
            });
          }

          const [operation] = await tx
            .insert(paymentOperations)
            .values({
              intentType: 'order',
              intentId: order.id,
              method: 'manual',
              status: 'pending',
              amountMinor: quote.totalMinor,
              currency: quote.currency,
              metadata: { storeId: order.storeId },
            })
            .returning();
          if (!operation) {
            throw badRequest('PAYMENT_FAILED', 'operation insert failed');
          }

          await tx.insert(outboxEvents).values(outboxInsertRow('order.created', order.id, {
            orderId: order.id,
            storeId: order.storeId,
            totalMinor: order.totalMinor,
            currency: order.currency,
          }));

          await writeAudit(tx as unknown as Db, {
            actorUserId: auth.user.id,
            action: 'order.created',
            entity: 'order',
            entityId: order.id,
            details: { totalMinor: order.totalMinor, items: quote.lines.length },
            ip: auditIp(req),
          });

          const items = await tx
            .select()
            .from(orderItems)
            .where(eq(orderItems.orderId, order.id));
          return {
            order: serializeOrder(order, items),
            operation: serializeOperation(operation),
            replayed: false,
          };
        });
      } catch (err) {
        if (isUniqueViolation(err) && key) {
          const rows = await app.db
            .select()
            .from(orders)
            .where(eq(orders.idempotencyKey, key))
            .limit(1);
          const row = rows[0];
          if (row) {
            const items = await app.db
              .select()
              .from(orderItems)
              .where(eq(orderItems.orderId, row.id));
            const storedTuples = items
              .map((i) => `${i.variantId}x${i.qty}`)
              .sort()
              .join('|');
            const submittedTuples = input.items
              .map((i) => `${i.variantId}x${i.qty}`)
              .sort()
              .join('|');
            if (
              row.quoteHash !== input.quoteHash ||
              row.buyerUserId !== auth.user.id ||
              storedTuples !== submittedTuples
            ) {
              throw conflict(
                'IDEMPOTENCY_KEY_REUSED',
                'idempotency key already used with a different order',
              );
            }
            const opRows = await app.db
              .select()
              .from(paymentOperations)
              .where(
                and(
                  eq(paymentOperations.intentType, 'order'),
                  eq(paymentOperations.intentId, row.id),
                ),
              )
              .limit(1);
            return {
              order: serializeOrder(row, items),
              operation: serializeOperation(opRows[0]!),
              replayed: true,
            };
          }
          if (attempt === 0) return create(1);
          throw conflict('IDEMPOTENCY_IN_PROGRESS', 'concurrent order — retry');
        }
        throw err;
      }
    }

    const result = await create();
    reply.code(result.replayed ? 200 : 201);
    return result;
  });

  app.get('/checkout/orders/:id', async (req, reply) => {
    const auth = requireRole(req, 'customer', 'admin');
    const { id } = req.params as { id: string };
    const rows = await app.db.select().from(orders).where(eq(orders.id, id)).limit(1);
    const order = rows[0];
    if (!order) throw notFound('ORDER_NOT_FOUND', 'order not found');
    if (order.buyerUserId !== auth.user.id && auth.user.role !== 'admin') {
      reply.code(404);
      return { error: { code: 'ORDER_NOT_FOUND', order: 'order not found' } };
    }
    const items = await app.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));
    const opRows = await app.db
      .select()
      .from(paymentOperations)
      .where(
        and(eq(paymentOperations.intentType, 'order'), eq(paymentOperations.intentId, order.id)),
      );
    return {
      order: serializeOrder(order, items),
      operations: opRows.map(serializeOperation),
    };
  });

  // ── PaymentOperation lifecycle (PlatformAdmin = admin) ─────────────
  app.get('/admin/payments/:operationId', async (req) => {
    requireRole(req, 'admin');
    const { operationId } = req.params as { operationId: string };
    const rows = await app.db
      .select()
      .from(paymentOperations)
      .where(eq(paymentOperations.id, operationId))
      .limit(1);
    const op = rows[0];
    if (!op) throw notFound('OPERATION_NOT_FOUND', 'payment operation not found');
    const attempts = await app.db
      .select()
      .from(providerAttempts)
      .where(eq(providerAttempts.operationId, op.id));
    return {
      operation: serializeOperation(op),
      providerAttempts: attempts.map((a) => ({
        id: a.id,
        provider: a.provider,
        status: a.status,
        amountMinor: a.amountMinor,
        failureCode: a.failureCode,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  });

  const confirmSchema = z.object({
    proofRef: z.string().min(4).max(100).optional(),
    sandbox: z.boolean().default(true),
    resolution: z.enum(['re_reserve', 'settlement_pending']).optional(),
  });

  app.post('/admin/payments/:operationId/confirm', async (req) => {
    const auth = requireRole(req, 'admin');
    const { operationId } = req.params as { operationId: string };
    const input = parse(confirmSchema, req.body);
    const runConfirm = (): Promise<unknown> => app.db.transaction(async (tx) => {
      const locked = await tx
        .select()
        .from(paymentOperations)
        .where(eq(paymentOperations.id, operationId))
        .for('update')
        .limit(1);
      const op = locked[0];
      if (!op) throw notFound('OPERATION_NOT_FOUND', 'payment operation not found');

      if (op.status === 'succeeded') {
        // Capture is final — a second confirm NEVER captures again.
        return { operation: serializeOperation(op), alreadyCaptured: true };
      }
      if (op.status === 'failed') {
        // Late provider success: without evidence it stays a hard409; with a
        // matching proofRef + explicit resolution we RECORD the exception
        // (attempt + audit + outbox with settlement path) — never silently.
        if (!input.resolution) {
          throw conflict(
            'PROVIDER_LATE_SUCCESS',
            'operation already failed — provide proofRef + resolution to record the late success',
          );
        }
        if (input.resolution === 're_reserve') {
          // attempt to re-reserve below; evidence is recorded either way
        }
      }
      if (op.intentType !== 'order') {
        throw badRequest('UNSUPPORTED_INTENT', 'only order intents are supported');
      }

      const orderRows = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, op.intentId))
        .for('update')
        .limit(1);
      const order = orderRows[0];
      if (!order) throw notFound('ORDER_NOT_FOUND', 'order not found');
      const latePath = op.status === 'failed' && order.status === 'cancelled';
      if (order.status !== 'pending_payment' && !latePath) {
        throw conflict('ORDER_NOT_ACTIVE', `order is ${order.status}`);
      }

      const items = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id))
        .orderBy(asc(orderItems.id));

      if (op.status === 'failed') {
        // ── Late success WITH proof — record exception + resolution path ──
        await tx.insert(providerAttempts).values({
          operationId: op.id,
          provider: 'manual',
          providerRef: input.proofRef,
          status: 'succeeded',
          amountMinor: op.amountMinor,
          currency: op.currency,
          idempotencyKey: `manual-late:${input.sandbox ? 'sbx' : 'live'}:${input.proofRef}`,
          metadata: { sandbox: input.sandbox, source: 'late_provider_success' },
        });
        await writeAudit(tx as unknown as Db, {
          actorUserId: auth.user.id,
          action: 'payment.late_success',
          entity: 'payment_operation',
          entityId: op.id,
          details: { proofRef: input.proofRef, resolution: input.resolution },
          ip: auditIp(req),
        });
        await tx.insert(outboxEvents).values({
          topic: 'payment.late_success',
          aggregateType: 'payment',
          aggregateId: op.id,
          payload: {
            operationId: op.id,
            orderId: order.id,
            proofRef: input.proofRef,
            resolution: input.resolution,
            sandbox: input.sandbox,
          },
        });

        if (input.resolution === 'settlement_pending') {
          return {
            lateSuccess: true,
            path: 'settlement_pending',
            operation: serializeOperation(op),
          };
        }

        // resolution = re_reserve: atomically take the units back IF free.
        let reReserved = true;
        for (const item of items) {
          const got = await tx
            .update(variants)
            .set({ stockReserved: sql`${variants.stockReserved} + ${item.qty}` })
            .where(
              and(
                eq(variants.id, item.variantId),
                sql`${variants.stockOnHand} - ${variants.stockReserved} >= ${item.qty}`,
              ),
            )
            .returning({ id: variants.id });
          if (got.length === 0) {
            reReserved = false;
            break;
          }
        }
        if (reReserved) {
          for (const item of items) {
            await tx.insert(reservations).values({
              orderId: order.id,
              variantId: item.variantId,
              qty: item.qty,
              status: 'active',
              expiresAt: new Date(Date.now() + RESERVATION_TTL_MS),
            });
          }
          await tx
            .update(orders)
            .set({ status: 'pending_payment', updatedAt: new Date() })
            .where(eq(orders.id, order.id));
          const [newOp] = await tx
            .insert(paymentOperations)
            .values({
              intentType: 'order',
              intentId: order.id,
              method: 'manual',
              status: 'pending',
              amountMinor: op.amountMinor,
              currency: op.currency,
              metadata: { revivedFrom: op.id },
            })
            .returning();
          return {
            lateSuccess: true,
            path: 're_reserved',
            newOperationId: newOp!.id,
            operation: serializeOperation(op),
          };
        }
        // Units already sold to someone else — no double sale. Evidence is
        // committed; caller returns409 STOCK_UNAVAILABLE with recorded flag.
        return {
          lateSuccess: true,
          path: 'settlement_required',
          stockUnavailable: true,
          operation: serializeOperation(op),
        };
      }

      if (!input.proofRef) {
        throw badRequest('PROOF_REQUIRED', 'admin-verified transfer proof is required');
      }

      // Commit reservations: on_hand -= qty AND reserved -= qty (guards in WHERE).
      for (const item of items) {
        await tx
          .update(reservations)
          .set({ status: 'committed', releasedAt: new Date() })
          .where(
            and(
              eq(reservations.orderId, order.id),
              eq(reservations.variantId, item.variantId),
              eq(reservations.status, 'active'),
            ),
          );
        const updated = await tx
          .update(variants)
          .set({
            stockOnHand: sql`${variants.stockOnHand} - ${item.qty}`,
            stockReserved: sql`${variants.stockReserved} - ${item.qty}`,
          })
          .where(
            and(
              eq(variants.id, item.variantId),
              sql`${variants.stockOnHand} >= ${item.qty}`,
              sql`${variants.stockReserved} >= ${item.qty}`,
            ),
          )
          .returning({ id: variants.id });
        if (updated.length === 0) {
          throw badRequest('STOCK_BELOW_RESERVED', 'reservation commit guard failed');
        }
      }

      // ── Multi-vendor split: per-STORE subtotals from the per-line store
      // snapshot (never the order's first line). Commission (order-level) is
      // distributed across stores with DEC-17 largest-remainder so vendor
      // shares + platform commission sum EXACTLY to the order total.
      const byStore = new Map<string, number>();
      for (const item of items) {
        const storeId = item.storeId; // fixed snapshot on the line
        byStore.set(storeId, (byStore.get(storeId) ?? 0) + item.lineTotalMinor);
      }
      const storeIds = [...byStore.keys()].sort();
      const subtotals = storeIds.map((id) => byStore.get(id)!);
      const commissionParts = largestRemainder(
        order.platformShareMinor,
        subtotals,
      );
      await ensureAccount(tx as unknown as Db, 'platform_cash', 'asset', 'نقدية المنصة', order.currency);
      await ensureAccount(tx as unknown as Db, 'platform_revenue', 'revenue', 'إيراد المنصة', order.currency);

      const lines: Array<{
        accountCode: string;
        side: 'debit' | 'credit';
        amountMinor: number;
      }> = [
        { accountCode: 'platform_cash', side: 'debit', amountMinor: order.totalMinor },
      ];
      for (const [i, storeId] of storeIds.entries()) {
        const storeRows = await tx
          .select()
          .from(stores)
          .where(eq(stores.id, storeId))
          .limit(1);
        const store = storeRows[0];
        if (!store) throw notFound('STORE_NOT_FOUND', 'store not found');
        // Account identity = immutable store UUID (slug may change).
        const payableCode = `vendor_payable:${store.id}`;
        await ensureAccount(
          tx as unknown as Db,
          payableCode,
          'liability',
          `مستحقات ${store.name}`,
          order.currency,
        );
        const vendorShare = subtotals[i]! - commissionParts[i]!;
        if (vendorShare > 0) {
          lines.push({ accountCode: payableCode, side: 'credit', amountMinor: vendorShare });
        }
      }
      if (order.platformShareMinor > 0) {
        lines.push({ accountCode: 'platform_revenue', side: 'credit', amountMinor: order.platformShareMinor });
      }
      await postJournal(tx as unknown as Db, {
        kind: 'sale',
        currency: order.currency,
        reference: `order:${order.id}`,
        idempotencyKey: `order-sale:${order.id}`,
        metadata: { orderId: order.id, storeIds: storeIds },
        lines,
      });

      // ProviderAttempt with ADMIN-VERIFIED transfer proof — reference is
      // unique per scope (sandbox|live), so one proof can never serve two
      // captures. Recorded separately from the PaymentOperation.
      try {
        await tx.insert(providerAttempts).values({
          operationId: op.id,
          provider: 'manual',
          providerRef: input.proofRef,
          status: 'succeeded',
          amountMinor: op.amountMinor,
          currency: op.currency,
          idempotencyKey: `manual-confirm:${input.sandbox ? 'sbx' : 'live'}:${input.proofRef}`,
          metadata: { by: auth.user.id, sandbox: input.sandbox },
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw conflict('PROOF_REF_REUSED', 'transfer proof already used for another operation');
        }
        throw err;
      }

      const [updatedOp] = await tx
        .update(paymentOperations)
        .set({ status: 'succeeded', capturedAt: new Date(), updatedAt: new Date() })
        .where(eq(paymentOperations.id, op.id))
        .returning();
      await tx
        .update(orders)
        .set({ status: 'paid', updatedAt: new Date() })
        .where(eq(orders.id, order.id));
      await tx.insert(outboxEvents).values(outboxInsertRow('payment.succeeded', order.id, {
        orderId: order.id,
        operationId: op.id,
        vendorShareMinor: order.vendorShareMinor,
        platformShareMinor: order.platformShareMinor,
      }));
      await writeAudit(tx as unknown as Db, {
        actorUserId: auth.user.id,
        action: 'payment.confirmed',
        entity: 'payment_operation',
        entityId: op.id,
        details: { orderId: order.id, amountMinor: op.amountMinor },
        ip: auditIp(req),
      });
      return { operation: serializeOperation(updatedOp!), alreadyCaptured: false };
    });
    try {
      return await runConfirm();
    } catch (err) {
      // Concurrent account seeding raced — retry once on a clean transaction.
      if (isUniqueViolation(err)) return runConfirm();
      throw err;
    }
  });

  app.post('/admin/payments/:operationId/fail', async (req) => {
    const auth = requireRole(req, 'admin');
    const { operationId } = req.params as { operationId: string };
    // Failure — including Unknown → failed — requires a matching admin
    // proof reference (never a bare reason string).
    const input = parse(
      z.object({
        reason: z.string().min(3).max(500),
        proofRef: z.string().min(4).max(100),
        sandbox: z.boolean().default(true),
      }),
      req.body,
    );
    return app.db.transaction(async (tx) => {
      const locked = await tx
        .select()
        .from(paymentOperations)
        .where(eq(paymentOperations.id, operationId))
        .for('update')
        .limit(1);
      const op = locked[0];
      if (!op) throw notFound('OPERATION_NOT_FOUND', 'payment operation not found');
      if (op.status === 'succeeded') {
        throw conflict('OPERATION_CAPTURED', 'cannot fail a captured operation');
      }
      if (op.status === 'failed') {
        return { operation: serializeOperation(op), alreadyFailed: true };
      }
      if (op.intentType !== 'order') {
        throw badRequest('UNSUPPORTED_INTENT', 'only order intents are supported');
      }
      const orderRows = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, op.intentId))
        .for('update')
        .limit(1);
      const order = orderRows[0];
      if (!order) throw notFound('ORDER_NOT_FOUND', 'order not found');
      if (order.status !== 'pending_payment') {
        throw conflict('ORDER_NOT_ACTIVE', `order is ${order.status}`);
      }

      // Release reservations ONLY (on_hand untouched — no restock, DEC-15).
      const items = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id));
      for (const item of items) {
        const released = await tx
          .update(variants)
          .set({ stockReserved: sql`${variants.stockReserved} - ${item.qty}` })
          .where(
            and(
              eq(variants.id, item.variantId),
              sql`${variants.stockReserved} >= ${item.qty}`,
            ),
          )
          .returning({ id: variants.id });
        if (released.length === 0) {
          throw badRequest('RELEASE_GUARD', 'reservation release guard failed');
        }
        await tx
          .update(reservations)
          .set({ status: 'released', releasedAt: new Date() })
          .where(
            and(
              eq(reservations.orderId, order.id),
              eq(reservations.variantId, item.variantId),
              eq(reservations.status, 'active'),
            ),
          );
      }

      try {
        await tx.insert(providerAttempts).values({
          operationId: op.id,
          provider: 'manual',
          providerRef: input.proofRef,
          status: 'failed',
          amountMinor: op.amountMinor,
          currency: op.currency,
          idempotencyKey: `manual-fail:${input.sandbox ? 'sbx' : 'live'}:${input.proofRef}`,
          failureCode: input.reason,
          metadata: { sandbox: input.sandbox },
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw conflict('PROOF_REF_REUSED', 'transfer proof already used for another operation');
        }
        throw err;
      }
      const [updatedOp] = await tx
        .update(paymentOperations)
        .set({
          status: 'failed',
          failureCode: input.reason,
          updatedAt: new Date(),
        })
        .where(eq(paymentOperations.id, op.id))
        .returning();
      await tx
        .update(orders)
        .set({
          status: 'cancelled',
          failureReason: input.reason,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));
      await tx.insert(outboxEvents).values(outboxInsertRow('payment.failed', order.id, {
        orderId: order.id,
        operationId: op.id,
        reason: input.reason,
      }));
      await writeAudit(tx as unknown as Db, {
        actorUserId: auth.user.id,
        action: 'payment.failed',
        entity: 'payment_operation',
        entityId: op.id,
        details: { orderId: order.id, reason: input.reason },
        ip: auditIp(req),
      });
      return { operation: serializeOperation(updatedOp!), alreadyFailed: false };
    });
  });

  app.post('/admin/payments/:operationId/unknown', async (req) => {
    const auth = requireRole(req, 'admin');
    const { operationId } = req.params as { operationId: string };
    const input = parse(
      z.object({ reason: z.string().min(3).max(500) }),
      req.body,
    );
    return app.db.transaction(async (tx) => {
      const locked = await tx
        .select()
        .from(paymentOperations)
        .where(eq(paymentOperations.id, operationId))
        .for('update')
        .limit(1);
      const op = locked[0];
      if (!op) throw notFound('OPERATION_NOT_FOUND', 'payment operation not found');
      if (op.status === 'succeeded') {
        throw conflict('OPERATION_CAPTURED', 'cannot mark a captured operation unknown');
      }
      if (op.status === 'unknown') {
        return { operation: serializeOperation(op), alreadyUnknown: true };
      }
      if (op.status === 'failed') {
        throw conflict('OPERATION_FAILED', 'operation already failed');
      }
      // Reservation stays held while unknown — no release on uncertainty.
      const [updatedOp] = await tx
        .update(paymentOperations)
        .set({ status: 'unknown', failureCode: input.reason, updatedAt: new Date() })
        .where(eq(paymentOperations.id, op.id))
        .returning();
      await writeAudit(tx as unknown as Db, {
        actorUserId: auth.user.id,
        action: 'payment.unknown',
        entity: 'payment_operation',
        entityId: op.id,
        details: { reason: input.reason },
        ip: auditIp(req),
      });
      return { operation: serializeOperation(updatedOp!), alreadyUnknown: false };
    });
  });

  // ── Explicit buyer cancel (pending orders only) ────────────────────
  app.post('/checkout/orders/:id/cancel', async (req) => {
    const auth = requireRole(req, 'customer');
    const { id } = req.params as { id: string };
    return app.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, id))
        .for('update')
        .limit(1);
      const order = rows[0];
      if (!order || order.buyerUserId !== auth.user.id) {
        throw notFound('ORDER_NOT_FOUND', 'order not found');
      }
      if (order.status !== 'pending_payment') {
        throw conflict('ORDER_NOT_ACTIVE', `order is ${order.status}`);
      }
      await releaseOrderReservations(tx as unknown as Db, order.id, 'released');
      const opRows = await tx
        .select()
        .from(paymentOperations)
        .where(
          and(
            eq(paymentOperations.intentType, 'order'),
            eq(paymentOperations.intentId, order.id),
          ),
        )
        .for('update');
      for (const op of opRows) {
        if (op.status === 'pending' || op.status === 'unknown') {
          await tx
            .update(paymentOperations)
            .set({
              status: 'failed',
              failureCode: 'cancelled_by_buyer',
              updatedAt: new Date(),
            })
            .where(eq(paymentOperations.id, op.id));
        }
      }
      await tx
        .update(orders)
        .set({
          status: 'cancelled',
          failureReason: 'cancelled_by_buyer',
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));
      await writeAudit(tx as unknown as Db, {
        actorUserId: auth.user.id,
        action: 'order.cancelled',
        entity: 'order',
        entityId: order.id,
        details: { by: 'buyer' },
        ip: auditIp(req),
      });
      return { cancelled: true, orderId: order.id };
    });
  });

  // ── Reservation TTL sweep (release expired holds, cancel their orders) ─
  app.post('/admin/reservations/expire', async (req) => {
    requireRole(req, 'admin');
    const expired = await expireReservations(app.db);
    return { expired };
  });
}

/** Releases ALL active reservations of an order (guard: never below zero). */
async function releaseOrderReservations(
  db: Db,
  orderId: string,
  status: 'released' | 'expired',
): Promise<number> {
  const active = await db
    .select()
    .from(reservations)
    .where(and(eq(reservations.orderId, orderId), eq(reservations.status, 'active')));
  for (const r of active) {
    const released = await db
      .update(variants)
      .set({ stockReserved: sql`${variants.stockReserved} - ${r.qty}` })
      .where(
        and(
          eq(variants.id, r.variantId),
          sql`${variants.stockReserved} >= ${r.qty}`,
        ),
      )
      .returning({ id: variants.id });
    if (released.length === 0) {
      throw badRequest('RELEASE_GUARD', 'reservation release guard failed');
    }
    await db
      .update(reservations)
      .set({ status, releasedAt: new Date() })
      .where(eq(reservations.id, r.id));
  }
  return active.length;
}

/**
 * Expires TTL'd reservations: releases stock, marks rows expired, and
 * EXPLICITLY cancels the pending order (reason recorded — never silent).
 */
export async function expireReservations(db: Db): Promise<number> {
  const now = new Date();
  const due = await db
    .select()
    .from(reservations)
    .where(
      and(eq(reservations.status, 'active'), sql`${reservations.expiresAt} < ${now}`),
    );
  const orderIds = [...new Set(due.map((r) => r.orderId))];
  for (const orderId of orderIds) {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .for('update')
        .limit(1);
      const order = rows[0];
      if (!order || order.status !== 'pending_payment') {
        // Only pending orders are expired; paid/cancelled stay untouched.
        await releaseOrderReservations(tx as unknown as Db, orderId, 'expired');
        return;
      }
      await releaseOrderReservations(tx as unknown as Db, orderId, 'expired');
      const opRows = await tx
        .select()
        .from(paymentOperations)
        .where(
          and(
            eq(paymentOperations.intentType, 'order'),
            eq(paymentOperations.intentId, orderId),
          ),
        )
        .for('update');
      for (const op of opRows) {
        if (op.status === 'pending' || op.status === 'unknown') {
          await tx
            .update(paymentOperations)
            .set({
              status: 'failed',
              failureCode: 'reservation_expired',
              updatedAt: new Date(),
            })
            .where(eq(paymentOperations.id, op.id));
        }
      }
      await tx
        .update(orders)
        .set({
          status: 'cancelled',
          failureReason: 'reservation_expired',
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderId));
      await writeAudit(tx as unknown as Db, {
        action: 'order.expired',
        entity: 'order',
        entityId: orderId,
        details: { reason: 'reservation_expired' },
      });
    });
  }
  return due.length;
}

/** Small helper so outbox inserts read consistently in this module. */
function outboxInsertRow(topic: string, aggregateId: string, payload: unknown) {
  return {
    topic,
    aggregateType: topic.startsWith('order.') ? 'order' : 'payment',
    aggregateId,
    payload: payload as Record<string, unknown>,
  };
}
