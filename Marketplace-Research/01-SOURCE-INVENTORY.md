# جرد المصادر والإصدارات والتبعيات

تاريخ الدراسة: 2026-11-24. الفحص ساكن؛ لم تُشغّل PHP أو JavaScript أو WordPress أو أدوات البناء، ولم تثبت أي تبعيات. الأدوات البحثية المكتوبة في `evidence/` تقرأ النصوص وZIP وتولد الجرد فقط، وليست جزءاً من المحرك المستقبلي.

## تعريف الأدلة وحدود المصطلحات

- **مؤكد ساكناً**: قراءة تعريف أو شرط أو تسلسل تنفيذ في المصدر؛ لا تعني أن الوظيفة تعمل في بيئة مركبة.
- **استنتاج هندسي**: تفسير للعلاقات أو اقتراح مستقل يحتاج مراجعة التصميم لاحقاً.
- **غير متحقق**: حلقة مصدر مفقودة، أو سلوك يحتاج تشغيل النظام، أو خدمة خارجية أو بيانات فعلية.
- مسار يبدأ `dokan-pro/` يقع داخل `dokan-professional-5.2.1.zip`؛ ومسار `woodmart/` داخل `woodmart.zip`؛ ومسار `woodmart-core/` داخل `woodmart.zip!woodmart/inc/plugins/woodmart-core.zip`. الأسطر محسوبة من النص المفكوك في الذاكرة ابتداءً من 1، وليست مسارات ملفات مستخرجة على القرص.
- مصدر Lite التكميلي موسوم `Dokan Lite@caa2dc7557c018ab0c36e77460afeb78f14f2844`، وتوفر روابط GitHub المثبتة عرض المصدر وأرقام الأسطر.

## الأرشيفات المحلية

| المصدر | حجم ZIP بالبايت | الملفات | أدلة المجلدات | مجموع أحجام الملفات غير المضغوطة |
|---|---:|---:|---:|---:|
| dokan-professional-5.2.1.zip | 13,459,455 | 4,933 | 964 | 38,816,448 |
| woodmart.zip | 32,299,297 | 6,656 | 1,079 | 249,557,684 |
| WoodMart Core المتداخل | ضمن الأرشيف السابق | 52 | 20 | 301,066 |

عدد الملفات في الأرشيفين الخارجيين 11,589؛ ومع أعضاء Core المتداخل تصبح سجلات الجرد 11,641. هذا العد يتضمن ملف ZIP الداخلي كحاوية، ثم يعد أعضاءه أيضاً؛ فلا يمثل مجموع أحجام منزوعة التكرار. لا تتضمن هذه الأعداد تقارير البحث أو ملفات GitHub.

بصمات SHA-256 للأصلين:

| الأرشيف | SHA-256 |
|---|---|
| Dokan Pro | `bc7318b47400e6f95d0c436b49baa9640c8d276a8017fb8ba358e7cfd9088c08` |
| WoodMart | `4a0c837f965cd8249d39323c18c6409fdd5a5a32421e24b872ccb381855bcb96` |
| WoodMart Core الداخلي | `395da284655805aa725cc7f194a2b0cadaec2f3140586f94c971f14816fc8cf6` |

المرجع الآلي: `evidence/archive-inventory.json` و`evidence/source-files.csv`؛ لكل ملف مساره وحجمه وبصمته وامتداده وعدد الأسطر عندما عُدّ نصياً. لا تثبت البصمة أن الحزمة مطابقة لتوزيعة الناشر؛ لم تتوفر بصمة رسمية للمقارنة.

## الإصدارات ونقاط الدخول

