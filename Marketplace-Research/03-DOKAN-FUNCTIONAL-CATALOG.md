# الكتالوج الوظيفي لـ Dokan

يسجل Pro في هذه الحزمة 42 وحدة اختيارية. يوجد ملف الدخول المنصوص عليه في 25 منها. توجد خدمات أساسية إضافية ترتبط من نقطة الدخول العامة. يقيس هذا الجرد الأدلة الساكنة، ولا يساوي توفر الملف تنشيط الميزة لدى متجر فعلي. المسارات داخل dokan-pro/، والنطاق الرقمي يشمل طرفيه.

## السجل وملفات الدخول

|الوحدة / المعرّف|القدرة أو الوصف المعلن|الخطط في السجل واعتماداته الإضافية|دليل السجل والتنفيذ|
|---|---|---|---|
|WooCommerce Booking Integration (booking)|حجز منتج ذي سعة زمنية|business, enterprise؛ WooCommerce Bookings plugin|`dokan-pro/includes/Module.php:167-181`؛ `تعريف فقط؛ المسار المعلن الغائب modules/booking/module.php`|
|Color Scheme Customizer (color_scheme_customizer)|يسجل حقول لون الإدارة ويولّد مظهر لوحة البائع|starter, liquidweb, professional, business, enterprise|`dokan-pro/includes/Module.php:182-195`؛ `دخول مطابق dokan-pro/modules/color-scheme-customizer/module.php:23-37`|
|Delivery Time (delivery_time)|يربط اختيار موعد الطلب بفترات البائع وموقع التسليم ويضيف واجهة تقويم|starter, liquidweb, professional, business, enterprise|`dokan-pro/includes/Module.php:196-208`؛ `دخول مطابق dokan-pro/modules/delivery-time/module.php:34-55`|
|Elementor (elementor)|يتحقق من التبعيات ثم يحمّل تكامل قالب المتجر وأدوات المحرر|professional, business, enterprise؛ Elementor Free and Elementor Pro|`dokan-pro/includes/Module.php:209-222`؛ `دخول مطابق dokan-pro/modules/elementor/module.php:32-42`|
|Vendor Product Importer and Exporter (export_import)|استيراد وتصدير منتجات البائع|business, enterprise|`dokan-pro/includes/Module.php:223-235`؛ `تعريف فقط؛ المسار المعلن الغائب modules/export-import/module.php`|
|Follow Store (follow_store)|يربط المتابع بالمتجر ويجهز قائمة الحساب والبريد والمهام المجدولة|professional, business, enterprise|`dokan-pro/includes/Module.php:236-249`؛ `دخول مطابق dokan-pro/modules/follow-store/module.php:25-38`|
|Geolocation (geolocation)|بحث مكاني عن المتاجر والمنتجات|business, enterprise|`dokan-pro/includes/Module.php:250-262`؛ `تعريف فقط؛ المسار المعلن الغائب modules/geolocation/module.php`|
|EU Compliance Fields (germanized)|يربط حقول الامتثال بإعدادات البائع والنماذج والكتل|starter, liquidweb, professional, business, enterprise|`dokan-pro/includes/Module.php:263-275`؛ `دخول مطابق dokan-pro/modules/germanized/module.php:34-49`|
|Live Chat (live_chat)|دردشة العميل مع البائع|business, enterprise|`dokan-pro/includes/Module.php:276-289`؛ `تعريف فقط؛ المسار المعلن الغائب modules/live-chat/module.php`|
|Live Search (live_search)|يعرض اقتراحات بحث تفاعلية عبر widget وAJAX وإعدادات|professional, business, enterprise|`dokan-pro/includes/Module.php:290-303`؛ `دخول مطابق dokan-pro/modules/live-search/module.php:21-55`|
|PayPal Marketplace (paypal_marketplace)|دفع متعدد البائعين عبر PayPal|business, enterprise|`dokan-pro/includes/Module.php:304-315`؛ `تعريف فقط؛ المسار المعلن الغائب modules/paypal-marketplace/module.php`|
|Product Addon (product_addon)|ينتظر امتداد إضافات المنتجات ويسجل حقول المحرر وعرض الخيارات|professional, business, enterprise؛ WooCommerce Product Addon extension|`dokan-pro/includes/Module.php:316-330`؛ `دخول مطابق dokan-pro/modules/product-addon/module.php:19-40`|
|Product Form Manager (product_editor)|يربط مدير حقول نموذج المنتج بخريطة REST والإعدادات|starter, liquidweb, professional, business, enterprise|`dokan-pro/includes/Module.php:331-343`؛ `دخول مطابق dokan-pro/modules/product-editor/module.php:49-66`|
|Product Enquiry (product_enquiry)|استفسار عن منتج للبائع|business, enterprise|`dokan-pro/includes/Module.php:344-357`؛ `تعريف فقط؛ المسار المعلن الغائب modules/product-enquiry/module.php`|
|Product Q&A (product_qa)|أسئلة وأجوبة عامة للمنتج|business, enterprise|`dokan-pro/includes/Module.php:358-370`؛ `تعريف فقط؛ المسار المعلن الغائب modules/product-qa/Module.php`|
|Printful (printful)|تكامل طباعة عند الطلب|business, enterprise|`dokan-pro/includes/Module.php:371-384`؛ `تعريف فقط؛ المسار المعلن الغائب modules/printful/Module.php`|
|Report Abuse (report_abuse)|يحفظ بلاغ منتج ويربط واجهة العميل بمراجعة الإدارة والتنظيف عند حذف المنتج|professional, business, enterprise|`dokan-pro/includes/Module.php:385-396`؛ `دخول مطابق dokan-pro/modules/report-abuse/module.php:14-32`|
|Return and Warranty Request (rma)|يوصل سياسات الإرجاع بالطلبات وبنودها ومراسلاتها ومسارات البائع والعميل|professional, business, enterprise|`dokan-pro/includes/Module.php:397-410`؛ `دخول مطابق dokan-pro/modules/rma/module.php:21-42`|
|Seller Vacation (seller_vacation)|تعطيل استقبال الطلبات أثناء الإجازة|business, enterprise|`dokan-pro/includes/Module.php:411-424`؛ `تعريف فقط؛ المسار المعلن الغائب modules/seller-vacation/module.php`|
|ShipStation Integration (shipstation)|طباعة ملصقات عبر ShipStation|business, enterprise|`dokan-pro/includes/Module.php:425-438`؛ `تعريف فقط؛ المسار المعلن الغائب modules/shipstation/module.php`|
|Auction Integration (auction)|مزاد على منتج عبر امتداد خارجي|business, enterprise؛ WooCommerce Simple Auctions|`dokan-pro/includes/Module.php:439-453`؛ `تعريف فقط؛ المسار المعلن الغائب modules/simple-auction/module.php`|
|Single Product Multiple Vendor (spmv)|يربط نسخ منتجات البائعين بمنتج مصدر ويضيف اختيار العرض وإدراج نسخة|professional, business, enterprise|`dokan-pro/includes/Module.php:454-467`؛ `دخول مطابق dokan-pro/modules/single-product-multiple-vendor/module.php:15-33`|
|Store Reviews (store_reviews)|يسجل منشور تقييم متجر ويغذي قائمة التقييمات وقيمة التقييم وREST|professional, business, enterprise|`dokan-pro/includes/Module.php:468-481`؛ `دخول مطابق dokan-pro/modules/store-reviews/module.php:22-45`|
|Store Support (store_support)|يسجل تذكرة متجر كمنشور وحالات خاصة وحقولاً وتعليقات للتواصل مع العميل|professional, business, enterprise|`dokan-pro/includes/Module.php:482-495`؛ `دخول مطابق dokan-pro/modules/store-support/module.php:31-62`|
|Stripe Connect (stripe)|يربط Stripe Connect بآليات السحب وcheckout والطلبات|liquidweb, professional, business, enterprise|`dokan-pro/includes/Module.php:496-509`؛ `دخول مطابق dokan-pro/modules/stripe/module.php:31-64`|
|Product Advertising (product_advertising)|إعلان مدفوع لمنتج البائع|business, enterprise|`dokan-pro/includes/Module.php:510-521`؛ `تعريف فقط؛ المسار المعلن الغائب modules/product-adv/module.php`|
|Vendor Subscription (product_subscription)|يربط خطة البائع بحدود نشر المنتجات والتصنيفات ومعرض الصور|professional, business, enterprise|`dokan-pro/includes/Module.php:522-534`؛ `دخول مطابق dokan-pro/modules/subscription/module.php:29-76`|
|Store Stats (vendor_analytics)|إحصاءات أداء للمتجر|business, enterprise|`dokan-pro/includes/Module.php:535-546`؛ `تعريف فقط؛ المسار المعلن الغائب modules/vendor-analytics/module.php`|
|Vendor Staff Manager (vendor_staff)|تفويض مهام المتجر للموظفين|business, enterprise|`dokan-pro/includes/Module.php:547-560`؛ `تعريف فقط؛ المسار المعلن الغائب modules/vendor-staff/module.php`|
|Product Subscription (vsp)|بيع اشتراكات منتجات عبر WooCommerce Subscriptions|business, enterprise؛ WooCommerce Subscription Module|`dokan-pro/includes/Module.php:561-575`؛ `تعريف فقط؛ المسار المعلن الغائب modules/vendor-subscription-product/module.php`|
|Vendor Support (vendor_support)|يسجل واجهات تذاكر البائع مع الإدارة ورسائلها وسجل تغيّر الحالة|starter, liquidweb, professional, business, enterprise|`dokan-pro/includes/Module.php:576-586`؛ `دخول مطابق dokan-pro/modules/vendor-support/Module.php:35-52`|
|Vendor Verification (vendor_verification)|يربط طرق إثبات الهوية بطلبات ومرفقات ومراجع إداري ويغذي إحصاءات الإدارة|professional, business, enterprise|`dokan-pro/includes/Module.php:587-598`؛ `دخول مطابق dokan-pro/modules/vendor-verification/module.php:46-70`|
|Wholesale (wholesale)|بيع بالجملة لفئة مشترين|business, enterprise|`dokan-pro/includes/Module.php:599-611`؛ `تعريف فقط؛ المسار المعلن الغائب modules/wholesale/module.php`|
|Rank Math SEO (rank_math)|يصل محرر SEO بقدرات WP وبيانات المنتج ويهيئ تكامل Rank Math|professional, business, enterprise؛ Rank Math SEO (v1.0.80 or Later)|`dokan-pro/includes/Module.php:612-625`؛ `دخول مطابق dokan-pro/modules/rank-math/module.php:21-46`|
|Table Rate Shipping (table_rate_shipping)|يسجل طرق شحن وقواعد تعتمد على جدول أو مسافة مرتبطة بمنطقة وبائع|professional, business, enterprise|`dokan-pro/includes/Module.php:626-638`؛ `دخول مطابق dokan-pro/modules/table-rate-shipping/module.php:18-29`|
|MangoPay (mangopay)|يربط محافظ ومستفيدين وتسويات واسترداداً وأحداث MangoPay|professional, business, enterprise|`dokan-pro/includes/Module.php:639-651`؛ `دخول مطابق dokan-pro/modules/mangopay/module.php:29-43`|
|Min Max Quantities (order_min_max)|يفحص كمية وقيمة مشتريات المتجر عبر قواعد السلة وإعدادات المنتج والمتجر|professional, business, enterprise|`dokan-pro/includes/Module.php:652-664`؛ `دخول مطابق dokan-pro/modules/order-min-max/module.php:57-67`|
|Razorpay (razorpay)|يجهز الحساب المرتبط وبوابة Razorpay وإدارة الطلب والتحويل|professional, business, enterprise|`dokan-pro/includes/Module.php:665-677`؛ `دخول مطابق dokan-pro/modules/razorpay/module.php:46-66`|
|Seller Badge (seller_badge)|يسجل أحداث منح الشارات ومستوياتها ومكتسبات البائع|professional, business, enterprise|`dokan-pro/includes/Module.php:678-690`؛ `دخول مطابق dokan-pro/modules/seller-badge/module.php:44-71`|
|Stripe Express (stripe_express)|يوصل checkout ومعالج الأحداث وتأجيل المدفوعات إلى حسابات Stripe|professional, business, enterprise|`dokan-pro/includes/Module.php:691-703`؛ `دخول مطابق dokan-pro/modules/stripe-express/module.php:30-44`|
|Request for Quotation (request_for_quotation)|طلبات عرض سعر للشراء بالجملة|business, enterprise|`dokan-pro/includes/Module.php:704-716`؛ `تعريف فقط؛ المسار المعلن الغائب modules/request-for-quotation/module.php`|
|Paystack (paystack)|يصل Checkout ومعالج Webhook والسحب والاسترداد بمدير الطلبات|professional, business, enterprise|`dokan-pro/includes/Module.php:717-729`؛ `دخول مطابق dokan-pro/modules/paystack/module.php:35-47`|

