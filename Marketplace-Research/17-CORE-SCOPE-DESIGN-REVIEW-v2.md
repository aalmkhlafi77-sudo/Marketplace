# 17v2 — النطاق والتصميم: نسخة معدلة بعد ملاحظات المالك (14 بنداً)

> ⚠️ **حُدِّث:** صدرت النسخة المحدَّثة وفق المستندين `20` و`23` في [`17-CORE-SCOPE-DESIGN-REVIEW-v3.md`](17-CORE-SCOPE-DESIGN-REVIEW-v3.md). هذه النسخة (v2) للسجل؛ المناقشة الحالية على v3.

**الحالة:** مسودة تصميم للمراجعة. **لا شيء معتمد**: لا نطاق، لا تصميم، لا تقنية، لا افتراضات، لا مرحلة تنفيذ. لا كود منتج، لا تثبيت تبعيات، لا مدفوعات، لا نشر.
**المرجع:** ملاحظات المالك على `17-CORE-SCOPE-DESIGN-REVIEW.md` (v1). هذا المستند يستبدل v1 في مناقشة الاعتماد، ويبقى v1 محفوظاً للإTrail التاريخي.
**مفتاح التصنيف:** `[دراسة]` دليل من الدراسة · `[توصية]` استنتاج هندسي ينتظر المراجعة · `[قرار]` يحتاج إجابة صريحة من المالك (سجل §2) · `[مؤجل]` خارج النواة الأولى · **الحالة في السجل:** `proposed` / `approved` / `deferred` — **لا اعتماد بالسكوت.**

---

## 1. ما عولج من ملاحظات المالك (خريطة سريعة)

| # | الملاحظة | القسم المعالج فيها |
|---|---|---|
| 1 | إلغاء اعتماد الافتراضات بالسكوت؛ سجل قرارات unified | §2 (سجل القرارات) |
| 2 | فصل العملية المالية عن محاولات الاتصال؛ هوية محفوظة وإثبات/مطابقة قبل أي عملية جديدة | §4 |
| 3 | حجز السحب: فشل نهائي مقابل unknown؛ حالات مطابقة؛ موافقة إدارية؛ تفرد مرجع التحويل اليدوي | §5 |
| 4 | الرصيد المتاح: صيغة + مثالا 100/40/20/10 واسترداد بعد صرف | §6 |
| 5 | بوابة اختبار على المحرك المعتمد (PostgreSQL)؛ صريح حدود البيئة | §14.1، §18 |
| 6 | JournalTransaction / LedgerAccount / LedgerPosting؛ إيصال الحدث مقابل القيود؛ تصحيح مرتبط بالأصل؛ طابور فروق | §7 |
| 7 | المخزون: reserve/commit/release ومدة وانتهاء؛ لا خصم مزدوج عند الدفع؛ استرداد ≠ إرجاع مخزون | §8 |
| 8 | التفويض: خمسة نطاقات؛ تأكيد الدفع اليدوي لـPlatformAdmin فقط مع تدقيق | §9 |
| 9 | آلات الحالة: منع rejected→executing؛ لا تنفيذ قبل approved؛ تجميع الأبناء؛ التعليق لا يمس الموافقة التحريرية | §10 |
| 10 | quote revision/hash؛ platform_adjustments محدد الأنواع | §11 |
| 11 | حدود الوحدات: المخزون لـCore؛ مسار التسعير يجمع، Finance يتحقق ويرحل؛ read model يعرض ولا يحسب | §12 |
| 12 | تبعيات المراحل: Money/PaymentAttempt/outbox في P3؛ لا ادعاء اختبارات لمسارات لم تنفذ | §16 |
| 13 | استعادة SQLite متسقة + فحوص تجارية في بيئة معزولة | §15 |
| 14 | outbox/inbox، تسليم متكرر، ترتيب، احتفاظ؛ أثر idempotent لا وعد exactly-once شبكي | §14.2 |
| أ | جدول معالجة + حالات انتقال + اختبارات فشل/تكرار/تزامن | §19 |
| ب | قرارات تحتاج إجابة فعلية بلا افتراض | §2 |
| ج | مقارنة تقنية مرتبطة بالهدف والنشر والصيانة — غير معتمدة | §17 |
| د | أدلة تشغيلية قابلة للإنتاج هنا مقابل ما يحتاج بيئة تحقق أخرى | §18 |

---

## 2. سجل القرارات — لا اعتماد بالسكوت `[قرار]`

كل صف أدناه **بانتظار إجابة صريحة**. عمود «إجابة المالك» يُملأ عند الاعتماد. لا يُشتق أي من هذه القيم من افتراض هادئ.

### 2.1 قرارات تجمّد التصميم التفصيلي (لازمة قبل P1–P3)

| ID | السؤال | البدائل | الأثر إن اختير كل بديل | الحالة | إجابة المالك |
|---|---|---|---|---|---|
| **DEC-01** | عملة السوق وسياسة FX | (أ) عملة واحدة للعرض والتسوية (ب) عملة عرض + تسوية مع FX مُعتمد | (أ) Money بسيط ودفتر بعملة واحدة؛ (ب) جدول أسعار صرف + منع تجميد عملتين + تعقيد الدفتر والتحقق | proposed | |
| **DEC-02** | متى ينضج استحقاق التاجر (hold) ومدته | (أ) عند paid + فترة حجز = X (ب) عند completed للحصة (ج) بلا حجز | يحدد انتقالات Entitlement، صيغة المتاح §6، اختبارات الزمن | proposed | |
| **DEC-03** | العمولة السالبة (subsidy): ممنوعة / مسموحة بسقف / مسموحة مطلقاً | ثلاثة بدائل | تحدد معادلة العمولة، هل يظهر debt للمنصة، سلوك قيود الدفتر | proposed | |
| **DEC-04** | نطاق الخصومات في النواة | (أ) قسيمة منصة فقط (ب) + خصم تاجر | (ب) يستدعي BR-02/FIN-04 وتخصيص ممول لكل خصم | proposed | |
| **DEC-05** | نموذج الضريبة | (أ) نسبة/جدول بسيط كـport (ب) محرك ضرائب كامل مؤهل | (ب) يؤجل P3 أو يضيف طوراً؛ (أ) لا ادعاء فاتورة قانونية | proposed | |
| **DEC-06** | ملكية المنتج | (أ) منتج مملوك لتاجر (ب) CatalogItem مشترك + Offer | (أ) جداول أبسط وملكية مورد واضحة؛ (ب) يعيد تصميم الكتالوج والسلة | proposed | |
| **DEC-07** | مسار اعتماد التاجر | (أ) تسجيل ذاتي → pending → موافقة إدارة (ب) دعوة فقط | يحدد حالات Merchant وبوابة البيع | proposed | |
| **DEC-08** | معنى «الدفع» في النواة الأولى | (أ) لا بوابة: تأكيد يدوي من PlatformAdmin (ب) بوابة بيئة sandbox حقيقية | (ب) يحتاج اتصالاً وبيئة تحقق خارج sandbox؛ (أ) أبسط لكن لا يختبر أحداث المزود | proposed | |
| **DEC-09** | تنفيذ الصرف | (أ) يدوي: موافقة + إثبات تحويل موثّق (ب) PSP تلقائي | (ب) يحتاج P6 وعقد مزود؛ (أ) لا يثبت صرفاً آلياً | proposed |

