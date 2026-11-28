import { createHash } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { idempotencyKeys } from '../db/schema.js';
import type { Db } from './db.js';
import { conflict } from '../shared/errors.js';

const TTL_MS = 24 * 3_600_000;

/** Deterministic JSON hash (recursively sorted keys). */
export function stableHash(value: unknown): string {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`);
  return `{${entries.join(',')}}`;
}

function getIdempotencyKey(req: FastifyRequest): string | null {
  const raw = req.headers['idempotency-key'];
  if (typeof raw === 'string') {
    const key = raw.trim();
    if (key.length >= 1 && key.length <= 200) return key;
    if (key.length > 200) {
      throw conflict('IDEMPOTENCY_KEY_INVALID', 'idempotency key too long');
    }
  }
  return null;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

export interface IdempotentResult<T> {
  status: number;
  body: T;
}

/**
 * Wraps a state-changing handler with optional Idempotency-Key semantics:
 *  - same key + same request hash → replay of the stored response;
 *  - same key + different payload → 409 IDEMPOTENCY_KEY_REUSED;
 *  - no key → plain execution.
 * Errors thrown by the handler are not recorded (they stay deterministic).
 */
export async function withIdempotency<T>(
  db: Db,
  req: FastifyRequest,
  reply: FastifyReply,
  scope: string,
  fn: () => Promise<IdempotentResult<T>>,
): Promise<T> {
  const key = getIdempotencyKey(req);
  if (!key) {
    const result = await fn();
    reply.code(result.status);
    return result.body;
  }

  const requestHash = stableHash(req.body ?? null);
  const existingRows = await db
    .select()
    .from(idempotencyKeys)
    .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)))
    .limit(1);
  const existing = existingRows[0];
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw conflict(
        'IDEMPOTENCY_KEY_REUSED',
        'idempotency key already used with a different payload',
      );
    }
    if (existing.expiresAt.getTime() > Date.now()) {
      reply.code(existing.responseStatus);
      return existing.responseBody as T;
    }
    await db
      .delete(idempotencyKeys)
      .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)));
  }

  const result = await fn();
  const expiresAt = new Date(Date.now() + TTL_MS);
  try {
    await db.insert(idempotencyKeys).values({
      scope,
      key,
      requestHash,
      responseStatus: result.status,
      responseBody: result.body,
      expiresAt,
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    // Concurrent writer won the race — replay its stored response.
    const rows = await db
      .select()
      .from(idempotencyKeys)
      .where(
        and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)),
      )
      .limit(1);
    const row = rows[0];
    if (row && row.requestHash === requestHash) {
      reply.code(row.responseStatus);
      return row.responseBody as T;
    }
    throw conflict(
      'IDEMPOTENCY_KEY_REUSED',
      'idempotency key concurrently used with a different payload',
    );
  }

  reply.code(result.status);
  return result.body;
}