## وظائف Pro خارج سجل الوحدات

تعرض كل خانة ملف تنفيذ ورمزاً أو أكثر لتتبع الكود. التوزيع إلى وظائف تحليلية في هذا القسم مستقل عن أسماء باقات المنتج. جميعها تعتمد على مضيف WordPress/WooCommerce/Lite.

|القدرة|المفاهيم|مرجع التنفيذ|اختبار قبول مقترح|
|---|---|---|---|
|تحرير المنتجات وتنويعاتها|منتج، تنويع|`dokan-pro/includes/Products.php:32-1159`|قواعد أنواع المنتج وفصل ملكية كل تنويع|
|مخطط محرر المنتجات|منتج، مخطط|`dokan-pro/includes/Product/FormSchema.php:31-788`|توافق النماذج القديمة مع الحقول الجديدة|
|التعديل الجماعي للمنتجات|دفعة، منتج|`dokan-pro/includes/ProductBulkEdit.php:28-601`|تفويض كل عنصر قبل الحفظ|
|عنوان ووصف SEO للمنتج|منتج، وصف|`dokan-pro/includes/ProductSeo.php:25-160`|تحديث SEO ضمن حدود مالك المنتج|
|SEO لصفحة المتجر|متجر، وصف|`dokan-pro/includes/StoreSeo.php:28-588`|تطبيع قيم الشبكات الاجتماعية|
|مشاركة رابط المتجر|متجر، رابط|`dokan-pro/includes/StoreShare.php:23-122`|استخدام رابط عام مستقر|
|ملف المتجر وأقسام الواجهة|متجر، ملف|`dokan-pro/includes/Store.php:22-287`|فصل بيانات العرض عن معلومات الدفع|
|مرشحات دليل المتاجر|متجر، تصفية|`dokan-pro/includes/StoreListsFilter.php:35-288`|حصر النتائج في المتاجر المناسبة|
|تصنيف المتاجر والبحث فيها|متجر، تصنيف|`dokan-pro/includes/StoreCategory.php:14-517`|إزالة رابط التصنيف عند حذف المتجر|
|ساعات عمل المتجر|متجر، نطاق يومي|`dokan-pro/includes/StoreTime/Settings.php:23-243`|العبور عبر منتصف الليل|
|التحقق بالبريد عند التسجيل|حساب، إثبات|`dokan-pro/includes/EmailVerification.php:37-492`|انتهاء رمز وإعادة إصدار إثبات|
|التسجيل والدخول الاجتماعي|هوية خارجية، مستخدم|`dokan-pro/includes/SocialLogin.php:21-719`|ربط الهوية والحساب الموجود|
|إعلانات الإدارة للبائعين|إعلان، متلق|`dokan-pro/includes/Announcement/Announcement.php:32-58`|تمييز قراءة كل متلقٍ|
|القسائم وحدود مشتريات البائع|قسيمة، بند، بائع|`dokan-pro/includes/Coupons/ValidationHandler.php:17-356`|احتساب حد البائع فور تطبيق القسيمة|
|قسائم الإدارة|قسيمة، جهة تمويل|`dokan-pro/includes/Coupons/AdminCoupons.php:25-1028`|حفظ ممول الخصم في الطلب|
|تقديم استرداد مالي|طلب، مسترد|`dokan-pro/includes/Refund/Ajax.php:29-150`|حماية حصة البائع والكمية المتبقية|
|موافقة الاسترداد ومزامنة الأب والرصيد|استرداد، قيد|`dokan-pro/includes/Refund/Refund.php:33-1091`|إعادة محاولة آمنة بعد رفض البوابة|
|اعتماد الاسترداد التلقائي بحسب البوابة|بوابة، استرداد|`dokan-pro/includes/Refund/ProcessAutomaticRefund.php:48-217`|مراجعة البوابات المستثناة قبل القرار|
|إنشاء طلب يدوي وتعديله بنطاق البائع|طلب، بائع، عميل|`dokan-pro/includes/REST/ManualOrdersController.php:44-440`|التحقق من مالك الطلب قبل التعديل|
|إتاحة الطلبات اليدوية حسب سياسة السوق|إعداد، بائع|`dokan-pro/includes/Dashboard/ManualOrders/Manager.php:30-134`|فصل الإذن العام عن أهلية المتجر|
|مناطق وطرق شحن منفصلة لكل متجر|منطقة، طريقة، متجر|`dokan-pro/includes/Shipping/ShippingZone.php:21-866`|الطريقة متاحة ضمن منطقة البائع|
|تتبع شحن بنود الطلب وإشعاراته|طلب، بند، شحنة|`dokan-pro/includes/Shipping/ShippingStatus.php:39-1527`|ربط الشحنة ببنود الطلب الصحيح|
|الشحن المجاني|حزمة شحن، قسيمة|`dokan-pro/includes/Shipping/FreeShippingHandler.php:107-314`|فحص أهلية كل حزمة بائع|
|جدولة دفعات السحب|بائع، جدولة، طلب سحب|`dokan-pro/includes/Withdraw/Manager.php:26-1414`|مقاومة تكرار أعمال الجدولة|
|حساب حدود السحب|رصيد، حد|`dokan-pro/includes/Withdraw/Limiter.php:38-84`|تغطية القيم الحدية|
|السحب العكسي وإشعار تجاوز الحد|بائع، ذمة|`dokan-pro/includes/ReverseWithdrawal.php:22-119`|الموازنة بعد الاسترداد|
|وسيلة سحب مخصصة|بائع، وسيلة|`dokan-pro/includes/CustomWithdrawMethod.php:24-441`|التفرقة بين إعداد المنصة وإعداد الحساب|
|احتساب رسوم البوابة وحصة الطلب الفرعي|رسوم، طلب فرعي، رصيد|`dokan-pro/includes/Payments/GatewayFeeHandler.php:16-148`|تقريب الكسور مع عدة بائعين|
|تقارير البائع وكشف الحساب والتصدير|كشف، طلب، بائع|`dokan-pro/includes/Reports.php:27-352`|حصر فترة التقرير بهوية البائع|
|تقارير الإدارة|مؤشر، سوق|`dokan-pro/includes/Admin/Reports/Manager.php:21-87`|منع جمع قيم الأب والأبناء مرتين|
|ضوابط المنتجات الرقمية|منتج، ملف|`dokan-pro/includes/DigitalProduct.php:22-145`|حق تنزيل منفصل عن حق تحرير المنتج|
|خصومات البائع|حملة، بند|`dokan-pro/includes/VendorDiscount/Controller.php:37-51`|تحديد ممول الخصم وترتيب تطبيقه|
|العلامات التجارية للمنتجات|علامة، منتج|`dokan-pro/includes/Brands/Manager.php:52-98`|حدود إسناد العلامة|
|تخصيص قائمة لوحة البائع|عنصر قائمة، دور|`dokan-pro/includes/MenuManager/Controller.php:23-39`|إخفاء العنصر مستقل عن تفويض الخدمة|
|رفض المنتج وإشعار البائع|منتج، قرار مراجعة|`dokan-pro/includes/ProductRejection/Manager.php:29-151`|تسجيل سبب الرفض وإعادة التقديم|
|مراجعات المنتجات في لوحة البائع|مراجعة، منتج|`dokan-pro/includes/Review.php:23-964`|التحقق من ملكية المنتج عند المعالجة|
|تكامل مساعدات إنشاء المحتوى|مزود، طلب توليد|`dokan-pro/includes/Intelligence/Manager.php:20-23`|فصل بيانات كل متجر عند استدعاء المزود|
|تشغيل أعمال الخلفية|مهمة، نتيجة|`dokan-pro/includes/BackgroundProcess/Manager.php:26-68`|إعادة محاولة عمل مكتمل جزئياً|
|تحرير وضع الكتالوج|منتج، وضع عرض|`dokan-pro/includes/CatalogModeProductInlineEdit.php:20-62`|إعادة فحص قابلية الشراء في الخادم|
|تكامل محرر الكتل|كتلة، سياق|`dokan-pro/includes/Blocks/Manager.php:28-67`|اختلاف صفحة المتجر عن checkout|
|إعدادات المتجر عبر API|بائع، إعداد|`dokan-pro/includes/SettingsApi/Manager.php:19-33`|تدقيق حدود الحقول المسموح بتغييرها|
|مخطط إعدادات السوق|قسم، اعتماد، خيار|`dokan-pro/includes/Admin/Settings/Schema/ProSettingsSchema.php:19-2007`|ترحيل إعدادات قديمة دون فقد القيم|
|سجل الوحدات والتفعيل والتعطيل|وحدة، خطة، خيار|`dokan-pro/includes/Module.php:66-985`|الفرق بين المتاح والنشط والمعلن|
|تسجيل حزم واجهة الإدارة والبائع|حزمة، شاشة|`dokan-pro/includes/Assets.php:16-658`|تحميل ملفات الشاشة الخاصة بالمستخدم|
|إدارة حالة الوحدات بأوامر CLI|وحدة، حالة|`dokan-pro/includes/CLI/ModuleCommand.php:70-435`|تطابق أثر الحالة مع تغييرها من الإدارة|
|مزامنة ملخص الطلب وإخفاء بيانات العميل|طلب، ملخص، مشتري|`dokan-pro/includes/function-orders.php:14-139`|مزامنة دون فقد سياق الطلب الفرعي|
|ربط العمولات المركبة وسياسة السحب|سياسة عمولة، بائع|`dokan-pro/includes/Hooks.php:20-98`|قيمة عمولة ثابتة ونسبية معاً|
|واجهات الصفحات بالرمز القصير|صفحة، متجر|`dokan-pro/includes/Shortcodes/Shortcodes.php:21-34`|حصر البيانات في سياق الصفحة|
|تجميع متحكمات REST الخاصة بالمنصة|متحكم، مسار|`dokan-pro/includes/REST/Manager.php:16-19`|توافر الكلاس عند تبديل إصدار Lite|
|أقسام لوحة البائع والتنقل|بائع، شاشة|`dokan-pro/includes/Dashboard/Dashboard.php:28-95`|اختلاف اللوحة باختلاف القدرات|

