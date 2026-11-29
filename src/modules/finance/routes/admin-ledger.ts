import type { FastifyInstance } from 'fastify';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, journals, postings } from '../../../db/schema.mysql.js';
import { requireRole } from '../../../server/auth.js';
import { parse } from '../../../shared/validate.js';
import { accountBalance } from '../ledger.js';

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export function registerLedgerRoutes(app: FastifyInstance): void {
  app.get('/admin/ledger/accounts', async (req) => {
    requireRole(req, 'admin');
    const rows = await app.db.select().from(accounts).orderBy(asc(accounts.code));
    const withBalances = await Promise.all(
      rows.map(async (a) => ({
        ...a,
        balance: await accountBalance(app.db, a.id),
      })),
    );
    return { accounts: withBalances };
  });

  app.get('/admin/ledger/journals', async (req) => {
    requireRole(req, 'admin');
    const query = parse(listSchema, req.query);
    const rows = await app.db
      .select()
      .from(journals)
      .orderBy(desc(journals.occurredAt), desc(journals.id))
      .limit(query.limit)
      .offset(query.offset);
    const ids = rows.map((j) => j.id);
    const allPostings = ids.length
      ? await app.db
          .select({ posting: postings, accountCode: accounts.code })
          .from(postings)
          .innerJoin(accounts, eq(postings.accountId, accounts.id))
          .where(inArray(postings.journalId, ids))
          .orderBy(asc(postings.createdAt))
      : [];
    return {
      journals: rows.map((j) => ({
        ...j,
        occurredAt: j.occurredAt.toISOString(),
        createdAt: j.createdAt.toISOString(),
        postings: allPostings
          .filter((p) => p.posting.journalId === j.id)
          .map((p) => ({
            side: p.posting.side,
            amountMinor: p.posting.amountMinor,
            accountCode: p.accountCode,
          })),
      })),
      total: rows.length,
      limit: query.limit,
      offset: query.offset,
    };
  });
}
