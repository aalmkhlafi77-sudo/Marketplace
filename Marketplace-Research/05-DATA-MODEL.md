# نموذج البيانات وحدود الملكية

يغطي الملحق 20 جدولاً مميزاً لها 21 موضع إنشاء في Pro المحلي، وسبعة جداول تظهر في مثبّت Lite الرسمي أو المساعد المستدعى منه عند الالتزام المثبّت. تشمل المصادر WordPress metadata وWooCommerce CRUD أيضاً. العدد لا يصف جداول موقع حقيقي؛ النسخة السابقة، الوحدات النشطة، مسار الهجرة وHPOS تؤثر في الحالة. مسارات Pro تبدأ بعد dokan-pro/، وروابط Lite مثبتة.

## كيف تتصل البيانات في التطبيق

| المجموعة | المالك وعلاقاتها | الدليل وحدود الاستدلال |
|---|---|---|
| حساب المتجر | المتجر ملف usermeta مرتبط بمعرف WP_User للبائع، وله اسم مكرر للقراءة، ويمكن تصنيفه بـstore_category. الموظف قد يُترجم إلى معرف البائع من usermeta. | [Lite Registration](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Registration.php#L229-L284)، [Lite identity resolution](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/functions.php#L52-L65)، `includes/StoreCategory.php:51-69,168-175`. |
| منتج وعروض متعددة | المنتج تابع لمؤلف في WP. يسند SPMV نسخ المنتجات إلى معرف ربط ويحتفظ بالبائع وحالة الظهور والحذف. سعر WooCommerce ومخزونه يحتاجان طبقة بيانات المنتج؛ خريطة المنتج وحدها لا تحتويهما. | [Lite seller grouping](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/functions.php#L522-L543)، `modules/single-product-multiple-vendor/module.php:139-155,168-209`. |
| الطلب وحصص البائعين | طلب WC له بنود ودفع، إما بائع مباشر أو أبناء، لكل ابن بائع واحد وعلاقة أب. تحتفظ Lite بجدول المزامنة والقيم الصافية وملخص التحليلات. تعمل دوال HPOS على اختيار مخزن الطلب وmeta؛ لا يصلح افتراض wp_posts لكل الطلبات. | [Lite split](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Order/Manager.php#L896-L959)، [Lite HPOS routing](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Utilities/OrderUtil.php#L188-L215). |
| الاسترداد والسحب | refund يرتبط ببائع وطلب وكميات وقيم بنود وقرار، والسحب يملك وسيلة ومبلغاً وحالة. قيود رصيد البائع تحمل نوع معاملة وتاريخي القيد والتوفر. جدول reverse withdrawal مستقل. | [Lite financial tables](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Install/Installer.php#L348-L470)، `includes/Refund/Refund.php:763-920,972-1003`. |
| عناوين وشحن | منطقة ومواقعها وطرقها مرتبطة بالبائع؛ قواعد التسعير تتبع instance ومنطقة، ومواعيد التسليم والتتبع تتبع الطلب والبائع. حقلا item_id وitem_qty للتتبع نصيان في DDL الأصلي. | `includes/Install/Installer.php:47-67,84-104`؛ `modules/delivery-time/module.php:149-163`؛ `modules/table-rate-shipping/module.php:664-711`. |
| ما بعد البيع | طلب RMA يوصل طلب WC ببائع وعميل، ويملك عدة بنود وكميات وعدة رسائل. نموذج تذكرة دعم البائع يستخدم جداول خاصة للرسائل وسجل الحالة، ودعم المتجر للمشتري يستخدم منشوراً يؤدي دور التذكرة. | `modules/rma/module.php:413-445`؛ `modules/vendor-support/includes/Installer.php:41-92`؛ `modules/store-support/module.php:328-416,802-803`. |
| سمعة وثقة | تقييم متجر منشور مع meta للتقييم؛ متابعة تربط بائعاً ومتابعاً؛ بلاغ يربط المنتج والبائع بالعميل أو بيانات المبلّغ. الشارة لها مستويات، والاكتساب يخص بائعاً ومستوى مع قيد فريد على الزوج. | `modules/store-reviews/module.php:157-181`؛ `modules/follow-store/includes/class-dokan-follow-store-install.php:80-91`؛ `modules/report-abuse/module.php:181-198`؛ `modules/seller-badge/includes/Installer.php:41-77`. |
| تحقق البائع | طريقة التحقق كيان رئيسي تطلبه طلبات متعددة، يسجل الطلب المراجع ومعرّفات الوثائق والحالة. ينص DDL على FK من method_id وحذف تابع، وهو دليل على التعريف المقصود، ولا يثبت نتيجة تطبيقه في قاعدة الإنتاج. | `modules/vendor-verification/includes/Installer.php:33-65`. |
| إعلان إداري | يسجل Pro نوع منشور الإعلان بينما يسجل جدول Lite المتلقي والمنشور وحالة القراءة. | `includes/Announcement/PostType.php:22-45`؛ [Lite announcement recipients](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Install/Installer.php#L397-L408). |

## نموذج مستقل مقترح

الرسم يبين العلاقات التجارية المقترحة. يمكن اختيار أسماء وتصميم تخزين مختلفين، ويحتوي الملحق اللاحق على أسماء الأصل لأغراض التدقيق فقط.

```mermaid
erDiagram
    Merchant ||--o{ Membership : grants
    Account ||--o{ Membership : holds
    CatalogItem ||--o{ Offer : describes
    Merchant ||--o{ Offer : sells
    CheckoutOrder ||--|{ SellerOrder : groups
    Merchant ||--o{ SellerOrder : fulfills
    SellerOrder ||--|{ LineSnapshot : contains
    Offer ||--o{ LineSnapshot : priced_at_purchase
    SellerOrder ||--o{ Shipment : ships
    SellerOrder ||--o{ ReturnCase : references
    ReturnCase ||--o{ ReturnLine : requests
    LineSnapshot ||--o{ ReturnLine : limits
    SellerOrder ||--o{ Allocation : allocates
    Allocation ||--o{ LedgerPosting : posts
    Merchant ||--o{ Disbursement : receives
    Disbursement ||--o{ LedgerPosting : settles
```

| قرار تصميم مستقل | قاعدة سلامة مقترحة | اختبار قبول مستقبلي |
|---|---|---|
| هوية الحساب منفصلة عن المتجر والعضوية | يمنع تكرار عضوية الشخص بالمتجر. يحدد التفويض دور العضو ونطاق العملية. | الشخص نفسه عميل في متجر وموظف في آخر. |
| تعريف منتج مشترك وعرض قابل للشراء لكل بائع | يملك العرض سعراً ومخزوناً وسياسة تنفيذ. يحتفظ بند البيع بالعملة والسعر والضريبة وسعر الخصم وقت الشراء. | لا تغير إعادة التسعير أو نقل العرض فواتير سابقة. |
| طلب رئيسي وحصة لكل بائع | يحظر تكرار حصة البائع في محاولة checkout الواحدة. يساوي مجموع الحصص ما احتسب على العميل وفق قاعدة تقريب واحدة. | انقطاع بعد حفظ الأب وقبل حفظ آخر ابن. |
| ذمم ورسوم وقيود منفصلة | يملك القيد مصدراً ومعرف تكرار وعملة واتجاه مدين/دائن. يحجز السحب المبلغ قبل الإرسال. | نفس الإشعار مرتين، ثم استرداد بعد التسوية. |
| شحنة وبنود كمية | يربط جدول وسيط كل شحنة ببنود حصة واحدة والكميات الفعلية. | شحنة جزئية تليها شحنة تكميلية ثم إلغاء بند. |
| إرجاع ونزاع واسترداد مالي | لا تتجاوز الكمية المرتجعة صافي الكمية المشتراة؛ يقدم اعتماد خدمة العملاء إذناً مالياً مستقلاً. | استرداد جزئي متكرر يتجاوز صافي بند سابق. |
| مستندات تحقق منفصلة عن الرابط العام | سجل مالك النطاق والمراجع وفترة الاحتفاظ؛ افصل ملف الإثبات عن صور الكتالوج. | تفويض القراءة ثم انتهاء الصلاحية وحذف الوثيقة وفق السياسة. |
| اشتراك وخطة وتذاكر | للخطة استحقاقات مؤرخة؛ التذكرة لها أطراف ورسائل وتاريخ تغيّر. | انتهاء الاستحقاق أثناء تعديل منتج وتغير الموظف المكلف بالتذكرة. |

## استكمال ملكية بيانات WooCommerce من المصدر الرسمي

بحث تكميلي منفصل عن توزيع Pro: في Commit WooCommerce `9a7d52a603ac7a8ef87398b703bc74442cfb25f3` تفصل HPOS أربعة مخازن: orders وaddresses وoperational data وmeta، مع جدول بنود منفصل مرجعه `woocommerce_order_items`. يرتبط refund بالطلب الأب عبر parent_order_id ونوعه، وتحمل بيانات التشغيل paid/completed dates وflags للمخزون والرسائل والخصومات. هذا يثبت أن اصطلاح «WordPress posts» وحده غير كاف لتوصيف كل التخزين الحديث؛ لكنه لا يثبت نسخة Woo الفعلية المقترنة بالأرشيف أو وضع HPOS في متجر قائم. [قائمة المخازن](https://github.com/woocommerce/woocommerce/blob/9a7d52a603ac7a8ef87398b703bc74442cfb25f3/plugins/woocommerce/src/Internal/DataStores/Orders/OrdersTableDataStore.php#L244-L265)، [تعريف مجموعات الحقول](https://github.com/woocommerce/woocommerce/blob/9a7d52a603ac7a8ef87398b703bc74442cfb25f3/plugins/woocommerce/src/Internal/DataStores/Orders/OrdersTableDataStore.php#L3625-L3704).

لم تُضم الجداول الأربعة إلى عدّ27 الخاص بتعريفات Dokan المراجعة. ولم يُفحص schema كل WordPress/WooCommerce أو كل migration. الاستنتاج المستقل هو فصل كيان الطلب وعقوده عن اختيار persistence، واعتبار بيانات العميل/العنوان snapshot خاصة بالطلب بدلاً من اعتماد القراءة على ملف الحساب الحالي فقط؛ التفاصيل تحتاج مرحلة تصميم لاحقة.

## ملاحظات الترحيل

يوجد تعريفان لجدول تتبع الشحن، أحدهما في ترقية قديمة. تُعد الترقية مصدراً تاريخياً ولا تجمع حقولها آلياً مع المثبّت الحالي. تظهر ترحيلات لتسليم الطلبات وأسعار المسافات، كما يوجد ALTER ديناميكي. لذا لا يمكن استنتاج schema كل نسخة منشورة من CREATE وحده. `includes/Upgrade/Upgraders/V_3_2_4.php:22-42`، `includes/Upgrade/Upgraders/V_3_3_7.php:79-84`، `includes/Upgrade/Upgraders/V_3_7_0.php:79`، `includes/Upgrade/Upgraders/V_3_12_3.php:48-51`.

## ملحق أسماء الجداول والحقول

الأسماء التالية بعد السابقة المتغيرة لقاعدة WordPress. هي جرد أسماء ومراجع فقط، وليست DDL قابلاً للتشغيل. جدول Lite المالي يحتفظ بالتهجئة الفعلية لبعض الأسماء. يرد اسم tracking مرتين مع مصدريه.

|المصدر والجدول|الحقول الواردة في CREATE|الدليل|
|---|---|---|
|Pro `dokan_shipping_zone_methods`|instance_id, method_id, zone_id, seller_id, is_enabled, settings|`dokan-pro/includes/Install/Installer.php:47-55`|
|Pro `dokan_shipping_zone_locations`|id, seller_id, zone_id, location_code, location_type|`dokan-pro/includes/Install/Installer.php:57-64`|
|Pro `dokan_shipping_tracking`|id, order_id, seller_id, provider, provider_label, provider_url, number, date, shipping_status, status_label, is_notify, item_id, item_qty, last_update, status|`dokan-pro/includes/Install/Installer.php:84-103`|
|Pro `dokan_shipping_tracking`|id, order_id, seller_id, provider, provider_label, provider_url, number, date, shipping_status, status_label, is_notify, item_id, item_qty, last_update, status|`dokan-pro/includes/Upgrade/Upgraders/V_3_2_4.php:22-41`|
|Pro `dokan_delivery_time`|id, order_id, vendor_id, date, slot, delivery_type, created_at|`dokan-pro/modules/delivery-time/module.php:149-161`|
|Pro `dokan_follow_store_followers`|id, vendor_id, follower_id, followed_at, unfollowed_at|`dokan-pro/modules/follow-store/includes/class-dokan-follow-store-install.php:80-90`|
|Pro `dokan_report_abuse_reports`|id, reason, product_id, vendor_id, customer_id, customer_name, customer_email, description, reported_at|`dokan-pro/modules/report-abuse/module.php:181-194`|
|Pro `dokan_rma_request`|id, order_id, vendor_id, customer_id, type, status, reasons, details, note, created_at|`dokan-pro/modules/rma/module.php:413-425`|
|Pro `dokan_rma_request_product`|id, request_id, product_id, quantity, item_id|`dokan-pro/modules/rma/module.php:427-434`|
|Pro `dokan_rma_conversations`|id, request_id, from, to, message, created_at|`dokan-pro/modules/rma/module.php:436-444`|
|Pro `dokan_seller_badge`|id, badge_name, badge_logo, event_type, badge_status, level_count, created_by, created_at|`dokan-pro/modules/seller-badge/includes/Installer.php:41-51`|
|Pro `dokan_seller_badge_level`|id, badge_id, level, level_condition, level_data|`dokan-pro/modules/seller-badge/includes/Installer.php:53-61`|
|Pro `dokan_seller_badge_acquired`|id, vendor_id, level_id, acquired_data, acquired_status, badge_seen, created_at|`dokan-pro/modules/seller-badge/includes/Installer.php:63-75`|
|Pro `dokan_product_map`|id, map_id, product_id, seller_id, is_trash, visibility|`dokan-pro/modules/single-product-multiple-vendor/module.php:142-150`|
|Pro `dokan_table_rate_shipping`|rate_id, vendor_id, zone_id, instance_id, rate_class, rate_condition, rate_min, rate_max, rate_cost, rate_cost_per_item, rate_cost_per_weight_unit, rate_cost_percent, rate_label, rate_priority, rate_order, rate_abort, rate_abort_reason|`dokan-pro/modules/table-rate-shipping/module.php:664-686`|
|Pro `dokan_distance_rate_shipping`|rate_id, vendor_id, zone_id, instance_id, rate_condition, rate_min, rate_max, rate_cost, rate_cost_unit, rate_fee, rate_break, rate_abort, rate_order|`dokan-pro/modules/table-rate-shipping/module.php:690-708`|
|Pro `dokan_vendor_support_tickets`|id, vendor_id, subject, status, priority, last_reply_by, last_reply_at, is_read_by_admin, is_read_by_vendor, date_created, date_updated|`dokan-pro/modules/vendor-support/includes/Installer.php:43-60`|
|Pro `dokan_vendor_support_conversations`|id, ticket_id, message, sender_type, sender_id, is_read, date_created|`dokan-pro/modules/vendor-support/includes/Installer.php:64-76`|
|Pro `dokan_vendor_support_status_logs`|id, ticket_id, old_status, new_status, changed_by_type, changed_by_id, note, date_created|`dokan-pro/modules/vendor-support/includes/Installer.php:80-92`|
|Pro `dokan_vendor_verification_methods`|id, title, help_text, status, kind, required, created_at, updated_at|`dokan-pro/modules/vendor-verification/includes/Installer.php:33-43`|
|Pro `dokan_vendor_verification_requests`|id, vendor_id, method_id, status, checked_by, additional_info, documents, note, created_at, updated_at|`dokan-pro/modules/vendor-verification/includes/Installer.php:45-59`|
|Lite `dokan_withdraw`|id, user_id, amount, date, status, method, note, details, ip|[المثبّت 351–362](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Install/Installer.php#L351-L362)|
|Lite `dokan_orders`|id, order_id, seller_id, order_total, net_amount, order_status|[المثبّت 375–385](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Install/Installer.php#L375-L385)|
|Lite `dokan_announcement`|id, user_id, post_id, status|[المثبّت 400–406](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Install/Installer.php#L400-L406)|
|Lite `dokan_refund`|id, order_id, seller_id, refund_amount, refund_reason, item_qtys, item_totals, item_tax_totals, restock_items, date, status, method|[المثبّت 421–435](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Install/Installer.php#L421-L435)|
|Lite `dokan_vendor_balance`|id, vendor_id, trn_id, trn_type, perticulars, debit, credit, status, trn_date, balance_date|[المثبّت 448–460](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Install/Installer.php#L448-L460)|
|Lite `dokan_order_stats`|order_id, vendor_id, order_type, vendor_earning, vendor_gateway_fee, vendor_shipping_fee, vendor_discount, vendor_shipping_tax, vendor_order_tax, admin_earning, admin_commission, admin_gateway_fee, admin_shipping_fee, admin_discount, admin_shipping_tax, admin_order_tax, admin_subsidy|[المثبّت 557–578](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/Install/Installer.php#L557-L578)|
|Lite `dokan_reverse_withdrawal`|id, trn_id, trn_type, vendor_id, note, debit, credit, trn_date|[المثبّت 28–43](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/includes/ReverseWithdrawal/InstallerHelper.php#L28-L43)|

## ملحق مفاتيح metadata الحرفية في Pro

استخرج الجرد معاملات الأسماء الحرفية المباشرة من استدعاءات PHP ذات الوسيط على السطر نفسه. يميز مجال WordPress user/post/term/comment عن WC object meta الذي يتحدد نوعه من سياق الكائن. بعض المفاتيح تخص WooCommerce أو موفراً خارجياً؛ الظهور هنا دليل استعمال لا ملكية المخطط. لا يشمل المفاتيح المبنية ديناميكياً أو المخزنة في ثوابت أو إعدادات options المتداخلة. لكل مفتاح مثال أو مثالان للمراجعة.

|المجال|المفتاح|شواهد|
|---|---|---|
|Woo object|`_additional_price`|`dokan-pro/includes/Blocks/ProductShipping.php:154`، `dokan-pro/includes/Blocks/ProductShipping.php:317`|
|Woo object|`_additional_qty`|`dokan-pro/includes/Blocks/ProductShipping.php:155`، `dokan-pro/includes/Blocks/ProductShipping.php:318`|
|Woo object|`_billing_dokan_bank_iban`|`dokan-pro/modules/germanized/includes/CustomFields/Invoice.php:59`|
|Woo object|`_billing_dokan_bank_name`|`dokan-pro/modules/germanized/includes/CustomFields/Invoice.php:58`|
|Woo object|`_billing_dokan_company_id_number`|`dokan-pro/modules/germanized/includes/CustomFields/Invoice.php:102`|
|Woo object|`_billing_dokan_vat_number`|`dokan-pro/modules/germanized/includes/CustomFields/Invoice.php:104`، `dokan-pro/modules/stripe-express/includes/PaymentRequest/Manager.php:612`|
|Woo object|`_create_variation`|`dokan-pro/includes/Blocks/ProductAttribute.php:118`|
|Woo object|`_disable_shipping`|`dokan-pro/includes/Blocks/ProductShipping.php:163`، `dokan-pro/includes/Blocks/ProductShipping.php:236`|
|Woo object|`_dokan_advertisement_slot_count`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:235`|
|Woo object|`_dokan_advertisement_validity`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:239`|
|Woo object|`_dokan_charge_captured_account`|`dokan-pro/modules/stripe/includes/PaymentMethods/StripeNon3DSPayment.php:256`، `dokan-pro/modules/stripe/includes/PaymentMethods/StripeNon3DSPayment.php:268`|
|Woo object|`_dokan_item_warranty`|`dokan-pro/modules/rma/includes/Order.php:299`|
|Woo object|`_dokan_item_warranty_selected`|`dokan-pro/modules/rma/includes/Order.php:302`|
|Woo object|`_dokan_min_max_meta`|`dokan-pro/modules/order-min-max/includes/Manager.php:41`، `dokan-pro/modules/order-min-max/includes/Manager.php:112`|
|Woo object|`_dokan_new_product_email_sent`|`dokan-pro/includes/Products.php:503`|
|Woo object|`_dokan_order_marked_received`|`dokan-pro/includes/Shipping/Helper.php:62`، `dokan-pro/includes/Shipping/Helper.php:101`|
|Woo object|`_dokan_parent_order_item_id`|`dokan-pro/modules/germanized/includes/WithdrawalCascade.php:435`|
|Woo object|`_dokan_paypal_payment_capture_id`|`dokan-pro/modules/subscription/includes/classes/class-dps-paypal-standard-subscriptions.php:397`، `dokan-pro/modules/subscription/includes/classes/class-dps-paypal-standard-subscriptions.php:458`|
|Woo object|`_dokan_paystack_callback_url`|`dokan-pro/modules/paystack/includes/Gateway/Paystack.php:392`، `dokan-pro/modules/paystack/includes/Orders/OrderManager.php:96`|
|Woo object|`_dokan_paystack_channel`|`dokan-pro/modules/paystack/includes/Orders/OrderController.php:238`|
|Woo object|`_dokan_paystack_payment_capture_id`|`dokan-pro/modules/paystack/includes/Orders/OrderController.php:237`|
|Woo object|`_dokan_paystack_payment_withdraw_balance_added`|`dokan-pro/modules/paystack/includes/Orders/OrderController.php:311`|
|Woo object|`_dokan_paystack_reference`|`dokan-pro/modules/paystack/includes/Gateway/Paystack.php:341`، `dokan-pro/modules/paystack/includes/Gateway/Paystack.php:426`|
|Woo object|`_dokan_paystack_webhook_processed`|`dokan-pro/modules/paystack/includes/Gateway/WebhookHandler.php:169`، `dokan-pro/modules/paystack/includes/Gateway/WebhookHandler.php:217`|
|Woo object|`_dokan_previous_status`|`dokan-pro/includes/ProductRejection/StatusRollback.php:160`|
|Woo object|`_dokan_product_status`|`dokan-pro/modules/subscription/includes/classes/ProductStatusChanger.php:94`|
|Woo object|`_dokan_razorpay_intent_id`|`dokan-pro/modules/razorpay/includes/Order/OrderManager.php:327`، `dokan-pro/modules/razorpay/includes/Order/OrderManager.php:386`|
|Woo object|`_dokan_razorpay_payment_capture_id`|`dokan-pro/modules/razorpay/includes/Order/OrderController.php:221`، `dokan-pro/modules/razorpay/includes/Refund/Refund.php:97`|
|Woo object|`_dokan_razorpay_payment_charge_captured`|`dokan-pro/modules/razorpay/includes/Order/OrderController.php:314`|
|Woo object|`_dokan_razorpay_payment_disbursement_mode`|`dokan-pro/modules/razorpay/includes/BackgroundProcess/DelayDisburseFund.php:120`، `dokan-pro/modules/razorpay/includes/Order/OrderController.php:74`|
|Woo object|`_dokan_razorpay_payment_processing_fee`|`dokan-pro/modules/razorpay/includes/Order/OrderController.php:315`، `dokan-pro/modules/razorpay/includes/Refund/Refund.php:345`|
|Woo object|`_dokan_razorpay_payment_withdraw_balance_added`|`dokan-pro/modules/razorpay/includes/BackgroundProcess/DelayDisburseFund.php:115`، `dokan-pro/modules/razorpay/includes/Order/OrderController.php:79`|
|Woo object|`_dokan_razorpay_payment_withdraw_data`|`dokan-pro/modules/razorpay/includes/Order/OrderManager.php:153`، `dokan-pro/modules/razorpay/includes/Order/OrderManager.php:269`|
|Woo object|`_dokan_razorpay_refund_debug_id`|`dokan-pro/modules/razorpay/includes/Refund/Refund.php:187`|
|Woo object|`_dokan_razorpay_refund_id`|`dokan-pro/modules/razorpay/includes/Order/OrderManager.php:239`، `dokan-pro/modules/razorpay/includes/Refund/Refund.php:184`|
|Woo object|`_dokan_razorpay_transfer_id`|`dokan-pro/modules/razorpay/includes/Order/OrderManager.php:273`، `dokan-pro/modules/razorpay/includes/Order/Transferable.php:113`|
|Woo object|`_dokan_shipping_status_tracking_info`|`dokan-pro/includes/functions.php:636`، `dokan-pro/includes/functions.php:661`|
|Woo object|`_dokan_stripe_awaiting_disbursement`|`dokan-pro/modules/stripe/includes/IntentController.php:125`، `dokan-pro/modules/stripe/includes/IntentController.php:126`|
|Woo object|`_dokan_stripe_charge_id_`|`dokan-pro/modules/stripe/includes/IntentController.php:238`، `dokan-pro/modules/stripe/includes/Processors/RenewalProcessor.php:273`|
|Woo object|`_dokan_stripe_gateway_fee_processed`|`dokan-pro/modules/stripe/includes/IntentController.php:124`، `dokan-pro/modules/stripe/includes/IntentController.php:378`|
|Woo object|`_dokan_stripe_payment_capture_id`|`dokan-pro/modules/stripe/includes/WebhooksEvents/InvoicePaymentSucceeded.php:195`|
|Woo object|`_dokan_stripe_refunded_amount`|`dokan-pro/modules/stripe/includes/WebhooksEvents/ChargeRefunded.php:68`، `dokan-pro/modules/stripe/includes/WebhooksEvents/ChargeRefunded.php:74`|
|Woo object|`_dokan_stripe_renewal_attempt`|`dokan-pro/modules/stripe/includes/Processors/RenewalProcessor.php:186`، `dokan-pro/modules/stripe/includes/Processors/RenewalProcessor.php:188`|
|Woo object|`_dokan_stripe_save_card`|`dokan-pro/modules/stripe/includes/Controllers/Order.php:448`، `dokan-pro/modules/stripe/includes/StripeConnect.php:942`|
|Woo object|`_dokan_stripe_transfer_id`|`dokan-pro/modules/stripe/includes/IntentController.php:158`، `dokan-pro/modules/stripe/includes/IntentController.php:234`|
|Woo object|`_dokan_stripe_vendor_payment_processed`|`dokan-pro/modules/stripe/includes/IntentController.php:109`، `dokan-pro/modules/stripe/includes/IntentController.php:345`|
|Woo object|`_dokan_subscription_length`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:219`|
|Woo object|`_dokan_subscription_pack_renewal_interval_count`|`dokan-pro/modules/subscription/includes/classes/SubscriptionInvoice.php:105`|
|Woo object|`_dokan_subscription_pack_renewal_interval_period`|`dokan-pro/modules/subscription/includes/classes/SubscriptionInvoice.php:106`|
|Woo object|`_dokan_subscription_period`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:215`|
|Woo object|`_dokan_subscription_period_interval`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:210`، `dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:210`|
|Woo object|`_dokan_vendor_id`|`dokan-pro/includes/Dashboard/ManualOrders/Manager.php:133`، `dokan-pro/includes/Dashboard/ManualOrders/OrderAttribution.php:41`|
|Woo object|`_dokan_vendor_subscription_order`|`dokan-pro/includes/Admin/Admin.php:1033`، `dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_12_6.php:115`|
|Woo object|`_dokan_wholesale_meta`|`dokan-pro/modules/order-min-max/includes/Frontend/IntegrationHooks.php:318`|
|Woo object|`_dps_processing_time`|`dokan-pro/includes/Blocks/ProductShipping.php:156`، `dokan-pro/includes/Blocks/ProductShipping.php:319`|
|Woo object|`_enable_gallery_restriction`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:197`|
|Woo object|`_enable_recurring_payment`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:205`|
|Woo object|`_exclusive_for_admin_only`|`dokan-pro/modules/subscription/includes/admin.php:811`|
|Woo object|`_free_shipping`|`dokan-pro/modules/germanized/includes/BlockData.php:103`|
|Woo object|`_gallery_image_restriction_count`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:201`|
|Woo object|`_has_attribute`|`dokan-pro/includes/Blocks/ProductAttribute.php:117`|
|Woo object|`_min_age`|`dokan-pro/modules/germanized/includes/BlockData.php:99`، `dokan-pro/modules/germanized/includes/Dashboard/ProductEditor.php:233`|
|Woo object|`_mini_desc`|`dokan-pro/modules/germanized/includes/BlockData.php:109`|
|Woo object|`_no_of_product`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:189`، `dokan-pro/modules/subscription/module.php:1023`|
|Woo object|`_order_stock_reduced`|`dokan-pro/modules/stripe-express/includes/Processors/Payment.php:1262`، `dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:474`|
|Woo object|`_overwrite_shipping`|`dokan-pro/includes/Blocks/ProductShipping.php:171`، `dokan-pro/includes/Blocks/ProductShipping.php:312`|
|Woo object|`_pack_validity`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:193`، `dokan-pro/modules/subscription/includes/classes/SubscriptionInvoice.php:101`|
|Woo object|`_payment_method`|`dokan-pro/modules/stripe/includes/StripeConnect.php:517`|
|Woo object|`_payment_method_title`|`dokan-pro/modules/stripe/includes/StripeConnect.php:518`|
|Woo object|`_paypal_subscriber_ID`|`dokan-pro/modules/subscription/includes/classes/class-dps-paypal-standard-subscriptions.php:356`، `dokan-pro/modules/subscription/includes/classes/class-dps-paypal-standard-subscriptions.php:537`|
|Woo object|`_product_addons`|`dokan-pro/modules/product-addon/includes/ProductEditorFields.php:384`، `dokan-pro/modules/product-addon/includes/ProductEditorFields.php:428`|
|Woo object|`_product_addons_exclude_global`|`dokan-pro/modules/product-addon/includes/ProductEditorFields.php:389`، `dokan-pro/modules/product-addon/includes/ProductEditorFields.php:433`|
|Woo object|`_refund_gateway_fee`|`dokan-pro/modules/stripe-express/includes/Controllers/Refund.php:259`|
|Woo object|`_sale_price_label`|`dokan-pro/modules/germanized/includes/BlockData.php:96`|
|Woo object|`_sale_price_regular_label`|`dokan-pro/modules/germanized/includes/BlockData.php:97`|
|Woo object|`_stripe_card_id`|`dokan-pro/modules/stripe/includes/StripeConnect.php:323`، `dokan-pro/modules/stripe/includes/StripeConnect.php:327`|
|Woo object|`_stripe_charge_captured`|`dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:323`، `dokan-pro/modules/stripe/includes/Controllers/Order.php:417`|
|Woo object|`_stripe_customer_id`|`dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:307`، `dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:344`|
|Woo object|`_stripe_intent_id`|`dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:312`، `dokan-pro/modules/stripe/includes/Controllers/Order.php:328`|
|Woo object|`_stripe_intent_type`|`dokan-pro/modules/stripe/includes/Processors/IntentProcessor.php:77`، `dokan-pro/modules/stripe/includes/Processors/IntentProcessor.php:103`|
|Woo object|`_stripe_payment_method_id`|`dokan-pro/modules/stripe/includes/Controllers/Order.php:411`، `dokan-pro/modules/stripe/includes/Controllers/Order.php:513`|
|Woo object|`_stripe_source_id`|`dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:317`، `dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:349`|
|Woo object|`_stripe_subscription_id`|`dokan-pro/modules/stripe/includes/StripeConnect.php:921`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:248`|
|Woo object|`_subscription_product_admin_additional_fee`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:212`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:681`|
|Woo object|`_subscription_product_admin_category_based_commission`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:210`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:679`|
|Woo object|`_subscription_product_admin_commission`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:211`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:680`|
|Woo object|`_subscription_product_admin_commission_type`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:209`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:678`|
|Woo object|`_subscription_renewal`|`dokan-pro/modules/stripe-express/includes/Processors/Subscription.php:624`، `dokan-pro/modules/stripe-express/includes/Processors/Subscription.php:642`|
|Woo object|`_transaction_id`|`dokan-pro/modules/stripe/includes/PaymentMethods/Stripe3DSPayment.php:294`|
|Woo object|`_ts_gtin`|`dokan-pro/modules/germanized/includes/BlockData.php:107`، `dokan-pro/modules/germanized/includes/Helper.php:427`|
|Woo object|`_ts_mpn`|`dokan-pro/modules/germanized/includes/BlockData.php:108`، `dokan-pro/modules/germanized/includes/Helper.php:431`|
|Woo object|`_unit`|`dokan-pro/modules/germanized/includes/BlockData.php:98`|
|Woo object|`_unit_base`|`dokan-pro/modules/germanized/includes/BlockData.php:101`|
|Woo object|`_unit_price_auto`|`dokan-pro/modules/germanized/includes/BlockData.php:104`|
|Woo object|`_unit_price_regular`|`dokan-pro/modules/germanized/includes/BlockData.php:105`|
|Woo object|`_unit_price_sale`|`dokan-pro/modules/germanized/includes/BlockData.php:106`|
|Woo object|`_unit_product`|`dokan-pro/modules/germanized/includes/BlockData.php:100`|
|Woo object|`_wc_order_attribution_source_type`|`dokan-pro/includes/Dashboard/ManualOrders/Manager.php:132`، `dokan-pro/includes/Dashboard/ManualOrders/OrderAttribution.php:39`|
|Woo object|`_wc_order_attribution_utm_source`|`dokan-pro/includes/REST/ManualOrdersController.php:248`|
|Woo object|`admin_coupons_enabled_for_vendor`|`dokan-pro/includes/Coupons/AdminCoupons.php:80`، `dokan-pro/includes/Coupons/functions.php:176`|
|Woo object|`admin_coupons_send_notify_to_vendors`|`dokan-pro/includes/VendorDiscount/Abstracts/VendorDiscount.php:164`|
|Woo object|`admin_coupons_show_on_stores`|`dokan-pro/includes/VendorDiscount/Abstracts/VendorDiscount.php:162`|
|Woo object|`admin_shared_coupon_amount`|`dokan-pro/includes/Coupons/functions.php:181`، `dokan-pro/includes/REST/CouponController.php:705`|
|Woo object|`admin_shared_coupon_type`|`dokan-pro/includes/Coupons/functions.php:180`، `dokan-pro/includes/REST/CouponController.php:709`|
|Woo object|`coupon_commissions_type`|`dokan-pro/includes/Coupons/functions.php:177`، `dokan-pro/includes/REST/CouponController.php:375`|
|Woo object|`coupons_exclude_vendors_ids`|`dokan-pro/includes/Coupons/AdminCoupons.php:83`، `dokan-pro/includes/Coupons/functions.php:171`|
|Woo object|`coupons_vendors_ids`|`dokan-pro/includes/Coupons/AdminCoupons.php:81`، `dokan-pro/includes/Coupons/functions.php:169`|
|Woo object|`dokan_admin_gateway_fee`|`dokan-pro/includes/REST/LogsController.php:280`، `dokan-pro/modules/paystack/includes/Orders/OrderController.php:194`|
|Woo object|`dokan_advertisement_product_id`|`dokan-pro/includes/Admin/Admin.php:1064`|
|Woo object|`dokan_bank_iban`|`dokan-pro/modules/germanized/includes/CustomFields/Admin.php:70`|
|Woo object|`dokan_bank_name`|`dokan-pro/modules/germanized/includes/CustomFields/Admin.php:69`|
|Woo object|`dokan_cart_checkout_block_delivery_time`|`dokan-pro/modules/delivery-time/includes/Blocks/CartCheckoutBlockSupport/BlockSupport.php:84`، `dokan-pro/modules/delivery-time/includes/Blocks/CartCheckoutBlockSupport/ExtendEndpoint.php:97`|
|Woo object|`dokan_company_id_number`|`dokan-pro/modules/germanized/includes/CustomFields/Admin.php:68`|
|Woo object|`dokan_company_name`|`dokan-pro/modules/germanized/includes/CustomFields/Admin.php:66`|
|Woo object|`dokan_customer_order_receipt_status`|`dokan-pro/includes/Shipping/ShippingStatus.php:1371`، `dokan-pro/templates/orders/shipment/html-customer-shipments-list.php:16`|
|Woo object|`dokan_delivery_time_date`|`dokan-pro/modules/delivery-time/includes/Admin.php:130`، `dokan-pro/modules/delivery-time/includes/Emails/Manager.php:80`|
|Woo object|`dokan_delivery_time_slot`|`dokan-pro/modules/delivery-time/includes/Admin.php:131`، `dokan-pro/modules/delivery-time/includes/Emails/Manager.php:96`|
|Woo object|`dokan_gateway_fee`|`dokan-pro/includes/BackgroundProcess/RegenerateOrderCommission.php:126`، `dokan-pro/includes/BackgroundProcess/RegenerateOrderCommission.php:128`|
|Woo object|`dokan_gateway_fee_paid_by`|`dokan-pro/includes/BackgroundProcess/RegenerateOrderCommission.php:127`، `dokan-pro/includes/Payments/GatewayFeeHandler.php:56`|
|Woo object|`dokan_gateway_stripe_fee`|`dokan-pro/modules/stripe/includes/IntentController.php:139`، `dokan-pro/modules/stripe/includes/IntentController.php:187`|
|Woo object|`dokan_order_discount`|`dokan-pro/includes/VendorDiscount/DeprecatedMethods.php:137`، `dokan-pro/includes/VendorDiscount/DeprecatedMethods.php:150`|
|Woo object|`dokan_profile_settings`|`dokan-pro/includes/CustomWithdrawMethod.php:291`، `dokan-pro/includes/Withdraw/Manager.php:1295`|
|Woo object|`dokan_quantity_discount`|`dokan-pro/includes/VendorDiscount/DeprecatedMethods.php:138`، `dokan-pro/includes/VendorDiscount/DeprecatedMethods.php:151`|
|Woo object|`dokan_razorpay_gateway_fee`|`dokan-pro/modules/razorpay/includes/Order/OrderController.php:273`|
|Woo object|`dokan_store_pickup_location`|`dokan-pro/modules/delivery-time/includes/Admin.php:132`، `dokan-pro/modules/delivery-time/includes/Emails/Manager.php:114`|
|Woo object|`dokan_stripe_customer_id`|`dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:306`، `dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:343`|
|Woo object|`dokan_stripe_intent_id`|`dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:311`، `dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:526`|
|Woo object|`dokan_stripe_source_id`|`dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:348`|
|Woo object|`dokan_subscription_enable_trial`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:223`|
|Woo object|`dokan_subscription_trail_range`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:227`|
|Woo object|`dokan_subscription_trial_period_types`|`dokan-pro/modules/subscription/api/class-vendor-subscription-packages-controller.php:231`|
|Woo object|`dokan_vat_number`|`dokan-pro/modules/germanized/includes/CustomFields/Admin.php:67`|
|Woo object|`dokan_vendor_gateway_fee`|`dokan-pro/includes/Payments/GatewayFeeHandler.php:60`، `dokan-pro/modules/paystack/includes/Orders/OrderController.php:193`|
|Woo object|`has_sub_order`|`dokan-pro/includes/BackgroundProcess/RegenerateOrderCommission.php:102`، `dokan-pro/includes/REST/ManualOrderActionsController.php:122`|
|Woo object|`is_admin_coupon`|`dokan-pro/includes/Coupons/AdminCoupons.php:723`، `dokan-pro/includes/Coupons/Manager.php:123`|
|Woo object|`paid_with_dokan_3ds`|`dokan-pro/modules/stripe/includes/IntentController.php:285`، `dokan-pro/modules/stripe/includes/Processors/RenewalProcessor.php:269`|
|Woo object|`paid_with_dokan_razorpay`|`dokan-pro/modules/razorpay/includes/Order/OrderController.php:316`|
|Woo object|`product_package_id`|`dokan-pro/modules/subscription/module.php:2570`|
|Woo object|`reset_sub_category`|`dokan-pro/modules/subscription/api/class-subscription-controller.php:639`|
|Woo object|`sale_only_here`|`dokan-pro/modules/seller-badge/includes/Hooks.php:115`|
|Woo object|`seller_id`|`dokan-pro/includes/functions-wc.php:780`، `dokan-pro/modules/delivery-time/includes/Blocks/CartCheckoutBlockSupport/StorePickupShipping.php:318`|
|Woo object|`shipping_fee_recipient`|`dokan-pro/modules/razorpay/includes/Order/OrderManager.php:53`، `dokan-pro/modules/stripe-express/includes/Support/OrderMeta.php:1318`|
|Woo object|`tax_fee_recipient`|`dokan-pro/modules/razorpay/includes/Order/OrderManager.php:47`، `dokan-pro/modules/stripe-express/includes/Support/OrderMeta.php:1304`|
|comment|`dokan_vendor_note`|`dokan-pro/includes/REST/ManualOrderNotesController.php:193`|
|comment|`rating`|`dokan-pro/includes/REST/ReviewsController.php:536`، `dokan-pro/includes/Review.php:916`|
|post|`_additional_price`|`dokan-pro/includes/Ajax.php:1316`، `dokan-pro/includes/Products.php:155`|
|post|`_additional_qty`|`dokan-pro/includes/Ajax.php:1318`، `dokan-pro/includes/Products.php:156`|
|post|`_all_products`|`dokan-pro/modules/product-addon/includes/Rest/VendorProductAddonController.php:415`، `dokan-pro/modules/product-addon/includes/class-frontend.php:125`|
|post|`_announcement_selected_user`|`dokan-pro/includes/Announcement/Manager.php:403`، `dokan-pro/includes/REST/AnnouncementController.php:798`|
|post|`_announcement_type`|`dokan-pro/includes/Announcement/Manager.php:402`، `dokan-pro/includes/REST/AnnouncementController.php:810`|
|post|`_backorders`|`dokan-pro/includes/functions-wc.php:144`، `dokan-pro/includes/functions-wc.php:152`|
|post|`_button_text`|`dokan-pro/includes/Products.php:319`، `dokan-pro/templates/products/external-product.php:12`|
|post|`_completed_date`|`dokan-pro/modules/rma/includes/WarrantyItem.php:176`، `dokan-pro/modules/rma/includes/functions.php:218`|
|post|`_create_variation`|`dokan-pro/includes/Products.php:101`، `dokan-pro/includes/functions-wc.php:7`|
|post|`_crosssell_ids`|`dokan-pro/includes/Products.php:202`، `dokan-pro/includes/Products.php:308`|
|post|`_customer_user`|`dokan-pro/modules/subscription/includes/classes/class-dps-paypal-standard-subscriptions.php:344`|
|post|`_default_attributes`|`dokan-pro/includes/REST/ProductVariationController.php:1049`، `dokan-pro/includes/functions-wc.php:270`|
|post|`_disable_shipping`|`dokan-pro/includes/Products.php:154`، `dokan-pro/includes/Products.php:154`|
|post|`_dokan_catalog_mode`|`dokan-pro/includes/CatalogModeProductInlineEdit.php:78`|
|post|`_dokan_item_total`|`dokan-pro/includes/Hooks.php:71`|
|post|`_dokan_rma_override_product`|`dokan-pro/modules/elementor/includes/Widgets/ProductRMA.php:189`، `dokan-pro/modules/rma/includes/BlockData.php:83`|
|post|`_dokan_rma_settings`|`dokan-pro/modules/elementor/includes/Widgets/ProductRMA.php:192`، `dokan-pro/modules/rma/includes/BlockData.php:133`|
|post|`_dokan_stripe_product_id`|`dokan-pro/modules/stripe/includes/Utilities/Traits/DokanSubscriptions.php:99`، `dokan-pro/modules/stripe/includes/Utilities/Traits/DokanSubscriptions.php:123`|
|post|`_dokan_subscription_length`|`dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_2_0_UpdateSubscriptionMeta.php:60`، `dokan-pro/modules/subscription/includes/admin.php:807`|
|post|`_dokan_subscription_period`|`dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_2_0_UpdateSubscriptionMeta.php:59`، `dokan-pro/modules/subscription/includes/admin.php:659`|
|post|`_dokan_subscription_period_interval`|`dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_2_0_UpdateSubscriptionMeta.php:58`، `dokan-pro/modules/subscription/includes/admin.php:798`|
|post|`_dokan_vendor_staff_addon_author`|`dokan-pro/modules/product-addon/includes/class-frontend.php:335`|
|post|`_download_expiry`|`dokan-pro/includes/functions-wc.php:182`، `dokan-pro/includes/functions-wc.php:204`|
|post|`_download_limit`|`dokan-pro/includes/functions-wc.php:181`، `dokan-pro/includes/functions-wc.php:203`|
|post|`_downloadable`|`dokan-pro/includes/Ajax.php:673`، `dokan-pro/includes/Ajax.php:675`|
|post|`_downloadable_files`|`dokan-pro/includes/functions-wc.php:201`، `dokan-pro/includes/functions-wc.php:205`|
|post|`_dps_processing_time`|`dokan-pro/includes/Products.php:157`، `dokan-pro/includes/Products.php:297`|
|post|`_dwh_stripe_charge_error`|`dokan-pro/modules/stripe/includes/PaymentMethods/StripeNon3DSPayment.php:167`|
|post|`_enable_gallery_restriction`|`dokan-pro/modules/subscription/includes/admin.php:771`، `dokan-pro/modules/subscription/includes/classes/Helper.php:265`|
|post|`_enable_recurring_payment`|`dokan-pro/modules/subscription/includes/admin.php:794`، `dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:394`|
|post|`_exclusive_for_admin_only`|`dokan-pro/modules/subscription/includes/classes/Helper.php:1223`|
|post|`_free_shipping`|`dokan-pro/modules/germanized/templates/product-simple.php:16`|
|post|`_gallery_image_restriction_count`|`dokan-pro/modules/subscription/includes/admin.php:775`، `dokan-pro/modules/subscription/includes/admin.php:777`|
|post|`_has_attribute`|`dokan-pro/includes/Products.php:100`|
|post|`_has_multi_vendor`|`dokan-pro/modules/elementor/includes/Widgets/ProductSPMV.php:199`، `dokan-pro/modules/elementor/includes/Widgets/ProductSPMVList.php:364`|
|post|`_height`|`dokan-pro/includes/Ajax.php:484`، `dokan-pro/includes/Ajax.php:1743`|
|post|`_length`|`dokan-pro/includes/Ajax.php:482`، `dokan-pro/includes/Ajax.php:1741`|
|post|`_low_stock_amount`|`dokan-pro/includes/functions-wc.php:146`|
|post|`_manage_stock`|`dokan-pro/includes/Ajax.php:709`، `dokan-pro/includes/Ajax.php:711`|
|post|`_mini_desc`|`dokan-pro/modules/germanized/templates/product-simple.php:273`|
|post|`_no_of_product`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:199`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:668`|
|post|`_overwrite_shipping`|`dokan-pro/includes/Ajax.php:1310`، `dokan-pro/includes/Products.php:290`|
|post|`_pack_validity`|`dokan-pro/modules/subscription/includes/admin.php:755`، `dokan-pro/modules/subscription/includes/admin.php:1147`|
|post|`_priority`|`dokan-pro/modules/product-addon/includes/Rest/VendorProductAddonController.php:414`، `dokan-pro/modules/product-addon/includes/class-frontend.php:121`|
|post|`_product_addons`|`dokan-pro/modules/product-addon/includes/Rest/VendorProductAddonController.php:416`، `dokan-pro/modules/product-addon/includes/class-frontend.php:123`|
|post|`_product_attributes`|`dokan-pro/includes/Ajax.php:1479`، `dokan-pro/includes/Ajax.php:1733`|
|post|`_product_image_gallery`|`dokan-pro/modules/subscription/module.php:1723`|
|post|`_product_url`|`dokan-pro/includes/Products.php:318`، `dokan-pro/templates/products/external-product.php:11`|
|post|`_regular_price`|`dokan-pro/includes/Ajax.php:762`، `dokan-pro/includes/Ajax.php:920`|
|post|`_required_tax`|`dokan-pro/includes/Products.php:153`|
|post|`_sale_price`|`dokan-pro/includes/Ajax.php:733`، `dokan-pro/includes/Ajax.php:921`|
|post|`_sale_price_dates_from`|`dokan-pro/includes/Ajax.php:736`، `dokan-pro/includes/Ajax.php:766`|
|post|`_sale_price_dates_to`|`dokan-pro/includes/Ajax.php:737`، `dokan-pro/includes/Ajax.php:767`|
|post|`_sku`|`dokan-pro/includes/Ajax.php:480`، `dokan-pro/includes/Ajax.php:1739`|
|post|`_sold_individually`|`dokan-pro/modules/subscription/includes/admin.php:738`، `dokan-pro/templates/products/edit/options.php:1`|
|post|`_stock`|`dokan-pro/includes/Ajax.php:796`، `dokan-pro/templates/products/edit/inventory.php:38`|
|post|`_stock_status`|`dokan-pro/includes/Ajax.php:1871`|
|post|`_subscription_length`|`dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_2_0_UpdateSubscriptionMeta.php:55`|
|post|`_subscription_period`|`dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_2_0_UpdateSubscriptionMeta.php:54`|
|post|`_subscription_period_interval`|`dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_2_0_UpdateSubscriptionMeta.php:53`|
|post|`_subscription_product_admin_additional_fee`|`dokan-pro/modules/subscription/includes/admin.php:1149`، `dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:517`|
|post|`_subscription_product_admin_category_based_commission`|`dokan-pro/modules/subscription/includes/admin.php:1151`، `dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:519`|
|post|`_subscription_product_admin_commission`|`dokan-pro/modules/subscription/includes/admin.php:1148`، `dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:516`|
|post|`_subscription_product_admin_commission_type`|`dokan-pro/modules/subscription/includes/admin.php:1150`، `dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:518`|
|post|`_tax_class`|`dokan-pro/includes/Ajax.php:485`، `dokan-pro/includes/Ajax.php:1744`|
|post|`_thumbnail_id`|`dokan-pro/includes/functions-wc.php:120`|
|post|`_unit_price_auto`|`dokan-pro/modules/germanized/templates/product-simple.php:22`|
|post|`_upsell_ids`|`dokan-pro/includes/Products.php:201`، `dokan-pro/includes/Products.php:307`|
|post|`_variation_description`|`dokan-pro/includes/functions-wc.php:209`|
|post|`_vendor_allowed_categories`|`dokan-pro/includes/Upgrade/Upgraders/V_3_7_4.php:34`، `dokan-pro/includes/Upgrade/Upgraders/V_3_7_4.php:49`|
|post|`_virtual`|`dokan-pro/includes/Ajax.php:691`، `dokan-pro/includes/Ajax.php:693`|
|post|`_visibility`|`dokan-pro/modules/subscription/includes/admin.php:743`|
|post|`_weight`|`dokan-pro/includes/Ajax.php:481`، `dokan-pro/includes/Ajax.php:1740`|
|post|`_width`|`dokan-pro/includes/Ajax.php:483`، `dokan-pro/includes/Ajax.php:1742`|
|post|`_yoast_wpseo_focuskw`|`dokan-pro/includes/ProductSeo.php:165`|
|post|`_yoast_wpseo_focuskw_text_input`|`dokan-pro/includes/ProductSeo.php:166`|
|post|`_yoast_wpseo_metadesc`|`dokan-pro/includes/ProductSeo.php:106`، `dokan-pro/includes/ProductSeo.php:176`|
|post|`_yoast_wpseo_title`|`dokan-pro/includes/ProductSeo.php:105`، `dokan-pro/includes/ProductSeo.php:171`|
|post|`admin_coupons_enabled_for_vendor`|`dokan-pro/includes/REST/CouponController.php:758`، `dokan-pro/includes/functions.php:195`|
|post|`admin_coupons_show_on_stores`|`dokan-pro/includes/REST/CouponController.php:761`|
|post|`apply_before_tax`|`dokan-pro/includes/Coupons/Hooks.php:355`، `dokan-pro/includes/Coupons/Hooks.php:744`|
|post|`apply_new_products`|`dokan-pro/includes/Coupons/Hooks.php:361`، `dokan-pro/includes/Coupons/Hooks.php:747`|
|post|`coupon_amount`|`dokan-pro/includes/Coupons/Hooks.php:347`، `dokan-pro/includes/Coupons/Hooks.php:736`|
|post|`coupon_commissions_type`|`dokan-pro/includes/Coupons/AdminCoupons.php:100`، `dokan-pro/includes/Coupons/Hooks.php:753`|
|post|`coupons_exclude_vendors_ids`|`dokan-pro/includes/Coupons/Hooks.php:886`، `dokan-pro/includes/Coupons/Hooks.php:909`|
|post|`coupons_vendors_ids`|`dokan-pro/includes/Coupons/Hooks.php:754`، `dokan-pro/includes/Coupons/Hooks.php:884`|
|post|`customer_email`|`dokan-pro/includes/Coupons/Hooks.php:358`، `dokan-pro/includes/Coupons/Hooks.php:751`|
|post|`date_expires`|`dokan-pro/includes/Coupons/Hooks.php:354`، `dokan-pro/includes/Coupons/Hooks.php:743`|
|post|`discount_type`|`dokan-pro/includes/Coupons/Hooks.php:346`، `dokan-pro/includes/Coupons/Hooks.php:735`|
|post|`dokan_admin_coupons_announcement_id`|`dokan-pro/includes/Coupons/AdminCoupons.php:811`|
|post|`dokan_admin_coupons_notify_vendors`|`dokan-pro/includes/Coupons/AdminCoupons.php:810`|
|post|`dokan_admin_email_notification`|`dokan-pro/modules/store-support/includes/Rest/class-dokan-admin-store-support-rest-controller.php:554`، `dokan-pro/modules/store-support/includes/class-new-support-ticket-admin-email.php:98`|
|post|`dokan_subscription_allowed_product_types`|`dokan-pro/modules/subscription/includes/admin.php:759`، `dokan-pro/modules/subscription/includes/admin.php:761`|
|post|`dokan_subscription_enable_trial`|`dokan-pro/modules/subscription/includes/admin.php:781`، `dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:193`|
|post|`dokan_subscription_trail_range`|`dokan-pro/modules/subscription/includes/admin.php:785`، `dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:204`|
|post|`dokan_subscription_trial_period_types`|`dokan-pro/modules/subscription/includes/admin.php:790`، `dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:213`|
|post|`exclude_product_categories`|`dokan-pro/includes/Coupons/Hooks.php:351`، `dokan-pro/includes/Coupons/Hooks.php:740`|
|post|`exclude_product_ids`|`dokan-pro/includes/Coupons/Hooks.php:349`، `dokan-pro/includes/Coupons/Hooks.php:738`|
|post|`exclude_sale_items`|`dokan-pro/includes/Coupons/Hooks.php:356`، `dokan-pro/includes/Coupons/Hooks.php:746`|
|post|`free_shipping`|`dokan-pro/includes/Coupons/Hooks.php:360`، `dokan-pro/includes/Coupons/Hooks.php:745`|
|post|`is_admin_coupon`|`dokan-pro/includes/Coupons/Hooks.php:752`|
|post|`minimum_amount`|`dokan-pro/includes/Coupons/Hooks.php:357`، `dokan-pro/includes/Coupons/Hooks.php:750`|
|post|`order_id`|`dokan-pro/modules/store-support/includes/Rest/CustomerStoreSupportTicketController.php:96`، `dokan-pro/modules/store-support/includes/Rest/class-dokan-vendor-store-support-rest-controller.php:279`|
|post|`product_categories`|`dokan-pro/includes/Coupons/Hooks.php:350`، `dokan-pro/includes/Coupons/Hooks.php:739`|
|post|`product_ids`|`dokan-pro/includes/Coupons/Hooks.php:134`، `dokan-pro/includes/Coupons/Hooks.php:142`|
|post|`rating`|`dokan-pro/includes/REST/ReviewsController.php:388`، `dokan-pro/modules/store-reviews/classes/DSR_View.php:183`|
|post|`reading`|`dokan-pro/modules/store-support/includes/class-store-support-helper.php:99`، `dokan-pro/modules/store-support/includes/class-store-support-helper.php:557`|
|post|`show_on_store`|`dokan-pro/includes/Coupons/Hooks.php:359`، `dokan-pro/includes/Coupons/Hooks.php:748`|
|post|`store_id`|`dokan-pro/modules/seller-badge/includes/Events/StoreSupportCount.php:57`، `dokan-pro/modules/store-reviews/classes/DSR_View.php:182`|
|post|`usage_limit`|`dokan-pro/includes/Coupons/Hooks.php:352`، `dokan-pro/includes/Coupons/Hooks.php:741`|
|post|`usage_limit_per_user`|`dokan-pro/includes/Coupons/Hooks.php:353`، `dokan-pro/includes/Coupons/Hooks.php:742`|
|user|`_customer_recurring_subscription`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:201`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:671`|
|user|`_dokan_email_pending_verification`|`dokan-pro/includes/EmailVerification.php:89`، `dokan-pro/includes/EmailVerification.php:110`|
|user|`_dokan_email_verification_key`|`dokan-pro/includes/EmailVerification.php:88`، `dokan-pro/includes/EmailVerification.php:142`|
|user|`_dokan_mangopay_kyc_error`|`dokan-pro/modules/mangopay/includes/WithdrawMethod/Ajax.php:376`|
|user|`_dokan_paypal_marketplace_vendor_subscription_id`|`dokan-pro/modules/subscription/includes/classes/Helper.php:700`|
|user|`_dokan_rma_settings`|`dokan-pro/modules/elementor/includes/Widgets/ProductRMA.php:196`، `dokan-pro/modules/elementor/includes/Widgets/ProductRMA.php:208`|
|user|`_dokan_shipping_type`|`dokan-pro/includes/Shipping/Hooks.php:261`|
|user|`_dokan_subscription_current_period_end`|`dokan-pro/modules/subscription/includes/classes/Helper.php:823`، `dokan-pro/modules/subscription/includes/classes/Helper.php:830`|
|user|`_dokan_subscription_is_on_trial`|`dokan-pro/modules/stripe-express/includes/Subscriptions/VendorSubscription.php:340`، `dokan-pro/modules/subscription/includes/Abstracts/VendorSubscription.php:91`|
|user|`_dokan_subscription_trial_until`|`dokan-pro/modules/stripe-express/includes/Subscriptions/VendorSubscription.php:341`، `dokan-pro/modules/subscription/includes/Abstracts/VendorSubscription.php:102`|
|user|`_dokan_vendor_delivery_time_settings`|`dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_7_8_VendorDeliveryTimes.php:40`، `dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_7_8_VendorDeliveryTimes.php:71`|
|user|`_dokan_vendor_delivery_time_slots`|`dokan-pro/modules/delivery-time/includes/Helper.php:453`، `dokan-pro/modules/delivery-time/includes/REST/VendorStoreSettingsApi.php:250`|
|user|`_dps_additional_product`|`dokan-pro/includes/Shipping/Hooks.php:269`، `dokan-pro/includes/Shipping/Methods/ProductShipping.php:318`|
|user|`_dps_additional_qty`|`dokan-pro/includes/Ajax.php:1319`، `dokan-pro/includes/Blocks/ProductShipping.php:159`|
|user|`_dps_country_rates`|`dokan-pro/includes/Ajax.php:1312`، `dokan-pro/includes/Shipping/Hooks.php:309`|
|user|`_dps_form_location`|`dokan-pro/includes/Shipping/Hooks.php:289`، `dokan-pro/includes/Shipping/Hooks.php:401`|
|user|`_dps_pt`|`dokan-pro/includes/Ajax.php:296`، `dokan-pro/includes/Ajax.php:326`|
|user|`_dps_refund_policy`|`dokan-pro/includes/Ajax.php:304`، `dokan-pro/includes/Ajax.php:328`|
|user|`_dps_ship_policy`|`dokan-pro/includes/Ajax.php:300`، `dokan-pro/includes/Ajax.php:327`|
|user|`_dps_shipping_enable`|`dokan-pro/includes/Blocks/ProductShipping.php:87`، `dokan-pro/includes/Shipping/Hooks.php:257`|
|user|`_dps_shipping_type_price`|`dokan-pro/includes/Ajax.php:1315`، `dokan-pro/includes/Blocks/ProductShipping.php:158`|
|user|`_dps_state_rates`|`dokan-pro/includes/Ajax.php:1259`، `dokan-pro/includes/Ajax.php:1313`|
|user|`_dps_user_subscription_status`|`dokan-pro/modules/subscription/includes/classes/class-dps-paypal-standard-subscriptions.php:543`|
|user|`_dps_zone_wise_settings`|`dokan-pro/includes/Ajax.php:307`|
|user|`_paypal_subscriber_ID`|`dokan-pro/modules/subscription/includes/admin.php:1127`، `dokan-pro/modules/subscription/includes/classes/Helper.php:698`|
|user|`_stripe_connect_access_key`|`dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:740`، `dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:792`|
|user|`_stripe_subscription_id`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:197`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:278`|
|user|`_vendor_id`|`dokan-pro/modules/product-addon/includes/class-frontend.php:329`، `dokan-pro/modules/product-addon/includes/functions.php:202`|
|user|`billing_address_1`|`dokan-pro/modules/mangopay/includes/Processor/User.php:103`، `dokan-pro/modules/mangopay/includes/Processor/User.php:105`|
|user|`billing_address_2`|`dokan-pro/modules/mangopay/includes/Processor/User.php:109`، `dokan-pro/modules/mangopay/includes/Processor/User.php:111`|
|user|`billing_city`|`dokan-pro/modules/mangopay/includes/Processor/User.php:115`، `dokan-pro/modules/mangopay/includes/Processor/User.php:117`|
|user|`billing_company`|`dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:124`، `dokan-pro/modules/germanized/includes/CustomFields/UserProfile.php:113`|
|user|`billing_country`|`dokan-pro/modules/mangopay/includes/Processor/User.php:141`، `dokan-pro/modules/mangopay/includes/Processor/User.php:146`|
|user|`billing_email`|`dokan-pro/modules/stripe-express/includes/PaymentGateways/Stripe.php:326`، `dokan-pro/modules/stripe/includes/StripeConnect.php:827`|
|user|`billing_first_name`|`dokan-pro/modules/mangopay/includes/Processor/User.php:569`، `dokan-pro/modules/stripe-express/includes/Processors/Customer.php:581`|
|user|`billing_last_name`|`dokan-pro/modules/mangopay/includes/Processor/User.php:576`، `dokan-pro/modules/stripe-express/includes/Processors/Customer.php:582`|
|user|`billing_postcode`|`dokan-pro/modules/mangopay/includes/Processor/User.php:121`، `dokan-pro/modules/mangopay/includes/Processor/User.php:123`|
|user|`billing_state`|`dokan-pro/modules/mangopay/includes/Processor/User.php:127`، `dokan-pro/modules/mangopay/includes/Processor/User.php:129`|
|user|`can_post_product`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:196`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:626`|
|user|`cancelled_product_pack_enddate`|`dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:548`، `dokan-pro/modules/subscription/includes/classes/SubscriptionPack.php:571`|
|user|`dokan_admin_additional_fee`|`dokan-pro/includes/Admin/Admin.php:673`، `dokan-pro/includes/Admin/Admin.php:679`|
|user|`dokan_admin_percentage`|`dokan-pro/includes/Admin/Admin.php:672`، `dokan-pro/includes/Admin/Admin.php:678`|
|user|`dokan_bank_iban`|`dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:42`، `dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:148`|
|user|`dokan_bank_name`|`dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:41`، `dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:142`|
|user|`dokan_company_id_number`|`dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:40`، `dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:136`|
|user|`dokan_company_name`|`dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:38`، `dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:123`|
|user|`dokan_connected_vendor_id`|`dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:741`، `dokan-pro/modules/stripe/includes/Abstracts/StripePaymentGateway.php:793`|
|user|`dokan_has_active_cancelled_subscrption`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:202`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:627`|
|user|`dokan_last_dismissed_announcement_id`|`dokan-pro/includes/Announcement/Frontend/Template.php:240`، `dokan-pro/includes/REST/AnnouncementController.php:616`|
|user|`dokan_profile_settings`|`dokan-pro/includes/Ajax.php:1986`، `dokan-pro/includes/Ajax.php:1991`|
|user|`dokan_rank_math_edit_post_id`|`dokan-pro/modules/rank-math/includes/PostScreen.php:60`، `dokan-pro/modules/rank-math/includes/ProductEditorFields.php:237`|
|user|`dokan_store_name`|`dokan-pro/includes/Upgrade/Upgraders/V_3_7_21.php:72`، `dokan-pro/includes/Upgrade/Upgraders/V_3_7_21.php:78`|
|user|`dokan_stripe_customer_id`|`dokan-pro/modules/stripe/includes/Customer.php:225`، `dokan-pro/modules/stripe/includes/Customer.php:235`|
|user|`dokan_used_trial_pack`|`dokan-pro/modules/subscription/includes/classes/Helper.php:873`، `dokan-pro/modules/subscription/includes/classes/Helper.php:901`|
|user|`dokan_vat_number`|`dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:39`، `dokan-pro/modules/germanized/includes/CustomFields/Dashboard.php:130`|
|user|`dokan_vendor_seen_setup_wizard`|`dokan-pro/modules/subscription/includes/classes/Registration.php:262`، `dokan-pro/modules/subscription/includes/classes/Registration.php:279`|
|user|`dokan_vendor_subscription_cancel_email`|`dokan-pro/modules/subscription/includes/classes/Helper.php:697`، `dokan-pro/modules/subscription/includes/classes/Helper.php:783`|
|user|`dokan_vendor_verification_folder_hash`|`dokan-pro/modules/vendor-verification/includes/Frontend/Hooks.php:89`، `dokan-pro/modules/vendor-verification/includes/Frontend/Hooks.php:93`|
|user|`dokan_verification_status`|`dokan-pro/modules/vendor-verification/includes/Frontend/Dashboard.php:203`، `dokan-pro/modules/vendor-verification/includes/Frontend/Dashboard.php:320`|
|user|`dokan_wcpdf_documents_settings_invoice`|`dokan-pro/modules/germanized/includes/Dashboard/WCPDF.php:111`، `dokan-pro/modules/germanized/includes/Dashboard/WCPDF.php:149`|
|user|`dokan_withdraw_default_method`|`dokan-pro/includes/Withdraw/Helper.php:583`|
|user|`dokan_withdraw_selected_minimum_balance`|`dokan-pro/includes/Withdraw/Helper.php:279`، `dokan-pro/includes/Withdraw/Helper.php:581`|
|user|`dokan_withdraw_selected_reserve_balance`|`dokan-pro/includes/Withdraw/Helper.php:563`، `dokan-pro/includes/Withdraw/Helper.php:582`|
|user|`dokan_withdraw_selected_schedule`|`dokan-pro/includes/REST/WithdrawControllerV2.php:138`، `dokan-pro/includes/REST/WithdrawControllerV2.php:174`|
|user|`excluded_marketplace_coupons`|`dokan-pro/includes/Coupons/Hooks.php:811`|
|user|`first_name`|`dokan-pro/modules/follow-store/includes/class-dokan-follow-store-rest-controller.php:192`، `dokan-pro/modules/follow-store/views/vendor-dashboard.php:48`|
|user|`has_pending_subscription`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:628`، `dokan-pro/modules/stripe/includes/WebhooksEvents/SubscriptionUpdated.php:71`|
|user|`included_marketplace_coupons`|`dokan-pro/includes/Coupons/Hooks.php:805`|
|user|`last_name`|`dokan-pro/modules/follow-store/includes/class-dokan-follow-store-rest-controller.php:193`، `dokan-pro/modules/follow-store/views/vendor-dashboard.php:49`|
|user|`meta-box-order_product`|`dokan-pro/includes/ProductRejection/Admin.php:139`|
|user|`nickname`|`dokan-pro/modules/store-support/module.php:1540`|
|user|`product_no_with_pack`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:199`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:668`|
|user|`product_order_id`|`dokan-pro/modules/stripe/includes/PaymentMethods/Stripe3DSPayment.php:95`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:268`|
|user|`product_pack_enddate`|`dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_1_1_UpdateSubscriptionEnddate.php:74`، `dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_1_1_UpdateSubscriptionEnddate.php:78`|
|user|`product_pack_startdate`|`dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:200`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:670`|
|user|`product_package_id`|`dokan-pro/modules/stripe-express/includes/Utilities/Traits/DokanSubscriptions.php:280`، `dokan-pro/modules/stripe/includes/Subscriptions/ProductSubscription.php:198`|
|user|`sms_last_sent`|`dokan-pro/modules/vendor-verification/lib/sms-verification/gateways.php:54`|
|user|`vendor_allowed_categories`|`dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_7_4_UpdateSubscriptionVendorCategories.php:35`، `dokan-pro/includes/Upgrade/Upgraders/BackgroundProcesses/V_3_7_4_UpdateSubscriptionVendorCategories.php:48`|
|user|`withdraw_date_limit`|`dokan-pro/includes/Admin/Admin.php:700`، `dokan-pro/includes/Admin/Admin.php:732`|
