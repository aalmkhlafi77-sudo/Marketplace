import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { stores, vendorDocuments } from '../../../db/schema.mysql.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { canTransition, type StoreAction } from '../store-state.js';
import { updateAndFetch } from '../../../server/mysql-queries.js';
import { getRegistrationSettings } from '../../subscriptions/settings.js';

const reviewSchema = z.object({
  action: z.enum(['approve', 'reject']),
  note: z.string().min(1).max(1000).optional(),
});

const reasonSchema = z.object({
  reason: z.string().min(3).max(1000),
});

function serialize(row: typeof stores.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    cityId: row.cityId,
    contactChannels: row.contactChannels,
    holdReason: row.holdReason,
    reviewNote: row.reviewNote,
    ownerUserId: row.ownerUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function transition(
  app: FastifyInstance,
  req: Parameters<typeof auditIp>[0],
  storeId: string,
  action: StoreAction,
  extra: { reason?: string; note?: string },
) {
  const auth = requireRole(req, 'admin');
  const rows = await app.db
    .select()
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1);
  const store = rows[0];
  if (!store) throw notFound('STORE_NOT_FOUND', 'unknown store');
  const rule = canTransition(action, store.status);
  if (!rule) {
    throw conflict(
      'INVALID_TRANSITION',
      `cannot ${action} from status ${store.status}`,
    );
  }
  if (rule.reasonRequired && !extra.reason) {
    throw badRequest('REASON_REQUIRED', 'a reason is required for this action');
  }
  if (rule.noteRequired && !extra.note) {
    throw badRequest('NOTE_REQUIRED', 'a review note is required for rejection');
  }
  if (action === 'review_approve') {
    const regSettings = await getRegistrationSettings(app.db);
    if (regSettings.requireDocumentsBeforeStoreApproval) {
      const docs = await app.db
        .select({ docType: vendorDocuments.docType, status: vendorDocuments.status })
        .from(vendorDocuments)
        .where(eq(vendorDocuments.storeId, store.id));
      const approvedTypes = new Set(docs.filter((d) => d.status === 'approved').map((d) => d.docType));
      if (
        (regSettings.fieldsConfig.commercialRegDoc === 'required' && !approvedTypes.has('commercial_reg')) ||
        (regSettings.fieldsConfig.identityDoc === 'required' && !approvedTypes.has('identity')) ||
        approvedTypes.size === 0
      ) {
        throw conflict(
          'DOCUMENTS_REQUIRED',
          'يتطلب تفعيل المتجر اعتماد وثائق التوثيق المطلوبة أولاً.',
        );
      }
    }
  }
  const [updated] = await updateAndFetch(app.db, stores, {
      status: rule.to,
      ...(extra.reason !== undefined ? { holdReason: extra.reason } : {}),
      ...(extra.note !== undefined ? { reviewNote: extra.note } : {}),
      ...(rule.actor === 'admin'
        ? { reviewedBy: auth.user.id, reviewedAt: new Date() }
        : {}),
      updatedAt: new Date(),
    }, eq(stores.id, store.id));
  await writeAudit(app.db, {
    actorUserId: auth.user.id,
    action: `store.${action}`,
    entity: 'store',
    entityId: store.id,
    details: { from: store.status, to: rule.to, reason: extra.reason, note: extra.note },
    ip: auditIp(req),
  });
  return serialize(updated!);
}

export function registerAdminStoreRoutes(app: FastifyInstance): void {
  app.get('/admin/stores', async (req) => {
    requireRole(req, 'admin');
    const rows = await app.db.select().from(stores).orderBy(desc(stores.createdAt));
    return { stores: rows.map(serialize) };
  });

  app.post('/admin/stores/:id/review', async (req) => {
    const { id } = req.params as { id: string };
    const input = parse(reviewSchema, req.body);
    const action: StoreAction =
      input.action === 'approve' ? 'review_approve' : 'review_reject';
    return {
      store: await transition(app, req, id, action, { note: input.note }),
    };
  });

  app.post('/admin/stores/:id/enable', async (req) => {
    const { id } = req.params as { id: string };
    return { store: await transition(app, req, id, 'enable', {}) };
  });

  app.post('/admin/stores/:id/hold', async (req) => {
    const { id } = req.params as { id: string };
    const input = parse(reasonSchema, req.body);
    return {
      store: await transition(app, req, id, 'hold', { reason: input.reason }),
    };
  });

  app.post('/admin/stores/:id/resume', async (req) => {
    const { id } = req.params as { id: string };
    return { store: await transition(app, req, id, 'resume', {}) };
  });

  app.post('/admin/stores/:id/disable', async (req) => {
    const { id } = req.params as { id: string };
    const input = parse(reasonSchema, req.body);
    return {
      store: await transition(app, req, id, 'disable', { reason: input.reason }),
    };
  });

}