### 2.2 قرارات سياسات — تُعرض ولا تُفترض

| ID | السؤال | البدائل / ملاحظة | الحالة | إجابة المالك |
|---|---|---|---|---|
| **DEC-10** | لغة الواجهة ونطاق localization (RTL لاحقاً) | (أ) إنجليزية أولاً (ب) عربية أولاً (ج) ثنائية من البداية | proposed | |
| **DEC-11** | شراء الزائر (guest checkout) | (أ) مسموح ويرتبط بحساب لاحقاً (ب) حساب إلزامي | proposed | |
| **DEC-12** | مدة حجز المخزون (TTL) وانتهائه | قِيَم مقترحة (مثلاً 15/30/60 دقيقة) — **لا تُفترض**؛ تحدد سلوك انتهاء الصلاحية في §8 | proposed | |
| **DEC-13** | نموذج الشحن في النواة | (أ) سعر ثابت لكل تاجر (ب) موانئ/مناطق مبسطة | proposed | |
| **DEC-14** | مراجعات المنتجات وتقييم المتجر | (أ) خارج النواة (ب) داخلها | proposed | |
| **DEC-15** | سياسة إعادة المخزون عند الاسترداد | (أ) لا إرجاع تلقائي؛ استلام فعلي منفصل (ب) إرجاع تلقائي عند نجاح refund — **المالك طلب فصلاً صريحاً** | proposed | |
| **DEC-16** | أثر تعليق المتجر (`on_hold`) | (أ) يمنع البيع الجديد فقط ولا يمس حالة المنتج التحريرية (ب) يعيد المنتجات إلى pending_review — **لا يُنفَّذ (ب) دون قرار معتمد** | proposed | |
| **DEC-17** | سياسة التقريب: تقريب لكل خطوة توزيع أم للأجمالي فقط + سقف فرق مسموح | يحدد قبول I1 وطابور الفروق §7 | proposed | |
| **DEC-18** | احتفاظ أحداث outbox/inbox وسجلات التدقيق (مدة) | قِيَم مقترحة؛ تؤثر في التخزين والاستعادة | proposed | |
| **DEC-19** | أنواع `platform_adjustments` المسموحة | مقترح: rounding_correction (بحسب DEC-17)، platform_credit (برقم قاعدة)، fee_waiver (بسبب موافقة) — **ممنوع: أي بند غير مُدرج** | proposed | |
| **DEC-20** | نموذج النشرة: marketplace واحد لكل نشرة (single-tenant per deployment) مقابل multi-tenant | يؤثر في عزل البيانات على مستوى القاعدة | proposed | |

### 2.3 مؤجل بقرار نطاق (لا يحتاج إجابة الآن) `[مؤجل]`

SPMV/Offer، خصم التاجر وmin/max، مناطق الشحن المتقدمة، RMA/نزاعات، اشتراكات تاجر، وظائف Pro الـ17، المحرر المرئي الكامل، reconciliation بنكي، chargeback، فواتير قانونية، إشعارات فعلية، بوابات دفع متعددة، مراجعات (إن اختير DEC-14=أ).

---

## 3. جدول النواة مقابل المؤجل والمجهول (محدّث)

| المجال | النواة الأولى `[توصية]` | مؤجل `[مؤجل]` | ينتظر قراراً | معرفات |
|---|---|---|---|---|
| Identity & Access | حسابات، جلسات، capabilities، Membership، فصل acting_user عن merchant scope، audit | تحقق اجتماعي، موظفون | — | 07 |
| Vendors & Stores | ملف متجر + حالات + إعدادات منفصلة | verification، إجازة، دعم | DEC-07، DEC-16 | 07، 05 |
| Catalog | منتج/متغيرات/سعر/مخزون/ملكية/نشر | SPMV، رقمي، addons، SEO، استيراد | DEC-06، DEC-14 | 05، BR-05/06 |
| Cart & Checkout | بنود، أهلية خادم، تسعير خادم، تقسيم، quote بـhash، حصص | خصم تاجر، min/max، شحن متقدم | DEC-04، DEC-05، DEC-11، DEC-13 | BR-01..03، FIN-04/05، EXT-19 |
| Orders | أب + حصص + snapshots + حالات صريحة + idempotency | شحن/تتبع، RMA، طلبات يدوية | — | BR-03، FIN-07، EXT-18 |
| Commission Rules | أولوية + صفر صريح + snapshot + إصدار قاعدة + subsidy محسوم | عمولة قسم إن لزم | DEC-03 | FIN-01..04 |
| Finance Boundary | Money، Journal/Ledger، Entitlement/Reserve، PaymentOperation، Refund بسقف، Withdrawal بحجز ومطابقة | محفظة، محاسبة إنتاجية، بنك، فواتير | DEC-01، DEC-02، DEC-08، DEC-09 | FIN-06..16 |
| APIs | ثلاث واجهات على use-cases مشتركة؛ policy لكل فعل عبر المسارات المُنفذة فعلاً | batch/export حتى تنفذ | — | 07، 12 |
| Events & Extensions | outbox/inbox + هوية عملية + manifest enable/disable | متجر وحدات غني | DEC-18 | 12، 14 |
| UI Boundary | read models تعرض السعر المحسوب ولا تملكه | محرر مرئي كامل | DEC-10 | 09، 10، 15 |

---

## 4. العملية المالية مقابل محاولات الاتصال (الملاحظة 2)