| المكون | الإصدار المعلن | الدليل | حدود الدلالة |
|---|---|---|---|
| Dokan Pro | 5.2.1 | `dokan-pro/dokan-pro.php:3–14,49–63` | يطلب WooCommerce وDokan Lite؛ WC requires 8.5.0، tested up to 11.0.1؛ هذه تصريحات الحزمة لا اختبار الدراسة |
| WoodMart | 8.4.1 | `woodmart/style.css:2–13` | Requires PHP 7.4، Tested up to WP 6.9.1؛ لا إثبات تشغيل |
| WoodMart Core | 1.1.6 | `woodmart-core/woodmart-core.php:3–19`؛ `woodmart/functions.php:25` | موجود داخل ZIP، وليس إضافة مركبة |
| Dokan Lite التكميلي | 5.2.1 | [dokan.php:3–14](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/dokan.php#L3-L14) | مرجع بحثي مثبت لا دليل توافق تشغيلي مع Pro |

Pro: يبدأ من `dokan-pro.php`، يشغّل Composer autoload ثم hooks مثل `dokan_loaded` والتفعيل/التعطيل (`:107–127`). WoodMart: يبدأ من `woodmart/functions.php:7–57`، يحمّل فئات framework وينشئ `XTS\Theme`. تستدعي `woodmart/inc/classes/class-theme.php:35–50` ملفات النظام وWPBakery والـshortcodes والتسجيل والإدارة؛ وقائمة المكونات الأساسية في `:58–129` وما يليها. WordPress هو من يختار قوالب `index.php` و`page.php` و`single.php` وغيرها؛ ليست entrypoints مستقلة عن منصته.

## نطاق الشجرة المحلية

| المنتج/المجموعة | الملفات | المعنى |
|---|---:|---|
| Pro/includes | 263 | إدارة ومتحكمات وREST وبيانات وواجهات التكامل |
| Pro/modules | 1,409 | وحدات Pro المتاحة فعلاً ومكتباتها وأصولها |
| Pro/templates | 122 | صفحات ومقاطع عرض |
| Pro/assets | 204 | تطبيقات وإصدارات مجمعة وأصول |
| Pro/vendor | 2,711 | غالبية PHP مكتبات خارجية؛ لا تُنسب وظائف كل SDK تلقائياً إلى Dokan |
| Pro/dependencies | 221 | حزم معزولة namespace وPolyfills وتبعيات داخلية |
| WoodMart/inc | 5,552 | إطار التخصيص والتكاملات والبيانات التجريبية، ويشمل ZIP Core |
| WoodMart/woocommerce | 93 | قوالب عرض WooCommerce overrides |
| WoodMart/header-elements | 23 | عناصر Header |
| WoodMart/js | 360 | أجزاء واجهة ومكتبات، بينها نسخ minified |
| WoodMart/css | 533 | styles ووحدات واستجابات؛ بقية CSS داخل مجموعات أخرى |

تفاصيل الجذر وبقية المجموعات موجودة في `archive-inventory.json`. Pro يحوي 4,234 PHP، و161 JS، و149 TSX، و46 TS؛ WoodMart الخارجي يحوي 1,760 PHP و425 JS و574 CSS و1,806 JSON و1,227 XML. كثرة JSON/XML لا تعني وجود ذلك العدد من الوظائف؛ كثير منها محتوى وعينات وتكوينات.

## التبعيات والمكتبات

### Dokan Pro

`vendor/composer/installed.json` يعرّف 11 حزمة Composer بالنسخ التالية؛ الجرد القابل للفرز وحقول require/license في `evidence/third-party-packages.csv`:

| الحزمة | النسخة المعلنة | الدليل في installed.json |
|---|---|---|
| appsero/updater | v2.3.7 | 4–5 |
| firebase/php-jwt | v6.10.0 | 49–50 |
| hybridauth/hybridauth | dev-master | 115–116 |
| mangopay/php-sdk-v2 | 3.27.0 | 181–182 |
| paragonie/constant_time_encoding | v2.x-dev | 227–228 |
| paragonie/random_compat | v9.99.100 | 297–298 |
| phpseclib/phpseclib | 3.0.x-dev | 350–351 |
| psr/log | 1.1.4 | 463–464 |
| razorpay/razorpay | 2.9.1 | 516–517 |
| stripe/stripe-php | v7.128.0 | 572–573 |
| twilio/sdk | 5.42.2 | 635–636 |

ملفات Composer إضافية داخل delivery-time وelementor وstripe وRazorpay SDK وSymfony Polyfill. تثبت وجود manifests وحزم مرفقة، ولا تثبت استخدام كل method أو ملاءمة نسخها أمنياً. متطلبات extensions المعلنة لبعض SDKs تشمل curl/json/openssl/mbstring؛ ليست متطلبات تشغيل جرى اختبارها. توجد نسخ تطوير لبعض الحزم؛ المرجع التشغيلي الدقيق يحتاج lock/source revision وتحليل سلسلة التوزيع. لا تقرير CVE حديث ضمن هذه الدراسة.

### WoodMart

`woodmart/inc/configs/js-libraries.php:13–213` يسجل 20 مدخلاً: autocomplete، cookie، countdown، device، isotope، justifiedGallery، magnific-popup، panr، parallax، parallax-scroll، photoswipe، pjax، sticky-kit، swiper، threesixty، tooltips، vivus، waypoints، leaflet، vimeo-player. سجل ملف لا يثبت أن كل مكتبة تحمل في كل صفحة. توجد أيضاً ملفات combine ضمن مجلد libs، ونسخ `.min.js` مقابلة. لا تُستنتج إصدارات جميعها من الاسم.

تعتمد طبقة الواجهة والتخصيص على WordPress hooks/options/meta/post types، وWooCommerce catalog/cart/checkout/order، وتوجد adapters لـElementor وWPBakery وGutenberg. وجود adapter لا يعني أن الإضافة الخارجية مرفقة. سجل `woodmart/inc/configs/compatible-plugins.php:13–77` يذكر HubSpot وWPML وWP Rocket وToolset وDokan Lite وYoast وExtra Product Options؛ هذه قائمة توافق وتسويق وتكامل، وليست dependencies إلزامية كلها. وظائف Core المرفق موثقة في تقريري 08 و09.

### مرجع Dokan Lite الخارجي

المستودع [getdokan/dokan](https://github.com/getdokan/dokan) مصدر Dokan Lite، و[رابط WordPress الرسمي](https://wordpress.org/plugins/dokan-lite/) يشير إلى مستودعه. اختيار البحث هو tag `v5.2.1`، وtag object `60f63a166cae9eca2c3060a6d30d29898a36a561` يشير إلى commit `caa2dc7557c018ab0c36e77460afeb78f14f2844`. لم يُستخدم `develop` المتغير كأساس لاستنتاجات قواعد العمل. تاريخ tag المعلن 2026-09-30؛ الوصول 2026-11-24. تفاصيل الإثبات في `dokan-lite-provenance.json` وشجرة GitHub غير المبتورة في `dokan-lite-tree.json`، التي تحتوي 3,095 مدخلاً من نوع blob/tree؛ ليست كلها ملفات مقروءة.

`composer.json` المثبت يطلب PHP≥7.4 وappsero/client وhttp_build_url وappsero/updater، ويحدد autoload namespaces. `package.json` المثبت يعلن 5.2.1 وواجهات WordPress/WooCommerce وReact/Vue وتبعيات build/development. لم تنفذ scripts ولم تنزل dependencies. استخدام نفس رقم Pro وLite يقرب المرجع زمنياً، لكنه لا يثبت أن توزيع Pro المحلي بني معه أو أن النسختين متوافقتان دون اختبار.

## ما فُحص وما لم يُفحص

1. **الجرد الفيزيائي شامل**: قراءة bytes لكل أعضاء الأرشيفين وZIP الداخلي لتوليد hashes؛ دون استخراجها إلى ملفات source.
2. **الفهرسة الآلية النصية**: 10,627 سجلاً نصياً مرّ عبر regex لاستكشاف DDL وREST وpost types وبعض عبارات التزامن وتكامل Dokan. `static-symbol-index.json` فهرس إرشادي، لا تحليل تحكم كامل؛ false positives وfalse negatives ممكنة، خصوصاً SQL الديناميكي وbundles.
3. **المراجعة الدلالية البشرية المساعدة**: تشمل الملفات والتدفقات المسجلة في ملفات `*-coverage.json` و`semantic-review-coverage.csv` النهائي. يفرق التسجيل بين full وexcerpts وautomated؛ لا تعني قراءة buffer بالآلة أن محتواه حلل هندسياً.
4. **غير مفحوص دلالياً بالكامل**: بقية ملفات المكتبات الخارجية، كل الصور والخطوط والفيديوهات بصرياً، بيانات demos/import كاملة، خرائط source، النسخ minified المكررة، جميع فروع كل controller وكل builder. سبب الاستبعاد: ليست جميعها مالكة لقواعد العمل، وحجمها كبير وتكرارها لا يضيف إثباتاً للتدفقات المختارة. يمكن استخراج قائمة المسارات المتبقية بطرح سجل المراجعة من `source-files.csv`؛ سجل نهائي مستقل يصنفها.
5. **GitHub**: جرد شجرة مثبتة وقراءة ملفات منتقاة في سجل التغطية؛ لا ادعاء فحص مستودع Lite كله. لم يُنزّل مستودع أو fork ولم ترفع المواد المحلية إلى أي خدمة.

## المكونات غير المتاحة والفجوات

- لا WordPress أو WooCommerce runtime/source ضمن الأرشيفين، ولا قاعدة بيانات أو site options فعلية أو معاملات مالية أو إعدادات متجر منشور. بحث Lite يقلل فجوة المصدر لكنه لا يعوض تشغيل WooCommerce.
- سجل Pro يعرّف 42 وحدة؛ توجد ملفات الدخول المطابقة لـ25 منها، وتغيب لـ17. تفاصيل الأسماء والأدلة في 02 و03. مسمى Professional لا يثبت إتاحة كل مكونات خطط أعلى.
- بوابات الدفع تعتمد مزودي خدمات وحسابات/webhooks لا يمكن التحقق منها ساكناً؛ لا تختبر الدراسة حركة أموال.
- Elementor وWPBakery وWPML وغيرهم ليسوا مثبتين أو مفحوصين كمنتجات كاملة؛ لا جزم بتفاصيل تنفيذهم الداخلية.
- لا ملفات إعداد مشروع كاملة top-level Composer/package لكل من التوزيعتين المحليتين؛ بعض ملفات build وsource قد حذفت من release packaging، ولا يعد ذلك وحده فساداً.
- تفاصيل التراخيص والعلامات والأصول لا تُستنتج من ترويسة واحدة لكل حزمة. المطلوب هنا معرفة مفاهيمية؛ لا تنقل الدراسة كوداً أو تصميماً أو أصولاً إلى مشروع جديد.
