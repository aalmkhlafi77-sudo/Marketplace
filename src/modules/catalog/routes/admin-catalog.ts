import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { categories, products, stores, variants } from '../../../db/schema.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/pg-errors.js';

const categorySchema = z.object({
  name: z.string().min(1).max(100),
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be latin lowercase'),
  parentId: z.string().uuid().nullish(),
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
      const [row] = await app.db
        .insert(categories)
        .values({
          name: input.name,
          slug: input.slug,
          parentId: input.parentId ?? null,
          position: input.position,
        })
        .returning();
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

  app.post('/admin/inventory/adjust', async (req) => {
    const auth = requireRole(req, 'admin');
    const input = parse(adjustSchema, req.body);
    const rows = await app.db
      .select({ variant: variants, product: products, store: stores })
      .from(variants)
      .innerJoin(products, eq(variants.productId, products.id))
      .innerJoin(stores, eq(products.storeId, stores.id))
      .where(eq(variants.id, input.variantId))
      .limit(1);
    const row = rows[0];
    if (!row) throw notFound('VARIANT_NOT_FOUND', 'variant not found');
    if (row.variant.stockOnHand === null || row.variant.stockReserved === null) {
      throw badRequest(
        'STOCK_NOT_TRACKED',
        'variant has no tracked stock (CatalogAvailability mode)',
      );
    }
    const next = row.variant.stockOnHand + input.delta;
    if (next < 0) {
      throw badRequest(
        'STOCK_NEGATIVE',
        `adjustment would make on_hand negative (current ${row.variant.stockOnHand}, delta ${input.delta})`,
      );
    }
    const [updated] = await app.db
      .update(variants)
      .set({ stockOnHand: next })
      .where(eq(variants.id, row.variant.id))
      .returning();
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'inventory.adjust',
      entity: 'variant',
      entityId: row.variant.id,
      details: {
        delta: input.delta,
        reason: input.reason,
        evidenceRef: input.evidenceRef,
        before: row.variant.stockOnHand,
        after: next,
        storeId: row.store.id,
      },
      ip: auditIp(req),
    });
    return {
      variant: {
        id: updated!.id,
        stockOnHand: updated!.stockOnHand,
        stockReserved: updated!.stockReserved,
      },
    };
  });
}
