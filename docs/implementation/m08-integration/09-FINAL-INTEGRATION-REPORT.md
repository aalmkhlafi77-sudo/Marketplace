# تقرير تكامل Marketplace M08

الفرع `feature/m08-subscriptions-integration` مخصص للمراجعة عبر [طلب سحب مسودة](https://github.com/aalmkhlafi77-sudo/Marketplace/pulls?q=is%3Apr+head%3Afeature%2Fm08-subscriptions-integration). شجرة Marketplace عند `0b70caf58d04bf3c1b76c581a3ca568400510a05` هي الأساس التشغيلي، ومصدر M08 هو `f42f3a5e51acd8a216eef5189c3fbaf53c21e8e0`. نُقلت وظائف الاشتراكات والتحصيل اليدوي والوثائق والتقارير، واستخدمت روابط الكتالوج والبائع وإدارة M07 الحالية. تبعيات npm وملفات الترحيلات السابقة بقيت كما كانت؛ أضيف ترحيل 0008 وبياناته الوصفية.

على MariaDB 11.8.9 المحلية مرّ 237 اختباراً برمجياً و32 اختباراً في Chromium ضمن مجموعتي المشروع الكاملتين. نجحت إعادة اختبارات التكامل المتأثرة بعد مراجعة الحصة والوثائق والتنبيهات. تغطي المصفوفة البصرية 65 صورة معزولة، من تخصيص الباقة حتى مراجعة التحصيل. تحتفظ التقارير بالأدلة التفصيلية، ويعرض طلب السحب ومصفوفة GitHub Actions بصمة الإصدار التي تنطبق عليها النتائج النهائية.

- [جرد الملفات وفصل مكونات Studio](02-TRANSFER-MANIFEST.md)
- [ترقية المخطط والنسخ والاستعادة والتزامن](03-DATABASE-INTEGRITY.md)
- [معايير القبول A01–A36](04-ACCEPTANCE-MATRIX.md)
- [المعاينة الفعلية](05-VISUAL-QA.md)
- [الأمان والصلاحيات](06-SECURITY-REVIEW.md)
- [حالة GitHub Actions للفرع](https://github.com/aalmkhlafi77-sudo/Marketplace/actions?query=branch%3Afeature%2Fm08-subscriptions-integration)

النشر يتطلب [اعتماد السياسات التجارية](08-PENDING-BUSINESS-POLICIES.md)، والتحقق من النسخ والتخزين الخاص في المضيف، وجدولة 0008 قبل تشغيل النسخة وفق [خطة Hostinger والتراجع](07-HOSTINGER-DEPLOYMENT-PLAN.md). يرتبط `main` بالنشر التلقائي، لذلك تبقى الحزمة في فرع المراجعة.