**المبدأ:** العملية المالية (`PaymentOperation`) كيان واحد لهوية مستقرة؛ محاولات الاتصال (`ProviderAttempt`) أبناء لها. **إعادة المحاولة لا تنشئ عملية جديدة بمفتاح مزود جديد.**

### 4.1 الكيانات

| الكيان | المفتاح | المحتوى |
|---|---|---|
| `PaymentOperation` | `operation_id` (خاص بنا) + `operation_ref` يُرسل للمزود كـidempotency key | order_id، المبلغ، العملة، الحالة، مرجع المزود المخزّن من أول محاولة، سجل reconciliation |
| `ProviderAttempt` | `attempt_id` + `(operation_id, seq)` فريد | الإرسال الفعلي: حالة الاتصال، الاستجابة الخام (منقّاة)، الطابع الزمني، خطأ |
| `ReconciliationRecord` | فريد على `(operation_id, evidence_ref)` | مصدر الإثبات (استعلام API المزود / كشف يدوي)، النتيجة، الفاعل، الوقت |

### 4.2 آلة حالات العملية وقواعد الخروج

```
initiated → processing → succeeded            (إثبات نجاح)
                       → failed_final         (رفض صريح من المزود)
                       → unknown              (انقطاع/timeout بعد الإرسال)
unknown   → reconciling → reconciled_settled  (إثبات: المزود حوّل/قبض)
            |            → reconciled_failed  (إثبات: لم يحوَل)
```

- **`unknown` لا يخرج إلا بالمطابقة.** أثناء بقائها: (أ) نفس `operation_ref` ومفتاح المزود يُعاد استخدامهما في أي إعادة إرسال **ضمن العملية نفسها**؛ (ب) يُمنع إنشاء `PaymentOperation` جديد لنفس الطلب (409 `operation_unresolved`)؛ (ج) يُمنع اعتماد `paid`.
- **`failed_final` فقط** يسمح بعملية جديدة (برقم مراجع جديد مسجّل كسبب).
- **التفرد:** قيد فريد على `order_id + active_state` (partial unique) يمنع عمليتين نشطتين لنفس الطلب.
- `[دراسة]` الفكرة متوافقة مع EXT-19/20 ودرس BR-08 (مرجع فاتورة يُكتب بعد المعاملة) وتحذير 13 من فحص-ثم-احفظ.

### 4.3 أين يظهر العميل؟
العميل يرى `operation_id` وحالته **ولا يملك تأكيداً يدوياً** — انظر §9.

---

## 5. حجز السحب: فشل نهائي مقابل unknown (الملاحظة 3)

### 5.1 الحالات

```
requested → (rejected  [إداري، سبب])
          → approved  [PlatformAdmin فقط + audit reason]
approved  → reserved   [حجز المبلغ: available يقل، ledger لا يتحرك بعد]
reserved  → dispatching [محاولة إرسال فعلي أو إعداد تحويل يدوي]
dispatching → settled              [إثبات تحويل: مرجع فريد]
            → failed_final         [رفض صريح من المزود → release الحجز مرة واحدة]
            → unknown              [انقطاع: الحجز يبقى]
unknown   → reconciling → reconciled_settled   [إثبات تحويل → settlement]
            |            → reconciled_not_paid [إثبات عدم تحويل → release الحجز]
```

**محظورات صريحة:** `unknown → released` (ممنوع: قد يكون المزود حوّل)؛ `rejected → dispatching`؛ `settled` دون مرجع إثبات؛ `approved → reserved` مرتين (idempotent بـ`withdrawal_id`).

### 5.2 الموافقة الإدارية ومرجع التحويل اليدوي
- الموافقة انتقال بقدرة `PlatformAdmin` فقط، يُسجَّل: الفاعل، السبب، المبلغ، الطريقة — في `AuditLog`.
- **تفرد مرجع التحويل اليدوي:** قيد فريد على `disbursement.reference` — المرجع الواحد لا يُربط أكثر من `Disbursement`؛ إعادة الاستخدام رفض صريح (يمنع احتساب تحويل واحد في طلبين).
- `[دراسة]` FIN-08/09/13: الحجز يسبق المحاولة، والموافقة ليست إثبات بنك.

---

## 6. الرصيد المتاح: الصيغة والأمثلة (الملاحظة 4)

### 6.1 الصيغة `[توصية]`

```
available = accrued_total − immature − active_reserves − settled_payouts
```
- `accrued_total`: مجموع قيود استحقاق البائع (net of reversals).
- `immature`: جزء لم ينضج بعد وفق DEC-02 (التاريخ لا قراءة العرض).
- `active_reserves`: مجموع `WithdrawalRequest` في حالات `reserved|dispatching|unknown|reconciling` — **غير مُفرَّغة**.
- `settled_payouts`: مجموع `Disbursement` بمراجع مثبتة (`settled|reconciled_settled`).
- **`debt` (رصيد سالب) يُتتبع منفصلاً:** `available = max(0, raw)`؛ والمقدار السالب يُسجَّل في حساب `vendor_debt` ويُسدَّد من استحقاقات لاحقة **بقيود واحدة غير مكررة** — لا خصم مزدوج: قيد الاسترداد يُنشر مرة واحدة، وقيد الصرف القائم لا يُعدَّل.

### 6.2 المثال المطلوب

| البند | المبلغ |
|---|---|
| مستحق إجمالي | 100 |
| — غير ناضج (محجوز زمنياً) | 40 |
| — ناضج فعلياً | 60 |
| حجوزات سحب نشطة | 20 |
| صرف مثبت (مراجع مثبت) | 10 |
| **المتاح** | **60 − 20 − 10 = 30** |

### 6.3 مثال استرداد بعد صرف البائع

1. استحقاق بائع 90 (ناضج) → صرف مثبت 50 → المتاح = 90 − 50 = 40.
2. يُعتمد استرداد يعكس حصة البائع 40 → قيد عكس **واحد** (−40) → المستحق = 50 → `raw = 50 − 50 = 0` → المتاح 0، بلا debt.
3. لو كان الصرف 60: `raw = 50 − 60 = −10` → المتاح 0 و**debt = 10** (يُسدَّد من الاستحقاق القادم بقيد فريد)، وصرف الـ60 **يبقى settled** (المال خرج فعلاً) — لا تعديل retroactive.
4. سقف رد العميل منفصل (§10 Refund): لا يُشتق من debt التاجر.

---

## 7. الدفتر: JournalTransaction / LedgerAccount / LedgerPosting (الملاحظة 6)

### 7.1 البنية

