# سجل نقل ملفات M08

يمثل TRANSFER نقل فرق المصدر، وADAPT تكييفه أو إضافة دليل محلي، وMERGE دمجه مع الملف التشغيلي، وEXCLUDE استبعاده من الفرع، وREVIEW تحققاً تشغيلياً منفصلاً. يضم السجل فروق نسختي Studio، وفروقهما عن الأساس التشغيلي، وإضافات التكامل.

| الملف | نوع التغيير | قرار النقل | طريقة التكييف | المخاطر |
|---|---|---|---|---|
| `.env.example` | تعديل | ADAPT | إضافة مفاتيح التخزين والمجدول على قالب Marketplace، مع تعطيل المجدول في القالب. | تفعيل إعداد معلق أو غموض متطلبات التشغيل. |
| `.github/workflows/ci.yml` | تعديل | ADAPT | إضافة بيئة التخزين الخاصة وفصل قاعدة اختبار الترقية عن التثبيت الجديد. | تغطية ناقصة أو نجاح على بيئة اختبار غير مماثلة. |
| `README.md` | تعديل | ADAPT | تحديث التعريف ومراجع الجاهزية. | تفعيل إعداد معلق أو غموض متطلبات التشغيل. |
| `docs/implementation/M08-CHANGESET.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-CODEX-HANDOFF.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-CONCURRENCY-11-8-FIX.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-IMPLEMENTATION.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-R1-CORRECTION-REPORT.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-R2-CLOSURE-REPORT.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-R3-FINAL-REPORT.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-R4-TEST-FIX.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-R6-BROWSER-FIX.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-R6.1-ENV-RESTORATION.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-R7-AUTH-DIAGNOSTICS.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/M08-TEST-REPORT.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/STUDIO-M08-BASELINE.md` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/evidence/m08-r2/admin-plans-1440.png` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط لقطة المصدر مع أدلة الفرع أو عرض بيانات غير اختبارية. |
| `docs/implementation/evidence/m08-r2/admin-reports-1280.png` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط لقطة المصدر مع أدلة الفرع أو عرض بيانات غير اختبارية. |
| `docs/implementation/evidence/m08-r2/admin-subscriptions-390.png` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط لقطة المصدر مع أدلة الفرع أو عرض بيانات غير اختبارية. |
| `docs/implementation/evidence/m08-r2/public-plans-1440.png` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط لقطة المصدر مع أدلة الفرع أو عرض بيانات غير اختبارية. |
| `docs/implementation/evidence/m08-r2/public-plans-768.png` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط لقطة المصدر مع أدلة الفرع أو عرض بيانات غير اختبارية. |
| `docs/implementation/evidence/m08-r2/seller-subscription-360.png` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط لقطة المصدر مع أدلة الفرع أو عرض بيانات غير اختبارية. |
| `docs/implementation/evidence/m08-r2/seller-subscription-390.png` | إضافة | EXCLUDE | مرجع Studio فقط؛ حلت أدلة الفرع التشغيلي مكانه. | خلط لقطة المصدر مع أدلة الفرع أو عرض بيانات غير اختبارية. |
| `docs/implementation/m08-integration/01-SOURCE-COMPARISON.md` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/m08-integration/02-TRANSFER-MANIFEST.md` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/m08-integration/03-DATABASE-INTEGRITY.md` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/m08-integration/04-ACCEPTANCE-MATRIX.md` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/m08-integration/05-VISUAL-QA.md` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/m08-integration/06-SECURITY-REVIEW.md` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/m08-integration/07-HOSTINGER-DEPLOYMENT-PLAN.md` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/m08-integration/08-PENDING-BUSINESS-POLICIES.md` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/m08-integration/09-FINAL-INTEGRATION-REPORT.md` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط نتائج المصدر مع نتائج الالتزام التشغيلي. |
| `docs/implementation/m08-integration/evidence/m08-review-0.jpg` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط لقطة المصدر مع أدلة الفرع أو عرض بيانات غير اختبارية. |
| `docs/implementation/m08-integration/evidence/m08-review-1.jpg` | إضافة | ADAPT | وثائق وأدلة جديدة من التكامل على بيئة معزولة. | خلط لقطة المصدر مع أدلة الفرع أو عرض بيانات غير اختبارية. |
| `drizzle/mysql/0008_m08_subscriptions.sql` | إضافة | TRANSFER | مخطط 0008 وتسجيله. | تعارض ترتيب الترحيل أو اختلاف القيود والبيانات السابقة. |
| `drizzle/mysql/meta/0008_snapshot.json` | إضافة | TRANSFER | مخطط 0008 وتسجيله. | تعارض ترتيب الترحيل أو اختلاف القيود والبيانات السابقة. |
| `drizzle/mysql/meta/_journal.json` | تعديل | MERGE | إلحاق 0008 بسجل الترحيلات المعتمد. | تعارض ترتيب الترحيل أو اختلاف القيود والبيانات السابقة. |
| `metadata.json` | إضافة | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `package.json` | تعديل | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `public/assets/aistudio/image_445054b5.png` | إضافة | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `public/assets/aistudio/image_66809239.png` | إضافة | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `public/assets/aistudio/image_ae4ffd6c.png` | إضافة | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `public/assets/aistudio/image_bddc8d31.png` | إضافة | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `public/assets/aistudio/image_d7a59824.png` | إضافة | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `public/assets/aistudio/image_d9421ed3.png` | إضافة | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `public/assets/aistudio/image_dc79ad90.png` | إضافة | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `public/assets/aistudio/image_f13bbc88.png` | إضافة | EXCLUDE | صور معاينة مصدرية خارج فرق الإنتاج. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `scripts/check-mysql-schema.ts` | تعديل | ADAPT | فرض أعداد جداول وعلاقات وقيود M08. | تعارض ترتيب الترحيل أو اختلاف القيود والبيانات السابقة. |
| `scripts/test-m04-upgrade.ts` | تعديل | ADAPT | إضافة تجربة 0007 وبصمات البيانات والصورة وسجل الترحيل. | تعارض ترتيب الترحيل أو اختلاف القيود والبيانات السابقة. |
| `src/db/schema.mysql.ts` | تعديل | TRANSFER | مخطط 0008 وتسجيله. | تعارض ترتيب الترحيل أو اختلاف القيود والبيانات السابقة. |
| `src/modules/catalog/routes/admin-product-reviews.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/catalog/routes/admin-products.ts` | تعديل | ADAPT | ربط الإنشاء والنقل وإعادة التنشيط بحصة المتجر. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/catalog/routes/browse.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/catalog/routes/public-catalog.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/catalog/routes/vendor-product-actions.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/catalog/routes/vendor-products.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/commerce/routes/checkout.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/messaging/routes.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تكرار الإشعار، أو التأثير على رسائل M07. |
| `src/modules/messaging/system-messages.ts` | إضافة | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تكرار الإشعار، أو التأثير على رسائل M07. |
| `src/modules/subscriptions/constants.ts` | إضافة | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | اختلاف تمثيل الطلب أو البيانات بين الخادم والواجهة. |
| `src/modules/subscriptions/lifecycle.ts` | إضافة | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/subscriptions/notifications.ts` | إضافة | ADAPT | تسجيل محاولة الفشل بمفتاحها الأصلي وإعادة إرسال ذرية. | تكرار الإشعار، أو التأثير على رسائل M07. |
| `src/modules/subscriptions/payments.ts` | إضافة | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | اعتماد أو تحصيل مكرر، أو فقد سجل التدقيق. |
| `src/modules/subscriptions/policies.ts` | إضافة | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تفعيل إعداد معلق أو غموض متطلبات التشغيل. |
| `src/modules/subscriptions/private-docs.ts` | إضافة | ADAPT | استخدام مسارات الإنتاج الخاصة وحماية الفصل عن الويب والمراسلات. | كشف مستند أو ربط مسار التخزين بنشر جديد. |
| `src/modules/subscriptions/requests.ts` | إضافة | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | اعتماد أو تحصيل مكرر، أو فقد سجل التدقيق. |
| `src/modules/subscriptions/routes/admin.ts` | إضافة | ADAPT | استرداد إشعار M07 فاشل بصلاحية الإدارة. | اعتماد أو تحصيل مكرر، أو فقد سجل التدقيق. |
| `src/modules/subscriptions/routes/public.ts` | إضافة | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | اختلاف تمثيل الطلب أو البيانات بين الخادم والواجهة. |
| `src/modules/subscriptions/routes/vendor.ts` | إضافة | ADAPT | التحقق من نوع الوثيقة وحفظها وتنزيلها كمرفق. | كشف مستند أو ربط مسار التخزين بنشر جديد. |
| `src/modules/subscriptions/scheduler.ts` | إضافة | ADAPT | تقليل محتوى أخطاء السجل والمحافظة على قفل MariaDB. | تكرار الإشعار، أو التأثير على رسائل M07. |
| `src/modules/subscriptions/serializers.ts` | إضافة | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | اختلاف تمثيل الطلب أو البيانات بين الخادم والواجهة. |
| `src/modules/subscriptions/settings.ts` | إضافة | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تفعيل إعداد معلق أو غموض متطلبات التشغيل. |
| `src/modules/vendors/routes/admin-stores.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/vendors/routes/inquiries.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/vendors/routes/public-stores.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `src/modules/vendors/routes/vendor-media.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | كشف مستند أو ربط مسار التخزين بنشر جديد. |
| `src/modules/vendors/routes/vendor.ts` | تعديل | TRANSFER | وظيفة M08 أو ربطها بوحدة Marketplace قائمة. | اختلاف تمثيل الطلب أو البيانات بين الخادم والواجهة. |
| `src/server/app.ts` | تعديل | ADAPT | تسجيل مسارات M08 مع الإبقاء على اتصال Marketplace وقفل MariaDB. | توجيه مسارات خاطئ أو خلط حالة الجلسات. |
| `src/server/config.ts` | تعديل | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `src/server/db-native.ts` | إضافة | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `src/server/db.ts` | تعديل | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `src/server/main.ts` | تعديل | ADAPT | ربط المجدول بدورة الخادم الفعلي. | توجيه مسارات خاطئ أو خلط حالة الجلسات. |
| `src/server/studio-preview-db.ts` | إضافة | EXCLUDE | مكوّن أو إعداد خاص بفصل بيئتي Studio وMarketplace؛ تبقى نسخة الهدف. | انتقال اعتماد المعاينة أو تغيير تشغيل التطبيق على MariaDB. |
| `tests/browser/m08-subscriptions.browser.test.ts` | إضافة | ADAPT | إضافة مصفوفة Chromium الفعلية للمقاسات الخمسة. | تغطية ناقصة أو نجاح على بيئة اختبار غير مماثلة. |
| `tests/integration/m08-subscriptions.test.ts` | إضافة | ADAPT | توسيع أدلة الانتهاء والصور واستمرار البيانات واستعادة التنبيهات والوثائق والحصة. | تغطية ناقصة أو نجاح على بيئة اختبار غير مماثلة. |
| `tests/support/fixtures.ts` | تعديل | TRANSFER | تغطية اختبار M08 أو تجهيز حالة الاختبار. | تغطية ناقصة أو نجاح على بيئة اختبار غير مماثلة. |
| `tests/support/harness.ts` | تعديل | TRANSFER | تغطية اختبار M08 أو تجهيز حالة الاختبار. | تغطية ناقصة أو نجاح على بيئة اختبار غير مماثلة. |
| `tests/unit/m08-concurrency.test.ts` | إضافة | ADAPT | محاكاة ترتيب أقفال التنبيه في اختبار ER_CHECKREAD. | تغطية ناقصة أو نجاح على بيئة اختبار غير مماثلة. |
| `tests/unit/m08-subscriptions.test.ts` | إضافة | ADAPT | تغطية تحقق فصل مساري الوثائق والمراسلات والإبقاء على اختبارات السياسات والمجدول. | تغطية ناقصة أو نجاح على بيئة اختبار غير مماثلة. |
| `web/src/App.tsx` | تعديل | MERGE | دمج توجيه M08 ومنع نتائج فحص قديمة للجلسة من استبدال جلسة أحدث. | توجيه مسارات خاطئ أو خلط حالة الجلسات. |
| `web/src/components/AdminShell.tsx` | تعديل | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/components/PlanVisuals.tsx` | إضافة | ADAPT | إتاحة التمرير من لوحة المفاتيح في مقارنة الباقات. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/components/SiteFooter.tsx` | تعديل | ADAPT | إتاحة الانتقال إلى الباقات من التذييل العام. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/lib/subscriptions.ts` | إضافة | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/lib/vendor-product-model.ts` | تعديل | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. | تجاوز الحصة أو الحجب من مسار آخر، أو كسر عقد قائم. |
| `web/src/pages/AdminSubscriptions.tsx` | إضافة | ADAPT | إظهار التنبيهات الفاشلة وإعادة الإرسال من تبويب الإدارة. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/pages/PublicPlans.tsx` | إضافة | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/pages/SellerDashboard.tsx` | تعديل | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/pages/SellerProductEditor.tsx` | تعديل | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/pages/SellerProducts.tsx` | تعديل | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/pages/SellerSubscription.tsx` | إضافة | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/pages/VendorRegister.tsx` | تعديل | TRANSFER | واجهة M08 أو ربط بتجربة Marketplace. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| `web/src/styles.css` | تعديل | ADAPT | تهيئة كثافة لوحة المؤشرات والتركيز على المقاسات الصغيرة. | تراجع التجاوب أو المرئيات أو عرض حالة الاشتراك. |
| ملفات البيئة المحلية وSQL الاحتياطي والوسائط الإنتاجية واعتمادات الدخول | خارج Git | EXCLUDE | حفظ البيانات المعزولة في مجلد خاص خارج المستودع. | كشف بيانات أو اعتمادات. |
| جذور التخزين ومفتاح تشغيل المجدول وقاعدة الاستضافة | ضبط تشغيلي | REVIEW | تحقق استضافة وقرار تشغيل قبل أي تحديث لـ`main`. | نشر غير متوافق أو تشغيل وظائف قبل الاعتماد. |
