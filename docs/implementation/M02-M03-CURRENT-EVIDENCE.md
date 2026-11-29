# M02/M03 historical product evidence — 2026-11-28 UTC

> This file records the earlier PostgreSQL-era product checkpoint; it is not current DB migration status. The active MySQL/MariaDB runtime and MariaDB evidence are tracked in [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md). Preserve M01–M03 behavior/contracts during conversion.

This supplements the historical `TEST-EVIDENCE.md` and traceability matrix for that batch; it does not supersede records for earlier SHAs.

## Implementation completed in this batch

- Category browse policy: selecting a parent includes all descendants. The browse API resolves the tree with a recursive `UNION`; browse and admin category choices use stable depth-indented order. Admin reparenting options exclude the category itself and its descendants.
- Shared inquiry action/dialog is used from product cards and product detail; dialog selection/note resets when context changes. The dialog provides optional sound and vibration feedback (both off unless opted in) plus controllable entrance motion, forcibly disabled while `prefers-reduced-motion: reduce` applies.
- Product-variant swatches are deliberately curated exact-name matches for supported Arabic/English color names. Unknown, composite and arbitrary values remain text-only.
- Added tests for tree ordering/malformed trees, descendant browse behavior, category self/ancestor cycle rejection, and exact/unknown color mapping. `REQUIREMENTS-TRACEABILITY.csv` now records browser/device limits rather than implying that compilation proves interaction.

## Verification (same current worktree)

| Check | Result |
|---|---|
| `npm run typecheck` | PASS, no TypeScript errors |
| `npm test -- --reporter=dot` | PASS, 25 files / 159 tests, including PostgreSQL-backed API/DB integration |
| `npm run build` | PASS, Vite transformed 119 modules |
| `git diff --check` | PASS |

The test harness emitted a PostgreSQL `57P01` administrator-shutdown / connection-terminated trace at teardown; Vitest returned exit 0 and reported all tests passing. This teardown trace is disclosed, not presented as an application failure.

## Explicit verification boundaries

- API/DB behavior is tested locally through Fastify inject and isolated PostgreSQL, including root/child/grandchild results and category-cycle validation.
- No actual browser was available. Responsive rendering, keyboard/focus/screen-reader behavior, screenshots, browser console/network inspection, `prefers-reduced-motion` transitions, audio output, device vibration, and external app handoff remain unverified. Do not claim visual acceptance.
- The owner session investigation remains administratively classified `blocked_environment`; no authentication/session changes were made in this batch. The known cookie-missing boundary must be resolved only in a separately authorized browser/proxy environment.
- M02/M03 therefore have code complete for the listed independent items, with browser acceptance pending. No M04 work, merge, or production deployment is included.
