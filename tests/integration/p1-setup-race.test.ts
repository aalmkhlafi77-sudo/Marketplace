import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, count, eq } from 'drizzle-orm';
import { auditLog, users } from '../../src/db/schema.mysql.js';
import { createHarness, type Harness } from '../support/harness.js';

let h: Harness;

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
});

afterAll(async () => {
  await h.close();
});

describe('MariaDB initial-owner serialization', () => {
  it('allows exactly one concurrent first-admin request and commits its audit row atomically', async () => {
    const payload = (email: string) => ({ email, password: 'initial-owner-safe-pass', displayName: 'Owner' });
    const [first, second] = await Promise.all([
      h.app.inject({ method: 'POST', url: '/api/setup/admin', payload: payload('owner-a@example.test') }),
      h.app.inject({ method: 'POST', url: '/api/setup/admin', payload: payload('owner-b@example.test') }),
    ]);

    expect([first.statusCode, second.statusCode].sort()).toEqual([201, 409]);
    const admins = await h.app.db.select().from(users).where(eq(users.role, 'admin'));
    expect(admins).toHaveLength(1);
    const entries = await h.app.db.select({ total: count() }).from(auditLog).where(and(
      eq(auditLog.action, 'setup.admin_created'),
      eq(auditLog.actorUserId, admins[0]!.id),
    ));
    expect(entries[0]?.total).toBe(1);
  });
});
