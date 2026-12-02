# VENDOR-UI-01 — Seller product management

## Scope and dependency

Branch `feature/vendor-ui-01-product-management` builds on LOC-01 (`d7005d211d1aebe7e2322d9c328516ac29e5b426`, Draft PR #5). Its PR targets that branch. Do not merge into main or deploy until QA-01 is accepted and database rollout is separately approved; main automatically deploys to Hostinger.

The supplied screenshots inform functional organization: attribute accordions, multiple approved values, removable chips, selection controls, category hierarchy, independent product table/editor and persistent save controls. Existing Marketplace colors, typography, public navigation, M07 messaging and review rules are retained. Reference products, cities and test databases are not imported.

## Inventory and changes

The previous seller page embedded profile editing, a product list and a long inline editor. Its product/variant saves used separate requests; editing could partially persist before a later request failed. The new workspace has a desktop sidebar/mobile menu, real overview metrics, independent product list/editor/preview routes, store profile and existing messaging links. The existing external-contact event log remains available; no empty subscription, inventory, payment, shipping or import sections were added.

The product table shows actual images, names, SKUs, type, category, brand, unit, regular/sale prices, availability, editorial state and update date. Database-backed search includes SKU; filtering, sorting and pagination run server-side within the authenticated store. URL parameters preserve list state when returning from editing. Existing review submission/archive actions are retained. New duplication creates a draft with independent image copies, fresh IDs and zero quantity/reservations; reactivation returns archived items to draft. Deletion rejects published/pending products and products with order/reservation history, then cleans only managed unreferenced files. Cleanup failures are reported instead of pretending that files were removed.

The editor separates basic information, exact decimal prices, media, single-category tree, attributes and variants. It retains inputs after errors, prevents concurrent clicks, warns on unsaved navigation and confirms server persistence before success. Media is uploaded only on save, with previews and per-file completion status; existing image IDs survive replacement/reordering. Product/variant metadata saves in one transaction; image file work follows explicitly with recoverable progress. If an upload fails after metadata was saved, the UI states that partial outcome and retries using the saved product ID and completed-image IDs.

Attribute controls use platform definitions/types/category ancestry, with enabled/collapsed state, option search, multiple values, chips, select-all/clear, public visibility and permitted variant axes. Filter eligibility remains controlled by administration and independent of product display visibility. Legacy null settings preserve the prior defaults. Cartesian combinations are counted before allocation, limited by the existing 20-variant API cap, previewed and explicitly selected; generation retains existing variants instead of replacing their IDs. Existing stock rules and reserved quantities are preserved, including the published-stock adjustment restriction.

Public product details expose saved short descriptions and optional regular prices while retaining the actual price in the existing `price_minor` field. Hidden prices suppress both actual and regular amounts. Existing image/variant selection remains authoritative.

## Migration 0007: impact and recovery

Additive fields only: `products.short_description` (empty default), nullable `products.attribute_settings` (legacy behavior), nullable `variants.compare_at_price_minor`. The existing `price_minor` remains the payable/current amount; a non-null comparison amount must exceed it and fit the safe-integer limit, enforced by CHECK. Create/update APIs validate the relationship before writing. No M07 migration, authorization, session or private attachment storage changes were made.

Two ALTER statements apply product fields and the variant field/CHECK. MariaDB DDL may commit between statements. Before any approved rollout, take and verify a current backup, run LOC-01 preflight, apply migrations in order in an approved window, inspect ledger/schema on any error, and never blindly retry partial DDL. This task has not verified the current production backup or touched production.

Local 0006-to-0007 upgrade on an existing fixture database preserved all 38 tables' legacy row counts and SHA-256 fingerprints. Official migration rerun left the ledger at eight entries. Legacy short descriptions were empty, settings/comparison amounts null. Reverting application code can leave these additive fields in place; old code ignores them. Schema rollback needs independent approval and an export of newly authored descriptions/settings/prices before dropping anything. Do not deploy code that reads these fields before migration 0007 is approved and applied.

## Evidence

- Programmatic suite after backend/editor work: 213/213 passed on isolated MariaDB 10.11.20. Four editor-model boundary tests were subsequently added for the final QA gate.
- Eight new integration tests passed: atomic validation, stable variant IDs/reservations, exact discounts, approved values, tenant isolation, media reorder/replace/mapping, real SKU/city filters, independent draft copies, restart persistence and history-safe deletion.
- Chromium seller journey passed after adapting the existing acceptance test to the new independent pages without dropping its registration, store approval, media, product approval, variant image switching, edit/review and isolation assertions. It also checks short descriptions, exact sale prices, multi-value attributes, selected Cartesian combinations and preserved list filters. Real screenshots cover all seven requested viewport sizes. Desktop/mobile captures were opened and inspected; the tested flow had no JavaScript errors or document horizontal overflow.
- TypeScript passed before the final overview/contact-log/navigation refinements. Full final browser/programmatic/build/audit/runtime checks and the 10.5/10.11/11.8 matrix are tracked by QA-01; no production-readiness claim is made here.

![Attribute editor on desktop](evidence/vendor-ui-01/attributes-desktop.png)

![Attribute editor on mobile](evidence/vendor-ui-01/attributes-mobile.png)

![Product list on desktop](evidence/vendor-ui-01/products-desktop.png)

![Product list on mobile with independent horizontal table scrolling](evidence/vendor-ui-01/products-mobile.png)
