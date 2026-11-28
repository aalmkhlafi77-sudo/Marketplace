# حالة التنفيذ — EXECUTION-STATE

**آخر تحديث:** 2026-11-28 — بوابة P2 **ناجحة** (بدء P3).

| الحقل | القيمة |
|---|---|
| الفرع | `arena/c0d47223-marketplace` |
| HEAD قبل التكليف | `f79538f5bc150037fd6e49c2aee22fda6f45fada` |
| مرحلة P0 | **منجزة** — Commit `240696a` (وثيقة 25 + DECISIONS + ADR-001 + traceability + evidence/gaps) |
| مرحلة P1 | **بوابة ناجحة** — Commit `2eae2ce` — typecheck صفر · 21/21 على PostgreSQL 17.12 حقيقي · build · restart persistence |
| مرحلة P2 | **بوابة ناجحة** — P2a `def963b` (money) · P2b `5a6ccb5` (تجار/متاجر) · P2c `9049f47` (كتالوج/كميات/صور/DEC-15) · P2d `5bb5e66` (تصفح/بحث/استفسار) + P2e (traceability/evidence هذا الـcommit) — typecheck صفر · **67/67** · build · smoke · persistence restart |
| مرحلة P3 | **جارية — نُجز منها:** ledger دقيق + outbox بlease/inbox + PaymentOperation/ProviderAttempt + **رحلة Checkout الكاملة** (quote→حجز→confirm→دفتر→حصص معزولة) — بوابة113/113 · بقي: refund/withdrawal/subscription · checkout وضع Catalog · واجهات سلة · جدولة العامل |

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

## المهمة التالية (P3)

1. **Money + الدفتر مع أول تحصيل**: Journal×Posting×Account، أرصدة بوحدات صغرى، قيود متوازنة، بوابة PostgreSQL لمسارات الأموال.
2. **PaymentAttempt + ProviderAttempt** بمعزل صحيح، at-least-once outbox/inbox مع dedupe، لا إفراج على Unknown/timeout.
3. **Checkout لوضع Orders**: حجز/تأكيد/تحرير (FEAT-INV-03) — الحجز لا يستهلك الكمية المحجوزة، والأرشفة/تعديل المنتج لا يصفّران `stockReserved` (guards مُختبَرة في p2c-inventory-concurrency).
4. **إثبات restock مرتبط بالأصل**: عند وجود جداول الطلبات، يُربط restock (DEC-15) بكمية بيعت فعلياً مع سقف إعادة، وتُضاف فحوص «جداول التجارة فارغة/متوقعة» إلى اختبارات الاستفسار (audit-count وحده لا يكفي — مُوثَّق في TEST-EVIDENCE).
5. **الاشتراكات والرسوم** (مسار subscription والعمولة المحسوبة) + **السحب** باختبارات العزل/التكرار على PostgreSQL الحقيقي.
6. واجهات P3 (سلة/طلب/دفع يدوي PlatformAdmin) + ADR-003 (التقريب largest-remainder في مسارات الأموال) + إصلاح سطر إصدار ADR-001 (17.12.0-beta.19).
