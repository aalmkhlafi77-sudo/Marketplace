import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { and, asc, desc, eq, gt, inArray, isNull, like, lt, or, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  messageAttachments, messageBlocks, messageEntries, messageNotifications, messageParticipants,
  messageReports, messageThreads, products, stores, users, variants,
} from '../../db/schema.mysql.js';
import { auditIp, writeAudit } from '../../server/audit.js';
import { requireAuth, requireRole } from '../../server/auth.js';
import { insertAndFetch } from '../../server/mysql-queries.js';
import { badRequest, conflict, notFound, AppError } from '../../shared/errors.js';
import { parse } from '../../shared/validate.js';
import { isUniqueViolation } from '../../server/mysql-errors.js';
import { loadOwnStore, loadReportedThreadAccess, loadThreadAccess, ensureParticipant, type ThreadAccess } from './access.js';
import { enforceMessageRateLimit } from './rate-limit.js';
import { getPrivateChatRoot, newPrivateStorageKey, resolvePrivateChatFile } from './private-storage.js';

const UUID = z.string().uuid();
const threadCreateSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('customer_vendor'), storeId: UUID, productId: UUID.optional(), variantId: UUID.optional() }),
  z.object({ kind: z.literal('vendor_admin') }),
]);
const threadListSchema = z.object({
  kind: z.enum(['customer_vendor', 'vendor_admin']).optional(),
  q: z.string().trim().max(100).optional(),
  storeId: UUID.optional(),
  status: z.enum(['open', 'closed']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});
const messagesQuerySchema = z.object({
  afterSequence: z.coerce.number().int().min(0).optional(),
  beforeSequence: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
const sendSchema = z.object({
  body: z.string().max(10_000).default(''),
  attachmentIds: z.array(UUID).max(5).default([]),
}).refine((value) => value.body.trim().length > 0 || value.attachmentIds.length > 0, 'message body or an attachment is required')
  .refine((value) => !value.body.includes('\0'), 'message contains an invalid character')
  .refine((value) => new Set(value.attachmentIds).size === value.attachmentIds.length, 'attachment IDs must be unique');
const reportSchema = z.object({ reason: z.string().trim().min(1).max(2000) });
const reportDecisionSchema = z.object({ status: z.enum(['reviewed', 'dismissed']), note: z.string().trim().min(1).max(2000) });
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const UPLOAD_TTL_MS = 24 * 60 * 60_000;

function sha256(value: string | Buffer): string { return createHash('sha256').update(value).digest('hex'); }
function canonicalThreadKey(parts: string[]): string { return sha256(`marketplace-message-thread|${parts.map((part) => `${Buffer.byteLength(part)}:${part}`).join('|')}`); }
function asSequence(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new AppError(500, 'MESSAGE_SEQUENCE_INVALID', 'message sequence is outside the safe integer range');
  return value;
}
function sanitizedDisplayName(name: string): string {
  const basename = path.basename(name.replaceAll('\\', '/'));
  const cleaned = basename.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 180);
  return cleaned || 'attachment';
}
function sniffMime(bytes: Buffer): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 5 && bytes.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}
function publicAttachment(row: typeof messageAttachments.$inferSelect) {
  return { id: row.id, name: row.displayName, mimeType: row.mimeType, byteSize: row.byteSize, downloadUrl: `/api/messages/attachments/${row.id}` };
}

async function ensureActiveThread(app: FastifyInstance, access: ThreadAccess) {
  const rows = await app.db.select({ status: stores.status }).from(stores).where(eq(stores.id, access.thread.storeId)).limit(1);
  const storeStatus = rows[0]?.status;
  if (!storeStatus) throw notFound('THREAD_NOT_FOUND', 'thread not found');
  if (access.thread.status !== 'open') throw conflict('THREAD_CLOSED', 'this conversation is closed');
  if (access.thread.kind === 'customer_vendor' && storeStatus === 'disabled') throw conflict('STORE_DISABLED', 'messaging is unavailable while this store is disabled');
}

async function listParticipants(app: FastifyInstance, threadId: string) {
  return app.db.select({ userId: messageParticipants.userId, role: messageParticipants.role, displayName: users.displayName })
    .from(messageParticipants).innerJoin(users, eq(messageParticipants.userId, users.id))
    .where(eq(messageParticipants.threadId, threadId));
}

async function makeThreadSummary(app: FastifyInstance, thread: typeof messageThreads.$inferSelect, userId: string) {
  const [storeRows, participantRows, cursorRows, lastRows] = await Promise.all([
    app.db.select({ name: stores.name, slug: stores.slug }).from(stores).where(eq(stores.id, thread.storeId)).limit(1),
    listParticipants(app, thread.id),
    app.db.select({ lastReadSequence: messageParticipants.lastReadSequence }).from(messageParticipants)
      .where(and(eq(messageParticipants.threadId, thread.id), eq(messageParticipants.userId, userId))).limit(1),
    thread.lastSequence > 0
      ? app.db.select().from(messageEntries).where(and(eq(messageEntries.threadId, thread.id), eq(messageEntries.sequenceNo, thread.lastSequence))).limit(1)
      : Promise.resolve([] as (typeof messageEntries.$inferSelect)[]),
  ]);
  const last = lastRows[0];
  const attachmentRows = last ? await app.db.select().from(messageAttachments).where(eq(messageAttachments.entryId, last.id)) : [];
  const others = participantRows.filter((participant) => participant.userId !== userId);
  const blockRows = await app.db.select({ blockerUserId: messageBlocks.blockerUserId }).from(messageBlocks).where(eq(messageBlocks.threadId, thread.id));
  return {
    id: thread.id,
    kind: thread.kind,
    status: thread.status,
    store: { id: thread.storeId, name: storeRows[0]?.name ?? '', slug: storeRows[0]?.slug ?? '' },
    context: thread.productId || thread.productTitleSnapshot ? { productId: thread.productId, variantId: thread.variantId, title: thread.productTitleSnapshot, sku: thread.variantSkuSnapshot } : null,
    participants: others.map(({ userId: id, role, displayName }) => ({ userId: id, role, displayName })),
    lastMessage: last ? { sequence: last.sequenceNo, body: last.body, createdAt: last.createdAt.toISOString(), attachments: attachmentRows.map(publicAttachment) } : null,
    lastSequence: thread.lastSequence,
    unreadCount: Math.max(0, thread.lastSequence - (cursorRows[0]?.lastReadSequence ?? 0)),
    blocked: blockRows.length > 0,
    blockedByMe: blockRows.some((block) => block.blockerUserId === userId),
    updatedAt: thread.updatedAt.toISOString(),
  };
}

async function createCustomerVendorThread(app: FastifyInstance, req: FastifyRequest, input: z.infer<typeof threadCreateSchema> & { kind: 'customer_vendor' }) {
  const { user } = requireRole(req, 'customer');
  const storeRows = await app.db.select().from(stores).where(eq(stores.id, input.storeId)).limit(1);
  const store = storeRows[0];
  if (!store || store.status === 'disabled' || store.status === 'registered' || store.status === 'pending_review') {
    throw notFound('STORE_NOT_FOUND', 'store not found');
  }
  let product: typeof products.$inferSelect | undefined;
  let variant: typeof variants.$inferSelect | undefined;
  if (input.productId) {
    const productRows = await app.db.select().from(products)
      .where(and(eq(products.id, input.productId), eq(products.storeId, store.id))).limit(1);
    product = productRows[0];
    if (!product || product.editorialStatus !== 'published' || product.availabilityState === 'unavailable_hidden') {
      throw notFound('PRODUCT_NOT_FOUND', 'product not found');
    }
    if (input.variantId) {
      const variantRows = await app.db.select().from(variants)
        .where(and(eq(variants.id, input.variantId), eq(variants.productId, product.id))).limit(1);
      variant = variantRows[0];
      if (!variant) throw badRequest('VARIANT_NOT_FOUND', 'selected variant does not belong to this product');
    }
  } else if (input.variantId) {
    throw badRequest('PRODUCT_REQUIRED', 'a variant requires a product context');
  }
  const threadKey = canonicalThreadKey(['v1', 'customer_vendor', `customer:${user.id}`, `store:${store.id}`, `context:${product?.id ?? 'store'}`]);
  try {
    const thread = await app.db.transaction(async (tx) => {
      const threadId = randomUUID();
      await tx.insert(messageThreads).values({
        id: threadId, threadKey, kind: 'customer_vendor', storeId: store.id, customerUserId: user.id,
        productId: product?.id ?? null, variantId: variant?.id ?? null,
        productTitleSnapshot: product?.title ?? null, variantSkuSnapshot: variant?.sku ?? null,
        createdByUserId: user.id,
      });
      await tx.insert(messageParticipants).values([
        { threadId, userId: user.id, role: 'customer' },
        { threadId, userId: store.ownerUserId, role: 'vendor' },
      ]);
      const rows = await tx.select().from(messageThreads).where(eq(messageThreads.id, threadId)).limit(1);
      return rows[0]!;
    });
    return { thread, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await app.db.select().from(messageThreads).where(eq(messageThreads.threadKey, threadKey)).limit(1);
    if (!existing[0]) throw error;
    return { thread: existing[0], created: false };
  }
}

async function createVendorAdminThread(app: FastifyInstance, req: FastifyRequest) {
  const { user } = requireRole(req, 'vendor');
  const store = await loadOwnStore(app, user.id);
  if (!store) throw notFound('STORE_NOT_FOUND', 'no store for this account');
  const threadKey = canonicalThreadKey(['v1', 'vendor_admin', `store:${store.id}`]);
  try {
    const thread = await app.db.transaction(async (tx) => {
      const threadId = randomUUID();
      await tx.insert(messageThreads).values({ id: threadId, threadKey, kind: 'vendor_admin', storeId: store.id, createdByUserId: user.id });
      const admins = await tx.select({ id: users.id }).from(users).where(and(eq(users.role, 'admin'), eq(users.status, 'active')));
      const participants = [{ threadId, userId: user.id, role: 'vendor' }, ...admins.map((admin) => ({ threadId, userId: admin.id, role: 'admin' as const }))];
      await tx.insert(messageParticipants).values(participants);
      const rows = await tx.select().from(messageThreads).where(eq(messageThreads.id, threadId)).limit(1);
      return rows[0]!;
    });
    return { thread, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await app.db.select().from(messageThreads).where(eq(messageThreads.threadKey, threadKey)).limit(1);
    if (!existing[0]) throw error;
    await ensureParticipant(app, existing[0].id, user.id, 'vendor');
    return { thread: existing[0], created: false };
  }
}

async function getMessagePage(app: FastifyInstance, threadId: string, query: z.infer<typeof messagesQuerySchema>) {
  const conditions = [eq(messageEntries.threadId, threadId)];
  if (query.afterSequence !== undefined) conditions.push(gt(messageEntries.sequenceNo, query.afterSequence));
  if (query.beforeSequence !== undefined) conditions.push(lt(messageEntries.sequenceNo, query.beforeSequence));
  const rows = await app.db.select().from(messageEntries).where(and(...conditions))
    .orderBy(query.afterSequence !== undefined ? asc(messageEntries.sequenceNo) : desc(messageEntries.sequenceNo))
    .limit(query.limit);
  const ordered = query.afterSequence !== undefined ? rows : [...rows].reverse();
  const ids = ordered.map((row) => row.id);
  const attachmentRows = ids.length ? await app.db.select().from(messageAttachments).where(inArray(messageAttachments.entryId, ids)) : [];
  const grouped = new Map<string, typeof attachmentRows>();
  for (const attachment of attachmentRows) {
    if (!attachment.entryId) continue;
    grouped.set(attachment.entryId, [...(grouped.get(attachment.entryId) ?? []), attachment]);
  }
  return ordered.map((row) => ({
    id: row.id, sequence: row.sequenceNo, senderUserId: row.senderUserId, body: row.body,
    createdAt: row.createdAt.toISOString(), attachments: (grouped.get(row.id) ?? []).map(publicAttachment),
  }));
}

async function sendMessage(app: FastifyInstance, req: FastifyRequest, threadId: string) {
  const access = await loadThreadAccess(app, req, threadId);
  const input = parse(sendSchema, req.body);
  const idempotencyKey = req.headers['idempotency-key'];
  if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
    throw badRequest('IDEMPOTENCY_KEY_REQUIRED', 'send a valid Idempotency-Key header (8–128 safe characters)');
  }
  await enforceMessageRateLimit(app.db, access.user.id, 'message');
  const requestHash = sha256(JSON.stringify({ body: input.body, attachmentIds: input.attachmentIds }));
  const result = await app.db.transaction(async (tx) => {
    const lockedRows = await tx.select().from(messageThreads).where(eq(messageThreads.id, threadId)).for('update').limit(1);
    const thread = lockedRows[0];
    if (!thread || thread.status !== 'open') throw conflict('THREAD_CLOSED', 'this conversation is closed');
    const storeRows = await tx.select({ status: stores.status }).from(stores).where(eq(stores.id, thread.storeId)).for('update').limit(1);
    if (!storeRows[0] || (thread.kind === 'customer_vendor' && storeRows[0].status === 'disabled')) throw conflict('STORE_DISABLED', 'messaging is unavailable while this store is disabled');
    const membership = await tx.select().from(messageParticipants).where(and(eq(messageParticipants.threadId, threadId), eq(messageParticipants.userId, access.user.id))).limit(1);
    if (!membership[0]) throw notFound('THREAD_NOT_FOUND', 'thread not found');
    const existing = await tx.select().from(messageEntries).where(and(eq(messageEntries.threadId, threadId), eq(messageEntries.senderUserId, access.user.id), eq(messageEntries.idempotencyKey, idempotencyKey))).limit(1);
    if (existing[0]) {
      if (existing[0].requestHash !== requestHash) throw conflict('IDEMPOTENCY_KEY_REUSED', 'this idempotency key was already used for a different message');
      const attachments = await tx.select().from(messageAttachments).where(eq(messageAttachments.entryId, existing[0].id));
      return { entry: existing[0], attachments, duplicate: true };
    }
    const blockers = await tx.select({ id: messageBlocks.id }).from(messageBlocks).where(eq(messageBlocks.threadId, threadId)).limit(1);
    if (blockers[0]) throw conflict('THREAD_BLOCKED', 'messaging is paused because this conversation is blocked');
    const attachmentRows = input.attachmentIds.length
      ? await tx.select().from(messageAttachments).where(and(eq(messageAttachments.threadId, threadId), eq(messageAttachments.uploaderUserId, access.user.id), isNull(messageAttachments.entryId), gt(messageAttachments.expiresAt, new Date()), inArray(messageAttachments.id, input.attachmentIds))).for('update')
      : [];
    if (attachmentRows.length !== input.attachmentIds.length) throw badRequest('ATTACHMENT_NOT_AVAILABLE', 'one or more attachments are missing, expired, already sent, or not yours');
    const sequenceNo = asSequence(thread.lastSequence + 1);
    const entryId = randomUUID();
    await tx.insert(messageEntries).values({ id: entryId, threadId, sequenceNo, senderUserId: access.user.id, idempotencyKey, requestHash, body: input.body.trim() });
    if (attachmentRows.length) {
      await tx.update(messageAttachments).set({ entryId, expiresAt: null }).where(inArray(messageAttachments.id, input.attachmentIds));
    }
    await tx.update(messageThreads).set({ lastSequence: sequenceNo, lastMessageAt: sql`CURRENT_TIMESTAMP(3)`, updatedAt: sql`CURRENT_TIMESTAMP(3)` }).where(eq(messageThreads.id, threadId));
    await tx.update(messageParticipants).set({ lastReadSequence: sequenceNo, lastReadAt: sql`CURRENT_TIMESTAMP(3)` })
      .where(and(eq(messageParticipants.threadId, threadId), eq(messageParticipants.userId, access.user.id)));
    const recipients = await tx.select({ userId: messageParticipants.userId }).from(messageParticipants)
      .where(and(eq(messageParticipants.threadId, threadId), sql`${messageParticipants.userId} <> ${access.user.id}`));
    if (recipients.length) {
      await tx.insert(messageNotifications).values(recipients.map((recipient) => ({ recipientUserId: recipient.userId, threadId, entryId })));
    }
    const entryRows = await tx.select().from(messageEntries).where(eq(messageEntries.id, entryId)).limit(1);
    return { entry: entryRows[0]!, attachments: attachmentRows.map((attachment) => ({ ...attachment, entryId })), duplicate: false };
  });
  return {
    message: { id: result.entry.id, sequence: result.entry.sequenceNo, senderUserId: result.entry.senderUserId, body: result.entry.body, createdAt: result.entry.createdAt.toISOString(), attachments: result.attachments.map(publicAttachment) },
    duplicate: result.duplicate,
  };
}

async function readThread(app: FastifyInstance, access: ThreadAccess, sequence: number): Promise<number> {
  return app.db.transaction(async (tx) => {
    const latestRows = await tx.select({ lastSequence: messageThreads.lastSequence }).from(messageThreads)
      .where(eq(messageThreads.id, access.thread.id)).for('update').limit(1);
    const latestSequence = latestRows[0]?.lastSequence ?? 0;
    const current = await tx.select({ lastReadSequence: messageParticipants.lastReadSequence }).from(messageParticipants)
      .where(and(eq(messageParticipants.threadId, access.thread.id), eq(messageParticipants.userId, access.user.id))).for('update').limit(1);
    const requested = Math.min(sequence, latestSequence);
    const next = Math.max(current[0]?.lastReadSequence ?? 0, requested);
    await tx.update(messageParticipants).set({ lastReadSequence: next, lastReadAt: sql`CURRENT_TIMESTAMP(3)` })
      .where(and(eq(messageParticipants.threadId, access.thread.id), eq(messageParticipants.userId, access.user.id)));
    const readEntries = await tx.select({ id: messageEntries.id }).from(messageEntries)
      .where(and(eq(messageEntries.threadId, access.thread.id), lt(messageEntries.sequenceNo, next + 1)));
    if (readEntries.length) {
      await tx.update(messageNotifications).set({ readAt: sql`CURRENT_TIMESTAMP(3)` })
        .where(and(eq(messageNotifications.recipientUserId, access.user.id), eq(messageNotifications.threadId, access.thread.id), isNull(messageNotifications.readAt), inArray(messageNotifications.entryId, readEntries.map((row) => row.id))));
    }
    return next;
  });
}

async function uploadAttachment(app: FastifyInstance, req: FastifyRequest, threadId: string) {
  const access = await loadThreadAccess(app, req, threadId);
  await ensureActiveThread(app, access);
  await enforceMessageRateLimit(app.db, access.user.id, 'attachment');
  const privateRoot = await getPrivateChatRoot(process.env, app.config.webDist);
  await opportunisticAttachmentCleanup(app, privateRoot);
  const part = await req.file({ limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 } }).catch(() => null);
  if (!part) throw badRequest('NO_FILE', 'multipart field "file" is required');
  let bytes: Buffer;
  try { bytes = await part.toBuffer(); }
  catch { throw badRequest('ATTACHMENT_TOO_LARGE', 'attachment exceeds 5 MiB'); }
  if (part.file.truncated || bytes.length < 1 || bytes.length > MAX_ATTACHMENT_BYTES) throw badRequest('ATTACHMENT_TOO_LARGE', 'attachment exceeds 5 MiB');
  const actualMime = sniffMime(bytes);
  if (!actualMime || !ALLOWED_MIMES.has(actualMime) || actualMime !== part.mimetype) throw badRequest('ATTACHMENT_TYPE_INVALID', 'only valid JPEG, PNG, WebP, and PDF files are accepted');
  const storageKey = newPrivateStorageKey();
  const absolutePath = resolvePrivateChatFile(privateRoot, storageKey);
  await fs.writeFile(absolutePath, bytes, { flag: 'wx', mode: 0o600 });
  try {
    const [row] = await insertAndFetch(app.db, messageAttachments, {
      threadId, uploaderUserId: access.user.id, storageKey, displayName: sanitizedDisplayName(part.filename),
      mimeType: actualMime, byteSize: bytes.length, sha256: sha256(bytes), expiresAt: new Date(Date.now() + UPLOAD_TTL_MS),
    });
    return { attachment: publicAttachment(row!) };
  } catch (error) {
    await fs.rm(absolutePath, { force: true }).catch(() => undefined);
    throw error;
  }
}

async function opportunisticAttachmentCleanup(app: FastifyInstance, privateRoot: string): Promise<void> {
  const expired = await app.db.select().from(messageAttachments)
    .where(and(isNull(messageAttachments.entryId), lt(messageAttachments.expiresAt, new Date()))).limit(20);
  for (const row of expired) {
    await app.db.delete(messageAttachments).where(and(eq(messageAttachments.id, row.id), isNull(messageAttachments.entryId)));
    await fs.rm(resolvePrivateChatFile(privateRoot, row.storageKey), { force: true }).catch(() => undefined);
  }
}

export function registerMessagingRoutes(app: FastifyInstance): void {
  app.post('/messages/threads', async (req, reply) => {
    const input = parse(threadCreateSchema, req.body);
    if (input.kind === 'vendor_admin') {
      await enforceMessageRateLimit(app.db, requireRole(req, 'vendor').user.id, 'thread');
      const result = await createVendorAdminThread(app, req);
      reply.code(result.created ? 201 : 200);
      return { thread: await makeThreadSummary(app, result.thread, requireAuth(req).user.id), created: result.created };
    }
    await enforceMessageRateLimit(app.db, requireRole(req, 'customer').user.id, 'thread');
    const result = await createCustomerVendorThread(app, req, input);
    reply.code(result.created ? 201 : 200);
    return { thread: await makeThreadSummary(app, result.thread, requireAuth(req).user.id), created: result.created };
  });

  app.get('/messages/threads', async (req) => {
    const auth = requireAuth(req);
    const query = parse(threadListSchema, req.query);
    const conditions = [];
    if (auth.user.role === 'customer') {
      conditions.push(eq(messageThreads.kind, 'customer_vendor'), eq(messageThreads.customerUserId, auth.user.id));
    } else if (auth.user.role === 'vendor') {
      const store = await loadOwnStore(app, auth.user.id);
      if (!store) throw notFound('STORE_NOT_FOUND', 'no store for this account');
      conditions.push(eq(messageThreads.storeId, store.id));
    } else {
      throw new AppError(403, 'FORBIDDEN', 'use the scoped support or report inbox');
    }
    if (query.kind) conditions.push(eq(messageThreads.kind, query.kind));
    if (query.status) conditions.push(eq(messageThreads.status, query.status));
    if (auth.user.role === 'vendor' && query.kind === 'vendor_admin') conditions.push(eq(messageThreads.kind, 'vendor_admin'));
    if (query.q) {
      const pattern = `%${query.q}%`;
      conditions.push(or(
        like(messageThreads.productTitleSnapshot, pattern),
        like(messageThreads.variantSkuSnapshot, pattern),
        sql`exists (select 1 from stores s where s.id = ${messageThreads.storeId} and s.name like ${pattern})`,
        sql`exists (select 1 from message_participants mp inner join users u on u.id = mp.user_id where mp.thread_id = ${messageThreads.id} and u.display_name like ${pattern})`,
        sql`exists (select 1 from message_entries me where me.thread_id = ${messageThreads.id} and me.body like ${pattern})`,
      )!);
    }
    const rows = await app.db.select({ thread: messageThreads, lastReadSequence: messageParticipants.lastReadSequence })
      .from(messageThreads).innerJoin(messageParticipants, and(eq(messageParticipants.threadId, messageThreads.id), eq(messageParticipants.userId, auth.user.id)))
      .where(and(...conditions)).orderBy(desc(messageThreads.lastMessageAt), desc(messageThreads.createdAt)).limit(query.limit).offset(query.offset);
    const summaries = await Promise.all(rows.map(({ thread }) => makeThreadSummary(app, thread, auth.user.id)));
    return { threads: summaries, limit: query.limit, offset: query.offset };
  });

  app.get('/messages/threads/:id', async (req) => {
    const { id } = req.params as { id: string };
    const access = await loadThreadAccess(app, req, id);
    return { thread: await makeThreadSummary(app, access.thread, access.user.id) };
  });

  app.get('/messages/threads/:id/messages', async (req) => {
    const { id } = req.params as { id: string };
    const access = await loadThreadAccess(app, req, id);
    const query = parse(messagesQuerySchema, req.query);
    const page = await getMessagePage(app, id, query);
    return { messages: page, lastSequence: access.thread.lastSequence, hasMore: page.length === query.limit };
  });

  app.post('/messages/threads/:id/messages', async (req, reply) => {
    const { id } = req.params as { id: string };
    const result = await sendMessage(app, req, id);
    reply.code(result.duplicate ? 200 : 201);
    return result;
  });

  app.post('/messages/threads/:id/read', async (req) => {
    const { id } = req.params as { id: string };
    const access = await loadThreadAccess(app, req, id);
    const body = z.object({ sequence: z.coerce.number().int().min(0).optional() }).parse(req.body ?? {});
    return { lastReadSequence: await readThread(app, access, body.sequence ?? access.thread.lastSequence) };
  });

  app.get('/messages/unread-count', async (req) => {
    const { user } = requireAuth(req);
    const rows = await app.db.select({ lastSequence: messageThreads.lastSequence, lastReadSequence: messageParticipants.lastReadSequence })
      .from(messageParticipants).innerJoin(messageThreads, eq(messageParticipants.threadId, messageThreads.id))
      .where(eq(messageParticipants.userId, user.id));
    return { count: rows.reduce((sum, row) => sum + Math.max(0, row.lastSequence - row.lastReadSequence), 0) };
  });

  app.get('/messages/notifications', async (req) => {
    const { user } = requireAuth(req);
    const rows = await app.db.select({ notification: messageNotifications, thread: messageThreads, storeName: stores.name, entry: messageEntries })
      .from(messageNotifications).innerJoin(messageThreads, eq(messageNotifications.threadId, messageThreads.id))
      .innerJoin(stores, eq(messageThreads.storeId, stores.id)).innerJoin(messageEntries, eq(messageNotifications.entryId, messageEntries.id))
      .where(eq(messageNotifications.recipientUserId, user.id)).orderBy(desc(messageNotifications.createdAt)).limit(50);
    return { notifications: rows.map(({ notification, thread, storeName, entry }) => ({
      id: notification.id, threadId: thread.id, kind: thread.kind, storeName, sequence: entry.sequenceNo,
      preview: entry.body.slice(0, 160), createdAt: notification.createdAt.toISOString(), readAt: notification.readAt?.toISOString() ?? null,
    })) };
  });

  app.post('/messages/threads/:id/attachments', async (req, reply) => {
    const { id } = req.params as { id: string };
    const result = await uploadAttachment(app, req, id);
    reply.code(201);
    return result;
  });

  app.get('/messages/attachments/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!UUID.safeParse(id).success) throw notFound('ATTACHMENT_NOT_FOUND', 'attachment not found');
    const rows = await app.db.select().from(messageAttachments).where(eq(messageAttachments.id, id)).limit(1);
    const attachment = rows[0];
    if (!attachment) throw notFound('ATTACHMENT_NOT_FOUND', 'attachment not found');
    const { user } = requireAuth(req);
    let authorized = false;
    let viaSupport = false;
    try {
      const access = await loadThreadAccess(app, req, attachment.threadId);
      authorized = true;
      viaSupport = access.thread.kind === 'vendor_admin' && user.role === 'admin';
    } catch (error) {
      if (!(error instanceof AppError) || error.status !== 404) throw error;
      if (user.role === 'admin') {
        const reports = await app.db.select({ id: messageReports.id }).from(messageReports)
          .where(and(eq(messageReports.threadId, attachment.threadId), eq(messageReports.status, 'open'))).limit(1);
        if (reports[0]) {
          authorized = true;
          await writeAudit(app.db, { actorUserId: user.id, action: 'message.report.attachment_accessed', entity: 'message_report', entityId: reports[0].id, details: { attachmentId: id, threadId: attachment.threadId }, ip: auditIp(req) });
        }
      }
    }
    if (!authorized) throw notFound('ATTACHMENT_NOT_FOUND', 'attachment not found');
    if (viaSupport) await writeAudit(app.db, { actorUserId: user.id, action: 'message.support.attachment_accessed', entity: 'message_attachment', entityId: id, details: { threadId: attachment.threadId }, ip: auditIp(req) });
    const privateRoot = await getPrivateChatRoot(process.env, app.config.webDist);
    const absolute = resolvePrivateChatFile(privateRoot, attachment.storageKey);
    await fs.access(absolute);
    reply.header('Content-Type', attachment.mimeType).header('Content-Length', String(attachment.byteSize))
      .header('Content-Disposition', `attachment; filename="attachment"; filename*=UTF-8''${encodeURIComponent(attachment.displayName)}`)
      .header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff');
    return reply.send(createReadStream(absolute));
  });

  app.post('/messages/threads/:id/report', async (req, reply) => {
    const { id } = req.params as { id: string };
    const access = await loadThreadAccess(app, req, id);
    if (access.user.role === 'admin') throw notFound('THREAD_NOT_FOUND', 'thread not found');
    const input = parse(reportSchema, req.body);
    await enforceMessageRateLimit(app.db, access.user.id, 'report');
    const existing = await app.db.select().from(messageReports)
      .where(and(eq(messageReports.threadId, id), eq(messageReports.reporterUserId, access.user.id))).limit(1);
    if (existing[0]) { reply.code(200); return { report: { id: existing[0].id, status: existing[0].status }, created: false }; }
    let report: typeof messageReports.$inferSelect;
    try {
      report = await app.db.transaction(async (tx) => {
        const reportId = randomUUID();
        await tx.insert(messageReports).values({ id: reportId, threadId: id, reporterUserId: access.user.id, reason: input.reason });
        const inserted = await tx.select().from(messageReports).where(eq(messageReports.id, reportId)).limit(1);
        if (!inserted[0]) throw new Error('report insert failed');
        await writeAudit(tx, { actorUserId: access.user.id, action: 'message.report.created', entity: 'message_report', entityId: reportId, details: { threadId: id }, ip: auditIp(req) });
        return inserted[0];
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const raced = await app.db.select().from(messageReports)
        .where(and(eq(messageReports.threadId, id), eq(messageReports.reporterUserId, access.user.id))).limit(1);
      if (!raced[0]) throw error;
      reply.code(200);
      return { report: { id: raced[0].id, status: raced[0].status }, created: false };
    }
    reply.code(201);
    return { report: { id: report.id, status: report.status }, created: true };
  });

  app.post('/messages/threads/:id/block', async (req, reply) => {
    const { id } = req.params as { id: string };
    const access = await loadThreadAccess(app, req, id);
    if (access.thread.kind !== 'customer_vendor' || access.user.role === 'admin') throw badRequest('BLOCK_NOT_SUPPORTED', 'this conversation cannot be blocked');
    const other = (await listParticipants(app, id)).find((participant) => participant.userId !== access.user.id);
    if (!other) throw notFound('THREAD_NOT_FOUND', 'thread not found');
    await app.db.transaction(async (tx) => {
      await tx.select({ id: messageThreads.id }).from(messageThreads).where(eq(messageThreads.id, id)).for('update');
      await tx.insert(messageBlocks).values({ threadId: id, blockerUserId: access.user.id, blockedUserId: other.userId })
        .onDuplicateKeyUpdate({ set: { createdAt: sql`CURRENT_TIMESTAMP(3)` } });
      await writeAudit(tx, { actorUserId: access.user.id, action: 'message.block.created', entity: 'message_thread', entityId: id, details: { blockedUserId: other.userId }, ip: auditIp(req) });
    });
    reply.code(201);
    return { blocked: true };
  });

  app.delete('/messages/threads/:id/block', async (req, reply) => {
    const { id } = req.params as { id: string };
    const access = await loadThreadAccess(app, req, id);
    await app.db.transaction(async (tx) => {
      await tx.select({ id: messageThreads.id }).from(messageThreads).where(eq(messageThreads.id, id)).for('update');
      const removed = await tx.delete(messageBlocks).where(and(eq(messageBlocks.threadId, id), eq(messageBlocks.blockerUserId, access.user.id)));
      void removed;
      await writeAudit(tx, { actorUserId: access.user.id, action: 'message.block.removed', entity: 'message_thread', entityId: id, ip: auditIp(req) });
    });
    reply.code(204);
    return null;
  });

  app.get('/admin/support', async (req) => {
    requireRole(req, 'admin');
    const query = parse(threadListSchema, req.query);
    const conditions = [eq(messageThreads.kind, 'vendor_admin')];
    if (query.storeId) conditions.push(eq(messageThreads.storeId, query.storeId));
    if (query.status) conditions.push(eq(messageThreads.status, query.status));
    if (query.q) {
      const pattern = `%${query.q}%`;
      conditions.push(or(
        sql`exists (select 1 from stores s where s.id = ${messageThreads.storeId} and s.name like ${pattern})`,
        sql`exists (select 1 from message_participants mp inner join users u on u.id = mp.user_id where mp.thread_id = ${messageThreads.id} and u.display_name like ${pattern})`,
        sql`exists (select 1 from message_entries me where me.thread_id = ${messageThreads.id} and me.body like ${pattern})`,
      )!);
    }
    const threads = await app.db.select().from(messageThreads).where(and(...conditions))
      .orderBy(desc(messageThreads.lastMessageAt), desc(messageThreads.createdAt)).limit(query.limit).offset(query.offset);
    const actor = requireAuth(req).user;
    const summaries = await Promise.all(threads.map(async (thread) => {
      await ensureParticipant(app, thread.id, actor.id, 'admin');
      return makeThreadSummary(app, thread, actor.id);
    }));
    return { threads: summaries, limit: query.limit, offset: query.offset };
  });

  app.get('/admin/reports', async (req) => {
    requireRole(req, 'admin');
    const query = parse(z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).max(10_000).default(0), status: z.enum(['open', 'reviewed', 'dismissed']).default('open') }), req.query);
    const rows = await app.db.select({ report: messageReports, thread: messageThreads, storeName: stores.name, reporterName: users.displayName })
      .from(messageReports).innerJoin(messageThreads, eq(messageReports.threadId, messageThreads.id))
      .innerJoin(stores, eq(messageThreads.storeId, stores.id)).innerJoin(users, eq(messageReports.reporterUserId, users.id))
      .where(eq(messageReports.status, query.status)).orderBy(desc(messageReports.createdAt)).limit(query.limit).offset(query.offset);
    return { reports: rows.map(({ report, thread, storeName, reporterName }) => ({ id: report.id, threadId: thread.id, kind: thread.kind, store: { id: thread.storeId, name: storeName }, reporter: reporterName, reason: report.reason, status: report.status, createdAt: report.createdAt.toISOString() })) };
  });

  app.get('/admin/reports/:id', async (req) => {
    const { user } = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const { access, report } = await loadReportedThreadAccess(app, req, id);
    const messages = await getMessagePage(app, access.thread.id, { limit: 100 });
    await writeAudit(app.db, { actorUserId: user.id, action: 'message.report.accessed', entity: 'message_report', entityId: id, details: { threadId: access.thread.id }, ip: auditIp(req) });
    return { report: { id, threadId: access.thread.id, reason: report.reason, status: report.status }, thread: await makeThreadSummary(app, access.thread, user.id), messages };
  });

  app.post('/admin/reports/:id/decision', async (req) => {
    const { user } = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const input = parse(reportDecisionSchema, req.body);
    await app.db.transaction(async (tx) => {
      const rows = await tx.select().from(messageReports).where(and(eq(messageReports.id, id), eq(messageReports.status, 'open'))).for('update').limit(1);
      const current = rows[0];
      if (!current) throw notFound('REPORT_NOT_FOUND', 'report not found');
      await tx.update(messageReports).set({ status: input.status, reviewedByUserId: user.id, reviewedAt: sql`CURRENT_TIMESTAMP(3)`, reviewNote: input.note }).where(eq(messageReports.id, id));
      await writeAudit(tx, { actorUserId: user.id, action: `message.report.${input.status}`, entity: 'message_report', entityId: id, details: { threadId: current.threadId }, ip: auditIp(req) });
      return current;
    });
    return { report: { id, status: input.status } };
  });

  app.get('/admin/support/:id', async (req) => {
    requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const access = await loadThreadAccess(app, req, id);
    if (access.thread.kind !== 'vendor_admin') throw notFound('THREAD_NOT_FOUND', 'thread not found');
    await ensureParticipant(app, id, access.user.id, 'admin');
    return { thread: await makeThreadSummary(app, access.thread, access.user.id) };
  });

  app.get('/admin/support/:id/messages', async (req) => {
    requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const access = await loadThreadAccess(app, req, id);
    if (access.thread.kind !== 'vendor_admin') throw notFound('THREAD_NOT_FOUND', 'thread not found');
    const query = parse(messagesQuerySchema, req.query);
    return { messages: await getMessagePage(app, id, query), lastSequence: access.thread.lastSequence };
  });

  app.post('/admin/support/:id/messages', async (req, reply) => {
    requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const access = await loadThreadAccess(app, req, id);
    if (access.thread.kind !== 'vendor_admin') throw notFound('THREAD_NOT_FOUND', 'thread not found');
    await writeAudit(app.db, { actorUserId: access.user.id, action: 'message.support.accessed', entity: 'message_thread', entityId: id, ip: auditIp(req) });
    const result = await sendMessage(app, req, id);
    await writeAudit(app.db, { actorUserId: access.user.id, action: 'message.support.replied', entity: 'message_entry', entityId: result.message.id, details: { threadId: id, sequence: result.message.sequence }, ip: auditIp(req) });
    reply.code(result.duplicate ? 200 : 201);
    return result;
  });

  app.post('/admin/support/:id/read', async (req) => {
    const access = await loadThreadAccess(app, req, (req.params as { id: string }).id);
    if (access.user.role !== 'admin' || access.thread.kind !== 'vendor_admin') throw notFound('THREAD_NOT_FOUND', 'thread not found');
    return { lastReadSequence: await readThread(app, access, access.thread.lastSequence) };
  });

  // Keep storage maintenance opportunistic and bounded; there is no resident worker.
  app.addHook('onReady', async () => {
    if (!process.env.CHAT_PRIVATE_ROOT) return;
    try {
      const root = await getPrivateChatRoot(process.env, app.config.webDist);
      await opportunisticAttachmentCleanup(app, root);
    } catch (error) {
      app.log.warn({ error }, 'private chat storage is unavailable; attachments remain disabled');
    }
  });
}
