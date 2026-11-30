# UI Studio ↔ Marketplace integration contract

**Purpose:** execution reference for Codex when integrating the visual-design output from Google AI Studio with the M04 implementation. Treat the design branch as presentation-only unless a separate approved decision changes API/domain behavior. Do not replace this repository wholesale with generated screens.

## Shared baseline

- **Reference commit:** `a9b4d4f` (`Record MariaDB browser acceptance evidence`), common ancestor for the visual integration comparison.
- **Current implementation at the time of this handoff:** branch `arena/c0d47223-marketplace`; M04 code and migration are in this branch, not the UI Studio repository.
- M04 CI verified on MariaDB 10.5 and 10.11; see [M04 current evidence](M04-CURRENT-EVIDENCE.md). Preserve those integration/browser checks after visual work.

## Files changed since the shared reference

Paths below are the complete tracked path set changed from `a9b4d4f` through the M04 implementation. New visual assets/components can be added independently; generated files must not overwrite these behavior-bearing contracts.

- **Docs and CI:** `.github/workflows/ci.yml`; `docs/implementation/{M04-CURRENT-EVIDENCE.md,MASTER-ROADMAP.md,REQUIREMENTS-TRACEABILITY.csv,TRANSITION-MAP.md}`.
- **MariaDB:** `drizzle/mysql/0004_overjoyed_nightcrawler.sql`, `drizzle/mysql/meta/{_journal.json,0004_snapshot.json}`, `src/db/schema.mysql.ts`, `scripts/check-mysql-schema.ts`, `scripts/test-m04-upgrade.ts`.
- **Catalog API and visibility:** `src/modules/catalog/routes/{admin-product-reviews.ts,admin-products.ts,browse.ts,public-catalog.ts,vendor-products.ts}`.
- **Vendor/store API:** `src/modules/vendors/routes/{admin-vendors.ts,inquiries.ts,public-stores.ts,vendor-media.ts,vendor.ts}`; registration and route composition in `src/server/app.ts`.
- **React app and shared interaction:** `web/src/App.tsx`, `web/src/components/{AdminShell.tsx,InquiryDialog.tsx}`, `web/src/lib/catalog.ts`, `web/src/pages/{Account.tsx,AdminProductReviews.tsx,ProductPage.tsx,SellerDashboard.tsx,StorePage.tsx,Stores.tsx,VendorRegister.tsx}`, `web/src/pages/{admin-product-reviews.css,seller-dashboard.css}`.
- **Integration/browser acceptance:** `tests/integration/{m04-seller-operations.test.ts,p2c-catalog.test.ts,p2c-quantity.test.ts,p2d-browse.test.ts,p2d-catalog-visibility.test.ts,p2d-variant-filters.test.ts,p3-checkout.test.ts,p3-round3.test.ts}`, `tests/support/{fixtures.ts,harness.ts}`; final UI acceptance is maintained in `tests/browser/seller-console.browser.test.ts` and related catalog browser tests.

Check the actual merge base and changed paths before integration; this list is a handoff snapshot, not permission to overwrite newer work.

## Functional changes inside shared files

- `App.tsx`: adds `/seller`, `/register/vendor`, and `/admin/product-reviews` route integration while preserving existing auth, role gates, store routes, providers and shell.
- `AdminShell.tsx`: adds a review-navigation item/icon. Keep all current admin sections, permission gates, layout and route selection.
- `InquiryDialog.tsx`, `ProductPage.tsx`, `lib/catalog.ts`: provide the existing controlled contact flow and the product/variant context required for contact links and start-event recording. Retain input validation, URL safety and explicit unknown-delivery semantics.
- `StorePage.tsx` and `Stores.tsx`: render persisted logo/cover references from the public API; retain existing filters, pagination, store visibility and product catalog design.
- `SellerDashboard.tsx` and its dedicated CSS: API-backed seller state, profile/media forms, simple/variable product editor, variants, upload-to-variant selection, catalog filters and true dashboard/inquiry metrics. It is a distinct page; generated styles must not change the general storefront system.
- `AdminProductReviews.tsx` and its dedicated CSS: review queue and admin approve/reject decisions with required rejection reason.
- `vendor-products.ts`: server-side owner scoping, vendor product operations and variant-linked image attachment. Do not weaken ownership by moving checks to the UI.
- `browse.ts`: retains the established relational search/filter implementation; the M04 delta adds product ID/context to externally initiated contact links. Do not replace this engine to achieve a visual filter design.
- `public-catalog.ts`: exposes a read-only `/units` catalog option list, required by the seller's existing product editor; it returns only existing unit ID/name/symbol values.
- `admin-products.ts`: exposes existing validators and accepts pending/rejected review-state filtering; it remains the canonical product/variant validator.
- `vendor.ts`, `vendor-media.ts`, `admin-vendors.ts`, `public-stores.ts`, `inquiries.ts`: extend existing lifecycle/read models and admin/media/contact APIs; do not create a second vendor/store subsystem.

