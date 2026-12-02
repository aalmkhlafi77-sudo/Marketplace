# M07 — Messaging architecture and contracts

**Baseline:** Arena work branch `arena/c0d47223-marketplace`, fast-forwarded to `7ec187fd610fadb7c5f925a47eff574c29295ef8` from `origin/main` and pushed without force. No INT-01/02/03 changes were replayed; the exact accepted main tree is the baseline.

**Stage:** M07-A architecture contract. This document is implementation guidance for the scoped M07 task; it does not authorize production migrations, merge, deployment, external messaging, or financial flows.

## 1. Reused platform components

- Existing `users`, `sessions`, `stores`, `products`, and `variants` remain the identity, authentication, ownership, store lifecycle, and catalog source of truth. Disabled users are rejected by `resolveSession`; endpoint authorization still checks role, membership, and current store status.
- Fastify hooks, `requireRole`, `AppError`, Drizzle/MySQL helpers, `audit_log`, multipart support, Arabic React/Vite routing, existing admin/seller shells, product/store pages, and existing design tokens are reused.
- `inquiry_events` remains only the aggregate record of starting an external contact. Internal conversations use their own tables and APIs.
- `outbox_events` is not repurposed. Durable in-app notifications are inserted in the same MariaDB transaction as each message, so no resident worker or external delivery claim is needed.
- Existing orders, reservations, checkout, ledger, payments, subscriptions, and commission code are outside the messaging write path. Messaging creates none of those records.

## 2. Logical data model (forward-only MySQL migration 0005)

All entity identifiers are UUID strings. Database timestamps are server defaults (`CURRENT_TIMESTAMP(3)`); message order is the monotonically allocated per-thread `sequence_no`, not client time. Drizzle's generated DDL omits existing database table options, so migration 0005 explicitly sets every new table to `ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci`, matching the established schema and preserving FK compatibility.

| Table | Purpose and principal constraints |
|---|---|
| `message_threads` | `customer_vendor` or `vendor_admin`; required `store_id`; optional product/variant with title/SKU snapshots; non-null SHA-256 `thread_key` unique across rows; `last_sequence`, status, server timestamps. Stable keys use an explicit `store` context token when product is absent—never nullable columns in a uniqueness key. |
| `message_participants` | Composite `(thread_id,user_id)` primary key; participant role snapshot; per-user `last_read_sequence`/`last_read_at`; user/store/thread indexes. The exact users on a private thread are the customer and owning vendor. Support threads are scoped to their vendor store and participating platform admins. |
| `message_entries` | UUID, thread, positive `sequence_no`, sender FK, text body, unique client idempotency key per `(thread,sender,key)`, request hash, DB-created timestamp; unique `(thread,sequence_no)`. A thread row lock allocates sequence and prevents concurrent collisions. |
| `message_attachments` | UUID, owning thread/uploader, optional message entry, random opaque storage key, validated MIME/size/SHA-256 and sanitized display name. No public URL or physical path is exposed; expiration is unset pending the owner-approved retention policy. |
| `message_notifications` | Durable per-recipient in-app notification with thread/message reference, creation/read timestamps; unique `(recipient,message)` prevents duplicate notifications. |
| `message_reports` | Thread, reporter, bounded reason, status and reviewer/action timestamps; one report per reporter/thread prevents duplicate open-report spam. Administrative review is audited. |
| `message_blocks` | Thread-scoped directional block `(thread, blocker, blocked)` with a unique key; history remains intact. Unblock is allowed only to the blocker. |
| `message_rate_limits` | Database-backed fixed-window counters keyed by `(actor, action, window_start)`; atomic upsert works across app instances and restarts. No process-local limiter is authoritative. |

FKs retain message history: user/store/message ownership uses restrictive deletion behavior; optional product/variant context may be nulled while title/SKU snapshots remain. Account/store disablement does not delete a thread. There is no automatic conversation/message deletion or unapproved retention job.

## 3. Thread identity, participants, and access matrix

A canonical thread key is SHA-256 over a versioned tuple, with components separated unambiguously:

- Customer/vendor: `v1|customer_vendor|customer:<user UUID>|store:<store UUID>|context:<product UUID or literal store>`.
- Vendor/admin support: `v1|vendor_admin|store:<store UUID>`.