| الكيان | التعريف | القيود |
|---|---|---|
| `LedgerAccount` | حساب: `(owner_type, owner_id, currency, kind)` — kinds: `vendor_payable, vendor_debt, platform_commission, platform_subsidy, cash_clearing, ...` | فريد على المفتاح |
| `JournalTransaction` | عملية دفترية واحدة: `txn_id, kind, occurred_at, correlation_id, idempotency_key, reverses_txn_id?` | **فريد على `idempotency_key`** — تفرد العملية |
| `LedgerPosting` | بنود داخل العملية: `(txn_id, account_id, direction, amount, currency, reverses_posting_id?)` | **تعدد بنود متزنة داخل العملية الواحدة**: `Σdebit = Σcredit` لكل عملة يُفحص عند الإدراج داخل نفس المعاملة |

- **تفرد العملية لا يمنع تعددها البنود:** txn واحد لطلب بائعين قد يحمل 6+ postings متزنة.
- **التصحيح:** `reverses_txn_id` / `reverses_posting_id` إلزامية — لا محو ولا تعديل مبلغ منشور.
- **ممنوع:** قيد «موازنة تلقائي» يغطي فرقاً غير مفسّر. أي فرق يتجاوز سقف DEC-17 → **طابور `variance_queue`** + تنبيه + لا يُرحَّل حتى يُفسَّر (سبب + قرار).

### 7.2 إيصال حدث المزود ≠ القيود الناتجة

```
ProviderEventReceipt (provider, event_id فريد, received_at, verification=passed|failed, payload_hash)
        │ 1:N
        ▼
JournalTransaction(s)  ── postings ──▶ LedgerAccount
```
- الإيصال يُخزَّن ويُتحقق منه (signature — لا User-Agent `[دراسة: 13]`) **قبل** أي ترحيل؛ فشل التحقق → إيصال `failed` بلا قيود.
- إعادة وصول نفس `event_id` → إرجاع الإيصال نفسه، **صفر قيود جديدة** (inbox dedupe §14.2).
- `[دراسة]` FIN-16: المطابقة تقارن كل المراجع (دفتر + طلب + سحب + إثباتات المزود) لا رقماً واحداً.

---

## 8. المخزون: reserve / commit / release (الملاحظة 7)

### 8.1 الحقول والحالات

`InventoryLevel(on_hand, reserved)` — `available = on_hand − reserved`.

| الحدث | الأثر | متى |
|---|---|---|
| **reserve** | `reserved += qty` (يمنع البيع للغير) | عند تأكيد checkout (معاملة الطلب) |
| **commit** | `on_hand −= qty` **و** `reserved −= qty` (انتقال لا خصم ثانٍ) | عند نجاح PaymentOperation (`succeeded`/`reconciled_settled`) |
| **release** | `reserved −= qty` فقط | إلغاء الطلب، أو انتهاء TTL الحجز، أو `failed_final` |
| **restock** | `on_hand += qty` | **فقط** بسياسة DEC-15 (استلام فعلي/قرار معتمد) — **لا يترتب تلقائياً على نجاح refund** |

### 8.2 قواعد صريحة
- **لا خصم مزدوج عند الدفع:** `commit` تحويل محجوز→مباع؛ من يحاول `commit` على حجز مُفرَّغ → رفض (تحقق الحالة).
- **مدة الحجز (TTL):** من DEC-12 — **غير مفترضة**. انتهاء الصلاحية → مهمة `release` مجدولة بمعرّف عملية فريد (idempotent).
- **الاسترداد الجزئي لا يعيد مخزوناً تلقائياً:** refund يحرك المال فقط؛ الإرجاع المادي كase منفصل (مؤجل مع DEC-15).
- **التزامن:** `reserve` عبر قفل صف (`SELECT ... FOR UPDATE` على المحرك المعتمد §14.1)؛ اختبار محاولة تجاوز المخزون متوازياً.

---

## 9. التفويض: خمسة نطاقات وسلطة تأكيد الدفع (الملاحظة 8)

### 9.1 النطاقات (لا scope واحد لكل استعلام)

| Scope class | التعريف | أمثلة مسارات | شرط |
|---|---|---|---|
| `PublicRead` | قراءة منشورة بلا مالك | كتالوج منشور، متجر معتمد | حالة النشر فقط |
| `CustomerOwnership` | مالك = الفاعل (`customer_id = actor`) | طلباتي، سلتي، عمليات دفعي | مطابقة ملكية + حالة |
| `MerchantMembership` | عضوية فاعل في المتجر + دور | طلبات/منتجات/حصص **ذا المتجر** | Membership نشطة + scope = المتجر المُشتق |
| `PlatformAdmin` | إدارة المنصة عابرة للمتاجر | اعتماد تاجر، تأكيد دفع يدوي، موافقة سحب، قراءة دفتر | capability صريحة + **audit reason إلزامي** |
| `SystemJob` | هوية خدمة داخلية | تحرير TTL، مهام outbox، مطابقة مجدولة | مفتاح خدمة + سجل تشغيل (run_id) |

- **قرار السياسة في المسار:** كل endpoint/USE CASE يعلن scope class واحداً؛ `merchant_scope` يُشتق فقط داخل `MerchantMembership` — **لا يُطبَّق على PublicRead ولا على PlatformAdmin** `[توصية بناءً على 07]`.
- **تأكيد الدفع اليدوي (DEC-08=أ):** `PlatformAdmin` حصراً + audit (مَن، لماذا، أي مبلغ، أي عملية) — **العميل لا يظهر كمنفِّذ**؛ محاولة بـ`CustomerOwnership` → 403 مُوثّق.
- `[دراسة]` درس 07: فصل read عن manage، وتوثيق acting_user + merchant_scope مستقلين.

---

## 10. آلات الحالة: انتقالات صريحة ومحظورات (الملاحظة 9)

### 10.1 PaymentOperation
| من | إلى | الشرط |
|---|---|---|
| initiated | processing | إرسال أول محاولة |
| processing | succeeded / failed_final | إثبات من المزود |
| processing | unknown | timeout/انقطاع |
| unknown | reconciling | بدء مطابقة |
| reconciling | reconciled_settled / reconciled_failed | إثبات موثّق فقط |
**محظور:** `unknown → succeeded` بلا إثبات؛ `failed_final → succeeded` مباشرة؛ أي عملية جديدة لنفس الطلب والعملية السابقة غير نهائية.

