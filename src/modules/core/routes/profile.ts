import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { platformProfile } from '../../../db/schema.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { withIdempotency } from '../../../server/idempotency.js';
import {
  validateFoundingProfile,
  type FoundingProfileInput,
} from '../profile-validation.js';

const foundingSchema = z.object({
  availabilityMode: z.enum(['quantity', 'catalog']),
  commerceMode: z.enum(['orders', 'direct_contact']),
  revenueMode: z.enum(['commission', 'subscription']),
  currency: z.string().min(3).max(3),
  shippingEnabled: z.boolean(),
  paymentMethods: z.array(z.string().min(1).max(64)).max(10),
  commissionBps: z.number().int().min(0).max(10_000).nullable().optional(),
});

type ProfileRow = typeof platformProfile.$inferSelect;

function serialize(row: ProfileRow) {
  return {
    availabilityMode: row.availabilityMode,
    commerceMode: row.commerceMode,
    revenueMode: row.revenueMode,
    currency: row.currency,
    shippingEnabled: row.shippingEnabled,
    paymentMethods: row.paymentMethods,
    commissionBps: row.commissionBps,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    lockedAt: row.lockedAt.toISOString(),
  };
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

export function registerProfileRoutes(app: FastifyInstance): void {
  app.get('/profile', async (req, reply) => {
    const rows = await app.db
      .select()
      .from(platformProfile)
      .where(eq(platformProfile.id, 1))
      .limit(1);
    const row = rows[0];
    if (!row) {
      reply.code(404);
      return { founded: false, error: { code: 'NOT_FOUNDED', message: 'platform profile not founded yet' } };
    }
    return { founded: true, profile: serialize(row) };
  });

  app.post('/admin/founding-profile', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const parsed = parse(foundingSchema, req.body);
    const input: FoundingProfileInput = {
      ...parsed,
      currency: parsed.currency.toUpperCase(),
    };

    // Semantic compatibility (DEC-28, checkout/shipping rules) BEFORE any write.
    const issues = validateFoundingProfile(input);
    if (issues.length > 0) {
      throw badRequest(
        'PROFILE_INCOMPATIBLE',
        'founding configuration rejected',
        issues,
      );
    }

    return withIdempotency(app.db, req, reply, 'founding-profile', async () => {
      const existing = await app.db
        .select({ id: platformProfile.id })
        .from(platformProfile)
        .where(eq(platformProfile.id, 1))
        .limit(1);
      if (existing.length > 0) {
        throw conflict(
          'PROFILE_EXISTS',
          'platform profile already founded and locked',
        );
      }
      try {
        const [row] = await app.db
          .insert(platformProfile)
          .values({
            availabilityMode: input.availabilityMode,
            commerceMode: input.commerceMode,
            revenueMode: input.revenueMode,
            currency: input.currency,
            shippingEnabled: input.shippingEnabled,
            paymentMethods: input.paymentMethods,
            commissionBps:
              input.revenueMode === 'commission'
                ? (input.commissionBps ?? null)
                : null,
            createdBy: auth.user.id,
          })
          .returning();
        if (!row) throw badRequest('PROFILE_CREATE_FAILED', 'insert failed');
        await writeAudit(app.db, {
          actorUserId: auth.user.id,
          action: 'profile.founded',
          entity: 'platform_profile',
          entityId: '1',
          details: {
            availabilityMode: row.availabilityMode,
            commerceMode: row.commerceMode,
            revenueMode: row.revenueMode,
            shippingEnabled: row.shippingEnabled,
            paymentMethods: row.paymentMethods,
            commissionBps: row.commissionBps,
          },
          ip: auditIp(req),
        });
        return { status: 201, body: { profile: serialize(row) } };
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw conflict(
            'PROFILE_EXISTS',
            'platform profile already founded and locked',
          );
        }
        throw err;
      }
    });
  });

  // Explicit refusal: the profile is locked at founding — no UI/API/Import path
  // may change it (workorder §5.1). The route exists so clients get a clear,
  // testable error instead of a silent 404.
  app.patch('/admin/founding-profile', async (req) => {
    requireRole(req, 'admin');
    throw conflict(
      'PROFILE_LOCKED',
      'founding profile is locked; axes cannot change after founding (no runtime mode switch)',
    );
  });
}
