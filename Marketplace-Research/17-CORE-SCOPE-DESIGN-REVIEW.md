# 17 — نطاق النواة وتصميمها للمراجعة قبل التنفيذ

> ⚠️ **نسخة مُراجَعة:** صدرت النسخة المعالجة لملاحظات المالك في [`17-CORE-SCOPE-DESIGN-REVIEW-v2.md`](17-CORE-SCOPE-DESIGN-REVIEW-v2.md). هذه النسخة (v1) محفوظة للسجل التاريخي فقط؛ أي اعتماد يُقدَّم على النسخة v2.

**الحالة:** مستند مراجعة (design review) وفق برومبت `16` و`START-HERE-ARENA.md`. لا يحتوي هذا المستند أي كود منتج ولا تثبيت تبعيات ولا اعتماداً نهائياً لتقنية. يوقف عند هذه النسخة بانتظار اعتماد المالك للنطاق والتصميم والتقنية.

**مفتاح التصنيف المستخدم في الجداول:**
- **[دراسة]** = ما ورد فعلاً في تقارير الدراسة (دليل موثق، لا تشغيل).
- **[توصية]** = استنتاج هندسي من الفريق، يحتاج مراجعة.
- **[افتراض]** = افتراح صغير يحل تفصيلة غير حاسمة، يُعتمد ضمن الاعتماد إن صمت عنه المالك.
- **[قرار]** = قرار أعمال يمنع التصميم التفصيلي حتى يُجاب عنه.
- **[مؤجل]** = وظيفة خارج النواة الأولى بقرار نطاق.

---

## 1. فهم الهدف والنطاق والمرفقات المقروءة فعلاً

### 1.1 ما قُرأ (جدول صريح)

| الملف | الحالة | أثره على هذا المستند |
|---|---|---|
| `START-HERE-ARENA.md` | قراءة كاملة | المراحل الأربع، قاعدة التوقف قبل الكود، قاعدة «ميّز ما قرأته» |
| `16-ARENA-MARKETPLACE-CORE-PROMPT.md` | قراءة كاملة | المتطلبات العشرة للنواة، قواعد السلامة الإلزامية، بنود الرد التسعة |
| `00-EXECUTIVE-SUMMARY.md` | قراءة كاملة | حكم كفاية الدراسة، الأرقام الدقيقة (11,641 سجل، 246 معرفاً، 42 وحدة Pro منها 17 بلا ملف دخول) |
| `13-GAPS-AND-RISKS.md` | قراءة كاملة | الفجوات، جدول المخاطر عالية الأولوية (FIN-12، FIN-16، BR-05/08، webhook، وثائق التحقق) |
| `14-RECOMMENDATIONS.md` | قراءة كاملة | مراحل الانتقال الثماني، 12 معيار قبول مرشحاً |
| `04-BUSINESS-RULES.md` | قراءة كاملة | BR-01..BR-11 ودورة العمليات |
| `05-DATA-MODEL.md` | قراءة كاملة (بما فيها الملحقان) | النموذج المفاهيمي 14 كياناً و16 علاقة، جرد 27 جدولاً، مفاتيح metadata |
| `06-FINANCIAL-ENGINE.md` | قراءة كاملة | FIN-01..FIN-16، معادلة العمولة، الأمثلة الرقمية، جدول المطابقة |
| `07-SECURITY-PERMISSIONS.md` | قراءة كاملة | مصفوفة الأدوار والعمليات، نقاط المراجعة عالية الأولوية |
| `12-INDEPENDENT-ARCHITECTURE.md` | قراءة كاملة | حدود الطبقات التسع، المبادئ الستة، حالات الاستخدام المرجعية |
| `08-WOODMART-UI-ARCHITECTURE.md` | قراءة كاملة | حدود Theme مع التجارة، التدخلات التجارية داخل Theme (WM-WOO-010/012) |
| `09-CUSTOMIZATION-ENGINE.md` | قراءة كاملة | مالك كل قيمة (options/presets/layouts/header)، توريث وأولوية |
| `10-DEPENDENCY-MAP.md` | قراءة كاملة | خريطة التبعيات الحالية، جدول ملكية الوظائف والوجهة المقترحة |
| `15-EXTERNAL-REFERENCES-AND-BEST-PRACTICES.md` | قراءة كاملة | التراخيص والcommits، أنماط GrapesJS/Puck/Craft/Medusa/Mercur/Bagisto/JSON Forms، جدول أفضل المفاهيم |
| `knowledge/README.md` | قراءة كاملة | تقسيمات المصفوفة و246 معرفاً |
| `knowledge/02-BUSINESS-RULES.csv` | قراءة كل الصفوف (الحقول الرئيسية) | ربط BR-01..11 بالتصور المستقل ومعايير الاختبار |
| `knowledge/03-FINANCIAL-ENGINE.csv` | قراءة كل الصفوف (الحقول الرئيسية) | ربط FIN-01..16 بالتصور المستقل ومعايير الاختبار |
| `knowledge/01,04,05,06` (قوائم المعرفات) | قراءة قائمة المعرف + الوظيفة لكل صف (92+39+64+24) | الإحالة إلى PRO/WM-WOO/WM-UI/EXT دون تحميل تفاصيلها كاملة |
| `11-KNOWLEDGE-EXTRACTION-MATRIX.csv` | **رأس الأعمدة فقط** (246 صفاً × 22 عموداً، 340KB) | اعتماداً على تقسيمات `knowledge/` وفق إرشاد START-HERE بدل تحميلها كاملة |
| `01-SOURCE-INVENTORY`، `02-DOKAN-ARCHITECTURE`، `03-DOKAN-FUNCTIONAL-CATALOG` | **لم تُقرأ** (مرحلة 4 عند الحاجة) | لا أدعاء لأي استفادة منها؛ إن ظهرت حاجة لتفصيل وظيفي سأطلب فتحها |
| مجلد `evidence/` | **لم يُقرأ** | سجلات تحقق تابعة للدراسة؛ لا تُستخدم هنا |

### 1.2 ما فهمته (خلاصة)