## API contracts to preserve

### Seller identity and store lifecycle

- `POST /api/auth/register-vendor` creates an existing `users` vendor identity and a `stores` row in registration state, then creates the authenticated session. Registration is not approval.
- `GET /api/vendor/store` and `PATCH /api/vendor/store` read/update only the current vendor's store. Store body fields include `name`, `description`, `cityId`, and validated `contactChannels`.
- `POST /api/vendor/store/submit` submits the store for admin review. Admin review/enable/hold/resume remain the only lifecycle controls; sellers cannot self-approve or enable.
- `POST /api/vendor/store/media?kind=logo|cover` accepts one validated multipart `file`, persists under managed uploads, and updates only the caller's store. Public store responses expose only the saved paths.
- `GET /api/vendor/dashboard` returns persisted store state and derived product/contact counts. `subscription.available` is false until the separately planned M08 engine exists; never fabricate an active plan or statistics.
- `GET /api/units` returns existing public product unit options (`id`, `name`, `symbol`) so the vendor editor can reuse platform catalog resources; it is read-only and does not create units.

### Seller products and review

- `GET /api/vendor/products` is owner-scoped and supports `q`, `editorialStatus`, `availabilityState`, `productType`, `category`, `limit`, and `offset`; product detail is `GET /api/vendor/products/:id` and must return 404 for another seller's product.
- `POST /api/vendor/products` creates an existing `products` row plus existing `variants` and attribute values using the server's canonical validator. It is a draft, not public.
- `PATCH /api/vendor/products/:id` and existing `/api/vendor/variants/:id` operations are owner-scoped. Editing a previously submitted/published/rejected product returns it to draft according to the established review policy; it needs a fresh admin decision before public visibility.
- `POST /api/vendor/products/:id/publish` means **submit for review**, and changes editorial state to `pending_review`; it does not publish immediately.
- `POST /api/vendor/products/:id/images` accepts a validated image multipart body. Optional `variantId=<uuid>` associates the image with a variant of that same owned product. A foreign/nonmatching variant is rejected. `DELETE /api/vendor/images/:id` is also scoped through the owning product/store.
- `GET /api/admin/product-reviews?status=pending_review|rejected&q=&limit=` is admin-only. `POST /api/admin/products/:id/review` accepts `{action:"approve"}` or `{action:"reject",note:"..."}`; rejection reason is mandatory. Decisions are audited.
- Public visibility continues to require a published product and a publicly visible store. An edit that returns a product to draft removes it from public browsing/detail until resubmission and approval.

### Public store, filters and contact start

- `GET /api/stores` and `/api/stores/:slug` retain current store visibility and search/city behavior, and include `logoPath`/`coverPath` where persisted.
- `GET /api/products` retains the single established relational filter engine for `city`, `store`, `category`, `brand`, `attribute` (repeatable), `color` (repeatable), `size` (repeatable), price and text. Different facets intersect; same-field multi-values follow the existing OR semantics; variant-specific dimensions must match the same variant.
- `POST /api/inquiries/started` accepts `{productId,variantId?,channelType}` and records only a contact-start event after revalidating product/store visibility, selected channel and optional variant ownership. It does not record message contents, customer identity, delivery, or sale outcome.
- `GET /api/vendor/inquiries` is scoped to the authenticated store and reports `deliveryStatus:"unknown"`.
- `GET /api/admin/vendors` is admin-only and supports the extended `q`, `cityId`, `storeStatus`, `vendorStatus`, `limit`, `offset` filters and total count.

## Product and variant invariants — do not redesign

