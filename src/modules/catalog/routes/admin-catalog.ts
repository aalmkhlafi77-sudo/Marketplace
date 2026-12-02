import { withSnapshotRetry } from '../../../server/mysql-errors.js';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  categories,
  idempotencyKeys,
  products,
  stores,
  variants,
} from '../../../db/schema.mysql.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/mysql-errors.js';
import { stableHash } from '../../../server/idempotency.js';
import { insertAndFetch, updateAndFetch } from '../../../server/mysql-queries.js';

const categorySchema = z.object({
  name: z.string().min(1).max(100),
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be latin lowercase'),
  parentId: z.string().uuid().nullish(),
  icon: z.string().max(80).nullish(),
  position: z.number().int().min(0).max(10_000).default(0),
});

/**
 * Inventory adjustments — DEC-15 (approved أ): restock of previously deducted
 * quantity happens ONLY here, with an authorized, documented admin decision
 * carrying quantity, reason and evidence reference. `release` of reservations
 * is a different operation (wired in P3 checkout); refund success and payment
 * attempt failures never reach this endpoint.
 */
const adjustSchema = z.object({
  variantId: z.string().uuid(),
  delta: z.number().int().refine((n) => n !== 0, 'delta must be non-zero'),
  reason: z.string().min(3).max(1000),
  evidenceRef: z.string().min(3).max(200),
});