- الهدف: نواة تجارة مستقلة تماماً عن WordPress/WooCommerce/Dokan/WoodMart، قابلة لواجهة متجر بتصاميم مختلفة، بعقود وصلاحيات وسلوك قابل للتحقق. الدراسة **مصدر معرفة فقط** ولا تُنقل منها أكواد أو أسماء APIs داخلية.
- السيناريو المحوري للنواة الأولى: متجر/متجران يبيعان، عميل يضع بنودهما في سلة واحدة، checkout واحد ينتج حصصاً مستقلة لكل تاجر وعمولة موثقة لكل بند، والنتائج تظهر وفق نطاق الصلاحية.
- الحدود المعمارية التسع من `12` **حدود منطقية** داخل تطبيق معياري واحد (modular monolith) — لا microservices.
- قواعد السلامة العشر في برومبت 16 (عزل المستأجر، Money، توزيع الطلب، snapshots، idempotency، refund، payout، audit، provider events، privacy) **متطلبات تصميم لا يُأجل تعريفها**.
- المخاطر عالية الأولوية التي يجب ألا نعيد إنتاجها: تجاوز الاسترداد العكسي للقيد المتبقي (FIN-12)، مطابقة net واحد لا تكشف قيداً مفقوداً (FIN-16)، check-then-save دون حماية تكرار (BR-05/08، FIN-09/10)، عمولة سالبة بسبب subsidy (FIN-03/04/13)، user-agent بديلاً عن توقيع webhook، ربط وثيقة التحقق بوجود رابط فقط.

### 1.3 ما ينقصني وأثره على النواة المقترحة

| النقص | الأثر |
|---|---|
| تفاصيل 17 وحدة Pro بلا ملف دخول (booking، auction، wholesale، RFQ، vendor_staff، ...) | **لا تُبنى**؛ لا أشتق حالات أو أسعاراً من أسمائها. `[مؤجل]` |
| internals لـWooCommerce tax/stock/gateway (مصدر غير مرفق) | تُعرّف منافذ Tax/Shipping/Payment كـports بعقود خاصة بنا، لا بمحاكاة صيغ Woo. `[توصية]` |
| سياسات ضرائب البلدان والفواتير القانونية | خارج النواة؛ ضريبة النواة = سطر محسوب بسياسة رقمية معلنة فقط. `[مؤجل]` |
| سلوك مزودي دفع حقيقيون وأحداثهم | لا اتصال دفع حقيقي إطلاقاً في النواة الأولى؛ حالة payment attempt تُحاكى بمدخل يدوي/ sandbox لاحق. `[قرار D8]` |
| إثبات تشغيلي لأي شيء في الدراسة (لم تُشغّل المنتجات) | كل معايير القبول هنا **مستقبلية تُكتب كاختبارات فعلية عند التنفيذ** |
| `evidence/` و`11` كاملة | لا تؤخر التصميم؛ تُستدعى عند الحاجة لربط قرار بدليل |

---

## 2. جدول المتطلبات: النواة الأولى مقابل المؤجل والمجهول

المجالات العشرة كما وردت في برومبت 16 §3.

| # | المجال | في النواة الأولى (MVP) `[توصية]` | مؤجل بقرار `[مؤجل]` | مجهول / يحتاج قراراً `[قرار]` | معرفات ذات صلة `[دراسة]` |
|---|---|---|---|---|---|
| 1 | Identity & Access | حسابات، جلسات، مصادقة خادم، RBAC بالقدرات (ليس أدواراً فقط)، عضوية داخل متجر (Membership)، فصل الشخص الفعلي عن المتجر المفوض (acting_user + merchant_scope)، تدقيق | تسجيل اجتماعي، تحقق بريد/هاتف متقدم، موظفون متعددون بصلاحيات دقيقة (التصميم يسمح لاحقاً لكن لا يُنفذ) | — | 07 (الصف كامل)، BR-04..09 indirectly، PRO-M-vendor_staff `[مؤجل]` |
| 2 | Vendors & Stores | ملف متجر، حالات منفصلة: تسجيل → مراجعة → اعتماد → تمكين بيع، إعدادات تاجر محفوظة في نطاقه، منع خلطها بإعدادات المنصة | تحقق وثائق (vendor_verification)، إجازة بائع، دعم تاجر | متى يبدأ حق البائع (قبض مال أم اكتمال طلب)؟ `[قرار D2]` | 07، 05 (حساب المتجر)، BR مصفوفة العمليات، PRO-M-vendor_verification `[مؤجل]` |
| 3 | Catalog | منتج مملوك لتاجر واحد `[افتراض A6]`، متغيرات، أسعار، مخزون، ملكية، حالات نشر (draft/pending/published/archived)، مراجعة مؤجلة ككيان مستقل | SPMV/Offer مشترك، منتجات رقمية، إضافات منتج، علامات، SEO، استيراد/تصدير | نموذج الملكية: منتج تاجر مقابل CatalogItem/Offer مشترك — معروض ومستبعد من MVP | 05 (منتج وعروض)، BR-05/06 (حدود النشر — مرتبطة بالاشتراك `[مؤجل]`)، PRO-M-spmv `[مؤجل]` |
| 4 | Cart & Checkout | سلة ببنود وكميات، فحوص أهلية من الخادم (ملكية، مخزون، حدود)، تسعير مؤكَّد من الخادم، تقسيم حسب التاجر، خصومات/شحن/ضريبة وفق سياسة رقمية معلنة، مطابقة مجموع الحصص للإجمالي | خصومات تاجر (VendorDiscount)، min/max لكل تاجر، قسائم تاجر، شحن متقدم (مناطق/جداول)، توصيل تقديري | أساس الخصم في الحدود: subtotal قبل الخصم أم بعد؟ `[قرار D4]`، نموذج الضريبة `[قرار D5]` | BR-01/02/03، FIN-04/05، EXT-19 (expected_total) |
| 5 | Orders | طلب جامع (CheckoutOrder) + طلب تاجر (SellerOrder) + LineSnapshot ثابت + علاقات صريحة + حالات انتقال معلنة + منع تكرار الطلب بمفتاح idempotency | شحن/تتبع، RMA، طلبات يدوية، إشعارات | — | BR-03، FIN-05/07، EXT-18 (فصل الطلب عن المخزن) |
| 6 | Commission Rules | أولوية قابلة للتفسير: OrderItem→Product→Vendor→Global→Default مع **صفر صريح صالح**، snapshot للقرار + إصدار قاعدة، نسبة/ثابت/combine، subsidy مصرح به بحدود `[قرار D3]`، تقريب معلن | عمولة تعتمد على القسم (category) إن احتاجها MVP لاحقاً، تعقيدات الباقة | هل العمولة السالبة مسموحة؟ سقفها؟ `[قرار D3]` | FIN-01/02/03/04، BR-04 (عمولة الباقة) |
| 7 | Finance Boundary | تعريف Money (عملة + وحدة أصغر + تقريب)، استحقاق (Entitlement)، دفتر قيود append-only (LedgerEntry) بأصل/عكس، حجز السحب (reserve)، عقد مزود دفع كـport، refund: طلب + اعتماد + سقف من المقبوض + قيود عكس | محفظة، محاسبة إنتاجية، reconciliation بنكي حقيقي، chargeback، فواتير، صرف آلي | توقيت نضوج الاستحقاق ومدة الحجز `[قرار D2]`، تنفيذ صرف فعلي `[قرار D9]` | FIN-06..FIN-16 كاملة، 14 (12 معياراً) |
| 8 | Admin/Vendor/Customer APIs | use-cases مشتركة بثلاث واجهات، مخرجات عامة/خاصة مفصولة، policy واحدة لكل فعل عبر كل المداخل (REST + background) | batch/export واسع، واجهات Legacy | — | 07 (توحيد policy)، 12 (Admin/Vendor واجهتان) |
| 9 | Events & Extensions | عقد أحداث (outbox)، هوية عملية (event_id، قابلية إعادة التشغيل)، سجل extension manifest مع discovered→validated→enabled→disabled دون حذف تاريخ | متجر وحدات غني، marketplace إضافات | — | 12 (extension lifecycle)، 14 (معيار 11) |
| 10 | UI Integration Boundary | عقود قراءة (read models / view models) للمنتج والمتجر والسلة والطلب، view model لا يملك سعراً ولا صلاحية | محرر مرئي، document schema، design tokens، bindings، template library (كلها مصمَّمة كعقود في §4 و§6 لكن تنفيذها مؤجل) | — | 09، 10، 12 (نواة المحتوى)، 15، EXT-01..17، WM-UI-062..070 |

