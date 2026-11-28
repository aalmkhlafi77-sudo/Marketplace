# التصور المعماري المستقل — حدود مبدئية مستخلصة

**الحالة: استنتاج وتوصية هندسية للمراجعة، وليست تصميماً تفصيلياً معتمداً أو بدء تنفيذ.** لا تحدد هذه الوثيقة لغة أو framework أو قاعدة بيانات أو نموذج استضافة أو microservices. يمكن تطبيق الحدود داخل تطبيق معياري واحد أو غيره؛ القرار مؤجل. الأدلة الأصلية في 02–10 والمقارنة المرجعية في 15.

## المبادئ التي تقود التقسيم

1. يملك كل مفهوم تجاري تعريفاً واحداً: التاجر والمتجر والمنتج والطلب والاستحقاق ليست مجرد user/post/meta أو قالب عرض.
2. الحساب التجاري ينتج breakdown موثقاً؛ الترحيل المالي يقبل نتيجة معتمدة ذات إصدار ومصدر. محرك الواجهات لا يعيد احتساب عمولات أو أرصدة.
3. الصلاحيات تشمل هوية الفاعل وملكية المورد وسياق المنصة/التاجر، وليس إخفاء زر أو فحص role فقط.
4. إعداد العرض قابل للتوريث والمعاينة والاسترجاع. إعداد الأعمال حساس للأثر الزمني والمالي ويحتاج effective date وaudit.
5. التوسعة تمر بعقود وcapabilities معلنة وتبعيات ومخططات بيانات؛ لا تستورد lifecycle خاصاً بـWordPress أو تعتمد globals في القلب.
6. سلامة الأرصدة والتكرار أولويات تصميم، وليست آثاراً جانبية لترتيب hooks. جميع هذه النقاط متطلبات مقترحة للمستقبل، ولا تنسب تلقائياً إلى سلامة النظام الأصلي.

## حدود الطبقات المطلوبة

| الطبقة | المسؤولية المبدئية | ما لا تملكه | ما تنتجه أو تستهلكه |
|---|---|---|---|
| Marketplace Core | تسجيل التاجر والمتجر، ملكية الكتالوج، product variants/inventory contracts، السلة والتسعير التجاري، order group وvendor orders وfulfillment/return references | مصادقة تنفيذية داخل الكيانات؛ تخطيط صفحة؛ اتصال مباشر بمزود مالي | أوامر ونتائج وأحداث تجارية وهويات مستقرة |
| Marketplace Pro | اشتراكات التاجر ومزاياها، verification cases، دعم وشكاوى وRMA، متابعة وتقييم متجر، وحدات تجارية إضافية معزولة | تعريف ثانٍ للطلب أو محفظة موازية | حالات workflows وentitlements وروابط Core |
| Marketplace Finance | Money/currency policy، commission result posting، حسابات/قيود، التزام تاجر، أرصدة معلقة/متاحة/محجوزة، refunds/reversals، payout/reconciliation | ترتيب مكونات المنتج المرئية؛ تعديل الطلب بعد الترحيل دون قيد تصحيح | ledger entries وsettlement batches وreconciliation differences |
| Marketplace Rules | قرارات عمولة/أهلية/حدود/شروط بخطوات أولوية وإصدار وسبب قابل للتفسير | صرف الأموال؛ arbitrary code execution من مستخدم؛ CSS | قرار مفصل ومدخلات مرجعية وrule version |
| Marketplace UI | component catalog وdesign tokens وcontent document وlayout conditions وresponsive overrides وrender/preview، نماذج frontend مستقلة عن الإدارة | مصدر السعر النهائي أو صلاحية السحب | صفحات منشورة ومحتوى عام وروابط data bindings |
| Marketplace SDK | API schemas، clients، extension contracts، webhooks/events formats، التوافق والإصدارات | أسرار داخل المتصفح؛ قواعد تجارية مكررة | عقود اتصال ومخططات validation واختبارات توافق |
| Marketplace Admin | حالات استخدام إدارة المنصة: اعتماد تاجر/منتج/استرداد/سحب، إعداد سياسات وعرض audit | تجاوز Security أو كتابة جداول Finance مباشرة | أوامر بهوية المدير وسياق الموافقة |
| Marketplace Vendor | حالات استخدام التاجر وموظفيه: كتالوج وطلبات وشحن ومطالبة واستعراض أرباح | تعديل vendor_id من الطلب لتوسيع نطاقه؛ تحديد رصيد من الواجهة | أوامر مقيدة بالمتجر ومخرجات مسموحة |
| Marketplace Security | الهوية والجلسة، capabilities، resource ownership، tenant scope، موافقات العمليات الحساسة وحماية الوثائق | احتساب العمولة أو تفسير تخطيط متجر | authorization decision وsecurity/audit context |

