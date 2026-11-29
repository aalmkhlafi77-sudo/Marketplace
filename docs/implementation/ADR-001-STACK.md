# ADR-001 — Stack and active database engine

**Status:** Accepted; superseding database-engine addendum recorded 2026-11-29. **Scope:** preserve Marketplace's modular monolith and move the active data runtime to MySQL/MariaDB using Drizzle and `mysql2`. See `DB-MIGRATION-STATUS.md` for implementation evidence and `HOSTINGER-DEPLOYMENT.md` for unverified hosting requirements.

## Active stack

| Layer | Active choice |
|---|---|
| Runtime/language | Node.js 22.x + TypeScript |
| API | Fastify 5 |
| Web | React 19 + Vite + react-router; Arabic RTL |
| ORM/migrations | Drizzle ORM + reviewed SQL migrations |
| Active DB driver | `mysql2` promise pool; Drizzle MySQL adapter |
| CI database | Real MariaDB 10.5 and 10.11 services, not SQLite/mock |
| Validation/tests | Zod + Vitest unit and real-DB integration; Fastify inject; built Node.js HTTP smoke |
| Sessions/media | DB-backed cookie sessions; configurable local persistent filesystem root `UPLOAD_ROOT` |

The original PostgreSQL selection below is historical context only. PostgreSQL migration files under `drizzle/` remain in source history but are not used by runtime or default migration commands. Active SQL migrations live only in `drizzle/mysql/`; never cross-apply them.

## Database compatibility contract

- Verified against MariaDB 10.5 and 10.11 via GitHub Actions (fresh/repeat migration, schema checks, full API/integration tests, built runtime). MySQL has not been independently executed in this workspace; do not assume exact engine parity.
- Use InnoDB, `utf8mb4`, UTC timestamps/session time zone, application UUID generation, integer minor units, explicit safe conversion at JSON boundaries, and constraints supported by the tested engine.
- MySQL/MariaDB differences and former PostgreSQL syntax must be handled explicitly: no reliance on `RETURNING`, `ON CONFLICT`, `ILIKE`, partial indexes, PostgreSQL casts or `pg` error codes. Query locks/idempotency use MariaDB-safe uniqueness and InnoDB locking semantics.
- Migrations are explicit commands, never automatic at service startup. Production refuses implicit `MYSQL_DATABASE_URL`; secrets are private environment values.
- CI coverage proves application behavior on the MariaDB 10.5 and 10.11 image tags. Hostinger's exact patch/build, TLS and connection limits were not queried; the 10.5 claim about the isolated Hostinger database is owner-provided.

## Historical rationale (pre-conversion)

The initial system was a TypeScript modular monolith with PostgreSQL + Drizzle and real PostgreSQL integration tests. That stack choice was superseded by the owner's explicit DB02–DB08 MySQL/MariaDB conversion request. Existing product, auth, seller-isolation, money, audit, ledger, outbox and checkout behavior remains in scope; this ADR does not authorize M04 or scope expansion.

## Security and operation

- No production credentials, demo data or fixed admin are committed. First owner setup is explicit and protected.
- Production cookie values: `SESSION_TTL_DAYS=14`, `SESSION_COOKIE_SAME_SITE=lax`, `SESSION_COOKIE_SECURE=true`, `SESSION_COOKIE_PARTITIONED=false`, `SESSION_DIAGNOSTICS=false`.
- `UPLOAD_ROOT` must be an absolute durable writable path outside ephemeral release storage; CI verifies path behavior but not Hostinger persistence.
- No Hostinger access, database contact, deployment or existing-site modification was performed.
