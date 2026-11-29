import { and, eq, sql } from 'drizzle-orm';
import { accounts, journals, outboxEvents, postings } from '../../db/schema.mysql.js';
import { badRequest, conflict } from '../../shared/errors.js';
import { isUniqueViolation } from '../../server/mysql-errors.js';
import { stableHash } from '../../server/idempotency.js';
import type { Db } from '../../server/db.js';
import { assertMinorInt, CURRENCIES } from '../../shared/money.js';
import { AppError } from '../../shared/errors.js';
import { insertAndFetch } from '../../server/mysql-queries.js';

/**
 * Ledger core — Journal × Posting × Account.
 *
 * Invariants (one MySQL/InnoDB transaction each):
 *  - integer minor units only, amounts > 0, every SUM computed in BigInt
 *    and bounded by MAX_SAFE_INTEGER — no silent Number narrowing;
 *  - sum(debits) === sum(credits) — always balanced;
 *  - one currency per journal; accounts exist in that currency;
 *  - a keyed journal posts EXACTLY ONCE with a SEMANTIC fingerprint
 *    {kind, reference, lines}: same key + different semantics → 409;
 *  - every new journal enqueues its `journal.posted` outbox event in the
 *    SAME transaction (replays enqueue nothing — stable event identity
 *    is the journal id, so re-running work adds no logical duplicates).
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

const MAX = BigInt(Number.MAX_SAFE_INTEGER);

/** Exact BigInt balance check — the Number version silently equaled M+2≡M+1. */
function exactBalance(input: PostJournalInput): void {
  let debits = 0n;
  let credits = 0n;
  for (const [i, line] of input.lines.entries()) {
    try {
      assertMinorInt(line.amountMinor, `line ${i} amount`);
    } catch (err) {
      if (err instanceof AppError) {
        throw badRequest('JOURNAL_LINE_INVALID', err.message);
      }
      throw err;
    }
    if (line.amountMinor <= 0) {
      throw badRequest(
        'JOURNAL_LINE_INVALID',
        `line ${i}: amount must be a positive integer minor unit`,
      );
    }
    if (line.side !== 'debit' && line.side !== 'credit') {
      throw badRequest('JOURNAL_LINE_INVALID', `line ${i}: invalid side`);
    }
    if (line.side === 'debit') debits += BigInt(line.amountMinor);
    else credits += BigInt(line.amountMinor);
  }
  if (debits !== credits) {
    throw badRequest(
      'JOURNAL_UNBALANCED',
      `debits ${debits} != credits ${credits}`,
    );
  }
  if (debits > MAX || credits > MAX) {
    throw badRequest(
      'JOURNAL_AMOUNT_OVERFLOW',
      'journal totals exceed the safe integer range',
    );
  }
}

function fingerprintOf(input: PostJournalInput): string {
  return stableHash({
    kind: input.kind,
    reference: input.reference ?? null,
    lines: input.lines
      .map((l) => `${l.accountCode}:${l.side}:${l.amountMinor}`)
      .sort(),
  });
}

export async function postJournal(
  db: Db,
  input: PostJournalInput,
): Promise<PostJournalResult> {
  if (!Object.prototype.hasOwnProperty.call(CURRENCIES, input.currency)) {
    throw badRequest('CURRENCY_NOT_SUPPORTED', `unknown currency ${input.currency}`);
  }
  if (input.lines.length < 2) {
    throw badRequest(
      'JOURNAL_UNBALANCED',
      'a journal needs at least two lines to balance',
    );
  }
  exactBalance(input);
  const fingerprint = fingerprintOf(input);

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
        throw badRequest('ACCOUNT_NOT_FOUND', `unknown account ${line.accountCode}`);
      }
      throw badRequest(
        'ACCOUNT_CURRENCY_MISMATCH',
        `account ${line.accountCode} is not denominated in ${input.currency}`,
      );
    }
  }

  const key = input.idempotencyKey?.trim() || null;

  async function replayOf(storedId: string): Promise<PostJournalResult> {
    const rows = await db
      .select({
        id: journals.id,
        fp: journals.idempotencyFingerprint,
        kind: journals.kind,
        reference: journals.reference,
      })
      .from(journals)
      .where(eq(journals.id, storedId))
      .limit(1);
    const row = rows[0];
    if (!row) throw conflict('IDEMPOTENCY_IN_PROGRESS', 'journal vanished — retry');
    if (row.fp !== fingerprint) {
      throw conflict(
        'IDEMPOTENCY_KEY_REUSED',
        'idempotency key already used with different kind/reference/lines',
      );
    }
    return { journalId: row.id, replayed: true };
  }

  async function findKey(tx: Db): Promise<string | null> {
    if (!key) return null;
    const rows = await tx
      .select({ id: journals.id })
      .from(journals)
      .where(eq(journals.idempotencyKey, key))
      .limit(1);
    return rows[0]?.id ?? null;
  }

  try {
    return await db.transaction(async (tx): Promise<PostJournalResult> => {
      if (key) {
        const existingId = await findKey(tx as unknown as Db);
        if (existingId) return replayOf(existingId);
      }

      const [journal] = await insertAndFetch(tx, journals, {
        kind: input.kind,
        reference: input.reference ?? null,
        currency: input.currency,
        metadata: input.metadata ?? null,
        idempotencyKey: key,
        idempotencyFingerprint: fingerprint,
      });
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

      // Outbox event shares the journal transaction and uses the journal id
      // as its stable identity — replaying the journal enqueues NOTHING.
      await tx.insert(outboxEvents).values({
        topic: 'journal.posted',
        aggregateType: 'journal',
        aggregateId: journal.id,
        payload: {
          journalId: journal.id,
          kind: input.kind,
          reference: input.reference ?? null,
          currency: input.currency,
        },
      });

      return { journalId: journal.id, replayed: false };
    });
  } catch (err) {
    if (isUniqueViolation(err) && key) {
      const existingId = await findKey(db);
      if (existingId) return replayOf(existingId);
      throw conflict(
        'IDEMPOTENCY_IN_PROGRESS',
        'concurrent journal with the same key — retry',
      );
    }
    throw err;
  }
}

/** Derived account balance — BigInt sums, explicit safe bound, never stored. */
export async function accountBalance(
  db: Db,
  accountId: string,
): Promise<{ debitMinor: number; creditMinor: number; balanceMinor: number }> {
  const rows = await db
    .select({
      side: postings.side,
      total: sql<string>`cast(coalesce(sum(${postings.amountMinor}), 0) as char)`,
    })
    .from(postings)
    .where(eq(postings.accountId, accountId))
    .groupBy(postings.side);
  let debit = 0n;
  let credit = 0n;
  for (const r of rows) {
    const v = BigInt(r.total);
    if (v > MAX || v < -MAX) {
      throw new AppError(400, 'AMOUNT_OVERFLOW', 'account balance exceeds safe integer range');
    }
    if (r.side === 'debit') debit = v;
    else credit = v;
  }
  const balance = debit - credit;
  if (balance > MAX || balance < -MAX) {
    throw new AppError(400, 'AMOUNT_OVERFLOW', 'account balance exceeds safe integer range');
  }
  return {
    debitMinor: Number(debit),
    creditMinor: Number(credit),
    balanceMinor: Number(balance),
  };
}

void and;
