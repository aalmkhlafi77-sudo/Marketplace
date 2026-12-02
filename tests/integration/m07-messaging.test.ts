import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHarness, cookieHeader, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, multipartFile, type World } from '../support/fixtures.js';
import { auditLog, messageAttachments, messageEntries, messageThreads, orders, outboxEvents, postings, stores, users } from '../../src/db/schema.mysql.js';

let h: Harness;
let world: World;
let vendorA: { cookie: string; storeId: string };
let vendorB: { cookie: string; storeId: string };
let customerA: { cookie: string; userId: string };
let customerB: { cookie: string; userId: string };
let productId = '';
let variantId = '';
let threadId = '';
let privateRoot = '';
let oldChatRoot: string | undefined;

async function registerCustomer(email: string, name: string) {
  const response = await h.app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, password: 'customer-password-1', displayName: name } });
  expect(response.statusCode).toBe(201);
  return { cookie: cookieHeader(response), userId: response.json().user.id as string };
}

async function createMessage(cookie: string, key: string, body: string, attachmentIds: string[] = [], url = `/api/messages/threads/${threadId}/messages`) {
  return h.app.inject({ method: 'POST', url, headers: { cookie, 'idempotency-key': key }, payload: { body, attachmentIds } });
}

beforeAll(async () => {
  oldChatRoot = process.env.CHAT_PRIVATE_ROOT;
  privateRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'marketplace-m07-private-'));
  process.env.CHAT_PRIVATE_ROOT = privateRoot;
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h, {
    availabilityMode: 'quantity', commerceMode: 'direct_contact', revenueMode: 'subscription',
    shippingEnabled: false, paymentMethods: [], commissionBps: null,
  });
  vendorA = await enableVendor(h, world.adminCookie, 'a', 'm07-vendor-a', world.cityId);
  vendorB = await enableVendor(h, world.adminCookie, 'b', 'm07-vendor-b', world.cityId);
  customerA = await registerCustomer('m07-customer-a@acceptance.test', 'عميل M07 أ');
  customerB = await registerCustomer('m07-customer-b@acceptance.test', 'عميل M07 ب');
  const product = await h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: vendorA.cookie }, payload: {
    title: 'منتج مراسلة M07', description: 'سياق منتج للمحادثة', slug: 'm07-message-product', productType: 'variable',
    categoryId: world.categoryId, cityId: world.cityId,
    variants: [
      { sku: 'M07-BLUE', color: 'أزرق', size: 'M', priceMinor: 2500, stockOnHand: 3 },
      { sku: 'M07-RED', color: 'أحمر', size: 'L', priceMinor: 3000, stockOnHand: 2 },
    ],
  } });
  expect(product.statusCode).toBe(201);
  productId = product.json().product.id;
  const productDetail = await h.app.inject({ method: 'GET', url: `/api/vendor/products/${productId}`, headers: { cookie: vendorA.cookie } });
  expect(productDetail.statusCode).toBe(200);
  variantId = productDetail.json().variants[0].id;
  const submit = await h.app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/publish`, headers: { cookie: vendorA.cookie } });
  expect(submit.statusCode).toBe(200);
  const approval = await h.app.inject({ method: 'POST', url: `/api/admin/products/${productId}/review`, headers: { cookie: world.adminCookie }, payload: { action: 'approve' } });
  expect(approval.statusCode).toBe(200);
}, 90_000);

afterAll(async () => {
  await h?.close();
  if (oldChatRoot === undefined) delete process.env.CHAT_PRIVATE_ROOT;
  else process.env.CHAT_PRIVATE_ROOT = oldChatRoot;
  if (privateRoot) await fs.rm(privateRoot, { recursive: true, force: true });
});

describe('M07 internal messaging — MariaDB-backed authorization, durability and privacy', () => {
  it('deduplicates concurrent context threads, isolates tenants, persists idempotent messages, unread state and support', async () => {
    const financialBefore = {
      orders: (await h.app.db.select().from(orders)).length,
      outbox: (await h.app.db.select().from(outboxEvents)).length,
      postings: (await h.app.db.select().from(postings)).length,
    };
    const context = { kind: 'customer_vendor', storeId: vendorA.storeId, productId, variantId };
    const create = () => h.app.inject({ method: 'POST', url: '/api/messages/threads', headers: { cookie: customerA.cookie }, payload: context });
    const concurrent = await Promise.all([create(), create()]);
    expect(concurrent.map((response) => response.statusCode).sort()).toEqual([200, 201]);
    expect(concurrent[0]!.json().thread.id).toBe(concurrent[1]!.json().thread.id);
    threadId = concurrent[0]!.json().thread.id;
    expect(concurrent[0]!.json().thread.context).toMatchObject({ productId, variantId, title: 'منتج مراسلة M07', sku: 'M07-BLUE' });
    expect((await h.app.db.select().from(messageThreads).where(eq(messageThreads.id, threadId))).length).toBe(1);

    const missingAuth = await h.app.inject({ method: 'POST', url: '/api/messages/threads', payload: context });
    expect(missingAuth.statusCode).toBe(401);
    const foreignStoreContext = await h.app.inject({ method: 'POST', url: '/api/messages/threads', headers: { cookie: customerB.cookie }, payload: { ...context, storeId: vendorB.storeId } });
    expect(foreignStoreContext.statusCode).toBe(404);
    const foreignVariant = await h.app.inject({ method: 'POST', url: '/api/messages/threads', headers: { cookie: customerB.cookie }, payload: { ...context, variantId: '00000000-0000-4000-8000-000000000001' } });
    expect(foreignVariant.statusCode).toBe(400);

    const customerRead = await h.app.inject({ method: 'GET', url: `/api/messages/threads/${threadId}`, headers: { cookie: customerA.cookie } });
    expect(customerRead.statusCode).toBe(200);
    const otherCustomer = await h.app.inject({ method: 'GET', url: `/api/messages/threads/${threadId}`, headers: { cookie: customerB.cookie } });
    expect(otherCustomer.statusCode).toBe(404);
    const otherStore = await h.app.inject({ method: 'GET', url: `/api/messages/threads/${threadId}`, headers: { cookie: vendorB.cookie } });
    expect(otherStore.statusCode).toBe(404);
    const adminPrivateList = await h.app.inject({ method: 'GET', url: '/api/messages/threads', headers: { cookie: world.adminCookie } });
    expect(adminPrivateList.statusCode).toBe(403);
    const forgedSender = await createMessage(customerA.cookie, 'm07-message-key-0001', 'مرحباً، أريد تفاصيل المنتج', [], `/api/messages/threads/${threadId}/messages`);
    expect(forgedSender.statusCode).toBe(201);
    const firstMessage = forgedSender.json().message;
    expect(firstMessage.senderUserId).toBe(customerA.userId);
    const retry = await createMessage(customerA.cookie, 'm07-message-key-0001', 'مرحباً، أريد تفاصيل المنتج');
    expect(retry.statusCode).toBe(200);
    expect(retry.json().message.id).toBe(firstMessage.id);
    expect(retry.json().duplicate).toBe(true);
    const keyReuse = await createMessage(customerA.cookie, 'm07-message-key-0001', 'محتوى مختلف');
    expect(keyReuse.statusCode).toBe(409);
    const countAfterRetry = await h.app.db.select().from(messageEntries).where(eq(messageEntries.threadId, threadId));
    expect(countAfterRetry).toHaveLength(1);

    const vendorUnread = await h.app.inject({ method: 'GET', url: '/api/messages/unread-count', headers: { cookie: vendorA.cookie } });
    expect(vendorUnread.json().count).toBe(1);
    const vendorInbox = await h.app.inject({ method: 'GET', url: '/api/messages/threads?kind=customer_vendor&q=M07', headers: { cookie: vendorA.cookie } });
    expect(vendorInbox.statusCode).toBe(200);
    expect(vendorInbox.json().threads.map((thread: { id: string }) => thread.id)).toContain(threadId);
    const vendorRead = await h.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/read`, headers: { cookie: vendorA.cookie }, payload: {} });
    expect(vendorRead.statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/messages/unread-count', headers: { cookie: vendorA.cookie } })).json().count).toBe(0);

    const vendorReply = await createMessage(vendorA.cookie, 'm07-vendor-reply-0001', 'أهلاً بك، المنتج متوفر.', [], `/api/messages/threads/${threadId}/messages`);
    expect(vendorReply.statusCode).toBe(201);
    const delta = await h.app.inject({ method: 'GET', url: `/api/messages/threads/${threadId}/messages?afterSequence=1`, headers: { cookie: customerA.cookie } });
    expect(delta.json().messages.map((message: { sequence: number }) => message.sequence)).toEqual([2]);
    expect((await h.app.inject({ method: 'GET', url: '/api/messages/unread-count', headers: { cookie: customerA.cookie } })).json().count).toBe(1);

    const support = await h.app.inject({ method: 'POST', url: '/api/messages/threads', headers: { cookie: vendorA.cookie }, payload: { kind: 'vendor_admin' } });
    expect(support.statusCode).toBe(201);
    const supportThreadId = support.json().thread.id as string;
    const unauthorizedSupport = await h.app.inject({ method: 'POST', url: '/api/messages/threads', headers: { cookie: customerA.cookie }, payload: { kind: 'vendor_admin' } });
    expect(unauthorizedSupport.statusCode).toBe(403);
    const supportMessage = await h.app.inject({ method: 'POST', url: `/api/messages/threads/${supportThreadId}/messages`, headers: { cookie: vendorA.cookie, 'idempotency-key': 'm07-support-vendor-0001' }, payload: { body: 'أحتاج مساعدة في بيانات متجري.' } });
    expect(supportMessage.statusCode).toBe(201);
    const supportList = await h.app.inject({ method: 'GET', url: '/api/admin/support', headers: { cookie: world.adminCookie } });
    expect(supportList.statusCode).toBe(200);
    expect(supportList.json().threads.map((thread: { id: string }) => thread.id)).toContain(supportThreadId);
    const adminReply = await h.app.inject({ method: 'POST', url: `/api/admin/support/${supportThreadId}/messages`, headers: { cookie: world.adminCookie, 'idempotency-key': 'm07-support-admin-0001' }, payload: { body: 'وصلنا طلبك وسنتابع معك.' } });
    expect(adminReply.statusCode).toBe(201);
    const vendorSupportMessages = await h.app.inject({ method: 'GET', url: `/api/messages/threads/${supportThreadId}/messages`, headers: { cookie: vendorA.cookie } });
    expect(vendorSupportMessages.json().messages.map((message: { body: string }) => message.body)).toEqual(['أحتاج مساعدة في بيانات متجري.', 'وصلنا طلبك وسنتابع معك.']);

    await h.restart();
    const afterRestart = await h.app.inject({ method: 'GET', url: `/api/messages/threads/${threadId}/messages?afterSequence=0`, headers: { cookie: customerA.cookie } });
    expect(afterRestart.statusCode).toBe(200);
    expect(afterRestart.json().messages.map((message: { sequence: number }) => message.sequence)).toEqual([1, 2]);
    const financialAfter = {
      orders: (await h.app.db.select().from(orders)).length,
      outbox: (await h.app.db.select().from(outboxEvents)).length,
      postings: (await h.app.db.select().from(postings)).length,
    };
    expect(financialAfter).toEqual(financialBefore);
  }, 90_000);

  it('stores private attachments outside public roots and enforces signature, ownership, block, report and disabled-account policy', async () => {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const multipart = multipartFile('file', '../../خاص.png', 'image/png', bytes);
    const upload = await h.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/attachments`, headers: { cookie: customerA.cookie, ...multipart.headers }, payload: multipart.payload });
    expect(upload.statusCode).toBe(201);
    const attachment = upload.json().attachment;
    const attachmentRow = (await h.app.db.select().from(messageAttachments).where(eq(messageAttachments.id, attachment.id)))[0]!;
    expect(attachmentRow.displayName).toBe('خاص.png');
    expect(attachmentRow.expiresAt).toBeNull();
    expect(path.resolve(privateRoot, attachmentRow.storageKey)).not.toContain(`${path.sep}uploads${path.sep}`);
    const download = await h.app.inject({ method: 'GET', url: attachment.downloadUrl, headers: { cookie: customerA.cookie } });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toBe('image/png');
    expect(Buffer.from(download.rawPayload).equals(bytes)).toBe(true);
    const publicGuess = await h.app.inject({ method: 'GET', url: `/uploads/${attachmentRow.storageKey}` });
    expect(Buffer.from(publicGuess.rawPayload).equals(bytes)).toBe(false);
    const foreignDownload = await h.app.inject({ method: 'GET', url: attachment.downloadUrl, headers: { cookie: vendorB.cookie } });
    expect(foreignDownload.statusCode).toBe(404);
    const badContent = multipartFile('file', 'payload.png', 'image/png', Buffer.from('not really png'));
    const rejected = await h.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/attachments`, headers: { cookie: customerA.cookie, ...badContent.headers }, payload: badContent.payload });
    expect(rejected.statusCode).toBe(400);
    const tooLarge = multipartFile('file', 'too-large.png', 'image/png', Buffer.alloc(5 * 1024 * 1024 + 1, 0x41));
    const oversized = await h.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/attachments`, headers: { cookie: customerA.cookie, ...tooLarge.headers }, payload: tooLarge.payload });
    expect(oversized.statusCode).toBe(400);
    const withAttachment = await createMessage(customerA.cookie, 'm07-attachment-send-001', '', [attachment.id]);
    expect(withAttachment.statusCode).toBe(201);
    expect(withAttachment.json().message.attachments).toHaveLength(1);
    const attachmentRetry = await createMessage(customerA.cookie, 'm07-attachment-send-001', '', [attachment.id]);
    expect(attachmentRetry.statusCode).toBe(200);

    const block = await h.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/block`, headers: { cookie: vendorA.cookie } });
    expect(block.statusCode).toBe(201);
    const paused = await createMessage(customerA.cookie, 'm07-blocked-send-001', 'هل يمكنني الاستفسار؟');
    expect(paused.statusCode).toBe(409);
    const unblock = await h.app.inject({ method: 'DELETE', url: `/api/messages/threads/${threadId}/block`, headers: { cookie: vendorA.cookie } });
    expect(unblock.statusCode).toBe(204);
    const resumed = await createMessage(customerA.cookie, 'm07-unblocked-send-001', 'متابعة بعد فك الحظر');
    expect(resumed.statusCode).toBe(201);

    const report = await h.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/report`, headers: { cookie: customerA.cookie }, payload: { reason: 'رسالة غير مناسبة للمراجعة' } });
    expect(report.statusCode).toBe(201);
    const duplicateReport = await h.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/report`, headers: { cookie: customerA.cookie }, payload: { reason: 'سبب مكرر' } });
    expect(duplicateReport.statusCode).toBe(200);
    expect(duplicateReport.json().report.id).toBe(report.json().report.id);
    const adminCanReadReported = await h.app.inject({ method: 'GET', url: `/api/admin/reports/${report.json().report.id}`, headers: { cookie: world.adminCookie } });
    expect(adminCanReadReported.statusCode).toBe(200);
    const adminReportRead = await h.app.inject({ method: 'POST', url: `/api/admin/reports/${report.json().report.id}/read`, headers: { cookie: world.adminCookie } });
    expect(adminReportRead.statusCode).toBe(200);
    expect(adminReportRead.json().lastReadSequence).toBeGreaterThan(0);
    const adminCannotReadUnreported = await h.app.inject({ method: 'GET', url: `/api/messages/threads/${threadId}`, headers: { cookie: world.adminCookie } });
    expect(adminCannotReadUnreported.statusCode).toBe(404);
    const decision = await h.app.inject({ method: 'POST', url: `/api/admin/reports/${report.json().report.id}/decision`, headers: { cookie: world.adminCookie }, payload: { status: 'reviewed', note: 'تمت المراجعة وفق الصلاحية المحدودة.' } });
    expect(decision.statusCode).toBe(200);
    const deniedAfterClosure = await h.app.inject({ method: 'GET', url: `/api/admin/reports/${report.json().report.id}`, headers: { cookie: world.adminCookie } });
    expect(deniedAfterClosure.statusCode).toBe(404);
    const reportAudits = await h.app.db.select().from(auditLog).where(and(eq(auditLog.entity, 'message_report'), eq(auditLog.entityId, report.json().report.id)));
    expect(reportAudits.map((row) => row.action)).toContain('message.report.accessed');
    expect(reportAudits.map((row) => row.action)).toContain('message.report.reviewed');

    await h.app.db.update(users).set({ status: 'disabled' }).where(eq(users.id, customerA.userId));
    const disabledSend = await createMessage(customerA.cookie, 'm07-disabled-send-01', 'لن يقبل الخادم هذه الرسالة');
    expect(disabledSend.statusCode).toBe(401);
    await h.app.db.update(users).set({ status: 'active' }).where(eq(users.id, customerA.userId));
    await h.restart();
    const persistedAttachment = await h.app.inject({ method: 'GET', url: attachment.downloadUrl, headers: { cookie: customerA.cookie } });
    expect(persistedAttachment.statusCode).toBe(200);
    expect(Buffer.from(persistedAttachment.rawPayload).equals(bytes)).toBe(true);
  }, 90_000);

  it('rejects disabled stores from starting new threads, fails closed without private storage and enforces DB-backed creation limits', async () => {
    await h.app.db.update(stores).set({ status: 'disabled' }).where(eq(stores.id, vendorB.storeId));
    const disabledStore = await h.app.inject({ method: 'POST', url: '/api/messages/threads', headers: { cookie: customerB.cookie }, payload: { kind: 'customer_vendor', storeId: vendorB.storeId } });
    expect(disabledStore.statusCode).toBe(404);
    const currentRoot = process.env.CHAT_PRIVATE_ROOT;
    delete process.env.CHAT_PRIVATE_ROOT;
    try {
      const unavailable = await h.app.inject({ method: 'POST', url: `/api/messages/threads/${threadId}/attachments`, headers: { cookie: customerA.cookie } });
      expect(unavailable.statusCode).toBe(503);
    } finally {
      if (currentRoot !== undefined) process.env.CHAT_PRIVATE_ROOT = currentRoot;
    }
    const attempts = await Promise.all(Array.from({ length: 10 }, () => h.app.inject({
      method: 'POST', url: '/api/messages/threads', headers: { cookie: customerB.cookie },
      payload: { kind: 'customer_vendor', storeId: vendorA.storeId },
    })));
    expect(attempts.some((response) => response.statusCode === 429)).toBe(true);
    expect(attempts.every((response) => [200, 201, 429].includes(response.statusCode))).toBe(true);
  });
});
