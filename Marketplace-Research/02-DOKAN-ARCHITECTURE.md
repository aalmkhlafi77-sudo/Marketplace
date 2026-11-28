# معمارية Dokan Pro 5.2.1 وعلاقته بـ Lite

**42 وحدة مسجلة، 25 ملف دخول مرفقاً و17 تعريفاً بلا ملف دخول مطابق.** يشمل Pro أيضاً خدمات تعمل من نقطة الدخول العامة، مثل الاسترداد والشحن والقسائم والإعلانات والتحرير. لذلك لا يصلح عدّ مجلدات modules لقياس وظائف المنتج. الدليل المحلي `dokan-pro/includes/Module.php:159-736,818-833` و`dokan-pro/dokan-pro.php:401-484`. في الإشارات أدناه تبدأ المسارات المحلية بعد `dokan-pro/`. المصدر المكمّل هو [Dokan Lite v5.2.1 بالالتزام المثبّت](https://github.com/getdokan/dokan/tree/caa2dc7557c018ab0c36e77460afeb78f14f2844). استُخدمت ملفات محددة منه. لم يتضمن ZIP المحلي Lite أو WordPress أو WooCommerce، ولم يُشغّل أي منها.

## الإقلاع وحدود المكونات

```mermaid
flowchart TD
    W[WordPress] --> C[WooCommerce]
    W --> L[Dokan Lite]
    C --> L
    L -->|dokan_loaded| P[Dokan Pro]
    P --> H[Hooks / filters]
    P --> M[Module registry]
    M --> G[Active options + plan + file]
    G --> I[Module instances]
    H --> UI[Dashboard / templates / blocks]
    H --> R[REST controller map]
    I --> UI
    I --> R
    H --> WC[WooCommerce CRUD]
    I --> DB[Extension tables and metadata]
```

| مرحلة | ما يفعله المصدر | موضع الدليل |
|---|---|---|
| تعريف البيئة | يعلن Pro رقم الإصدار ومتطلبات WooCommerce وDokan Lite، ويحمّل Composer ويشترك في حدث Dokan. يعلن توافق HPOS وCart/Checkout Blocks. الإعلان التعاقدي لا يثبت العمل على جميع التهيئات. | `dokan-pro.php:3-14,107-125,251-255` |
| تنشيط الإضافة | يستدعي Installer ثم استعادة أوضاع رفض المنتجات، ويحدّث rewrite عندما تتوفر التبعيات. إنشاء جداول بعض الوحدات تابع لتنشيط الوحدة ذاتها. | `dokan-pro.php:196-205`؛ `includes/Install/Installer.php:47-102`؛ `modules/rma/module.php:413-445` |
| إقلاع Pro | يحمل وظائف القسائم والطلبات والتقارير والتوافق، ثم actions/filters وحاوية الوحدات. بعض الخدمات مشروطة بالإدارة أو بتسجيل الدخول أو AJAX أو CLI. | `dokan-pro.php:265-276,315-370,401-484` |
| طبقة العرض | يحوّل قوالب التسجيل ومسارات القوالب، ويسجل assets وwidgets وإجراءات البريد. التسجيل في WordPress يختلف عن استدعاء القالب في طلب فعلي. | `dokan-pro.php:354-370,517-551,654-735` |
| REST | يمد خريطة Lite بمتحكمات المتاجر والقسائم والتقارير والإعلانات والاسترداد والشحن والطلبات اليدوية. متحكم تنويعات block مشروط بوجود صنف Lite. قد تضيف الوحدات متحكماتها إلى الخريطة نفسها. | `dokan-pro.php:354-356,625-632`؛ `includes/REST/Manager.php:16-53`؛ `modules/delivery-time/module.php:38-46,392-401` |
| الإعدادات | يسجل Pro مخططاً يمتد فوق Lite، بأقسام البائع والسحب والتحقق بالبريد والشحن والذكاء الاصطناعي. تسجل وحدات مخططها أو تستخدم hooks الحقول الأقدم. | `includes/Admin/Settings/Schema/ProSettingsSchema.php:19-83,192,438,977,1319,1612,1707`؛ `modules/color-scheme-customizer/module.php:23-60` |
| مجدول ومهام خلفية | مدير السحب يحدد دورات ويعالج المجدول لكل بائع، وتوظف متابعة المتجر cron والبريد. زمن التنفيذ وإعادة المحاولة يتعلقان ببيئة WordPress. | `includes/Withdraw/Manager.php:620-677,766-878`؛ `modules/follow-store/module.php:76-104` |

## دورة حياة الوحدة

1. يبني `get_all_modules` قائمة قابلة للترشيح، تشمل معرف الوحدة وملفها وصنفها والخطط. بعض الوحدات تعلن اعتماداً خارجيّاً بالاسم. وصف التبعية في السجل يختلف عن تحقق الوحدة منها. يظهر فحص Elementor في `modules/elementor/module.php:69-95`. السجل في `includes/Module.php:159-181,209-222,318-331`.
2. يقرأ المعرّفات المخزنة من خيار `dokan_pro_active_modules`، ويحوّل صيغ أسماء الملفات القديمة إلى المعرفات المعاصرة. مسار التحميل المعتاد يراجع الترخيص والخطة ووجود ملف الإدخال قبل إنشاء الصنف. ينشر حدث تنشيط للوحدات الجديدة ويسوّي المعرفات المحملة. `includes/Module.php:28,79-133,777-808,982-987`.
3. التفعيل يدمج الاختيار في القيمة المخزنة ويعيد محاولة التحميل. التعطيل يزيل المعرف من القائمة ويرسل حدث الوحدة وقت shutdown. هذا لا يثبت حذف الوثائق أو الجداول عند تعطيل كل وحدة. `includes/Module.php:880-894,906-936`.
4. REST الإداري يعرض الفرق بين المعلن والمتاح والنشط، ويتحقق من أعضاء القائمة باستخدام المتاح. القدرة الإدارية موروثة من Lite. لا توجد في الأرشيف قيم خطة أو خيار runtime تثبت أي وحدة فعالة لدى المستخدم. `includes/REST/ModulesController.php:9-52,87-104,115-142,165-183`؛ [Lite base guard](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/REST/DokanBaseAdminController.php#L26-L28).

## مسارات مترابطة

**تسجيل متجر ومنحه حق البيع.** يحدد Lite الأدوار المسموح بها حسب نوع النموذج والإعداد. بعد التحقق يكتب بيانات المتجر الأولية في usermeta ويطلق حدث البائع الجديد. يطبق hook مستقل سياسة التفعيل التلقائي/اليدوي. يربط Pro تصنيف المتجر بهذا الحدث. لا يكفي تسجيل حساب seller لإثبات صلاحية نشر جميع المنتجات. [نموذج التسجيل](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Registration.php#L107-L157)؛ [حفظ الملف](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Registration.php#L229-L284)؛ [سياسة التفعيل](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/functions.php#L1496-L1516)؛ `includes/StoreCategory.php:24-39`.

**حفظ منتج ضمن خطة البائع.** يسند Lite الحالة الافتراضية pending أو publish للبائع الموثوق ثم يطبق مرشحاً. يحافظ Pro على publish إذا وصلت إليه، وإلا يأخذ إعداد product_status من dokan_selling، وقيمته الافتراضية pending. `includes/Products.php:68,1156-1162`. يربط Pro hooks المحرر ونظام الرفض، وقد تتحقق وحدة خطة البائع من التصنيفات والصور عند الحفظ من REST أو النماذج القديمة. منتج الاشتراك الدوري المباع للمشتري وحدة أخرى معرفها vsp وملف إدخالها غائب. [سياسة حالة المنتج](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/functions.php#L533-L549)؛ `dokan-pro.php:441-445,459`؛ `modules/subscription/includes/classes/ProductLimits.php:48-158,402-513`؛ `includes/Module.php:524-535,563-575`.

**طلب واحد ومتاجر متعددة.** تجمع Lite البنود حسب مؤلف المنتج مع مرشح لإعادة تعيين البائع. عند بائع واحد تحفظ معرفه على الطلب الأصلي. عند أكثر من بائع تميّز الأصل بوجود أبناء وتنشئ WC_Order لكل مجموعة، وتنسخ بيانات العميل والدفع، ثم البنود والشحن والضرائب والقسائم وتحسب إجمالي الابن وتضبط الأصل. استرجاع مالك الطلب يبدأ من جدول المزامنة، ثم meta ثم البنود في الحالات الاحتياطية. مرحلة الشحن أو الاسترداد في Pro تستهلك هذه العلاقة. [تجميع البائعين](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/functions.php#L522-L543)؛ [قرار التقسيم](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/Manager.php#L896-L959)؛ [بناء الابن](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/Manager.php#L609-L666)؛ [إيجاد المالك](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/functions.php#L296-L352).

**الإرجاع والاسترداد عمليتان منفصلتان.** يتتبع RMA طلب العميل وبنود الإرجاع ومحادثته. خدمة Refund تتحقق من ملكية الطلب وتطبع المدخلات وتتحقق منها قبل كتابة طلب مالي. الموافقة تستدعي WooCommerce وتوجد معالجة للطلب الأب ورصيد البائع. اعتماد آلية التشغيل التلقائي مقيد بإعدادات وقدرة البوابة. `modules/rma/module.php:118-150,413-445`؛ `includes/Refund/Ajax.php:29-79`؛ `includes/Refund/Refund.php:567-695,837-920,972-1003`؛ `includes/Refund/ProcessAutomaticRefund.php:90-153`.

**اختيار التسليم وتسعيره وشحنه.** تعرض Delivery Time تقويم المواعيد وتحفظ الموعد في جدول، بينما Table Rate Shipping تخزن قواعد التسعير بالمنطقة والبائع وinstance الشحن. التتبع يرتبط لاحقاً بالطلب وبنوده. خلط هذه المعاني في حقل موحد يفقد موعد العميل والقيمة المالية والحالة التشغيلية. `modules/delivery-time/module.php:142-168,392-401`؛ `modules/delivery-time/includes/REST/TimeSlotApi.php:40-98`؛ `modules/table-rate-shipping/module.php:664-712`؛ `includes/Install/Installer.php:84-103`.

**دعم العميل ودعم البائع مساران مستقلان.** Store Support يسجل نوع منشور وحالات خاصة لرسائل العميل مع المتجر. Vendor Support يستخدم تذاكر وسجل حالات ومراسلات للتواصل مع الإدارة. اختلاف الأطراف يؤثر مباشرة في التفويض والاحتفاظ والتنبيهات. `modules/store-support/module.php:63-81,328-405`؛ `modules/vendor-support/includes/Installer.php:41-92`؛ `modules/vendor-support/includes/APIs/TicketsController.php:748-853`.

## قرار التصميم المستقل

في مشروع متعدد البائعين، يمكن تثبيت معرف البائع عند إنشاء بند الطلب، وحفظ طلب فرعي مستقل لكل بائع، وإبقاء الصلاحيات والتسوية خلف خدمات واضحة. تتقاطع الوحدات عبر أحداث مؤرخة تمنع إعادة التطبيق المزدوج. يستحق الاختبار انقطاع العملية بين إنشاء ابنين، وتغير ملكية المنتج بعد الشراء، واختلاف HPOS عن التخزين القديم. هذه قرارات مقترحة للمشروع الجديد. أسماء الكلاسات والـhooks والحقول السابقة أدلة وصفية فقط. لا تتوافر من الفحص الساكن نتائج أداء أو ضمان ذرية أو نجاح لعمليات دفع حقيقية.
