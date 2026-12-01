# INT-03 — Design QA status

CI closure starts from `d4e6cbc9d7fc4dac3dac0de3258a8dd75b9b4d95`, preserving its named-color fix and the accepted design. Legacy browser selectors were updated without removing acceptance scenarios. Gallery selection now synchronizes before paint; reduced motion has a direct CSS guard; resize measurement uses the owning document's observer and animation frame to avoid errors in the customization iframe. Final local closure on 2026-12-02: **24/24 browser tests passed across all five files, with zero failures or skips and no ResizeObserver errors in the final log**. Typecheck and client build passed. No SQL schema, Arena/M04 business logic, merge or deployment changes are included.

UI-04 integration passed local verification and received owner visual acceptance on `integration/ui-studio-ui04`.
Evidence: 34 targeted tests, 12 final Playwright tests including real touch, and a 60-page source/implementation viewport matrix. Actual catalog and original customization documents remain preserved.
The current evidence, justified source differences, viewport matrix and acceptance gate are recorded in [INT-03-INTEGRATION-REPORT.md](docs/implementation/INT-03-INTEGRATION-REPORT.md).
The owner authorized committing and pushing the accepted INT-03 fixes to this branch. ChatGPT will perform final branch review and conditional merge after CI passes. Settled local tests were not repeated and no further improvements were added during finalization. No merge or deployment is included in this task. INT-02 approval below remains historical.

---

# INT-02 — Design QA (historical accepted result)

**final result: passed** — owner completed manual review and gave preliminary visual acceptance for INT-02; no deployment approval implied.

## Source and comparison state

- Source: `Marketplace-UI-Studio`, commit `38a499c23221c2ce223f2729801e0fd45bff832f`, served frontend-only at `http://127.0.0.1:41752/` against the same local Marketplace API.
- Implementation: branch `fix/ui-studio-visual-parity`, base `49b8edb381b46f36551127efc45660832bab51a9`, accepted fixes, compiled preview `http://127.0.0.1:41751/`.
- Both use the same restored catalog, managed media, business identity and applied presentation preset. Gemini preview database and demo seed were never imported or started.
- CSS viewports: desktop 1440×1000, mobile 390×844, tablet 768×1024; browser density normalized to 1 for comparison. Both members of each screenshot pair have identical exported dimensions. Native scrollbars/capture bounds are excluded consistently. No pixel-perfect similarity percentage is claimed.
- Local screenshot root: `../Marketplace-INT-02-Support/private/`; artifacts contain restored content and remain outside Git. Exact exported sizes and absolute paths are recorded in `../Marketplace-INT-02-Support/evidence/final-qa-summary.json`.

## Full view evidence

| View | Source visual truth | Implementation |
|---|---|---|
| Desktop hero/header/ticker | `source-desktop.png` | `after-desktop.png`, `built-desktop.png` |
| Mobile hero/header/ticker | `source-mobile.png` | `after-mobile.png` |
| Tablet hero/header/ticker | `source-tablet.png` | `after-tablet.png` |

Each pair was emitted together in the same visual review input at the same viewport, route, data and top-of-page state. Reduced motion was used for stable comparisons; normal motion was tested separately. The completed compiled page was inspected after the actual hero image finished loading (natural width 2730), with zero browser errors in a fresh tab.

## Focused comparison evidence

- `source-cards.png` / `after-cards.png`: actual restored product cards at the same desktop viewport and approximately the same scroll position. Typography, image ratio/crop, prices, variants, store links, status and actions inspected. The implementation keeps the functional sticky header visible; reference header scroll behavior is not copied as a defect.
- `source-stores.png` / `after-stores.png`: actual store listing/card, navigation and footer. No substantive mismatch observed.
- `catalog-mobile.png`: two-column real catalog and decoded product images on mobile; navigation drawer opened and verified.
- Glass search opened and submitted a real catalog query. On the scrolled/light header, computed text and icon color is `rgb(28,36,31)` over a 90% white surface; the pre-fix form used white text on a white header.
- Early full-page stitched captures were unsuitable for precise comparison and were not used for acceptance. The evidence above consists of stable viewport captures and measured DOM geometry.

## Findings and comparison history

