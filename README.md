# Marketplace — منصة سوق متعدد التجار

المستودع يحتوي تطبيقاً أصلياً مبنياً على Node.js/TypeScript، Fastify، PostgreSQL/Drizzle، وReact/Vite؛ مستقل عن WordPress وWooCommerce. نقطة التسليم الحالية: **M00 مدمجة في main**، وبدأت الحزمة التنفيذية 01 (M01–M03) على فرع Arena الحالي. لا يعني ذلك اكتمال منصة v1.

## المرجع التنفيذي ونقطة الاستئناف

- **المخطط النشط M00–M09:** [MASTER-ROADMAP](docs/implementation/MASTER-ROADMAP.md)
- **نقطة استئناف التنفيذ:** [HANDOVER-STATE](docs/implementation/HANDOVER-STATE.md)
- [خريطة نقل P0–P6 إلى M00–M09](docs/implementation/TRANSITION-MAP.md)
- [الجاهزية التقنية والتعارضات](docs/implementation/TECHNICAL-READINESS.md)
- [جاهزية الدمج ومخاطره](docs/implementation/MERGE-READINESS.md)
- [سجل القرارات](docs/implementation/DECISIONS.md) · [أدلة الاختبار](docs/implementation/TEST-EVIDENCE.md) · [التتبع لـ52 متطلباً](docs/implementation/REQUIREMENTS-TRACEABILITY.csv)

`Marketplace-Research/25-ARENA-CONTINUOUS-IMPLEMENTATION-WORKORDER.md` ووثائق P0–P6 تحفظ كسجل تاريخي للقرارات والعقود والاختبارات. **ترتيب P0–P6 لم يعد مسار التنفيذ النشط**؛ M00–M09 يحكم الأولويات. M00 مكتملة ومندمجة. التكليف التنفيذي الحالي هو الحزمة 01: M01 ثم M02 ثم M03 بالتتابع، والانتقال تلقائي داخل الحزمة فقط بعد اجتياز بوابة كل مرحلة؛ التوقف بعد M03 وقبل M04.

## تشغيل محلي قابل للمعاينة

المتطلبات: Node.js 22 وnpm، ومنافذ محلية 54329 و4000 و5173 متاحة. `embedded-postgres` يجلب PostgreSQL المثبت من حزمة npm؛ لا يتطلب تثبيت PostgreSQL من مدير النظام.

```bash
npm ci
npm run pg                  # terminal 1 — PostgreSQL محلي دائم
npm run migrate             # terminal 2 — migrations إلى marketplace_dev
npm run dev                  # API :4000 وVite :5173
```

افتح `http://localhost:5173`. يستمر حفظ البيانات في قاعدة التطوير بعد إعادة تشغيل التطبيق. أول تشغيل فارغ يعرض إعداد المدير. **أنشئ كلمة مرورك أنت؛ لا يوجد حساب مدير افتراضي.** تسجيل العميل من `/register` والتاجر من `/register/vendor` ينشئان بيانات حقيقية؛ تسجيل التاجر لا يعني الموافقة أو تمكين البيع. أوقف PostgreSQL بـ`Ctrl+C` أو `npm run pg:stop`.

لمعاينة SPA المبنية عبر مصدر واحد:

```bash
npm run build
npm start                    # API + web/dist على :4000
```

### إعداد عرض اصطناعي محفوظ في DB (اختياري، local-only)

لا تضع بيانات دخول في repository أو ملفات commit. ابدأ قاعدة جديدة ومعزولة كما أعلاه، شغّل API، ثم في terminal محلي ثانٍ عيّن كلمات مرور قوية خاصة بالعرض:

```bash
export DEMO_ADMIN_EMAIL='admin@example.test'
export DEMO_ADMIN_PASSWORD='ضع-كلمة-مرور-محلية-قوية-هنا'
export DEMO_VENDOR_EMAIL='seller@example.test'
export DEMO_VENDOR_PASSWORD='ضع-كلمة-مرور-محلية-مختلفة-هنا'
npm run seed:demo
```

تتطلب كل كلمة مرور 12 حرفاً على الأقل. `seed:demo` يرفض DB سبق تأسيسها ولا يمسح أو يعيد تهيئة أي بيانات. ينشئ مديراً وبائعاً تجريبياً وملف تأسيس **جديداً محلياً فقط** بنمط DirectContact + Catalog + Subscription، مدينة/تصنيفاً ومنتجاً بمتغيرين، ويطبع المسارات والبريد فقط (لا يطبع كلمات المرور). هذه بيانات اصطناعية ثابتة في PostgreSQL وليست mock داخل الواجهة؛ تستطيع تسجيل الدخول بما اخترته، وتبقى بعد إعادة تشغيل التطبيق. لا تشغله على قاعدة مشتركة أو إنتاجية، ولا تغيّر ملف Profile قائماً.

> لا توجد حالياً لوحة إدارة شاملة أو seller console كاملة؛ استخدام API لا يثبت اكتمال الواجهة. لا يوجد حساب عرض جاهز/مشفّر في المشروع. التحقق البصري الفعلي يجب أن يكون عبر متصفح متاح؛ قيود البيئة موثقة في GAPS وMERGE-READINESS.

## حالة المنتج بصدق

الهوية والجلسات والصلاحيات، متاجر/مدن، API منتجات ومتغيرات/تصنيفات/وسائط، تصفح وبحث أساسي، وصفحات React أولية، وfinancial/commerce backend مؤجل محفوظ في المستودع. لا توجد هوية بصرية نهائية، لوحة Admin لإدارة المنتج مكتملة، مخطط كامل للعلامات والسمات والوحدات، messaging/customization/subscription engines مكتملة، ولا payment provider أو جاهزية إنتاج مالية. راجع roadmap/handover قبل افتراض توفر أي رحلة.

**DirectContact** هو المسار التشغيلي المخطط أولاً: استعراض وقنوات تواصل دون طلب/حجز/دفع/عمولة بسبب الاستفسار. محاور `PlatformOperatingProfile` الحالية مقفلة عند التأسيس؛ لا تحوّل منصة قائمة لتجربة هذا المسار. محركات P3 المالية والتجارية تبقى محفوظة وممنوعة من الظهور للمستخدم العام حتى تكليفها واستكمال بواباتها.

## الاختبارات

```bash
npm run typecheck
npm test
npm run build
```

اختبارات التكامل تستخدم PostgreSQL حقيقياً محلياً بمعزل عن قاعدة التطوير. CI يقوم بـ`npm ci` ثم typecheck/test/build. نتائج آخر نقطة مستقرة وقيود الفحص البصري موجودة في `docs/implementation/TEST-EVIDENCE.md`.

## وثائق أخرى

- [دليل المساهمة/البدء لأرينا](START-HERE-ARENA.md)
- [ADR-001 Stack](docs/implementation/ADR-001-STACK.md)
- [EXECUTION-STATE الحالي](docs/implementation/EXECUTION-STATE.md)
- [GAPS](docs/implementation/GAPS.md)
- البحث التاريخي ومواصفات المالك 17 و20–25 في `Marketplace-Research/`، دون إعادة دراسة المصادر أو نسخ أصول/شفرة تجارية.
