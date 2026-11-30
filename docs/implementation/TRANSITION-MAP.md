# TRANSITION MAP — P0–P6 إلى M00–M09

**الغرض:** سجل انتقال تاريخي للمنتج من P0–P6 إلى M00–M09. ليس خطة DB02–DB08 ولا وصفاً للـruntime بعد تحويل MySQL/MariaDB. الحالة النشطة والأدلة في [`DB-MIGRATION-STATUS.md`](DB-MIGRATION-STATUS.md).

| مجال/أصل قديم | حالة مرجعية عند نقطة M00 | موقعه في الخطة الجديدة | الإجراء الانتقالي |
|---|---|---|---|
| P0: جرد القرارات، ADR-001، نطاق/traceability/evidence | منفذ ووثائقه موجودة؛ اختيارات المالك/Stack محفوظة | M00 | المحافظة على القرار والوثائق؛ تحويل ترتيب الأولويات إلى هذه الخريطة. |
| P1: Node/Fastify/PostgreSQL/Drizzle، migrations، identity/session/roles، audit، Profile lock، shell RTL | منفذ ومختبر؛ ليست لوحة إدارة مكتملة ولا تحقق بصري | M00، ثم M01/M04 | لا تغيير تقني؛ shell الحالية نقطة بدء، وليست تصميماً نهائياً. |
| P2 Vendors/Stores/Cities/store lifecycle | APIs/UI التشغيلية للبائع والإدارة موجودة في worktree الجاري؛ اختبارات MariaDB/browser وreview لم تكتمل | M04؛ ربط القنوات M03؛ عرض عام M01 | إعادة استخدام routes/schema، لا بناء متجر/هوية موازية. أدلة الحالة الحالية: [`M04-CURRENT-EVIDENCE.md`](M04-CURRENT-EVIDENCE.md). |
| P2 Catalog: Product/Variant/Category tree/Image upload | API/DB للمنتجات والمتغيرات والكتالوج؛ نشر/أرشفة وصور/فلاتر موجودة جزئياً وفق scope الحالي. لا brand/attributes/taxonomy/units أو admin product manager مكتمل؛ product lifecycle أساساً Vendor-owned | M02؛ العرض M01؛ inquiry M03 | فحص فجوة schema/واجهة أولاً عند تكليف M02؛ لا اعتبار الموجود دعمًا لSimple/Variable كامل. |
| P2 Browse/Product/Store/Inquiry | REST/list/detail/filter + React صفحات أساسية ورابط استفسار؛ ليست الهوية/الواجهة الاحترافية المطلوبة بعد ولا فحصاً بصرياً | M01 ثم M03 | حفظ endpoints والواجهات كمادة أولية؛ إكمال UI فقط بتكليف M01/M03. |
| P2 Inventory adjustment/restock DEC-15 | API أدمن + أدلة وتزامن، مشروط بوضع الكمية | M09 (محرك مخزون مؤجل) | محفوظ ومغلق عن مسار Direct Contact؛ لا restock من inquiry/refund/failure. |
| P3 Money/Ledger/PaymentOperation/ProviderAttempt/outbox/inbox | بنية واختبارات فعلية PostgreSQL؛ لا اعتماد مالي إنتاجي ولا مزود حقيقي | M09 | الحفاظ على migrations/tests/contracts؛ حجب الواجهة العامة؛ لا استكمال refunds/withdrawals الآن. |
| P3 Checkout / Quote / split / reservation / proof / late success | API backend مكتمل لنطاق round-3 واختباراته؛ **ليس** مسار Direct Contact ولا buyer storefront؛ remaining Catalog checkout etc. غير مكتمل | M09 مؤجل | إبقاء كود ومخطط/اختبارات؛ لا حذف ولا تفعيل على M03. |
| P3 round-3 review fixes | commits `febec43`, `da17b92` مع أدلة CI على fix | M00 stability record؛ payload idempotency improvement | الحفاظ عليها؛ CI موثق على `da17b92` (run 46192503606). آخر توثيق push كان له CI مستقل أيضاً (run 46192569308). |
| P4 القديمة: balance/refund/withdrawal/subscriptions | ما نُفذ منها هنا يُصنف فقط بحسب دليل مستقل؛ refunds/withdrawals/subscriptions engines غير موجودة | الاشتراكات الإدارية M08؛ مكونات مالية M09 | إغلاق P4 كتوجيه قديم لا كإنجاز وظيفي؛ نقل gaps دون عمل تلقائي. |
| P5 القديمة: admin/vendor/customer UIs، customization/SDK | أجزاء React أساسية فقط؛ لا لوحة إدارة شاملة ولا seller console ولا editor ولا SDK مثبت | M01, M02, M04, M05 | عدم رفع labels إلى verified دون UI/DB evidence. |
| P6 القديمة: hardening/release/provider/e2e | CI regression موجود، لكن لا visual browser E2E ولا provider حقيقي ولا production qualification | M00 readiness + بوابات كل مرحلة مستقبلية | تحافظ الأدلة المحلية وCI؛ تسجل القيود، لا تعلن P6 أو v1 complete. |
| 52 FEAT requirements CSV | 52 IDs أصلية مع classifications متفاوتة/محدثة خلال P2/P3؛ تم الاحتفاظ بالملف | كل M stage بحسب feature mapping لاحقاً | لا حذف/دمج IDs؛ تحديث status/notes فقط بعد تكليف واختبار. |
| M01 visual identity and public shell | لا هوية نهائية مختارة، لا شعار نهائي | M01 | بداية التنفيذ بعد تكليف مستقل. |
| M02 admin-led catalog | مفقود وظيفياً في الواجهة | M02 | يبدأ بعد M01، بتدقيق catalog schema. |
| M03 direct contact-first | profile supports DirectContact at founding; backend quote/order explicitly rejects it; inquiry context exists, but polish/phone/WhatsApp UX incomplete | M03 | يعمل على fresh isolated profile only; no mutation of any existing founded profile. |
| M04 seller experience | لوحة البائع ومراجعة المنتجات وإدارة المتاجر أضيفت؛ backend integration/CI والتأكد من قبول DB ما زالا غير مثبتين | M04 | إعادة استخدام الهوية والمتجر والمنتجات؛ لا إعلان إنجاز قبل اختبارات MariaDB 10.5/10.11 وCI. |
| M05 customization | research/design history موجودة، no engine | M05 | لا editor ضمن M00. |
| M06 mode switch/availability | تعارض جوهري مع fixed founding axes in v4/workorder/DECISIONS | M06 — **owner decision required** | لا تعديل؛ انظر `TECHNICAL-READINESS.md`. |
| M07 messaging | غير منفذ | M07 | boundaries future-only. |
| M08 subscriptions | profile axis + research/domain decisions exist; no lifecycle/package tables or admin activation engine | M08 | keep existing rule docs; pricing/trial/grace/package limits require owner values. |
| M09 commerce | P3 code/schema/tests live, broader engines incomplete | M09 | defer, preserve and server-gate per current founding profile. |

