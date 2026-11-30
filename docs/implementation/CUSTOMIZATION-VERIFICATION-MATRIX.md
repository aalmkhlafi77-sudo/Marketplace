# Customization field-to-renderer verification matrix

**Checkpoint:** 2026-11-28 UTC · active recovery branch. This is a traceable implementation matrix, **not** a claim of final Hostinger acceptance. All values below flow through the full-document draft API, Zod normalization, `storefront_customization_revisions.document` (JSON), the published-state pointer, and `GET /api/storefront/customization`. Draft and public reads are deliberately separate. The public endpoint now sends `Cache-Control: no-store` and the published revision number; the app owns one central context and invalidates it after publish (same tab, storage event, and BroadcastChannel).

**Evidence codes:** `SRC` = source trace completed; `UNIT` = schema/unit checks passed; `API` = genuine API/database run; `VIS` = screenshot and computed-style inspection. For the current batch, `SRC` is available and 61 unit tests plus typecheck/build pass. The local running APIs at ports 4000–4002 return 404 for `/api/storefront/customization`; port 4001/4002 are attached to an older PostgreSQL fixture, there is no MariaDB listener on 3306 and no `MYSQL_DATABASE_URL`. Thus **API/VIS/persistence-after-restart evidence is pending for this recovery batch**. Old intercepted/empty-data screenshots are not evidence for these settings.

