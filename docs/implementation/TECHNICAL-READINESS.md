# TECHNICAL READINESS — historical product checkpoint

> هذا snapshot تاريخي قبل تحويل DB02–DB08، وليس وصف runtime الحالي. للـstack والأدلة الحالية راجع [`ADR-001-STACK.md`](ADR-001-STACK.md) و[`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md).

**هذا المستند يصف HEAD `f2bd9ec` وقت M00 فقط.** لا تستخدم ملاحظات PostgreSQL القديمة كتعليمات تشغيل حالية.

## تقييم حسب المرحلة

| المرحلة | الموجود | النواقص/التهيئة المستقبلية | المخاطر/القرار المطلوب |
|---|---|---|---|
| M01 الهوية/Storefront | React/Vite، RTL document, Home/Browse/Product/Store/Card، API client same-origin، CSS responsive أولي | لا شعار/هوية معتمدة، لا header/footer/navigation/page system/admin shell متكامل، لا visual browser gate ولا accessibility audit | لا تعتمد شعار/ألوان نهائية دون مالك. G-02 لا متصفح داخل البيئة الحالية. لا تستخدم أصل المرجع أو WoodMart. |
| M02 الكتالوج ولوحة Admin | `products`/`variants`/`categories` tree/`product_images`، vendor CRUD/publish/archive، upload validation، public list/detail/filter، category admin APIs | المنتجات تُنشأ حالياً من vendor API لا admin product UI؛ no brand, attribute/attribute values, units, product type/simple-variable abstraction, variant-image relation, image ordering edit/full gallery flows, store logo/cover, price-visibility policy, quick view. availability variants موجودة؛ DB stocks nullable by profile | schema extension تتطلب migration forward-only. لا تقلب vendor product owner الحالي بلا خطة وصلاحيات؛ افصل Admin management وseller ownership. عرّف price visibility and product model before M02. |
| M03 Direct Contact | `PlatformOperatingProfile` لديه `commerceMode`, `availabilityMode`, `revenueMode`, `shippingEnabled`, `paymentMethods`; founding validation rejects incompatible combinations; DirectContact checkout guard؛ `stores.contactChannels`; inquiry deep link carries context | current UI incomplete; phone call channel/link and customizable message templates/locale config not shown complete; current founding profile model has subscriptions as revenue axis but no subscription lifecycle | M03 recommended fresh install only with a compatible DirectContact profile. Existing profiles are locked; do not mutate/migrate them. Inquiry must never create order/reservation/commission/ledger event. |
| M04 Vendors | user/store one-to-one, contacts/city, review/enable/hold/resume/disable state machine + audit, vendor product ownership and scope | no store avatar/logo/cover, seller console/analytics/subscription view/support inbox | reuse `users`, `stores`, existing routes; extend with explicit migration and server auth checks. Don't add second vendor subsystem. |
| M05 Customization | historical research 08/09 and 17v4 recommendations; React component boundaries | no persistence schema, token/theme model, template/component registry, preview/publish/version/audit UI | choose minimal typed schema and trust boundaries only in M05 design. Never allow customization to mutate commerce rules/price/security. No visual editor in M00. |
| M06 Operation mode/cart policy | immutable founding profile & checks, no update endpoint except explicit `PROFILE_LOCKED`; server rejects checkout in DirectContact | new request suggests admin can enable/disable functions and introduces DirectContact + e-commerce over time; existing profile axes decide founding identity and don't support runtime transition | **Owner decision required.** Options to analyze later: (A) profile remains immutable; create new platform per mode; (B) split immutable founding identity from operational intake/availability switch, with terminal gates and handling of all in-flight operations; (C) permit controlled transition with explicit migration/reconciliation. No option selected. Define active/new operation gate separately from mode, preserve historical profile and obligations. No feature-flag framework added now. |
| M07 Messaging | Identity/store/product IDs and contact channels can serve references | no conversations, members, messages, read cursor, uploads, block/report, retention, realtime/notification mechanism | design independently of order/payment; privacy, abuse, retention, attachment scanning, notification transport and scope decisions required. |
| M08 Subscriptions | `revenueMode` can be `subscription`; research 21/17v4 contains invariants; store status exists | no plan/feature/entitlement/term/trial/grace/invoice/manual grant/renewal schema or routes/UI | Manual admin grants can precede gateway, but still need owner-set prices, trial/grace lengths, package limits, expiration and audit policies. Avoid mixing seller subscription charge with customer order/commission. |
| M09 Deferred engines | orders/reservations/payment operations/provider attempts/ledger/journals/postings/outbox/inbox and PostgreSQL tests exist; exact round-3 multi-vendor/proof/replay/late-payment safeguards | refund caps/allocation/withdrawal holds/settlement/reconciliation/shipping, CatalogAvailability order flow, full customer checkout UI, scheduled worker and provider integration absent | preserve as deferred code. No public activation or claims of production qualification. Existing database constraints/proof/Unknown semantics are binding. |

## Model distinctions (M06)

These concepts are not interchangeable and need explicit state/owner/time semantics before M06 implementation:

1. **Founding identity:** immutable `commerceMode`, `availabilityMode`, `revenueMode`, currency and founding constraints. Historical records inherit it; this is not a toggle.
2. **Capability configuration:** whether a route/UI exists in a release; capability availability must be server-enforced, not merely hidden in React.
3. **Operational intake stop:** close new orders/messages/subscription purchases without rewriting historical mode or accepted obligations. Must specify effect on quotes/reservations/unknown payments and reopening.
4. **Existing commitments:** orders, payment operations, reservations, subscription terms and messages; never silently cancel, release, refund, recalculate or change their snapshots due to a toggle.
5. **Mode/revenue conversion:** DirectContact ↔ Orders or Subscription ↔ Commission is a product/business migration, not a flag. Requires explicit owner approval, reconciliation, data-preservation plan and transition tests.

The new roadmap asks for future control over operating mode but explicitly warns about the lock. This M00 records the incompatibility and leaves the normative design undecided; it does not override `DECISIONS.md` or the DB/application lock.

## DB readiness inventory

**Implemented now:** identity/session; profile; vendors/stores/cities/contact channels; categories hierarchy; products and variants; price in minor units; availability enum; image metadata and stored uploads; inventory counts when Quantity mode; orders/order_items with per-line store snapshot; reservations; ledger/account/postings; payment ops/attempts; outbox/inbox; audit/idempotency.

**Future schema gap, not created in M00:** brands + logos, attribute definitions/options and variant values, UOM dictionary, normalized product type and variable-attribute relation, image-to-variant join/gallery management metadata, vendor logo/cover, store theme/content settings, contact message templates, conversation/member/message/read/attachment/block/report, subscription plan/term/entitlements/admin grants, operation intake state if approved by M06.

## Current cross-module boundaries

Current monolith registration is central (`src/server/app.ts`) and current modules: `core`, `catalog`, `commerce`, `finance`, `vendors`; shared HTTP/session/DB utilities under `src/server`, helpers under `src/shared`, browser pages in `web/src`. This is a valid starting point; future responsibility map in the request is planning vocabulary, not a mandate to make empty directories or rename current imports.

Preferred future dependency direction: Identity/Core → Catalog/Vendors/Media; Storefront/Contact consumes public Catalog/Vendor contracts; Admin and seller UI call respective APIs; Customization supplies presentation data only; Messaging references identity/store/product but not orders; Subscriptions references vendor/store with separate finance boundary; Commerce/Inventory/Payments/Fulfillment/Finance remain separable domain boundaries. Avoid circular imports; no cross-domain direct write from UI.

## Readiness and evidence caveats

- React/API smoke and DB integration tests exist; they are not full responsive/browser E2E.
- API CRUD does not demonstrate admin panel completeness or buyer/seller UX.
- Existing fixed profile is immutable; startup/seed examples must use a dedicated local database only.
- `drizzle/0000..0009` history is forward-only; migration 0009 has been applied in the dev environment used for P3. Never edit it.
- No real provider keys, production DB, paid hosting, or production data are required/available for M00.
