# Storefront customization — initial implementation slice

**Status:** persisted versioned customization foundation and initial home-page rendering are implemented on the active Arena branch. MariaDB migration/integration and browser acceptance are pending CI and the visual QA pass. This is not a claim that all requested A–F storefront work is complete.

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

This is an initial slice, not full acceptance of the broad market-design request. The admin editor now covers token controls, homepage section composition, root/child category Mega Menu visibility, footer tagline/internal links, and optional UTC start/end windows for promotional banners (start inclusive, end exclusive). The storefront hides scheduled banners outside their active window; the editor preview labels their current schedule state. Remaining work includes richer campaign targeting/merchandising, additional page templates, product variant/attribute modeling and filtering enhancements, and browser/device acceptance. The WhatsApp link template is a system-wide safe placeholder template; it does not send messages or implement WhatsApp Business API. The current draft preview accurately shows copy/tokens and category names; live carousel previews for catalog-backed sections and actual unpublished slide rendering need browser-level acceptance. A Chromium layout-only pass captured the admin editor and empty-catalog storefront at all six required widths; it intercepted API calls to supply an admin identity and empty records, and therefore does not prove auth, persistence, publishing or Hostinger behavior. Evidence and exact overflow measurements are in `docs/implementation/evidence/brand-schedule/README.md`; a full API-backed browser pass remains outstanding.

## Verification status

- `npm run typecheck`, `npm run build:web`, and all 61 unit tests pass locally for the current batch; server build and GitHub Actions MariaDB 10.5/10.11 matrix still need verification.
- Attempted `npx vitest run tests/integration/customization.test.ts`; it was blocked before tests because `MYSQL_DATABASE_URL` is not configured. The test covers draft isolation, publish/history/restore, authorization, audit and persistent image/video upload. Run it in an isolated MariaDB 10.5/10.11 environment (never point it at production).
- Required responsive screenshot checks at 360, 390, 768, 1024, 1440 and 1920 remain pending for this new admin page and customized storefront.