### 2.1 استبعادات المرحلة الأولى (صريحة)

`[مؤجل]` طبقاً لبرومبت 16 §3 وما بعده: كل وظائف Pro الـ17 غير المثبتة؛ المحرر المرئي الكامل؛ نظام مزاد؛ حجوزات؛ برامج ولاء؛ تكاملات بوابات الدفع المتعددة؛ microservices؛ SPMV؛ خصومات التاجر؛ مناطق الشحن المتقدمة؛ RMA/نزاعات؛ اشتراكات تاجر؛ وظائف Theme التجارية (خصم كمية/هدايا — تنتقل مستقبلاً إلى Rules/Core لا إلى واجهة) `[دراسة: 08/10]`؛ استيراد/تصدير كتالوج؛ إشعارات بريد/SMS فعلية.

---

## 3. قرارات ناقصة تمنع التصميم، وافتراضات صغيرة مقترحة

### 3.1 قرارات حاسمة `[قرار]` — إجابة واحدة لكل منها تكفي للبدء

| # | القرار | الخيارات | أثره على التصميم | اقتراح الفريق للمراجعة |
|---|---|---|---|---|
| **D1** | **عملة السوق** | (أ) عملة واحدة للتسوية والعرض (ب) عملة عرض + عملة تسوية مع FX | يحدد بنية Money، هل نقبل جمع عملتين، شكل الدفتر | MVP: عملة واحدة صريحة في إعداد المنصة (مثل USD أو SAR بحسب اختيار المالك)، لا FX إطلاقاً `[توصية]` |
| **D2** | **متى يصبح استحقاق التاجر قابلاً للسحب؟** | (أ) عند paid للطلب الجامع (ب) بعد completed لكل حصة تاجر (ج) فترة حجز قابلة للتهيئة | يحدد انتقالات الحالة، حساب available/reserved، اختبارات الزمن | (أ)+(ج): استحقاق عند paid + hold_days قابل للتهيئة (افتراضي 0 في sandbox)، والصرف يبقى يدوياً `[توصية]` |
| **D3** | **سياسة العمولة السالبة (subsidy)** | (أ) ممنوعة (ب) مسموحة بسجل subsidy وسقف | تحدد معادلة العمولة وقيود الدفتر | (ب): مسموحة فقط إذا موّل خصم معتمد (قسيمة إدارة)، تُسجل كـsubsidy صريح بسقف = الخصم الممول، لا تُخفى `[توصية]` — FIN-03/13 |
| **D4** | **نطاق الخصومات في MVP** | (أ) قسيمة منصة فقط (ب) + خصم تاجر | BR-02/ FIN-04 تعقيدان التخصيص | (أ): قسيمة منصة فقط؛ خصم التاجر `[مؤجل]` `[توصية]` |
| **D5** | **نموذج الضريبة في MVP** | (أ) سطر ضريبة بإعداد نسبة واحدة (ب) محرك ضرائب كامل | يحدد tax port و Allocation | (أ): نسبة واحدة أو جدول بسيط كـport، والمحرك المؤهل خارج sandbox `[توصية]` — لا ادعاء فاتورة قانونية |
| **D6** | **ملكية المنتج** | (أ) منتج مملوك لتاجر (ب) CatalogItem مشترك + Offer لكل تاجر | يحدد جداول الكتالوج وملكية المورد | (أ) `[افتراض A6]` — (ب) يُعاد تصميمه عند توسع النطاق |
| **D7** | **مسار اعتماد التاجر** | (أ) تسجيل ذاتي → pending → موافقة إدارة (ب) دعوة فقط | يحدد حالات Merchant | (أ) `[توصية]` — التسجيل لا يعني تمكين البيع `[دراسة: 07]` |
| **D8** | **معنى «الدفع» في MVP** | (أ) لا بوابة: الطلب يُنشأ بحالة awaiting_payment ويعتمدها مدير/يدوياً (ب) بوابة sandbox حقيقية | يحدد PaymentAttempt states وما يُختبر | (أ) في phases 1–5؛ بوابة sandbox في phase 6 خارج sandbox هذا `[توصية]` |
| **D9** | **تنفيذ الصرف** | (أ) يدوي: طلب → حجز → موافقة إدارة → إثبات تحويل يدوي (ب) اتصال PSP | يحدد Payout states | (أ) `[توصية]` — لا صرف آلي قبل اعتماد منفصل واختبار |

