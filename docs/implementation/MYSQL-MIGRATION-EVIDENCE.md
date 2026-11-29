# MySQL/MariaDB migration evidence ledger

**Current stage: DB03 — repository/query conversion not yet started.** DB02's initial schema bootstrap has now passed on MariaDB 10.11 in GitHub Actions. The application runtime remains PostgreSQL; this is not yet a MySQL-compatible application build or deployment approval.

## Baseline

- Pre-migration implementation SHA: `14bdb35534317a71c3f8bce9eb7e5a2e093dc820`.
- Existing implementation uses PostgreSQL 17 in local/CI tests, Drizzle `node-postgres`, and PostgreSQL migrations `drizzle/0000`–`0010`.
- Prior local evidence for that baseline: `npm run typecheck`, full 159-test suite (25 files), Vite build (119 modules), and `git diff --check` passed; GitHub CI run `46254275588` passed on the baseline SHA. This evidence is PostgreSQL evidence, not MySQL/MariaDB evidence.
- DB01 source inventory is recorded in `MYSQL-MIGRATION-AUDIT.md`.

## DB02 local checks and actual MariaDB CI

- Local `npm run typecheck`, `npm run db:mysql:generate` (25 tables, no drift), `git diff --check`, and `npm audit` (0 findings after pinning transitive esbuild to patched `0.25.12`) — PASS.
- Actual MariaDB evidence is listed below; CI, not the local checks, establishes SQL application and schema behavior.

## Acceptance ledger

| Stage / criterion | Status | Evidence / remaining proof |
|---|---|---|
| DB01: enumerate PostgreSQL-bound schema, queries, transaction and test infrastructure | **Source audit complete** | Audit document; source-only. |
| DB02 initial schema/driver/migration pipeline | **Initial schema bootstrap verified; application conversion remains incomplete** | Parallel `schema.mysql.ts`, `mysql-db.ts`, explicit `drizzle/mysql` history, generated active-operation guard, bounded mysql2 pool, UTC session setup and schema smoke script. The application still boots PostgreSQL at this intermediate checkpoint. |
| Fresh MariaDB database + ordered, rerunnable schema setup | **PASS on two consecutive CI SHAs** | GitHub Actions [46262092907](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46262092907) on `413c57b2312f7c7fe0db9f387615e30fde9f7e36` created MariaDB 10.11, applied migrations twice and passed the schema smoke (25 InnoDB/utf8mb4 tables, FKs/CHECKs, UTC, Arabic round-trip, enforced invalid-kind CHECK and active-operation unique guard). The follow-up [46262290416](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46262290416) passed the same gate with an explicit MariaDB 10.11 version assertion and workflow summary. This is schema-level evidence, not full API application migration. |
| Migrations preserve existing PostgreSQL history without executing it on MySQL | **Not implemented** | Keep PG migrations under existing path; add separate MySQL path and explicitly select dialect. |
| Every API CRUD/read/search route and PostgreSQL return/lock operation preserved | **Not migrated** | 58 `.returning()` call sites, 5 `FOR UPDATE`/skip-lock callsites, one partial unique index, one inbox conflict-ignore callsite, recursive CTE and two case-insensitive search routes identified. See audit. |
| Inventory, ledger, checkout, idempotency, outbox, inbox and rollback semantics | **Not tested on MySQL/MariaDB** | Existing PostgreSQL tests are baseline only. Need real concurrent transactions, duplicate delivery, deadlock/rollback and balance invariant tests. |
| Auth/session/CSRF on MySQL; restart continuity | **Not migrated / not tested** | Existing auth code depends on PG adapter and `RETURNING`; no change made to auth in DB01. |
| Persistent `UPLOAD_ROOT` and file/DB consistency | **Not implemented** | Current code stores under process-relative `uploads/`; actual Hostinger persistence cannot be tested here. |
| Production build/start after build, Node 22, SPA and reverse proxy | **Not ready** | Existing `start` invokes `tsx` from devDependencies; API is not compiled to JS. Static SPA path and `0.0.0.0`/`PORT` already exist; `trustProxy` is not set. |
| Hostinger assigned DB/version/connection limit and path durability | **Unknown** | No Hostinger endpoint, credentials or authorized deployment environment. Do not connect to a live database. |
| Browser visual/session acceptance | **Pending separate authorized browser** | Previous Arena session result remains `blocked_environment`; no repeated attempts. |

## Required gates before marking ready

1. Complete DB03–DB08 with explicit MySQL dialect and separate migrations; PostgreSQL artifacts remain untouched as history.
2. A real MySQL 8.0.36+ and MariaDB 10.11+ CI matrix (or final supported-engine decision justified by the actual Hostinger offering) applies a fresh schema and runs the complete preserved integration suite against each claimed engine.
3. Typecheck, build, dependency audit, full tests and `git diff --check` pass on the same final SHA. Tests must include rollback/atomic audit, idempotency replay and concurrent inventory/outbox/ledger operations.
4. Exact Hostinger Node version, MySQL/MariaDB version, connection cap, persistent upload path and reverse-proxy facts are verified in an authorized non-production deployment before calling deployment-ready.
5. Browser login/session, owner setup, CRUD, refresh, media after redeploy and independent contact handoff pass after deployment. No such result is claimed by this evidence file.
