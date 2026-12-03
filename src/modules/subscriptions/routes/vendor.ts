import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  stores,
  subscriptionHistory,
  subscriptionNotificationLogs,
  subscriptionPayments,
  subscriptionPlans,
  subscriptionRequests,
  vendorCommercialProfiles,
  vendorDocuments,
} from '../../../db/schema.mysql.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireAuth, requireRole } from '../../../server/auth.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { getProfile } from '../../core/profile-read.js';
import { ALLOWED_DOC_MIMES, DOC_TYPES, REQUEST_TYPES } from '../constants.js';
import { evaluateStoreEntitlement } from '../lifecycle.js';
import {
  getPrivateVendorDocsRoot,
  newVendorDocStorageKey,
  resolvePrivateVendorDocFile,
  sanitizeVendorDocFilename,
  sniffVendorDocMime,
} from '../private-docs.js';
import {
  cancelSubscriptionRequest,
  createSubscriptionRequest,
} from '../requests.js';
import {
  serializeCommercialProfile,
  serializeDocument,
  serializeHistory,
  serializeNotificationLog,
  serializePayment,
  serializePlan,
  serializeRequest,
  serializeSubscription,
} from '../serializers.js';
import { getRegistrationSettings } from '../settings.js';

const submitRequestSchema = z.object({
  targetPlanId: z.string().uuid(),
  requestType: z.enum(REQUEST_TYPES),
  vendorNotes: z.string().trim().max(2000).optional(),
  paymentReference: z.string().trim().max(191).optional(),
});

const commercialProfileSchema = z.object({
  commercialRegNumber: z.string().trim().max(120).optional().default(''),
  taxNumber: z.string().trim().max(120).optional().default(''),
  nationalIdOrResidence: z.string().trim().max(120).optional().default(''),
  businessAddress: z.string().trim().max(1000).optional().default(''),
  bankIban: z.string().trim().max(80).optional().default(''),
});

async function loadOwnStore(app: FastifyInstance, userId: string) {
  const rows = await app.db
    .select()
    .from(stores)
    .where(eq(stores.ownerUserId, userId))
    .limit(1);
  const store = rows[0];
  if (!store) throw notFound('STORE_NOT_FOUND', 'لا يوجد متجر مرتبط بهذا الحساب.');
  return store;
}

