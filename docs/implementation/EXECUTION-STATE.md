# حالة التنفيذ — EXECUTION-STATE

**آخر تحديث:** 2026-11-28 — P3 ما زالت جارية؛ Codex round-3 fixes + regressions مكتملة، CI للـfix commit ناجح.

| الحقل | القيمة |
|---|---|
| الفرع | `arena/c0d47223-marketplace` |
| آخر قاعدة موثقة | `cc98b55` (P3 round-1 CI green؛ round-3 uncommitted) |
| مرحلة P0 | **منجزة** — Commit `240696a` (وثيقة 25 + DECISIONS + ADR-001 + traceability + evidence/gaps) |
| مرحلة P1 | **بوابة ناجحة** — Commit `2eae2ce` — typecheck صفر · 21/21 على PostgreSQL 17.12 حقيقي · build · restart persistence |
| مرحلة P2 | **بوابة ناجحة** — P2a `def963b` (money) · P2b `5a6ccb5` (تجار/متاجر) · P2c `9049f47` (كتالوج/كميات/صور/DEC-15) · P2d `5bb5e66` (تصفح/بحث/استفسار) + P2e (traceability/evidence هذا الـcommit) — typecheck صفر · **67/67** · build · smoke · persistence restart |
| مرحلة P3 | **جارية — round-3 code + DB tests complete locally**: ledger + outbox/inbox atomic-per-consumer + PaymentOperation/ProviderAttempt + multi-vendor checkout, buyer-scoped replay, selling eligibility, proof scope, late-success resolutions, reservations TTL/cancel/expiry. Local gate: typecheck0 · 127/127 · build OK; GitHub Actions run `46192503606` على fix `da17b92` ناجح. Remaining P3: refund/withdrawal/subscription, CatalogAvailability checkout, buyer UI, scheduled outbox worker. |

## ما تم (P1)

- `scripts/pg.mjs` + `embedded-postgres@17.12.0-beta.19`: خادم PostgreSQL حقيقي (بوابة التصميم) — apt محجوب فاستُبدل مصدر الحزم فقط (ADR-001). خدمتان: dev `:54329` (تشغيل مستمر) وtest `:54330` (يعمل ضمن vitest globalSetup).
- Migrations (drizzle-kit → `drizzle/0000_*.sql`) على `marketplace_dev` و`marketplace_test`.
- هوية: تسجيل عميل + دخول/خروج (جلسات server-side بكوكي `sid` مخزّن مجزّأً) + scrypt + أول مدير بإجراء setup آمن (بلا كلمة سر ثابتة) + تدقيق audit + Idempotency-Key helper.
- تأسيس `PlatformOperatingProfile` (المحاور الخمسة) مع: قواعد توافق v4 §5 (بما فيها **DEC-28 (أ)** المعتمد) + قفل دائم (PATCH → `PROFILE_LOCKED`، DB checks) + singleton.
- واجهة عربية RTL أولية: الرئيسية/الإعداد/الدخول/التسجيل/الحساب — تقرأ من API (بلا localStorage للأرصدة).
- CI: `.github/workflows/ci.yml` (typecheck+test+build) · `.env.example` بلا أسرار.
- تتبع: CFG-01/08 `implemented_verified`، CFG-02 `implemented_unverified`، وبقية الصفوف صادقة (`not_implemented`).

## بوابة P1 (الأدلة — TEST-EVIDENCE)

تسجيل/دخول/خروج ✓ · رفض عبور الصلاحيات (401/403) ✓ · تهيئة غير متوافقة مرفوضة (DEC-28 + matrix) ✓ · تشغيل من checkout نظيف: `npm ci`→`pg`→`migrate`→`start` + persistence بعد إعادة إنشاء التطبيق ✓ (اختبار restart).

## ما تم (P2)

- **P2a money:** `src/shared/money.ts` — وحدات صغرى صحيحة فقط (لا floats)، `applyBps` BigInt round-half-up محفوظ الإشارة، `largestRemainder` DEC-17 (أ) (يرفض total<0/متفارغ/سالب/مجموع صفري `WEIGHT_SUM_ZERO`، tie-break ثابت `order`، مجموعShares مطابق تماماً) + عملة التأسيس في الملف (migration 0001).
- **P2b تجّار:** حالات المتجر الست مع انتقالات صريحة (`registered→pending_review→approved→selling_enabled⇄on_hold→disabled`، DEC-16)، تسجيل تاجر ذرّي، مسارات vendor/admin/public، مدن عامة، `pg-errors.ts` (سلسلة أسباب Drizzle→pg لرموز القيود).
- **P2c كتالوج:** منتجات/متغيرات/صور (migration 0003+0004): editorial مستقل عن availability، أسعار int ≥0، قواعد وضع الكمية (`STOCK_REQUIRED` + `PROFILE_RULE`) مقابل الكتالوج (`STOCK_NOT_ALLOWED` +3 حالات)، نشر يتطلب متجراً ظاهراً (DEC-16)، SKU فريد، قفل مخزون المنشور (`STOCK_LOCKED`)، رفع صور بمحدودية MIME+توقيع+≤8MB+≤8/منتج بأسماء uuid عشوائية، وDEC-15: تعديل جرد أدمن بكمية+سبب+دليل (`STOCK_NEGATIVE`/`STOCK_NOT_TRACKED`) مع audit.
- **P2d تصفح:** `GET /api/products` بفلاتر q/category/city(أولوية مدينة المنتج ثم المتجر)/color/size/price/store/state متقاطعة AND + pagination صادق (limit≤50) + `GET /api/products/:slug` (متغيرات مطابقة + قنوات + inquiry context)، استفسار خارجي فقط (WA-01/02/04 — بلا أي كتابة تجارية، مُثبت بعدد audit)، واجهات: Browse (رابط مشارَك للحالة) + ProductPage + StorePage + ProductCard.
- **P2e توثيق:** traceability محدَّث لكل الـ52 FEAT (WA/LOC/UI/INV/CFG…) بتصنيفات صادقة + أدلة TEST-EVIDENCE + هذا الملف.

## بوابة P2 (الأدلة — TEST-EVIDENCE)

typecheck صفر · **67/67** على PostgreSQL 17.12 حقيقية · build ناجح · smoke على `:4000` (filters/404/SPA) · persistence بعد restart ✓ · لا تراجعات: DEC-16 في التصفح، DEC-15 بأثر audit، استفسار بلا آثار.

## الفشل الحالي / العوائق

(انظر GAPS — لا جديد: apt محجوب · لا متصفح G-02 · لا مزود دفع G-04 · doc 24 غائب)

## الخطوات التالية (تلقائية وفق work order 25)

1. تثبيت أثر الجولة الثالثة بعد مراجعة diff، commit على الفرع الحالي ثم push إلى `arena/c0d47223-marketplace`، ومراقبة GitHub Actions؛ لا merge ولا production.
2. مواصلة P3: checkout لوضع CatalogAvailability، واجهة سلة/طلب، تشغيل outbox worker مجدول مع at-least-once، ثم تنفيذ Refund/Withdraw/Subscriptions وفق القيود القائمة (Unknown لا يحرر أموالاً، قيود متوازنة، هوية/تفويض/تدقيق).
3. إكمال أدلة كل slice وtraceability قبل إغلاق بوابته، ثم الانتقال إلى P4–P6 حسب work order 25؛ لا إعلان اكتمال v1 قبل §12.
