# MySQL/MariaDB conversion — DB02–DB08 status

**Scope:** convert Marketplace's active database runtime from PostgreSQL to MySQL/MariaDB using Drizzle MySQL + `mysql2`, preserve M01–M03 behavior/contracts, and prepare an isolated Hostinger staging runbook. No M04, merge, live Hostinger access, production DB or existing-site changes.

## Status and evidence

| Stage | Status | Implemented / verified |
|---|---|---|
| DB02 — connection, schema, migrations | Complete for the CI target | Active schema `src/db/schema.mysql.ts`; validated `mysql2/promise` pool and Drizzle MySQL; UTC conversion and UTC session timezone; explicit MySQL migrations in `drizzle/mysql/`; no migration-at-startup; schema checker checks MariaDB/InnoDB/charset/FKs. Fresh apply and repeat apply are exercised by CI. |
| DB03 — repositories, queries, transactions | Complete for covered application behavior | API/data operations use MySQL Drizzle; MySQL alternatives for insert/update-then-fetch and query semantics; removed PostgreSQL raw results assumptions in integration checks; concurrency/idempotency reads avoid InnoDB gap locks, uniqueness arbitrates writes. |
| DB04 — commercial/financial integrity | Complete for covered tests | Integer minor units with BigInt/safe JSON boundaries; ledger balance and atomic outbox; inventory reservation/audit; checkout and expiry; rollback, race, replay, duplicate and seller isolation cases run against MariaDB. PostgreSQL-specific cast was replaced with MariaDB-compatible `CAST(... AS CHAR)`. |
| DB05 — auth, roles, sessions | Complete for covered tests | DB-backed sessions, expiration, role gates, cookie policy, setup and auth paths run in the full MariaDB integration suite. Production target values are documented; independent browser acceptance remains separate. |
| DB06 — durable configurable media | Implemented and exercised in CI | `UPLOAD_ROOT` controls local filesystem root; public upload keys remain stable; built-server smoke test writes a generated media fixture under the configured root and reads identical bytes through `/uploads/...`. This proves configured path handling in the CI process/container, not Hostinger persistence across their redeploy. |
| DB07 — Hostinger test-deploy preparation | Prepared, hosting compatibility unverified | Compiled Node server, `PORT`, `0.0.0.0`, health endpoint, explicit migration command, production env template, no demo seed/default admin and staged rollback checklist. No Hostinger login, DB or deployment was used. The exact Business plan runtime/DB/media capabilities still require owner confirmation. |
| DB08 — final suite and handover | In progress until final post-cleanup CI | Full test, typecheck, frontend+server build, compiled migrations, and built HTTP smoke pass on MariaDB 10.11 at the cited baseline. Final dependency/entrypoint/documentation cleanup is being revalidated on the latest SHA before handover. |

## Verified CI baseline

- GitHub Actions run [46266925952](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46266925952) on SHA `42f6e7e4021313900c55a1d26c374873ec307e02`: successful complete test workflow, including MariaDB service, repeated migrations/schema check, typecheck, full suite, build, built migration, compiled Node server smoke.
- GitHub Actions run [46266764417](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46266764417) on SHA `a0e21da0e61e4f6d1c41d9723063e95d5258bc90`: passed full MariaDB integration suite and built-runtime smoke. It included temporary test-only SQL-error diagnostics that were removed in the next commit; that removal and current package/config cleanup require the final workflow run.
- Local Node 22 typecheck and build passed on `42f6e7e`; local full integration tests were not run because Arena has no local MariaDB service. No missing DB service was used to skip/mark tests as passed; CI is the DB test authority.

## Compatibility contract / explicit non-claims

- Verified engine/version: **MariaDB 10.11** on GitHub Actions. MySQL compatibility follows conservative shared SQL/Drizzle usage but has not been independently executed against a MySQL server; do not claim engine equivalence.
- Historical PostgreSQL SQL files under `drizzle/` remain as old migration history, not active input. Current path is `drizzle/mysql/` only. Never cross-apply migration directories.
- Hostinger's exact database engine/version, connection cap, TLS, Node process model and durable media path are unknown because no account was accessed. See `HOSTINGER-DEPLOYMENT.md`.
- Image storage is local filesystem, configurable via `UPLOAD_ROOT`; no external storage provider is used. CI verifies configured path read/write within its environment only.
- No seed/demo data is created at server startup. No fixed administrator exists. Establish the first owner through the protected setup flow and store credentials privately.
- Independent browser verification of production cookie policy and external Hostinger staging survive/restart is not part of CI evidence and remains outstanding before host-specific acceptance.

## Current branch / handover

Work remains on `arena/c0d47223-marketplace`. Do not merge PR #2 or modify its title/description before final conversion completion. Do not edit the backup branch. Finish cleanup and one final full CI run, then report exact SHA/run, files, commands, and host-specific limitations. Do not start M04.
