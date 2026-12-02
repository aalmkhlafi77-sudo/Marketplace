import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { messageParticipants, messageReports, messageThreads, stores, users } from '../../db/schema.mysql.js';
import { requireAuth, type User } from '../../server/auth.js';
import { notFound } from '../../shared/errors.js';

export interface ThreadAccess {
  thread: typeof messageThreads.$inferSelect;
  storeOwnerUserId: string;
  user: User;
  participantRole: 'customer' | 'vendor' | 'admin';
}

export async function ensureParticipant(app: FastifyInstance, threadId: string, userId: string, role: ThreadAccess['participantRole']): Promise<void> {
  await app.db.insert(messageParticipants).values({ threadId, userId, role })
    .onDuplicateKeyUpdate({ set: { lastReadSequence: sql`${messageParticipants.lastReadSequence}` } });
}

export async function loadThreadAccess(app: FastifyInstance, req: FastifyRequest, threadId: string): Promise<ThreadAccess> {
  const { user } = requireAuth(req);
  const rows = await app.db.select({ thread: messageThreads, storeOwnerUserId: stores.ownerUserId })
    .from(messageThreads).innerJoin(stores, eq(messageThreads.storeId, stores.id))
    .where(eq(messageThreads.id, threadId)).limit(1);
  const row = rows[0];
  if (!row) throw notFound('THREAD_NOT_FOUND', 'thread not found');

  if (user.role === 'admin' && row.thread.kind === 'vendor_admin') {
    await ensureParticipant(app, threadId, user.id, 'admin');
    return { thread: row.thread, storeOwnerUserId: row.storeOwnerUserId, user, participantRole: 'admin' };
  }
  if (user.role === 'vendor' && row.storeOwnerUserId === user.id) {
    const participant = await app.db.select({ role: messageParticipants.role }).from(messageParticipants)
      .where(and(eq(messageParticipants.threadId, threadId), eq(messageParticipants.userId, user.id))).limit(1);
    if (participant[0]?.role === 'vendor') {
      return { thread: row.thread, storeOwnerUserId: row.storeOwnerUserId, user, participantRole: 'vendor' };
    }
  }
  if (user.role === 'customer' && row.thread.kind === 'customer_vendor' && row.thread.customerUserId === user.id) {
    const participant = await app.db.select({ role: messageParticipants.role }).from(messageParticipants)
      .where(and(eq(messageParticipants.threadId, threadId), eq(messageParticipants.userId, user.id))).limit(1);
    if (participant[0]?.role === 'customer') {
      return { thread: row.thread, storeOwnerUserId: row.storeOwnerUserId, user, participantRole: 'customer' };
    }
  }
  throw notFound('THREAD_NOT_FOUND', 'thread not found');
}

export async function loadReportedThreadAccess(app: FastifyInstance, req: FastifyRequest, reportId: string): Promise<{ access: ThreadAccess; report: typeof messageReports.$inferSelect }> {
  const { user } = requireAuth(req);
  if (user.role !== 'admin') throw notFound('REPORT_NOT_FOUND', 'report not found');
  const rows = await app.db.select({ report: messageReports, thread: messageThreads, storeOwnerUserId: stores.ownerUserId })
    .from(messageReports).innerJoin(messageThreads, eq(messageReports.threadId, messageThreads.id))
    .innerJoin(stores, eq(messageThreads.storeId, stores.id))
    .where(and(eq(messageReports.id, reportId), eq(messageReports.status, 'open'))).limit(1);
  const row = rows[0];
  if (!row) throw notFound('REPORT_NOT_FOUND', 'report not found');
  return {
    report: row.report,
    access: { thread: row.thread, storeOwnerUserId: row.storeOwnerUserId, user, participantRole: 'admin' },
  };
}

export async function loadOwnStore(app: FastifyInstance, userId: string) {
  const rows = await app.db.select().from(stores).where(eq(stores.ownerUserId, userId)).limit(1);
  return rows[0] ?? null;
}

export async function loadParticipantDisplayNames(app: FastifyInstance, threadId: string) {
  return app.db.select({ userId: users.id, displayName: users.displayName, role: messageParticipants.role })
    .from(messageParticipants).innerJoin(users, eq(messageParticipants.userId, users.id))
    .where(eq(messageParticipants.threadId, threadId));
}