## إغلاق إداري للنطاق القديم

- P0–P2: التنفيذ الذي يملك أدلة محفوظ، لكن لا يساوي جاهزية product UX أو v1.
- P3: توقف عند قاعدة آمنة: API مالية/checkout محمية واختباراتها محفوظة؛ ليس complete، ونطاقات Checkout غير المنفذة تؤجل إلى M09.
- P4–P6: لا تنفيذ تلقائي. عناصر الاشتراك تنقل إلى M08، المحركات المالية إلى M09، الواجهة والتخصيص إلى M01–M05.
- لا يدمج أي branch آخر لأن الحالة الحالية تحتوي فقط على فرع التسليم وفرعي `main`/`origin/main`؛ لا توجد فروع تنفيذية متداخلة ظاهرة محلياً.

## توزيع جميع معرفات FEAT-01..52 حسب الخريطة الجديدة

المعرفات الأصلية الـ52 محفوظة كما هي في `REQUIREMENTS-TRACEABILITY.csv`. التوزيع التالي في العمودين الإضافيين `transition_stage` و`transition_class` داخل CSV يحدد وجهة **كل معرف FEAT** وليس ادعاء تنفيذ أو تغيير لحالة الاختبار:


قيم `transition_class` المغلقة: `preserve_complete` (مكتمل ويُحافظ عليه) · `backend_complete_ui_needed` (الخلفية مكتملة والواجهة تحتاج عملاً) · `partial` (جزئي) · `deferred` (مؤجل للمحركات التجارية/المالية) · `adapt_for_new_path` (يحتاج تكييفاً مع مسار DirectContact/M) · `owner_decision_required` (تعارض يحتاج اعتماد المالك) · `not_implemented` (غير منفذ). هذا حقل انتقال إضافي؛ حقل `result` الحالي يبقى دليل التنفيذ السابق، ولا يستبدله.

