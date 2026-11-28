# Marketplace — نواة سوق متعدد التجار

هذا المستودع نقطة تسليم هندسية لبناء **Marketplace Core Engine** مستقل عن WordPress وWooCommerce. يحتوي حالياً على الدراسة والبرومبت والأدلة الوصفية؛ **لا يحتوي تطبيقاً منفذاً أو جاهزاً للتشغيل حتى الآن**.

## ابدأ من هنا

1. [دليل البدء لأرينا](START-HERE-ARENA.md)
2. [برومبت مهمة النواة الرئيسية](Marketplace-Research/16-ARENA-MARKETPLACE-CORE-PROMPT.md)
3. [الملخص التنفيذي](Marketplace-Research/00-EXECUTIVE-SUMMARY.md)
4. [الفجوات والمخاطر](Marketplace-Research/13-GAPS-AND-RISKS.md)
5. [التصور المعماري المستقل](Marketplace-Research/12-INDEPENDENT-ARCHITECTURE.md)
6. [مقارنة المصادر الرسمية والمفتوحة](Marketplace-Research/15-EXTERNAL-REFERENCES-AND-BEST-PRACTICES.md)
7. [متطلبات واتساب والبحث المحلي والجوال](Marketplace-Research/20-ADDITIONAL-FEATURES-WHATSAPP-LOCAL-DISCOVERY.md)
8. [العمولة أو اشتراك التجار بنموذج موحد](Marketplace-Research/21-VENDOR-PRICING-MODELS-AND-SUBSCRIPTIONS.md)
9. [الكميات أو حالات توفر الكتالوج](Marketplace-Research/22-INVENTORY-AND-CATALOG-AVAILABILITY.md)
10. [ملف التشغيل الأولي — القرار الأحدث](Marketplace-Research/23-INITIAL-PLATFORM-OPERATING-PROFILE.md)

## ما الموجود؟

- حزمة البحث الأصلية17 ملفاً، بما فيها برومبت أرينا، ومصفوفة معرفة من246 صفاً.
- ملاحق متطلبات المالك20–23 و[كتالوج52 متطلباً إضافياً](Marketplace-Research/requirements/ADDITIONAL-FEATURES.csv)، منفصلة عن نتائج البحث الأصلية. [تعليمات التحديث لأرينا](Marketplace-Research/requirements/ARENA-ADDITIONAL-FEATURES.md).
- تقسيمات أصغر للمصفوفة داخل `Marketplace-Research/knowledge/` تحمل نفس المعرفات.
- أدلة JSON/CSV، وروابط مصدر مثبتة، وسجلات تغطية وحدود التحقق داخل `Marketplace-Research/evidence/`.
- [فهرس التقارير والمصفوفة](Marketplace-Research/knowledge/README.md).

## حدود الاستخدام

المواد مستخلصة من فحص ساكن لـDokan Pro5.2.1 وWoodMart8.4.1 ومراجع رسمية ومفتوحة. لا توجد هنا أكواد المنتجات أو قوالبها أو صورها أو أرشيفاتها، ولا توجد شيفرة مستنسخة من مستودعات المقارنة. التراخيص والملكية للمراجع لا تعني ترخيصاً بإعادة نشرها أو نسخها.

الدراسة كافية لاقتراح نطاق وتصميم نواة، وتوثق فجوات حقيقية. لا تمثل اختبار تشغيل للمنتجات أو إثبات سلامة مالية إنتاجية. لا تنسب feature حديثة إلى إصدار محلي أقدم أو metadata-only إلى تنفيذ مكتمل.

ابدأ بمراجعة النطاق والقرارات والتصميم والبدائل التقنية، ثم انتظر اعتماد المالك قبل التنفيذ. لا تختَر framework تلقائياً من أسماء المشاريع المرجعية.

## ملاحظة عن الأدلة الكبيرة

`source-files.csv` وشجرة Lite وسجلات التغطية مراجع تدقيق اختيارية؛ لا تقرأها كلها في بداية جلسة التطوير. المسارات `dokan-pro/` و`woodmart/` داخل التقارير مواقع داخل الأرشيفات الأصلية التي فُحصت محلياً، وليست ملفات source موجودة في هذا المستودع. أدوات الفحص المحلية التي تحتاج تلك الأرشيفات لا تُنقل هنا؛ سجلات نتائجها محفوظة.