| Setting (editor control) | Default / accepted values | Persisted in | Actual consumer | Effect wired in source? | Refresh / restart status | Visual evidence |
|---|---|---|---|---|---|---|
| Business name | `Marketplace` | Revision JSON → `brandIdentity.businessName` | `SiteHeader`, `SiteFooter` | Yes; shared published context | Refresh/restart must re-read public endpoint; runtime not verified here | VIS pending |
| Logo upload/path | `null`; managed image path | JSON path + bytes in `UPLOAD_ROOT` | Header/footer `.brand-logo` | Yes | Existing upload/restart flow exists; this batch not rerun on MariaDB | VIS pending |
| Favicon/icon path | `null`; managed image path | JSON path + bytes in `UPLOAD_ROOT` | Header document `<link rel=icon>` | Yes; uses owning document (also iframe preview) | Runtime pending | VIS pending |
| Header background before scroll | `#ffffff` | `brandIdentity.headerBackground` | `SiteHeader` inline RGBA background | Yes | API read/caching runtime pending | VIS pending |
| Header opacity before scroll | `100`, 0–100 | `brandIdentity.headerOpacity` | `SiteHeader` inline background alpha | Yes | Runtime pending | VIS pending |
| Header foreground before scroll | `dark` | `brandIdentity.headerForeground` | `SiteHeader` text/contrast class | Yes | Runtime pending | VIS pending |
| Header background after scroll | `#ffffff` | `brandIdentity.headerScrolledBackground` | `SiteHeader` scroll state | Yes; scroll listener reads the header’s owner window for iframe correctness | Runtime pending | VIS pending |
| Header opacity after scroll | `100`, 0–100 | `brandIdentity.headerScrolledOpacity` | `SiteHeader` scrolled RGBA | Yes | Runtime pending | VIS pending |
| Header foreground after scroll | `dark` | `brandIdentity.headerScrolledForeground` | `SiteHeader` scrolled text class | Yes | Runtime pending | VIS pending |
| Header position | `static`; `sticky` / `fixed` | `brandIdentity.headerPosition` | `SiteHeader` positioning/spacer | Yes | Runtime pending | VIS pending |
| Header appearance | `solid`; `transparent` / `glass` | `brandIdentity.headerAppearance` | `SiteHeader`; transparent mode overlays home hero, glass mode applies blur | Yes; transparent appearance keeps the selected static/sticky/fixed positioning; sticky overlays the hero with a measured negative flow margin | Runtime pending | Browser test added; not run |
| Glass blur | `12px`, 0–24 | `brandIdentity.headerBlur` | `SiteHeader` `backdrop-filter` | Yes when appearance is glass | Runtime pending | Browser test added; not run |
| Logo height | `48px`, 24–96 | `brandIdentity.logoHeight` | Header logo image | Yes | Runtime pending | Browser test added; not run |
| Header z-index | `30`; 10/20/30/50/100 | `brandIdentity.headerZIndex` | `SiteHeader` stacking context | Yes | Runtime pending | VIS pending |
| Footer background | `#183f33` | `brandIdentity.footerBackground` | `SiteFooter` background | Yes | Runtime pending | VIS pending |
| Footer foreground | `light` | `brandIdentity.footerForeground` | `SiteFooter` foreground class | Yes | Runtime pending | VIS pending |
| Brand color | `#245b48` | `tokens.brand` | App/storefront CSS variables | Yes; applied at app-frame, inherited by same renderer in preview | Runtime pending | VIS pending |
| Dark brand color | `#183f33` | `tokens.brandDark` | App/storefront CSS variables | Yes | Runtime pending | VIS pending |
| Accent color | `#c38b55` | `tokens.accent` | App/storefront CSS variables | Yes | Runtime pending | VIS pending |
| Surface / soft surface | `#ffffff` / `#f3f5f1` | `tokens.surface`, `tokens.surfaceSoft` | Storefront component surfaces | Yes | Runtime pending | VIS pending |
| Ink / muted colors | `#202a25` / `#65736b` | `tokens.ink`, `tokens.muted` | Text and secondary text variables | Yes | Runtime pending | VIS pending |
| Card radius | `16px`; 8/12/16/20 | `tokens.radius` | `--radius-md` | Yes | Runtime pending | VIS pending |
| Spacing token | `16px`; 12/16/20/24 | `tokens.spacing` | `--space-4` | Yes | Runtime pending | VIS pending |
| Global content width | `1200px`; 1100/1200/1320 | `tokens.contentWidth` | app-frame CSS variables and boxed sections | Yes | Runtime pending | VIS pending |
| Font | `system`; system / Noto Sans Arabic | `tokens.font` | app-frame inherited font family | Yes | Runtime pending; font availability itself depends on client | VIS pending |
| Products nav link | `true` | `navigation.showProducts` | `SiteHeader` navigation | Yes | Runtime pending | VIS pending |
| Stores nav link | `true` | `navigation.showStores` | `SiteHeader` navigation | Yes | Runtime pending | VIS pending |
| Categories nav / mega-menu | `true` / `true` | `navigation.showCategories`, `navigation.megaMenu` | `SiteHeader` hierarchy and menu class | Yes | Runtime pending | VIS pending |
| Root category limit | `8`, 1–12 | `navigation.rootLimit` | `SiteHeader` root category list | Yes | Runtime pending | VIS pending |
| Footer tagline / internal links | default tagline / empty list | `footer.tagline`, `footer.links[]` | `SiteFooter` | Yes | Runtime pending | VIS pending |
| WhatsApp message template | documented safe placeholder template | `contact.whatsappTemplate` | `useWhatsAppTemplate` → inquiry URL generation | Yes; external link only | Runtime pending | No server send is claimed |
| Section order / enabled / title / body | Editor starts enabled; title/body empty or type-specific | Each section JSON record; array order is the managed order | Shared `Home` renderer | Yes; published filters disabled/scheduled entries; draft preview overrides the same document | Existing API tests cover draft isolation/publish/history; new runtime not rerun | VIS pending |
| Section width | Hero `full`; other types `wide`; options `full`/`wide`/`boxed`/`custom` | `section.width` | Shared Home section class/layout | Yes | Defaults preserve older JSON through Zod parse; runtime pending | Browser assertion added; not run |
| Custom section width | `1200px`, 320–1920 | `section.customWidth` | Shared Home CSS variable | Yes when width is `custom` | Runtime pending | Browser assertion added; not run |
| Hero media / alt / poster | no media; poster `null` | `sections[].mediaItems[]`; managed media paths in `UPLOAD_ROOT` | Shared `HeroMedia` image/video element | Yes; poster is rendered as native video poster | Upload/reference validation in source; no live media proof this batch | Browser assertions added; not run |
| Hero mode / rotation interval | `split` / 8 seconds; split/background/carousel, 3–60s | `heroMode`, `intervalSeconds` | Shared `HeroMedia` | Yes | Runtime pending; reduced-motion/interaction behavior is source-tested historically | VIS pending |
| Hero responsive heights | desktop 620px; tablet 480px; mobile 380px | `heightDesktop`, `heightTablet`, `heightMobile` | Home hero CSS variables and media breakpoints | Yes | Runtime pending | Browser test added for mobile height; not run |
| Hero image focal point | X/Y 50% | `focalX`, `focalY` | `object-position` on image/video | Yes | Runtime pending | VIS pending |
| Hero overlay / gradient | opacity 48%; gradient on | `overlayOpacity`, `gradient` | Background hero overlay CSS | Yes | Runtime pending | VIS pending |
| Hero text tone / title size / alignment | light / 56px / start | `textTone`, `titleSize`, `contentAlign` | Home hero title/copy CSS | Yes | Runtime pending | VIS pending |
| Hero radius / action | 0px; action label/path editor-controlled | `cornerRadius`, `actionLabel`, `actionPath` | Hero CSS and internal `Link` | Yes | Runtime pending | VIS pending |
| Promo image, copy, action, schedule | no image; empty copy/action; no dates | Section JSON + managed media | Shared Home promo renderer; scheduled campaign status is preview-only until active | Yes | Existing schedule unit tests; end-to-end persistence not rerun | VIS pending |
| Announcement text, speed, pause | editor default text / 20s / pause on hover | `body`, `speedSeconds`, `pauseOnHover` | Shared ticker component | Yes; reduced-motion CSS remains active | Runtime pending | Browser assertions added; not run |
| Category grid selection | empty selection | `categoryIds[]` | Shared Home category cards | Yes | Runtime pending | VIS pending |
| Category carousel selection/count/gap/speed/autoplay | empty / 12 max / 4 visible / 16px / 8s / off | Section JSON | `CarouselRail` (multi-item); single item now uses a compact non-carousel renderer without arrows/counter | Yes | Runtime pending | Browser assertion added for single-item case; not run |
| Product carousel category/limit/count/gap/speed/autoplay | category `null`; editor limit 8; 4 visible; 16px; 8s; off | Section JSON | Home public catalog query + `ProductCard` + `CarouselRail` | Yes | Runtime pending | VIS pending |
| Partner carousel limit/count/gap/speed/autoplay | 12 / 4 / 16px / 10s / off | Section JSON | Home store query + `CarouselRail` | Yes | Runtime pending | VIS pending |
| Banner carousel slide state/count/gap/speed/autoplay | one editor-created slide / 1 / 16px / 8s / on | `slides[]` and carousel values | Shared Home carousel | Yes; actual disabled slides are filtered | Runtime pending | VIS pending |
| Plain text section | empty body | Section JSON | Shared Home text renderer | Yes | Runtime pending | VIS pending |

