import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { eq, lt } from 'drizzle-orm';
import { sessions, users } from '../db/schema.mysql.js';
import { deleteAndFetch } from './mysql-queries.js';
import type { Db } from './db.js';
import { forbidden, unauthorized } from '../shared/errors.js';

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type SessionResolution = 'cookie_missing' | 'session_unknown' | 'session_expired' | 'user_disabled' | 'valid';

declare module 'fastify' {
  interface FastifyRequest {
    auth?: { user: User; session: Session };
    sessionResolution?: SessionResolution;
  }
}

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
export const SESSION_COOKIE = 'sid';

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    'scrypt',
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString('base64'),
    hash.toString('base64'),
  ].join('$');
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, nRaw, rRaw, pRaw, saltRaw, hashRaw] = parts;
  if (!nRaw || !rRaw || !pRaw || !saltRaw || !hashRaw) return false;
  try {
    const salt = Buffer.from(saltRaw, 'base64');
    const expected = Buffer.from(hashRaw, 'base64');
    const actual = scryptSync(password, salt, expected.length, {
      N: Number(nRaw),
      r: Number(rRaw),
      p: Number(pRaw),
    });
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  } catch {
    return false;
  }
}

export function sha256hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export async function createSession(
  db: Db,
  userId: string,
  ttlDays: number,
  reply: FastifyReply,
  cookieOptions: { sameSite: 'lax' | 'strict' | 'none'; secure: boolean; partitioned: boolean },
): Promise<void> {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);
  await db.insert(sessions).values({
    tokenHash: sha256hex(token),
    userId,
    expiresAt,
  });
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: cookieOptions.sameSite,
    path: '/',
    maxAge: ttlDays * 86_400,
    expires: expiresAt,
    secure: cookieOptions.secure,
    partitioned: cookieOptions.partitioned,
  });
}

export async function destroySession(
  db: Db,
  reply: FastifyReply,
  token: string | undefined,
  cookieOptions: { sameSite: 'lax' | 'strict' | 'none'; secure: boolean; partitioned: boolean },
): Promise<void> {
  if (token) {
    await db.delete(sessions).where(eq(sessions.tokenHash, sha256hex(token)));
  }
  reply.clearCookie(SESSION_COOKIE, { path: '/', sameSite: cookieOptions.sameSite, secure: cookieOptions.secure, partitioned: cookieOptions.partitioned });
}

/** Resolves the session cookie into req.auth (active users only). */
export async function resolveSession(
  db: Db,
  req: FastifyRequest,
  ttlDays: number,
): Promise<SessionResolution> {
  const token = req.cookies[SESSION_COOKIE];
  if (!token) return 'cookie_missing';
  const tokenHash = sha256hex(token);
  const rows = await db
    .select({ user: users, session: sessions })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);
  const row = rows[0];
  if (!row) return 'session_unknown';
  if (row.session.expiresAt.getTime() <= Date.now()) return 'session_expired';
  if (row.user.status !== 'active') return 'user_disabled';
  req.auth = { user: row.user, session: row.session };
  // Refresh last-seen at most once per hour to bound write amplification.
  if (Date.now() - row.session.lastSeenAt.getTime() > 3_600_000) {
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date() })
      .where(eq(sessions.tokenHash, tokenHash));
  }
  void ttlDays;
  return 'valid';
}

export function requireAuth(req: FastifyRequest): {
  user: User;
  session: Session;
} {
  if (!req.auth) throw unauthorized();
  return req.auth;
}

export function requireRole(
  req: FastifyRequest,
  ...roles: User['role'][]
): { user: User; session: Session } {
  const auth = requireAuth(req);
  if (!roles.includes(auth.user.role)) {
    throw forbidden(`requires role: ${roles.join(' or ')}`);
  }
  return auth;
}

/** Removes expired sessions opportunistically (cheap housekeeping). */
export async function purgeExpiredSessions(db: Db): Promise<number> {
  const deleted = await deleteAndFetch(db, sessions, lt(sessions.expiresAt, new Date()));
  return deleted.length;
}
