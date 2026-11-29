# GAPS — remaining external checks and non-claims

**Last updated:** 2026-11-29 UTC. DB02–DB08 compatibility status/evidence is in [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md). CI compatibility now includes the owner-reported MariaDB 10.5 and the established 10.11 baseline.

## External checks before Hostinger staging

| Gap | Why it matters | Current status / required action |
|---|---|---|
| Hostinger Business Node process model | Fastify requires a supported long-running Node.js 22 process, port binding and restart model | Not independently tested; confirm before deployment. |
| Hostinger DB exact build/settings | Owner reports MariaDB 10.5; CI uses official `mariadb:10.5` and `mariadb:10.11` image tags | The patch/build, TLS, remote host and connection cap were not queried. Compare exact host configuration before opening staging traffic. |
| Durable Hostinger media path | `UPLOAD_ROOT` is configurable and the built server serves bytes from the configured CI path | Host filesystem persistence/quota/permissions after restart/redeploy remain untested; test on an isolated new path. |
| Proxy/HTTPS behavior | Secure sessions depend on real proxy/TLS behavior | Not tested on Hostinger; confirm `PORT`, `Host`, `Origin`, forwarded protocol and browser cookie behavior in isolated staging. |
| Browser acceptance | CI uses full Fastify/API integration and HTTP smoke, not visual browser acceptance | Separate browser check remains; do not weaken auth/cookie policy or claim browser-tested sessions. |
| Production business values | tax jurisdiction, currency, payment provider and subscription values are owner choices | Configure explicitly before real operation; outside DB conversion. |

## Completed DB conversion evidence

- GitHub Actions [46281628356](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46281628356) on `f18b350`: both MariaDB 10.5 and 10.11 jobs passed migrations, schema checks, typecheck, full suite, build, compiled migration and built-server smoke.
- The first MariaDB 10.5 attempt found `SKIP LOCKED` was unsupported. Outbox claims now use a serialized MariaDB named lock + `FOR UPDATE`, with a regression assertion against overlapping claims; both matrix jobs pass after this fix.
- Local Arena shell does not host MariaDB; actual database tests run on CI and were not skipped.
- No Hostinger connection/deployment or existing production DB/site modification occurred.

## Deferred scope

Preserve M01–M03 contracts and functionality. Do not start M04, merge, deploy or activate unapproved financial functionality. Hostinger and browser acceptance are separate from the passing CI compatibility gate.
