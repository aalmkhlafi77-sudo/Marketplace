# START HERE — دليل أرينا للعمل من المستودع

المستودع: `aalmkhlafi77-sudo/Marketplace` — الفرع الأولي: `main`.

## طلب البداية الجاهز

> اقرأ هذا الملف ثم `Marketplace-Research/16-ARENA-MARKETPLACE-CORE-PROMPT.md`، واتبع المهمة الموجودة بين بداية البرومبت ونهايته. الدراسة موجودة في المستودع، ولا تحتاج إلى ZIP. ابدأ بقراءة المرحلة الأولى أدناه، ثم اقترح نطاق النواة والمعمارية والبدائل التقنية ومعايير القبول. ميّز ما قرأته فعلاً وما ينقصك. توقف للاعتماد قبل كتابة كود المنتج أو تثبيت تبعيات.

## القراءة على مراحل

| المرحلة | الملفات | الغرض |
|---|---|---|
| 1 — ابدأ | [البرومبت](Marketplace-Research/16-ARENA-MARKETPLACE-CORE-PROMPT.md)، [00](Marketplace-Research/00-EXECUTIVE-SUMMARY.md)، [13](Marketplace-Research/13-GAPS-AND-RISKS.md)، [14](Marketplace-Research/14-RECOMMENDATIONS.md) | الهدف والنطاق والقيود والفجوات؛ لا تقرأ الأرشيف كله دفعة واحدة |
| 2 — النواة | [04](Marketplace-Research/04-BUSINESS-RULES.md)، [05](Marketplace-Research/05-DATA-MODEL.md)، [06](Marketplace-Research/06-FINANCIAL-ENGINE.md)، [07](Marketplace-Research/07-SECURITY-PERMISSIONS.md)، [12](Marketplace-Research/12-INDEPENDENT-ARCHITECTURE.md) | الكيانات والقواعد والمال والتفويض وحدود المسؤوليات |
| 3 — الواجهات | [08](Marketplace-Research/08-WOODMART-UI-ARCHITECTURE.md)، [09](Marketplace-Research/09-CUSTOMIZATION-ENGINE.md)، [10](Marketplace-Research/10-DEPENDENCY-MAP.md)، [15](Marketplace-Research/15-EXTERNAL-REFERENCES-AND-BEST-PRACTICES.md) | UI/content/bindings/templates والفصل عن منطق التجارة |
| 4 — عند الحاجة | [01](Marketplace-Research/01-SOURCE-INVENTORY.md)، [02](Marketplace-Research/02-DOKAN-ARCHITECTURE.md)، [03](Marketplace-Research/03-DOKAN-FUNCTIONAL-CATALOG.md)، [knowledge](Marketplace-Research/knowledge/README.md) | تفاصيل المصدر والوحدات ومعرفات الأدلة والتتبع |

## إذا كانت نافذة السياق محدودة

اقرأ الملفات المطلوبة للمرحلة فقط، ثم ارجع إلى السجل بالمعرف BR/FIN/PRO/WM/EXT. استخدم مصفوفات `knowledge/` الأصغر بدلاً من تحميل JSON والجرد والمصفوفة الكاملة معاً. إذا كانت الأداة تعرض أسماء الملفات فقط، افتح محتواها أو استخدم raw؛ لا تدعِ تحليلها من الاسم.

لا تثبت اعتماديات أو تشغل منتجاً من المراجع. لا توجد شيفرة Pro/WoodMart أو ZIP في المستودع، وهذا مقصود؛ تحليلها موثق وليس مطلوباً نسخها أو إعادة استخراجها.

## الرد الأول المتوقع

ملخص المرفقات المقروءة؛ نطاق MVP والمؤجل والمجهول؛ أهم القرارات الناقصة؛ مخطط وحدات وكيانات وcheckout متعدد التجار؛ سياسة المال والتكرار والعزل؛ بدائل تقنية؛ خطة مراحل واختبارات قبول. ثم توقف للمراجعة. بعد اعتماد المالك يبدأ التنفيذ الأصلي في مراحل محددة.

هذه نقطة تسليم بحثية، وليست منصة جاهزة أو قالب frontend يعرض بيانات تجريبية بوصفها Backend حقيقياً. المحرك المالي الإنتاجي والضرائب والصرف يحتاجون تأهيلاً مستقلاً كما يوضح التقرير13.
