# خريطة التبعيات وحدود التكامل

هذا التقرير يميز ملكية السلوك في البيئة الأصلية عن البديل المفاهيمي المقترح. تفاصيل الأدلة والتدفقات في 02–09، ودليل المصدر لكل وظيفة في المصفوفة 11. الأسهم هنا تبعيات برمجية أو استدعاءات، وليست ترتيب تركيب مضموناً.

## الخريطة الحالية

```mermaid
flowchart TD
    Pro["Dokan Pro 5.2.1"] --> Lite["Dokan Lite 5.2.1 — مرجع GitHub مثبت"]
    Pro --> WC["WooCommerce — مصدره غير مرفق"]
    Pro --> WP["WordPress — مصدره غير مرفق"]
    Lite --> WC
    Lite --> WP
    WC --> WP
    Theme["WoodMart 8.4.1"] --> WP
    Theme --> WC
    Theme --> Core["WoodMart Core 1.1.6 — ZIP مرفق"]
    Core --> WP
    Theme --> Adapter["Dokan UI integration hooks"]
    Adapter --> Lite
    Adapter -. "وظائف اختيارية" .-> Pro
    Theme -. "adapters" .-> Builders["Elementor / WPBakery / Gutenberg"]
    Pro --> Gateways["Payment SDKs + external APIs"]
    WP --> Store["options / users / posts / meta / capabilities / scheduler"]
```

لا توجد في الملفات نواة مستقلة يمكن فصل مجلدها وتشغيله. Pro يركب على lifecycle وservices من Lite وWooCommerce وWordPress، وWoodMart يعيد تركيب العرض والتخصيص فوقها. **WoodMart ليس طبقة عرض خالصة**؛ توجد فيه أيضاً قواعد خصم الكميات والهدايا واستعادة السلة وغيرها كما يثبت التقرير08. الاستقلال يتطلب إعادة تعريف العقود والكيانات والقواعد، وليس تغيير أسماء namespaces.

## نقاط تكامل WoodMart مع Dokan المثبتة

| نقطة التكامل | السلوك الذي يملكه WoodMart | ما يظل مملوكاً لدوكان/ووكومرس | الدليل |
|---|---|---|---|
| Dashboard wrapper | تغليف واجهة التاجر داخل layout theme | التنقل والصلاحيات والعمليات | `woodmart/inc/integrations/dokan.php:12–35` |
| صور منتجات Dokan | السماح بخصائص img وdata-src/data-srcset | استرجاع بيانات الصور والمنتج وأهلية عرضه | الملف نفسه `:38–58` |
| Geolocation Mapbox | إزالة مواضع hooks قديمة وعرض المرشحات والخريطة في موضع آخر بشرط توفر الدوال | استخراج المواقع وتنفيذ البحث الجغرافي | الملف نفسه `:61–116`؛ ملف دخول geolocation غير مرفق في Pro |
| Shipping estimate | تحديد أول shipping package يحمل seller_id المطابق لـpost_author المنتج؛ وإلا إبقاء الفهرس الأصلي | إنشاء الحزم والأسعار والطرق | الملف نفسه `:119–145` |
| Enqueue/dashboard mode | أصول وتنسيق بحسب واجهة البائع | قرار وجود لوحة دوكان وتنفيذها | `woodmart/inc/enqueue.php:352–360` |

تعرّف عينة Pro دالة `dokan_pro()` (`dokan-pro/dokan-pro.php:833`)، واسم الدالة غير حساس لحالة الأحرف في PHP؛ لذلك لا يعد اختلاف كتابته عن `function_exists('Dokan_Pro')` عند `:68` خللاً. القيد المثبت هو عدم إرفاق تنفيذ geolocation وخدماته كاملة، لا اختلاف حالة الأحرف.

## ملكية الوظائف والبديل المستقل

