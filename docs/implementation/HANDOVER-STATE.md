# HANDOVER STATE — نقطة استئناف المشروع

**تاريخ الحالة:** 2026-11-29 (UTC) · **حالة M00:** Draft PR مفتوح للمراجعة؛ ينتظر اعتماد المالك قبل الدمج ولا يبدأ M01 تلقائياً.

## Git ومصدر الحقيقة

- المستودع: `aalmkhlafi77-sudo/Marketplace`.
- فرع التسليم: `arena/c0d47223-marketplace`.
- مرجع بداية المهمة الذي تحققنا منه: `f2bd9ec445f2a18f1f5f77c51b77f71263f62981` (تأكد عند الدخول).
- `origin/main` وقت الفحص: `a3e2643`; merge-base branch/main يساوي `a3e2643`; الفرع يحمل 20 commit بعده، ولا توجد تغييرات محلية حين الجرد.
- commits آخر P3: `febec43` fixes، `da17b92` exact idempotency recovery، `e3c1a52`/`f2bd9ec` evidence. CI نجاح على `da17b92` run `46192503606`، وعلى commit التوثيق `f2bd9ec` run `46192569308`.
- لم يكن هناك PR مفتوح لهذا الفرع عند الجرد. ينشأ Draft PR موجهاً إلى `main` بعد اكتمال M00 validation. لا force push ولا merge إلى main قبل اعتماد المالك.
- لا توجد فروع تنفيذ أخرى ظاهرة محلياً سوى `main` والفرع الحالي؛ لا حذف/إعادة كتابة لأي فرع.

## صورة الوحدات الحالية

- `REQUIREMENTS-TRACEABILITY.csv` يحافظ على **52/52 FEAT IDs**. أضيف حقلا الانتقال المستقلان `transition_stage`/`transition_class`؛ التصنيف الحالي: 12 `implemented_verified`، 19 `implemented_unverified`، 21 `not_implemented` (نتائج التنفيذ الموروثة، وليست نسبة اكتمال). حالات الانتقال السبعة موضحة في `TRANSITION-MAP.md`.

| المسؤولية | الموجود فعلياً | الحالة الانتقالية |
|---|---|---|
| Core / Identity | profile validation/read/founding lock، setup admin، sessions/cookies، auth/roles، audit، idempotency، errors/config | موجود backend/DB واختبارات؛ account/admin UI محدود. حافظ على مصادر الحقيقة الحالية. |
| Vendors | register vendor/store، lifecycle admin review/enable/hold/resume/disable، public store/cities، channel records | backend usable ومختبر؛ seller/admin console غير مكتمل. |
| Catalog | products/variants/categories tree/product images، upload validation، editorial+availability، list/filter/product detail | schema/API حقيقية؛ React browse/product/store basics؛ لا admin product editor، لا brands/attributes/measurement units، ولا complete simple/variable builder. |
| Storefront | Home/Browse/Product/Store/Card and inquiry deep links | skeleton connected to API; visual identity, comprehensive navigation and responsive review not proven. |
| Commerce (deferred) | order/quote/payment ops/reservations, multi-store split, proof and cancellation/expiry | API/backend + PostgreSQL tests; must remain unavailable in DirectContact; not buyer checkout UI. |
| Finance / Payments (deferred) | integer ledger/postings, payment attempts/operations, outbox/inbox | code/schema and tests; not production financial qualification; no real provider/settlement. |
| Customization / Messaging / Fulfillment | research documents only; no current domain engines | future stages only (M05/M07/M09). |
| Subscriptions | axes and design/rules in research; no package/period/renewal lifecycle schema/routes/UI | future M08; admin manual flow must not wait for electronic gateway. |

## DB والمigrations

- PostgreSQL + Drizzle schema: `src/db/schema.ts`; numbered SQL migrations `drizzle/0000`–`0009` + journal/snapshots.
- Migration `0009_faulty_ulik.sql` (its generated name is historical) extends inbox consumer identity, line-level store snapshot and reservations; already applied to the previous development DB. **Never edit an applied migration**; forward-only migrations only.
- Main entities currently: users/sessions/profile/audit; categories/cities/stores/products/variants/product_images; accounts/journals/postings/payment_operations/payment_attempts/outbox/inbox; orders/order_items/reservations/idempotency_keys.
- Absent at DB level: brand taxonomy, attributes/options, UOM, image variant association/store logo/cover, design/customization settings, conversation/messages/attachments, subscription plans/periods/entitlements. Assess at M02/M04/M05/M07/M08, don't pre-create tables in M00.
- Local PostgreSQL dirs `.pgdata*` are ignored. Test setup uses a real PostgreSQL 17.12 engine (embedded-postgres package). Never run reset/drop against a non-isolated DB.