1. Reuse `products`, `variants`, `product_images`, `product_attribute_values`, `variant_attribute_values`, and the established category/brand/unit/city metadata. Do not add a parallel product catalog or a UI-only product identity.
2. Keep `simple` (one commercial variant/shared price/options per current catalog behavior) and `variable` product semantics distinct. For a variable product, each selected price/quantity/SKU and variant-linked image must correspond to the same persisted variant ID; do not infer variant ownership from display labels on the client.
3. Keep integer minor-unit prices, stock/profile mode validation, SKU uniqueness, image signature/size checks, review state and public visibility rules on the server.
4. Editing an approved product cannot bypass review. Store and product approval are separate transitions.
5. Never let a seller access or mutate another seller's product, variant, image or store by editing an ID or request payload.
6. Keep filter URLs and API query semantics stable. A fresh design may change controls but must preserve intersection/multi-select behavior and query parameter contracts.

## Binding new design layouts to existing behavior

- Build/replace presentation components around the current routes and API hooks; preserve state ownership, loading/error/empty states, Arabic RTL semantics, accessible labels, validation and success/error feedback.
- Keep `/seller` behind the existing vendor role gate and `/admin/*` behind the existing admin gate. Admin decision controls must remain hidden/disabled for sellers, but server authorization is authoritative.
- Keep seller page CSS isolated (`seller-dashboard.css`) or use narrowly scoped classes. Do not redesign or wholesale replace `web/src/index.css`, shared storefront components, `AdminShell`, `App`, `ProductPage`, or catalog APIs as an artifact of generated styling.
- Use existing data for city/category/brand/attribute options and seller metrics. Do not introduce mock counts, guessed statuses, payment/billing controls, subscription interfaces or M05 customization requirements.
- Connect layout forms to the current HTTP contracts above; map product variant entries to server-issued IDs before attaching files. Never treat generated mock JSON as production data.
- Preserve keyboard focus, screen-reader labels, responsive overflow behavior and real API error messages. Add or update Playwright acceptance on both mobile and desktop when changing seller/admin presentation.

## Selective merge protocol for Gemini/UI Studio output

1. Snapshot the design repository and this implementation; compare against reference `a9b4d4f` and the actual branch tip. Keep the design repository untouched by this work.
2. Import new static illustrations/icons/fonts only after checking licenses, size, accessibility and the repository asset conventions. Prefer new page-level components and CSS modules/files.
3. Cherry-pick markup/layout/styles selectively into the behavior-bearing React files listed above. Do not copy generated App/router/auth/API/database files over current ones.
4. Preserve existing hook calls, role guards, endpoint paths, schema field names, status enums, multipart upload handling, errors, and navigation after every visual merge.
5. Re-run TypeScript/build, API integration tests, `tests/browser/seller-console.browser.test.ts`, catalog filter/browser tests and the MariaDB 10.5/10.11 CI matrix. Capture mobile/desktop overflow screenshots as artifacts.
6. Review `git diff` for wholesale replacements, changed endpoint contracts, removed security conditions, fake data or unintended shared storefront changes. Update this document only for approved contract changes.

## Migration 0004 and operational requirements

- New cumulative migration: `drizzle/mysql/0004_overjoyed_nightcrawler.sql`. It adds store media paths, product review metadata/status values and `inquiry_events` with indexes, constraints and foreign keys.
- CI acceptance includes applying legacy migrations `0000–0003`, seeding an existing category row, upgrading through `0004`, checking that the row survives and validating new schema; the scenario passed on MariaDB 10.5 and 10.11. CI also reruns the migration command and checks table engines, charset, FKs and checks.
- Deploying is **not** authorized by this document. Before any future deployment, require an owner-approved maintenance plan, a tested backup/restore, a private staging copy using the target MariaDB version, persistent `UPLOAD_ROOT`, and explicit schema/application compatibility verification.
- Use the explicit migration command (`npm run db:mysql:migrate`) during an approved deployment window; do not add migrations to startup or `npm install`. Record the resulting Drizzle migration ledger and schema check. Do not run against production as part of UI integration or preview.
- Migration DDL is forward-only in practice; do not delete/rewrite `0004` after it has been applied. Recovery must use an approved forward migration/restore plan, never a blind rollback or table drop.
- Keep Node.js 22, Fastify, Drizzle and MariaDB 10.5/10.11 compatibility. This integration is not permission to change deployment configuration, Hostinger settings or start M05.