## نطاق الواجهات الإضافية

فيما يأتي فهرس كل صنف تحت includes/REST، بما في ذلك الأصناف الموروثة. يورد مرجع تعريف الصنف أو دالة التسجيل ومجموعة العمليات المحلية، ولا يفترض أن كل صنف مسجل في كل طلب أو أن كل دالة مسار مستقل. انظر خريطة التسجيل في `includes/REST/Manager.php:16-53`.

|المتحكم|الموضع|عمليات محلية منتقاة|
|---|---|---|
|AdminReportEarningsController|`dokan-pro/includes/REST/AdminReportEarningsController.php:23`|register_routes (55)، get_export_columns (91)، get_summary (225)، get_earnings (250)، get_query_args (272)، get_earning_type_label (299)، get_earning_source (324)، get_earning_details (341)|
|AdminReportLogsController|`dokan-pro/includes/REST/AdminReportLogsController.php:21`|register_routes (53)، get_export_columns (77)، get_query_args (204)، get_report_logs (231)، prefetch_orders_and_vendors (343)|
|AdminReportStatsController|`dokan-pro/includes/REST/AdminReportStatsController.php:18`|register_routes (34)، get_summary (69)، get_overview (114)، get_net_sales (234)، get_commission_earned (271)، get_stats_data (308)، get_order_count (338)، get_vendor_data (379)|
|AnnouncementController|`dokan-pro/includes/REST/AnnouncementController.php:20`|register_routes (80)، get_object (306)، get_items (317)، get_item (375)، create_item (392)، update_item (412)، delete_announcement (432)، restore_item (452)|
|ChangeLogController|`dokan-pro/includes/REST/ChangeLogController.php:15`|register_routes (30)، get_change_log (49)|
|CouponController|`dokan-pro/includes/REST/CouponController.php:13`|register_routes (49)، get_object (127)، validation_before_create_item (143)، validation_before_update_item (168)، validation_before_delete_item (197)، get_item (266)، get_formatted_item_data (299)، filter_writable_props (448)|
|DashboardController|`dokan-pro/includes/REST/DashboardController.php:19`|register_routes (42)، get_profile_progressbar (77)|
|LogsController|`dokan-pro/includes/REST/LogsController.php:12`|register_routes (26)، get_logs (124)، export_logs (152)|
|ManualOrderActionsController|`dokan-pro/includes/REST/ManualOrderActionsController.php:21`|register_routes (42)، check_order_authorization (111)، get_item (148)، handle_order_action_item (174)، get_available_order_actions_for_order (203)، process_order_action (233)|
|ManualOrderNotesController|`dokan-pro/includes/REST/ManualOrderNotesController.php:21`|check_order_authorization (44)، create_item (149)، update_note_author (178)|
|ManualOrderShippingMethodsController|`dokan-pro/includes/REST/ManualOrderShippingMethodsController.php:22`|register_routes (34)، get_items (84)|
|ManualOrdersController|`dokan-pro/includes/REST/ManualOrdersController.php:21`|get_formatted_item_data (119)، get_items (138)، get_item (153)، create_item (174)، update_item (189)، delete_item (210)، save_object (263)، sync_order_and_balance (341)|
|MenuManagerController|`dokan-pro/includes/REST/MenuManagerController.php:17`|register_routes (33)، get_items (63)، create_item (89)|
|ModulesController|`dokan-pro/includes/REST/ModulesController.php:11`|register_routes (25)، module_toggle_request_args (64)، validate_modules (87)، get_items (115)، activate_modules (165)، deactivate_modules (180)|
|PaymentGatewaysController|`dokan-pro/includes/REST/PaymentGatewaysController.php:18`||
|ProductController|`dokan-pro/includes/REST/ProductController.php:18`|register_routes (27)، get_linked_products (130)، duplicate_product (183)|
|ProductRejectionController|`dokan-pro/includes/REST/ProductRejectionController.php:26`|register_routes (70)، can_manage_products (93)، reject_product (114)|
|ProductVariationBlockController|`dokan-pro/includes/REST/ProductVariationBlockController.php:17`|register_routes (33)، get_item (61)|
|ProductVariationController|`dokan-pro/includes/REST/ProductVariationController.php:21`|register_routes (47)، get_object (131)، get_items (143)، validation_before_create_item (208)، validate_batch_items (232)، delete_item (549)، batch_items (984)، check_batch_limit (1065)|
|ProductVariationControllerV2|`dokan-pro/includes/REST/ProductVariationControllerV2.php:23`|register_routes (52)، resolve_variation_payload_before_validation (191)، create_item (369)، update_item (391)، delete_item (413)|
|RefundController|`dokan-pro/includes/REST/RefundController.php:18`|register_routes (47)، get_items (217)، determine_refund_method (288)، approve_item (302)، cancel_item (357)، delete_item (387)، batch_items (427)، format_collection_response (727)|
|ReportStatementController|`dokan-pro/includes/REST/ReportStatementController.php:18`|register_routes (45)، get_items (94)، get_summary (127)، export_statement (153)|
|ReportsController|`dokan-pro/includes/REST/ReportsController.php:10`|register_routes (31)، get_report_summary (172)، get_sales_overview (195)، get_top_selling (228)، get_top_earners (248)|
|ReviewsController|`dokan-pro/includes/REST/ReviewsController.php:21`|register_routes (43)، is_valid_store (213)، get_reviews (271)، is_valid_rating (333)، create_item (352)، update_review_status (399)، get_status (451)، get_total_count (477)|
|ShippingStatusController|`dokan-pro/includes/REST/ShippingStatusController.php:18`|register_routes (29)، get_shipping_status (118)، get_items_by_order (156)، create_item_by_order (191)، get_item (223)، update_item (246)، delete_item (326)|
|SiteHealthController|`dokan-pro/includes/REST/SiteHealthController.php:17`|register_routes (40)، get_site_health (60)|
|StoreCategoryController|`dokan-pro/includes/REST/StoreCategoryController.php:9`|register_routes (58)، get_items (91)، get_default_category (109)، set_default_category (128)|
|StoreController|`dokan-pro/includes/REST/StoreController.php:19`|register_routes (26)، update_vendor_status (140)، batch_update (176)، get_store_stats (252)، send_email (327)، get_current_visitor_information (353)|
|TaxClassesController|`dokan-pro/includes/REST/TaxClassesController.php:18`||
|TaxesController|`dokan-pro/includes/REST/TaxesController.php:18`||
|ToolsController|`dokan-pro/includes/REST/ToolsController.php:12`|register_routes (48)، regenerate_order_commission (143)، check_duplicate_suborders (156)، rewrite_product_variations_author (174)، get_distance_btwn_address (187)، format_response (209)|
|VendorShippingController|`dokan-pro/includes/REST/VendorShippingController.php:13`|register_routes (19)، get_items (281)، get_item (317)، get_policy (339)، update_item (360)، update_policy (440)، get_methods (473)، create_method (490)|
|WithdrawControllerV2|`dokan-pro/includes/REST/WithdrawControllerV2.php:13`|register_routes (22)، get_withdraw_disbursement (74)، save_withdraw_disbursement (155)، save_withdraw_disbursement_disable_status (173)|

## مساحات تفتقر إلى دليل كامل

دعم الموظفين وبيع الجملة والإعلان والاستفسار وRFQ والاستيراد ليست تطبيقات كاملة مثبتة في هذا ZIP. قد تبقى لها تكاملات محيطة أو ترجمات أو صور؛ أدلة التسجيل أعلاه تثبت وصف الميزة. غياب ملف الدخول لا يثبت إلغاء المنتج التجاري أو انعدام حزمة أخرى. تراخيص حساب أو خطة حقيقية لم تفحص. WP/WooCommerce core غير مرفقين وطبقة Lite منفصلة بمصدرها المثبت.

الملف `evidence/arch-rows.json` يورد لكل صف المنطق والتبعيات والقواعد والمخاطر والتصميم المستقل والاختبار المستقبلي، بما فيها الصفوف ذات السجل فقط.
