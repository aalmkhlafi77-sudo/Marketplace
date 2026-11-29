# PostgreSQL dependency audit for MySQL/MariaDB migration

**Historical document:** DB01 pre-conversion inventory. Its statements that the application still runs PostgreSQL and conversion has not started describe the baseline only and are superseded by [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md). Keep the inventory as historical rationale; active migration instructions are in `README.md`.

## Baseline and rollback reference

- Repository: `aalmkhlafi77-sudo/Marketplace`.
- Arena-controlled working branch: `arena/c0d47223-marketplace` (this session's branch name is fixed by Arena; no alternate branch was created).
- Baseline HEAD at audit start: `14bdb35534317a71c3f8bce9eb7e5a2e093dc820` (`feat: finish independent M02 M03 catalog UX`), pushed and used by Draft PR #2. Preserve this SHA as the pre-migration rollback point; the existing PostgreSQL migrations and historic implementation remain in Git history.
- Node `v22.22.3`, npm `10.9.2`; Drizzle ORM `^0.45.4`; Fastify `^5.12.8`; React/Vite.
- No Supabase client or storage provider exists in the application source. No existing Hostinger database was accessed.

## PostgreSQL coupling inventory

### Schema and table inventory

`src/db/schema.ts` declares 25 tables, currently using `drizzle-orm/pg-core`:

| Domain | Tables | Notable relations/invariants |
|---|---|---|
| Identity/security | `users`, `sessions`, `platform_profile`, `audit_log`, `idempotency_keys` | Session token hashes; profile singleton; audit rows; `(scope,key)` idempotency PK. |
| Catalog/vendors | `categories`, `brands`, `measurement_units`, `catalog_attributes`, `products`, `variants`, `product_attribute_values`, `product_images`, `cities`, `stores` | Category self-FK; products/store ownership; metadata FKs; JSON contact/options; SKU uniqueness; cascade, restrict and set-null semantics. |
| Finance/async | `accounts`, `journals`, `postings`, `payment_operations`, `payment_attempts`, `inbox_processed`, `outbox_events` | Integer minor-unit ledger; unique idempotency keys; consumer inbox composite PK; leased outbox; one active payment operation per intent. |
| Commerce/inventory | `orders`, `order_items`, `reservations` | Order/vendor/buyer FKs; exact share sum; unique order/variant item; active reservations and stock state. |

The schema has 47 UUID declarations, 44 timestamp declarations, 9 JSONB columns, 31 CHECK definitions, one `bigserial` (`audit_log.id`), text-backed status/type fields (no native PostgreSQL ENUM), and no PostgreSQL array column. Values such as `payment_methods`, attribute `options`, contact channels, audit/idempotency/payment metadata, and outbox payload are JSONB today; several JSON values are arrays. UUIDs are stored as native `uuid` and database-generated with `defaultRandom()` in Drizzle. Every FK delete action and unique/check/index definition must be carried into the new schema, not merely recreated approximately.

### Driver, migrations, runtime and test infrastructure

- Runtime adapter/pool/migrator: `src/server/db.ts` imports `pg`, `drizzle-orm/node-postgres`, and the node-postgres migrator. `src/server/main.ts` runs migrations automatically before listening; `src/server/app.ts` exposes a `pg.Pool` type.
- Schema/config: `src/db/schema.ts` imports `drizzle-orm/pg-core`; `drizzle.config.ts` says `dialect: postgresql`; `.env.example`, `src/server/config.ts`, and `scripts/migrate.ts` use PostgreSQL `DATABASE_URL` defaults/semantics.
- Existing migration history: 11 PostgreSQL SQL files `drizzle/0000`–`0010` plus PostgreSQL journal/snapshots in `drizzle/meta`. These must remain historical and must never be fed to a MySQL migrator. A separate MySQL migration path/journal is required.
- Local test DB: `tests/support/global-setup.ts` boots `embedded-postgres`; `tests/support/harness.ts` resets with PostgreSQL `TRUNCATE ... RESTART IDENTITY CASCADE`. `scripts/pg.mjs`, `package.json` (`pg`, `@types/pg`, `embedded-postgres`) and `vitest.config.ts` also couple local/CI tests to PostgreSQL. Tests use real DB integration (not a SQLite mock) and cover all prior functionality; preserve assertions while moving them to real MySQL/MariaDB.
- CI: `.github/workflows/ci.yml` runs npm ci, typecheck, full tests, build, but defines no DB service. It must add a real MySQL/MariaDB service and health/readiness setup.
- Initial owner setup: `src/modules/core/routes/setup.ts` uses an unprotected first-admin setup endpoint guarded by a count-then-insert transaction. Review and close the race so two concurrent initializations cannot create multiple owners; do not replace it with a fixed-password account. Setup and audit write must remain atomic.
- Uploads: `src/server/app.ts` serves `path.resolve('uploads')`; product/admin upload routes hard-code process-relative `uploads/...` paths. References are relative DB paths. This is not yet an independently persistent Hostinger media root.
- Runtime packaging: current `npm start` executes `tsx src/server/main.ts`, while `tsx` is a devDependency; `npm run build` only builds the Vite client. Production start after `npm ci --omit=dev` is therefore not presently ready. Current server does listen on `0.0.0.0` using `PORT`, and has SPA fallback; Fastify does not configure `trustProxy` today.

### PostgreSQL-specific SQL/ORM behavior found

| Construct | Occurrences/locations | Required migration treatment |
|---|---|---|
| `RETURNING` | 58 ORM call sites across auth/setup/profile, vendors, catalog/admin/media, finance/outbox, checkout | MySQL Drizzle does not provide the same portable DML return contract. Keep current API response shapes using application-generated UUIDs, transaction-scoped reselects, and explicit affected-row checks. Never assume an update/delete succeeded solely because a pre-read existed. |
| `FOR UPDATE` | 11 ORM locking call sites in stock adjustment, checkout/reservations/payments; `SKIP LOCKED` in outbox | Keep row-level locking in InnoDB transactions and test true concurrent requests. Outbox claim must remain lease-based and use supported `SKIP LOCKED` or an equivalent atomic claim. Handle deadlocks/retries without duplicate side effects. |
| Partial unique index | `payment_operations_active_uq` on `(intent_type,intent_id)` only while status is `pending`/`unknown` | MySQL/MariaDB do not support PostgreSQL partial indexes. Preserve “at most one active operation” using an indexed generated nullable guard (or an equivalent transaction-safe schema) plus a real unique key; test terminal vs active transitions and concurrent attempts. |
| `ON CONFLICT DO NOTHING` | Consumer inbox insert in `src/modules/finance/outbox.ts` | Use an atomic unique-key insert strategy that treats only the intended duplicate as “already processed”; do not use broad `INSERT IGNORE` if it can hide unrelated invalid data. Preserve per-consumer deduplication and transaction atomicity. |
| `ILIKE` | Product title/description search in `src/modules/catalog/routes/browse.ts`; store name search in `src/modules/vendors/routes/public-stores.ts` | Replace with an explicitly chosen case/accent/collation strategy. Test Arabic, English, Turkish dotted/dotless I, case behavior, wildcard escaping, and slug uniqueness. Do not silently depend on a server's default collation. |
| PostgreSQL type cast / recursive CTE | `src/modules/catalog/routes/browse.ts` uses `::uuid` in recursive category query | Rewrite cast and recursion using MySQL/MariaDB-compatible syntax; keep UNION cycle protection and root/child/grandchild tests. |
| JSONB/default expressions | Schema and migrations listed above (`'[]'::jsonb`) | Use Drizzle MySQL JSON and compatible JSON defaults/serialization. MariaDB JSON is not PostgreSQL JSONB and is an alias with different validation/index semantics; no JSONB operators were found in application SQL, but round-trip and malformed-input behavior require real-engine tests. |
| Native UUID/defaultRandom | Across the schema | Preserve UUID string API/FK semantics; use a uniform column representation and application-side UUID generation so MySQL inserts do not depend on unsupported `RETURNING` or a PostgreSQL extension/default. Ensure all FK columns have identical charset/collation/length. |
| Timestamps | 44 timestamp columns use PostgreSQL `timestamp with time zone` | MySQL `DATETIME` does not store a timezone. Define a UTC-only contract, configure driver and every pooled session to UTC, retain millisecond precision, and test read/write across non-UTC process TZ. |
| `bigserial` | Audit primary key only | Map to `BIGINT AUTO_INCREMENT`; audit identifier conversion/JSON safe range. No other sequence or `nextval` use found. |
| CHECK/text enum constraints | 31 `check()` definitions; role/status/kind/type fields are text + CHECK, not PG ENUM | Preserve named invariant checks using engine versions that enforce them; normalize syntax and test invalid writes against actual engines. Do not weaken to UI-only validation. |
| Transactions/isolation | 25 transaction call sites; financial ledger, outbox/inbox, checkout, inventory and media metadata | PostgreSQL defaults and MySQL InnoDB defaults differ (READ COMMITTED vs REPEATABLE READ). Set a deliberate session/transaction isolation level and retain locking reads/unique constraints. Test rollback, deadlock, race and idempotency behavior on target engines. |
| PostgreSQL error codes | `src/server/pg-errors.ts` and callers rely on SQLSTATE `23505` / constraint names | Implement MySQL2 duplicate/FK/check/deadlock translation using wrapped driver codes and key names; retain precise API errors and avoid message-string-only behavior where possible. |
| Advisory locks / arrays | No `pg_advisory_*`, `pg_notify`, `nextval`, native SQL arrays, or other explicit advisory-lock use found in source/tests/migrations | No direct conversion target. Do not add an advisory lock casually; a migration-runner singleton may use a documented MySQL named lock if concurrency requires it. JSON array values are not PG SQL arrays. |

### Accuracy, financial range, tenancy and destructive semantics

- Money is integer minor units (`BIGINT` columns and `bigint` arithmetic in `src/shared/money.ts`), never FLOAT/DOUBLE. Public/API and Drizzle numeric representations are currently JS `number` with `Number.isSafeInteger` checks. The migration must bound persisted/public values to the safe-integer contract or explicitly introduce a compatible string/BigInt API without silently rounding. Do not use floating point or decimal arithmetic for minor units.
- Current isolation by vendor is enforced in application queries (store ownership checks and store-scoped product routes) plus FKs; verify every mutation remains scoped to the authenticated vendor. MySQL FKs alone do not provide tenant authorization.
- Audit writes are part of selected business transactions; preserve atomicity and append-only intent. Idempotency keys, payment operation uniqueness, inbox PK, order unique keys, inventory reservations and outbox claims are correctness gates.
- MySQL DDL commonly commits implicitly. A Drizzle migration transaction cannot promise atomic rollback of a sequence of `CREATE/ALTER` statements. Plan idempotent, ordered migrations, checksummed migration ledger, preflight/version checks and recovery instructions; a partially applied DDL migration must fail closed and be repairable, never be marked complete prematurely.
- MySQL `TRUNCATE` is not the PostgreSQL multi-table transactional reset used by tests; replace fixture reset with safe FK-order deletes or isolated disposable DB creation and reset AUTO_INCREMENT explicitly. Never make integration assertions pass by disabling FK checks.

## Proposed compatible target (not yet validated against Hostinger)

Use a conservative common SQL subset and test real engines. Proposed minimums are **MySQL 8.0.36+** and **MariaDB 10.11+**; actual Hostinger database product/version is unknown and must be verified before claiming compatibility. The implementation must avoid MySQL-only syntax where MariaDB behavior differs. Use InnoDB, `utf8mb4`, UTC `DATETIME(3)`, text + enforced CHECK rather than native ENUM, app UUIDs, JSON functions only when supported by both, and no PostgreSQL migrations. A shared collation such as `utf8mb4_unicode_ci` requires explicit case/accent tests; use binary/case-sensitive collations for identifiers whose existing contract is case-sensitive. Hostinger's exact collation, version, remote DB host/port and connection cap need deployment-owner confirmation.

## Environment findings and real blockers

At audit time the sandbox had Node/npm but no `mysql`, `mariadb`, `mysqld`, `mariadbd`, Docker or Podman executable. There are no Hostinger credentials or an authorized existing database endpoint in this workspace. GitHub Actions runs [46262092907](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46262092907) and [46262290416](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46262290416) have now successfully applied and checked the initial schema on MariaDB 10.11. This is not runtime/API migration evidence. No Hostinger database has been contacted, and no media persistence claim is made.

## DB01 / DB02 disposition

DB01 inventory is complete. Initial DB02 foundation is present in parallel files: `src/db/schema.mysql.ts`, `src/server/mysql-db.ts`, `drizzle.mysql.config.ts`, and `drizzle/mysql/0000_*.sql`. The PostgreSQL runtime adapter/schema/migrations remain unchanged at this intermediate step so application behavior is not half-switched. MariaDB CI runs [46262092907](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46262092907) and [46262290416](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46262290416) apply the fresh schema twice and probe version, engines, charset, checks, FKs, UTC, Arabic round-trip and the active-operation uniqueness guard. DB02 schema bootstrap is **verified**; it does not mean the full DB02 application connection/conversion is done. DB03–DB08 remain unimplemented. Next is a staged repository/query compatibility conversion, followed by real MySQL-backed API tests before changing the runtime default; do not ship a mixed or untested production runtime.
