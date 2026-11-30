# Storefront customization — initial implementation slice

**Status (2026-11-28 recovery checkpoint):** persisted versioned customization foundation exists, and this batch centralizes the live document across App/SiteHeader/Home/SiteFooter, makes the draft preview render those same storefront components, adds cache invalidation/revision reporting, and adds per-section width plus responsive hero/header controls. Typecheck/build/unit tests pass. The current sandbox has no MariaDB listener or `MYSQL_DATABASE_URL`; its stale PostgreSQL-era API on ports 4000–4002 returns 404 for `/api/storefront/customization`, so no genuine local rendered/visual acceptance is possible. Hostinger was not accessed or changed. This is not a claim that all requested A–F storefront work is complete.

## Scope delivered in this slice

- Forward-only MySQL migration `drizzle/mysql/0001_storefront_customization.sql` adds immutable revision rows and one state-pointer row. The schema lives in `src/db/schema.mysql.ts`; the migration is explicit and is never applied automatically at application startup.
- A version-1 Zod document contract in `src/modules/customization/document.ts` checks minimum text contrast (including translucent header backgrounds over light and dark content) and permits only known presentation tokens and section variants (`hero`, `promo-banner`, `category-grid`, `category-carousel`, `product-carousel`, `partner-carousel`, `banner-carousel`, `announcement-ticker`, `text`). Content is plain text; image references are managed `/uploads/storefront/...` paths; actions accept same-origin internal paths only. There is no user-authored CSS, HTML, JavaScript, template, or extension code.
- Admin endpoints require the existing admin role. Draft save, publish, and restore are transactional and appended to the existing `audit_log`. Revisions stay in history; restore creates a new draft instead of editing a prior publication. The public read endpoint exposes only the published document (or the safe built-in defaults).
- Media upload validates MIME and file signature, randomizes filenames, and writes bytes under configured `UPLOAD_ROOT`; images are capped at 5 MiB and MP4/WebM hero videos at 40 MiB. The JSON document stores only managed paths, never base64 or local browser state. Hero media accepts up to 12 mixed image/video slides with accessible alt text, split/background/carousel layouts, and a bounded rotation interval.
- The admin screen edits tokens, known homepage components, navigation/Mega Menu settings, commercial footer content, and a safe WhatsApp message template. Merchant identity includes business name, managed logo/favicon, and header/footer colors; the header supports independent pre-/post-scroll colors, opacity, foreground, static/sticky/fixed positioning and a bounded stacking level. Hero supports mixed persistent image/video slides and the shared media carousel is used by both the live page and draft preview. An announcement ticker has a bounded speed and reduced-motion support. Category/product/partner/banner carousels expose bounded visible-item count, spacing, interval and autoplay; banners support up to 12 managed-image slides with internal links. Carousel autoplay pauses for hover/focus and respects reduced-motion preferences. The editor reorders/toggles sections, selects real category records, previews the draft, saves, publishes, and restores a published revision. Values apply through the versioned document; the category-tree navigation, footer, WhatsApp links and home sections consume actual stored/catalog data.

## API contract

- `GET /api/storefront/customization` — public published document only.
- `GET /api/admin/storefront-customization` — admin draft, live document, and the latest published revisions.
- `PUT /api/admin/storefront-customization/draft` — full validated document replacement, creating a new monotonically numbered revision.
- `POST /api/admin/storefront-customization/publish` — promotes the saved draft atomically; old publications remain history.
- `POST /api/admin/storefront-customization/restore/:revisionId` — copies a published/previously published document to a new draft.
- `POST /api/admin/storefront-customization/media` — authenticated image upload; returns a managed path under `UPLOAD_ROOT`.
- `POST /api/admin/storefront-customization/media/video` — authenticated MP4/WebM upload with signature validation; returns a managed path under `UPLOAD_ROOT`.

The persisted `contact.whatsappTemplate` accepts only `productTitle`, `storeName`, `variant`, `note` and `productUrl` placeholders. The client URI-encodes rendered text for `wa.me`; no server-side send is claimed.

Drafts are never returned by the public endpoint. A restore is not a publish. Existing commerce profile, prices, roles, catalog ownership, product state, and other domain rules are not represented in the document and cannot be changed by it.

## Operational note

Before using this code against an isolated database, review and explicitly apply only `drizzle/mysql/` migrations with the repository migration command. **No Hostinger database, production data, or live settings were accessed or modified.**

## Remaining A–F work / acceptance caveats

This is still a partial implementation, not full acceptance of the broad market-design request. The editor now includes token controls, homepage section composition/reordering/toggling, category/navigation/footer content, campaign windows, full/wide/boxed/custom section widths, and responsive hero controls (per-device height, focal point, overlay, text tone, title scale, alignment, corners, optional gradient, and video poster). Header controls add solid/transparent/glass appearance, blur, logo size, pre-/post-scroll colors and opacity. The renderer now receives a single published document and the draft preview mounts the actual `SiteHeader`, `Home`, and `SiteFooter` under a draft override; scheduled sections are labeled in preview but remain suppressed on the public page until active. Remaining items include further commercial section/template options, wider filter/attribute composition controls, full header dimensions/search layout controls, cross-carousel visual tuning and the independent Hostinger runtime acceptance. The WhatsApp template still only builds an external link. No screenshots from this recovery batch have been captured. Earlier layout-only screenshots used intercepted/empty data and are not visual acceptance for the published customization.

## Verification status

- For the recovery batch, `npm run typecheck`, `npm run build` (Vite + server TypeScript), and unit tests 61/61 pass; `git diff --check` passes. The integration/browser suite has not run against a MariaDB fixture.
- Attempted `npx vitest run tests/integration/customization.test.ts`; it was blocked before tests because `MYSQL_DATABASE_URL` is not configured. The test covers draft isolation, publish/history/restore, authorization, audit and persistent image/video upload. Run it in an isolated MariaDB 10.5/10.11 environment (never point it at production).
- Required responsive screenshot checks at 360, 390, 768, 1024, 1440 and 1920 remain pending for this new admin page and customized storefront.
