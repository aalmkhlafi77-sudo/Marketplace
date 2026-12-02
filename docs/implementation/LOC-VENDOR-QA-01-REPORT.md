# LOC-01 / VENDOR-UI-01 / QA-01 — Unified acceptance report

Date: 2026-12-03 (Asia/Riyadh). Repository: `aalmkhlafi77-sudo/Marketplace`.

The implemented package is ready for code review and local visual acceptance. No merge, deployment, production migration or production data change was performed. Deployment remains separately gated because `main` automatically deploys to Hostinger and the new schema must be approved and applied before the new application is released.

## Branches, dependencies and evidence

| Stage | Branch | Stage commit | Draft PR |
|---|---|---|---|
| LOC-01 | `feature/loc-01-city-management` | `d7005d211d1aebe7e2322d9c328516ac29e5b426` | [#5](https://github.com/aalmkhlafi77-sudo/Marketplace/pull/5) |
| VENDOR-UI-01 | `feature/vendor-ui-01-product-management` | `434ee502334b4ab910e39db5cbbcfd65a8d4fbd4` | [#6](https://github.com/aalmkhlafi77-sudo/Marketplace/pull/6) |
| QA-01 | `test/qa-01-production-readiness` | Code/test commit `91605b0e73d1660f4958d97863e99ccadb77ef1e`; later documentation-only delivery head is supplied at handoff | [#7](https://github.com/aalmkhlafi77-sudo/Marketplace/pull/7), targets the vendor branch |

Initial main `56996e4` did not include the M07 scroll fix. During implementation PR #4 merged at `0e58f8b4b2d80b1526119ea9bbac912d766ccb29`; its tree matched the fix head used locally, and LOC-01 was fast-forwarded to it before delivery. No earlier M07 change was discarded.

Detailed stage reports: [LOC-01](LOC-01-CITY-MANAGEMENT.md), [VENDOR-UI-01](VENDOR-UI-01-PRODUCT-MANAGEMENT.md). The file manifest below records the cumulative changed paths from main; GitHub PRs provide each stage's exact diff.

## Inventory before and after

| Area | Existing behavior | Delivered behavior |
|---|---|---|
| Cities | Existing table, nullable store/product links, basic admin create/read, native selectors | Independent admin page; create/edit/activation/order/search/sort/counts; DB-normalized unique names; safe deletion; repeatable Saudi starter list; searchable active options with retained historical selections |
| City discovery | Product city falls back to store city; public city presentation/filtering | Preserved, with transactional assignment checks and inactive cities excluded from new options without deleting historical links |
| Seller shell | Overview, store profile, long inline product editor and external-contact log in one page | Desktop sidebar/mobile menu; real metrics; independent products/editor/preview/profile pages; retained external-contact log, review states, store media and M07 links |
| Product list | Basic search/state list | Real SKU/name search; category/brand/type/editorial/availability/effective-city filters; title/price/date sort; counts/pages; URL-preserved filters; requested real data columns |
| Product workflow | Draft/review/archive and ownership checks | Preserved; explicit draft duplication with independent media, reactivation into draft, history-safe deletion and private owner preview |
| Attributes | Platform definitions/types/category mappings, multi-value storage and public filter roles | Scoped collapsible enabled controls, approved-value search/chips/select-all/clear, typed inputs, per-product display/variant settings, legacy defaults and public filter independence |
| Variants | Stable IDs, SKU/price/stock and attribute rows | Bounded preview before Cartesian allocation; explicit inclusion/exclusion; atomic metadata save retaining IDs/reserved stock; published-stock rules preserved |
| Media | Existing persistent uploads and variant mapping | Save-time previews, per-file progress/errors, reorder/main image, stable-ID replacement, safe deletion, variant/color binding and explicit partial-save recovery |
| Prices/descriptions | Existing current minor-unit price and full description | Exact decimal entry, short description and optional regular price; existing price field remains payable/current; hidden prices suppress both amounts |

No new shipping, warehouse, payment, subscription or import engine was introduced. Public hero/filter design and customization remain unchanged apart from the explicitly requested product fields. No session, authentication or private message-attachment storage change was made.

## Confirmed defects and fixes

1. Previous seller metadata and variant updates were separate requests. The new metadata save validates and commits product/variants/attributes atomically. Upload operations report their separate outcome; retries reuse the persisted product and completed-image IDs.
2. Nested controls could acquire unstable accessible names from option/description content. New controls have stable explicit names; real browser tests use those names.
3. Explicit conversion from variable to simple now clears the first variant's obsolete axis values after confirmation, retains its ID and requires images pointing at removed variants to be rebound. The browser verifies the conversion rather than silently replacing IDs.
4. MariaDB 11.8.9 raised `ER_CHECKREAD` during three existing inventory/checkout concurrency cases. The same failures were reproduced against unmodified main on a separate baseline database. MariaDB documents that snapshot isolation defaults to ON from 11.6.2 and treats this conflict as a transaction rollback: [official InnoDB documentation](https://mariadb.com/docs/server/server-usage/storage-engines/innodb/innodb-system-variables#innodb_snapshot_isolation). The user explicitly approved a limited compatibility fix. Only complete inventory-adjust and order-create transaction operations are retried on wrapped error 1020, with at most three total attempts. Business rules, idempotency payload checks, stock quantities, reservation semantics, permissions and server settings remain unchanged. Unit tests prove unrelated errors are never retried; original concurrency tests pass unchanged.
5. The built-server smoke test's original roughly three-second cold-start window expired locally before health was ready. A bounded 20-second startup deadline remains below CI's 30-second process limit; DB/SPA/API/persistent-media assertions are unchanged. Both test-mode and production-mode smoke checks passed afterwards.

## Database changes and recovery boundary

- `0006_city_management`: active city flag plus stored normalized-name unique index, in one ALTER. Existing links/IDs/names/positions remain unchanged. Duplicate legacy names cause a clear blocked preflight/DDL failure; no automatic merging or deletion.
- `0007_vendor_product_editor`: empty-default short description, nullable per-product attribute settings, nullable comparison price plus price-relationship CHECK. Existing current prices remain authoritative. Legacy settings/comparison prices remain null.
- No migration 0000–0005 was edited. Both new migrations have generated Drizzle snapshots/journal entries.
- MariaDB 10.11 legacy drill preserved row counts and SHA-256 fingerprints; duplicate-name failure left the original five city columns intact. On MariaDB 11.8.9, a separate main-schema baseline upgraded from ledger count 6 through count 8, preserved legacy data fingerprints across all 38 tables, and reran idempotently. [Sanitized per-table evidence](evidence/qa-01/upgrade-118-fingerprints.json).
- Final 11.8 schema smoke: 38 InnoDB/utf8mb4 tables, 59 foreign keys, 62 CHECK constraints; Arabic round trip, enforced CHECK and active-operation uniqueness passed.

Before production: verify a fresh backup and restoration/rollback plan, run the approved read-only city preflight, approve a migration window independently, apply schema before code, and inspect ledger/schema after any DDL failure before retrying. Leave additive fields in place when rolling application code back; export new descriptions/settings/regular-price values before any separately approved schema rollback. No production backup currency or production preflight was verified by this task. The existing backup/media recovery audit was not repeated.

## Actual checks

| Check | Observed result |
|---|---|
| TypeScript | Passed for final source |
| Programmatic suite on MariaDB 10.11 | 213/213 before four editor-model and three retry boundary tests were added; stage CI passed |
| Programmatic suite on MariaDB 11.8.9 | Final 220/220 passed across 40 files; initial 214/217 exposed the three now-fixed legacy snapshot conflicts |
| Complete Chromium suite on MariaDB 11.8.9 | 30/30 passed across all eight browser files |
| Latest affected seller scenarios on MariaDB 10.11 | 2/2 passed, including upload recovery/restart and explicit type conversion |
| LOC browser scenarios | Passed across seven viewport sizes, including inactive historical city retention |
| Migration upgrade/repeat | Passed with unchanged legacy fingerprints and ledger idempotency |
| Production build | Passed; existing bundle-size advisory remains, without build failure |
| Dependency audit | 0 vulnerabilities; no dependency or lockfile changes |
| Built migration/schema/runtime | Passed on isolated 11.8.9; built SPA/API/media smoke passed in test and production modes |
| Local built preview | Actual Chromium login and product attribute editor passed at desktop/mobile; no JavaScript errors in that flow |

Browser acceptance includes admin/vendor/customer isolation, store registration/approval, products and re-review, approved multi-values, selected combinations, exact prices, media/variant switching, duplicate/archive/reactivate/delete, invalid-price rejection, unsaved-navigation cancellation, intentional upload-failure recovery, API restart durability, wheel/table scrolling and keyboard controls. Existing M07 browser tests cover text/images, 50 sequential messages, independent scrolling, latest-message intent, all seven viewports and composer stability. Existing catalog/customization/UI04 suites also pass.

Responsive evidence covers 1920×1080, 1440×900, 1366×768, 1280×720, 768×1024, 390×844 and 360×800. Document overflow assertions remain; product/variant tables intentionally scroll inside their own containers. Screenshots were opened for desktop/mobile visual inspection, not inferred from the build. These are automated layout/interaction regression checks plus reviewed captures; no unsupported claim of an approved pixel-perfect golden baseline is made.

An earlier full 10.11 browser run had one UI04 navigation/networkidle timeout, followed by a passing diagnostic replay; no design or acceptance assertion was relaxed. The subsequent stage CI and the complete 11.8 final suite passed. Temporary diagnostics were removed.

## CI evidence

- LOC-01 exact stage commit: [successful CI](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46972005968), MariaDB 10.5 and 10.11.
- VENDOR-UI-01 exact stage commit: [successful CI](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46980738442), MariaDB 10.5 and 10.11.
- QA-01 extends the matrix to 10.5, 10.11 and 11.8. Code/test commit `91605b0` runs: [PR CI](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46983882347), [push CI](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46983809515). These were running when the documentation link was added. Exact final-head status is verified on [QA PR #7](https://github.com/aalmkhlafi77-sudo/Marketplace/pull/7) at handoff; a pending run is never counted as success.

## Real preview evidence

![Built attribute editor — desktop](evidence/qa-01/built-editor-desktop.png)

![Built attribute editor — mobile](evidence/qa-01/built-editor-mobile.png)

![Saved media editor — desktop](evidence/qa-01/media-desktop.png)

![Saved media editor — mobile](evidence/qa-01/media-mobile.png)

Additional seven-size screenshots remain in local support/CI artifacts. All committed images show isolated synthetic fixtures only. Original backups, restored/production data, uploaded local media, environment files, runtime credentials and preview/login tools remain outside Git.

## Local manual preview

- [Seller](http://127.0.0.1:42061/seller), [products](http://127.0.0.1:42061/seller/products), [admin cities](http://127.0.0.1:42061/admin/cities).
- This listener binds only to localhost and uses a separate `marketplace_qa_preview_test` database on MariaDB 11.8.9, not the restored production database.
- Account access is stored in local support `Marketplace-QA-01-Support/private/PREVIEW-ACCESS.txt`, outside Git. Use the ordinary login form. There is no published login bypass.
- Server process/config and local startup helper remain in private local support; stopping the local server or computer ends the link until restarted.

## Proposed approval/merge/deployment order

1. Review LOC-01 PR #5, VENDOR-UI-01 PR #6 and the dependent QA-01 Draft PR with their final checks, then accept the local visual/workflow preview.
2. Coordinate an approved backup, rollback and database-maintenance window. Confirm the current production migration ledger and storage persistence using separately authorized procedures; do not assume 0005/0006/0007 applied automatically.
3. Because main auto-deploys, do not merge sequentially into main before schema/deployment coordination. Approve and apply the required migrations separately, then merge/release in dependency order (LOC → vendor → QA), or use an explicitly approved consolidated release process.
4. No manual Hostinger deployment was performed or authorized by this report.

Post-release manual acceptance, only after separate deployment approval: verify an existing store/product and images/customization; create/disable a test city; register a test seller and retain historical city links; save simple/variable products with attributes and reordered images; approve/re-review them; verify public city/attribute filters and exact prices; exercise customer–seller/admin text/image conversations and scroll stability; restart the application and confirm persistence. Remove test records only through normal authorized workflows, never by changing production constraints.

## Cumulative changed-file manifest

- `.github/workflows/ci.yml`
- `docs/implementation/LOC-01-CITY-MANAGEMENT.md`
- `docs/implementation/LOC-VENDOR-QA-01-REPORT.md`
- `docs/implementation/VENDOR-UI-01-PRODUCT-MANAGEMENT.md`
- `docs/implementation/evidence/loc-01/cities-desktop.png`
- `docs/implementation/evidence/loc-01/cities-mobile.png`
- `docs/implementation/evidence/qa-01/built-editor-desktop.png`
- `docs/implementation/evidence/qa-01/built-editor-mobile.png`
- `docs/implementation/evidence/qa-01/media-desktop.png`
- `docs/implementation/evidence/qa-01/media-mobile.png`
- `docs/implementation/evidence/qa-01/upgrade-118-fingerprints.json`
- `docs/implementation/evidence/vendor-ui-01/attributes-desktop.png`
- `docs/implementation/evidence/vendor-ui-01/attributes-mobile.png`
- `docs/implementation/evidence/vendor-ui-01/products-desktop.png`
- `docs/implementation/evidence/vendor-ui-01/products-mobile.png`
- `drizzle/mysql/0006_city_management.sql`
- `drizzle/mysql/0007_vendor_product_editor.sql`
- `drizzle/mysql/meta/0006_snapshot.json`
- `drizzle/mysql/meta/0007_snapshot.json`
- `drizzle/mysql/meta/_journal.json`
- `scripts/preflight-city-management.ts`
- `scripts/smoke-built-server.ts`
- `src/db/schema.mysql.ts`
- `src/modules/catalog/product-limits.ts`
- `src/modules/catalog/routes/admin-catalog.ts`
- `src/modules/catalog/routes/admin-products.ts`
- `src/modules/catalog/routes/browse.ts`
- `src/modules/catalog/routes/public-catalog.ts`
- `src/modules/catalog/routes/vendor-product-actions.ts`
- `src/modules/catalog/routes/vendor-products.ts`
- `src/modules/commerce/routes/checkout.ts`
- `src/modules/vendors/city-assignment.ts`
- `src/modules/vendors/routes/admin-cities.ts`
- `src/modules/vendors/routes/admin-stores.ts`
- `src/modules/vendors/routes/admin-vendors.ts`
- `src/modules/vendors/routes/public-stores.ts`
- `src/modules/vendors/routes/vendor.ts`
- `src/server/app.ts`
- `src/server/mysql-errors.ts`
- `tests/browser/loc-01-cities.browser.test.ts`
- `tests/browser/seller-console.browser.test.ts`
- `tests/integration/loc-01-cities.test.ts`
- `tests/integration/vendor-ui-01-products.test.ts`
- `tests/unit/mysql-snapshot-retry.test.ts`
- `tests/unit/vendor-product-model.test.ts`
- `tsconfig.server.json`
- `web/src/App.tsx`
- `web/src/api.ts`
- `web/src/components/AdminShell.tsx`
- `web/src/components/CityPicker.tsx`
- `web/src/components/VariableConfigurator.tsx`
- `web/src/components/VendorAttributeChooser.tsx`
- `web/src/components/VendorCategoryTree.tsx`
- `web/src/lib/use-vendor-unsaved.ts`
- `web/src/lib/vendor-product-model.ts`
- `web/src/pages/AdminCities.tsx`
- `web/src/pages/AdminVendors.tsx`
- `web/src/pages/ProductPage.tsx`
- `web/src/pages/SellerDashboard.tsx`
- `web/src/pages/SellerProductEditor.tsx`
- `web/src/pages/SellerProductPreview.tsx`
- `web/src/pages/SellerProducts.tsx`
- `web/src/pages/SellerStoreProfile.tsx`
- `web/src/pages/VendorRegister.tsx`
- `web/src/pages/seller-dashboard.css`
- `web/src/styles.css`
