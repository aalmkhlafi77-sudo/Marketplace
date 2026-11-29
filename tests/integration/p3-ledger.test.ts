import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { accounts, journals, outboxEvents, postings } from '../../src/db/schema.mysql.js';
import { postJournal } from '../../src/modules/finance/ledger.js';
import { createHarness, type Harness } from '../support/harness.js';
import { adminCreds } from '../support/fixtures.js';

let h: Harness;
let adminCookie: string;

async function seedAccount(code: string, kind: string, label: string) {
  await h.app.db.insert(accounts).values({
    code,
    kind,
    label,
    currency: 'SAR',
  });
}

async function journalCount(key?: string): Promise<number> {
  const rows = key
    ? await h.app.db
        .select({ id: journals.id })
        .from(journals)
        .where(eq(journals.idempotencyKey, key))
    : await h.app.db.select({ id: journals.id }).from(journals);
  return rows.length;
}

async function postingCount(journalId: string): Promise<number> {
  const rows = await h.app.db
    .select({ id: postings.id })
    .from(postings)
    .where(eq(postings.journalId, journalId));
  return rows.length;
}

beforeAll(async () => {
  h = await createHarness();
  await h.reset();

  await h.app.inject({
    method: 'POST',
    url: '/api/setup/admin',
    payload: adminCreds,
  });
  const login = await h.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: adminCreds.email, password: adminCreds.password },
  });
  adminCookie = login.headers['set-cookie'] as string;

  await seedAccount('platform_cash', 'asset', 'نقدية المنصة');
  await seedAccount('vendor_payable', 'liability', 'مستحقات التجار');
  await seedAccount('platform_revenue', 'revenue', 'إيراد المنصة');
  await seedAccount('refund_clearing', 'asset', 'تسوية الاسترداد');
});

afterAll(async () => {
  await h.close();
});

