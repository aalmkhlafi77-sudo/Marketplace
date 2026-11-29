# MERGE READINESS — historical M00 record

> This is a historical M00 checklist only. Current DB02–DB08 status is [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md). Draft PR #2 remains open; this conversion does not authorize a merge or deployment.

**Status at the historical M00 checkpoint:** docs and isolated preview checks complete locally; final M00 gate/CI and draft PR were the remaining delivery actions.

## Scope in M00

- Existing implementation history stays in the current branch; no code rewrite, framework replacement, schema deletion or migration edit.
- M00 adds the five requested roadmap/transition/handover/readiness/merge documents, replaces obsolete README/START-HERE instructions, labels P0–P6 historical, and adds a loopback-only seed script for a fresh isolated local DB.
- Existing P3 round-3 implementation remains intact, including migrations and tests. No refund, withdrawal, subscription engine, messaging, customization editor or M01–M09 product feature is implemented by M00.

## Branch review

- Current branch at entry: `arena/c0d47223-marketplace`, `f2bd9ec445f2a18f1f5f77c51b77f71263f62981`; clean at entry.
- `origin/main` at entry: `a3e2643e6797c13834fb39f96020c04e13784d40`; merge-base equals `origin/main`. The feature branch contained 20 commits ahead at entry; preserve history and do not rebase/force push.
- No other active local/remote execution branch was present; no internal branch merge was necessary.
- No PR for this branch existed when checked. M00 should create a Draft PR from this branch to `main`, containing this consolidated scope.

## Final validation at M00 candidate

| Gate | Command | Result / evidence |
|---|---|---|
| Install | `npm ci` | Node 22: lockfile installed 178 packages. Deprecation warnings for loader packages merged into tsx; full-tree audit reported 4 moderate, production-only audit 0. No automatic upgrade. |
| TypeScript | `npm run typecheck` | 0 errors on M00 tree. |
| Integration/unit | `npm test -- --reporter=dot` | 127/127, 15 files; local PostgreSQL 17.12, exit code 0. Benign teardown connection log. |
| P3-targeted | checkout/round3/outbox/ledger integration | 43/43 at final P3 check, PostgreSQL 17.12. |
| Build | `npm run build` | Vite production bundle passed. |
| GitHub Actions (inherited P3 code) | runs `46192503606` (`da17b92`) and `46192569308` (`f2bd9ec`) | success; CI does not test visual quality or production finance. M00 CI will be recorded for its own candidate. |
| Migrations | `npm run migrate` on fresh `.pgdata-m00`, port 54331 | all 0000–0009 applied on clean isolated PostgreSQL 17.12. |
| Persistent demo | `seed:demo`; admin/vendor login; product API and SPA route before/after restart | HTTP 200; two product variants retained after API/PG restart; synthetic data only, credentials not in repository. |
| Browser visual | not verified | HTTP SPA route checked only; no browser/Playwright visual evidence; `blocked_environment`. |

## Risks/limitations to disclose in PR

1. M01/M02/M03 are not complete; current UI is an API-connected starting shell and basic browse/detail/store pages, not finished visual product/admin console.
2. The catalog is not full M02: no brands/attributes/UOM/full variable product builder/admin catalog UI.
3. DirectContact is a supported founding profile backend, but no finished contact-first visual workflow; existing founded profiles may not be changed.
4. P3 is explicitly partial as a product scope: code is preserved but Catalog checkout, refund/withdrawal/subscriptions and user checkout UI/runtime worker are not completed. These are deferred, not silently accepted as done.
5. M06 has a real architectural conflict: runtime controls vs immutable founding axes. No decision or schema migration in M00.
6. No browser visual proof, no Carpet Bazar external-site audit in this sandbox, no real payment provider qualification, no production transaction/deployment.
7. `0009_faulty_ulik.sql` filename is generated historical name; SQL and schema are valid at the observed database. Don't rename or edit applied migrations.

## Merge decision

**Recommendation:** ready to create Draft PR for owner review. The branch is not to be merged yet. Ask owner to review the M00 handover, especially unresolved M06. Only merge after explicit owner authorization and applicable repository checks. No production deploy.

## Final sign-off checklist

- [x] README and START-HERE point at M-roadmap/handover, old P auto-execution removed.
- [x] `MASTER-ROADMAP`, `TRANSITION-MAP`, `HANDOVER-STATE`, `TECHNICAL-READINESS`, `MERGE-READINESS` committed.
- [x] Fresh isolated PostgreSQL starts, all migrations apply, demo fixture is synthetic and persistent across app restart; secrets not in repo.
- [ ] Final `npm run typecheck`, `npm test`, `npm run build` and CI recorded at exact M00 candidate SHA.
- [x] Visual browser verification honestly reported or blocked.
- [ ] Push to current branch; create Draft PR to main and record PR URL/CI at PR head.
- [x] No merge/production/real financial activity; stop at M00 owner-approval gate.
