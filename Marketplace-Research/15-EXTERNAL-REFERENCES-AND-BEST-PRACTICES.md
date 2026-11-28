# المراجع الخارجية والمقارنة الهندسية

استُكمل الفحص بين 2026-11-24 و2026-11-28. الأصلان هما Dokan Pro 5.2.1 وWoodMart 8.4.1 المحليان؛ المصادر التالية تكمل الفجوات وتقارن الأنماط. لم تُنزّل مشاريع للتشغيل أو تُثبت مكتبات أو يُنقل كود. قراءة المصدر لا تثبت اكتمال feature أو نجاحه تحت حمل أو نجاح دفع حقيقي. وصف الناشر التسويقي ليس قياساً مستقلاً.

## هوية المراجع ودرجة نضج الدليل

كل رابط source أدناه مثبت على Commit، بخلاف صفحات الوثائق الحية. سجل `evidence/external-provenance.json` يوثق المراجع، و`external-coverage.json` وملفات تغطية Dokan توثق الملفات المقروءة. Snapshots الفروع ليست بالضرورة آخر releases مستقرة. النضج هنا **تقدير محدود** من عمر المشروع ونشاطه ومخزون الاختبارات والعقود التي فُحصت، وليس ضماناً أمنياً أو تقويماً شاملاً للمجتمع.

