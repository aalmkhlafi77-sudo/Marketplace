import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { users } from '../../../db/schema.js';
import { conflict, unauthorized } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import {
  createSession,
  destroySession,
  hashPassword,
  purgeExpiredSessions,
  requireAuth,
  verifyPassword,
} from '../../../server/auth.js';
import { SESSION_COOKIE } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/pg-errors.js';

const credentialsSchema = z.object({
  email: z.string().min(3).max(254),
  password: z.string().min(1).max(200),
});

const registerSchema = z.object({
  email: z
    .string()
    .min(3)
    .max(254)
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'invalid email'),
  password: z.string().min(10, 'password must be at least 10 characters').max(200),
  displayName: z.string().min(1).max(100),
});

function publicUser(row: {
  id: string;
  email: string;
  role: string;
  displayName: string;
}) {
  return { id: row.id, email: row.email, role: row.role, displayName: row.displayName };
}

export function registerAuthRoutes(app: FastifyInstance): void {
  app.post('/auth/register', async (req, reply) => {
    const input = parse(registerSchema, req.body);
    const email = input.email.trim().toLowerCase();
    try {
      const [row] = await app.db
        .insert(users)
        .values({
          email,
          passwordHash: hashPassword(input.password),
          role: 'customer', // public self-registration is customer-only
          displayName: input.displayName.trim(),
        })
        .returning({
          id: users.id,
          email: users.email,
          role: users.role,
          displayName: users.displayName,
        });
      if (!row) throw unauthorized();
      await writeAudit(app.db, {
        actorUserId: row.id,
        action: 'auth.register',
        entity: 'user',
        entityId: row.id,
        ip: auditIp(req),
      });
      await createSession(app.db, row.id, app.config.sessionTtlDays, reply, { sameSite: app.config.sessionCookieSameSite, secure: app.config.sessionCookieSecure, partitioned: app.config.sessionCookiePartitioned });
      reply.code(201);
      return { user: publicUser(row) };
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('EMAIL_TAKEN', 'an account with this email already exists');
      }
      throw err;
    }
  });

  app.post('/auth/login', async (req, reply) => {
    const input = parse(credentialsSchema, req.body);
    const email = input.email.trim().toLowerCase();
    const rows = await app.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    const user = rows[0];
    const valid =
      user !== undefined &&
      user.status === 'active' &&
      verifyPassword(input.password, user.passwordHash);
    if (!user || !valid) {
      await writeAudit(app.db, {
        actorUserId: user?.id ?? null,
        action: 'auth.login_failed',
        entity: 'user',
        entityId: user?.id ?? null,
        details: { email },
        ip: auditIp(req),
      });
      // Generic message: never reveal whether the account exists.
      throw unauthorized('invalid email or password');
    }
    await purgeExpiredSessions(app.db);
    await createSession(app.db, user.id, app.config.sessionTtlDays, reply, { sameSite: app.config.sessionCookieSameSite, secure: app.config.sessionCookieSecure, partitioned: app.config.sessionCookiePartitioned });
    await writeAudit(app.db, {
      actorUserId: user.id,
      action: 'auth.login',
      entity: 'user',
      entityId: user.id,
      ip: auditIp(req),
    });
    return { user: publicUser(user) };
  });

  app.post('/auth/logout', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    await destroySession(app.db, reply, token, { sameSite: app.config.sessionCookieSameSite, secure: app.config.sessionCookieSecure, partitioned: app.config.sessionCookiePartitioned });
    reply.code(204);
    return null;
  });

  app.get('/auth/me', async (req) => {
    const auth = requireAuth(req);
    return { user: publicUser(auth.user) };
  });
}
