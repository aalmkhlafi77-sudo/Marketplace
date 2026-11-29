# Catalog attributes and product-option work

## Reviewed baseline

Before extending storage, reviewed `src/db/schema.mysql.ts`, `drizzle/mysql/0000_soft_miracleman.sql`, `src/modules/catalog/routes/{admin-metadata,admin-products,browse,public-catalog}.ts`, and the existing admin and storefront product screens. The baseline had reusable `catalog_attributes.options` string arrays, a one-value-per-attribute composite key on `product_attribute_values`, color/size values on commercial variants, and an existing multiple-image gallery. The migration below extends those objects instead of duplicating their responsibilities.

## Current slice (pending MariaDB Actions)

- `0002_catalog_attribute_options.sql` adds attribute display modes, swatch size, public/display/filter/variant flags, centrally managed option metadata, category-to-attribute mapping, and color/variant links for product images. It widens the product-attribute value key while retaining existing rows; old attribute options and values are not rewritten.
- Admin attribute editing supports category assignment, multi-value product selection, display modes, HEX swatches, and managed option-image upload. Only configured attribute values are accepted on product writes.
- Product browse filters accept repeated `attribute=slug:value`, `color`, and `size` parameters. Values within a single filter are alternatives; separate attribute groups and other filter dimensions are combined. Category-specific filter metadata, real variant facets, URL state, active-filter removal, and responsive controls are connected.
- Simple products can use centrally defined `color` and `size` attributes as multiple shared-price/shared-availability options; color-specific gallery images are stored against those selected values. The product detail and cards render choices and the WhatsApp inquiry context includes the selected values. Price rendering remains guarded by `showPrice`.
- The existing variable product model and product editor are retained. Variant-combination generation/exclusions, per-variant image management, batch edits, and a full selection-driven stock/price panel remain open.

## Verification and acceptance state

Local checks for this work slice: `npm run typecheck`, `npm run build:web`, `npm run build:server`, 61 unit tests, and `git diff --check`. `tests/integration/p2e-admin-catalog.test.ts` adds MariaDB coverage for category mapping, metadata, option-image uploads, multi-valued attributes, and repeated-value filtering. It must be verified by the repository GitHub Actions MariaDB 10.5/10.11 matrix before this slice is treated as accepted. Responsive/API-connected browser evidence is still required; a successful compile is not UI acceptance.
