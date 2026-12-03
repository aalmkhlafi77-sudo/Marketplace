# سجل نقل ملفات M08

يمثل TRANSFER نقل فرق المصدر، وADAPT تكييفه أو إضافة دليل محلي، وMERGE دمجه مع الملف التشغيلي، وEXCLUDE استبعاده من الفرع، وREVIEW تحققاً تشغيلياً منفصلاً. يضم السجل فروق نسختي Studio، وفروقهما عن الأساس التشغيلي، وإضافات التكامل.

| الملف | القرار | السبب |
|---|---|---|
| `.env.example` | ADAPT | إضافة مفاتيح التخزين والمجدول على قالب Marketplace، مع تعطيل المجدول في القالب. |
| `.github/workflows/ci.yml` | ADAPT | إضافة بيئة التخزين الخاصة وفصل قاعدة اختبار الترقية عن التثبيت الجديد. |
| `README.md` | ADAPT | تحديث التعريف ومراجع الجاهزية. |
| `docs/implementation/M08-CHANGESET.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-CODEX-HANDOFF.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-CONCURRENCY-11-8-FIX.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-IMPLEMENTATION.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-R1-CORRECTION-REPORT.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-R2-CLOSURE-REPORT.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-R3-FINAL-REPORT.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-R4-TEST-FIX.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-R6-BROWSER-FIX.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-R6.1-ENV-RESTORATION.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-R7-AUTH-DIAGNOSTICS.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/M08-TEST-REPORT.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/STUDIO-M08-BASELINE.md` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/evidence/m08-r2/admin-plans-1440.png` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/evidence/m08-r2/admin-reports-1280.png` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/evidence/m08-r2/admin-subscriptions-390.png` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/evidence/m08-r2/public-plans-1440.png` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/evidence/m08-r2/public-plans-768.png` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/evidence/m08-r2/seller-subscription-360.png` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/evidence/m08-r2/seller-subscription-390.png` | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. |
| `docs/implementation/m08-integration/01-SOURCE-COMPARISON.md` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/02-TRANSFER-MANIFEST.md` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/03-DATABASE-INTEGRITY.md` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/04-ACCEPTANCE-MATRIX.md` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/05-VISUAL-QA.md` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/06-SECURITY-REVIEW.md` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/07-HOSTINGER-DEPLOYMENT-PLAN.md` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/08-PENDING-BUSINESS-POLICIES.md` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/09-FINAL-INTEGRATION-REPORT.md` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/evidence/m08-review-0.jpg` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `docs/implementation/m08-integration/evidence/m08-review-1.jpg` | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. |
| `drizzle/mysql/0008_m08_subscriptions.sql` | TRANSFER | مخطط 0008 وتسجيله. |
| `drizzle/mysql/meta/0008_snapshot.json` | TRANSFER | مخطط 0008 وتسجيله. |
| `drizzle/mysql/meta/_journal.json` | MERGE | إلحاق 0008 بسجل الترحيلات المعتمد. |
| `metadata.json` | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. |
| `package.json` | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. |
| `public/assets/aistudio/image_445054b5.png` | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. |
| `public/assets/aistudio/image_66809239.png` | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. |
| `public/assets/aistudio/image_ae4ffd6c.png` | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. |
| `public/assets/aistudio/image_bddc8d31.png` | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. |
| `public/assets/aistudio/image_d7a59824.png` | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. |
| `public/assets/aistudio/image_d9421ed3.png` | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. |
| `public/assets/aistudio/image_dc79ad90.png` | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. |
| `public/assets/aistudio/image_f13bbc88.png` | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. |
| `scripts/check-mysql-schema.ts` | ADAPT | فرض أعداد جداول وعلاقات وقيود M08. |
| `scripts/test-m04-upgrade.ts` | ADAPT | إضافة تجربة 0007 وبصمات البيانات والصورة وسجل الترحيل. |
| `src/db/schema.mysql.ts` | TRANSFER | مخطط 0008 وتسجيله. |
| `src/modules/catalog/routes/admin-product-reviews.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/catalog/routes/admin-products.ts` | ADAPT | ربط الإنشاء والنقل وإعادة التنشيط بحصة المتجر. |
| `src/modules/catalog/routes/browse.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/catalog/routes/public-catalog.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/catalog/routes/vendor-product-actions.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/catalog/routes/vendor-products.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/commerce/routes/checkout.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/messaging/routes.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/messaging/system-messages.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/subscriptions/constants.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/subscriptions/lifecycle.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/subscriptions/notifications.ts` | ADAPT | تسجيل محاولة الفشل بمفتاحها الأصلي وإعادة إرسال ذرية. |
| `src/modules/subscriptions/payments.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/subscriptions/policies.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/subscriptions/private-docs.ts` | ADAPT | استخدام مسارات الإنتاج الخاصة وحماية الفصل عن الويب والمراسلات. |
| `src/modules/subscriptions/requests.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/subscriptions/routes/admin.ts` | ADAPT | استرداد إشعار M07 فاشل بصلاحية الإدارة. |
| `src/modules/subscriptions/routes/public.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/subscriptions/routes/vendor.ts` | ADAPT | التحقق من نوع الوثيقة وحفظها وتنزيلها كمرفق. |
| `src/modules/subscriptions/scheduler.ts` | ADAPT | تقليل محتوى أخطاء السجل والمحافظة على قفل MariaDB. |
| `src/modules/subscriptions/serializers.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/subscriptions/settings.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/vendors/routes/admin-stores.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/vendors/routes/inquiries.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/vendors/routes/public-stores.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/vendors/routes/vendor-media.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/modules/vendors/routes/vendor.ts` | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. |
| `src/server/app.ts` | ADAPT | تسجيل مسارات M08 مع الإبقاء على اتصال Marketplace وقفل MariaDB. |
| `src/server/config.ts` | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. |
| `src/server/db-native.ts` | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. |
| `src/server/db.ts` | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. |
| `src/server/main.ts` | ADAPT | ربط المجدول بدورة الخادم الفعلي. |
| `src/server/studio-preview-db.ts` | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. |
| `tests/browser/m08-subscriptions.browser.test.ts` | ADAPT | إضافة مصفوفة Chromium الفعلية للمقاسات الخمسة. |
| `tests/integration/m08-subscriptions.test.ts` | ADAPT | توسيع أدلة الانتهاء والصور واستمرار البيانات واستعادة التنبيهات والوثائق والحصة. |
| `tests/support/fixtures.ts` | TRANSFER | تغطية اختبار M08 أو تجهيز حالة الاختبار. |
| `tests/support/harness.ts` | TRANSFER | تغطية اختبار M08 أو تجهيز حالة الاختبار. |
| `tests/unit/m08-concurrency.test.ts` | ADAPT | محاكاة ترتيب أقفال التنبيه في اختبار ER_CHECKREAD. |
| `tests/unit/m08-subscriptions.test.ts` | ADAPT | تغطية تحقق فصل مساري الوثائق والمراسلات والإبقاء على اختبارات السياسات والمجدول. |
| `web/src/App.tsx` | MERGE | دمج توجيه M08 ومنع نتائج فحص قديمة للجلسة من استبدال جلسة أحدث. |
| `web/src/components/AdminShell.tsx` | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. |
| `web/src/components/PlanVisuals.tsx` | ADAPT | إتاحة التمرير من لوحة المفاتيح في مقارنة الباقات. |
| `web/src/components/SiteFooter.tsx` | ADAPT | إتاحة الانتقال إلى الباقات من التذييل العام. |
| `web/src/lib/subscriptions.ts` | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. |
| `web/src/lib/vendor-product-model.ts` | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. |
| `web/src/pages/AdminSubscriptions.tsx` | ADAPT | إظهار التنبيهات الفاشلة وإعادة الإرسال من تبويب الإدارة. |
| `web/src/pages/PublicPlans.tsx` | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. |
| `web/src/pages/SellerDashboard.tsx` | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. |
| `web/src/pages/SellerProductEditor.tsx` | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. |
| `web/src/pages/SellerProducts.tsx` | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. |
| `web/src/pages/SellerSubscription.tsx` | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. |
| `web/src/pages/VendorRegister.tsx` | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. |
| `web/src/styles.css` | ADAPT | تهيئة كثافة لوحة المؤشرات والتركيز على المقاسات الصغيرة. |
| ملفات البيئة المحلية وSQL الاحتياطي والوسائط الإنتاجية واعتمادات الدخول | EXCLUDE | ليست ضمن حزمة Git. |
| جذور التخزين ومفتاح تشغيل المجدول وقاعدة الاستضافة | REVIEW | تحقق استضافة وقرار تشغيل قبل أي تحديث لـ`main`. |
