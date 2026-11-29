# GAPS — remaining external checks and non-claims

**Last updated:** 2026-11-29 UTC. Active DB task status/evidence is in [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md). Do not mistake unverified host requirements for CI failures or claim external acceptance without evidence.

## Blocking external/owner checks before Hostinger staging

| Gap | Why it matters | Current status / required action |
|---|---|---|
| Hostinger Business Node process model | Fastify requires a supported long-running Node.js 22 process, port binding and restart model | Unknown; owner must confirm plan capabilities before attempting deployment. |
| Hostinger database product/version | MariaDB 10.11 is CI-tested; MySQL or Hostinger variant may differ | Unknown; obtain exact engine/version, TLS, remote host, connection cap and supported SQL feature details. Never infer parity. |
| Durable media path on Hostinger | Configured `UPLOAD_ROOT` is CI-smoke-tested only | Unknown; confirm writable persistent path/quota and verify after a controlled staging restart/redeploy. |
| Proxy/HTTPS behavior | Secure session cookies depend on host TLS/proxy path | Not tested on Hostinger; confirm `PORT`, `Host`, `Origin`, forwarded protocol and same-origin browser flow in isolated staging. |
| Standalone/embedded browser acceptance | Arena has prior browser/runtime limitations; CI uses Fastify HTTP integration, not visual browser automation | Separate acceptance item; do not weaken auth/cookie policy or claim browser-tested sessions. |
| Production values | tax jurisdiction, currency, payments, subscription price, etc. are owner choices | Must be explicitly configured before real operation; outside DB conversion and no real payment integration. |

## Completed DB conversion evidence

- DB02–DB06 implementation status and limitations: [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md).
- Final implementation CI [46267417914](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46267417914) passed on SHA `0be795a61563add5afddef603891b3d212f2c06c`, including the full MariaDB 10.11 suite and configured media-root smoke. DB02–DB08 repository/CI work is recorded complete in `DB-MIGRATION-STATUS.md`.
- No MySQL/MariaDB service is available inside the local Arena shell; this is not a reason to skip DB tests. The full suite runs against MariaDB in GitHub Actions.
- No Hostinger or existing production DB was contacted. No data transfer from PostgreSQL was requested/performed.

## Deferred product scope

Preserve current M01–M03 behavior/contracts while converting persistence. Do not start M04, add unapproved financial features, claim external provider integration or expose incomplete commercial functionality. Existing non-DB browser acceptance gaps remain distinct from DB conversion.
