# المحرك المالي للسوق

هناك أربعة مبالغ مختلفة في حياة البيع. **صافي سطر العميل** هو أساس توزيع السعر بعد الخصم. **استحقاق البائع** يضيف ما يخصه من رسوم وشحن وضرائب. **الرصيد المتاح للسحب** تحكمه قيود دفتر البائع والحالة والتاريخ. **المال المحوّل** يتطلب مرجع بوابة أو دليلاً يدوياً. قد تختلف هذه الأرقام في عملية صحيحة، كما في دعم الإدارة لخصم كبير أو تعليق تحويل لبائع لم يربط حسابه. توثق FIN-03 وFIN-05 وFIN-08 وFIN-13 التحويل من مبلغ إلى آخر.

المرجع المحلي هو Dokan Professional 5.2.1. دُرس Dokan Lite الرسمي في وسم v5.2.1 بالـcommit `caa2dc7557c018ab0c36e77460afeb78f14f2844` للوظائف التي تستدعيها Pro. روابط Lite مثبّتة على هذا الـcommit، والمسارات المحلية داخل ZIP وليست نسخاً مثبتة من الإضافة. النتائج ساكنة. لم تُشغّل المنتجات، ولم تُختبر خدمات الدفع أو قواعد الضرائب أو الإيداع البنكي. لا يتضمن الأرشيف محرك WooCommerce نفسه. أرقام الحالات والأمثلة التالية اشتقاق يدوي من المسارات المحددة.

## حساب استحقاق البيع

### FIN-01 · اختيار مصدر العمولة وتثبيت اللقطة

أول إعداد يحتوي نسبة أو مبلغاً ثابتاً غير فارغ يفوز. الصفر الصريح إعداد صالح. للسطر المباع سلسلة OrderItem ثم Product ثم Vendor ثم Global ثم Default بقيم صفر. تحفظ الحقول النوع والنسبة والثابت والمصدر وmetadata على سطر الطلب. الاستراتيجيات قابلة للترشيح.

**حدود الدليل.** لا يُستنتج الإعداد من شاشة الإدارة الحالية لعملية قديمة.

**اختبار مستقبلي.** أعط كل مستوى نسبة مختلفة، وضع صفراً في الأعلى، ثم أعد الحساب بعد تعديل المنتج.