### 3.2 افتراضات صغيرة يمكن اعتمادها بصمت `[افتراض]`

- **A1** تسجيل زائر كعميل مسموح؛ checkout للضيف مسموح ويرتبط بحساب لاحقاً.
- **A2** لغة الواجهة الإنجليزية أولاً؛ RTL/localization عقود في SDK لا تنفيذ.
- **A3** مخزون يُحجز (يُخصم) عند تأكيد الطلب ويُعاد عند الإلغاء/الاسترداد الكامل؛ لا backorders.
- **A4** شحن MVP: سعر ثابت لكل تاجر (flat per seller) يمكن ضبطه؛ لا مناطق.
- **A5** لا مراجعات منتجات ولا تقييم متجر في MVP (كيانات `[مؤجل]`).
- **A6** منتج مملوك لتاجر واحد (يتطابق مع سيناريو «منتجات تاجرين»)؛ SPMV مستبعد.
- **A7** حدود min/max للسلة وخصومات التاجر خارج MVP (BR-01/02 مؤجلان كسلوك، لكن تصميم CartLine يترك لهما موضعاً).
- **A8** إعدادات المنصة وإعدادات التاجر جدولايان منفصلان؛ لا «options» عامة تقرأها الواجهة مباشرة.

---

## 4. خريطة الوحدات والكيانات وcheckout متعدد التجار

### 4.1 الحدود المعمارية (تطبيق معياري واحد) `[توصية بناءً على 12/10]`

```mermaid
flowchart TD
    subgraph Clients
        A[Admin app]
        V[Vendor app]
        C[Storefront / customer]
        U[Future UI customization engine]
    end

    A --> SDK
    V --> SDK
    C --> SDK
    U -. read models only .-> SDK

    subgraph Modular Monolith
        SDK["SDK boundary — API schemas / events / versioning"]
        SEC["Security — identity, session, capabilities,\nresource ownership, tenant scope, audit context"]
        CORE["Core — merchants, catalog, cart,\ncheckout split, orders, fulfillment refs"]
        RULES["Rules — versioned policies:\ncommission, eligibility, limits, explained decisions"]
        FIN["Finance — Money, entitlements,\nledger, refund boundary, reserve, payout boundary"]
        PRO["Pro (optional packs) — cases, membership extras\n— phase 6+, behind extension registry"]
        UI["UI contracts — read models / view models\n(no pricing, no authorization)"]
        PORTS["Infrastructure ports — storage, search, media,\nmail, scheduler, tax, shipping, payment adapters"]
    end

    SDK --> SEC
    SDK --> CORE
    CORE --> RULES
    CORE --> FIN
    FIN --> RULES
    PRO --> CORE
    PRO --> FIN
    UI --> SDK
    CORE --> PORTS
    FIN --> PORTS
```

**قواعد ملكية صريحة:**
- كل كيان مملوك لوحدة واحدة: `Merchant/Membership → Core`، `CommissionRule → Rules`، `LedgerEntry/Entitlement/Reserve → Finance`، `CapabilityDecision/AuditLog → Security`، `read models → SDK/UI`.
- الواجهة لا تكتب في جداول Money ولا تتخذ قرار الصلاحية أو السعر النهائي `[دراسة: 10/12]`.
- لا يُسمح لوحدة بقراءة جداول وحدة أخرى مباشرة؛ التواصل عبر عقود داخلية (واجهات typed) `[توصية]`.

### 4.2 الكيانات والعلاقات (نموذج مستقل، مبني على 05 مع امتدادات MVP)

```mermaid
erDiagram
    Account ||--o{ Session : authenticates
    Account ||--o{ Membership : holds
    Merchant ||--o{ Membership : grants
    Merchant ||--|| MerchantSettings : configures
    Merchant ||--o{ Product : owns
    Product ||--o{ ProductVariant : has
    ProductVariant ||--|| Price : quoted_in
    ProductVariant ||--|| InventoryLevel : stock_of

    Account ||--o{ Cart : owns
    Cart ||--o{ CartLine : contains
    ProductVariant ||--o{ CartLine : referenced_by
    Merchant ||--o{ CartLine : groups_by

    Cart ||--o{ CheckoutOrder : may_become
    CheckoutOrder ||--|{ SellerOrder : splits_into
    Merchant ||--o{ SellerOrder : fulfills
    SellerOrder ||--|{ LineSnapshot : freezes
    ProductVariant ||--o{ LineSnapshot : priced_at
    SellerOrder ||--o{ Allocation : distributes
    CheckoutOrder ||--o{ CommissionDecision : resolves
    CommissionDecision ||--o{ LineSnapshot : stamps
    CheckoutOrder ||--o{ PaymentAttempt : attempts
    CheckoutOrder ||--o{ RefundRequest : may_refund
    RefundRequest ||--o{ RefundExecution : executes
    RefundRequest ||--o{ LedgerEntry : reverses_via

    Merchant ||--o{ Entitlement : earns
    CheckoutOrder ||--o{ Entitlement : creates
    Entitlement ||--o{ LedgerEntry : posts
    Merchant ||--o{ WithdrawalRequest : requests
    WithdrawalRequest ||--|| Reserve : holds
    WithdrawalRequest ||--o{ Disbursement : settles
    Disbursement ||--o{ LedgerEntry : clears

    CommissionRule ||--o{ CommissionDecision : versioned_by
    Account ||--o{ AuditLog : acts_in
    Merchant ||--o{ AuditLog : scoped_to
    ExtensionManifest ||--o{ DomainEvent : emits
```