### 10.2 RefundRequest
| من | إلى | الشرط |
|---|---|---|
| requested | under_review | استلام |
| under_review | approved / rejected | قرار (admin حسب DEC-08، أو تاجر ضمن حصته) |
| approved | executing | بدء تنفيذ (لا قبل approved) |
| executing | succeeded | إثبات نجاح |
| executing | failed | فشل صريح → العودة إلى `approved` لإعادة قرار |
**محظور:** `rejected → executing`؛ `requested → executing`؛ `succeeded → anything` (تصحيح بطلب refund جديد يعكس القديم).

### 10.3 WithdrawalRequest
انظر §5.1 — **محظور إضافي:** `unknown → released`؛ `settled` بلا مرجع فريد.

### 10.4 Merchant / Product
- `registered → pending_review → approved → selling_enabled`؛ `on_hold`، `disabled`.
- **التعليق (`on_hold`) لا يغيّر حالة المنتج التحريرية** (`published` يبقى `published`): يمنع البيع في بوابة الأهلية عند الإضافة للسلة/الدفع فقط؛ أي إرجاع لـ`pending_review` يتطلب **DEC-16=ب** معتمداً `[الملاحظة 9]`.

### 10.5 تجميع حالات الأبناء → الأب
| الأب (مخزّن) | القاعدة |
|---|---|
| `awaiting_payment → paid` | **فقط** من `PaymentOperation.succeeded|reconciled_settled` (مصدر وحيد) |
| `completed` | كل `SellerOrder` ∈ completed (أو قرار admin موثّق) |
| `cancelled` | كل الأبناء cancelled أو قرار أب موثّق |
| `refunded` / `partially_refunded` | مشتق: (كل الأبناء refunded) / (بعضهم دون الكل) — يُخزَّن مع قاعدة تجميع مسجّلة |
- الأبناء لا تنتقل بفعل الأب آلياً؛ كل انتقال بقيد حالة مستقل + سبب.

---

## 11. عرض السعر: quote revision وhash و`platform_adjustments` (الملاحظة 10)

### 11.1 Quote

```json
Quote {
  quote_id, revision,          // revision تزيد بأي: كمية، سعر، بنود، ممول خصم، شحن، ضريبة، تخصيص
  content_hash,                // SHA-256 على تمثيل قانوني canonical يشمل:
                               //   lines[variant, seller, qty, unit_price_used],
                               //   discounts[{amount, funder}], shipping[{seller, amount}],
                               //   tax[{rate_ref, amount}], allocations[], commission_refs[],
                               //   currency, rounding_policy_ref
  grand_total, per_seller_totals[]
}
```
- **التأكيد يرسل `expected_quote_hash`** (مع expected_total)؛ الخادم يعيد الحساب؛ **أي تغيير يغيّر الـhash ولو ثبت grand_total** (مثال: تبديل ممول خصم من المنصة إلى التاجر بنفس المبلغ) → `422 quote_changed` مع تفصيل الفرق.
- `[دراسة]` EXT-19 (expected_total) موسّع هنا ليشمل المحتوى لا الإجمالي وحده.

### 11.2 `platform_adjustments`

| النوع | الشرط |
|---|---|
| `rounding_correction` | فقط حسب DEC-17 وسقفها؛ مرجع: policy_ref |
| `platform_credit` | مرجع قاعدة/موافقة رقمية |
| `fee_waiver` | سبب + PlatformAdmin |
- **ممنوع:** أي نوع غير مُدرج، أو استخدامه لسدّ فرق غير مفسّر → يُرفض الحساب ويذهب الفرق إلى `variance_queue` (§7).
- `sum(per_seller_totals) + platform_adjustments == grand_total` يُفحص في المعاملة نفسها (I1).

---

## 12. حدود الوحدات: التسعير والFinance وread model (الملاحظة 11)

| الوحدة | تملك | لا تملك |
|---|---|---|
| **Core/Inventory** | **المخزون** كاملاً (reserve/commit/release/restock) | قيود دفترية |
| **مسار التسعير التجاري** (Core/Pricing + Rules) | جمع: سعر كتالوج + قرارات خصم/عمولة + شحن/ضريبة → `PricedQuote` | الترحيل المالي؛ قرار الصلاحية |
| **Finance** | التحقق من الأثر المالي (I1، عملة، سقوف، subsidy) وترحيله (Journal/Postings) | إعادة حساب سعر الكتالوج |
| **read model (UI/SDK)** | **عرض** الحقول المحسوبة (`display_price`, breakdown) | حساب السعر، اعتماده، قرار صلاحية، أي كتابة |
- `[دراسة]` 10/12: محرك الواجهات لا يعيد احتساب العمولات؛ إخفاء لا يمنع API.

---

## 13. خرائط الوحدات والكيانات وcheckout (محدّثة)

### 13.1 الكيانات (إضافات v2 معلَّمة ★)

```mermaid
erDiagram
    Account ||--o{ Membership : holds
    Merchant ||--o{ Membership : grants
    Merchant ||--o{ Product : owns
    Product ||--o{ ProductVariant : has
    ProductVariant ||--|| InventoryLevel : stock_of
    ProductVariant ||--|| Price : quoted_in

    Cart ||--o{ CartLine : contains
    Cart ||--o{ CheckoutOrder : may_become
    CheckoutOrder ||--|| Quote : confirmed_by
    CheckoutOrder ||--|{ SellerOrder : splits_into
    Merchant ||--o{ SellerOrder : fulfills
    SellerOrder ||--|{ LineSnapshot : freezes
    SellerOrder ||--o{ Allocation : distributes
    CheckoutOrder ||--o{ CommissionDecision : resolves

    CheckoutOrder ||--o{ PaymentOperation : pays_via
    PaymentOperation ||--o{ ProviderAttempt : retries_as
    PaymentOperation ||--o{ ReconciliationRecord : proves
    PaymentOperation ||--o{ JournalTransaction : posts_via

    CheckoutOrder ||--o{ RefundRequest : may_refund
    RefundRequest ||--o{ RefundExecution : executes_after_approval

    Merchant ||--o{ Entitlement : earns
    Entitlement ||--o{ JournalTransaction : creates
    Merchant ||--o{ WithdrawalRequest : requests
    WithdrawalRequest ||--|| Reserve : holds
    WithdrawalRequest ||--o{ Disbursement : settles
    Disbursement ||--o{ JournalTransaction : clears

    ProviderEventReceipt ||--o{ JournalTransaction : causes
    JournalTransaction ||--|{ LedgerPosting : contains
    LedgerPosting }o--|| LedgerAccount : books_to
    CommissionRule ||--o{ CommissionDecision : versions
    Account ||--o{ AuditLog : acts
    ExtensionManifest ||--o{ DomainEvent : emits
    DomainEvent ||--o{ InboxEntry : deduped_by
```