| المجموعة | المعرفات | وجهة التنفيذ | تصنيف الانتقال للمهمة الجديدة |
|---|---|---|---|
| WhatsApp/contact UI | WA-01/02 | M01 + M03 | أساس API/context ورابط موجود؛ تنفيذ جزئي يحتاج UX accessible/contact completion. |
| رسائل/قنوات/لا أثر/قابلية الوصول/تخصيص الاستفسار | WA-03..08 | M03 (أساس القنوات/لا أثر جزئياً) + M01 (UX) | منفذ جزئياً/غير منفذ بحسب كل صف؛ لا تفاعل تجاري من الاستفسار. |
| مدينة اختيارية وتصنيف هرمي وتقاطع الفلاتر/URL/no-results/search | LOC-01/02/05..07/09 | M02 + M03 | موجود backend/API وbasic UI بدرجات مختلفة؛ يحتاج إدارة كتالوج وتجربة بصرية/بحث محسنة. |
| لون/مقاس وسواتش ومطابقة المتغير | LOC-03/04 | M02 | لون/مقاس مخزنان على variant والفلترة موجودة؛ attributes/value entities وswatches غير مكتملة. |
| RTL/responsive/accessibility + اختيار الجوال | LOC-08, UI-01 | M01 | CSS/page skeleton جزئي؛ visual/browser acceptance غير مثبت. |
| معرض/صور المنتج | UI-02 | M02 + M01 | upload + DB metadata + عرض أولي موجود؛ إدارة معرض/ترتيب/variant images ومراجعة بصرية ناقصة. |
| تخصيص المنتج/المكونات | UI-03 | M05 | research/design فقط؛ المحرك غير منفذ. |
| نموذج الإيراد العام | BILL-01 | Core (profile موجود) + M08/M09 | محور profile موجود، لكن subscriptions/commission operational engines ناقصة. |
| مدد/باقات/صفر عمولة/رسوم/حقوق مؤرخة/تجديد/انتهاء/حدود/دعم البديلين/رد رسوم/تفويض | BILL-02..12 | M08 (اشتراك) + M09 (الرسوم/الدفتر) | غير منفذة كـsubscription lifecycle؛ قرارات الأسعار والسياسات تحتاج مالك؛ لا تُشترط بوابة إلكترونية للتفعيل اليدوي المستقبلي. |
| نموذج التوفر | INV-01 | Core/Profile + M02/M09 | profile modes موجودة؛ M06 conflict لا يُفتح switch به. |
| رصيد/حجز/جرد/restock | INV-02..05 | M09 | quantity stock, reservation, admin adjustment/restock موجودة ومختبرة بالخلفية؛ تؤجل عن DirectContact العام. INV-03 API backend منفذ جزئياً/ضمنياً، وليس UI/business-complete. |
| حالات توفر Catalog | INV-06..08 | M02/M03 | state fields/rules/filtering موجودة بالخلفية؛ Admin UX وقبول العرض الكامل غير مكتمل. |
| الظهور مقابل الأهلية، لا تغيير نمط | INV-09/10 | Core/Vendors + M06 | فصل الظهور والبيع enforced؛ قفل profile موجود؛ طلب إتاحة toggle الجديد تعارض يحتاج قرار المالك. |
| تأسيس profile/محاور | CFG-01/02 | Core (محفوظ) | مكتمل backend واختبارات، إعداد/واجهة أساسية فقط؛ لا تنقل/تعديل لملف قائم. |
| تواصل مباشر | CFG-03 | M03 | contacts + inquiry API/context موجودة؛ الواجهة/قنوات الهاتف والنصوص قابلة للتخصيص غير مكتملة. |
| مسار Orders / وسائل دفع مشتريات | CFG-04/05 | M03 (DirectContact gate) + M09 (orders/payment) | API رفض DirectContact وإثبات أدمن manual موجودان؛ UI/محرك دفع إنتاجي غير مكتمل ومؤجل. |
| شحن / بدون شحن | CFG-06/07 | M06/M09 | profile compatibility flag موجود؛ fulfillment/shipping calculation and UI غير منفذة. |
| تحقق التوافق | CFG-08 | Core (محفوظ) | تحقق server-side/اختبارات التأسيس موجود؛ لا يتجاوز lock أو يلغي قراراً. |
| إصدار يغطي كل البدائل / فصل دفع التاجر والعميل | CFG-09/10 | M06 + M08 + M09 | المتطلبات/محاور أساسية موجودة؛ runtime choices/fixed alternatives + subscription/customer payment separation incomplete; يحتاج قرار M06. |

للتصنيف التفصيلي لكل FEAT (الملف/endpoint/test/result الحالي) ارجع إلى CSV؛ هذه الخريطة لا تغير `implemented_verified`/`implemented_unverified`/`not_implemented` من تلقاء نفسها.