**نقاط تصميم أساسية `[توصية]`:**
- `LineSnapshot` يجمّع سعر العملة والكمية والضريبة ونسبة العمولة ومصدرها وقت الشراء — لا يعد ارتفاع السعر أو تعديل القاعدة فواتير القديمة `[دراسة: FIN-01/07، 05]`.
- `Allocation` يوزع خصم/شحن/ضريبة على الحصص بمصدر ومالك لكل جزء `[دراسة: FIN-04/05]`.
- `Reserve` (حجز) منفصل عن `Entitlement` (مستحق) منفصل عن `Disbursement` (تحويل مثبت) — ثلاثة كيانات لا رصيد واحد `[دراسة: FIN-07/08/13، 14]`.
- `LedgerEntry` append-only: قيد أصل + قيد عكس مرتبطان (`reverses_entry_id`)، لا محو `[دراسة: 14]`.
- `CommissionDecision` يحمل rule_id + rule_version + source + inputs_hash — قابل لإعادة التفسير `[دراسة: FIN-01]`.

### 4.3 تدفق checkout متعدد التجار (سيناريو MVP)

```mermaid
sequenceDiagram
    participant CU as Customer
    participant API as SDK/API boundary
    participant SEC as Security
    participant CORE as Core
    participant RULES as Rules
    participant FIN as Finance

    CU->>API: POST /cart/lines (variant_id, qty)
    API->>SEC: authenticate + capability check
    API->>CORE: add line (vendor derived from product, NOT from client)
    CORE->>CORE: validate stock + ownership (server-side)

    CU->>API: POST /checkout/quote (cart_id, idempotency_key)
    API->>CORE: price from server (no client prices)
    CORE->>RULES: resolve commission per line (priority chain, explicit zero)
    RULES-->>CORE: CommissionDecision (source, version, %, flat)
    CORE->>FIN: compute allocations (discount/shipping/tax split per seller)
    FIN-->>CU: quote: per-seller shares + fees + grand total (expected_total)

    CU->>API: POST /checkout/confirm (cart_id, expected_total, idempotency_key)
    API->>SEC: re-authenticate, derive merchant scopes
    API->>CORE: create CheckoutOrder in ONE transaction
    CORE->>CORE: re-price + re-resolve (server truth, ignore client prices)
    CORE->>CORE: create SellerOrder ×N + LineSnapshot ×M + Allocation
    CORE->>RULES: snapshot CommissionDecision per line
    CORE->>FIN: create PaymentAttempt (awaiting_payment) + outbox events
    CORE-->>API: order_id (replay of same key returns SAME order)
    Note over CORE,FIN: crash before commit → nothing persisted;<br/>crash after commit → retry returns same order (no dup shares)

    CU->>API: POST /payments/{id}/mark-paid (admin/manual in MVP)
    API->>FIN: PaymentAttempt → succeeded (idempotent by attempt_id)
    FIN->>FIN: post LedgerEntries (entitlements per seller, platform commission)
    FIN->>FIN: stock confirmed, events emitted via outbox
```

### 4.4 حدود المال وUI وSecurity (ملخص قواعد)

| الحد | القاعدة `[توصية مبنية على دراسة]` |
|---|---|
| **المال** | لا تجمّع عملتين؛ دقة العملة من جدول عملات معلن (لا افتراض رقمين)؛ مجموع حصص الأبناء = إجمالي الأب وفق سياسة تقريب واحدة؛ الأب لا يُقيَّد إيراداً مرتين مع الأبناء (FIN-07)؛ قيود الدفتر لا تُعدَّل تُصحَّح بعكس |
| **UI** | تقرأ view models فقط؛ لا تملك السعر النهائي ولا الصلاحية؛ إخفاء عنصر لا يمنع API؛ معاينة المحتوى منفصلة عن حقيقة التجارة (عقد للمستقبل) |
| **Security** | vendor_id من سياق مُشتق موثوقاً لا من المتصفح؛ policy واحدة لكل فعل عبر REST/background/batch؛ فصل shipment.read عن shipment.manage (درس 07)؛ لا قبول أحداث مالية قبل تحقق signature فعلي (لا User-Agent)؛ وثائق التحقق في نطاق خاص غير عام |

---

## 5. حالات الكيانات والـinvariants والاستثناءات

### 5.1 آلات الحالة `[توصية]`

| الكيان | الحالات | انتقالات صريحة واستثناءات |
|---|---|---|
| **CheckoutOrder** (الأب) | `draft → awaiting_payment → paid → completed`؛ فروع: `cancelled`، `refunded`، `partially_refunded` | `paid` فقط بعد نجاح PaymentAttempt مؤكد؛ `completed` قرار تشغيلي بعد تأكيد التاجر/الإدارة؛ لا رجوع من `completed` إلى `paid` — التعديل بقيد تصحيح `[FIN-07]` |
| **SellerOrder** (الحصة) | `pending → processing → shipped? → completed`؛ `cancelled`، `refunded`، `partially_refunded` | مستقلة قليلاً عن الأب: إلغاء حصة لا يلغي الأب تلقائياً إلا بقاعدة معلنة؛ مجموع حالات الأبناء يقود عرض الأب لا يعكسها آلياً |
| **Merchant** | `registered → pending_review → approved → selling_enabled`؛ `on_hold`، `disabled` | `registered` لا يمنح نشر منتجات؛ `on_hold` يوقف النشر والبيع الجديد دون حذف المنتجات؛ `disabled` يستلزم قراراً موثقاً بالسبب |
| **Product** | `draft → pending_review → published → archived`؛ `rejected` (سبب) | انتقال لـ`published` يتطلب merchant في `selling_enabled`؛ `on_hold` يعيد المنشور إلى `pending_review` لا يحذفه |
| **PaymentAttempt** | `created → processing → succeeded \| failed \| unknown` | `unknown` (انقطاع بعد إرسال) لا يتحوّل إلا بإثبات؛ إعادة المحاولة = attempt جديد بمفتاح جديد؛ تأكيد `succeeded` idempotent بمعرف المحاولة `[BR-08، EXT-19/20]` |
| **RefundRequest** | `requested → approved \| rejected → executing → succeeded \| failed` | السقف: مجموع refunds ≤ المقبوض من العميل (لا نصيب تاجر بعد صرفه — ينتج debt/reversal) `[FIN-11/12، 14-7]`؛ `approved` ≠ نجاح المزود `[FIN-14]` |
| **WithdrawalRequest** | `requested → reserved → provider_attempted → settled`؛ `rejected` (يحرر الحجز)، `failed` (يحرر الحجز) | وجود `reserved` سابق يمنع طلباً جديداً؛ الحجز يُحرَّر بالرفض/الفشل دون مضاعفة الرصيد `[FIN-08/09، 14-8]` |
| **Entitlement** | `accrued → payable (بعد hold) → reserved → cleared` | تاريخ الإتاحة من السياسة لا من تاريخ القراءة `[FIN-07]` |
| **LedgerEntry** | `posted` فقط + `reversal_of` | لا delete/update مالي؛ التصحيح قيد جديد مرتبط `[14]` |
| **Extension** | `discovered → validated → enabled ↔ disabled` | التعطيل يمنع الأوامر الجديدة ويحفظ التاريخ والقيود القائمة `[12]` |

