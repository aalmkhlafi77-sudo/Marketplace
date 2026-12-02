# LOC-01 — Cities and locations

## Scope and dependency

Branch `feature/loc-01-city-management` starts at M07 scroll fix `1f7d5f2873ff6719704303b99a574d6a31d9a6f9`. PR #4 was subsequently merged into `main` at `0e58f8b`; its tree matches the original fix head, and LOC-01 was fast-forwarded to that current main before delivery. No merge or production deployment is authorized by this change. `main` has an externally configured automatic Hostinger deployment.

## Inventory and implementation

The existing `cities` table already provides nullable foreign keys to stores/products, and public catalog discovery already resolves `products.city_id ?? stores.city_id`. Those tables, links, public city presentation and effective-city filters are retained.

- Independent admin **المدن والمواقع** page: normalized unique names, unique slugs, search, status filter, configurable ordering and sorting, linked-store/effective-product counts, create/edit/activate/deactivate, guarded deletion.
- Explicit, repeatable Saudi starter-list action adds missing cities without replacing any existing name, position or inactive state. Options are served from the database.
- Searchable city selector in vendor registration, seller store/product editing and admin vendor editing. A saved inactive city remains visible; new options include active cities only. Lookup failures retain the stored ID and provide retry.
- Transactional validation on vendor/admin store and product writes rejects unknown/new inactive assignments. Existing inactive links can be retained or cleared. Deletion locks the city and rejects both store and direct-product links; assignment writers lock the city, preventing silent FK `SET NULL` data loss during races.
- Concurrent starter-list deadlocks retry the complete rolled-back transaction, including its audit entry, at most twice.

## Migration 0006: impact, preflight and recovery

`0006_city_management.sql` adds `is_active` (true for existing cities) and a stored generated `normalized_name`, with a database unique constraint. Normalization collapses whitespace, trims it and lowercases the name; the existing database collation also controls equivalent spellings. Legacy IDs, names, slugs, positions, timestamps and foreign keys are unchanged. No migration 0000–0005 was edited. No parallel location table is introduced.

The migration is one ALTER statement to avoid leaving added columns behind if uniqueness fails. Before an approved deployment, run `scripts/preflight-city-management.ts` read-only against the approved target, then review any duplicate/blank/oversized names separately. The script reports counts only and never repairs data. Do not retry a failed production DDL without inspecting the ledger and actual schema.

Local MariaDB 10.11.20 drills verified that legacy row counts and SHA-256 data fingerprints remain unchanged after upgrade. A second database with colliding legacy normalized names rejected the ALTER with `ER_DUP_ENTRY`, retained the original five columns and preserved both rows. Repeated official migration runs against the isolated test database succeed without reapplying the ledger entry. This does not substitute for the final 10.5/10.11/11.8 acceptance matrix.

Deployment order is schema preflight, approved verified backup, independently approved migration, then application code. Application code selects the new columns and must not be deployed before 0006. Production backup currency and production preflight have not been verified in this task. No production access has occurred.

Rollback: retain the additive columns when reverting application code; old code can ignore them. Export any newly created city records before a separately approved schema rollback. Never drop the unique/generated columns automatically or delete cities to make a migration pass. Keep automatic deployment from `main` blocked until an approved migration/deployment window is coordinated.

## Verification status

- Existing programmatic suite: 198/198 passed on the fresh isolated MariaDB 10.11 database after migration.
- New LOC integration tests: 7/7 passed after the final transaction-lock changes, including DB-level duplicate enforcement, inherited product city/counts, inactive history, rejected writes without partial updates, assignment/deletion race, concurrent repeatable initialization and restart persistence.
- Actual Chromium acceptance: admin navigation and city creation, searchable vendor registration, inactive saved-city retention and linked-city deletion protection passed. Real captures were produced at all seven requested dimensions. Desktop and mobile captures were opened for visual inspection; no document horizontal overflow or JavaScript errors occurred in this flow.
- TypeScript passed after the new tests were added. The complete browser run executed 29 cases: 28 passed; UI04 at 1024px hit its unchanged 10-second navigation/networkidle deadline. An isolated repeat also hit the deadline on a different navigation; a diagnostic repeat passed the unchanged acceptance assertions. The diagnostic-only changes were removed. No layout assertion or LOC case failed. Root cause of this intermittent navigation deadline remains unconfirmed and is tracked for QA-01; the full final suite must pass before readiness is claimed.

Two synthetic-fixture screenshots are included below. Remaining captures, local test credentials, databases and uploaded fixture media remain outside the repository under the local LOC support directory. No production data was used.



![Desktop city management](evidence/loc-01/cities-desktop.png)

![Mobile city management with independent table scrolling](evidence/loc-01/cities-mobile.png)
