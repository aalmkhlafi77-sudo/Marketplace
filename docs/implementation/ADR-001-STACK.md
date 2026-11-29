# ADR-001 — اختيار Stack

**الحالة:** Accepted (مفوض بوثيقة 25 §2) · **التاريخ:** 2026-11-28 · **المرجع:** `docs/implementation/DECISIONS.md`

> **ملاحظة ترتيب:** قرار التقنيات ما زال سارياً؛ خطة P0–P6/العبارات الانتقالية داخل سجل ADR تاريخية. المرجع النشط للأولويات هو [`MASTER-ROADMAP.md`](MASTER-ROADMAP.md). خريطة المجلدات أدناه اتجاه معماري مقترح وليست تكليفاً بإنشاء وحدات فارغة أو إعادة الهيكلة.

## السياق

- بيئة التنفيذ: Node v22.22.3 + npm 10.9.8 متوفران؛ Python 3.11 متوفر؛ sudo/root متاح.
- **`apt-get` محجوب** (deb.debian.org خارج allowlist) → لا PostgreSQL نظامي ولا متصفح عبر apt.
- `registry.npmjs.org` و`pypi.org` مسموحان فقط للتثبيت.
- تصميم v4 يفرض **بوابة PostgreSQL** للمسارات المالية (لا SQLite كمحرك اختبار مالي).
- وثيقة 25: Modular Monolith مفضّل، عربي/RTL/جوال، Backend حقيقي (لا localStorage/Mock)، اختبارات على DB الفعلي.

## القرار

| الطبقة | الاختيار | الإصدار المثبّت (lockfile) | السبب |
|---|---|---|---|
| لغة | TypeScript على Node 22 | `typescript@5.9.x` | لغة واحدة عبر API + Web + اختبارات؛ أنواع مشتركة للعقود |
| API | Fastify | `5.x` | خفيف، schema validation، `inject()` لاختبارات API بلا sockets |
| Web | React 19 + Vite + react-router | `19.x` / `8.x` | SPA بسيطة RTL؛ URL قابل للمشاركة عبر router؛ بناء ثابت يخدمه الخادم |
| DB | **PostgreSQL حقيقي** عبر `embedded-postgres` (binaries من npm) | أحدث إصدار متاح يُثبَّت ويُقفل | يحقق بوابة التصميم رغم حظر apt؛ نفس محرك الإنتاج |
| ORM/Migrations | Drizzle ORM + drizzle-kit (SQL migrations مراجَعة) | `0.45.x` | شفافية SQL قريبة من المحرك؛ بلا engine خفي ثقيل |
| Driver | `pg` | `8.x` | القياسي |
| تحقق | zod (مشترك أمامي/خلفي) | `4.x` | مخططات موحدة |
| مصادقة | جلسات في قاعدة + كوكي `httpOnly` + تجزئة `scrypt` من `node:crypto` | مدمج | بلا تبعيات أصلية (native)؛ خادم حقيقي لا JWT متصفح وحده |
| اختبارات | Vitest (unit + integration على PG حقيقي) + `fastify.inject` | `5.x` | مخاطر مالية تُختبر على المحرك المستهدف |
| E2E متصفح | Playwright-core + chromium إن أمكن تثبيته؛ وإلا `blocked_environment` | — | CDN المتصفحات خارج allowlist — يُحاكى عند P5/P6 ويُوثَّق بصدق |

**بنية:** Modular Monolith بحزم مسؤولية: `src/modules/{core,catalog,availability,commerce,finance,subscription,contact,sdk}` + `src/shared` (money, errors, ids) + `web/` (واجهة) + `tests/{unit,integration,api}`. الأسماء حدود مسؤوليات لا خدمات (وثيقة 25 §6).

## بدائل مرفوضة

| البديل | سبب الرفض |
|---|---|
| Python/FFastAPI | صالح تقنياً لكنه يتطلب لغة ثانية للواجهة؛ TS يوحّد الملفات والأنواع والاختبارات |
| Next.js | بناء أثقل بلا حاجة (SPA كافية مع router)؛ لا SSR مطلوب للوحة |
| SQLite | يخالف بوابة PostgreSQL للمسارات المالية |
| Prisma | engine إضافي وطبقة توليد أثقل؛ Drizzle أقرب إلى SQL المُراجَع |
| pg-mem / mock DB | ممنوع: اختبارات المال على المحرك الحقيقي |
| Microservices/Event Sourcing | بلا مبرر ملموس (وثيقة 25 §6) |

## الترخيص (يُدقَّق ويُسجَّل عند التثبيت في lockfile)

fastify MIT · vite MIT · react MIT · react-router MIT · drizzle Apache-2.0 · pg MIT · zod MIT · vitest MIT · embedded-postgres MIT + binaries PostgreSQL License.

## سياسات تابعة تُوثَّق في ADR قبل اختبار مرحلتها

1. **ADR-002 (قبل P3):** سياسة السلة المختلطة عند تعليق متجر → رفض التأكيد + بيان البنود غير المؤهلة.
2. **ADR-003 (قبل P4):** تقريب المال/الضريبة الأساسي (مستقل عن largest-remainder للبواقي).
3. **Fixtures (منذ P1):** بيانات الاختبار معلنة ومحدّدة في `tests/fixtures/` — لا قيم إنتاج؛ منع إقلاع production mode بلا تهيئة مكتملة.

## النتائج

- تشغيل: `npm run dev` (API+Web على منفذ واحد يخدم البناء الثابت) · `npm test` (unit+integration على PG مضمّن) · `npm run migrate`.
- قاعدة التطوير/الاختبار معزولة عبر دليل بيانات خارج المستندات أو `.pgdata/` متجاهَل في git.