describe('P3 — Money ledger (Journal × Posting × Account)', () => {
  it('posts a balanced journal with integer minor units', async () => {
    const before = await journalCount();
    const result = await postJournal(h.app.db, {
      kind: 'sale',
      currency: 'SAR',
      reference: 'order-demo-1',
      lines: [
        { accountCode: 'platform_cash', side: 'debit', amountMinor: 100_000 },
        { accountCode: 'vendor_payable', side: 'credit', amountMinor: 70_000 },
        { accountCode: 'platform_revenue', side: 'credit', amountMinor: 30_000 },
      ],
    });
    expect(result.replayed).toBe(false);
    expect(await journalCount()).toBe(before + 1);
    expect(await postingCount(result.journalId)).toBe(3);

    // Derived balances — never stored, never auto-adjusted.
    const rows = await h.app.db
      .select()
      .from(postings)
      .where(eq(postings.journalId, result.journalId));
    const debits = rows
      .filter((r) => r.side === 'debit')
      .reduce((s, r) => s + r.amountMinor, 0);
    const credits = rows
      .filter((r) => r.side === 'credit')
      .reduce((s, r) => s + r.amountMinor, 0);
    expect(debits).toBe(credits);
  });

  it('rejects unbalanced journals without writing anything', async () => {
    const before = await journalCount();
    await expect(
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        lines: [
          { accountCode: 'platform_cash', side: 'debit', amountMinor: 1000 },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: 900 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'JOURNAL_UNBALANCED' });
    expect(await journalCount()).toBe(before);
  });

  it('rejects non-positive or non-integer amounts', async () => {
    await expect(
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        lines: [
          { accountCode: 'platform_cash', side: 'debit', amountMinor: 0 },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: 0 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'JOURNAL_LINE_INVALID' });

    await expect(
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        lines: [
          { accountCode: 'platform_cash', side: 'debit', amountMinor: 10.5 },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: 10.5 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'JOURNAL_LINE_INVALID' });
  });

  it('rejects unknown accounts and currency mismatches', async () => {
    await expect(
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        lines: [
          { accountCode: 'no_such_account', side: 'debit', amountMinor: 100 },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: 100 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND' });

    // A USD account cannot take part in a SAR journal.
    await h.app.db.insert(accounts).values({
      code: 'usd_cash',
      kind: 'asset',
      label: 'نقدية دولارية',
      currency: 'USD',
    });
    await expect(
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        lines: [
          { accountCode: 'usd_cash', side: 'debit', amountMinor: 100 },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: 100 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_CURRENCY_MISMATCH' });
  });

  it('idempotency key posts exactly once; different lines are rejected', async () => {
    const lines = [
      { accountCode: 'platform_cash', side: 'debit' as const, amountMinor: 5000 },
      { accountCode: 'vendor_payable', side: 'credit' as const, amountMinor: 5000 },
    ];
    const first = await postJournal(h.app.db, {
      kind: 'sale',
      currency: 'SAR',
      idempotencyKey: 'ledger-key-1',
      lines,
    });
    expect(first.replayed).toBe(false);

    const replay = await postJournal(h.app.db, {
      kind: 'sale',
      currency: 'SAR',
      idempotencyKey: 'ledger-key-1',
      lines,
    });
    expect(replay.replayed).toBe(true);
    expect(replay.journalId).toBe(first.journalId);
    expect(await journalCount('ledger-key-1')).toBe(1);
    expect(await postingCount(first.journalId)).toBe(2);

    await expect(
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        idempotencyKey: 'ledger-key-1',
        lines: [
          { accountCode: 'platform_cash', side: 'debit', amountMinor: 9999 },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: 9999 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await postingCount(first.journalId)).toBe(2); // untouched
  });

  it('concurrent posts with the same key apply exactly once (real connections)', async () => {
    const lines = [
      { accountCode: 'platform_cash', side: 'debit' as const, amountMinor: 700 },
      { accountCode: 'platform_revenue', side: 'credit' as const, amountMinor: 700 },
    ];
    const [a, b] = await Promise.all([
      postJournal(h.app.db, {
        kind: 'commission',
        currency: 'SAR',
        idempotencyKey: 'ledger-race',
        lines,
      }),
      postJournal(h.app.db, {
        kind: 'commission',
        currency: 'SAR',
        idempotencyKey: 'ledger-race',
        lines,
      }),
    ]);
    expect(a.journalId).toBe(b.journalId);
    expect(await journalCount('ledger-race')).toBe(1);
    expect(await postingCount(a.journalId)).toBe(2);
  });

  it('concurrent distinct journals both post (isolation, no lost write)', async () => {
    const before = await journalCount();
    const mk = (n: number) =>
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        lines: [
          { accountCode: 'platform_cash', side: 'debit', amountMinor: 100 + n },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: 100 + n },
        ],
      });
    const [a, b] = await Promise.all([mk(1), mk(2)]);
    expect(a.journalId).not.toBe(b.journalId);
    expect(await journalCount()).toBe(before + 2);
  });

  it('admin can inspect journals and derived balances; outsiders cannot', async () => {
    const res = await h.app.inject({
      method: 'GET',
      url: '/api/admin/ledger/journals?limit=10',
      headers: { cookie: adminCookie },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.journals.length).toBeGreaterThan(0);
    expect(body.journals[0].postings.length).toBeGreaterThanOrEqual(2);

    const balances = await h.app.inject({
      method: 'GET',
      url: '/api/admin/ledger/accounts',
      headers: { cookie: adminCookie },
    });
    expect(balances.statusCode).toBe(200);
    const cash = balances
      .json()
      .accounts.find((a: { code: string }) => a.code === 'platform_cash');
    expect(cash.balance.debitMinor).toBeGreaterThan(0);

    const anon = await h.app.inject({ method: 'GET', url: '/api/admin/ledger/journals' });
    expect(anon.statusCode).toBe(401);

    // global sanity: every journal in the DB is balanced
    const all = await h.app.db
      .select({ id: journals.id })
      .from(journals);
    for (const j of all) {
      const rows = await h.app.db
        .select()
        .from(postings)
        .where(eq(postings.journalId, j.id));
      const d = rows.filter((r) => r.side === 'debit').reduce((s, r) => s + r.amountMinor, 0);
      const c = rows.filter((r) => r.side === 'credit').reduce((s, r) => s + r.amountMinor, 0);
      expect(d).toBe(c);
      expect(rows.length).toBeGreaterThanOrEqual(2);
    }
    void sql;
  });
});

/* ── Codex review: precision, semantic idempotency, atomic outbox ── */
describe('P3 — ledger review fixes', () => {
  it('REJECTS sums that only Number arithmetic would call balanced', async () => {
    const M = Number.MAX_SAFE_INTEGER;
    // debits = M+1+1 = M+2 ; credits = M+1 — differ by exactly 1 unit, but
    // Number addition rounds (M+2)≡(M+1) at 2^53 and would accept it.
    await expect(
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        lines: [
          { accountCode: 'platform_cash', side: 'debit', amountMinor: M },
          { accountCode: 'platform_cash', side: 'debit', amountMinor: 1 },
          { accountCode: 'platform_cash', side: 'debit', amountMinor: 1 },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: M },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: 1 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'JOURNAL_UNBALANCED' });

    // And an actually-balanced huge journal stays accepted (exact BigInt).
    const ok = await postJournal(h.app.db, {
      kind: 'sale',
      currency: 'SAR',
      lines: [
        // total exactly MAX_SAFE_INTEGER — the boundary must still post
        { accountCode: 'platform_cash', side: 'debit', amountMinor: M - 5 },
        { accountCode: 'platform_cash', side: 'debit', amountMinor: 5 },
        { accountCode: 'vendor_payable', side: 'credit', amountMinor: M - 5 },
        { accountCode: 'vendor_payable', side: 'credit', amountMinor: 5 },
      ],
    });
    expect(ok.replayed).toBe(false);

    // A single line beyond the safe range is rejected before any arithmetic.
    await expect(
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        lines: [
          { accountCode: 'platform_cash', side: 'debit', amountMinor: M + 2 },
          { accountCode: 'vendor_payable', side: 'credit', amountMinor: M + 2 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'JOURNAL_LINE_INVALID' });
  });

  it('same key + different kind or reference is REJECTED (semantic fingerprint)', async () => {
    const lines = [
      { accountCode: 'platform_cash', side: 'debit' as const, amountMinor: 4242 },
      { accountCode: 'vendor_payable', side: 'credit' as const, amountMinor: 4242 },
    ];
    const first = await postJournal(h.app.db, {
      kind: 'sale',
      currency: 'SAR',
      reference: 'order:aaa',
      idempotencyKey: 'sem-key',
      lines,
    });
    expect(first.replayed).toBe(false);

    // identical semantics → replay, same id
    const replay = await postJournal(h.app.db, {
      kind: 'sale',
      currency: 'SAR',
      reference: 'order:aaa',
      idempotencyKey: 'sem-key',
      lines,
    });
    expect(replay.replayed).toBe(true);
    expect(replay.journalId).toBe(first.journalId);

    // same key, different KIND → must NOT succeed as a replay
    await expect(
      postJournal(h.app.db, {
        kind: 'refund',
        currency: 'SAR',
        reference: 'order:aaa',
        idempotencyKey: 'sem-key',
        lines,
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });

    // same key, same kind, different REFERENCE (another order) → rejected
    await expect(
      postJournal(h.app.db, {
        kind: 'sale',
        currency: 'SAR',
        reference: 'order:bbb',
        idempotencyKey: 'sem-key',
        lines,
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('journal + outbox are atomic: a failed enqueue rolls the journal back', async () => {
    const before = await journalCount();
    await h.app.db.execute(
      sql`CREATE OR REPLACE FUNCTION fail_outbox_fn() RETURNS trigger AS $$
          BEGIN RAISE EXCEPTION 'forced outbox failure'; END; $$ LANGUAGE plpgsql`,
    );
    await h.app.db.execute(
      sql`CREATE TRIGGER fail_outbox_trg
          BEFORE INSERT ON outbox_events
          FOR EACH ROW WHEN (NEW.topic = 'journal.posted')
          EXECUTE FUNCTION fail_outbox_fn()`,
    );
    try {
      await expect(
        postJournal(h.app.db, {
          kind: 'sale',
          currency: 'SAR',
          lines: [
            { accountCode: 'platform_cash', side: 'debit', amountMinor: 10 },
            { accountCode: 'vendor_payable', side: 'credit', amountMinor: 10 },
          ],
        }),
      ).rejects.toThrow();
      expect(await journalCount()).toBe(before); // journal rolled back too
    } finally {
      await h.app.db.execute(
        sql`DROP TRIGGER IF EXISTS fail_outbox_trg ON outbox_events`,
      );
      await h.app.db.execute(sql`DROP FUNCTION IF EXISTS fail_outbox_fn()`);
    }
  });

  it('re-running a keyed journal adds no extra outbox events', async () => {
    const lines = [
      { accountCode: 'platform_cash', side: 'debit' as const, amountMinor: 88 },
      { accountCode: 'vendor_payable', side: 'credit' as const, amountMinor: 88 },
    ];
    const first = await postJournal(h.app.db, {
      kind: 'sale',
      currency: 'SAR',
      idempotencyKey: 'once-key',
      lines,
    });
    const countEvents = async () => {
      const rows = await h.app.db
        .select({ id: outboxEvents.id })
        .from(outboxEvents)
        .where(eq(outboxEvents.aggregateId, first.journalId));
      return rows.length;
    };
    expect(await countEvents()).toBe(1);
    await postJournal(h.app.db, {
      kind: 'sale',
      currency: 'SAR',
      idempotencyKey: 'once-key',
      lines,
    });
    expect(await countEvents()).toBe(1); // stable identity — no duplicates
  });
});
