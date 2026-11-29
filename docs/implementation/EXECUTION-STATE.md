# EXECUTION STATE — MySQL/MariaDB conversion

**Active work:** DB02–DB08 conversion and staging preparation. **Scope guard:** preserve M01–M03, do not start M04, do not merge or deploy to Hostinger. The complete current status is [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md).

- Repository: `aalmkhlafi77-sudo/Marketplace`
- Active Arena branch: `arena/c0d47223-marketplace` (fixed; do not switch or create a branch)
- Previous pushed baseline before final runtime packaging/documentation pass: `42f6e7e4021313900c55a1d26c374873ec307e02`
- Baseline CI: [46266925952](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46266925952) passed full MariaDB 10.11 suite, typecheck, build, built migrations and compiled-server HTTP smoke. Final CI on current code must be recorded before declaring DB08 complete.
- Current backend: Drizzle MySQL + `mysql2`; explicit `drizzle/mysql` migrations. PostgreSQL SQL under `drizzle/` is historical only.
- Hostinger: no access/deployment/database connection. Actual plan runtime, exact database engine/version, TLS, connection cap and durable media location remain external unknowns.

## Implementation rules

- Keep application/API/business behavior from M01–M03; preserve seller isolation, role checks, session semantics, money in integer minor units, transactions, idempotency, audit and inventory guarantees.
- Use `npm run db:mysql:migrate`/`db:mysql:migrate:built`; never automatically migrate during app boot, never use a production default URL, and never run PostgreSQL migrations on MySQL/MariaDB.
- Upload media only to configurable `UPLOAD_ROOT`; do not claim Hostinger durability until tested there.
- Do not seed demo data automatically or create a fixed administrator. Keep secrets out of Git and logs.
- Test actual MariaDB in GitHub Actions. Local absence of MariaDB is not permission to skip tests.

## Current checkpoint

The previously intermittent built-server CI smoke exposed an invalid mysql2 pool `connection` event API. The runtime now sets UTC with the core connection callback query; MariaDB smoke succeeded. The full suite also exposed and corrected PostgreSQL-only raw result expectations, PostgreSQL trigger tests/casts, and InnoDB gap-lock deadlocks in absent-key idempotency lookups. A full CI run passed on `a0e21da`; diagnostic response changes were removed and a second full run passed on `42f6e7e`.

A final cleanup batch is underway: remove unused PostgreSQL runtime/dev dependencies and launcher scripts (while preserving historical SQL migrations), make default Drizzle configuration MySQL, add built media-root smoke coverage, update runbooks/evidence. Do not mark DB08 complete until CI passes on the final pushed SHA and the worktree is clean.

## Final handover boundary

Open Draft PR #2 remains unchanged. Do not merge to `main`, modify backup branch, or deploy. Hostinger test deployment is prepared by code/runbook only; external owner checks must be completed before actual staging.
