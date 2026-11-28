# حالة التنفيذ — EXECUTION-STATE

**آخر تحديث:** 2026-11-28 — بوابة P1 **ناجحة** (بدء P2).

| الحقل | القيمة |
|---|---|
| الفرع | `arena/c0d47223-marketplace` |
| HEAD قبل التكليف | `f79538f5bc150037fd6e49c2aee22fda6f45fada` |
| مرحلة P0 | **منجزة** — Commit `240696a` (وثيقة 25 + DECISIONS + ADR-001 + traceability + evidence/gaps) |
| مرحلة P1 | **بوابة ناجحة** — typecheck صفر · 21/21 اختباراً على PostgreSQL 17.12 حقيقي · build ناجح · رؤوس: identity/sessions/roles/founding-profile lock/audit/idempotency |
| المرحلة الحالية | **P2 — تجار وكتالوج وواجهة مبكرة** |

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

## الفشل الحالي / العوائق

(انظر GAPS — لا جديد: apt محجوب · لا متصفح · لا مزود دفع · doc 24 غائب)

## المهمة التالية (P2)

1. تسجيل تاجر + ملف متجر + مراجعة أهليته/تمكينه/تعليقه (DEC-16 (أ) المعتمد).
2. Money primitives قبل تخزين أي سعر.
3. منتجات/متغيرات/صور/أسعار/تصنيفات/مدينة/سمات لون-مقاس + ملكية وحالات تحرير.
4. وضعي التوفر (QuantityTracked/Catalog) بالسلوك الثلاثي.
5. تصفح/منتج/متجر/بحث/فلاتر + رابط استفسار صحيح بلا أثر تجاري (WA-01/02).