### 5.2 الـinvariants (يُختبر كخصائص في التنفيذ)

- **I1** لكل CheckoutOrder: `sum(SellerOrder.total) + platform_adjustments == CheckoutOrder.total` وفق تقريب معلن واحد (يُختبر بخصائص عشوائية على مبالغ).
- **I2** لكل SellerOrder: `sum(LineSnapshot) + allocations == SellerOrder.total`؛ لا حصة يتيمة بعد crash (معاملة واحدة).
- **I3** مفتاح idempotency واحد → أثر واحد: إعادة confirm بعد timeout لا تنشئ طلباً ثانياً ولا حصصاً مكررة.
- **I4** snapshots لا تتغير: تعديل سعر/قاعدة بعد البيع لا يغيّر LineSnapshot ولا CommissionDecision المخزّن.
- **I5** الدفتر متزن: لكل عملية مالية مجموع debit == credit داخل عملة واحدة؛ الفروق (إن وجدت) تُسجَّل كقيد فرق لا تُبتلع.
- **I6** `available = accrued − reserved − cleared`؛ لا يصبح المبلغ متاحاً بإعادة حساب العرض وحده (درس FIN-16: المطابقة تقارن كل المراجع).
- **I7** عزل المستأجر: كل query تمرّ بـmerchant_scope مشتق؛ لا استثناءات list/detail/create/update/delete/batch/export والمهام الخلفية.
- **I8** السعر يأتي من الخادم دائماً: client يرسل expected_total للمطابقة فقط (EXT-19)؛ اختلاف → رفض بوضوح.
- **I9** العمولة لكل سطر محسومة مرة وتُخزَّن؛ لا إعادة حساب صامتة لطلب قديم (أي إعادة حساب = قيد تصحيح معلن).
- **I10** لا معلومة مالية خاصة (وثائق، مفاتيح، PII مالي) في responses عامة أو logs غير منقحة.

### 5.3 الاستثناءات الموثقة التي يجب أن تظهر كسياسات لا كأخطاء

| الحالة | السلوك المطلوب | المرجع |
|---|---|---|
| عمولة سالبة بسبب خصم ممول | مسموحة كـ`subsidy` مسجل بسقف؛ لا تُعامل كخطأ صامت | FIN-03/04/13 `[دراسة]` + D3 |
| استرداد جزئي يتجاوز الباقي | منع تجاوز الحصة المتبقي؛ سقف منفصل لرد العميل عن عكس نصيب التاجر | FIN-12 (مثال 20−(15+8)) `[دراسة]` |
| فرق تقريب في التوزيع النسبي | يُسجَّل كفرق قابل للتحقيق لا يُمحى | FIN-06 `[دراسة]` |
| رصيد سالب/التزام دعم قائم | يظهر كـdebt بمعنى معلن لا كرصيد مخفي | 13/14 `[دراسة]` |
| حدث مزود مكرر/مرتّب عكساً | نفس الأثر مرة واحدة (مفتاح الحدث + سجل مراحل) | EXT-20، FIN-13 `[دراسة]` |

---

## 6. البدائل التقنية والمضاربات والتوصية والاستضافة

> لا تثبيت ولا scaffolding في هذا الرد. الاختيار النهائى بانتظار اعتماد D-قرارات + التقنية.

### 6.1 البديل A — TypeScript على Node 22 (modular monolith)

| البند | الوصف |
|---|---|
| التنفيذ | Node 22 + TypeScript strict، ويب فريمورك خفيف (Fastify أو Hono)، عقود مدخلات/مخرجات بـZod (أو ما يكافئها) |
| التخزين | PostgreSQL 15+ للإنتاج؛ **SQLite للاختبارات داخل sandbox** (متاح فعلياً هنا)؛ migrations SQL صريحة مُصدَّرة |
| الاختبارات | node:test أو vitest + اختبارات تكامل على قاعدة حقيقية (SQLite هنا، Postgres في CI الإنتاجي) |
| المميزات | أنواع Money/IDs كـbranded types تُفحص وقت البناء؛ لغة واحدة لاحقاً بين الخادم وSDK وواجهات؛ runtime موجود في بيئتي؛ state machines وعقود قابلة للتعبير بأنواع مشتركة |
| المخاطر | صرامة الأنواع لا تمنع أخطاء المنطق وحدها؛ تطور المشروع قد يغري بتعقيد واجهات مفرطة |

### 6.2 البديل B — Python 3.11 + FastAPI

| البند | الوصف |
|---|---|
| التنفيذ | Python 3.11 + FastAPI + Pydantic v2، SQLAlchemy/Alembic أو SQL صريح |
| التخزين | نفسه: PostgreSQL إنتاجاً، SQLite في sandbox (متاح) |
| الاختبارات | pytest + testcontainers عند توفر Docker (غير متاح في sandbox) |
| المميزات | نضج ecosystem البيانات، تعبير سهل عن منطق مالي، فريق أسرع في البحث التجريبي |
| المخاطر | عقود SDK المستقبلية تُكتب بطريقتين؛ بعض ضمانات الأنواع أضعف خارج mypy الصارم؛ بيئة Python هنا متاحة لكن دون إدارة خدمات |

### 6.3 التوصية `[توصية]`