### 13.2 تدفق checkout (محدّث: hash + عملية دفع + outbox في المعاملة)

```mermaid
sequenceDiagram
    participant CU as Customer
    participant API as SDK boundary
    participant SEC as Security
    participant CORE as Core/Pricing
    participant RULES as Rules
    participant FIN as Finance
    participant DB as DB (one transaction)

    CU->>API: POST /checkout/quote (cart_id)
    API->>SEC: authenticate + scope=CustomerOwnership
    API->>CORE: price server-side (lines, qty, seller derivation)
    CORE->>RULES: commission per line (priority, explicit zero)
    CORE->>FIN: allocations + adjustments (typed only)
    FIN-->>CU: Quote{revision, content_hash, totals}

    CU->>API: POST /checkout/confirm (quote_hash, expected_total, idempotency_key)
    API->>SEC: re-authenticate (no client prices trusted)
    API->>DB: BEGIN
    Note over DB: recompute quote → hash must match (else 422)
    DB->>DB: CheckoutOrder + SellerOrders + LineSnapshots + Allocations
    DB->>DB: CommissionDecision snapshots
    DB->>DB: InventoryLevel.reserve (row lock, qty check)
    DB->>DB: PaymentOperation(initiated, operation_ref) + ProviderAttempt
    DB->>DB: outbox event rows (same txn)
    DB-->>API: COMMIT → order_id (replay key = SAME order)
    Note over DB: crash before COMMIT → full rollback (no orphans)
    Note over DB: crash after COMMIT → retry returns same order
```

---

## 14.ersistence، معاملات، idempotency، أحداث (الملاحظات 5 و14)

### 14.1 بوابة المحرك (الملاحظة 5)

| الطبقة | ما تُثبته | أين تُشغَّل |
|---|---|---|
| وظيفي/تكامل (منطق، invariants، idempotency على مستوى التطبيق) | SQLite هنا | sandbox — **يكفي للمنطق لا للقفل** |
| **بوابة المحرك:** قفل صفوف `FOR UPDATE`، isolation levels، سباق unique constraints، سلوكيات deadlock | **لا تُعلَّم مكتملة قبل تشغيلها على المحرك المعتمد (PostgreSQL المقترح)** | CI/بيئة تحقق بخدمة PostgreSQL — **غير متاحة في بيئتي الحالية** (لا Docker، لا حزمة postgresql، uid غير جذر) |
| مسارات P3/P4 | حالتها: `complete-on-sqlite` فقط حتى تمر البوابة | §16 |

**إقرار:** أي ادعاء «عزل/تنافس مؤهَّل» على SQLite وحدها **غير مقبول** — المسارات تُعلَّم `engine-gate-pending`.

### 14.2 عقد الأحداث (الملاحظة 14)

| البند | العقد |
|---|---|
| الكتابة | حدث outbox يُكتب **في نفس المعاملة** مع تغيّر الحالة (لا أحداث قبل commit) |
| التسليم | **at-least-once** (إعادة محاولة مع backoff + سقف + DLQ) — **لا نعد exactly-once شبكياً** |
| dedupe | `InboxEntry(consumer, event_id)` فريد → **أثر idempotent** قابل للتعافي: نفس الحدث × N = أثر واحد |
| الترتيب | `aggregate_seq` لكل كيان؛ المستهلك يتحقق من التسلسل (يرفض الأقدم بعد الأحدث بتحديث version) أو يعالج حسب stream |
| الاحتفاظ | outbox/inbox/DLQ حسب DEC-18 |
| الإثبات | نجاح = اختبارات إعادة تشغيل فعلي (§19) لا وعد تسليم |

### 14.3 persistence ومعاملات/idempotency/تدقيق
- معاملة واحدة لكل use case؛ قيود فريدة كخط دفاع أخير؛ مفاتيح idempotency مع hash payload (تعارض ≠ مفتاح ≠ 409).
- audit: فاعل + نطاق + مورد + قرار + سبب؛ التصحيح المالي txn عكسي مرتبط (§7).
- مراقبة: سجلات منقّاة، طابور outbox، **فحص توازن دوري** يقارن كل المراجع (FIN-16) ويرفع `variance_queue` لا قيداً موازناً تلقائياً.

---

## 15. النسخ والاستعادة (الملاحظة 13)

**إجراء نسخ SQLite متسق أثناء نشاط:**
1. `PRAGMA wal_checkpoint(TRUNCATE)` ثم `VACUUM INTO 'backup.db'` (أو sqlite backup API) — صورة **متسقة** لا نسخ ملف أثناء كتابة.
2. الاستعادة إلى **نسخة معزولة** (عملية/ملف مستقل بلا اتصال بالإنتاج).
3. **فحوص تجارية إلزامية** (لا يكتفى بـ`integrity_check`):
   - سلامة العلاقات (FK) بعدد صفوف قابل للمقارنة قبل/بعد؛
   - توازن الدفتر (I5) لكل عملة؛
   - مطابقة available مقابل تفصيل القيود (FIN-16 style)؛
   - استمرارية outbox/inbox (لا فجوة/تكرار مؤثر)؛
   - checksums لـsnapshots الطلبات.
4. توثيق RPO/RTO المُحقَّق فعلياً في التمرين — **لا ادعاء PITR قبل تشغيله** (production: §18).

---

## 16. المراحل وقبولها (الملاحظة 12)