| Severity | Earlier finding | Fix | Post-fix evidence |
|---|---|---|---|
| P1 | Autoplay called `scrollIntoView`, moving the entire page to an off-screen banner. | Scroll only the rail's horizontal viewport; retain RTL, arrows, pause and reduced-motion behavior. | Banner advanced `1/3`→`2/3` after 9.5 seconds while page `scrollY` remained 0; `evidence/autoplay.json`. |
| P2 | Legacy home rules enlarged section titles to 31.68px and heading margin to 26px; reference is 24.8px/20px at desktop. | Scope Studio hierarchy and spacing to the Studio homepage. | New titles measure 24.8px/20px; corresponding section positions match within about 1 CSS pixel; paired card screenshots inspected again. |
| P2 | Preset values 7 seconds and 10 products were absent from editor select options. | Add valid reference values to the editor options. | UI reports selected `7 ثانية` and `10` after save/reload. |
| P2 | Full-screen CSS ignored saved per-device heights; draft and public preview behaved differently. | Add backward-compatible `fullScreen` display setting, opt in from preset, expose checkbox, apply the same rule in live and draft renderers. | Cinematic preset matches 100svh; unchecking renders 760px, setting slider to 300 renders 300px. Saved draft remains 300 after API restart, then published preset restored as draft. |
| P2 | Glass search text/icon could disappear on a light scrolled header. | Respect configured dark foreground and light surface for the expanded search. | Actual scrolled browser inspection and a successful catalog search. |

All actionable P1/P2 findings above were fixed and rechecked. No P0 finding.

## Required fidelity surfaces

- **Fonts/typography:** selected Noto Sans Arabic chain, heading sizes/weights/wrapping and reference hierarchy inspected; section title cascade corrected. Preset font remains editable.
- **Spacing/layout rhythm:** 100svh lead hero, transparent header, docked ticker, section gaps, rail width/gaps, cards, radii and shadows compared. Height sliders remain usable when full-screen is off.
- **Colors/tokens:** forest palette and glass treatment match the reference preset, using existing editable tokens. Light-header search contrast corrected; background/foreground controls remain available.
- **Images/assets:** actual restored hero and product images are retained. No stock imagery, new generated assets, preview database images or fake catalog rows were substituted. Screenshot capture waited for real image loading.
- **Copy/content:** original business name, titles, product/store content, links, media and customization documents retained. The reference's fictional market name, catalog size and promotional copy are intentionally not copied.

## Accepted differences and limits

- Reference mobile navigation overlaps and its hero CTA can stretch vertically. The existing integration fixes (drawer navigation, natural button sizing and readable content) are retained as justified responsive corrections, not reverted for screenshot similarity.
- The current catalog contains two products and one store; rails are not filled with invented items to mimic the reference demo density. There are no videos in the restored media, so this task cannot demonstrate video footage on real data.
- Source and implementation motion can crop the hero differently at intermediate animation times; stable-state layout and the same real media were compared. The owner has provided preliminary visual acceptance after manual review.
- External font loading follows the application's existing Google Fonts setup. No hosting/font service settings were changed.

## Validation and handoff

- TypeScript typecheck passed. Client build and server compilation passed. Focused unit validation: 3 files / 13 tests passed, including 4 new preset/contract preservation tests. `git diff --check` passed.
- Unit-only configuration lives in support outside Git, avoiding the repository's default global migration setup. The first default-config attempt stopped before running tests because no database URL was provided; no migrations were run for this task.
- Actual browser: desktop/tablet/mobile captures, preset preview and undo, local save/publish, reload, restart persistence, restore-as-draft, search, drawer, media loading, carousel arrows and normal-motion autoplay.
- Transient Vite HMR warnings occurred while editing context/effect code. A fresh compiled-page tab had zero errors; no HMR session was used as final acceptance evidence.
- Data: 27 non-editor tables (including migration ledger) unchanged by count and SHA-256; all 10 original customization documents remain semantically identical by revision ID. Sessions, customization history/state and audit rows changed only for local review/testing.
- No Arena/M04 business routes, migrations or Hostinger settings changed; no merge or deployment is included in this accepted-fix commit. `src/modules/customization/document.ts` changes only the JSON presentation setting; it does not change SQL schema.
- Final implementation checklist: all fixes above verified; manual owner review completed with preliminary visual acceptance. Fixes and documentation are authorized for commit/push to the target branch only; settled tests were not rerun during finalization.