## Actual checkpoint evidence and open items

- Source path for save/parse/database revision/publish/read is `web/src/pages/AdminCustomization.tsx` → `/api/admin/storefront-customization/*` → `src/modules/customization/document.ts` → `storefront_customization_revisions.document` → public read endpoint. The endpoint now returns the publication revision and no-store headers.
- `web/src/contexts/CustomizationContext.tsx` is the only browser reader of `/api/storefront/customization`; `App`, `SiteHeader`, `Home`, and `SiteFooter` consume it. Publishing triggers same-tab and cross-tab refresh. `Home`, `SiteHeader`, and `SiteFooter` also make up the draft preview inside the isolated iframe, under an override document; there is no separate simplified section renderer.
- Local test attempt `npm run test:browser -- --run tests/browser/storefront-admin.browser.test.ts` exits before test discovery: `MYSQL_DATABASE_URL is required`. `/api/storefront/customization` on all currently running old APIs (ports 4000–4002) independently returns 404 while `/api/products?limit=1` returns 200. This proves the sandbox preview backend does not match the checked-out customization API; it does **not** prove the Hostinger deployment is broken.
- Local MariaDB is not available on `127.0.0.1:3306`; no database URL was configured. No external Hostinger database or media path was accessed. No migration was added: the new fields are backward-compatible JSON defaults; do not run a database rebuild for them.
- No screenshot from the current renderer was captured, so visual acceptance, the requested six viewport comparisons, and any claim that each setting looks correct after a real published reload remain open. Use an isolated MariaDB-backed run plus actual browser screenshots before closing these rows.