The unique, non-null key is inserted atomically; a concurrent duplicate create reads and returns the existing row. Product-context threads are intentionally separate per customer/store/product so each retains the selected product and variant; a store-origin conversation uses the literal `store` context. Product and optional variant are checked together against the requested store before insert.

| Actor | Customer/vendor thread | Vendor/admin thread | Reported private thread |
|---|---|---|---|
| Customer | Only own participant rows and messages; may initiate only for an eligible store/product and may reply while unblocked | Denied | Reporter may read own report status only; no moderator view |
| Owning vendor | Only threads whose `store_id` is its own and where the user is a participant; may reply while unblocked and account active | Own store's support thread; may read/reply | May see report status for own filed report; cannot gain moderator scope |
| Other vendor/customer | 404 for thread, messages, attachment and guessed IDs; no participant metadata leaked | 404 unless it owns that store and is an explicit participant | 404 |
| Platform admin | No general list/read access. No private thread appears in support inbox. | Explicit support inbox across support-type threads only; actions audited | Separate report-review route reads only the specifically reported thread while a report is reviewable; each view/action audited. No unrestricted private-thread search/list. |

Disabled users fail session resolution. Disabled stores cannot start new customer/vendor threads; existing history remains readable to participants, and sends are denied while disabled. `on_hold` store messaging remains available because this is communication, not a sale; no order, reservation, or purchase is implied. Message content is plain text only and rendered as text, never HTML.

## 4. HTTP contracts

Every endpoint is under `/api/messages`; cookies and the existing CSRF/origin guard apply. Unauthorized private-resource lookups return 404 after authentication where needed to avoid existence disclosure.

- `POST /threads` `{kind:'customer_vendor', storeId, productId?, variantId?}` creates/returns a thread; vendor support `{kind:'vendor_admin'}` is inferred from authenticated vendor's own store, never a client-supplied owner. Stable unique key gives concurrent dedupe.
- `GET /threads?kind=&q=&cursor=&limit=` returns only authorized threads, last entry/sequence/time, context snapshot and unread count. Search is bounded and scoped.
- `GET /threads/:id` and `GET /threads/:id/messages?afterSequence=&beforeSequence=&limit=` enforce membership/support scope. Polling uses `afterSequence` and only returns later entries.
- `POST /threads/:id/messages` `{body, attachmentIds?}` requires `Idempotency-Key`; duplicate same key+hash returns the persisted message, key reuse with different payload returns 409. Server locks thread, allocates sequence, stores entry, links owned uploads, updates thread and inserts recipient notifications in one transaction.
- `POST /threads/:id/read` advances only the current participant's read sequence to a server-validated maximum no greater than the latest persisted sequence. It never accepts another user's ID. `POST /admin/reports/:id/read` is separately scoped to an open report, grants only that audited review cursor, and cannot be used to read an unreported thread.
- `GET /unread-count` and `GET /notifications` query persistent participant/read and notification state.
- `POST /threads/:id/attachments` stores a validated private upload only when `CHAT_PRIVATE_ROOT` is explicitly configured, is outside `UPLOAD_ROOT` and the served web root, and is usable. Otherwise returns 503 and creates no file/record.
- `GET /attachments/:id` authorizes the authenticated participant (or the explicitly audited report-review scope) before streaming; path is resolved from a generated opaque key and checked to remain under the private root.
- `POST /threads/:id/report` accepts a bounded category/reason and creates one report per reporter/thread; repeat returns the existing report or 409 without duplicate.
- `POST /threads/:id/block` blocks the other human participant for that thread; any active directional block prevents either side from sending until the blocker unblocks. `DELETE /threads/:id/block` removes only the caller's block.
- Admin-only support list/detail/reply and report review are separate narrowly scoped endpoints; all report views/decisions and support actions are recorded in `audit_log`.

Mutating rate limits are DB-backed and initially conservative: thread creation 10/user/hour, messages 30/user/minute, attachment uploads 10/user/hour, reports 5/user/hour. Limits are server-enforced and return 429; values are configuration decisions to revisit with real usage, not an external service dependency.

## 5. Private attachment storage