Admin وVendor واجهتا تطبيق فوق حالات استخدام مشتركة، وليستا قلبين تجاريين. اسم Pro يصف تجميع مزايا اختيارية ويمكن تحويله إلى حزم مجال مستقلة؛ لا يلزم فرض ترخيص أو خطة بعينها.

## حدود داعمة ينبغي إظهارها

نقترح إظهار **Integration/Infrastructure ports** للتخزين والبحث والوسائط والرسائل والجدولة والدفع والشحن والضرائب. ليست طبقة تجارية عاشرة منافسة، بل adapters على حدود الطبقات السابقة. ونقترح فصل **Content/Experience schema** ضمن UI عن **Commercial Policies** ضمن Rules؛ اشتراكهما في كلمة «شرط» لا يبرر السماح لقالب صفحة باتخاذ قرار مالي.

```mermaid
flowchart TD
    A["Admin"] --> API["SDK / Application boundary"]
    V["Vendor"] --> API
    C["Customer storefront"] --> API
    U["UI editor / renderer"] --> API
    API --> S["Security context"]
    API --> K["Core"]
    API --> P["Pro capabilities"]
    P --> K
    P --> R["Rules"]
    K --> R
    K --> F["Finance"]
    F --> R
    U --> E["Content / Component / Template catalog"]
    K --> I["Infrastructure ports"]
    F --> I
    E --> I
```

## نواة المحتوى المستقلة

يستحسن أن يكون المحتوى وثيقة ذات schema version وهوية، وشجرة مكونات ذات identifiers ثابتة وprops معرفة وslots محددة، ومراجع لمصادر بيانات مسموحة. هذه خلاصة مقارنة WoodMart بمرجعيات editor في 15، وليست نسخاً لتمثيل أي محرر.

| المفهوم | التعريف المستقل المقترح | القيد المهم |
|---|---|---|
| Component definition | نوع قابل لإعادة الاستخدام؛ حقول إعداد؛ عقد render؛ قيود nesting؛ migration | تعريفه المعتمد من مطور/منصة، لا كود ينفذه التاجر |
| Component instance | id/type/version/props/children ومراجع binding | لا يخزن نسخة حية من الرصيد أو السعر المعتمد كحقيقة دائمة |
| Page/Layout | وثيقة تربط سياق route بقالب وبمحتوى وإصدار | فصل اختيار template عن عملية render |
| Template library | قوالب منطقية بmanifest وتبعيات وpreview ومصدر وترخيص | لا تصدير أسرار أو مستندات تحقق أو PII معها |
| Product card recipe | بنية slots مثل media/title/price/actions مع style tokens | السعر/الإتاحة/المتغيرات تأتي من view model مصرح به |
| Dynamic binding | selector معروف المصدر والحقول ونطاق التاجر واللغة مع fallback | لا SQL أو HTTP عشوائي أو تعبير server code من المحرر |
| Design tokens | ألوان وخطوط ومقاسات ومسافات semantic | يفضل توريث مركزي ثم overrides مضبوطة؛ لا تكرار آلاف القيم |
| Responsive setting | قيمة أساسية وoverrides محددة بنطاق viewport | إخفاء بصري لا يلغي صلاحية API؛ الاختبار يشمل DOM/keyboard |
| Conditional override | شروط سياق معلنة وأولوية وحسم tie واضح | فحص conflicts وتفسير القاعدة التي طبقت |
| Publication revision | draft/preview/published/archive مع سجل وتعارض تحديث | النشر يشير لإصدار محدد وإمكان الرجوع إليه |

لا نحدد JSON فعلياً أو endpoints أو جداول مستقبلية في هذه المرحلة؛ التمثيل المنطقي لا يلزم تقنية. استقلال document عن HTML/CSS النهائي يساعد على migration والتحقق وإعادة الاستخدام؛ لا يعني أن كل استيراد HTML قابل لاسترجاع التحرير دون فقد.