**البديل A (TypeScript/Node)** للأسباب: (1) بنية المال (Money، معرّفات العملية، آلات الحالة) تستفيد من فحص الأنواع وقت البناء عبر الخادم والعقود معاً؛ (2) البيئة توفر Node 22 + SQLite لتشغيل اختبارات تكامل حقيقية الآن دون تثبيت؛ (3) نفس اللغة تخدم لاحقاً SDK الواجهة ومحرك التخصيص دون طبقات ترجمة. **البديل B معقول ومعادل الوظائف** — إن كان لدى المالك خبرة Python أعمق فليُعتمد B؛ السبب الوظيفي لا يحسم وحده.

### 6.4 متطلبات الاستضافة والتشغيل `[توصية]`

| المستوى | المتطلبات |
|---|---|
| sandbox (الآن) | عملية واحدة، SQLite، مراقبة بسجلات مبنية JSON، اختبارات ضمن دورة العمل؛ **لا production، لا أموال حقيقية** |
| production (لاحقاً، خارج هذه البيئة) | Linux، PostgreSQL مُدار مع PITR، reverse proxy + TLS، تخزين كائنات للوسائط، إدارة أسرار، مهام مجدولة موثوقة، نسخ احتياطي مُختبر الاستعادة، مراقبة (metrics + error tracking + تدقيق مالي دوري)، فصل بيئات staging/production، مزود دفع معتمد بعقود signature |

---

## 7. استراتيجية persistence والمعاملات وidempotency والتدقيق والمراقبة والنسخ

`[توصية]` — دون اختراع ضمانات لا أستطيع إثباتها:

1. **Persistence:** قاعدة علائقية + migrations إصدارية في المستودع. snapshots كأعمدة مكتوبة + JSON للتفصيل؛ دفتر مالي append-only بفهرس فريد على `(idempotency_key)` و`(provider, event_id)`. لا NoSQL في MVP.
2. **المعاملات:** معاملة قاعدة واحدة لكل use case (إنشاء طلب = صف واحد للأب + حصص + snapshots + outbox). قفل صفوف على: المخزون، أرصدة الدفتر، الحجوزات؛ optimistic concurrency بعمود `version` حيث لا يلزم قفل. لا معاملات موزعة (لا microservices).
3. **Idempotency:** مفتاح في الطلب (Header/body) يُخزَّن مع hash الـpayload والنتيجة؛ إعادة الطلب بنفس المفتاح تعيد النتيجة نفسها؛ التعارض في المفتاح مع payload مختلف → 409. أحداث المزود تُعالَج مرة واحدة بمفتاح خارجي. قيود فريدة في القاعدة كخط دفاع أخير.
4. **Audit:** كل عملية حساسة تكتب: الفاعل الحقيقي، النطاق (merchant)، المورد، القرار، السبب، before/after للحقول非المالية. التصحيح المالي قيد أصل/عكس مرتبطان — لا محو أبداً.
5. **المراقبة والأخطاء:** سجلات مبنية JSON بمعرّف ارتباط (correlation_id) و**تصفية إلزامية** لـPII/المفاتيح؛ مقاييس: زمن الاستجابة، معدل الأخطاء، طول طوابير outbox، **فحص توازن دوري** (I5) وفحص تطابق available مع تفصيل القيود (درس FIN-16) كمهمة مجدولة تُقارن كل المراجع لا net واحداً.
6. **النسخ والاستعادة:** في sandbox: نسخ ملف SQLite + `PRAGMA integrity_check` كاختبار استعادة فعلي يُشغَّل. في production: نسخ يومية + WAL وفحوص استعادة دورية — **لا أدعاء PITR قبل تشغيله فعلاً**.
7. **صريح عدم الادعاء:** لا reconciliation مع بنك حقيقي، لا إثبات توازن تحت حمل، لا ضمان متعدد العقد — كلها تحتاج مرحلة تأهيل مستقلة (14 §6).

---

## 8. خطة المراحل ومعايير القبول والاختبارات والمخاطر وفصل sandbox عن production

### 8.1 المراحل الصغيرة `[توصية]`

| المرحلة | المحتوى | شرط الانتقال (قبول) |
|---|---|---|
| **P0 — اعتماد** | هذا المستند + إجابات D1–D9 + glossary | توقيع المالك على النطاق والتصميم والتقنية |
| **P1 — الأساس** | بنية المشروع، config بلا أسرار، migrations، هوية/جلسات/قدرات، tenant scope middleware، هيكل audit، مفاتيح idempotency | اختبارات: مصفوفة دور×فعل، عزل list/detail/create/update/delete/batch/export، جلسة منتهية مرفوضة — كلها تمر فعلاً |
| **P2 — التجار والكتالوج** | Merchant states، إعدادات تاجر، Product/Variant/Price/Inventory، ownership وحالات النشر | تاجر A لا يقرأ/يعدّل مورد تاجر B حتى بتغيير المعرّف؛ سعر ومخزون من الخادم فقط |
| **P3 — السلة والcheckout** | Cart، quote، تقسيم الحصص، snapshots، CommissionDecision، معاملة idempotent واحدة، expected_total | سيناريو MVP كاملاً: تاجران + خصم + شحن + ضريبة + مطابقة I1–I3؛ اختبار crash/retry؛ خصائص I1 على مبالغ عشوائية |
| **P4 — حافة المال** | Money policy، Ledger، Entitlement/Reserve، PaymentAttempt يدوي، RefundRequest بسقف، WithdrawalRequest + حجز + إثبات يدوي | تكرار refund/withdraw/pay بالتزامن = نتيجة واحدة؛ اختبارات FIN-12 بنمطه (20/15/8)؛ قيود أصل/عكس متطابقة |
| **P5 — العقود** | SDK: عقود API + أحداث outbox + extension registry (enable/disable) + read models للواجهة | عقد أحداث يعيد التشغيل بأثر واحد؛ تعطيل وحدة لا يحذف تاريخاً؛ read model لا يعيد سعراً صلاحياً |
| **P6 — تأهيل production** *(خارج sandbox)* | بوابة دفع ببيئة sandbox حقيقية، محرك ضرائب مؤهل، مطابقة مع مزود، اختبارات حمل وأمان، backup/restore مُختبر | منفصل ببوابة صريحة؛ لا يبدأ من هذه البيئة تلقائياً |

