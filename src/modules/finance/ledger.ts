import { and, eq, sql } from 'drizzle-orm';
import { accounts, journals, postings } from '../../db/schema.js';
import { badRequest, conflict } from '../../shared/errors.js';
import { isUniqueViolation } from '../../server/pg-errors.js';
import type { Db } from '../../server/db.js';
import { CURRENCIES } from '../../shared/money.js';

/**
 * Ledger core — Journal × Posting × Account.
 *
 * Invariants enforced here (inside ONE PostgreSQL transaction):
 *  - integer minor units only, every amount > 0 (no floats, no negatives);
 *  - sum(debits) === sum(credits) — journals are always balanced;
 *  - one currency per journal;
 *  - accounts must exist and share the journal currency;
 *  - a journal with an idempotency key posts EXACTLY ONCE (unique index;
 *    a replay with different lines is rejected, never silently ignored).
 *
 * Receipts/evidence are attached as `reference`/`metadata` — they are NOT
 * postings (receipt ≠ postings; variance is never auto-balanced).
 */

export type JournalKind =
  | 'sale'
  | 'refund'
  | 'commission'
  | 'subscription'
  | 'withdrawal'
  | 'adjustment';

export interface JournalLine {
  accountCode: string;
  side: 'debit' | 'credit';
  amountMinor: number;
}

export interface PostJournalInput {
  kind: JournalKind;
  currency: string;
  lines: JournalLine[];
  reference?: string | null;
  metadata?: unknown;
  idempotencyKey?: string | null;
}

export interface PostJournalResult {
  journalId: string;
  replayed: boolean;
}

function assertLines(input: PostJournalInput): void {
  if (!Object.prototype.hasOwnProperty.call(CURRENCIES, input.currency)) {
    throw badRequest('CURRENCY_NOT_SUPPORTED', `unknown currency ${input.currency}`);
  }
  if (input.lines.length < 2) {
    throw badRequest(
      'JOURNAL_UNBALANCED',
      'a journal needs at least two lines to balance',
    );
  }
  let debits = 0;
  let credits = 0;
  for (const [i, line] of input.lines.entries()) {
    if (!Number.isInteger(line.amountMinor) || line.amountMinor <= 0) {
      throw badRequest(
        'JOURNAL_LINE_INVALID',
        `line ${i}: amount must be a positive integer minor unit`,
      );
    }
    if (line.side !== 'debit' && line.side !== 'credit') {
      throw badRequest('JOURNAL_LINE_INVALID', `line ${i}: invalid side`);
    }
    if (line.side === 'debit') debits += line.amountMinor;
    else credits += line.amountMinor;
  }
  if (debits !== credits) {
    throw badRequest(
      'JOURNAL_UNBALANCED',
      `debits ${debits} != credits ${credits}`,
    );
  }
}

async function loadLinesComparison(
  db: Db,
  journalId: string,
): Promise<string> {
  const rows = await db
    .select({
      code: accounts.code,
      side: postings.side,
      amount: postings.amountMinor,
    })
    .from(postings)
    .innerJoin(accounts, eq(postings.accountId, accounts.id))
    .where(eq(postings.journalId, journalId));
  return rows
    .map((r) => `${r.code}:${r.side}:${r.amount}`)
    .sort()
    .join('|');
}

function signatureOf(lines: JournalLine[]): string {
  return lines
    .map((l) => `${l.accountCode}:${l.side}:${l.amountMinor}`)
    .sort()
    .join('|');
}

export async function postJournal(
  db: Db,
  input: PostJournalInput,
): Promise<PostJournalResult> {
  assertLines(input);

  const accountRows = await db
    .select()
    .from(accounts)
    .where(eq(accounts.currency, input.currency));
  const byCode = new Map(accountRows.map((a) => [a.code, a]));
  for (const line of input.lines) {
    if (!byCode.has(line.accountCode)) {
      const anyCurrency = await db
        .select({ code: accounts.code })
        .from(accounts)
        .where(eq(accounts.code, line.accountCode))
        .limit(1);
      if (anyCurrency.length === 0) {
        throw badRequest(
          'ACCOUNT_NOT_FOUND',
          `unknown account ${line.accountCode}`,
        );
      }
      throw badRequest(
        'ACCOUNT_CURRENCY_MISMATCH',
        `account ${line.accountCode} is not denominated in ${input.currency}`,
      );
    }
  }

  const key = input.idempotencyKey?.trim() || null;

  const existingByKey = async (): Promise<string | null> => {
    if (!key) return null;
    const rows = await db
      .select({ id: journals.id })
      .from(journals)
      .where(
        and(eq(journals.kind, input.kind), eq(journals.idempotencyKey, key)),
      )
      .limit(1);
    return rows[0]?.id ?? null;
  };

  try {
    return await db.transaction(async (tx): Promise<PostJournalResult> => {
      if (key) {
        const rows = await tx
          .select({ id: journals.id })
          .from(journals)
          .where(eq(journals.idempotencyKey, key))
          .for('update')
          .limit(1);
        const existing = rows[0];
        if (existing) {
          const stored = await loadLinesComparison(
            tx as unknown as Db,
            existing.id,
          );
          if (stored !== signatureOf(input.lines)) {
            throw conflict(
              'IDEMPOTENCY_KEY_REUSED',
              'idempotency key already used with different journal lines',
            );
          }
          return { journalId: existing.id, replayed: true };
        }
      }

      const [journal] = await tx
        .insert(journals)
        .values({
          kind: input.kind,
          reference: input.reference ?? null,
          currency: input.currency,
          metadata: input.metadata ?? null,
          idempotencyKey: key,
        })
        .returning({ id: journals.id });
      if (!journal) throw badRequest('JOURNAL_FAILED', 'journal insert failed');

      for (const line of input.lines) {
        const account = byCode.get(line.accountCode)!;
        await tx.insert(postings).values({
          journalId: journal.id,
          accountId: account.id,
          side: line.side,
          amountMinor: line.amountMinor,
        });
      }
      return { journalId: journal.id, replayed: false };
    });
  } catch (err) {
    if (isUniqueViolation(err) && key) {
      // A concurrent post with the same key committed first — replay it.
      const existing = await existingByKey();
      if (existing) {
        const stored = await loadLinesComparison(db, existing);
        if (stored !== signatureOf(input.lines)) {
          throw conflict(
            'IDEMPOTENCY_KEY_REUSED',
            'idempotency key already used with different journal lines',
          );
        }
        return { journalId: existing, replayed: true };
      }
      throw conflict(
        'IDEMPOTENCY_IN_PROGRESS',
        'concurrent journal with the same key — retry',
      );
    }
    throw err;
  }
}

/** Derived account balance — never stored, never auto-adjusted. */
export async function accountBalance(
  db: Db,
  accountId: string,
): Promise<{ debitMinor: number; creditMinor: number; balanceMinor: number }> {
  const rows = await db
    .select({
      side: postings.side,
      total: sql<number>`coalesce(sum(${postings.amountMinor}), 0)`,
    })
    .from(postings)
    .where(eq(postings.accountId, accountId))
    .groupBy(postings.side);
  let debit = 0;
  let credit = 0;
  for (const r of rows) {
    if (r.side === 'debit') debit = Number(r.total);
    else credit = Number(r.total);
  }
  return { debitMinor: debit, creditMinor: credit, balanceMinor: debit - credit };
}