| الوظيفة | WordPress | WooCommerce | Dokan Lite/Pro | WoodMart | وجهة الاستقلال المقترحة |
|---|---|---|---|---|---|
| الحسابات والمصادقة | users/login/capabilities | ربط العميل | دور seller وسياسات vendor | نماذج ومظهر، وCore social adapters | Security + Identity contracts |
| ملف المتجر واعتماده | users/meta/options | — | Lite store model؛ Pro verification | عرض وتنسيق الصفحة | Core Vendors + Verification في Pro |
| المنتج والمتغيرات والمخزون | posts/meta/taxonomy أساساً | منطق المنتج والمخزون والسعر | ملكية التاجر ومراجعة/إضافات المنتج | cards/gallery/swatches/builders | Core Catalog + Inventory |
| السلة والدفع والطلب | بيئة hooks/storage | دورة التجارة الأساسية | التقسيم وربط التاجر/عمولاته | نماذج checkout وعرض السلة | Core Checkout + Orders |
| العمولة والأرباح | تخزين/أحداث | بنود/ضرائب/خصومات | Lite calculation؛ Pro plan/payment refinements | عرض فقط | Rules للحسم وFinance للترحيل |
| الضرائب | بعض إعدادات البيئة | قواعد وحساب tax | توزيع وملكية مبالغ وحالات خاصة | ملصقات ومظهر | Tax policy boundary؛ المرجع القانوني منفصل |
| الاسترداد | تخزين وصلاحيات | refund object وgateway integration | Pro workflow؛ Lite order/balance effects | واجهة العرض | Core Returns + Finance Refunds |
| السحب | cron/options/auth | إجمالي الطلبات ومزود الدفع | Lite withdrawal ledger؛ Pro automation/gateways | لا يملك صرف المستحقات | Finance Payouts |
| الشحن | options/meta | packages/rates/zones أساساً | شحن التاجر والتتبع وتسعير إضافي | تقدير بصري وربط package | Core Fulfillment + shipping adapters |
| الاشتراك | users/meta/cron | شراء product وorder، ومزود recurring عند الحاجة | Pro vendor subscription entitlement | عرض الباقة/المنتج | Pro Membership + Rules Entitlements |
| الدعم وRMA والبلاغات | storage/auth/hooks | ربط order/item | Pro workflows | presentation | Pro Case Management |
| المفضلة والمقارنة | حسابات/بيانات أو cookies | معلومات المنتج | ليست وظيفة مالية لدوكان | محرك تفاعل وواجهات | UI Experience services مع ملكية صريحة للبيانات |
| خصومات الكميات والهدايا | تخزين الخيارات والخطافات | Cart/pricing integration | قد تتداخل مع خصم المتجر واحتساب عمولته | وحدات تجارية فعلية داخل Theme، وليست مجرد نص السعر | Core/Pro Promotions + Rules؛ العرض فقط في UI |
| البحث والفلاتر | query/taxonomy | attributes/product visibility | تقييد vendor عند وجوده | AJAX/PJAX/widget integration | Catalog Search query contract + UI state |
| القوالب والصفحات الديناميكية | post types/options/meta | سياق المنتج/التصنيف/الحساب | سياق المتجر ولوحة البائع | layouts/header/options/builders | UI Content + Rules Conditions |
| الترجمة وRTL | locale/gettext/is_rtl | نصوص وقوالب | ترجمة النصوص | logical CSS/locale integrations | UI localization contracts |
| الإشعارات | hooks/mail/scheduler | أحداث الطلب | إدارة إشعارات وتعليقات تجارية | رسائل تفاعل للمتصفح | Application Events + Notifications adapters |
| الاستيراد والتصدير | صلاحيات/تخزين | بيانات تجارية حسب المسار | Lite export سحب؛ Pro export-import module المعلن غير مرفق | theme settings/demo import | عقود منفصلة للتجارة ولتهيئة UI |

التبعية المذكورة تعني مسؤولية أو coupling رُصدت، ولا تقرر أن كل APIs التابعة فُحصت. خصوصاً حساب الضرائب وحجز المخزون والدفع القياسي تحتاج مصادر WooCommerce غير المرفقة.

## التداخلات التي ينبغي حلها قبل الاستقلال

1. **التفاعل مع المنتج**: wishlist/compare/quick view في Theme؛ إدارة ملكية المنتج وحدوده في Dokan؛ السلوك التجاري في WooCommerce. المستقبل يحتاج view model يحدد البيانات العامة ويمنع تسريب بيانات البائع الخاصة، مهما اختلف تصميم البطاقة.
2. **الخصومات والتسعير**: كوبون عميل، خصم يموله التاجر أو المدير، خصائص/إضافات المنتج، عمولة الباقة، وعرض السعر. لا يحق لقالب العرض تحديد أثر مالي؛ يكون المصدر التجاري واحداً مع breakdown قابل للتفسير.
3. **الصفحات وشروط العرض**: Layout conditions وstore settings وentitlements قد تخفي عنصراً. إخفاء العنصر لا يمنح صلاحية ولا يمنع API؛ تبقى Security منفصلة.
4. **الشحن**: display estimator يختار package؛ تقسيم التجارة ينشئ package؛ provider يحسب rate. لا تكفي هوية التاجر وحدها إذا كان للمستقبل أكثر من package للتاجر نفسه.
5. **الاستيراد**: استيراد demos/options ليس استيراد كتالوج تجاري أو دفتر مالي. لا توحدهما transaction أو privilege واحد.

## خريطة الفصل المفاهيمية

```mermaid
flowchart LR
    Channels["Admin / Vendor / Customer UI"] --> SDK["SDK / API contracts"]
    SDK --> Sec["Security — هوية ونطاق مورد"]
    SDK --> Core["Core — Catalog / Checkout / Orders / Vendors"]
    Core --> Rules["Rules — سياسات وإصدارات"]
    Core --> Finance["Finance — استحقاق وقيود وصرف"]
    Pro["Pro — Cases / Subscription / Extensions"] --> Core
    Pro --> Rules
    Pro --> Finance
    UI["UI Customization — محتوى وتخطيط وTokens"] --> SDK
    Core --> Ports["Storage / Search / Tax / Shipping / Events ports"]
    Finance --> PSP["Payment & payout adapters"]
```

هذه الحدود توصية هندسية، وليست استخراجاً لكلاسات قائمة. لا تفرض microservices أو تقنية تخزين أو لغة أو framework. القرار المرحلي المطلوب هو اعتماد المسؤوليات والمصطلحات والفجوات قبل تصميم العقود التفصيلية.
