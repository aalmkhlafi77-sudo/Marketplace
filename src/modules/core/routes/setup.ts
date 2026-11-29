import type { FastifyInstance } from 'fastify';
import { count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { users } from '../../../db/schema.mysql.js';
import { badRequest, conflict } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { hashPassword } from '../../../server/auth.js';
import { insertAndFetch } from '../../../server/mysql-queries.js';
import { withNamedLock } from '../../../server/db.js';
import { withIdempotency } from '../../../server/idempotency.js';

const adminSchema = z.object({
  email: z
    .string()
    .min(3)
    .max(254)
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'invalid email'),
  password: z.string().min(10, 'password must be at least 10 characters').max(200),
  displayName: z.string().min(1).max(100),
});

export function registerSetupRoutes(app: FastifyInstance): void {
  app.get('/setup/status', async () => {
    const rows = await app.db.select({ n: count() }).from(users);
    return { needsSetup: (rows[0]?.n ?? 0) === 0 };
  });

  app.post('/setup/admin', async (req, reply) => {
    const input = parse(adminSchema, req.body);
    return withIdempotency(app.db, req, reply, 'setup-admin', async () => {
      const email = input.email.trim().toLowerCase();
      try {
        const admin = await withNamedLock(app.pool, 'marketplace.initial-admin', 10, async () =>
          app.db.transaction(async (tx) => {
            const rows = await tx.select({ n: count() }).from(users);
            if ((rows[0]?.n ?? 0) > 0) {
              throw conflict('SETUP_DONE', 'initial administrator already created');
            }
            const [row] = await insertAndFetch(tx, users, {
              email,
              passwordHash: hashPassword(input.password),
              role: 'admin',
              displayName: input.displayName.trim(),
            });
            if (!row) throw badRequest('SETUP_FAILED', 'could not create administrator');
            await writeAudit(tx, {
              actorUserId: row.id,
              action: 'setup.admin_created',
              entity: 'user',
              entityId: row.id,
              details: { email: row.email },
              ip: auditIp(req),
            });
            return { id: row.id, email: row.email };
          }),
        );
        return { status: 201, body: { admin } };
      } catch (err) {
        if (err instanceof Error && err.message === 'DATABASE_LOCK_BUSY') {
          throw conflict('SETUP_BUSY', 'initial setup is already in progress; retry shortly');
        }
        throw err;
      }
    });
  });
}
