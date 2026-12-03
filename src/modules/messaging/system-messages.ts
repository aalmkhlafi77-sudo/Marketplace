import { createHash, randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  messageEntries,
  messageNotifications,
  messageParticipants,
  messageThreads,
  users,
} from '../../db/schema.mysql.js';
import type { Db } from '../../server/db.js';
import { isUniqueViolation } from '../../server/mysql-errors.js';
import { AppError } from '../../shared/errors.js';

export type MessagingDbOrTx = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;

export function canonicalVendorAdminThreadKey(storeId: string): string {
  const parts = ['v1', 'vendor_admin', `store:${storeId}`];
  return createHash('sha256')
    .update(`marketplace-message-thread|${parts.map((part) => `${Buffer.byteLength(part)}:${part}`).join('|')}`)
    .digest('hex');
}

export async function resolveSystemNotificationSenderTx(
  tx: MessagingDbOrTx,
  preferredActorUserId: string | null | undefined,
  vendorUserId: string,
): Promise<string | null> {
  if (preferredActorUserId && preferredActorUserId !== vendorUserId) {
    const actorRows = await tx
      .select({ id: users.id, role: users.role, status: users.status })
      .from(users)
      .where(eq(users.id, preferredActorUserId))
      .limit(1);
    if (actorRows[0] && actorRows[0].role === 'admin' && actorRows[0].status === 'active') {
      return actorRows[0].id;
    }
  }
  const admins = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'admin'), eq(users.status, 'active')))
    .limit(1);
  if (admins[0]?.id) return admins[0].id;
  if (preferredActorUserId) return preferredActorUserId;
  return null;
}

export async function ensureVendorAdminThreadTx(
  tx: MessagingDbOrTx,
  input: { storeId: string; vendorUserId: string; now?: Date },
): Promise<typeof messageThreads.$inferSelect> {
  const now = input.now ?? new Date();
  const threadKey = canonicalVendorAdminThreadKey(input.storeId);

  const existing = await tx
    .select()
    .from(messageThreads)
    .where(eq(messageThreads.threadKey, threadKey))
    .for('update')
    .limit(1);

  if (existing[0]) {
    const member = await tx
      .select({ userId: messageParticipants.userId })
      .from(messageParticipants)
      .where(
        and(
          eq(messageParticipants.threadId, existing[0].id),
          eq(messageParticipants.userId, input.vendorUserId),
        ),
      )
      .limit(1);
    if (!member[0]) {
      await tx
        .insert(messageParticipants)
        .values({
          threadId: existing[0].id,
          userId: input.vendorUserId,
          role: 'vendor',
          lastReadSequence: 0,
          joinedAt: now,
        })
        .onDuplicateKeyUpdate({ set: { role: 'vendor' } });
    }
    return existing[0];
  }

  const threadId = randomUUID();
  const admins = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'admin'), eq(users.status, 'active')));

  try {
    await tx.insert(messageThreads).values({
      id: threadId,
      threadKey,
      kind: 'vendor_admin',
      storeId: input.storeId,
      customerUserId: null,
      createdByUserId: input.vendorUserId,
      status: 'open',
      lastSequence: 0,
      createdAt: now,
      updatedAt: now,
    });

    const participantRows = [
      {
        threadId,
        userId: input.vendorUserId,
        role: 'vendor' as const,
        lastReadSequence: 0,
        joinedAt: now,
      },
      ...admins
        .filter((a) => a.id !== input.vendorUserId)
        .map((a) => ({
          threadId,
          userId: a.id,
          role: 'admin' as const,
          lastReadSequence: 0,
          joinedAt: now,
        })),
    ];
    await tx.insert(messageParticipants).values(participantRows);

    const created = await tx
      .select()
      .from(messageThreads)
      .where(eq(messageThreads.id, threadId))
      .for('update')
      .limit(1);
    if (!created[0]) {
      throw new AppError(500, 'THREAD_CREATE_FAILED', 'failed to load newly created vendor_admin thread');
    }
    return created[0];
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const raced = await tx
      .select()
      .from(messageThreads)
      .where(eq(messageThreads.threadKey, threadKey))
      .for('update')
      .limit(1);
    if (!raced[0]) throw err;
    return raced[0];
  }
}

export async function sendSystemThreadMessageTx(
  tx: MessagingDbOrTx,
  input: {
    storeId: string;
    vendorUserId: string;
    senderUserId: string;
    body: string;
    idempotencyKey: string;
    now?: Date;
  },
): Promise<{
  threadId: string;
  entryId: string;
  sequenceNo: number;
  duplicate: boolean;
}> {
  const now = input.now ?? new Date();
  const thread = await ensureVendorAdminThreadTx(tx, {
    storeId: input.storeId,
    vendorUserId: input.vendorUserId,
    now,
  });

  if (thread.status !== 'open') {
    throw new AppError(409, 'THREAD_CLOSED', 'vendor_admin thread is closed');
  }

  const requestHash = createHash('sha256').update(input.body).digest('hex');
  const existing = await tx
    .select()
    .from(messageEntries)
    .where(
      and(
        eq(messageEntries.threadId, thread.id),
        eq(messageEntries.senderUserId, input.senderUserId),
        eq(messageEntries.idempotencyKey, input.idempotencyKey),
      ),
    )
    .limit(1);

  if (existing[0]) {
    return {
      threadId: thread.id,
      entryId: existing[0].id,
      sequenceNo: existing[0].sequenceNo,
      duplicate: true,
    };
  }

  // Ensure sender is recorded in participants so thread summaries always include them
  const senderMember = await tx
    .select({ userId: messageParticipants.userId })
    .from(messageParticipants)
    .where(
      and(
        eq(messageParticipants.threadId, thread.id),
        eq(messageParticipants.userId, input.senderUserId),
      ),
    )
    .limit(1);
  if (!senderMember[0]) {
    await tx
      .insert(messageParticipants)
      .values({
        threadId: thread.id,
        userId: input.senderUserId,
        role: input.senderUserId === input.vendorUserId ? 'vendor' : 'admin',
        lastReadSequence: 0,
        joinedAt: now,
      })
      .onDuplicateKeyUpdate({ set: { lastReadSequence: 0 } });
  }

  const sequenceNo = (thread.lastSequence ?? 0) + 1;
  const entryId = randomUUID();

  await tx.insert(messageEntries).values({
    id: entryId,
    threadId: thread.id,
    sequenceNo,
    senderUserId: input.senderUserId,
    idempotencyKey: input.idempotencyKey,
    requestHash,
    body: input.body,
    createdAt: now,
  });

  await tx
    .update(messageThreads)
    .set({
      lastSequence: sequenceNo,
      lastMessageAt: now,
      updatedAt: now,
    })
    .where(eq(messageThreads.id, thread.id));

  if (input.senderUserId !== input.vendorUserId) {
    await tx.insert(messageNotifications).values({
      id: randomUUID(),
      recipientUserId: input.vendorUserId,
      threadId: thread.id,
      entryId,
      createdAt: now,
    });
  }

  return {
    threadId: thread.id,
    entryId,
    sequenceNo,
    duplicate: false,
  };
}