[Lite · includes/Commission/Strategies/AbstractStrategy.php 44-62](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/AbstractStrategy.php#L44-L62)، [Lite · includes/Commission/Strategies/AbstractStrategy.php 100-107](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/AbstractStrategy.php#L100-L107)، [Lite · includes/Commission/Strategies/OrderItem.php 44-60](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/OrderItem.php#L44-L60)، [Lite · includes/Commission/Strategies/OrderItem.php 81-84](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/OrderItem.php#L81-L84)، [Lite · includes/Commission/Strategies/Product.php 46-71](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/Product.php#L46-L71)، [Lite · includes/Commission/Strategies/Vendor.php 52-57](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/Vendor.php#L52-L57)، [Lite · includes/Commission/Strategies/Vendor.php 89-93](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/Vendor.php#L89-L93)، [Lite · includes/Commission/Strategies/GlobalStrategy.php 41-46](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/GlobalStrategy.php#L41-L46)، [Lite · includes/Commission/Strategies/GlobalStrategy.php 78-81](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/GlobalStrategy.php#L78-L81)، [Lite · includes/Commission/Strategies/DefaultStrategy.php 30-51](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/DefaultStrategy.php#L30-L51)، [Lite · includes/Commission/Model/Setting.php 289-291](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Model/Setting.php#L289-L291)، [Lite · includes/Commission/Settings/OrderItem.php 35-65](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Settings/OrderItem.php#L35-L65)، [Lite · includes/Commission/Settings/OrderItem.php 79-95](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Settings/OrderItem.php#L79-L95)

### FIN-02 · العمولة المعتمدة على القسم

القسم مفتاح اختيار داخل إعداد البائع أو العام عند تفعيل نوع category_based. يستخدم صف items[category_id] غير الفارغ أو all عند غيابه. إذا لم يمرر القسم تختار الاستراتيجية أول chosen_cat. عمولة الباقة تُحفظ كإعداد Vendor، فتخضع لأسبقية المنتج واللقطة.

**حدود الدليل.** تغيير ترتيب الأقسام أو ضبط حقل واحد فارغ لا يعطي بالضرورة نتيجة سياسة ترتيب تجارية أخرى.

**اختبار مستقبلي.** منتج بقسمين، قسم لا إعداد له، قسم له صفر واشتراك يضبط عمولة البائع.

[Lite · includes/Commission/Settings/Vendor.php 32-68](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Settings/Vendor.php#L32-L68)، [Lite · includes/Commission/Settings/Vendor.php 86-100](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Settings/Vendor.php#L86-L100)، [Lite · includes/Commission/Settings/GlobalSetting.php 36-61](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Settings/GlobalSetting.php#L36-L61)، [Lite · includes/Commission/Strategies/Product.php 63-71](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Strategies/Product.php#L63-L71)، `dokan-pro/modules/subscription/module.php:1194-1219`

### FIN-03 · معادلة العمولة وصافي المنتج

أساس العمولة هو صافي سطر WooCommerce مع استرجاع جزء الخصم الذي موّلته الإدارة إلى أساس النسبة. إذا كان N صافي السطر وD تمويل الإدارة وp النسبة وq الكمية، فالخام = (N+D)×p/100 + flat×q + combine_flat − D. التقريب لدقة المتجر ثم الحد الأقصى N، والبائع يأخذ N−العمولة. النوع combine يطبّق الثابت مرة. تجمع البنود، والطلب المصنف إيراد إدارة يضم الحصتين للإدارة.

**حدود الدليل.** لا حدّ أدنى صفري للعمولة في هذه المعادلة؛ يمكن أن تموّل المنصة بائعاً بأكثر من محصّل السطر. أخطاء البنود من نوع Exception تُسجل وقد يتابع التجميع.

**اختبار مستقبلي.** جرّب 3 وحدات بنسب وثابت، combine، دعم يتجاوز العمولة، وحدّ أقصى يستهلك السطر.

[Lite · includes/Commission/Calculator.php 114-149](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Calculator.php#L114-L149)، [Lite · includes/Commission/Calculator.php 160-171](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Calculator.php#L160-L171)، [Lite · includes/Commission/Model/Setting.php 220-242](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Model/Setting.php#L220-L242)، [Lite · includes/Commission/Model/Setting.php 263-265](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Model/Setting.php#L263-L265)، [Lite · includes/Commission/OrderLineItemCommission.php 108-146](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderLineItemCommission.php#L108-L146)، [Lite · includes/Commission/OrderCommission.php 65-118](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderCommission.php#L65-L118)

### FIN-04 · تحميل القسيمة ووجود مسار حساب آخر في Pro

Lite يقرأ تكلفة القسائم المسجلة على البند ويجمع حصتي البائع والإدارة. default/from_vendor يضع الخصم في حصة البائع، from_admin في حصة الإدارة؛ shared كنسبة يحسب حصة الإدارة، وبالثابت يسقفها عند مبلغ الخصم. في المساعد المنفصل داخل Pro يفحص خيار الخصوم المتتابعة ويقسم fixed_cart على عدد السطور ويقرب لرقمين، وfrom_admin ينقل العجز للبائع. لم يثبت أن هذا المساعد هو الآلة الافتراضية للطلب في الإصدار المثبت.

**حدود الدليل.** خلط المساعدين يبدّل النتيجة، خاصة عند نفاد صافي السطر أو انخفاض العمولة عن دعم الإدارة.

**اختبار مستقبلي.** قسيمتان على سطر سبق خفضه للصفر؛ تحقق من المسار الفعلي قبل نسبة نتيجة المساعد إلى checkout.

[Lite · includes/Commission/CouponInfo.php 27-36](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/CouponInfo.php#L27-L36)، [Lite · includes/Commission/CouponInfo.php 74-115](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/CouponInfo.php#L74-L115)، [Lite · includes/Commission/OrderLineItemCommission.php 67-72](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderLineItemCommission.php#L67-L72)، [Lite · includes/Commission/OrderLineItemCommission.php 117-142](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderLineItemCommission.php#L117-L142)، `dokan-pro/includes/Coupons/Manager.php:147-209,223-236,253-264,281-298,317-348,362-383,394-453`

### FIN-05 · قيمة الشحن والضريبة ومتلقي الرسوم

يفصل الحساب الشحن وضريبة السلع وضريبة الشحن ورسم الطلب عن عمولة السلع. يفضل مستلم الشحن والضريبة المحفوظين على الطلب، وإلا يقرأ الإعداد (seller افتراضياً) ويحفظ النتيجة. ضريبة الشحن لها مستلم مستقل وfallback لمستلم الضريبة. لكل طرف يضاف ما يخصه بعد ردوده ويخصم رسم بوابته. رسم الطلب لمنصة افتراضياً أو seller عند attribution=vendor، مع filter. في Table Rate حين تكون الضريبة مفعلة وقابلة للتطبيق تُطلب معدلات Woo بحسب الوجهة والفئة وتطبق على إجمالي الشحن.

**حدود الدليل.** مستلم الضريبة يصف توزيعها داخل السوق، لا يحدد الالتزامات الضريبية القانونية.

**اختبار مستقبلي.** اجعل الشحن للبائع وضريبة الشحن للمنصة وضريبة السلع للبائع ثم رد بعض الشحن.

[Lite · includes/Fees.php 155-174](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Fees.php#L155-L174)، [Lite · includes/Fees.php 188-207](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Fees.php#L188-L207)، [Lite · includes/Fees.php 220-234](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Fees.php#L220-L234)، [Lite · includes/Commission/OrderCommission.php 204-262](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderCommission.php#L204-L262)، [Lite · includes/Commission/OrderCommission.php 272-307](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderCommission.php#L272-L307)، [Lite · includes/Commission/OrderCommission.php 354-366](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderCommission.php#L354-L366)، [Lite · includes/Commission/OrderCommission.php 573-610](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderCommission.php#L573-L610)، `dokan-pro/modules/table-rate-shipping/includes/OrderShippingTaxHandler.php:22-49,60-72`

### مثال رقمي من نموذج Lite

نفترض بيع قطعة واحدة بسعر 100، عمولة 10%، ولا رسوم ثابتة أو ضرائب أو شحن. تحملت الإدارة قسيمة بـ20 ووصل صافي السطر إلى 80. تكون العمولة الخام (80+20)×10%−20 = **−10**، ويصبح استحقاق البائع الدفتري **90**. مجموعهما 80 يساوي تحصيل العميل. حين يكون مجموع عمولة الإدارة ورسومها سالباً، تستبعد دالة vendor earning subtotal مقدار هذا العجز من المبلغ القابل للتحويل في هذا المسار، فيصبح **80** في المثال. لا يستنتج من ذلك أن البنك أرسل 80 فعلاً أو أن البائع استلم 90. يشرح FIN-03 الحساب وFIN-13 مسار التحويل.

## القيد والسحب

### FIN-06 · تقسيم رسم معالجة الدفع وحفظ القيد

يوزع الفعل رسم الأب على طلبات البائعين عندما تتطابق البوابة ويقبل المرشح. حصة الفرع = الرسم × إجمالي الفرع ÷ إجمالي الأب، أو القيمة المخصصة غير الفارغة. إذا كان الأب ≤0 تعيد دالة النسبة صفراً؛ تتجاوز الحصة غير الموجبة. يُسجل الدافع في meta؛ إذا دفع seller تُدخل gateway_fee كـcredit approved بعد فحص سابق، ويستثني إدخال الرصيد اشتراك البائع إذا توفر مساعده.

**حدود الدليل.** الفحص ثم الإدراج منفصلان. لا تظهر معالجة آخر فرق تقريب في التوزيع النسبي؛ override قد يغير المجموع.

**اختبار مستقبلي.** رسم واحد موزع على 3 فروع، رسم مخصص، تكرار الحدث، إجمالي صفر.

`dokan-pro/includes/Payments/GatewayFeeHandler.php:31-82,96-131,145-153`

### FIN-07 · مصدر الإيراد التاريخي وقيد الطلب

قراءة الربح لها أسبقية أخرى مستقلة عن أسبقية إعداد نسبة العمولة. للأب ذي الفروع لا يعاد ربح. يلي ذلك _dokan_admin_fee القديم، ثم سجل dokan_orders (net للبائع وإجمالي−net للإدارة)، ثم إعادة الحساب. عند المزامنة تُستثنى الطلبات المتزامنة مسبقاً وWC_Subscription والأب الجامع، ويسجل صافي البائع debit بتاريخ إتاحة مؤجل. تعديل الطلب يعيد حساب قيد البيع دون الرد وبإضافة رسم البائع لأن الرسم يمكن أن يظهر بقيد مستقل.

**حدود الدليل.** استدعاء قراءة الربح لا يثبت إعادة حساب؛ بعض القيم المخزنة تسبق أحدث الإعدادات.

**اختبار مستقبلي.** طلب قديم يحمل الرسم القديم، وآخر يحمل dokan_orders فقط، وثالث جديد؛ عدّل الرسوم بعد البيع.

[Lite · includes/Commission.php 204-245](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission.php#L204-L245)، [Lite · includes/Commission.php 364-395](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission.php#L364-L395)، [Lite · includes/Order/functions.php 217-282](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/functions.php#L217-L282)، [Lite · includes/Order/VendorBalanceUpdateHandler.php 29-80](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/VendorBalanceUpdateHandler.php#L29-L80)، [Lite · includes/Order/VendorBalanceUpdateHandler.php 90-110](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/VendorBalanceUpdateHandler.php#L90-L110)، [Lite · includes/Order/VendorBalanceUpdateHandler.php 147-167](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/VendorBalanceUpdateHandler.php#L147-L167)

### FIN-08 · الرصيد المتاح ورسوم السحب

في دفتر Dokan مدين البيع يزيد رصيد البائع، ودائن السحب ينقصه. حتى التاريخ المطلوب يُجمع debit للحالات المؤهلة ويطرح credit المستحق زمنياً دون شرط حالة مماثل في استعلام credit. يقارن السحب بسنتات بعد تنسيق رقميْن، ويفحص الحد والطريقة ونشاط البائع وعدم سلبية المقبوض. رسم السحب = ثابت + نسبة من الإجمالي؛ يحفظ الإجمالي والرسم والصافي. عند الموافقة يكتب credit بمبلغ الطلب الإجمالي.

**حدود الدليل.** التحقق بالسنتات ثابت بينما دقة عرض المتجر متغيرة. القيد الدفتري لا يقدم تأكيد عملية البنك.

**اختبار مستقبلي.** رصيد مستحق 100، سحب 60، رسم 1+2%، وتاريخ نضوج غدٍ، ثم عملة بدقة 3.

[Lite · includes/Vendor/Vendor.php 880-910](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Vendor/Vendor.php#L880-L910)، [Lite · includes/Vendor/Vendor.php 913-924](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Vendor/Vendor.php#L913-L924)، [Lite · includes/Withdraw/Manager.php 29-89](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Withdraw/Manager.php#L29-L89)، [Lite · includes/Withdraw/Manager.php 289-302](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Withdraw/Manager.php#L289-L302)، [Lite · includes/Withdraw/Withdraw.php 383-400](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Withdraw/Withdraw.php#L383-L400)، [Lite · includes/Withdraw/Withdraw.php 436-467](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Withdraw/Withdraw.php#L436-L467)، [Lite · includes/Withdraw/Hooks.php 15-19](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Withdraw/Hooks.php#L15-L19)، [Lite · includes/Withdraw/Hooks.php 110-155](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Withdraw/Hooks.php#L110-L155)

### FIN-09 · طلب السحب المجدول وآلية الاحتياطي

المجدول ينشئ طلب pending للبائع المؤهل ضمن مجموعته. يلزم عدم وجود pending ورصيد كاف وطريقة افتراضية فعالة. إذا كان B الرصيد وR الاحتياطي، المبلغ B−R يجب أن يبلغ الحد العام، وB نفسه يجب أن يبلغ حد البائع. بعد تحقق Lite ينشأ الطلب ويطلق حدثان. weekly/biweekly/monthly/quarterly لها hooks.

**حدود الدليل.** أهلية الحدوث وكتابة الطلب مرحلتان؛ تكرار العامل بالتزامن يحتاج تحقق من مخطط التخزين والتنسيق الخارجي.

**اختبار مستقبلي.** B=120 وR=30 وحد سوق 95 ثم 90، وحد بائع 125 ثم 120؛ أعد الحدث مرتين.

`dokan-pro/includes/Withdraw/Manager.php:36-43,840-865,878-944`، [Lite · includes/Withdraw/Manager.php 29-89](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Withdraw/Manager.php#L29-L89)، [Lite · includes/Withdraw/Manager.php 454-461](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Withdraw/Manager.php#L454-L461)

**تسلسل المبالغ.** في طلب سحب 60 ورسم 1 ثابت + 2%، المقبوض المحسوب 57.80 والرسم 2.20. قيد الموافقة في الدفتر 60.00. يصح إذن أن يختلف حقل «المبلغ المسحوب من الرصيد» عن «الصافي للمستفيد» بمقدار الرسم. انظر FIN-08.

## الاسترداد والعمولة العكسية

### FIN-10 · إنشاء طلب رد مضبوط بالبائع والسطور

الإنشاء يفرض pending ويتجاهل الحالة ومعرف الطلب المالي الواردين، ويشتق البائع من طلب البيع. يحتاج مالك الطلب أو manage_woocommerce في مدخل Ajax. يُمنع الأب متعدد الفروع أو طلب بلا بائع أو pending سابق أو حالة غير مفعلة للسحب. تجمع الردود غير الملغاة للمنتج والشحن والرسم وتُفحص حدود مبلغ السطر وضريبته والسوالب. REST approval يشترط pending ويحاول استرجاع طريقة الرد عند الخطأ.

**حدود الدليل.** قراءة pending ثم save ليست وحدها قيد تفرد تحت التزامن.

**اختبار مستقبلي.** رد جزئي سابق ثم محاولة تتجاوز ضريبة السطر،طلبان على الفرع نفسه، وطلب أب.

`dokan-pro/includes/Refund/Manager.php:100-153,271-305`، `dokan-pro/includes/Refund/Ajax.php:29-81`، `dokan-pro/includes/Refund/Request.php:315-390,398-428`، `dokan-pro/includes/REST/RefundController.php:302-341`

### FIN-11 · موافقة الاسترداد وتعويض الفشل

يُنشأ رد فرعي محلي ثم يمر رد التحصيل على الأب. الطريقة اليدوية تسجل معاملة محلية، وتدعم API فقط البوابات المؤهلة؛ الموافقة التلقائية default false. عند إخفاق الأب يحذف رد الفرع ويستعيد حالته ويبقي الطلب pending مع ملاحظة. يؤجل إرجاع مخزون الفرع حتى النجاح إذا طُلب، فيما ترسل استدعاءات الأب restock_items=true. بعد النجاح يُحسب استحقاق الرد ثم payout المعدل وتطلق إجراءات الدفتر وجدول الطلب، ثم تحفظ completed. Lite يسجل credit بقيمة earning عندما ينطبق، ويخصم payout من net بحد أدنى صفر.

**حدود الدليل.** نجاح بوابة ثم فشل حفظ الحالة يقع بعد آثار خارجية؛ لا تثبت التعويضات ذرية كاملة. تتطلب علاقات مخزون الأب والفرع تجربة Woo.

**اختبار مستقبلي.** رفض مؤقت للأب، ثم نجاح، ثم فشل حفظ بعد إعادة المال؛ طابق المخزون والرصيد والحالة.

`dokan-pro/includes/Refund/Refund.php:567-609,618-665,695-714,763-787,837-889,972-996`، `dokan-pro/includes/Refund/ProcessAutomaticRefund.php:60-74,90-119,148-187,201-203`، [Lite · includes/Order/RefundHandler.php 16-25](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/RefundHandler.php#L16-L25)، [Lite · includes/Order/RefundHandler.php 72-83](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/RefundHandler.php#L72-L83)، [Lite · includes/Order/RefundHandler.php 94-136](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/RefundHandler.php#L94-L136)، [Lite · includes/Order/RefundHandler.php 191-238](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/RefundHandler.php#L191-L238)، [Lite · includes/Order/RefundHandler.php 248-284](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/RefundHandler.php#L248-L284)

### FIN-12 · توزيع الرد النسبي والقيد العكسي

رد السطر يربط حصته بالعمولة السابقة، لا بنسبة عمولة المتجر الحالية وحدها. للإجمالي الصفري تعود الحصتان صفراً؛ خلافه حصة الإدارة = round((عمولتها/إجمالي السطر)×|الرد|)، والباقي للبائع. رد البائع يضم ضريبته وشحنه ويطرح رسم معالجة مسترداً إذا وفره filter (الافتراضي صفر). في Reverse Withdrawal يتطلب رداً لطلب له قيد عكسي، ويحسب حصة الإدارة من إجمالي الرد ناقص حصة payout. الكامل يسجل عمولة سابقة ناقص ردودها.

**حدود الدليل.** عندما يتجاوز الجزئي الباقي، الفرع يحسب commission−(previous+current) وهو سالب، ثم يرجع بلا credit. مثال 20−(15+8)=−3 فيتجاوز القيد رغم بقاء 5.

**اختبار مستقبلي.** عمولة 20، رد سابق 15، طلب جزئي جديد 8 ثم رد كامل؛ تتبّع الرصيد المتبقي.

[Lite · includes/Commission/Calculator.php 191-211](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/Calculator.php#L191-L211)، [Lite · includes/Commission/OrderCommission.php 130-181](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderCommission.php#L130-L181)، [Lite · includes/Commission/OrderRefundCommission.php 287-315](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderRefundCommission.php#L287-L315)، [Lite · includes/Commission/OrderRefundCommission.php 417-454](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderRefundCommission.php#L417-L454)، `dokan-pro/includes/ReverseWithdrawal.php:116-165`

**مثال استحقاق رد جزئي.** مع صافي سطر 100، حصة إدارة 15، ورد مقداره 40 بلا شحن أو ضريبة أو رسم، حصة الإدارة المستردة 6 وحصة البائع 34. في حساب مختلف حيث يدفع البائع رسم بوابة 3 على طلب إجماله 100، يطرح معالج Paystack 1.20 من حصة payout في رد 40، لتصير 32.80 إذا كان مدخل الحصة 34. مثال FIN-12 وFIN-14 لا يفترض أن دوال كل بوابة تعالج الرسوم بنفس الطريقة.

## التحصيل الخارجي وتسوية التحويلات

### FIN-13 · Stripe Express والتحويل أو تعليق الكسب

يرسل التحويل إلى connected account ويسجل transfer ID على الفرع ويتعامل مع الرصيد المستحق في مسار منفصل. عند تعذر الربط يُتحقق من earning موجب، وتسجل قيمة held وما أضيف للبائع وقد يختلفان، ويُعجل تاريخ إتاحة قيد البيع ويمسح cache. بعد اتصال البائع لا يسدد held تلقائياً افتراضياً لتفادي دفع ما أمكن سحبه يدوياً. عند اكتمال captured/succeeded تُعاد قراءة الطلب ويُطلب lock حسب الطلب والعملية والشحنة لمنع اكتمال دفع مكرر.

**حدود الدليل.** حارس إكمال القبض لا يثبت تلقائياً حماية كل عملية تحويل أو تجديد؛ نجاح التحويل الخارجي يسبق كتابة ID محلياً.

**اختبار مستقبلي.** بائع غير متصل يسحب ثم يصل حسابه؛ وصول إشعار القبض مع عودة المتصفح.

`dokan-pro/modules/stripe-express/includes/Processors/Payment.php:309-424,467-505,535-593,1183-1202`، [Lite · includes/Commission/OrderCommission.php 317-345](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission/OrderCommission.php#L317-L345)

### FIN-14 · Paystack بعد رد شرائي مقسوم

يطلب مرجع قبض الأب ويتحقق من المبلغ الموجب وألا يتجاوز مبلغ معاملة Paystack الأصلية. بعد رد حساب الإدارة يسجل قيد debit يعكس حصة سبق دفعها بالتقسيم. إذا دفع البائع الرسم، payout = max(0,حصة الرد − رسم البوابة × مبلغ الرد/إجمالي الطلب). مرجع مفقود أو Exception يخلف ملاحظة، والـException يُسجل كحالة تتطلب ردّاً يدوياً.

**حدود الدليل.** الدالة تلتقط Exception وتسجل ملاحظة؛ يجب مطابقة إثبات المزوّد قبل معاملة اكتمال الطلب كإثبات نقدي.

**اختبار مستقبلي.** مبلغ جزئي ورسوم على البائع، ثم غياب المرجع أو رفض المزوّد بعد موافقة محلية.

`dokan-pro/modules/paystack/includes/Refund/RefundHandler.php:35-95,108-142,162-178,197-217`

### FIN-15 · Razorpay وMangoPay واختلاف دلالة الحدث

يبني Razorpay تحويلاً إلى حساب البائع يتضمن المبلغ والعملة ورقم الطلب وحالة حجز. MangoPay يستقبل حدث تسوية خارجي. في Razorpay يكون on_hold إذا لم يكن الوضع INSTANT ويُحفظ transfer ID مع الحالة بعد قبول المزوّد. في MangoPay لا يعالج إلا TRANSFER/SUCCEEDED المرتبط بطلب وله transfer ID ولم يصل لحالة refunded؛ مبلغ الطلب يُشتق من (DebitedFunds−Fees)/100 ثم يُمرر للاسترداد.

**حدود الدليل.** افتراض القسمة على 100 في مسار MangoPay يحتاج مقارنة بقائمة العملات المدعومة؛ وجود transfer ID لا يعني إتاحته نقداً فوراً.

**اختبار مستقبلي.** تحويل delayed وآخر فوري، ثم إشعار رد MangoPay مكرر أو لا يشير إلى طلب.

`dokan-pro/modules/razorpay/includes/Order/Transferable.php:30-77,94-140`، `dokan-pro/modules/mangopay/includes/WebhookEvents/TransferRefundSucceeded.php:39-91`

## مطابقة الأرصدة ومعالجة الإخفاقات

### FIN-16 · كشف البائع وإعادة بناء العمولة

الكشف يبدأ برصيد اليوم السابق ويتحرك بمقدار debit−credit. إعادة توليد العمولة مهمة مستقلة عن تجميع الكشف. الكشف يرشح نوع القيد وحالة البيع والتاريخ ويستصحب رصيد الصفحات السابقة. المولد يعالج دفعات من 10، يستثني الأب والطلبات ذات الرد، يستدعي الربح ثم يخصم رسوم البائع، ويكتب net_amount أولاً ثم debit. إذا طابقت قيمة جدول الطلب ينهي قبل فحص قيد الدفتر.

**حدود الدليل.** توقف بين الكتابتين قد لا يصلحه التشغيل التالي. مفاتيح cache Pro تضيف أقواساً حول seller/admin، على خلاف مفاتيح Lite المقروءة؛ وفحص الأهلية بجدول الطلب لا يتحقق من الدفتر. ترتيب كشف الصفحة بواسطة balance_date وحده يستحق اختبار التساوي.

**اختبار مستقبلي.** احذف قيداً في fixture أو اجعله مختلفاً مع net صحيح، ثم كرر المطابقة؛ قارن رسماً دفعه البائع قبل وبعد regeneration.

`dokan-pro/includes/Reports/ReportStatement.php:129-170`، `dokan-pro/includes/Reports/StatementData.php:68-74,100-144`، `dokan-pro/includes/BackgroundProcess/RegenerateOrderCommission.php:59-85,97-178`، [Lite · includes/Commission.php 204-245](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission.php#L204-L245)، [Lite · includes/Commission.php 364-395](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Commission.php#L364-L395)

| حالة مراجعة | القيم التي تُقارن | كيف تقرأ الفرق |
|---|---|---|
| بيع متعدد البائعين | إجمالي الأب، تحصيل البوابة، مجموع الفروع وبنود الشحن والخصم والضريبة | لا تُدخل الأب والفرع بيعين منفصلين. تحقق من قواعد المستلم ومن الرصيد المستقل لكل بائع. BR-03، FIN-05، FIN-07 |
| دعم قسيمة يفوق العمولة | التزام البائع، ما يمكن تحويله من تحصيل العميل، دعم الإدارة | فرق موجب للبائع قد يكون التزام دعم قائم. FIN-03، FIN-13 |
| سحب وافقت عليه الإدارة | طلب السحب، credit، الرسم والمقبوض ومرجع الصرف المنفذ | سجل الموافقة يبرر خصم الرصيد ولا يثبت إيداع البنك. FIN-08–09 |
| رد جزئي بعد صرف الإيراد | refund ID، رد المزوّد، حصة الربح وحصة payout، credit/debit، مخزون | لا تفترض تساوي استرداد العميل وعكس صافي البائع. FIN-11–15 |
| قيد مفقود مع صافي طلب مطابق | رقْم البائع والطلب ونوع الحركة، المبلغ والحالة وتاريخ الإتاحة، الصف المقابل | تطابق dokan_orders لا يكشف قيداً مفقوداً أو فرعاً مكرراً بمفرده. FIN-07، FIN-16 |
| تكرار حدث أو توقف في المنتصف | هوية الفاتورة أو التحويل، سجل الطلب، الحالة قبل وبعد، كشف خارجي | تحقق من كل مرحلة منفصلة. حارس إتمام القبض لا يبرهن منع تكرار طلب تجديد. BR-08، FIN-11، FIN-13 |

**حد أدلة المطابقة.** كشف Dokan المقروء يعيد تجميع قيود النظام الداخلية. لم يُستورد كشف مستقل من معالج دفع أو بنك، ولم يُرصد قطع زمني أو استرجاع فعلي أو تسوية تكاليف صرف. لذلك لم تقاس المبالغ المتأخرة أو المكررة في متجر حقيقي.
