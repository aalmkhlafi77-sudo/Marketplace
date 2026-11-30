# M04 — Seller operations: current implementation and verification boundary

**Status:** implementation in progress on `arena/c0d47223-marketplace`; not release-ready until MariaDB CI, full integration/browser suites, and review are green. No production database was contacted or changed.

## Existing engines reused

M04 builds on the existing `users`/session/role model, `stores` lifecycle, `products`/`variants`/catalog attribute tables, public storefront routes, Fastify/Drizzle MariaDB stack, and append-only `audit_log`. No parallel identity, product, subscription, or payment engine was created. Store registration does not grant approval: an administrator must review and enable a store before sellers can submit products for public review. Product publication is a separate admin review decision.

## Delivered in this worktree

- Seller registration routes to an Arabic `/seller` console for store profile/contact channels, logo/cover upload, existing product create/edit/variant/attribute flows, filters, and real API-backed dashboard counts. Subscription status is explicitly unavailable; no invented value or M08 subscription lifecycle is created.
- Seller product APIs now support paginated/filterable own-store lists and product detail, create/edit, existing variants and attribute values, review submission, and image/media ownership checks. Mutating routes enforce role, owning store, and operational store status server-side; submissions go to `pending_review` rather than direct publication.
- Admin product review list/decision routes and `/admin/product-reviews` UI are wired into the admin shell. Rejection requires a reason; decisions are audited.
- Admin vendor list accepts query, city/status filters, limit/offset and returns a total. Existing admin vendor/store management remains in use.
- Store public payloads include existing store media references. Store directory/detail pages render logo and cover where present. Customer contact-start tracking records only product/store/channel/time, does not collect message contents or customer identity, and labels delivery outcome as unknown.
- Migration `0004_overjoyed_nightcrawler.sql` adds review metadata, store media references, and the inquiry event table, extending the product status check. It is cumulative and additive to existing data apart from replacing the status CHECK constraint; no data rewrite is specified.
- Added `tests/integration/m04-seller-operations.test.ts` covering seller review lifecycle, two sellers, customer/admin access, cross-tenant product reads/writes, media, variable products, product review decisions, inquiry scope, truthful dashboard metrics, and DB persistence after application restart.

## Verification performed so far

- `npm run typecheck`: passed after routing the admin review UI and updating integration fixtures.
- `npm run build`: passed for web and server; Vite emitted the chunk-size advisory only.
- `git diff --check`: passed.
- A local targeted test attempt could not run because `MYSQL_DATABASE_URL` was not configured; it was explicitly not counted as a test pass.
- GitHub Actions run [46496808288](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46496808288) passed on both MariaDB 10.5 and 10.11 at `da5a5a0`: schema migrations and checks, full integration suite (including M04 ownership and application restart persistence), browser acceptance suite, build, and Hostinger-mode smoke checks.
- An additional CI migration-upgrade scenario has now been added to first apply legacy migrations 0000–0003, seed an existing category row, apply M04 migration 0004, and verify the existing row and new schema remain. This new scenario is **pending a fresh GitHub Actions run**; do not treat it as verified yet.
- Local MariaDB/Docker executables are not available. M04-specific seller UI has compilation coverage but no dedicated real-browser acceptance flow yet.

## Deferred boundaries

- M08 owns packages, trials, subscription activation/extension/expiration and related policy. M04 shows no fabricated subscription metrics.
- No payment/funds/order/financial engine, public UI redesign, deployment, or production migration was started.
- No claim of Hostinger persistence or exact server behavior is made by local compilation.

## Next acceptance steps

1. Run this branch's CI against MariaDB 10.5 and 10.11; fix all integration, migration, browser, and build failures.
2. Add/verify upgrade-from-prior-schema data preservation in the CI matrix, not just fresh-schema migration and repeated migration.
3. Confirm PR #2 remains Draft and unchanged in status; keep all work on the current branch. Do not merge or deploy.
4. Update this evidence with run links, test totals, residual limitations, and commit IDs only after actual results exist.