## API/UI and working routes

- Route registrations are in `src/server/app.ts`, all under `/api`: setup/auth, profile, vendor/store, admin store/city/category, catalog vendor/public/search, ledger, checkout/payment, reservations.
- Browser app under `web/src`; API wrapper uses same-origin `/api`. Vite proxy is configured for local development. API coverage does not establish visual/layout acceptance.
- DirectContact checkout is rejected; inquiry route is read/list context rather than an order/payment side effect. Store purchase permission requires `selling_enabled`.

## التشغيل من checkout نظيف

Requirements: Node 22, npm, available loopback TCP ports 54329 and 4000 (or configured ports). `embedded-postgres` downloads its pinned npm package binaries via `npm ci`; no OS PostgreSQL/apt needed.

```bash
npm ci
npm run pg                 # terminal 1; embedded PG at 127.0.0.1:54329
npm run migrate            # terminal 2; migrate marketplace_dev
npm run dev                 # terminal 2; API :4000 + Vite :5173
```

Open `http://localhost:5173`. On an empty development DB the app shows first-admin setup. Create credentials yourself; no default admin password is shipped. Then create a founding profile only for an isolated new local DB. For the M03 demo use DirectContact + Catalog + Subscription, no shipping, no payment methods; this profile is immutable after founding. In current backend there is no complete admin dashboard: use tested API routes / UI pages where present. Once profile is founded, add city/category, register and approve/enable a synthetic vendor, create and publish a product, then verify it through Browse/Product/Store and the inquiry link. This uses persistent DB records, not frontend hardcoded samples.

For a single-origin built preview: `npm run build && npm start` (API serves `web/dist` if present) then open `http://localhost:4000`. Do not expose a real environment, production credentials, or user data.

## Seed/test data

- CI/integration fixtures are synthetic, created by `tests/support/fixtures.ts`, and reset only against the isolated `marketplace_test` harness.
- For interactive local demo use user-created admin/vendor credentials plus synthetic values (e.g. Riyadh, demo category, demo product) through setup/admin/vendor routes. Database retains them across app restarts. No fixed login is committed. Never point test fixture reset at dev/shared/production DB.
- `npm run seed:demo` موجود: credential-env-gated، يقبل loopback فقط، يرفض DB تم تأسيس users فيها، ولا يحذف بيانات. بيانات العرض synthetic ومستمرة في قاعدة محلية منفصلة؛ لا يشغّل على remote DB.

## Tests and constraints

- Most recent verified full local gate at inherited HEAD: typecheck 0; 127/127 tests / 15 files; Vite build passed. CI on exact tip successful. Detailed commands and labels in `TEST-EVIDENCE.md`.
- PostgreSQL test teardown prints benign `Connection terminated unexpectedly` after clean shutdown; vitest exit code is 0. No browser was exercised; G-02 still blocks visual evidence. Carpet Bazar live reference was not fetched due sandbox host allowlist.
- No real payment/refund/subscription/withdrawal, production deployment or main merge.

## M00 isolated demo run actually performed

تمت تهيئة `.pgdata-m00`/PostgreSQL 17.12 على `54331` ثم migration 0000–0009، وبناء DB جديدة لنمط DirectContact + Catalog + Subscription عبر `seed:demo`. بيانات حساب العرض (admin@example.test وseller@example.test) تجريبية في هذه القاعدة المعزولة فقط؛ كلمات المرور غير محفوظة في المستودع، ومذكورة للمستخدم في رسالة التسليم لا في الملفات. تم login لكل الدورين، طلب المنتج وصفحة SPA، ثم إيقاف التطبيق/قاعدة البيانات وإعادة التشغيل والتحقق من استمرار المنتج. ليست هناك معاينة متصفح مؤكدة من طرف الوكيل.

## Next handoff

1. Complete M00-only audit/docs, optionally ensure isolated runnable preview/seed, rerun one final full gate on candidate.
2. Commit/push only to this branch; create Draft PR to main. Do not merge. Record exact latest commit/CI and clean status.
3. Stop at M00 approval gate. **Next stage after explicit new engineering task:** M01 visual identity/storefront. No automatic M01 start.