| المرحلة | المحتوى | قبول المرحلة (مسارات مُنفذة فقط) | حالة المحرك |
|---|---|---|---|
| **P0** | اعتماد هذا المستند + إجابات §2 + اختيار التقنية §17 | توقيع صريح | — |
| **P1** | أساس: بنية، config، migrations، هوية/جلسات/capabilities، خمسة scope classes، audit، مفاتيح idempotency | اختبارات على **المسارات المُنفذة فعلاً**: مصفوفة دور×فعل للمسارات المنفذة، جلسة منتهية مرفوضة، عزل `CustomerOwnership` و`MerchantMembership` في مساري قراءة منفّذين. **لا يُذكر batch/export إلا عند تنفيذه** (مؤجل) | sqlite + `engine-gate-pending` |
| **P2** | Merchant states، إعدادات، Product/Variant/Price/Inventory (reserve/commit/release) | عزل تاجر عبر المسارات المنفذة؛ سعر/مخزون من الخادم؛ reserve/commit/release تسلسل صحيح + TTL (DEC-12) | نفس |
| **P3** | **Money primitives + Cart + Quote(hash) + تقسيم + CommissionDecision + PaymentOperation/ProviderAttempt + outbox + معاملة idempotency واحدة** (كلها متطلبات قبل P4/P5) | سيناريو تاجرين كامل؛ I1–I3؛ hash mismatch 422؛ crash/retry؛ `unknown` يمنع عملية جديدة؛ **بوابة PostgreSQL لاحقة إلزامية قبل الاعتماد** | `engine-gate-pending` للقفل/التنافس |
| **P4** | Journal/Ledger/Entitlement/Reserve + Refund بسقف + Withdrawal (§5) + مطابقة | §6 أمثلة؛ §5 محظورات؛ imbalance مرفوض؛ variance_queue لا قيود موازنة تلقائية | نفس |
| **P5** | عقود SDK + outbox/inbox كاملاً + extension enable/disable + read models | إعادة تشغيل أثر واحد؛ تعطيل لا يحذف تاريخاً؛ read model بلا حساب | نفس |
| **P6** | خارج sandbox: بوابة حقيقية، ضرائب مؤهلة، مطابقة مزود، حمل/أمان، استعادة production | بوابة اعتماد منفصلة | postgres + بيئات |

- **لا ادعاء اختبارات لمسارات لم تنفذ:** كل قبول يُصاغ من المسارات المسلَّمة في نفس المرحلة؛ ما لم يُنفَّذ = `not implemented` لا `passing`.
- P3 تتقدم على P4/P5 لأن Money وPaymentAttempt وoutbox **أساس** للدفتر والعقد، لا بعده.

---

## 17. المقارنة التقنية — بالهدف والنشر والصيانة (الملاحظة ج) — **غير معتمدة**

**معايير الاختيار (لا يُحسم بمدى توفر الأدوات في sandbox):**

| المعيار | الأبعاد |
|---|---|
| ملاءمة المجال | تمثيل Money/آلات الحالة بأنواع تُفحص؛ تحكم معاملات صريح؛ ثقة اختبارات التزامن |
| النشر | نضج الإنتاج، توفر خدمات مُدارة (DB/backup/PITR)، مراقبة، إصلاح أمني، تشغيل يوم-بعد-يوم |
| الصيانة | استقرار طويل الأمد، توفر مهنيين، نضج ecosystem الاختبار، كلفة الترقية، نظافة التبعيات |
| توافق العقود | قدرة مشاركة مخططات مع SDK ومحرك واجهات لاحق دون ترجمة طبقتين |

| المحور | البديل A: TypeScript + Node 22 | البديل B: Python 3.11 + FastAPI |
|---|---|---|
| ملاءمة المجال | أنواع branded للمال والعمليات تُفحص وقت البناء عبر الخادم والعقود | أنواع Pydantic قوية؛ mypy صارم اختياري أثقل تنفيذاً |
| النشر | نضج إنتاجي عالي؛ خدمات مُدارة واسعة؛ تشغيل موحّد مع الواجهة | نضج عالٍ جداً؛ خبرة تشغيلية واسعة؛ أدوات علم بيانات جانبية |
| الصاحة | مهنيون وفرون؛ كلفة ترقية متوسطة (ECMAScript/TS ecosystem سريع التغير) | مهنيون وفرون؛ ترقيات major أقل تكراراً؛ تبعيات أثقل أحياناً |
| توافق العقود | JSON Schema/Zod → SDK موحّد مع الواجهة | Pydantic → codegen جيد لكن الواجهة لغة أخرى |
| خطر ملاحظ | إغراء بنية مفرطة في العقود | تدهور الأنواع خارج CI صارم |
| **الحالة** | **proposed — غير معتمد** | **proposed — غير معتمد** |

**التوصية الفنية تبقى معلّقة** حتى إجابة المالك عن §2 وأولوية معاييره. توفر الأدوات في بيئتي يُذكر في §18 كقيد تشغيل **لا كمعيار اختيار**.

---

## 18. الأدلة التشغيلية: ما أستطيع إنتاجه هنا مقابل ما يحتاج بيئة أخرى (الملاحظة د)

### 18.1 قيود بيئتي (صريحة)
Node 22 + Python 3.11 + **SQLite فقط**؛ لا PostgreSQL، لا Docker، لا حزمة postgresql (apt)، uid غير جذر، لا PHP، شبكة صادرة مقيّدة (لا webhook وارد، لا PSP).

### 18.2 جدول الأدلة

| الدليل | يُنتج هنا (sandbox) | يحتاج بيئة تحقق أخرى |
|---|---|---|
| اختبارات وحدة/خصائص (Money، توزيع، أولوية عمولة) | ✅ | |
| تكامل على SQLite + حقن انهيار بين مراحل المعاملة | ✅ | |
| idempotency وتكرار على مستوى التطبيق | ✅ | |
| تزامن على مستوى التطبيق (مهمات متوازية) | ⚠️ محدود: SQLite يسلسل الكتابات | سلوك تزامن حقيقي → **بوابة PostgreSQL** |
| قفل صفوف / isolation / deadlock | ❌ | CI بخدمة PostgreSQL |
| استعادة SQLite (VACUUM INTO → بيئة معزولة → فحوص §15) | ✅ | |
| typecheck/lint/traceability matrix | ✅ | |
| أحداث مزود بتوقيع حقيقي | ❌ | بيئة PSP sandbox + secrets |
| إرسال بريد/SMS | ❌ | مزوّد فعلي |
| حمل/tear-down، متعدد العقد | ❌ | بيئة حمل |
| مطابقة بنكية/reconciliation مع كشف | ❌ | بيانات مزود/بنك |
| مراجعة أمن/اختراق، RTL/قارئ شاشة حي | ❌ | أدوات ومراجعة مستقلة |
| نشر production | ❌ | بيئة منفصلة ببوابة اعتماد |

---

## 19. جدول المعالجة الشامل: 14 بنداً + حالات الانتقال + اختبارات الفشل/التكرار/التزامن (الملاحظة أ)

### 19.1 معالجة البنود

