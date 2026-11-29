# Hostinger Business Web Hosting deployment runbook (readiness work in progress)

**Status: NOT READY TO DEPLOY.** The current application still depends on PostgreSQL and runs migrations at startup. No Hostinger account/database has been accessed and no site has been changed. This document is a requirements/runbook scaffold, not evidence that Hostinger compatibility or persistent media has been verified.

## Target facts to verify before deployment

- Domain: `marketplace.carpetbazar.org`.
- Node.js 22 runtime, npm availability, launch command and process lifecycle on the exact Business plan.
- Assigned database engine and exact version (the code target proposal is MySQL 8.0.36+ or MariaDB 10.11+); available database name/user/host/port, TLS support and connection cap.
- Whether the database accepts connections only from the same hosting account/host and the correct private hostname; do not use a public endpoint or existing production DB unless explicitly provisioned for this application.
- Absolute writable media directory outside the release/build directory, ownership/permissions, persistence across app release/restart/rollback, quota and backup/restore behavior.
- Reverse-proxy forwarded headers and health-check/port behavior. No credentials should be entered in Git, this chat, or logs.

## Required environment after DB02–DB07 are complete

Supply secrets through Hostinger's private environment-variable UI, not `.env` in Git:

```dotenv
NODE_ENV=production
PORT=<provided by Hostinger>
DATABASE_URL=mysql://<dedicated-user>:<secret>@<assigned-host>:<port>/<dedicated-database>
UPLOAD_ROOT=<verified absolute persistent directory>
SESSION_TTL_DAYS=14
SESSION_COOKIE_SAME_SITE=lax
SESSION_COOKIE_SECURE=true
SESSION_COOKIE_PARTITIONED=false
SESSION_DIAGNOSTICS=false
```

Use a dedicated database/user isolated from existing applications and grant only required schema/data privileges. Do not use sample credentials or local defaults in production. Actual credential format, percent-encoding requirements and TLS parameters must follow the provider-issued connection details without logging the URL.

## Planned deployment sequence (blocked until application is converted)

1. Create a new empty, isolated MySQL/MariaDB database in Hostinger and record engine/version privately. Do not reuse or migrate a live database.
2. Enter environment variables via the protected hosting settings. Create `UPLOAD_ROOT` outside versioned release/build directories, set least-privilege ownership, and verify it is persistent using an isolated test file before uploading product media.
3. From the source release, install dependencies with Node 22/npm, run the production API+web build, and apply only the new MySQL migration directory using an explicit migration command. Never run the PostgreSQL `drizzle/0000`–`0010` files against this database.
4. Verify the migration history/checksum and all expected InnoDB tables/foreign keys/indexes/checks using read-only inspection. If any DDL step failed, stop and follow the migration repair/restore document; MySQL DDL may have committed earlier statements.
5. Start the prebuilt JavaScript server with the Hostinger-provided `PORT`, binding `0.0.0.0`. Confirm API health, static assets, SPA deep links, HTTPS origin and safe request IP/proxy handling.
6. Use the first-owner flow once with a newly chosen strong password. Confirm no default admin credential exists, only one owner can be created under concurrent attempts, and owner setup is closed afterwards.
7. Run authorized smoke checks for login/logout, reload/session continuity, admin/vendor authorization boundaries, catalog CRUD, browsing/search, images upload/replace/delete, and image persistence after a test release/restart. Do not use real customer/payment data during readiness checks.
8. Take an application/database/filesystem backup and perform a restore drill before any production data is considered. Production deployment itself is explicitly outside this task.

## Current blockers and rollback

- An initial parallel MySQL schema/migrator and MariaDB 10.11 CI smoke are being developed, but the application runtime/test harness still use PostgreSQL. This mixed intermediate checkpoint is not deployable. Do not execute deployment commands from this scaffold.
- Current `npm run start` uses `tsx` from devDependencies; a production JavaScript build/start path must be added and tested before omitting devDependencies.
- Current media root is process-relative `uploads/`; `UPLOAD_ROOT` is not yet wired. Persistence on Hostinger is unknown until the exact path is tested after redeploy.
- Reverse-proxy `trustProxy` is not configured. Configure only known trusted proxies when provider topology is established; do not trust arbitrary forwarded headers.
- No Hostinger credentials/version/path were supplied or accessed. Browser/session acceptance is also separate and not yet run.
- Rollback reference: PostgreSQL implementation at `14bdb35534317a71c3f8bce9eb7e5a2e093dc820`. Restore the previous application release and use its PostgreSQL database configuration; do not point a PostgreSQL build at a MySQL schema or vice versa. Before a later production DDL migration, back up DB and media, record exact schema version, and validate restore. No production database exists in this task to roll back.
