# MySQL/MariaDB conversion — DB02–DB08 status

**Scope:** convert Marketplace's active database runtime from PostgreSQL to MySQL/MariaDB using Drizzle MySQL + `mysql2`, preserve M01–M03 behavior/contracts, and prepare an isolated Hostinger staging runbook. No M04, merge, live Hostinger access, production DB or existing-site changes.

## Status and evidence

| Stage | Status | Implemented / verified |
|---|---|---|
| DB02 — connection, schema, migrations | Complete for tested CI versions | Active schema `src/db/schema.mysql.ts`; validated `mysql2/promise` pool and Drizzle MySQL; UTC conversion and UTC session timezone; explicit MySQL migrations in `drizzle/mysql/`; no migration-at-startup; schema checker checks MariaDB/InnoDB/charset/FKs. Fresh apply and repeat apply pass on both MariaDB 10.5 and 10.11. |
| DB03 — repositories, queries, transactions | Complete for covered application behavior | API/data operations use MySQL Drizzle; MySQL alternatives for insert/update-then-fetch and query semantics; removed PostgreSQL raw result assumptions in integration checks; concurrency/idempotency reads avoid InnoDB gap locks, uniqueness arbitrates writes. |
| DB04 — commercial/financial integrity | Complete for covered tests on both CI versions | Integer minor units with BigInt/safe JSON boundaries; ledger balance and atomic outbox; inventory reservation/audit; checkout and expiry; rollback, race, replay, duplicate and seller isolation. |
| DB05 — auth, roles, sessions | Complete for covered tests on both CI versions | DB-backed sessions, expiration, role gates, cookie policy, setup and auth paths run in each full MariaDB integration suite. Independent browser acceptance remains separate. |
| DB06 — configurable filesystem media | Implementation complete; target-host durability unverified | `UPLOAD_ROOT` controls local filesystem root; public upload keys remain stable; built-server smoke writes a generated media fixture under the configured root and reads identical bytes through `/uploads/...`. CI verifies path handling only, not persistence across Hostinger restart/redeploy. |
| DB07 — Hostinger test-deploy preparation | Prepared; host runtime/media acceptance still outstanding | Compiled Node server, `PORT`, `0.0.0.0`, health endpoint, explicit migration command, production env template, no demo seed/default admin and staged runbook. Owner reports isolated Hostinger DB is MariaDB 10.5. No Hostinger login, DB connection or deployment was performed. |
| DB08 — final compatibility suite and handover | Complete for repository/CI scope | Both matrix jobs pass fresh/repeat migrations, schema checks, typecheck, full suite, frontend+server build, built migrations, compiled server health/SPA and configured `UPLOAD_ROOT` media-byte smoke. Host-specific behavior is not claimed verified. |

## Final compatibility evidence

- GitHub Actions run [46281628356](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46281628356) on implementation SHA `f18b350500d85f77ca2ea0065c6e664aca5cb638`: **both jobs succeeded** — MariaDB 10.5 and MariaDB 10.11. In each version, the full functional suite, fresh and repeat migrations/schema validation, typecheck, build, built migration, and built-server DB/HTTP smoke passed.
- The first 10.5 run [46281384039](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46281384039) exposed unsupported `FOR UPDATE SKIP LOCKED` in MariaDB 10.5; MariaDB 10.11 passed. The outbox now serializes claim batches with a named `GET_LOCK` around the transaction and plain `FOR UPDATE`. This reduces parallel claim throughput but preserves/strengthens exclusivity and lease/idempotency safety across workers. A concurrent test asserts the same event is never claimed in both batches. Re-run [46281628356](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46281628356) passed both full suites.
- Prior baseline MariaDB-only evidence is preserved in GitHub Actions [46267417914](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46267417914); the current matrix supersedes it for release compatibility.
- Local Node 22 typecheck/build pass; Arena lacks a local MariaDB service, so the complete DB tests are run in GitHub Actions, not skipped locally.

## Compatibility contract / explicit non-claims

- CI has tested MariaDB image tags **10.5** and **10.11**. Owner reports the Hostinger isolated DB is MariaDB 10.5; its exact patch/build and account configuration were not independently inspected. The matrix gates the expected major/minor for each job.
- MySQL has not been independently executed in this workspace. Do not assume complete MySQL/MariaDB equivalence beyond the tested versions.
- Historical PostgreSQL SQL files under `drizzle/` remain as migration history only. Active path is `drizzle/mysql/`; never cross-apply migration directories.
- No Hostinger access, deployment, production DB or existing-site changes. Actual Node process model, TLS/proxy, connection cap, and durable media path remain to be confirmed/tested on isolated staging. See `HOSTINGER-DEPLOYMENT.md`.
- Media uses local filesystem via `UPLOAD_ROOT`; no external storage provider. CI tests path read/write only; no host durability claim.
- No seed/demo data is created at startup. No fixed administrator exists. Establish the first owner through protected setup using privately stored credentials.
- Independent browser verification of production cookies and staging restart/redeploy persistence is outside CI and remains outstanding.

## Current branch / handover

Implementation SHA `f18b350500d85f77ca2ea0065c6e664aca5cb638` on `arena/c0d47223-marketplace`; matrix run [46281628356](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46281628356) passed both versions. The backup branch was not touched. Draft PR #2 remains open and unmodified. Do not merge to `main`, deploy to Hostinger, or start M04.

## Subsequent customization schema extension (active branch work)

The current customization implementation adds forward-only migration `drizzle/mysql/0001_storefront_customization.sql` for revision history and a draft/published pointer, with the matching Drizzle schema in `src/db/schema.mysql.ts`. This migration belongs to the feature branch and is **not** part of the historical DB02–DB08 evidence above. Do not infer it has been applied to any user, staging, or production database. The new 10.5/10.11 migration and integration checks must pass in CI before claiming compatibility. No Hostinger database was touched.