| المشروع | Commit المختار | الترخيص المثبت وملاحظته | الملاءمة وحدود النضج |
|---|---|---|---|
| [Dokan Lite الرسمي](https://github.com/getdokan/dokan/tree/caa2dc7557c018ab0c36e77460afeb78f14f2844) | `caa2dc7557c018ab0c36e77460afeb78f14f2844` / v5.2.1 | GPL2 في [ترويسة المنتج](https://github.com/getdokan/dokan/blob/caa2dc7557c018ab0c36e77460afeb78f14f2844/dokan.php#L3-L14) | أعلى ارتباط لتفسير استدعاءات Pro. مرجع إصدار محدد، ولا يثبت توافق الحزمتين بالتشغيل. |
| [WooCommerce](https://github.com/woocommerce/woocommerce/tree/9a7d52a603ac7a8ef87398b703bc74442cfb25f3) | `9a7d52a603ac7a8ef87398b703bc74442cfb25f3` / trunk | [GPL v2 في license.txt](https://github.com/woocommerce/woocommerce/blob/9a7d52a603ac7a8ef87398b703bc74442cfb25f3/license.txt#L1-L7) | مرجع طويل العمر للكيانات وCRUD وStore API؛ العينة الحديثة ليست نسخة Woo مثبتة مع Pro. لا يمثل نواة مستقلة عن WordPress. |
| [GrapesJS](https://github.com/GrapesJS/grapesjs/tree/bf2d83cd750528cb5f4a56aa1d3f8c95b007f833) | `bf2d83cd750528cb5f4a56aa1d3f8c95b007f833` / dev | [نص LICENSE](https://github.com/GrapesJS/grapesjs/blob/bf2d83cd750528cb5f4a56aa1d3f8c95b007f833/LICENSE)؛ [package core يعلن BSD-3-Clause و0.23.9](https://github.com/GrapesJS/grapesjs/blob/bf2d83cd750528cb5f4a56aa1d3f8c95b007f833/packages/core/package.json#L2-L6) | منذ 2016، نشاط snapshot نوفمبر 2026 واختبارات Jest معلنة. API متعدد المديرين ومناسب لفهم محرر عام؛ ليس محرك تجارة. لا تخلط Core المفتوح مع Studio SDK المذكور في docs. |
| [Puck](https://github.com/puckeditor/puck/tree/aea29a71a228f1b9ddf828d7659733f6872c2548) | `aea29a71a228f1b9ddf828d7659733f6872c2548` / main | [MIT](https://github.com/puckeditor/puck/blob/aea29a71a228f1b9ddf828d7659733f6872c2548/LICENSE)؛ [core 0.24.2](https://github.com/puckeditor/puck/blob/aea29a71a228f1b9ddf828d7659733f6872c2548/packages/core/package.json#L2-L3) | الرابط supplied measuredco/puck يعيد إلى puckeditor/puck. منذ 2023 ونشاط نوفمبر 2026. Data migrations منشورة؛ المحرر مرتبط بـReact، والاستفادة من عقوده لا تعني اعتماد React أو خدمات Cloud. |
| [Craft.js](https://github.com/prevwong/craft.js/tree/23f44f3208ebf78d1632ec4aa7094001f513eb41) | `23f44f3208ebf78d1632ec4aa7094001f513eb41` / main | [MIT](https://github.com/prevwong/craft.js/blob/23f44f3208ebf78d1632ec4aa7094001f513eb41/LICENSE)؛ [core 0.2.12](https://github.com/prevwong/craft.js/blob/23f44f3208ebf78d1632ec4aa7094001f513eb41/packages/core/package.json#L2-L3) | منذ 2019؛ آخر push الظاهر أثناء القراءة فبراير 2025، وهو عامل تحقق صيانة قبل اعتماد لاحق، لا دليل تخلي. مفيد لهندسة node/resolver وقواعد التركيب؛ يحتاج بناء تجربة editor حوله. |
| [Medusa](https://github.com/medusajs/medusa/tree/2cf5235e8d47acb274b018a9a6d94c266eeeb5d0) | `2cf5235e8d47acb274b018a9a6d94c266eeeb5d0` / develop | [MIT مع استثناء مواد Enterprise](https://github.com/medusajs/medusa/blob/2cf5235e8d47acb274b018a9a6d94c266eeeb5d0/LICENSE#L1-L7)، [حدود الاستثناء](https://github.com/medusajs/medusa/blob/2cf5235e8d47acb274b018a9a6d94c266eeeb5d0/ENTERPRISE-LICENSE.md#L5-L24) | منذ 2020 ونشاط نوفمبر 2026. مثال عملي لحدود service/workflow/provider في الدفع. لا تنسب RBAC/SSO أو كل مواد enterprise إلى MIT العام. |
| [Mercur](https://github.com/mercurjs/mercur/tree/752e3d6ee73e437d9250bab907afe9d5d86f5757) | `752e3d6ee73e437d9250bab907afe9d5d86f5757` / main | [MIT للـcore](https://github.com/mercurjs/mercur/blob/752e3d6ee73e437d9250bab907afe9d5d86f5757/LICENSE#L1-L21)؛ [عرض enterprise منفصل](https://github.com/mercurjs/mercur/blob/752e3d6ee73e437d9250bab907afe9d5d86f5757/README.md#L118-L124) | منذ 2024 ونشاط نوفمبر 2026؛ أقرب المقارنات لمجال marketplace. أحدث عمراً من Woo/Bagisto؛ وجود نموذج Payout لا يثبت صرفاً آلياً كاملاً في core. |
| [Bagisto](https://github.com/bagisto/bagisto/tree/ac4bd606e7a57061c8abe3c204addfdad8a5f526) | `ac4bd606e7a57061c8abe3c204addfdad8a5f526` / 2.5 | [MIT](https://github.com/bagisto/bagisto/blob/ac4bd606e7a57061c8abe3c204addfdad8a5f526/LICENSE) | منذ 2018 ونشاط نوفمبر 2026. حزم تجارة وTheme مستقلة مسؤولياً داخل منظومة Laravel؛ sections/draft/theme/channel مفيدة للتخصيص. لم تفحص الدراسة أي marketplace extension تجاري له. |
| [JSON Forms — مرجع إضافي منتقى](https://github.com/eclipsesource/jsonforms/tree/fe789f416c47c7e6685fcec93cea333ba9b7725e) | `fe789f416c47c7e6685fcec93cea333ba9b7725e` / master | [MIT](https://github.com/eclipsesource/jsonforms/blob/fe789f416c47c7e6685fcec93cea333ba9b7725e/LICENSE) | منذ 2015 ونشاط نوفمبر 2026. أُضيف لأنه أوضح في فصل Data schema وUI schema وشروط إظهار settings والـrenderers. ليس محرر صفحات أو محرك قواعد مالية. |

تواريخ النشاط من GitHub repository metadata في يوم الاطلاع؛ لا تعكس بالضرورة تاريخ إصدار مستقر. لا توصية شراء أو تثبيت أو ranking رقمي في هذه المقارنة. لا تستخدم الدراسة مرايا غير رسمية لـWoodMart أو Pro.

## تحقق الوظائف مع WoodMart الرسمي دون خلط الإصدارات

المراجع الثلاثة المطلوبة: [فهرس WoodMart](https://woodmarttheme.com/docs/)، [بوابة XTemos](https://xtemos.com/documentation/)، و[عنوان العرض الذي يعيد إلى موقع المنتج](https://woodmart.xtemos.com/). يحدد الأول موضوعات الأدلة، والثاني هوية منتجات المورّد، والثالث عرض منتج حي لا بيئة QA للعينة المحلية.

| محور | نتيجة المقارنة | الفائدة المستقلة |
|---|---|---|
| إصدار محرر البطاقة والـbindings | يوثق changelog إضافة Product Loop Item Builder في 8.4.0، وإضافة Dynamic Content العامة لـGutenberg وCustom label builder في 8.5.0. المحلي 8.4.1. [السجل](https://woodmarttheme.com/whats-new/changelog/) | مصفوفة توافق المكوّن/الإصدار مطلوبة، ولا تساوى عناصر السعر/العنوان الديناميكية المتخصصة مع واجهة binding عامة. |
| نقل Header | JSON ينقل تكوين الرأس؛ القوائم وHTML blocks المشار إليها لا تنتقل معه. [دليل النقل](https://woodmarttheme.com/docs/export-and-import-headers/) | Import manifest يعلن المراجع المطلوبة ويفحصها ويعيد ربطها، بدلاً من افتراض أن ملفاً واحداً هو موقع كامل. |
| تخصيص البطاقة | يؤلف loop item من مكونات تتغذى من المنتج الحالي، مع منتج معاينة، ويمكن اختيار تصميم للشبكة/القائمة. [الدليل](https://woodmarttheme.com/docs/product-loop-item-builder/) | افصل Card recipe عن Product view model؛ حالة المعاينة ليست بيانات المنتج المنشورة. |
| إعدادات مشروطة | presets ترث حتى تعطيل Inherit، وتجمع الشروط داخل المجموعة بـOR، وتطبق الأولويات العددية على المجموعات. [دليل Presets](https://woodmarttheme.com/docs/theme-settings-presets/) | تفسير مصدر القيمة وتحديد تعارض equal priority واختبار السياق أهم من كثرة الخيارات. |
| تخطيط الصفحة | نوع الصفحة يحدد شروطه وتكوينه، وcheckout/account/empty cart ليست سياقاً واحداً. [Layouts builder](https://woodmarttheme.com/docs/layouts-builder/) | سياق تجاري typed لكل layout مع slots واجبة، وفحص صلاحية القالب للسياق. |
| Dynamic content الحديث | يصف النص والصورة والرابط والحقول السياقية وACF؛ يتعلق بإصدار أحدث. [الدليل](https://woodmarttheme.com/docs/dynamic-content/) | binding يعلن source/type/fallback ونطاق البيانات، لا مجرد نص يستبدل عشوائياً. |
| Template library | إدراج قالب ينتج نسخة قابلة للتعديل؛ تغيير المكتبة لاحقاً لا يحدثها تلقائياً. [المكتبة](https://woodmarttheme.com/docs/template-library/) | ميّز clone مقابل shared reference، وعرّف قرار تحديث نسخة مشتقة قبل إتاحته. |
| Partial import | خيارات نقل إعدادات الصفحة أو الموقع تؤثر في scope الاستيراد. [الدليل](https://woodmarttheme.com/docs/partial-import/) | preview للفروق ونطاق الكتابة قبل الاستيراد وخطة استرجاع مستقلة عن import products. |
| التجاوب | للرأس ترتيب منفصل للهاتف/سطح المكتب، وللكتل controls بحسب الجهاز. [الرأس](https://woodmarttheme.com/docs/configure-responsive-headers/)، [تحرير الكتل](https://woodmarttheme.com/docs/responsive-editing-for-tablets-and-mobile/) | فصل viewport CSS عن device detection الخادمي، واختبار cache keys عند اختلاف الناتج. |
| توافق الامتداد | قد يلزم WooCommerce Hook element لإبقاء مخرجات الإضافات في layout مخصص. [دليل الخطافات](https://woodmarttheme.com/docs/woocommerce-hooks-and-plugin-compatibility/) | Extension slots بعقود معروفة واختبار غياب/تعارض الامتداد بدل hooks غير موثقة تملك كل شيء. |

الأدلة المحلية المقابلة في 08 و09، والتفصيل المرجعي في `evidence/woodmart-external.md`. لا يعاد الجرد هنا ولا تستخدم ادعاءات PageSpeed التسويقية كاختبار أداء.

## المقارنة: ثلاثة أنماط مختلفة لمحرك التخصيص

### GrapesJS: مشروع مرئي ذو Model مستقل ومدير تخزين

يفصل المصدر بين Component Definition، ونوع Component، وinstance/model، والتمثيل النهائي. تخزين المشروع الصحيح يعتمد وثيقة JSON التي تحتفظ بمعلومات التحرير، بينما استيراد HTML/CSS وحده قد يفقدها. StorageManager يسجل adapters محلية وبعيدة وفق عقد load/store؛ إعداد persistence لا يحل هوية المستخدم أو تفويض backend. [تعريف المكونات](https://github.com/GrapesJS/grapesjs/blob/bf2d83cd750528cb5f4a56aa1d3f8c95b007f833/docs/modules/Components.md#L60-L146)، [وثيقة التخزين](https://github.com/GrapesJS/grapesjs/blob/bf2d83cd750528cb5f4a56aa1d3f8c95b007f833/docs/modules/Storage.md#L53-L99)، [تنفيذ سجل التخزين](https://github.com/GrapesJS/grapesjs/blob/bf2d83cd750528cb5f4a56aa1d3f8c95b007f833/packages/core/src/storage_manager/index.ts#L55-L71)

تتيح DataSources ربط قيم المكوّن والstyle والtrait بمصدر، وتوفر تحويلاً للبيانات، مع خيار منع إدراج مصدر في وثيقة التخزين. في التنفيذ توجد records وschema وprovider presence. الاستفادة: فصل **binding specification** عن **بيانات العرض المحلولة**. وجود provider ليس تفويضاً لاستدعاء عنوان أو قراءة بيانات تاجر آخر. [DataSources](https://github.com/GrapesJS/grapesjs/blob/bf2d83cd750528cb5f4a56aa1d3f8c95b007f833/docs/modules/DataSources.md#L9-L17)، [سياسة الحفظ](https://github.com/GrapesJS/grapesjs/blob/bf2d83cd750528cb5f4a56aa1d3f8c95b007f833/docs/modules/DataSources.md#L166-L174)، [نموذج المصدر](https://github.com/GrapesJS/grapesjs/blob/bf2d83cd750528cb5f4a56aa1d3f8c95b007f833/packages/core/src/data_sources/model/DataSource.ts#L85-L139)

الملاءمة المفاهيمية عالية لمحرر صفحات عام وتصدير عرض. التحدي في Marketplace هو تقييد حرية المحتوى وحماية checkout/actions وضبط assets والإصدارات؛ لا يكفي تصدير HTML لاعتبار الصفحة متصلة بالمحرك التجاري.

### Puck: تكوين مكونات مع Data منفصلة عن التنفيذ

Data تصف instances وأنواعها وprops والجذر. الوثيقة المثبتة توضح أن zones القديمة في طريق الاستبدال بـslot fields. يؤكد دليل migration أن إعادة تسمية props تكسر المحتوى المخزن ما لم توجد compatibility أو transformation. هذا يبرر component version ومهاجرات محتوى مستقلة عن إصدار التطبيق. [Data model](https://github.com/puckeditor/puck/blob/aea29a71a228f1b9ddf828d7659733f6872c2548/apps/docs/pages/docs/editor/api-reference/data-model/data.mdx#L25-L75)، [Migration](https://github.com/puckeditor/puck/blob/aea29a71a228f1b9ddf828d7659733f6872c2548/apps/docs/pages/docs/editor/migrations/data-migration.mdx#L3-L36)

يختلف `resolveFields`، الذي يحدد حقول المحرر بحسب props وقد يكون async، عن `resolveData` الذي يحل props/بيانات مكوّن ويمكنه تعليم حقول read-only. يدعم الثاني تجنب الطلب المكلف إذا لم يتغير المدخل. هذا الفصل مناسب لـProduct card يختار مصدره ثم يعرض price/read model دون جعل المحرر مالك السعر. [Dynamic fields](https://github.com/puckeditor/puck/blob/aea29a71a228f1b9ddf828d7659733f6872c2548/apps/docs/pages/docs/editor/components-and-fields/dynamic-fields.mdx#L5-L9)، [Dynamic props](https://github.com/puckeditor/puck/blob/aea29a71a228f1b9ddf828d7659733f6872c2548/apps/docs/pages/docs/editor/data-and-rendering/dynamic-props.mdx#L5-L9)، [read-only وتقليل الطلبات](https://github.com/puckeditor/puck/blob/aea29a71a228f1b9ddf828d7659733f6872c2548/apps/docs/pages/docs/editor/data-and-rendering/dynamic-props.mdx#L68-L122)

iframe المعاينة متغير الحجم ويعزل style، ولا يكفي لمحاكاة input أو قارئ شاشة أو هاتف حقيقي. permissions تمكّن/تعطّل editor features عالمياً أو بحسب النوع أو instance؛ ليست بديلاً عن authorization على حفظ الصفحة أو نشرها في backend. [Viewports](https://github.com/puckeditor/puck/blob/aea29a71a228f1b9ddf828d7659733f6872c2548/apps/docs/pages/docs/editor/customize/viewports.mdx#L1-L18)، [Permissions](https://github.com/puckeditor/puck/blob/aea29a71a228f1b9ddf828d7659733f6872c2548/apps/docs/pages/docs/editor/api-reference/permissions.mdx#L1-L15)

الملاءمة عالية لنمط محرر مكونات مصرح بها، مع تكلفة ربط التقنية والإصدارات. النتيجة تبنّي المبدأ، لا اختيار Puck.

### Craft.js: Nodes وResolver وقواعد تركيب

تربط user component بNode يتتبع props، وتفصل drag/connect، وتتيح canDrop/canDrag/canMoveIn وقيماً افتراضية مخزنة وlinked nodes لمواضع داخلية. عند serialization يتحول نوع المكوّن إلى resolvedName، ولا تحفظ props من نوع function. يعيد deserialization ربط الاسم بالresolver ويعيد بناء العلاقات. لا يعني ذلك أن JSON الناتجة آمنة أو مصرح بها تلقائياً. [User components والقواعد](https://github.com/prevwong/craft.js/blob/23f44f3208ebf78d1632ec4aa7094001f513eb41/site/docs/concepts/user-components.md#L19-L46)، [القيم والتركيب](https://github.com/prevwong/craft.js/blob/23f44f3208ebf78d1632ec4aa7094001f513eb41/site/docs/concepts/user-components.md#L128-L144)، [serialize](https://github.com/prevwong/craft.js/blob/23f44f3208ebf78d1632ec4aa7094001f513eb41/packages/core/src/utils/serializeNode.tsx#L8-L46)، [deserialize](https://github.com/prevwong/craft.js/blob/23f44f3208ebf78d1632ec4aa7094001f513eb41/packages/core/src/utils/deserializeNode.tsx#L18-L25)

يفيد هذا النمط عند الحاجة لتحكم صارم في مكونات المتجر المسموح بها، لكنه يتطلب تصميم shell وtoolbar وlibrary وحفظ وإصدارات. المسمى framework editor لا يثبت جاهزية CMS أو template market أو نموذج tenancy.

## ما يضيفه Bagisto وJSON Forms للتخصيص

**Bagisto:** النموذج Section يحمل channel_id وtheme_code، وoptions/draft_options المترجمة، وحالة وترتيب draft منفصلين. SectionSchema يكتشف الأنواع التي يعلنها theme ويمنع تعريفاً غير صالح من إسقاط السجل كله. ProductCarousel يعلن حقول filters قابلة للعرض مستمدة من خيارات الكتالوج. هذه أمثلة ملموسة على تصميم customization كبيانات scope/type وليست تعديلات ملفات theme. [نموذج Section](https://github.com/bagisto/bagisto/blob/ac4bd606e7a57061c8abe3c204addfdad8a5f526/packages/Webkul/Theme/src/Models/Section.php#L79-L125)، [سجل الأنواع](https://github.com/bagisto/bagisto/blob/ac4bd606e7a57061c8abe3c204addfdad8a5f526/packages/Webkul/Theme/src/SectionSchema.php#L47-L81)، [حقول Carousel](https://github.com/bagisto/bagisto/blob/ac4bd606e7a57061c8abe3c204addfdad8a5f526/packages/Webkul/Theme/src/Sections/ProductCarousel.php#L26-L59)

حفظ draft يمر prepareForStorage وsanitize، والنشر يرقّي المسودات لكل اللغات، وتوثق repository تمييز preview من طلب الزائر. هذا لا يثبت atomic publish لجميع الأقسام أو وجود version history كامل. ThemeViewFinder يوضح fallback لمسارات theme قبل الأساسية؛ الفكرة مفيدة، لكن لا تُنقل سلسلة اعتماد Laravel إلى القلب المستقل. [الحفظ والنشر](https://github.com/bagisto/bagisto/blob/ac4bd606e7a57061c8abe3c204addfdad8a5f526/packages/Webkul/Theme/src/Repositories/SectionRepository.php#L146-L236)، [عرض القالب](https://github.com/bagisto/bagisto/blob/ac4bd606e7a57061c8abe3c204addfdad8a5f526/packages/Webkul/Theme/src/ThemeViewFinder.php#L27-L65)

**JSON Forms — إضافة بحثية:** يفصل قيود البيانات عن UI schema وrenderer registry، ويختار renderer مناسباً بمحدد/رتبة بدلاً من ربط حقل واحد بتطبيق بصري وحيد. تدعم شروط العرض HIDE/SHOW/ENABLE/DISABLE، وتعالج schema condition حالة undefined صراحةً عبر failWhenUndefined. يمكن استعارة هذه الهندسة لتوليد settings panel قابل للتوسع، مع validation مستقل على الخادم. لا يعني تعطيل الحقل منع تعديل الطلب عبر API. [Custom renderers](https://jsonforms.io/docs/tutorial/custom-renderers/)، [Rules](https://jsonforms.io/docs/uischema/rules/)، [تنفيذ الشرط](https://github.com/eclipsesource/jsonforms/blob/fe789f416c47c7e6685fcec93cea333ba9b7725e/packages/core/src/util/runtime.ts#L65-L94)

أُضيف هذا المرجع لتحسين دراسة **نماذج التخصيص المشروطة** تحديداً؛ لا يوجد دليل على أنه بديل أفضل مطلقاً لكل page builder. لم تتوسع الدراسة عشوائياً بمحررات غير مرتبطة بالهدف.

## التجارة المستقلة: WooCommerce وMedusa وMercur

### ما يكمله WooCommerce وما لا يحله

يبيّن WC_Abstract_Order بيانات الطلب وبنوده، ويفصل HPOS OrdersTableDataStore بين orders/addresses/operational/meta مع ربط parent وrefund، بدلاً من افتراض أن كل طلب صف wp_posts. Store API يملك route `/checkout` وschema للمدخلات؛ يتضمن snapshot المختار `expected_total` للتحقق من تغير إجمالي وافق عليه العميل، وهو مثال معاصر مستقل لا يُنسب إلى Woo المستخدم مع العينة. [كيان الطلب](https://github.com/woocommerce/woocommerce/blob/9a7d52a603ac7a8ef87398b703bc74442cfb25f3/plugins/woocommerce/includes/abstracts/abstract-wc-order.php#L98-L132)، [مجموعات الجداول](https://github.com/woocommerce/woocommerce/blob/9a7d52a603ac7a8ef87398b703bc74442cfb25f3/plugins/woocommerce/src/Internal/DataStores/Orders/OrdersTableDataStore.php#L244-L265)، [مخطط التخزين](https://github.com/woocommerce/woocommerce/blob/9a7d52a603ac7a8ef87398b703bc74442cfb25f3/plugins/woocommerce/src/Internal/DataStores/Orders/OrdersTableDataStore.php#L3625-L3704)، [Checkout schema](https://github.com/woocommerce/woocommerce/blob/9a7d52a603ac7a8ef87398b703bc74442cfb25f3/plugins/woocommerce/src/StoreApi/Routes/V1/Checkout.php#L117-L121)

الفائدة هي فصل entity/business APIs عن شكل التخزين، وإعادة التحقق من السعر بالخادم. لا تقرر هذه القراءة طريقة توزيع ضرائب كل بلد أو ذرية كل checkout أو تفاصيل حجز المخزون؛ هذه مسارات خارج نطاق الملفات المختارة.

### Medusa: حجز الرد وهوية المحاولة وحدود الطبقات

يقفل payment service سجل الدفع ويعيد تحميل قبضه وردوده قبل فحص السقف داخل معاملة؛ يميز طلباً pending عن سابق النجاح، ويطابق المفتاح مع مبلغ العملية ويمرره إلى provider. في الوقت نفسه يسبق workflow فحصاً قد يغير استجابة إعادة رد كامل؛ لذا لا يصح تعميم ضمان الخدمة على API end-to-end. المفهوم الجدير بالنقل: **سقف مالي محمي، وهوية عملية ثابتة، وسجل مراحل المحاولة، وعقد مزود مستقل**. [القفل والسقف](https://github.com/medusajs/medusa/blob/2cf5235e8d47acb274b018a9a6d94c266eeeb5d0/packages/modules/payment/src/services/payment-module.ts#L1089-L1155)، [المفتاح والحالات](https://github.com/medusajs/medusa/blob/2cf5235e8d47acb274b018a9a6d94c266eeeb5d0/packages/modules/payment/src/services/payment-module.ts#L1005-L1056)، [الفحص الأعلى](https://github.com/medusajs/medusa/blob/2cf5235e8d47acb274b018a9a6d94c266eeeb5d0/packages/core/core-flows/src/payment/workflows/refund-payment.ts#L152-L184)

### Mercur: قرار العمولة وعكس مستحق البائع

CommissionLine يمثل مبلغاً ونسبةً وقاعدةً ومصدراً وقد يرتبط ببند أو شحن. Payout وPayoutReversal كيانان لهما مراجع وقيود فريدة جزئية على order/refund غير المحذوف. هذا أقرب لتعريف التزام سوق من مجرد مبلغ في شاشة. لكن تحديث commission lines يحذف سطوراً سابقة في upsert؛ فلا يُستنتج تاريخ محاسبي immutable. كما يعرض README automated split payouts ضمن enterprise؛ وجود كيانات core لا يثبت إتاحة تلك الوظيفة بكاملها. [سطر العمولة](https://github.com/mercurjs/mercur/blob/752e3d6ee73e437d9250bab907afe9d5d86f5757/packages/core/src/modules/commission/models/commission-line.ts#L3-L25)، [تحديث السطور](https://github.com/mercurjs/mercur/blob/752e3d6ee73e437d9250bab907afe9d5d86f5757/packages/core/src/modules/commission/service.ts#L120-L164)، [صرف](https://github.com/mercurjs/mercur/blob/752e3d6ee73e437d9250bab907afe9d5d86f5757/packages/core/src/modules/payout/models/payout.ts#L7-L44)، [عكس](https://github.com/mercurjs/mercur/blob/752e3d6ee73e437d9250bab907afe9d5d86f5757/packages/core/src/modules/payout/models/payout-reversal.ts#L6-L34)، [تمييز Enterprise](https://github.com/mercurjs/mercur/blob/752e3d6ee73e437d9250bab907afe9d5d86f5757/README.md#L118-L124)

التفصيل المقارن المالي بمراجع إضافية في `evidence/commerce-external.md`، وقواعد Dokan لا يعاد شرحها هنا. لا نختار Medusa أو Mercur كنواة مستقبلية في هذه المرحلة.

## مصفوفة أفضل المفاهيم وحدود الاستفادة

| المفهوم | شاهد المقارنة | ما يستحق الاعتماد معرفياً | ما يحتاج تحسيناً/تحققاً | معيار اختبار مستقل لاحق |
|---|---|---|---|---|
| Document أصل وRender مشتق | GrapesJS + Puck | حفظ معنى التحرير لا HTML فقط | schema migration ومراجع assets | save/load يعيدان نفس tree والمعنى بعد تحديث component |
| Component definition/instance | Craft + Grapes + Puck | تعريف معتمد وinstances ببيانات | namespace/version/resolver مفقود | رفض نوع غير مسجل وإظهار fallback يحفظ البيانات |
| Product card context | WoodMart + Puck + Bagisto | مكوّن سعر يتلقى View model | صلاحيات البيانات والتغير أثناء الشراء | معاينة متغير نفد مخزونه دون إنشاء بيع غير مسموح |
| Binding منفصل عن البيانات | Grapes DataSources + Puck resolveData | selectors ومصادر typed وfallback | cache invalidation وtenancy وtimeout | binding لا يعيد بيانات متجر آخر ولا أسرار credentials |
| Settings schema/UI schema | JSON Forms + Bagisto | validation مستقل عن controls | إظهار الحقل ليس authorization | نفس schema يرفض payload خبيثاً ولو أخفي control |
| توريث وأولوية | WoodMart presets | تتبع source of value | تعادل الأولوية وOR/AND والافتراضي | تقرير يفسر القيمة النهائية عند تضارب ثلاث scopes |
| Viewport مقابل Device | WoodMart + Puck | معاينة responsive مستقلة | touch/keyboard/RTL/cache | تخطيط معقول من320px إلى1440px واختبار فعلي لاحق |
| Template copy/reference | WoodMart library/Core blocks | تعريف المراجع وعمل clone مقصود | ترخيص/نسخ مشتقة/اعتماديات | import يكشف رابطاً مفقوداً قبل النشر |
| Draft/publication boundary | Bagisto sections | لا يقرأ الزائر draft | atomic publish وتعارض التحديثات | تعديلان متزامنان ونشر فاشل لا يتركان نصف نسخة |
| مجال التجارة مقابل UI | Dokan/Woo + builders | القلب يملك المال/الطلب | adapters ولا إعادة قواعد بالمتصفح | تغيير theme لا يغير إجمالي checkout أو الصلاحية |
| هوية عملية وسقف محمي | Medusa + فجوات Dokan | idempotency/concurrency كمطلب صريح | الاختبار عبر كامل السلسلة | نفس refund أو payout مرات وبترتيب مقلوب بلا أثر إضافي |
| Commission وPayout reversal | Mercur + Dokan | مصدر القرار ومرجع العكس | التعديل غير التاريخي/نضج المال | مطابقة القبض/الرد/التزام البائع/الصرف معاً |
| Extension contracts | registry Pro + editor types | تعريف تبعيات/capabilities/versions | enable/disable/failure states | تعطيل وحدة لا يحذف التزاماً مالياً ولا يكسر محتوى منشوراً |

كل عمود «ما يستحق الاعتماد» خلاصة هندسية؛ ليس إثبات أن مرجعاً واحداً يحقق كل الضمانات.

## فصل المحرك التجاري عن محرك الواجهات

```mermaid
flowchart LR
    Editor["Visual authoring / Fields / Template library"] --> Doc["Content document + schema version"]
    Doc --> Gate["Validation + authorization + publish revision"]
    Gate --> Renderer["Renderer + responsive tokens"]
    Renderer --> Bind["Typed binding resolver / read models"]
    Bind --> API["Marketplace API / SDK"]
    API --> Commerce["Vendors / Catalog / Cart / Orders / Rules"]
    Commerce --> Finance["Finance / ledger / payout / reconciliation"]
    Editor -. "preview context only" .-> Bind
```

النتيجة المقترحة: وثيقة محتوى وبروتوكول مكونات وسياسة إعدادات مستقلة؛ وواجهات قراءة تجارية محددة؛ وأوامر أعمال مصرح بها لا يستطيع template تعديلها. لا يشترط ذلك نقل schema من Puck أو Nodes من Craft أو Tables من Bagisto. 12 يحفظ حدود الطبقات، و14 يحدد بوابة اعتماد الدراسة قبل التصميم التفصيلي.

## نطاق غير مفحوص خارجياً

لم تفحص كل فروع أو اختبارات المستودعات، ولم تعمل benchmarks أو CI أو dependency installation أو قراءة جميع حزمها. لم يُختبر الاستيراد الفعلي بين المحررات أو قابلية نقل تصميم بينها. لم يُفحص كامل WooCommerce tax/stock/payment engine أو كل gateway provider. لم تُقرأ إصدارات تجارية من Medusa/Mercur/Bagisto، ولا تعتبر واجهة عرض WoodMart إثباتاً لنجاح كود 8.4.1. تكفي المقارنة لاختيار **مفاهيم وموضوعات تصميم**؛ لا تكفي لاتخاذ قرار تبنّي dependency أو إعلان جاهزية إنتاجية.
