# START HERE — توجيه التنفيذ بعد M00

## المرجع النشط

ابدأ بـ [MASTER-ROADMAP](docs/implementation/MASTER-ROADMAP.md) لتسلسل M00–M09 ثم [HANDOVER-STATE](docs/implementation/HANDOVER-STATE.md) و[TRANSITION-MAP](docs/implementation/TRANSITION-MAP.md). التقييم التقني والمخاطر في [TECHNICAL-READINESS](docs/implementation/TECHNICAL-READINESS.md) و[MERGE-READINESS](docs/implementation/MERGE-READINESS.md).

P0–P6 خطة تاريخية. M00 دُمج في `main` عند `d1d85490261af2ab6a98bc08a6f4812a915b6218`. التكليف الحالي هو الحزمة التنفيذية 01: M01 ثم M02 ثم M03، مع انتقال تلقائي داخل الحزمة بعد اجتياز بواباتها؛ لا انتقال إلى M04.

## التسليم الحالي

- الفرع التنفيذي الذي توفره Arena: `arena/c0d47223-marketplace`؛ لا تبدل الفرع أو تعِد كتابة التاريخ.
- أساس M00 المعتمد والمدمج: `d1d85490261af2ab6a98bc08a6f4812a915b6218`; حدث التحقق الحالي في `EXECUTION-STATE.md`.
- التقنية: Node 22 + TypeScript + Fastify + PostgreSQL/Drizzle + React/Vite. لا تغيّر stack.
- تشغيل محلي: `npm ci`, `npm run pg`, `npm run migrate`, `npm run dev`; تفاصيل إعداد العرض/الحسابات في README.
- لا توجد كلمات مرور افتراضية؛ لا تحفظ أسراراً أو بيانات شخصية في Git.

## الصلاحيات والحدود

الحزمة 01 تجيز M01–M03 فقط وبالتتابع المحدد. لا تعتمد هوية/شعاراً نهائياً، لا تغير ملف تأسيس قائم أو قرار mode-lock، ولا تحذف كود/Migrations للمحركات المؤجلة. لا تنفذ M04–M09، ولا تدمج إلى `main` أو تنشر إنتاجياً أو تجري معاملات مالية حقيقية.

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

نفذ الحزمة 01 بحسب `EXECUTION-STATE.md`. لكل دفعة مستقرة: اختبر، وثق SHA، أنشئ commit وادفعه على هذا الفرع، ثم حدّث الحالة. لا تعتبر API verification فحصاً بصرياً. عند عائق المتصفح استمر بالدفعات المستقلة، لكن لا تعبر بوابة تعتمد على فحص بصري لم يتحقق. توقف بعد M03 عند المراجعة النهائية، ولا تبدأ M04.