## حالات استخدام مرجعية للتصميم اللاحق

### طلب متعدد التجار

سياق مؤكد من Lite: parent/suborders وvendor ownership والتقسيم التجاري. المقترح المستقل: يرى العميل checkout واحداً؛ ينشأ Order Group مع أوامر تاجر وبنود snapshots وتخصيص خصومات/ضرائب/شحن يمكن جمعه ومراجعته. يجب ألا تُجمع parent والأبناء معاً في التقارير أو القيود. مسؤولية Core إنشاء وامتلاك التقسيم، Finance التزاماته، وUI عرض breakdown.

### عمولة واستحقاق

سياق مؤكد: أولوية OrderItem/Product/Vendor/Global/Default، ودعم كوبون المدير قد يغير أثر عمولة المنصة. المقترح: قرار Commission يحمل المصدر والإصدار والأساس والنسبة/الثابت والخصم والتقريب؛ تسجله Finance مرة واحدة بمفتاح عملية، وتراجع الاسترداد بعكس منسوب للقرار الأصلي. لا تقرر هذه الدراسة هل كل عمولة سالبة خطأ؛ ينبغي تمثيل subsidy مصرح به وتقييد السياسة بدلاً من إخفاء المعنى.

### نشر تخطيط مشروط

سياق مؤكد من WoodMart: template conditions وsettings overrides وcomponent builders. المقترح: تعديل draft، فحص schema والتبعيات وscope، معاينة سياق منتج/متجر ولغة وشاشة، إظهار التعارضات، ثم نشر revision. يسترجع runtime نسخة منشورة فقط ويستدعي read models تجارية. لا يستطيع ملف تخصيص تغيير حالة order أو تنفيذ refund.

### تمكين وحدة جديدة

المقترح: Extension manifest يعلن هويته وإصداره وcapabilities/tables أو schemas/events/routes/permissions/dependencies المطلوبة. تمر حالات discovered→validated→enabled→disabled، مع وضع migration/failure/recovery واضح. التعطيل يمنع الأوامر الجديدة ويحافظ على البيانات والحركات المالية القائمة؛ الحذف قرار منفصل. ترتيب activation يجب اختباره مع فشل جزء من التهيئة. هذه حالات مستقبلية مقترحة، وليست lifecycle مكتشفاً كاملاً في المنتجات.

## متطلبات لا يجوز تخفيفها أثناء التصميم

- اتساق العملة والتقريب وجمع الأجزاء: لكل charge/coupon/tax/shipping مصدر ومالك وفروق تقريب معلنة؛ لا أرقام floating ملتبسة دون سياسة محددة.
- منع الترحيل والصرف المكرر، وحجز المستحقات عند طلب السحب، والتعامل مع timeouts وwebhook replay وتغيير ترتيب الأحداث؛ اختيار آلية التنفيذ مؤجل.
- قيد أصل وreversal يرتبطان بعضهما ببعض؛ التسويات لا تمحو التاريخ، والمطابقة تقارن بيانات المزود والدفتر والطلب والسحب.
- سياسة واضحة لإعادة احتساب طلب قديم بعد تعديل commission؛ الأصل snapshot ولا تغيير رجعي صامت.
- وحدة التاجر موظفاً/متجراً ليست مجرد هوية login؛ المورد يملك tenant scope والـpermissions تقييم على الخادم.
- validation والتوثيق والتوافق والاستيراد جميعها على content schema، مع version migrations ومسار أخطاء لا يفسد النسخة المنشورة.

## ما لم تحسمه الدراسة

اختيار التقنيات، shared database أو غيره، modular monolith أو خدمات، هوية tenant الفعلية، تعدد الأسواق والعملات، تسوية ضريبية بحسب البلد، مزود الدفع، أثر chargebacks، تفاصيل booking/auction/wholesale/quotation، وخطوات migration التنفيذية كلها تحتاج قرارات/مراجع إضافية. بوابة الانتقال هي اعتماد هذه الحدود وسد فجوات قواعد التجارة المالية؛ لا تنطلق البرمجة من هذه الوثيقة وحدها.