Allowed signatures only: JPEG, PNG, WebP, PDF; 5 MiB maximum per file (multipart cap plus explicit byte check). MIME is selected from the bytes, not trusted from extension/header. Files use random UUID names, restrictive permissions, and non-executable storage. User filenames are display metadata after normalization; no supplied path is ever concatenated into a filesystem path. Downloads set a safe content type and attachment disposition with `nosniff` and no public cache.

`CHAT_PRIVATE_ROOT` is opt-in and must resolve outside both `UPLOAD_ROOT` (public `/uploads/`) and the SPA static root. A path being private locally does not prove Hostinger persistence; the deployment operator must provision/verify a persistent private directory before enabling uploads. No public `/uploads` route serves these files. Uploads are stored without an expiry marker, and M07 does not automatically delete linked or unlinked attachments. Storage cleanup and retention remain disabled until the owner approves a policy; no resident worker is assumed.

## 6. Notifications and polling

Each committed message inserts the recipient notification(s) in the same database transaction. Database state—not an in-process queue—is authoritative across restart/offline periods. `last_sequence` and participant `last_read_sequence` provide read/unread state; notifications have their own `read_at` for inbox presentation. There is no assertion that an external email, push, or instant transport was delivered.

Client polling is REST delta polling: inbox and notifications refresh every 5 seconds while visible (18 seconds while hidden); an active transcript requests only later `afterSequence` values every 2.5 seconds (14 seconds while hidden), backs off exponentially up to 60 seconds after errors, and resumes on visibility/online. Route changes cancel the prior timer. A sequence cursor and message IDs prevent duplicates. Failed sends retain the payload and idempotency key for explicit retry.

## 7. UI integration and compatibility

Use existing Marketplace route shells and design tokens, RTL and semantic controls. Add `/messages` for customer/vendor inboxes and `/admin/messages` for the restricted support/report console; customer links preserve the requested route/context through login. Product and store actions retain selected product/variant context and remain separate from WhatsApp/phone/email actions. Seller support is a dedicated vendor action, not merged into public contacts. Admin navigation is added to the current AdminShell; no second application shell is introduced.

Desktop uses a conversation list plus active transcript/composer; mobile stacks the inbox and transcript with a scrollable list, labeled message controls, and a visible safety disclosure. Uses existing responsive CSS and safe native textarea behavior; visual acceptance is still required at 360, 390, 768, 1024, 1440, and 1920 px. Respect keyboard focus, labels, live announcements, and contrast.

## 8. Decisions explicitly left open for the owner

- Legal retention/deletion period, export/access-request policy, and message/report retention after account closure are not inferred. M07 keeps history and implements no automatic deletion; obtain an explicit policy before production retention claims or scheduled cleanup are approved.
- Whether a support administrator may resolve/export a reported private thread after report closure, and for how long, requires an owner decision. The first implementation grants report-scoped access only while review is open and audits every read/action; it does not create broad admin access.
- Hostinger's actual writable persistent path and its backup/retention guarantees must be confirmed in the target account before enabling private attachments. `CHAT_PRIVATE_ROOT` remains unset by default.
- Unsent uploads remain on private storage until an owner-approved cleanup/retention rule exists. Storage-capacity monitoring and abandoned-upload cleanup are therefore explicit operational prerequisites, not silently assumed behavior.
- Rate-limit values, report reason taxonomy and any moderation SLA may be tuned only with owner approval; defaults above are protective technical ceilings, not a business commitment.
- No end-to-end encryption is claimed. Server operators with database/filesystem access can technically access plaintext messages/attachments.

## 9. Acceptance gates

1. M07-B: isolated MariaDB migration from 0000–0004 to 0005, repeat-safety, constraints, duplicate-thread concurrency, message idempotency, sequence/read state, persistence across app restart, and authorization integration tests. Do not connect production or alter prior migration files.
2. M07-C: actual customer/vendor/support browser journeys, inbox navigation, durable unread state, polling/resume/offline retry without duplicates, and six viewport widths.
3. M07-D: attachment signature/size/traversal/private-path/authorization tests, reports/blocks/rates/audit tests; fail closed when private root is unavailable.
4. M07-E: MariaDB 10.5 and 10.11 CI, full existing tests including INT-01/02/03 and M04, browser flows, migration upgrade/data-preservation evidence, restart persistence, and final limitations. No merge or deploy without owner approval.
