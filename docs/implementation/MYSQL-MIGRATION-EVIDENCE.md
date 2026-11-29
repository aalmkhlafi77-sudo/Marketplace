# MySQL/MariaDB migration evidence — current ledger

**Active implementation status:** [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md). This file replaces the former DB02-bootstrap/DB03-not-started checkpoint.

## Current evidence before final cleanup batch

- MariaDB 10.11 GitHub Actions run [46266925952](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46266925952), SHA `42f6e7e4021313900c55a1d26c374873ec307e02`, passed the full workflow: clean MariaDB migration, repeat migration and schema integrity check, `npm run typecheck`, full MariaDB integration suite, production client/server build, compiled migration command, built Node server HTTP `/health` and SPA smoke.
- Previous run [46266764417](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46266764417), SHA `a0e21da0e61e4f6d1c41d9723063e95d5258bc90`, passed after real MariaDB concurrency tests exposed and drove fixes for (a) invalid mysql2 pool `connection` callback use, (b) PostgreSQL-only `::text` balance SQL and PG test trigger/result assumptions, and (c) InnoDB absent-key gap-lock deadlocks during idempotent checkout/inventory races.
- Later cleanup has removed transient error-detail diagnostics and is now being expanded with stale PostgreSQL dependency/launcher removal, default Drizzle config alignment, and persistent `UPLOAD_ROOT` built-server smoke. A final complete Actions run is required and will be recorded here.

## Evidence boundaries

- Engine actually tested: MariaDB 10.11. No MySQL server was available to run independently; do not assert MySQL/MariaDB equivalence beyond the tested shared SQL/API behavior.
- No Hostinger account, database, existing data or site was accessed. Actual Business plan runtime, DB version, proxy and durable media behavior remain unverified.
- PostgreSQL-era baseline and migration SQL remain historical records only. The active application uses `mysql2`, Drizzle MySQL and `drizzle/mysql/`; no data transfer is implied.