| # | ما عولج (خلاصة) | القسم |
|---|---|---|
| 1 | حُذف «اعتماد بالسكوت»؛ كل افتراض v1 (A1–A8) وقرارات D1–D9 صارت بنوداً في سجل بحالة proposed وعمود إجابة فارغ | §2 |
| 2 | PaymentOperation مقابل ProviderAttempt؛ operation_ref ثابت؛ unknown يمنع عملية جديدة؛ ReconciliationRecord | §4 |
| 3 | حالات السحب: unknown يبقي الحجز؛ reconciling؛ موافقة PlatformAdmin موثّقة؛ مرجع تحويل فريد | §5 |
| 4 | صيغة المتاح + مثال 100/40/20/10=30 + مثال استرداد بعد صرف بdebt منفصل | §6 |
| 5 | بوابة محرك PostgreSQL قبل اعتماد P3/P4؛ `engine-gate-pending` صريح؛ حدود البيئة | §14.1، §16، §18 |
| 6 | JournalTransaction/LedgerAccount/LedgerPosting؛ توازن بنود داخل العملية؛ إيصال ≠ قيود؛ variance_queue | §7 |
| 7 | reserve/commit/release/restock؛ TTL بقرار؛ لا خصم ثانٍ؛ refund لا يستعيد مخزوناً تلقائياً | §8 |
| 8 | خمسة scope classes؛ تأكيد الدفع يدوي PlatformAdmin + audit؛ لا merchant_scope عام | §9 |
| 9 | جداول انتقالات بمحظورات؛ تجميع أبناء معلن؛ on_hold لا يمس التحرير | §10 |
| 10 | content_hash شامل؛ 422 عند أي تغيير؛ platform_adjustments مغلق الأنواع | §11 |
| 11 | ملكية المخزون/Core؛ مسار تسعير يجمع؛ Finance يتحقق ويرحل؛ read model يعرض فقط | §12 |
| 12 | Money+PaymentAttempt+outbox داخل P3؛ قبول من المسارات المنفذة فقط | §16 |
| 13 | نسخ متسق + استعادة معزولة + فحوص تجارية | §15 |
| 14 | outbox/inbox، at-least-once، dedupe، ترتيب، احتتفاظ؛ أثر idempotent لا exactly-once شبكي | §14.2 |

### 19.2 حالات الانتقال (ملخص)

| الكيان | انتقالات مسموحة | محظورات صريحة |
|---|---|---|
| PaymentOperation | initiated→processing→{succeeded, failed_final, unknown}; unknown→reconciling→{reconciled_settled, reconciled_failed} | unknown→succeeded بلا إثبات؛ عملية جديدة والسابقة غير نهائية |
| RefundRequest | requested→under_review→{approved, rejected}; approved→executing→{succeeded, failed→approved} | rejected→executing؛ requested→executing؛ تنفيذ قبل approved |
| WithdrawalRequest | requested→{rejected, approved}; approved→reserved→dispatching→{settled, failed_final, unknown}; unknown→reconciling→{reconciled_settled, reconciled_not_paid→released} | unknown→released؛ rejected→dispatching؛ settled بلا مرجع فريد |
| Inventory | →reserved (reserve) →on_hand− (commit) / →released (release) | commit دون حجز فعّال؛ restock بلا DEC-15 |
| CheckoutOrder | awaiting_payment→paid (من مصدر دفع وحيد)؛ paid→completed؛ مشتق: refunded/partially_refunded من الأبناء | paid من قراءة واجهة؛ تعديل snapshot |
| Merchant/Product | states في §10.4 | on_hold→تغيير تحرير لـproduct دون DEC-16=ب |

### 19.3 اختبارات قبول: فشل / تكرار / تزامن

| المجال | فشل (failure) | تكرار (repetition) | تزامن (concurrency) |
|---|---|---|---|
| إنشاء طلب | انهيار قبل COMMIT → لا أب ولا حصص ولا حجز مخزون | إعادة confirm بنفس المفتاح → نفس order_id بلا حصص مضاعفة | طلبان متزامنان بنفس المفتاح → واحد؛ بمفتاحين على نفس السلة → رفض hash/تفرد |
| quote | خطأ شبكة أثناء الحساب → لا حالة ناقصة | — | تغيير سلة أثناء confirm → 422 hash_changed |
| PaymentOperation | timeout بعد الإرسال → unknown؛ عملية جديدة مرفوضة 409 | إعادة إرسال بنفس operation_ref بلا مفتاح مزود جديد؛ حدث مزود مكرر → إيصال واحد وصفر قيود | تأكيدين متزامنان → عملية واحدة (partial unique) |
| Withdrawal | فشل صريح → release واحد؛ unknown → الحجز باق | double-approve → dispatch واحد؛ مرجع تحويل مكرر → رفض | طلبان يتنافسان على الرصيد → reserved لا يتجاوز الناضج |
| Inventory | انتهاء TTL → release مجدول idempotent | commit مكرر → رفض/تجاهل محسوب | reserve متزامنان حتى حد المخزون → أحدهما يُرفض (بوابة PostgreSQL) |
| Refund | فشل تنفيذ → العودة approved لا executing مجدداً | refund مكرر بنفس المفتاح → أثر واحد؛ تجاوز السقف → رفض | approve مزدوج → executing واحد |
| Ledger | بنود غير متزنة → رفض المعاملة كاملة | نفس event_id → txn واحد | قيود متوازية → توازن يبقى صحيحاً (بوابة) |
| Outbox/Inbox | crash بعد commit قبل dispatch → إعادة تشغيل تُرسل | تسليم 3 مرات → أثر واحد بالـinbox | حدثان لنفس الكيان بترتيب معكوس → فحص aggregate_seq |
| الاستعادة | فشل الفحص التجاري → النسخة غير صالحة للإعلان | تمرين استعادة متكرر موثّق | — |

---

## 20. توقف — ما أنتظره صراحة

1. **إجابات §2** (DEC-01..DEC-20): approved/deferred مع الاختيار — خصوصاً عملة، لغة، مدة حجز (DEC-01/10/12).
2. **اعتماد النطاق** (§3) و**التصميم** (§4–§14) تعديلاً أو تأييداً.
3. **اختيار التقنية** (§17: A أو B) وترتيب أولويات المعايير.
4. **تحديد المرحلة الأولى** بعد الاعتماد (المقترح: P1).

**لا يبدأ كود منتج أو تثبيت تبعيات أو تنفيذ مدفوعات أو نشر قبل ورود اعتماد صريح على: النطاق + التصميم + التقنية + المرحلة.**
