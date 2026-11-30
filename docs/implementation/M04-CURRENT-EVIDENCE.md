# M04 — Seller operations: acceptance evidence

**Status:** M04 acceptance is complete on branch `arena/c0d47223-marketplace` at commit `929fc5ef45e4980a7a689225523cde2851f4a74f`. Work stayed within M04; PR #2 remains open as Draft. No production database was contacted or changed, and nothing was deployed or merged.

## Delivered and verified

- Seller registration and store lifecycle: real-browser registration, profile/contact editing, logo and cover upload, submission for review, admin approval, and approved public store rendering.
- Product lifecycle: simple and variable product creation, variant-specific image association, submission, admin approval/publication, and public detail page checks. The simple product image remains unlinked to a variant; variable images are checked against their actual variant IDs and the selected variant changes the public hero image.
- Review-on-edit policy: editing a published product returns it to draft/unpublished; the public detail returns 404 until a fresh submission and admin decision republishes it.
- Tenant isolation: another seller's dashboard does not show the first seller's product and a guessed foreign product ID returns 404.
- Responsive acceptance: seller console and public store page checked for horizontal overflow and screenshots captured at 360px, 390px, and 1440px widths. This is a responsive/layout check, not a full accessibility audit.
- Facet intersection: browser acceptance uses isolated MariaDB fixtures and verifies city → store → product → category → brand → color/size/attribute filters return the expected single item; mismatches for each dimension return no products. Separate rendered browse checks cover URL-persisted multi-select attributes on mobile and color/size/category on desktop.
- `GET /api/units` exposes existing measurement-unit records for the seller form; it does not seed or create units.
- Existing users/stores, products/variants, attributes, catalog, review, media, and audit mechanisms were extended/reused. No parallel engine or filter engine was built.

## Verification

GitHub Actions run [46503175202](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46503175202) passed on both MariaDB 10.5 and 10.11 at the commit above. Both matrix jobs passed: install and audit checks, legacy data upgrade through migration 0004, schema/migration rerun checks, `npm run typecheck`, `npm test`, Chromium-backed `npm run test:browser` against MariaDB (seller console and catalog flows), browser screenshot artifact upload, `npm run build`, compiled migration/server smoke checks, and Hostinger-mode smoke checks. The corresponding PR check run [46503189677](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46503189677) also passed on both MariaDB versions.

Local checks after the final browser-test selector fix: `npm run typecheck` and `git diff --check` passed. `npm run build` passed earlier in this work; the final CI matrix independently passed the build. Local MariaDB tests were not run because no `MYSQL_DATABASE_URL` was configured; CI is the source of MariaDB-backed results.

The final acceptance test is `tests/browser/seller-console.browser.test.ts`; the cross-filter tests are in `tests/browser/catalog.browser.test.ts`. Screenshots are uploaded by CI as the `catalog-browser-acceptance-mariadb-*` artifacts rather than committed to the repository.

## Historical CI issues resolved

Earlier CI runs caught browser-test issues, not a confirmed production/API failure: the seller form test selected an ambiguous editor field, then a product-link assertion matched both image and title links. The selectors were narrowed, and the complete suite subsequently passed on both MariaDB versions in run 46503175202. Do not treat the earlier failures as current blockers.

## Scope boundary

M04 does not implement subscription lifecycle or metrics (M08), payments, orders, deployment, or production migration. The seller UI truthfully states subscriptions are unavailable. Responsive checks do not replace assistive-technology/accessibility review. PR #2 must remain Draft; do not merge, deploy, or start M05.
