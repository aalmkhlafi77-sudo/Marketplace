# EXECUTION STATE — MySQL/MariaDB conversion

**Status:** DB02–DB08 repository and CI scope complete; Hostinger-specific environment checks remain external/unverified. Current evidence is in [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md).

- Repository: `aalmkhlafi77-sudo/Marketplace`
- Active Arena branch: `arena/c0d47223-marketplace` (fixed; do not switch or create a branch)
- Verified implementation SHA: `0be795a61563add5afddef603891b3d212f2c06c`
- Final implementation CI: [46267417914](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46267417914) — success; MariaDB migration + repeat/schema check, typecheck, full suite, client/server build, built migrations, built Node server `/health`, SPA and configured media-root smoke.
- Runtime stack: Node.js 22, TypeScript, Fastify, React/Vite, Drizzle MySQL, `mysql2`; actual CI engine MariaDB 10.11.
- PostgreSQL migrations under `drizzle/` are retained as historical records, not runtime input. Default Drizzle config and migration scripts now target MySQL.
- Worktree was clean after pushing the implementation SHA. Subsequent evidence-document edits do not change runtime behavior.

## Delivered DB stages

- **DB02:** MySQL schema/connection/pool, explicit reviewed migration directory, schema check and no migration-at-startup.
- **DB03:** application query and transaction conversions, MariaDB raw-result handling, `RETURNING`/upsert compatibility helpers and concurrency locking/idempotency fixes.
- **DB04:** financial/commercial invariants tested on MariaDB: integer minor units, overflow-safe BigInt/JSON, audit/ledger/outbox, stock/reservation, rollback, replay, race, seller isolation.
- **DB05:** DB-backed auth/session/role behavior and production cookie configuration covered by the integration suite.
- **DB06:** `UPLOAD_ROOT` configurable; CI smoke verifies the compiled server reads identical media bytes from the configured filesystem root.
- **DB07:** Node 22 build/run and explicit migration setup plus a safe Hostinger staging checklist. No Hostinger access, deployment or existing DB/site modification was performed.
- **DB08:** clean dependency/entrypoint/docs pass and final full MariaDB CI pass. See explicit non-claims in DB status doc.

## Required operational safeguards

- Use `MYSQL_DATABASE_URL` only from private environment settings; production rejects an implicit DB URL. Never log secrets or ship them in client assets.
- Production cookies: `SESSION_TTL_DAYS=14`, `SESSION_COOKIE_SAME_SITE=lax`, `SESSION_COOKIE_SECURE=true`, `SESSION_COOKIE_PARTITIONED=false`, `SESSION_DIAGNOSTICS=false`.
- Migrations are explicit and only from `drizzle/mysql/`. No automatic demo seed or fixed administrator; first owner setup uses a protected setup flow and privately chosen credentials.
- `UPLOAD_ROOT` must be a durable host directory; CI does not establish Hostinger persistence.
- MariaDB 10.11 is the tested engine. MySQL and Hostinger's exact variant/features are not claimed verified.

## Handover boundary

Remain on `arena/c0d47223-marketplace`. Draft PR #2 stays open and unmodified; don't touch backup branch. Do not merge to `main`, deploy to Hostinger, or start M04. Hostinger plan capabilities and isolated staging acceptance are later owner-side checks.
