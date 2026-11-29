# MySQL/MariaDB migration evidence — current ledger

**Final implementation SHA:** `0be795a61563add5afddef603891b3d212f2c06c` on branch `arena/c0d47223-marketplace`.

## Verified evidence

- GitHub Actions [46267417914](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46267417914) — success on final implementation SHA. Real MariaDB service performed fresh and repeat migrations and schema checks; typecheck, full integration/unit test suite, build, compiled migration command and compiled server `/health`, SPA and `UPLOAD_ROOT` media-byte smoke all passed.
- Local Node 22 checks on the same source: `npm ci`, `npm run typecheck`, `npm run build`, `npx drizzle-kit check --config=drizzle.config.ts`, `npm audit` (0 vulnerabilities), and `git diff --check` passed.
- Earlier CI [46266764417](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46266764417) found real MySQL/MariaDB-specific defects and passed after fixes for mysql2 pool callback usage, PostgreSQL casts/trigger/raw result assumptions and InnoDB gap-lock deadlocks. Those integration assertions remain active.

## Evidence boundaries

- Engine actually tested: MariaDB 10.11. No MySQL server was independently available; do not assert full MySQL/MariaDB equivalence.
- No Hostinger account/database/site was contacted or changed. Business plan runtime, exact DB version, TLS/connection limits, reverse proxy and durable media behavior remain unknown.
- No migration of existing PostgreSQL data was requested or performed. Historical PostgreSQL SQL under `drizzle/` remains inactive; active schema and migrations are `src/db/schema.mysql.ts` and `drizzle/mysql/`.
- `UPLOAD_ROOT` is configurable local filesystem storage. CI verifies behavior inside its runner/container only; host-specific persistence remains to test on isolated staging.
- No production secrets, demo bootstrapping or fixed admin; no real payments. Independent browser acceptance of cookies remains outside CI evidence.

See [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md) for DB02–DB08 dispositions and [`HOSTINGER-DEPLOYMENT.md`](HOSTINGER-DEPLOYMENT.md) for the staged runbook.
