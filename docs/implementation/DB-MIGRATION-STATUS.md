# MySQL/MariaDB conversion — DB02–DB08 status

**Scope:** convert Marketplace's active database runtime from PostgreSQL to MySQL/MariaDB using Drizzle MySQL + `mysql2`, preserve M01–M03 behavior/contracts, and prepare an isolated Hostinger staging runbook. No M04, merge, live Hostinger access, production DB or existing-site changes.

## Status and evidence

| Stage | Status | Implemented / verified |
|---|---|---|
| DB02 — connection, schema, migrations | Complete for the CI target | Active schema `src/db/schema.mysql.ts`; validated `mysql2/promise` pool and Drizzle MySQL; UTC conversion and UTC session timezone; explicit MySQL migrations in `drizzle/mysql/`; no migration-at-startup; schema checker checks MariaDB/InnoDB/charset/FKs. Fresh apply and repeat apply are exercised by CI. |
| DB03 — repositories, queries, transactions | Complete for covered application behavior | API/data operations use MySQL Drizzle; MySQL alternatives for insert/update-then-fetch and query semantics; removed PostgreSQL raw results assumptions in integration checks; concurrency/idempotency reads avoid InnoDB gap locks, uniqueness arbitrates writes. |
| DB04 — commercial/financial integrity | Complete for covered tests | Integer minor units with BigInt/safe JSON boundaries; ledger balance and atomic outbox; inventory reservation/audit; checkout and expiry; rollback, race, replay, duplicate and seller isolation cases run against MariaDB. PostgreSQL-specific cast was replaced with MariaDB-compatible `CAST(... AS CHAR)`. |
| DB05 — auth, roles, sessions | Complete for covered tests | DB-backed sessions, expiration, role gates, cookie policy, setup and auth paths run in the full MariaDB integration suite. Production target values are documented; independent browser acceptance remains separate. |
| DB06 — configurable filesystem media | Implementation complete; target-host durability unverified | `UPLOAD_ROOT` controls local filesystem root; public upload keys remain stable; built-server smoke test writes a generated media fixture under the configured root and reads identical bytes through `/uploads/...`. CI verifies path handling only; it does not establish persistent storage across Hostinger restart/redeploy. |
| DB07 — Hostinger test-deploy preparation | Prepared, hosting compatibility unverified | Compiled Node server, `PORT`, `0.0.0.0`, health endpoint, explicit migration command, production env template, no demo seed/default admin and staged rollback checklist. No Hostinger login, DB or deployment was used. The exact Business plan runtime/DB/media capabilities still require owner confirmation. |
| DB08 — final suite and handover | Complete for repository/CI scope | Final post-cleanup GitHub Actions run passed on the final code SHA: fresh/repeat MariaDB migrations/schema check, typecheck, full test suite, frontend+server build, compiled migrations, built server health/SPA and `UPLOAD_ROOT` media bytes smoke. Hostinger-specific unknowns remain external and are not called verified. |

## Verified CI baseline

- Final GitHub Actions run [46267417914](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46267417914) on SHA `0be795a61563add5afddef603891b3d212f2c06c`: success after dependency/entrypoint cleanup. It completed MariaDB migrations and schema checks, typecheck, full suite, build, compiled migration, built server health/SPA and configured `UPLOAD_ROOT` media-byte smoke.
- Prior complete run [46266925952](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46266925952) on SHA `42f6e7e4021313900c55a1d26c374873ec307e02` also passed the full suite and built server smoke before final cleanup.
- Local Node 22 `npm ci`, `npm run typecheck`, `npm run build`, `npx drizzle-kit check --config=drizzle.config.ts`, `npm audit` (0 vulnerabilities), and `git diff --check` passed on final cleanup source. Local full integration tests were not run because Arena has no local MariaDB service; GitHub Actions is the actual DB test authority.

## Compatibility contract / explicit non-claims

- Verified engine/version: **MariaDB 10.11** on GitHub Actions. MySQL compatibility follows conservative shared SQL/Drizzle usage but has not been independently executed against a MySQL server; do not claim engine equivalence.
- Historical PostgreSQL SQL files under `drizzle/` remain as old migration history, not active input. Current path is `drizzle/mysql/` only. Never cross-apply migration directories.
- Hostinger's exact database engine/version, connection cap, TLS, Node process model and durable media path are unknown because no account was accessed. See `HOSTINGER-DEPLOYMENT.md`.
- Image storage is local filesystem, configurable via `UPLOAD_ROOT`; no external storage provider is used. CI verifies configured path read/write within its environment only.
- No seed/demo data is created at server startup. No fixed administrator exists. Establish the first owner through the protected setup flow and store credentials privately.
- Independent browser verification of production cookie policy and external Hostinger staging survive/restart is not part of CI evidence and remains outstanding before host-specific acceptance.

## Current branch / handover

Final code SHA is `0be795a61563add5afddef603891b3d212f2c06c` on `arena/c0d47223-marketplace`; final full CI run [46267417914](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46267417914) passed. Worktree was clean after pushing the implementation; this document update records the same verified evidence. Draft PR #2 remains open and unmodified. The backup branch was not touched. Do not merge, deploy to Hostinger, or start M04.