export function registerVendorSubscriptionRoutes(app: FastifyInstance): void {
  app.get('/vendor/subscription', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const [
      profile,
      regSettings,
      entitlement,
      allPlans,
      requests,
      history,
      payments,
      commercialRows,
      docs,
      notifLogs,
    ] = await Promise.all([
      getProfile(app.db),
      getRegistrationSettings(app.db),
      evaluateStoreEntitlement(app.db, store.id, { syncExpired: true, actorUserId: auth.user.id }),
      app.db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.isArchived, false))
        .orderBy(asc(subscriptionPlans.sortOrder), asc(subscriptionPlans.priceMinor)),
      app.db
        .select()
        .from(subscriptionRequests)
        .where(eq(subscriptionRequests.storeId, store.id))
        .orderBy(desc(subscriptionRequests.createdAt))
        .limit(50),
      app.db
        .select()
        .from(subscriptionHistory)
        .where(eq(subscriptionHistory.storeId, store.id))
        .orderBy(desc(subscriptionHistory.createdAt))
        .limit(50),
      app.db
        .select()
        .from(subscriptionPayments)
        .where(eq(subscriptionPayments.storeId, store.id))
        .orderBy(desc(subscriptionPayments.createdAt))
        .limit(50),
      app.db
        .select()
        .from(vendorCommercialProfiles)
        .where(eq(vendorCommercialProfiles.storeId, store.id))
        .limit(1),
      app.db
        .select()
        .from(vendorDocuments)
        .where(eq(vendorDocuments.storeId, store.id))
        .orderBy(desc(vendorDocuments.createdAt)),
      app.db
        .select()
        .from(subscriptionNotificationLogs)
        .where(eq(subscriptionNotificationLogs.storeId, store.id))
        .orderBy(desc(subscriptionNotificationLogs.sentAt))
        .limit(30),
    ]);

    const currentPlanId = entitlement.subscription?.planId ?? null;
    const availablePlans = allPlans.filter(
      (plan) =>
        plan.isActive &&
        ((plan.isPublic && plan.allowNewSignups) || plan.id === currentPlanId),
    );
    const currentPlan = currentPlanId
      ? allPlans.find((plan) => plan.id === currentPlanId) ?? null
      : null;

    return {
      currency: profile?.currency ?? 'SAR',
      store: { id: store.id, name: store.name, slug: store.slug, status: store.status },
      entitlement: {
        effectiveStatus: entitlement.effectiveStatus,
        rawStatus: entitlement.rawStatus,
        subscriptionModuleActive: entitlement.subscriptionModuleActive,
        requireActiveSubscription: entitlement.requireActiveSubscription,
        hasSubscription: entitlement.hasSubscription,
        isExpiringSoon: entitlement.isExpiringSoon,
        isExpired: entitlement.isExpired,
        isSuspended: entitlement.isSuspended,
        isOverLimitBlocked: entitlement.isOverLimitBlocked,
        daysRemaining: entitlement.daysRemaining,
        quota: entitlement.quota,
        maxProducts: entitlement.maxProducts,
        remainingProducts: entitlement.remainingProducts,
        excessProductsCount: entitlement.excessProductsCount,
        canBePublic: entitlement.canBePublic,
        canMutateCatalog: entitlement.canMutateCatalog,
        canCreateProducts: entitlement.canCreateProducts,
        canDeleteProducts: entitlement.canDeleteProducts,
        blockCode: entitlement.blockCode,
        blockReason: entitlement.blockReason,
        trialEligible: !entitlement.subscription?.trialConsumedAt,
      },
      subscription: entitlement.subscription
        ? serializeSubscription(entitlement.subscription, entitlement)
        : null,
      currentPlan: currentPlan ? serializePlan(currentPlan) : null,
      plans: availablePlans.map(serializePlan),
      requests: requests.map(serializeRequest),
      pendingRequest: requests.find((r) => r.requestStatus === 'pending_review')
        ? serializeRequest(requests.find((r) => r.requestStatus === 'pending_review')!)
        : null,
      history: history.map(serializeHistory),
      payments: payments.map(serializePayment),
      commercialProfile: serializeCommercialProfile(commercialRows[0]),
      documents: docs.map(serializeDocument),
      notifications: notifLogs.map(serializeNotificationLog),
      registrationConfig: regSettings,
    };
  });

  app.post('/vendor/subscription/requests', async (req, reply) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    if (store.status === 'disabled') {
      throw conflict('STORE_DISABLED', 'المتجر معطّل ولا يمكن تقديم طلب اشتراك حالياً.');
    }
    const input = parse(submitRequestSchema, req.body);
    const created = await createSubscriptionRequest(app.db, {
      storeId: store.id,
      requestedByUserId: auth.user.id,
      targetPlanId: input.targetPlanId,
      requestType: input.requestType,
      vendorNotes: input.vendorNotes,
      paymentReference: input.paymentReference,
    });
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.request.submitted',
      entity: 'subscription_request',
      entityId: created.id,
      details: { refNumber: created.refNumber, requestType: created.requestType, targetPlanId: created.targetPlanId },
      ip: auditIp(req),
    });
    reply.code(201);
    return { request: serializeRequest(created) };
  });

  app.post('/vendor/subscription/requests/:id/cancel', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const cancelled = await cancelSubscriptionRequest(
      app.db,
      store.id,
      params.id,
      auth.user.id,
    );
    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'subscription.request.cancelled',
      entity: 'subscription_request',
      entityId: cancelled.id,
      details: { refNumber: cancelled.refNumber },
      ip: auditIp(req),
    });
    return { request: serializeRequest(cancelled) };
  });

  app.patch('/vendor/commercial-profile', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const [regSettings, input] = await Promise.all([
      getRegistrationSettings(app.db),
      Promise.resolve(parse(commercialProfileSchema, req.body)),
    ]);

    const fc = regSettings.fieldsConfig;
    if (fc.commercialRegNumber === 'required' && !input.commercialRegNumber.trim()) {
      throw badRequest('FIELD_REQUIRED', 'رقم السجل التجاري مطلوب.');
    }
    if (fc.taxNumber === 'required' && !input.taxNumber.trim()) {
      throw badRequest('FIELD_REQUIRED', 'الرقم الضريبي مطلوب.');
    }
    if (fc.nationalIdOrResidence === 'required' && !input.nationalIdOrResidence.trim()) {
      throw badRequest('FIELD_REQUIRED', 'رقم الهوية أو الإقامة مطلوب.');
    }
    if (fc.businessAddress === 'required' && !input.businessAddress.trim()) {
      throw badRequest('FIELD_REQUIRED', 'عنوان النشاط التجاري مطلوب.');
    }
    if (fc.bankIban === 'required' && !input.bankIban.trim()) {
      throw badRequest('FIELD_REQUIRED', 'رقم الآيبان البنكي مطلوب.');
    }

    const now = new Date();
    const values = {
      commercialRegNumber: input.commercialRegNumber || null,
      taxNumber: input.taxNumber || null,
      nationalIdOrResidence: input.nationalIdOrResidence || null,
      businessAddress: input.businessAddress || null,
      bankIban: input.bankIban || null,
      extraFieldsJson: {},
      updatedAt: now,
    };

    await app.db
      .insert(vendorCommercialProfiles)
      .values({ storeId: store.id, ...values, createdAt: now })
      .onDuplicateKeyUpdate({ set: values });

    const rows = await app.db
      .select()
      .from(vendorCommercialProfiles)
      .where(eq(vendorCommercialProfiles.storeId, store.id))
      .limit(1);

    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'vendor.commercial_profile.updated',
      entity: 'store',
      entityId: store.id,
      details: {},
      ip: auditIp(req),
    });

    return { commercialProfile: serializeCommercialProfile(rows[0]) };
  });

  app.get('/vendor/documents', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const docs = await app.db
      .select()
      .from(vendorDocuments)
      .where(eq(vendorDocuments.storeId, store.id))
      .orderBy(desc(vendorDocuments.createdAt));
    return { documents: docs.map(serializeDocument) };
  });

  app.post('/vendor/documents', async (req, reply) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const regSettings = await getRegistrationSettings(app.db);

    const maxBytes = regSettings.maxDocumentSizeBytes;
    const filePart = await req.file({ limits: { files: 1, fileSize: maxBytes } });
    if (!filePart) {
      throw badRequest('FILE_REQUIRED', 'يرجى إرفاق ملف الوثيقة.');
    }

    const rawFields = filePart.fields ?? {};
    const fieldValue = (name: string): string | undefined => {
      const entry = rawFields[name];
      if (!entry) return undefined;
      const item = Array.isArray(entry) ? entry[0] : entry;
      if (item && 'value' in item && typeof item.value === 'string') return item.value;
      return undefined;
    };

    const queryObj = (req.query as Record<string, string | undefined>) ?? {};
    const docTypeRaw = fieldValue('docType') ?? queryObj.docType ?? 'commercial_reg';
    const labelRaw = fieldValue('label') ?? queryObj.label ?? '';

    const docTypeParsed = z.enum(DOC_TYPES).safeParse(docTypeRaw);
    if (!docTypeParsed.success) {
      throw badRequest('INVALID_DOC_TYPE', 'نوع الوثيقة غير مدعوم.');
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of filePart.file) {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        throw badRequest(
          'FILE_TOO_LARGE',
          `حجم الملف يتجاوز الحد الأقصى المسموح به (${Math.round(maxBytes / (1024 * 1024))} ميجابايت).`,
        );
      }
      chunks.push(chunk);
    }
    if (filePart.file.truncated) throw badRequest('DOCUMENT_TOO_LARGE', 'حجم الملف يتجاوز الحد الأقصى المسموح به.');
    if (totalBytes === 0) {
      throw badRequest('EMPTY_FILE', 'الملف المرفق فارغ.');
    }

    const buffer = Buffer.concat(chunks);
    const sniffedMime = sniffVendorDocMime(buffer);
    if (!sniffedMime || !ALLOWED_DOC_MIMES.has(sniffedMime)) {
      throw badRequest(
        'UNSUPPORTED_MIME',
        'صيغة الملف غير مدعومة. الصيغ المسموحة: PDF أو JPG أو PNG أو WebP.',
      );
    }
    if (filePart.mimetype && filePart.mimetype !== 'application/octet-stream' && filePart.mimetype !== sniffedMime) {
      throw badRequest('UNSUPPORTED_MIME', 'نوع الملف المرسل غير متطابق مع محتواه.');
    }

    const root = await getPrivateVendorDocsRoot(process.env, app.config.webDist);
    const storageKey = newVendorDocStorageKey();
    const targetPath = resolvePrivateVendorDocFile(root, storageKey);
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const originalName = sanitizeVendorDocFilename(filePart.filename || 'document');
    const defaultLabels: Record<string, string> = {
      commercial_reg: 'السجل التجاري',
      identity: 'وثيقة الهوية',
      tax_certificate: 'الشهادة الضريبية',
      freelance_doc: 'وثيقة العمل الحر',
      other: 'وثيقة إضافية',
    };
    const label = (labelRaw.trim() || defaultLabels[docTypeParsed.data] || originalName).slice(0, 180);

    await fs.writeFile(targetPath, buffer, { flag: 'wx', mode: 0o600 });

    const docId = randomUUID();
    const now = new Date();
    const record = {
      id: docId,
      storeId: store.id,
      docType: docTypeParsed.data,
      label,
      storageKey,
      originalName,
      mimeType: sniffedMime,
      byteSize: totalBytes,
      sha256,
      status: 'pending' as const,
      rejectionReason: null,
      reviewedByUserId: null,
      reviewedAt: null,
      uploadedByUserId: auth.user.id,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await app.db.transaction(async (tx) => {
        await tx.insert(vendorDocuments).values(record);
        await writeAudit(tx, {
          actorUserId: auth.user.id,
          action: 'vendor.document.uploaded',
          entity: 'vendor_document',
          entityId: docId,
          details: { storeId: store.id, docType: docTypeParsed.data, mimeType: sniffedMime, byteSize: totalBytes },
          ip: auditIp(req),
        });
      });
    } catch (err) {
      await fs.unlink(targetPath).catch(() => {});
      throw err;
    }

    reply.code(201);
    return { document: serializeDocument(record) };
  });

  app.get('/vendor-documents/:id', async (req, reply) => {
    const auth = requireAuth(req);
    const params = parse(z.object({ id: z.string().uuid() }), req.params);
    const rows = await app.db
      .select()
      .from(vendorDocuments)
      .where(eq(vendorDocuments.id, params.id))
      .limit(1);
    const doc = rows[0];
    if (!doc) throw notFound('DOCUMENT_NOT_FOUND', 'الوثيقة غير موجودة.');

    if (auth.user.role !== 'admin') {
      const storeRows = await app.db
        .select({ id: stores.id, ownerUserId: stores.ownerUserId })
        .from(stores)
        .where(and(eq(stores.id, doc.storeId), eq(stores.ownerUserId, auth.user.id)))
        .limit(1);
      if (!storeRows[0]) {
        throw notFound('DOCUMENT_NOT_FOUND', 'الوثيقة غير موجودة.');
      }
    }

    const root = await getPrivateVendorDocsRoot(process.env, app.config.webDist);
    const filePath = resolvePrivateVendorDocFile(root, doc.storageKey);
    try {
      if (!(await fs.lstat(filePath)).isFile()) throw new Error('Not a regular document file');
    } catch {
      throw notFound('DOCUMENT_FILE_MISSING', 'ملف الوثيقة غير متاح.');
    }

    await writeAudit(app.db, {
      actorUserId: auth.user.id,
      action: 'vendor.document.downloaded',
      entity: 'vendor_document',
      entityId: doc.id,
      details: { storeId: doc.storeId, role: auth.user.role },
      ip: auditIp(req),
    });

    reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header(
      'Content-Disposition',
      `attachment; filename="document"; filename*=UTF-8''${encodeURIComponent(doc.originalName).replace(/['()*]/g, character => '%' + character.charCodeAt(0).toString(16))}`,
    );
    reply.type(doc.mimeType);
    return reply.send(createReadStream(filePath));
  });

  app.get('/vendor/subscription/notifications', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const logs = await app.db
      .select()
      .from(subscriptionNotificationLogs)
      .where(eq(subscriptionNotificationLogs.storeId, store.id))
      .orderBy(desc(subscriptionNotificationLogs.sentAt))
      .limit(50);
    return { notifications: logs.map(serializeNotificationLog) };
  });

  app.get('/vendor/subscription/payments', async (req) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    const rows = await app.db
      .select()
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.storeId, store.id))
      .orderBy(desc(subscriptionPayments.createdAt))
      .limit(100);
    return { payments: rows.map(serializePayment) };
  });
}