export function registerAdminCatalogRoutes(app: FastifyInstance): void {
  app.get('/admin/categories', async (req) => {
    requireRole(req, 'admin');
    const rows = await app.db.select().from(categories);
    return { categories: rows };
  });

  app.post('/admin/categories', async (req, reply) => {
    requireRole(req, 'admin');
    const input = parse(categorySchema, req.body);
    if (input.parentId) {
      const parents = await app.db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.id, input.parentId))
        .limit(1);
      if (parents.length === 0) {
        throw badRequest('CATEGORY_NOT_FOUND', 'unknown parent category');
      }
    }
    try {
      const [row] = await insertAndFetch(app.db, categories, {
        name: input.name,
        slug: input.slug,
        parentId: input.parentId ?? null,
        icon: input.icon ?? null,
        position: input.position,
      });
      await writeAudit(app.db, {
        action: 'category.created',
        entity: 'category',
        entityId: row!.id,
        details: { slug: input.slug },
        ip: auditIp(req),
      });
      reply.code(201);
      return { category: row };
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('SLUG_TAKEN', 'category slug already exists');
      }
      throw err;
    }
  });

  const categoryPatchSchema = z.object({
    name: z.string().min(1).max(100).optional(),
    slug: z
      .string()
      .min(2)
      .max(60)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be latin lowercase')
      .optional(),
    parentId: z.string().uuid().nullish().optional(),
    icon: z.string().max(80).nullish().optional(),
    position: z.number().int().min(0).max(10_000).optional(),
  });

  /** Walks up the parent chain — rejects moves that would create a cycle. */
  async function assertNoCycle(categoryId: string, newParentId: string) {
    if (newParentId === categoryId) {
      throw badRequest('CATEGORY_CYCLE', 'category cannot be its own parent');
    }
    const seen = new Set<string>([categoryId]);
    let cursor: string | null = newParentId;
    while (cursor) {
      if (seen.has(cursor)) {
        throw badRequest('CATEGORY_CYCLE', 'parent chain would form a cycle');
      }
      seen.add(cursor);
      const rows = await app.db
        .select({ parentId: categories.parentId })
        .from(categories)
        .where(eq(categories.id, cursor))
        .limit(1);
      cursor = rows[0]?.parentId ?? null;
    }
  }

  app.patch('/admin/categories/:id', async (req, reply) => {
    requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const input = parse(categoryPatchSchema, req.body);

    const rows = await app.db
      .select()
      .from(categories)
      .where(eq(categories.id, id))
      .limit(1);
    if (!rows[0]) {
      reply.code(404);
      return { error: { code: 'CATEGORY_NOT_FOUND', message: 'category not found' } };
    }

    if ('parentId' in input && input.parentId) {
      const parents = await app.db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.id, input.parentId))
        .limit(1);
      if (parents.length === 0) {
        throw badRequest('CATEGORY_NOT_FOUND', 'unknown parent category');
      }
      await assertNoCycle(id, input.parentId);
    }

    const [updated] = await updateAndFetch(app.db, categories, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
      ...(input.icon !== undefined ? { icon: input.icon } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
    }, eq(categories.id, id));
    await writeAudit(app.db, {
      action: 'category.updated',
      entity: 'category',
      entityId: id,
      details: { patch: Object.keys(input) },
      ip: auditIp(req),
    });
    return { category: updated };
  });

  app.delete('/admin/categories/:id', async (req, reply) => {
    requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const rows = await app.db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, id))
      .limit(1);
    if (!rows[0]) {
      reply.code(404);
      return { error: { code: 'CATEGORY_NOT_FOUND', message: 'category not found' } };
    }
    // Children and product links are reparented by the DB itself
    // (ON DELETE SET NULL on both FKs — migrations 0003/0005).
    await app.db.delete(categories).where(eq(categories.id, id));
    await writeAudit(app.db, {
      action: 'category.deleted',
      entity: 'category',
      entityId: id,
      ip: auditIp(req),
    });
    reply.code(204);
    return null;
  });

  /**
   * Inventory adjustment — atomic by construction:
   *   one transaction = row lock (FOR UPDATE) + stock delta + audit insert
   *   + idempotency claim (inserted FIRST, so a concurrent same-key request
   *   blocks on the unique index and can never double-apply).
   * Concurrency: two different requests serialize on the variant row lock —
   * no read-modify-write lost updates. A failed audit insert rolls back the
   * stock change with it (nothing is left half-applied).
   */
  app.post('/admin/inventory/adjust', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const input = parse(adjustSchema, req.body);

    const rawKey = req.headers['idempotency-key'];
    const key =
      typeof rawKey === 'string' && rawKey.trim().length >= 1
        ? rawKey.trim().slice(0, 200)
        : null;
    const requestHash = stableHash(req.body ?? null);

    type AdjustBody = {
      variant: { id: string; stockOnHand: number | null; stockReserved: number | null };
    };
    type TxResult = { status: number; body: AdjustBody };

    const replayConflict = conflict(
      'IDEMPOTENCY_KEY_REUSED',
      'idempotency key already used with a different payload',
    );

    async function runAdjust(attempt = 0): Promise<TxResult> {
      let claimedKey = false;
      try {
        return await app.db.transaction(async (tx): Promise<TxResult> => {
          if (key) {
            const existing = await tx
              .select()
              .from(idempotencyKeys)
              .where(
                and(
                  eq(idempotencyKeys.scope, 'admin:inventory-adjust'),
                  eq(idempotencyKeys.key, key),
                ),
              )
              // Do not take a gap lock for a missing idempotency key. InnoDB
              // can deadlock concurrent inserts into the same empty index gap;
              // the unique key below arbitrates the claim and the loser replays.
              .limit(1);
            const row = existing[0];
            if (row) {
              if (row.requestHash !== requestHash) throw replayConflict;
              if (row.expiresAt.getTime() > Date.now()) {
                return {
                  status: row.responseStatus,
                  body: row.responseBody as AdjustBody,
                };
              }
              await tx
                .delete(idempotencyKeys)
                .where(
                  and(
                    eq(idempotencyKeys.scope, 'admin:inventory-adjust'),
                    eq(idempotencyKeys.key, key),
                  ),
                );
            }
            // Claim FIRST: the unique index makes a concurrent same-key
            // transaction block here until we commit or roll back.
            await tx.insert(idempotencyKeys).values({
              scope: 'admin:inventory-adjust',
              key,
              requestHash,
              responseStatus: 200,
              responseBody: null,
              expiresAt: new Date(Date.now() + 24 * 3_600_000),
            });
            claimedKey = true;
          }

          // Lock the variant row — serializes concurrent adjustments.
          const locked = await tx
            .select()
            .from(variants)
            .where(eq(variants.id, input.variantId))
            .for('update')
            .limit(1);
          const variant = locked[0];
          if (!variant) throw notFound('VARIANT_NOT_FOUND', 'variant not found');
          if (variant.stockOnHand === null || variant.stockReserved === null) {
            throw badRequest(
              'STOCK_NOT_TRACKED',
              'variant has no tracked stock (CatalogAvailability mode)',
            );
          }
          const next = variant.stockOnHand + input.delta;
          if (next < 0) {
            throw badRequest(
              'STOCK_NEGATIVE',
              `adjustment would make on_hand negative (current ${variant.stockOnHand}, delta ${input.delta})`,
            );
          }
          // Reserved quantity is never available for a negative adjustment —
          // inventory must not consume stock that a future/active hold owns.
          if (next < variant.stockReserved) {
            throw badRequest(
              'STOCK_BELOW_RESERVED',
              `adjustment would dip below reserved qty (on_hand ${next} < reserved ${variant.stockReserved})`,
            );
          }

          const ctx = await tx
            .select({ storeId: stores.id })
            .from(products)
            .innerJoin(stores, eq(products.storeId, stores.id))
            .where(eq(products.id, variant.productId))
            .limit(1);

          const [updated] = await updateAndFetch(tx, variants, { stockOnHand: next }, eq(variants.id, variant.id));
          if (!updated) throw notFound('VARIANT_NOT_FOUND', 'variant not found');

          // Audit in the SAME transaction: if it fails, stock rolls back too.
          await writeAudit(tx, {
            actorUserId: auth.user.id,
            action: 'inventory.adjust',
            entity: 'variant',
            entityId: variant.id,
            details: {
              delta: input.delta,
              reason: input.reason,
              evidenceRef: input.evidenceRef,
              before: variant.stockOnHand,
              after: next,
              storeId: ctx[0]?.storeId ?? null,
            },
            ip: auditIp(req),
          });

          const body: AdjustBody = {
            variant: {
              id: updated.id,
              stockOnHand: updated.stockOnHand,
              stockReserved: updated.stockReserved,
            },
          };
          if (key && claimedKey) {
            await tx
              .update(idempotencyKeys)
              .set({ responseBody: body, responseStatus: 200 })
              .where(
                and(
                  eq(idempotencyKeys.scope, 'admin:inventory-adjust'),
                  eq(idempotencyKeys.key, key),
                ),
              );
          }
          return { status: 200, body };
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          // A concurrent same-key request won the race (and either committed
          // its full result or rolled back). Replay its committed response.
          const rows = await app.db
            .select()
            .from(idempotencyKeys)
            .where(
              and(
                eq(idempotencyKeys.scope, 'admin:inventory-adjust'),
                eq(idempotencyKeys.key, key ?? ''),
              ),
            )
            .limit(1);
          const row = rows[0];
          if (row && row.requestHash === requestHash) {
            return {
              status: row.responseStatus,
              body: row.responseBody as AdjustBody,
            };
          }
          if (row) throw replayConflict;
          // Winner rolled back — nothing applied; retry exactly once.
          if (attempt === 0) return runAdjust(1);
          throw conflict(
            'IDEMPOTENCY_IN_PROGRESS',
            'concurrent request with the same key — retry',
          );
        }
        throw err;
      }
    }

    const result = await withSnapshotRetry(() => runAdjust());
    reply.code(result.status);
    return result.body;
  });
}
