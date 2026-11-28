# START HERE — دليل أرينا للعمل من المستودع

المستودع: `aalmkhlafi77-sudo/Marketplace` — الفرع الأولي: `main`.

## طلب البداية الجاهز

> اقرأ هذا الملف ثم `Marketplace-Research/16-ARENA-MARKETPLACE-CORE-PROMPT.md`، واتبع المهمة الموجودة بين بداية البرومبت ونهايته. الدراسة موجودة في المستودع، ولا تحتاج إلى ZIP. ابدأ بقراءة المرحلة الأولى أدناه، ثم اقترح نطاق النواة والمعمارية والبدائل التقنية ومعايير القبول. ميّز ما قرأته فعلاً وما ينقصك. توقف للاعتماد قبل كتابة كود المنتج أو تثبيت تبعيات.

## تحديث متطلبات المالك

اقرأ [ملحق واتساب والبحث المحلي](Marketplace-Research/20-ADDITIONAL-FEATURES-WHATSAPP-LOCAL-DISCOVERY.md) و[ملحق نموذج الإيراد الموحد](Marketplace-Research/21-VENDOR-PRICING-MODELS-AND-SUBSCRIPTIONS.md) و[طلب تحديث التصميم](Marketplace-Research/requirements/ARENA-ADDITIONAL-FEATURES.md) قبل تقديم تصميم النواة أو تعديل مستند17.

واتساب **تواصل واستفسار فقط**، بلا إنشاء طلب أو حجز أو عمولة. وإدارة المنصة تختار **نموذجاً واحداً لجميع التجار**: عمولة أو اشتراك بمدة1/3/6/12 شهراً؛ لا اختيار نموذج مختلف لكل تاجر ولا جمع تلقائي بين النموذجين. هذه قرارات نطاق معتمدة، أما الأسعار والخدمات وسياسات الانتهاء والتجديد والتقنية والتنفيذ فتبقى بحاجة إلى اعتماد.

**القرار الأحدث:** اقرأ [22](Marketplace-Research/22-INVENTORY-AND-CATALOG-AVAILABILITY.md) و[23](Marketplace-Research/23-INITIAL-PLATFORM-OPERATING-PROFILE.md). تدعم النسخة الأولى الكتالوج/الكميات، والتواصل/الطلبات، والشحن/بدونه، ووسائل الدفع المعتمدة، والعمولة/الاشتراك. تحدد الإدارة الاختيارات عند تأسيس المنصة للجميع. **لا تحول أو ترحيل بين أوضاع عاملة.** قيّم توافق التركيبة ولا تعتبر الكتالوج منعاً تلقائياً للطلبات أو فتح واتساب بيعاً مثبتاً.

## القراءة على مراحل

| المرحلة | الملفات | الغرض |
|---|---|---|
| 1 — ابدأ | [البرومبت](Marketplace-Research/16-ARENA-MARKETPLACE-CORE-PROMPT.md)، [00](Marketplace-Research/00-EXECUTIVE-SUMMARY.md)، [13](Marketplace-Research/13-GAPS-AND-RISKS.md)، [14](Marketplace-Research/14-RECOMMENDATIONS.md) | الهدف والنطاق والقيود والفجوات؛ لا تقرأ الأرشيف كله دفعة واحدة |
| 2 — النواة | [04](Marketplace-Research/04-BUSINESS-RULES.md)، [05](Marketplace-Research/05-DATA-MODEL.md)، [06](Marketplace-Research/06-FINANCIAL-ENGINE.md)، [07](Marketplace-Research/07-SECURITY-PERMISSIONS.md)، [12](Marketplace-Research/12-INDEPENDENT-ARCHITECTURE.md) | الكيانات والقواعد والمال والتفويض وحدود المسؤوليات |
| 3 — الواجهات | [08](Marketplace-Research/08-WOODMART-UI-ARCHITECTURE.md)، [09](Marketplace-Research/09-CUSTOMIZATION-ENGINE.md)، [10](Marketplace-Research/10-DEPENDENCY-MAP.md)، [15](Marketplace-Research/15-EXTERNAL-REFERENCES-AND-BEST-PRACTICES.md) | UI/content/bindings/templates والفصل عن منطق التجارة |
| 4 — عند الحاجة | [01](Marketplace-Research/01-SOURCE-INVENTORY.md)، [02](Marketplace-Research/02-DOKAN-ARCHITECTURE.md)، [03](Marketplace-Research/03-DOKAN-FUNCTIONAL-CATALOG.md)، [knowledge](Marketplace-Research/knowledge/README.md) | تفاصيل المصدر والوحدات ومعرفات الأدلة والتتبع |

## مراجعة التصميم المحدث

راجع [ملاحظات17v2](Marketplace-Research/reviews/17V2-CORE-DESIGN-REVIEW.md) قبل تقديم النسخة التالية. هذه مراجعة مستند وليست اعتماد تنفيذ، وتشمل قرارات المالك20–23.

## إذا كانت نافذة السياق محدودة

اقرأ الملفات المطلوبة للمرحلة فقط، ثم ارجع إلى السجل بالمعرف BR/FIN/PRO/WM/EXT. استخدم مصفوفات `knowledge/` الأصغر بدلاً من تحميل JSON والجرد والمصفوفة الكاملة معاً. إذا كانت الأداة تعرض أسماء الملفات فقط، افتح محتواها أو استخدم raw؛ لا تدعِ تحليلها من الاسم.

لا تثبت اعتماديات أو تشغل منتجاً من المراجع. لا توجد شيفرة Pro/WoodMart أو ZIP في المستودع، وهذا مقصود؛ تحليلها موثق وليس مطلوباً نسخها أو إعادة استخراجها.

## الرد الأول المتوقع

ملخص المرفقات المقروءة؛ نطاق MVP والمؤجل والمجهول؛ أهم القرارات الناقصة؛ مخطط وحدات وكيانات وcheckout متعدد التجار؛ سياسة المال والتكرار والعزل؛ بدائل تقنية؛ خطة مراحل واختبارات قبول. ثم توقف للمراجعة. بعد اعتماد المالك يبدأ التنفيذ الأصلي في مراحل محددة.

هذه نقطة تسليم بحثية، وليست منصة جاهزة أو قالب frontend يعرض بيانات تجريبية بوصفها Backend حقيقياً. المحرك المالي الإنتاجي والضرائب والصرف يحتاجون تأهيلاً مستقلاً كما يوضح التقرير13.