### 8.2 معايير قبول مرشحة (مشتقة من 14، تُكتب كاختبارات عند التنفيذ)

1. عزل تاجر عبر كل المداخل (تغيير المعرّف لا يكشف مورداً).
2. checkout بمتجرين وخصمين وشحنين وضرائب: مجموع الحصص = الإجمالي الموافق عليه بسياسة تقريب معلنة.
3. انقطاع بعد حفظ الأب وقبل آخر ابن: لا حصة يتيمة ولا تكرار عند إعادة المحاولة.
4. عمولة بصفر صريح تتقدم؛ تعديل السياسة بعد البيع لا يغير snapshot.
5. قسيمة إدارة تظهر كتبند مفهوم؛ لا رصيد قابل للصرف بلا تغطية/سياسة (D3/D4).
6. تكرار refund/withdraw/payment بالتزامن أو بعد timeout = نتيجة محددة بلا أثر إضافي.
7. refund بعد صرف التاجر ينتج reversal/debt معلناً؛ سقف العميل منفصل عن نصيب التاجر.
8. طلب سحب يحجز قبل «المحاولة»؛ الرفض/الفشل يعيدان الحجز دون مضاعفة.
9. تغيير theme/واجهة لا يغيّر إجمالي checkout ولا صلاحية (باختبار read model).
10. إجراءات المال لا تعتمد على قيم يعلنها المتصفح؛ السجلات لا تكشف وثائق أو مفاتيح.

### 8.3 استراتيجية الاختبار (ما سيُشغَّل فعلاً هنا)

- وحدة: منطق Money والتقريب، أولوية العمولة، آلات الحالة.
- تكامل: مسارات حقيقية على SQLite داخل المعاملات نفسها.
- خصائص: I1/I5 على مدخلات عشوائية (property tests).
- تزامن: طلبات متوازية على نفس المورد (مخزون/حجز/مفتاح idempotency).
- اختبارات انهيار: حقن فشل بين مراحل المعاملة ثم إعادة المحاولة.
- **لا** اختبارات أداء واسعة، لا اختبارات RTL حية، لا اختبار دفع حقيقي في sandbox.

### 8.4 المخاطر النوعية (تقدير نوعي)

| المخاطر | why | التخفيف |
|---|---|---|
| تسريب عزل المستأجر | أكثر أخطاء الأسواق تكراراً | policy واحدة + اختبارات مصفوفة إلزامية في P1/P2 |
| خطأ في Money/التقريب | صامت وشحيح الاكتشاف | أنواع صريحة + خصائص I1 + جدول دقة عملة |
| فجوة idempotency | أثر مالي مزدوج | مفاتيح + قيود فريدة + اختبارات تزامن |
| انحراف snapshots عن السياسة | فواتير تاريخية خاطئة | I4 + منع إعادة الحساب الصامتة |
| تضخم النطاق (سحب وظائف Pro/Theme) | 17 وحدة بلا أدلة | جدول الاستبعادات §2.1 صريح |
| تعقيد UI مبكر | يسبق عقود استقرارها | read models فقط حتى P5 |

### 8.5 فصل sandbox عن production `[توصية]`

| | sandbox (هذه البيئة) | production (مرحلة P6+) |
|---|---|---|
| قاعدة | SQLite ملفي | PostgreSQL مُدار + PITR |
| أموال | لا بوابة حقيقية؛ payment يدوي تجريبي يُوسم تجريبياً | بوابة معتمدة + توقيع أحداث |
| بيانات | بيانات اختبار مولَّدة فقط | بيانات حقيقية بموافقة وخصوصية |
| نشر | لا نشر | بيئة مستقلة + بوابة اعتماد |
| ادعاءات | نتائج اختبارات محلية فقط | أداء/أمان/مطابقة مُختبرة مستقلاً |

---

## 9. ما لن أستطيع إثباته أو تشغيله في بيئتي (إقرار صريح)

1. **لا PostgreSQL ولا Docker** في sandbox (apt بلا حزمة postgresql، uid غير جذر) — اختبارات Postgres لا تُشغَّل هنا؛ SQLite هو المثبت التشغيلي. أي ادعاء توازن على Postgres سيكون غير مُختبر في هذه البيئة.
2. **لا PHP** — لا يمكن تشغيل Dokan/WooCommerce أصلاً (وهو مقصود: لا نشغّل المنتجات المرجعية).
3. **لا اتصال دفع حقيقي ولا webhook وارد** (الشبكة الصادرة مقيّدة بمراجع محددة) — لا إثبات سلوك مزود.
4. **لا بريد/SMS فعلي**، لا خدمات خارجية مدفوعة، لا حسابات طرف ثالث.
5. **لا نشر production** ولا قياسات أداء واسعة ولا فحوص اختراق.
6. **لم أقرأ** `evidence/` ولا `01/02/03` ولا المصفوفة `11` كاملة (مذكور في §1.1) — ولا أدعاء الاستفادة منها.
7. **كل معايير القبول أعلاه لم تُنفذ بعد**؛ ستُكتب وتُشغَّل كاختبارات فعلية عند اعتماد مرحلة التنفيذ، وسأرفق نتائج الأوامر الفعلية حينها.
8. الدراسة نفسها (13/14) تصرّح أنها ليست إثبات تشغيل أو سلامة مالية — وأحتفظ بهذا الحكم.

---

## 10. طلب الاعتماد

أنتظر من المالك:
1. **اعتماد النطاق** (جدول §2 + الاستبعادات §2.1).
2. **الإجابات عن D1–D9** (§3.1) — أو القبول بالافتراضات المقترحة فيها.
3. **اعتماد التصميم** (§4–§5) أو تعديله.
4. **اعتماد التقنية**: البديل A مقابل B (§6).
5. **تحديد المرحلة الأولى للتنفيذ**: مقترح P1 (الأساس + العزل) فـP2/P3 حسب السيناريو المرجعي.

**لا يبدأ أي كود منتج أو تثبيت تبعيات قبل ورود هذا الاعتماد.**
