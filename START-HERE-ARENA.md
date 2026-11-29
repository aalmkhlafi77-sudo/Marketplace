# START HERE — توجيه التنفيذ بعد M00

## المرجع النشط

ابدأ بـ [MASTER-ROADMAP](docs/implementation/MASTER-ROADMAP.md) لتسلسل M00–M09 ثم [HANDOVER-STATE](docs/implementation/HANDOVER-STATE.md) و[TRANSITION-MAP](docs/implementation/TRANSITION-MAP.md). التقييم التقني والمخاطر في [TECHNICAL-READINESS](docs/implementation/TECHNICAL-READINESS.md) و[MERGE-READINESS](docs/implementation/MERGE-READINESS.md).

P0–P6 في `Marketplace-Research/25-ARENA-CONTINUOUS-IMPLEMENTATION-WORKORDER.md` خطة تاريخية مغلقة كمسار نشط. العقود الهندسية والقرارات السليمة في تلك الوثيقة وسجل `DECISIONS.md` تبقى ملزمة ما لم يتعارض ترتيبها مع الخريطة الجديدة أو يعتمد المالك تغييراً صريحاً. لا انتقال تلقائي. المهمة التالية **M01**، لكنها لا تبدأ إلا بتكليفها التنفيذي القادم بعد اعتماد M00.

## التسليم الحالي

- الفرع التنفيذي: `arena/c0d47223-marketplace`؛ العمل على هذا الفرع فقط.
- نقطة مرجعية عند بدء M00: `f2bd9ec445f2a18f1f5f77c51b77f71263f62981`؛ تحقق Git الفعلي يوثق في HANDOVER-STATE.
- التقنية: Node 22 + TypeScript + Fastify + PostgreSQL/Drizzle + React/Vite. لا تغيّر stack.
- تشغيل محلي: `npm ci`, `npm run pg`, `npm run migrate`, `npm run dev`; تفاصيل إعداد العرض/الحسابات في README.
- لا توجد كلمات مرور افتراضية؛ لا تحفظ أسراراً أو بيانات شخصية في Git.

## الصلاحيات والحدود

M00 يسمح بالجرد والتوثيق والاستقرار والتشغيل والاختبارات وDraft PR. لا تنفذ M01–M09 تلقائياً، لا تعتمد هوية/شعاراً نهائياً، لا تغير ملف تأسيس قائم أو قرار mode-lock، ولا تحذف كود/Migrations للمحركات المؤجلة. لا merge إلى main أو deploy إنتاجي أو معاملات مالية حقيقية.

DirectContact هو نمط التشغيل الأول المستهدف على DB تأسيس محلي جديد ومتوافق، وليس ترحيلاً لأي منصة قائمة. الطلب الجديد حول runtime toggles يتعارض مع `PlatformOperatingProfile` المقفل: القرار مؤجل إلى M06 واعتماد المالك. راجع `TECHNICAL-READINESS.md` قبل أي تصميم لهذه المسألة.

## المستندات التاريخية

- `Marketplace-Research/17-CORE-SCOPE-DESIGN-REVIEW-v4.md`: مرجع تصميم تاريخي مجمع (روابطه إلى v2/v3)؛ تصنيفات القرارات لا تستبدل سجل `DECISIONS.md`.
- `Marketplace-Research/20..23`: متطلبات/قرارات تشغيل سابقة ما زالت نافذة عند عدم التعارض؛ لا تعاد دراسة المصادر الأصلية.
- `Marketplace-Research/25-ARENA-CONTINUOUS-IMPLEMENTATION-WORKORDER.md`: تكليف P0–P6 سابق؛ لا يحدد الأولوية الحالية.
- `docs/implementation/ADR-001-STACK.md`: stack المعتمد.
- `docs/implementation/DECISIONS.md`: القرارات المعتمدة/المفوضة/القيم المنتظرة.
- `docs/implementation/EXECUTION-STATE.md`, `TEST-EVIDENCE.md`, `REQUIREMENTS-TRACEABILITY.csv`, `GAPS.md`: الحالة والأدلة والتتبع والقيود.
- تقارير البحث داخل `Marketplace-Research/` مرجع بحثي، وليست تعليمات تنفيذ أو إذناً بنسخ أصول Dokan/WoodMart.

## قاعدة الاستئناف

نفذ المهمة المحددة فقط، وثق نتائجها بالأوامر/البيئة/SHA، واختبر DB فعلياً عند الحاجة. لا تعتبر API verification فحصاً بصرياً. إذا وجد تعارض، سجل الخيارات والمخاطر ولا تختر قراراً تشغيلياً نيابة عن المالك. أوقف التنفيذ عند بوابة الاعتماد المحددة في المهمة.
