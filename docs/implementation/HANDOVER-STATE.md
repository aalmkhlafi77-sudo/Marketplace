# HANDOVER STATE — current database conversion

This file supersedes the old PostgreSQL-running handover instructions. Historical M00/M01–M03 product notes remain in Git history; current DB implementation status is [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md).

## Current runtime and tests

- Node.js 22, TypeScript, Fastify, React/Vite, Drizzle MySQL, `mysql2`, MariaDB CI service.
- `MYSQL_DATABASE_URL` is the explicit runtime/test connection variable. Production startup refuses to use an implicit DB URL.
- Apply only `drizzle/mysql/` migrations through `npm run db:mysql:migrate` or the built script. App startup does not apply DDL. Legacy PostgreSQL migrations stay historical and isolated.
- CI matrix on MariaDB 10.5 and 10.11 passes fresh/repeat migration checks, full integration suite, typecheck, frontend/server build, built migration, production entry health, SPA and configured media-root HTTP smoke (run [46281628356](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46281628356)).
- `UPLOAD_ROOT` selects local persistent filesystem storage. Actual persistence on Hostinger is unverified.

## Local commands

```sh
npm ci
cp .env.example .env
# Set MYSQL_DATABASE_URL to a dedicated local MySQL/MariaDB database.
npm run db:mysql:migrate
npm run dev
```

Integration tests require a separate disposable database because the harness deletes fixture tables. Arena local DB absence is expected; run the full suite via GitHub Actions rather than skipping it. Do not pass production or existing-site DB values.

No app startup seed or static administrator is present. First owner setup is explicit through `/setup`; use privately chosen credentials. Demo seed is optional development-only.

## Deploy-preparation boundary

[`HOSTINGER-DEPLOYMENT.md`](HOSTINGER-DEPLOYMENT.md) records the test runbook. No Hostinger account/database/site was accessed. Before staging, confirm the Business plan supports a long-running Node 22 process, database product/version, TLS/connection limits, reverse proxy behavior and a durable writable media directory. Then use only a new isolated database/path and test restart/redeploy persistence.

## Scope and git

Remain on `arena/c0d47223-marketplace`. Preserve all M01–M03 behavior and the backup branch. Do not start M04, merge the Draft PR to `main`, deploy, or modify existing production data/site.

## Storefront customization work (subsequent owner task)

An initial M05 slice is now being implemented on the same active branch: safe typed design tokens and homepage sections, MariaDB draft/publish/history/restore persistence, authenticated permanent media upload, audit, and initial admin editing/preview. See [`CUSTOMIZATION-ENGINE.md`](CUSTOMIZATION-ENGINE.md). It is not the whole A–F request; database/browser/multisize acceptance and remaining page/header/product/contact/footer work are still outstanding. The new migration is forward-only and has not been applied to Hostinger or any existing database.
