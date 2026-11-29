import type { FastifyRequest } from 'fastify';
import type { NodePgTransaction } from 'drizzle-orm/node-postgres';
import { auditLog } from '../db/schema.js';
import type { Db } from './db.js';

export interface AuditEntry {
  actorUserId?: string | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  details?: unknown;
  ip?: string | null;
}

/** Appends one audit row. Awaited by callers so tests can assert immediately. */
export async function writeAudit(db: Db | NodePgTransaction<any, any>, entry: AuditEntry): Promise<void> {
  await db.insert(auditLog).values({
    actorUserId: entry.actorUserId ?? null,
    action: entry.action,
    entity: entry.entity ?? null,
    entityId: entry.entityId ?? null,
    details: entry.details === undefined ? null : entry.details,
    ip: entry.ip ?? null,
  });
}

export function auditIp(req: FastifyRequest): string {
  return req.ip;
}
