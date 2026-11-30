# TEST-EVIDENCE — أدلة الاختبار والفحص

> أحدث دليل لتحويل DB02–DB08: implementation SHA `f18b350500d85f77ca2ea0065c6e664aca5cb638`; GitHub Actions [46281628356](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46281628356) نجح على MariaDB 10.5 و10.11 في migrations المتكررة وفحص المخطط وtypecheck ومجموعة الاختبار كاملة والبناء وsmoke للخادم المبني و`UPLOAD_ROOT`. السجلات أدناه التي تتناول PostgreSQL هي أدلة تاريخية فقط؛ التفصيل في `DB-MIGRATION-STATUS.md`.

**القاعدة:** كل سطر = أمر + بيئة + نتيجة + وقت/Commit. بلا أسرار ولا بيانات مستخدمين (وثيقة 25 §11). تسميات النتائج: `implemented_verified` · `implemented_unverified` · `blocked_environment` · `blocked_external` · `not_implemented` · `deferred_out_of_scope` (§10).

## E01 — Package 01 baseline on merged M00 (2026-11-29 UTC, base `d1d85490261af2ab6a98bc08a6f4812a915b6218`)

- Branch verified: `arena/c0d47223-marketplace`; worktree clean before package edits. `origin/main` HEAD equals the instructed base. Local branch fast-forwarded (no history rewrite) to the merged M00 SHA.
- Runtime: Node `v22.22.3`, npm `10.9.8`; `npm ci` restored 178 lockfile packages.
- Existing isolated loopback PostgreSQL 17.12 on port 54331: Drizzle migration ledger contains 10 applied migrations; synthetic `demo-rug` is published and has two variants. Existing API's configured DB endpoint is `127.0.0.1:54331/marketplace_dev`.
- Admin + vendor synthetic credentials: login endpoints each HTTP 200; `/api/products/demo-rug`, `/products/demo-rug`, and `/` each HTTP 200. Existing run was reused; this E01 smoke did not restart services. M00 has separate documented restart persistence evidence.
- `npm run typecheck` PASS; `npm run build` PASS. Full suite not repeated because no source changed from M00's passing SHA; 127/127 previous M00 result remains separately identified.
- `npm audit --json`: 4 moderate, all on dev-only `drizzle-kit@0.31.11 → @esbuild-kit/esm-loader@2.6.5 → @esbuild-kit/core-utils@3.3.2 → esbuild@0.18.20`; npm's suggested fix downgrades drizzle-kit to 0.18.1 (major and incompatible with the approved current toolchain). No forced upgrade. Production-only audit recorded in M00 is 0.
- Visual attempt: installed Playwright + `@sparticuz/chromium` temporarily from npm registry without changing package manifests/lockfile. Browser did not start: system is missing `libnspr4.so` and `libnss3.so`. No screenshot/browser evidence was created. OS package repositories/browser CDNs are unavailable under this environment's network restrictions. G-02 remains `blocked_environment`; M01 visual gate not passed.
- Resume recheck: `npm view playwright@1.65.1 engines --json` reports Node `>=20`, compatible with local Node `v22.22.3`; this is not a Playwright/Node version issue. `ldd /tmp/chromium` still reports unresolved `libnspr4.so`, `libnss3.so`, and `libnssutil3.so`; no system Chromium, Chrome, or Firefox is available. The port-4002 preview's HTTP 200 is route smoke only. No genuine browser session, screenshots, responsive inspection, interactions, console/network review, or browser accessibility audit could be performed. Visual acceptance remains blocked (`G-02`); do not proceed to M02/M03.

## M01 owner-review preview (2026-11-28 UTC; source `8483d41278ece59a0a3a0b5a0259194b93025ebd`)

- Stage marked **Awaiting Owner Visual Review**, not visually accepted. Official Arena preview URL: `https://4002-ir5v2xguhuo6oztxbjnoa.e2b.app` (sandbox process bound to `0.0.0.0:4002`; external availability is subject to sandbox lifetime).
- Kept the existing isolated DB and preview process; PostgreSQL port 54331 is not published by the preview process. Added synthetic records through existing application APIs without changing schema/migrations or the locked `PlatformOperatingProfile`: 2 stores, 2 categories, 3 published products (1 two-variant, 2 simple) and 2 uploaded, locally generated PNG product images. Files remain in ignored `uploads/`.
- Simulated the official preview `Host`/`Origin` against the local service: SPA shell, JS/CSS, 11 direct routes/deep links, catalog/category/store APIs, both product detail APIs, uploaded PNG, owner admin login, authenticated admin API, and anonymous-admin 401 all passed. API returned 3 products, 2 categories, and 2 stores. This does not prove internet/TLS reachability from an external browser or count as rendered-browser/visual evidence.
- Credentials for the dedicated synthetic owner-review admin were shared only in the owner conversation; the password is not stored in the repository. No external messages or production data were used. App browser API paths are relative/same-origin; React Router includes an internal `http://localhost` base literal but it is not used as an API destination.

## P0 — استلام واختيار (2026-11-28، على HEAD `f79538f`)

| # | الأمر | البيئة | النتيجة |
|---|---|---|---|
| 1 | `git status --short` · `git branch --show-current` · `git rev-parse HEAD` | sandbox | نظيف · `arena/c0d47223-marketplace` · `f79538f5bc150037fd6e49c2aee22fda6f45fada` ✅ |
| 2 | `git fetch origin` + `git log origin/main -5` + `git ls-tree -r origin/main` | github.com | main=`a3e2643` (مضموم سابقاً في `3deeee9` — لا إعادة merge)؛ مصادر 20–23 + CSV + annex حاضرة ✅ |
| 3 | `node --version` · `npm --version` · `python3 --version` | sandbox | v22.22.3 · 10.9.8 · 3.11.2 ✅ |
| 4 | `sudo -n id` | sandbox | `uid=0` عبر sudo (كلمة سر غير مطلوبة) ✅ |
| 5 | `sudo apt-get update` ثم `apt-get install postgresql` | deb.debian.org | **فشل:** `Connection failed [151.101.x.x:80]` — خارج allowlist → G-01 ⛔ (`blocked_environment` لحزم apt) |
| 6 | `npm view` لـ fastify/vite/react/drizzle/pg/vitest/typescript/embedded-postgres/zod/react-router/tsx | registry.npmjs.org | متاحة: fastify 5.12.8 · vite 8.4.0 · react 19.3.1 · react-router 8.5.3 · drizzle 0.45.4 · pg 8.23.1 · vitest 5.1.2 · zod 4.6.7 · tsx 4.23.15 · embedded-postgres (أحدث) ✅ |
| 7 | `python3` قراءة `requirements/ADDITIONAL-FEATURES.csv` | workspace | 52 صفاً فريداً (WA8/LOC9/UI3/BILL12/INV10/CFG10)؛ رؤوس الأعمدة مسجَّلة؛ توليد `REQUIREMENTS-TRACEABILITY.csv` = 52 صف ✅ |
| 8 | وجود `24-SIMPLE-MARKETPLACE-UI-DIRECTION.md` | workspace + main | **غير موجود** → G-05 ⛔ |

## P1 — أساس قابل للتشغيل (2026-11-28)

| # | الأمر | البيئة | النتيجة |
|---|---|---|---|
| 9 | `node scripts/pg.mjs up` (embedded-postgres 17.12.0-beta.19 → PostgreSQL 17.12) | sandbox، data=`.pgdata` | خادم يعمل على `127.0.0.1:54329`؛ `marketplace_dev` + `marketplace_test` أُنشئتا ✅ |
| 10 | `npm run migrate` (drizzle-kit SQL على dev) | PostgreSQL 17.12 | `migrate done` — 5 جداول (users/sessions/platform_profile/audit_log/idempotency_keys) ✅ |
| 11 | `npm run typecheck` (`tsc --noEmit`) | TS 5.9.3 | **0 أخطاء** ✅ |
| 12 | `npm test` (vitest — globalSetup يشغّل PostgreSQL 17.12 على `:54330` منفصلة) | PostgreSQL حقيقي، لا mock | **21/21 ناجح** (11 تكامل p1-core + 10 وحدة profile-validation) في 2.82s ✅ |
| 13 | `npm run build` (vite 8) | web | 99 وحدة، `web/dist` جاهز (269.90 kB) ✅ |
| 14 | سيناريو بوابة P1 داخل `p1-core.test.ts` | inject API على PG حقيقي | setup مرتين → الثانية 409 `SETUP_DONE` · دخول خاطئ → 401 برسالة موحّدة · logout → 401 · زبون على admin → 403 · DEC-28/مسار دفع/Checkout → 400 برموز قيود · تأسيس + replay بنفس Idempotency-Key + `PROFILE_EXISTS` + `PROFILE_LOCKED` · audit يحتوي الإجراءات بلا كلمات مرور · **restart**: تطبيق جديد يرى نفس الحالة ✅ |
| 15 | مصفوفة التوافق كوحدة نقية (10 حالات) | profile-validation | قبول: orders×qty×commission · orders×catalog×subscription · direct×subscription؛ رفض: DEC28_CONFLICT · ORDERS_NO_PAYMENT_PATH · PAYMENT_NOT_QUALIFIED · DIRECT_CONTACT_* · COMMISSION_* · SUBSCRIPTION_NO_COMMISSION_BPS ✅ |

> **غير متحقق بعد:** E2E متصفح (لا متصفح في البيئة — G-02) · مزود دفع حقيقي (G-04 `blocked_external`).
> اختبارات وحدة/تكامل/API/E2E التالية تُسجَّل هنا لكل مرحلة مع الـCommit المُختبَر.

## P2 — تجار وكتالوج وبحث واستفسار (2026-11-28، على `5bb5e66` + إضافات LOC-01/05)

| # | الأمر | البيئة | النتيجة |
|---|---|---|---|
| 16 | `drizzle-kit generate` + `npm run migrate` (0001 currency · 0002 cities/stores · 0003 categories/products/variants/images · 0004 drop FK ذاتي) | PostgreSQL 17.12 dev+test | `migrate done` لكل الملفات ✅ |
| 17 | `npm run typecheck` | TS 5.9.3 | **0 أخطاء** ✅ |
| 18 | `npm test` (vitest، PostgreSQL حقيقي `:54330` لكل تشغيل) | PG 17.12 | **67/67** = p1-core 11 · money 11 · profile-validation 11 · p2-vendors 7 · p2c-quantity 9 · p2c-catalog 3 · p2d-browse 13 · p2d-catalog-visibility 2 ✅ |
| 19 | `npm run build` | vite 8 | `web/dist` جاهز (282 kB JS) ✅ |
| 20 | سيناريو P2 داخل `p2c-quantity/p2c-catalog/p2d-*` | inject على PG | أسعار صحيحة (int minor + chk) · قواعد وضع الكمية/الكتالوج (STOCK_REQUIRED/STOCK_NOT_ALLOWED/PROFILE_RULE) · نشر/أرشفة idempotent · صور (magic bytes/≤8/uuid names/serve+delete) · DEC-15 restock بدليل → audit · فلاتر q/category/city/color/size/price/store/state + تقاطع · detail يعرض متغيرات مطابقة + قنوات · استفسار بلا كتابة audit · DEC-16 on_hold ظاهر/disabled مخفي · persistence عبر restart ✅ |
| 21 | FEAT-LOC-01 تسجيل تاجر بلا مدينة | API | `201 cityId:null` · مدينة مجهولة → `400 CITY_NOT_FOUND` ✅ |
| 22 | Smoke على خادم التطوير `:4000` (بعد إعادة التشغيل) | curl | `GET /api/products` →200 `total` مع بيانات زُرعت اصطناعياً · `?category=` و`?priceMax=` تفلتر · منتج مجهول →404 · SPA `/products` →200 ✅ |

> **البيانات المعروضة في المعاينة** اصطناعية مُعلَّمة (مدير/تاجر/منتجات demo) على `marketplace_dev` المعزولة.
> **غير متحقق:** E2E متصفح (G-02) · Swatch/تخصيص تصميم (not_implemented صادق في traceability).

## P2 — إصلاحات مراجعة Codex (2026-11-28، على `fbf7d1d`+)

> **فصل النتائج:** «محلي» = sandbox على PostgreSQL 17.12 داخل `vitest globalSetup`؛ «CI» = GitHub Actions run [46183053087](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46183053087) (ubuntu، `npm ci`→typecheck→test→build). لا يُخلط بينهما.

| # | البنود | الأمر/البيئة | النتيجة |
|---|---|---|---|
| 23 | **سبب فشل CI** (صورة404): `@fastify/static` بـ`wildcard:false` يُسجّل مسارات للملفات الموجودة وقت الإقلاع فقط، ومحلياً كان `notFoundHandler` يُعيد HTML للـSPA بـ200 فيخفي العطل | تحليل run46183053087: `AssertionError at p2c-quantity.test.ts:370` | السبب مُثبَت من الكود نفسه ✅ |
| 24 | إصلاح: `wildcard:true` لرفع الصور و`web/dist` + منع SPA fallback لمسارات ذات امتداد ملف + **تقوية** الاختبار (content-type `image/png` + مطابقة بايتات PNG_BYTES + منتج مفقود →404 صريح) | محلّي · `npx vitest run p2c-quantity` | **9/9** ✅ (الاختبار الآن يفشل على السلوك القديم لا يتجاوزه) |
| 25 | **خلل الفلاتر**: EXISTS مستقل للون/مقاس/سعر يخلط متغيرات مختلفة — إثبات أولاً ب4 حالات فاشلة (أحمر+L · أحمر+priceMin900 · نطاق400–600 ·…) | محلّي · `p2d-variant-filters` قبل الإصلاح | **4 failed** ✅ (الخلل مُثبت) |
| 26 | الإصلاح: شروط المتغير في EXISTS موحّد واحد (لون∧مقاس∧سعر∧… على نفس الصف) | محلّي · `p2d-variant-filters` بعد | **5/5** ✅ |
| 27 | **تزامن الجرد**: تعديل ذري = قفل صف `FOR UPDATE` + حركة + audit + مطالبة idempotency أولاً (فهرس فريد يمنع تطبيقاً مزدوجاً) + `STOCK_BELOW_RESERVED` (السحب لا يستهلك محجوزاً) | محلّي · `p2c-inventory-concurrency` | **7/7**: +2∥+3 على رصيد5 →**10** بلا فقد · نفس المفتاح متزامناً → تطبيق واحد · retry متسلسل بلا إعادة · payload مختلف →409 · **فشل audit (trigger مفروض) → رصيد5 بلا تغيير** · archive/patch لا يصفّران reserved ✅ |
| 28 | **شجرة التصنيفات**: `AnyPgColumn` يكسر دورة الأنواع مع إبقاء مرجعية DB + migration جديد `0005_tan_kang.sql` (FK `ON DELETE set null` —0004 لم تُعدَّل) + PATCH نقل مع `CATEGORY_CYCLE` + DELETE يُصفّي الأبناء/المنتجات عبر FK | محلّي · `p2c-category-tree` + `migrate` على dev | typecheck0 · **4/4**: أب مجهول400 · نقل بلا دورة · حذف أب → حفيد ومنتج `parentId/categoryId=null` · مجهول404 ✅ |
| 29 | **دقة الأدلة**: رُفعت6 صفوف UI-facing في traceability من `implemented_verified` إلى `implemented_unverified` مع نص صريح (لا يُصنَّف تحقق API تحققاً بصرياً) · قسم «المهمة التالية» أُعيد توجيهه إلى P3 · ملاحظة صادقة: restock العام لا يثبت عقد «restock بعد بيع» — يُستكمل ارتباط الأصل وسقف العودة عند بناء الطلبات، وفحص جداول التجارة يُضاف فور وجودها | docs | مُنفَّذ في هذا الـcommit ✅ |

> **بعد هذه الإصلاحات:** بوابة محلية كاملة (typecheck+اختبارات+build) ثم push — نتيجة CI المنشورة أعلاه تُفصل عن القياسات المحلية.

## P3 — Money والدفتر (شريحة أولى، 2026-11-28، محلّي)

| # | الأمر | البيئة | النتيجة |
|---|---|---|---|
| 30 | migration `0006_clammy_wallop.sql` (accounts/journals/postings/payment_attempts/outbox_events) + `npm run migrate` | PostgreSQL 17.12 dev | `migrate done` ✅ |
| 31 | `npm test` الكامل بعد إضافة الجداول إلى TRUNCATE في harness | PG 17.12 | **91/91** (12 ملفاً) ✅ |
| 32 | `p3-ledger.test.ts` — postJournal: متوازن→3 postings · غير متوازن→`JOURNAL_UNBALANCED` بلا كتابة · مبالغ صفر/كسرية→`JOURNAL_LINE_INVALID` · حساب مجهول/عملة خاطئة · idempotency: تطبيق واحد + اختلاف سطور→409 · **تشغيل متزامن بنفس المفتاح → journal واحد** · تشغيلات متزامنة متمايزة → كلتاهما مكتوبة · قراءة إدارية للسجل والأرصدة المشتقة + رفض المجهول · فحص شمولي: كل journal في DB متوازن | inject + اتصالات فعلية | **8/8** ✅ |

## P3 — مراجعة Codex الثانية: دقة/دلالات/عامل/رحلات تجارية (2026-11-28، محلّي)

| # | البند | النتيجة |
|---|---|---|
| 33 | **دقة Ledger**: مجاميع BigInt + حدود صريحة (لكل مبلغ والمجموع ≤ MAX_SAFE) · اختبار كاشف: مدين [M,1,1] مقابل دائن [M,1] → Number كان سيُساويهما → `JOURNAL_UNBALANCED` مرفوض ✓ · حد المجموع M يُقبل، سطر M+2 → `JOURNAL_LINE_INVALID` · `applyBps` خارج المجال → `AMOUNT_OVERFLOW` (وحدة money) · `accountBalance` يحل SUM كـ`::text`→BigInt مع حد صريح | p3-ledger12/12 + money ✅ |
| 34 | **Idempotency دلالية**: بصمة `stableHash{kind, reference, lines}` مخزنة في `journals.idempotency_fingerprint` · نفس المفتاح + kind أو reference مختلف → `409 IDEMPOTENCY_KEY_REUSED` (لا إعادة صامتة) · مطابق تسلسلي → replay بنفس المعرف · متزامن → الفهرس الفريد يحسم | p3-ledger ✅ |
| 35 | **Journal+Outbox ذرياً**: حدث `journal.posted` يُدرج داخل txn القيد بهوية ثابتة = journalId · إعادة القيد تُضيف **صفر** أحداث · فشل enqueue مفروض (trigger) → **كل** txn يتراجع (لا قيد ولا أحداث) | p3-ledger ✅ |
| 36 | **العامل/inbox**: claim بـlease (claimToken+leaseUntil, SKIP LOCKED) · تأكيد الإرسال ذري بالتوكن فقط (`lease_lost` لغير الحامل) · استرداد بعد انتهاء lease · `withInbox(eventId,consumerId)` يدرج علامة inbox + أثر المستهلك في transaction واحدة؛ اختبار DB يثبت rollback للأثر والعلامة عند crash، duplicate لا يعيد الأثر، ومستهلكان مستقلان للحدث نفسه · `attempts` = محاولات التسليم | p3-outbox + p3-round3 ✅ |
| 37 | **PaymentOperation منفصلة**: `payment_operations` (حالة الأموال، فهرس فريد جزئي: نشاط واحد لكل intent) + `payment_attempts` كسجل ProviderAttempt مرتبط بـoperation · لا توجد أي مسار يُنشئ عملية ثانية بعد النجاح | migration0007 ✅ |
| 38 | **رحلة Checkout (وضع Quantity)**: quote للقراءة فقط + hash → إنشاء + حجز ذري · idempotency مربوطة بالمشتري والغرض؛ replay لا يعيد التسعير/فحص المخزون، اختلاف tuples مرفوض، وعزل المشتري مثبت · أهلية البيع `selling_enabled` فقط، DirectContact يمنع checkout، ولا إلغاء ضمني للطلبات القائمة عند تعليق المتجر · confirm بدليل أدمن فريد ضمن Sandbox/live · multi-vendor: A=10000/B=5000، عمولة 3% → إجمالي 15000، مستحق A=9700/B=4850 وإيراد=450 (DEC-17) · late success يُسجَّل مع مسار re-reserve أو settlement_required؛ لا بيع مزدوج عند نفاد المخزون · Reservations per-row + 15m TTL/cancel/expiry · أخطاء evidence بلا إخفاء | p3-checkout + p3-round3 ✅ |
| 39 | بوابة P3 قبل مراجعة Codex الثالثة | **113/113** (14 ملفاً) · typecheck0 · build OK · PG17.12 ✅ |
| 40 | **Codex round-3 regressions**: `tests/integration/p3-round3.test.ts` يغطي multi-vendor DEC-17 بالأرصدة exact؛ مفتاح واحد بين عميلين وreplay بعد تغير السعر؛ hold/approved/disabled بين quote وorder مع حفظ الطلب السابق؛ DirectContact؛ proof uniqueness + Sandbox/live scope + Unknown→failed proof; late-success settlement/re-reserve/no-double-sale; reservation cancellation/TTL; inbox transaction crash/duplicate/two consumers | PG 17.12 · integration | 14/14 في round3 + 43/43 في P3-targeted ✅ |
| 41 | `npm run typecheck` · `npm test -- --reporter=dot` · `npm run build` | PG 17.12 · TS · Vite | typecheck 0 · **127/127 (15 files)** · build ناجح. رسائل قطع اتصال PostgreSQL عند teardown من harness كما سبق توثيقه؛ exit code صفر ✅ |
| 42 | GitHub Actions CI على commit `febec43` · run `46192329774` (`npm ci` → typecheck → test → build) | GitHub Actions | **success**: كل خطوات الوظيفة ناجحة؛ التحذير الوحيد deprecation لـ Node.js 20 في actions upstream، لا فشل ✅ |
| 43 | GitHub Actions CI على fix commit `da17b92` · run `46192503606` (`npm ci` → typecheck → test → build) | GitHub Actions | **success**: كل خطوات الوظيفة ناجحة؛ التحذير الوحيد deprecation لـ Node.js 20 في actions upstream، لا فشل ✅ |

> **بقي ضمن P3 (غير مُعلن كمكتمل):** checkout في وضع CatalogAvailability · الاسترداد (refund يعكس الحصص في الدفتر) · السحب · الاشتراكات · واجهة سلة/طلب · وحدة العامل المجدولة (dispatch runtime) — لا يُصنَّف إكمال P3 قبلها.

## M00 — consolidation and clean local preview (2026-11-29 UTC)

| # | الأمر | البيئة | النتيجة |
|---|---|---|---|
| 44 | تحقق branch/status/HEAD و`git fetch origin` و`git merge-base HEAD origin/main` و`git rev-list --left-right --count origin/main...HEAD` | GitHub/local | عند الدخول HEAD=`f2bd9ec445f2a18f1f5f77c51b77f71263f62981` مطابق origin؛ merge-base=`a3e2643e6797c13834fb39f96020c04e13784d40`؛ الفرع 20 commits ahead؛ لا تغييرات محلية أو PR قائم ولا execution branches أخرى ظاهرة. |
| 45 | `npm ci` من lockfile | Node 22/npm، registry | 178 packages installed. npm advisory: 4 moderate ضمن شجرة كاملة؛ `npm audit --omit=dev --audit-level=moderate` = **0 vulnerabilities production dependencies**. ظهرت deprecation warnings لحزمتَي loader مدمجتين في tsx؛ لم تُجرَ ترقية تلقائية. |
| 46 | تهيئة `.pgdata-m00` مع `PG_PORT=54331`، `npm run migrate` مع `DATABASE_URL=...54331/marketplace_dev` | PostgreSQL 17.12 جديد ومعزول عن dev/test | تهيئة cluster وقاعدتي dev/test من الصفر؛ جميع migrations 0000–0009 طبقت بنجاح (`migrate done`). كل data directory محلي ignored. |
| 47 | تشغيل `npm start` على `:4001`، `npm run seed:demo` بكلمات مرور synthetic من shell env، login للمدير والبائع، `/api/products/demo-rug` وصفحة SPA؛ إيقاف وإعادة تشغيل API/PG والتحقق مجدداً | isolated PG 17.12 + Fastify/React static | ملف DirectContact+Catalog+Subscription تأسس على DB فارغة فقط؛ منتج تجريبي بمتغيرين ومتجر وقنوات WhatsApp حُفظت في DB. Setup status=false، login admin/vendor 200، product API 200 (published، 2 variants)، SPA route 200 قبل وبعد restart. لا كلمات مرور في repo أو stdout. هذا فحص API/HTTP واستمرارية؛ **ليس اختباراً بصرياً في متصفح**. |
| 48 | `npm run typecheck` · `npm test -- --reporter=dot` · `npm run build` بعد `npm ci` | PostgreSQL 17.12 test منفصل · TypeScript · Vite | typecheck صفر · **127/127 (15 files)** · build ناجح. teardown يطبع إغلاق اتصال PG المتوقع في harness بعد إيقاف الخادم؛ exit code 0. |
| 49 | `DEMO_API_BASE=https://example.org/api npm run seed:demo` مع بيانات اعتماد اصطناعية | local | يفشل قبل أي network request برسالة loopback-only؛ يثبت حظر استخدام seed على host غير محلي ✅ |

### M01 batch 1 — public shell/home source checks (candidate on package branch)

- `npm run typecheck` PASS.
- `npm run build` PASS (107 modules; CSS/JS production bundles emitted).
- `npm test -- --reporter=dot tests/unit/navigation.test.ts` PASS (3/3 URL normalization/Arabic encoding/category path cases).
- Browser behavior remains unverified: E01 Chromium launch failed for missing OS shared libraries (G-02). No screenshots are claimed.

### M01 batch 2 — browse/product/store source and API checks

- `npm run typecheck` PASS; `npm run build` PASS.
- `npm test -- --reporter=dot tests/integration/p2d-browse.test.ts tests/integration/p2-vendors.test.ts tests/unit/navigation.test.ts` PASS (23 tests / 3 files).
- These are route/unit checks, not browser rendering evidence; visual gate remains blocked by G-02.

### M01 batch 3 — store directory endpoint/UI source checks

- `npm run typecheck` PASS; `npm run build` PASS.
- `npm test -- --reporter=dot tests/integration/p2-vendors.test.ts` PASS (8/8), including public visibility/search/city/pagination and lifecycle visibility regression cases.
- No screenshot or browser interaction evidence; G-02 remains blocked.

### M01 batch 4 — admin shell source/authorization checks

- `npm run typecheck` PASS; `npm run build` PASS.
- `npm test -- --reporter=dot tests/integration/p2-vendors.test.ts tests/unit/navigation.test.ts` PASS (11/11, 2 files); explicit anonymous/admin-role API authorization assertions pass.
- Role-gated rendering is code-reviewed only; no real browser session, admin login interaction, console/network audit, or screenshot was possible. M01 visual gate remains blocked.

### M01 batch 5 — auth/account source and API regression checks

- `npm run typecheck` PASS; `npm run build` PASS.
- `npm test -- --reporter=dot tests/unit/navigation.test.ts tests/integration/p1-core.test.ts tests/integration/p2-vendors.test.ts` PASS (23/23 across 3 files).
- Tests cover safe same-origin return path normalization and existing account/vendor/admin API behavior. Form submission, responsive form rendering, and keyboard-only browser checks remain unverified (G-02).

### M01 source-level checkpoint on `a5e3ef1b4ec8b77d78e252754d3481b688604636`

- `npm run typecheck` PASS.
- `npm test -- --reporter=dot` PASS: 132/132 tests across 16 files.
- `npm run build` PASS.
- `git diff --check` PASS.
- CI push run `46240522191` on the exact SHA: success.
- **Not M01 acceptance:** browser rendering, viewport interaction, screenshots, console/network review, and accessibility inspection remain unperformed because Chromium cannot launch without `libnspr4.so` and `libnss3.so` in this restricted environment. Do not advance to M02 on this checkpoint.

### Latest pushed checkpoint — `16496b3fb35d203ca8580b81a281053bef1b2c05`

- GitHub Actions run `46240613428` (push, exact SHA `16496b3fb35d203ca8580b81a281053bef1b2c05`): typecheck/test/build all successful. The subsequent docs-only checkpoint `5e3b6f3679119083bed01f73851ee773696a15f4` also passed CI run `46240699255`; see latest branch tip/Actions on resume.
- Arena preview API/SPA route smoke: homepage, browse, stores index, a real seeded store path, vendor registration and admin shell path each return SPA HTTP 200; public store directory API HTTP 200; anonymous admin stores API HTTP 401.
- The preview route/API checks run from shell, not through a browser. They provide no screenshot, rendered DOM inspection, interaction, viewport overflow, console, or accessibility evidence. G-02 remains open and M01 is not accepted.

## M02 — DB-backed catalog administration (2026-11-28 UTC; earlier checkpoint)

| # | Command / target | Environment | Result |
|---|---|---|---|
| 1 | `npm run typecheck` | Node 22 / TypeScript 5.9 | PASS, 0 errors after frontend and test edits. |
| 2 | `npm test -- --reporter=dot tests/integration/p2e-admin-catalog.test.ts` | Vitest + embedded PostgreSQL 17.12 on isolated loopback test port | PASS: 1 file, 4 tests. Covers role enforcement; category parent/icon/image upload+delete; brand/logo, typed attribute and unit persistence; simple/variable product validation; filter/list/detail; hidden-price omission; typed values; archive-first deletion and product-image lifecycle. Expected PostgreSQL `57P01` shutdown trace appears in teardown; process exits 0. |
| 3 | `npm run typecheck && npm run build` | TypeScript + Vite production build | PASS; Vite transformed 113 modules and emitted SPA bundle. |
| 4 | `npm test -- --reporter=dot` | Vitest + real embedded PostgreSQL (no DB mocks) | PASS: 17 files, 136 tests. Expected PG shutdown trace only; exit code 0. |
| 5 | `git diff --check` | Local worktree | PASS before last small Admin UI/CSS and docs updates; rerun at the next stable checkpoint. |

**Status / limits:** source is committed/pushed as `f2f90e4`; GitHub Actions run `46244673989` passed typecheck, full suite and build. The test process exercises API/DB behavior, not real rendered-browser interaction. M01 remains provisional visual baseline acceptance with full browser verification pending. Do not infer accessibility, responsive layout or cross-browser visual success from typecheck/build/API tests. Final owner browser review is still required.

### M02 follow-up — media commit consistency and preview refresh

- Reworked image metadata writes/deletes so each database mutation and its audit record share one PostgreSQL transaction. Replacement uploads remove the old file only after successful commit; failed DB/audit commits clean up the new upload. Post-commit cleanup errors are logged while committed state remains truthful. Product gallery upload/delete and archived product delete use matching sequencing.
- After this follow-up: `npm run typecheck` PASS; focused `p2e-admin-catalog.test.ts` 4/4 PASS; full suite 136/136 across 17 files PASS; `npm run build` PASS; `git diff --check` PASS. The embedded test PostgreSQL's expected `57P01` shutdown trace is logged at teardown; Vitest exits 0.
- Restarted built-SPA/API preview on `0.0.0.0:4002` against isolated synthetic `marketplace_dev` on loopback `54331`; startup applies migrations. Preview-shaped Host checks: `/admin/products`, `/admin/categories`, `/products`, `/products/demo-rug`, `/api/categories`, `/api/products`, `/api/brands`, `/api/attributes` → 200; anonymous `/api/admin/products` → 401. Preview URL unchanged: `https://4002-ir5v2xguhuo6oztxbjnoa.e2b.app`. HTTP checks are not browser rendering or visual acceptance evidence.
- Latest focused run (after adding replacement/standalone-delete lifecycle assertions): `npm run typecheck` PASS; `npm test -- --reporter=dot tests/integration/p2e-admin-catalog.test.ts` PASS (4/4); `npm run build` PASS; `git diff --check` PASS. The full suite immediately before these test-only assertion additions remains 136/136 across 17 files.

## M02 corrective journey + M03 initial batch (2026-11-28 UTC; pushed source checkpoints)

- `npm test -- --reporter=dot tests/integration/p2f-admin-session-and-vendors.test.ts` — embedded PostgreSQL 17.12; **2/2 tests PASS**. The admin journey performs DB-backed vendor/store lifecycle, hierarchical category CRUD and reparent-on-delete, brand/logo upload, select attribute values and patch, measurement unit patch, simple + variable product creation, exact persisted variant edits, product image upload, public visibility, edit/reload persistence, vendor edit/hold/resume, archive-first product removal, safe vendor-delete behavior and upload cleanup. Session regression covers cookie flags (`SameSite=None; Secure; HttpOnly`), Origin-required CSRF defense, 401/403 separation, forcibly expired server session and successful re-login.
- First integration attempt exposed a production 500: `.partial()` on a Zod object refined with `superRefine`. Fix moved patch composition to the unrefined fields schema. Journey then exposed a second patch issue: a partial product PATCH with no status reset a published product to draft because create defaults were reused. Patch input is now independently composed from optional fields; persistence checks prove omitted fields remain intact.
- `npm test -- --reporter=dot tests/unit/admin-product-input.test.ts tests/unit/inquiry-links.test.ts` — **6/6 unit tests PASS**: exact decimal major-to-minor conversion and invalid bounds; Arabic Latin slug generation; inquiry message carries product/variant context and user note; channel selection; contact link normalization and unsafe URL rejection.
- Final post-M03-source gate: `npm run typecheck` PASS; `npm run build` PASS (Vite 116 modules); `npm test -- --reporter=dot` PASS (**146/146 tests, 21 files**); `git diff --check` PASS. PostgreSQL harness emits known `57P01` teardown log despite exit 0.
- API/UI smoke against local port 4002 with official Arena-preview Host shape: `/admin`, `/admin/vendors`, `/admin/categories`, `/admin/brands`, `/admin/attributes`, `/admin/units`, `/admin/products`, `/products`, `/stores` -> 200; anonymous `/api/admin/products` -> 401. Public URL remains `https://4002-ir5v2xguhuo6oztxbjnoa.e2b.app`; dev preview uses explicit `SameSite=None; Secure` cookie settings and same-origin API paths. No external browser session or screenshot was available; HTTPS iframe cookie delivery, rendered responsive behavior, and the owner’s original auth failure/root cause remain unverified.
- M03 initial source: product detail opens native accessible dialog, lets buyer add a bounded note and choose contact channel, and builds an external link with product + selected variant context. Store profile exposes actionable validated phone, email, WhatsApp and HTTPS contacts. No inquiry writes orders, reservations, inventory, finance or inquiry audit rows. This is source/unit/API-level evidence only; visual and device acceptance remain open.
- GitHub CI on M02 commit `07b7f0f2a88923edc48f6b64a0501ee94eec2b67`, run [46247920633](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46247920633): success (npm ci, typecheck, full tests, build).
- GitHub CI on M03 initial commit `da52bc260e6ebd1fd1d282a31eba6597354ed60c`, run [46247927032](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46247927032): success (npm ci, typecheck, full tests, build).

## Critical session persistence fix (2026-11-29 UTC; pushed commit `a392350`)

- Preview process logs (request metadata only) showed `POST /api/auth/login` -> 200 and protected admin GETs -> 401 within <1 second. This is direct evidence the subsequent requests were not accepted as authenticated; it rules out the configured 14-day age limit as the explanation for that immediate failure. The old process did not emit cookie-presence/session-state diagnostics, so the historic log cannot determine whether the browser omitted the cookie or the DB rejected an unknown token.
- Confirmed frontend false-logout trigger: `web/src/api.ts` broadcast session expiry for any non-auth API 401 without verifying the current session; `useMe()` also swallowed network/5xx errors into the anonymous state. Now protected 401 responses cause a deduplicated same-origin `/api/auth/me` verification. Only verified 401 dispatches expiry; 200 retains login, connection/5xx retains session and displays retry. Fetch/network errors are `NETWORK_ERROR` (status 0) and never trigger logout. 401 and 403 remain distinct; role and CSRF checks are not weakened.
- Cookie session settings are explicit/validated: 14 days default (permitted configuration 1–90); DB expiry + cookie `Max-Age=1209600` + `Expires` are aligned; `HttpOnly; Secure; SameSite=None; Partitioned; Path=/`; Domain omitted (host-only). Partitioned default is enabled for `SameSite=None`, and logout clears with matching attributes. HTTPS proxy termination does not depend on Node's local request scheme because Secure is configured explicitly. Startup logs only these non-secret settings.
- Session resolution returns a safe category in `X-Session-Status` on auth/admin 401s: `cookie_missing`, `session_unknown`, `session_expired`, `user_disabled`, or `valid`. It contains no session material or user identifier. Live sandbox-local Host-shaped probes: no cookie -> 401/cookie_missing; dummy cookie -> 401/session_unknown. Historic live logs were not retroactively enriched.
- Integration tests verify Set-Cookie flags/no Domain/Max-Age/Expires, DB expiry around 14 days, 30-minute simulated continuity, six parallel authenticated reads, fresh Fastify instance continuity, forced DB expiry -> 401/session_expired, successful relogin, intended logout -> session_unknown, missing/foreign Origin denial, anonymous 401 and customer 403. Unit tests cover TTL bounds, CHIPS config safety, `/me` confirmation, 503/network preservation and Arabic distinctions.
- `npm run typecheck` PASS; `npm run build` PASS (116 modules); `npm test -- --reporter=dot` PASS (**150/150, 22 files**); `git diff --check` PASS. Expected embedded PostgreSQL `57P01` shutdown trace only; Vitest exits 0.
- Running Arena preview updated at `https://4002-ir5v2xguhuo6oztxbjnoa.e2b.app`; runtime config logged as 14 days / SameSite=None / Secure / Partitioned. This is proxy-shaped HTTP/API evidence, not actual external browser proof. Third-party cookie blocking is the leading cause for immediate embedded 401 because `SameSite=None` without `Partitioned` was insufficient under modern third-party-cookie restrictions, but the historic event cannot be proven without browser request-cookie diagnostics. No browser binary can launch in the sandbox (`libnspr4.so`, `libnss3.so`, `libnssutil3.so` absent).
- **Owner acceptance still required:** no actual external standalone or Arena-embedded browser login, repeated reload/navigation, real elapsed 30-minute test, or add-category/vendor/product workflow was run. M02/M03 acceptance is held; never report session stability as finally accepted until owner browser verification succeeds.
- GitHub Actions on `a39235033a959b4db53bcea14f5c0d868d5979f2`, run [46249946036](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46249946036): success (npm ci, typecheck, full tests, build).

## E2B gate and temporary safe session logs (2026-11-28 UTC)

- Owner's independent-browser E2B page says `403 FORBIDDEN — MISSING TRAFFIC ACCESS TOKEN`. This is the edge proxy's access gate, before the app; raw URL is not an authorized standalone share link. E2B's [Create sandbox API documentation](https://docs.e2b.dev/api-reference/sandboxes/create-sandbox) says sandbox creation returns `trafficAccessToken`, required for proxy traffic access. That documents the gateway boundary, not Arena's particular token delivery or authenticated open-in-new-tab UI. No attempt to retrieve, bypass or embed the token was made. Use the authenticated Arena live preview pane.
- Existing Fastify logs show proxy-originated public/API requests arriving and returning 200, and an in-app login 200 followed by `/api/admin/*` 401. Thus the observed application API calls reach Fastify. Old logs do not include cookie presence/session-resolution categories; whether cookie was lost or rejected remains unknown.
- New env-gated `SESSION_DIAGNOSTICS=true` logs safe structured metadata for auth login/logout/me/admin routes only; current port-4002 process runs with it enabled. Local smoke: missing-cookie `/api/auth/me` -> 401, `cookie_missing`; dummy-cookie protected admin route -> 401, `session_unknown`. Log captures no cookie value or auth secrets. The latest actual owner attempt occurred before this logging flag was enabled, so its categorical cause is **not yet captured**.
- Latest source validation for this instrumentation batch: `npm run typecheck` PASS; `npm run build` PASS (116 modules); focused session/config/auth feedback tests PASS (8/8); `git diff --check` PASS. Pushed as `2b7cdb7`; GitHub Actions run [46251856083](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46251856083) passed `npm ci`, typecheck, full test suite, and build. Previous commit's full suite was 150/150; that figure is not being misreported as a run against the just-edited diagnostic code.
- External standalone browser and Arena iframe cookie behavior cannot be separately tested without the platform-authenticated browser. No actual owner 30-minute persistence test is claimed. Status remains `blocked_environment` pending an authenticated Arena/browser retry; continue independent M03 implementation without loosening auth or E2B controls.

## Independent M03 channel validation (2026-11-28 UTC; pushed as `a27c9b9`)

- `npm run typecheck` PASS; `npm run build` PASS (116 modules).
- Focused run: `npm test -- --reporter=dot tests/unit/contact-channels.test.ts tests/unit/inquiry-links.test.ts tests/integration/p2-vendors.test.ts tests/integration/p2f-admin-session-and-vendors.test.ts` — **4 files / 16 tests PASS**. Covers malformed number/email/unsafe URL rejection, international `+`/`00` handling, contact links, vendor registration validation, and admin-vendor workflow.
- Current rebuilt preview on port 4002: homepage HTTP 200; malformed WhatsApp registration smoke HTTP 400 with a safe field-level validation message. This request ran against the app, not an external tel/WhatsApp client.
- Initial focused run exposed only fixture/test expectation issues after the intentional stricter validation and percent-encoding; corrected test fixture to provide a valid synthetic number and preserved `mailto` address separator while encoding address components. Re-run passed.
- PostgreSQL test harness emits its known shutdown termination trace after passing; test command exits 0. GitHub Actions [46252108851](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46252108851) passed npm ci, typecheck, full suite and build. Browser preview and external tel/WhatsApp handoff remain unverified.

## Owner's latest embedded-preview retry — diagnostic outcome (2026-11-28 record; process sandbox clock reported 2026-11-29)

- Active process was the port-4002 `Marketplace preview`, started after current bundle build with `SESSION_DIAGNOSTICS=true`; the captured browser asset was `/assets/index-uZWhMJJf.js`.
- Latest captured login `req-27`: `POST /api/auth/login` returned **200**, `sessionCookieIssued=true`, `originPresent=true`, `originMatchesHost=true`. PostgreSQL read-only aggregate/detail query (no token hash or user identity selected) found matching newest admin session at `2026-11-29T10:31:24.914Z`, expiring `2026-12-13T10:31:24.913Z` (14 days). `createSession` awaits that insert before calling `reply.setCookie`; database creation succeeded.
- First subsequent protected request `req-28` `GET /api/admin/categories` plus the remaining admin endpoints and `/api/auth/me` reached Fastify via preview proxy `10.12.0.10`; each returned **401**, with `cookiePresent=false` and `result=cookie_missing`. No incoming session cookie was present. Thus no request-side session resolution could progress to DB hash lookup.
- The diagnostic log records `result`, not the response header separately. App error handling sets `X-Session-Status` to that exact resolution category; the same app path was inspected and an anonymous 401 response confirmed header **`X-Session-Status: cookie_missing`**. Not `session_unknown`, `session_expired`, `user_disabled`, or 403.
- Cause established to the observable boundary: cookie issued by app and persisted in PostgreSQL, but absent from browser/proxy request. The app generated the 401; E2B did not block those requests. The logs cannot say whether browser storage rejected the Set-Cookie or the proxy removed Cookie on return. Standalone E2B 403 is a distinct edge gate. No code/security/TTL change is justified from this evidence.
- Status `blocked_environment`: stop speculative cookie changes and further retry loops inside Arena; verify the browser-storage vs proxy subcause later in an authorized independent environment. After evidence capture, temporary diagnostics were disabled and port 4002 restarted with `SESSION_DIAGNOSTICS=false`; same 14-day secure cookie settings and latest code remain. Full suite/CI passed for pushed M03 channel work (`a27c9b9`, run `46252108851`); docs commits follow. Owner acceptance and real 30-minute/browser workflow remain pending.

## M05 remaining-scope checkpoint (2026-11-28 UTC)

- Current customization editor now uses an isolated `srcDoc` iframe portal for the actual storefront-style draft layout, with real `CarouselRail` and `ProductCard` rendering, category tree navigation, responsive viewport controls, header position/scroll state, campaign/ticker rendering, and footer. Browser acceptance assertions were updated to target the iframe, include draft campaign/carousel values, keyboard-open the preview menu, exercise `prefers-reduced-motion`, and save a draft-preview screenshot artifact.
- `npm run typecheck` PASS; `npm run build` PASS (Vite 124 modules + server TypeScript); unit-only run **61/61 across 14 files PASS** using an ephemeral Vitest config to avoid DB global setup; `git diff --check` PASS.
- The targeted browser test was attempted but Vitest global setup stopped before test discovery because `MYSQL_DATABASE_URL` is not configured. Separately, local Chromium cannot launch because `libnspr4.so`, `libnss3.so`, and `libnssutil3.so` are absent. No screenshot from the newly changed preview and no visual/responsive/accessibility acceptance is claimed. Do not treat the successful build or test-source assertions as browser proof.
- `docs/implementation/REQUIREMENTS-TRACEABILITY.csv` currently has a valid 11-column schema on all 58 rows. The customization and facet rows still accurately record open evidence gaps (M05 draft-preview parity/control coverage; category-context/full facet matrix; URL persistence/removable chips). No statuses were closed or weakened without new runtime evidence.
- `docs/implementation/HOSTINGER-DEPLOYMENT.md` was reviewed unchanged. It documents the current MariaDB-only migration runner, isolation/preflight, release build/entry sequence, explicit migration operation, health/media checks, compatibility boundaries and rollback cautions. No Hostinger access, deployment, migration or external DB action occurred.
- Acceptance is still blocked on an isolated MySQL/MariaDB integration/browser harness and a genuine visual review across approved viewports; current code changes are unverified in a browser. Existing traceability blockers remain open by design.

## Customization integration / visual recovery checkpoint (2026-11-28 UTC)

- The storefront now has a single published-document reader in `CustomizationContext`: `App`, `SiteHeader`, `Home`, and `SiteFooter` consume the same normalized revision; App withholds public chrome/content during initial fetch or reports an explicit retry error rather than silently showing stale Marketplace defaults. All API GET calls now request `cache: no-store`; public customization responses set `Cache-Control: no-store`/Pragma/Expires and include `publishedRevision`. Confirmed publish dispatches same-tab, storage and BroadcastChannel invalidation.
- Draft preview was replaced with the actual `SiteHeader` + `Home` + `SiteFooter` component tree inside the isolated iframe, under a draft-only provider override; the same Home schedule filtering is adjusted only to show labeled scheduled entries during preview. Header scroll state reads the iframe's own window.
- Added backward-compatible Zod defaults for per-section full/wide/boxed/custom widths; hero defaults to full width and now stores responsive heights, focal point, overlay/tone/size/alignment/radius/gradient and optional managed video poster. Header adds solid/transparent/glass appearance, blur and logo height. Poster files are included in managed-media reference validation. Single-item carousels render one constrained card and hide controls/counters instead of presenting a fake carousel.
- UI browser assertions now exercise appearance/blur/logo size, video poster, hero mobile height and single-item carousel/section width. They are test-source coverage only until executed.
- `npm run typecheck` PASS; `npm run build` PASS (web Vite 124 modules + server TypeScript); isolated unit-only run **61/61 PASS**; `git diff --check` PASS. Focused browser command was attempted and stopped before test discovery because `MYSQL_DATABASE_URL` is absent. There is no MariaDB listener at `127.0.0.1:3306`.
- Investigation identified local preview mismatch: `/api/storefront/customization` returns HTTP 404 from all currently running APIs on ports 4000–4002 while `/api/products?limit=1` returns HTTP 200. Ports 4001/4002 expose an old `DATABASE_URL=postgres://...:54331/marketplace_dev` process; the branch now expects MariaDB. Vite logs a one-time explicit warning when the target lacks this customization route. This sandbox observation is not evidence about Hostinger's production API.
- No Hostinger database, live API, or upload path was accessed; no DDL or Hostinger change occurred. No actual-browser screenshots have been captured for these source changes. Visual comparison at 360, 390, 768, 1024, 1440 and 1920, per-setting runtime checks, end-to-end refresh/restart persistence and Hostinger acceptance remain open. No visual pass is claimed.

## Customization engine checkpoint — responsive storefront art direction (2026-11-28 UTC)

- Updated the default hero and homepage layout in `web/src/styles.css`: wider split hero on desktop, readable contrast and search treatment, feature media card, more deliberate catalog spacing, 4/5-column desktop product grids and 2-column mobile grids. This is source-level responsive styling only; no screenshot or rendered-browser review is claimed.
- `npm run typecheck` PASS; `npm run build` PASS (Vite + server TypeScript); `git diff --check` PASS.
- Unit evidence from the immediately preceding source checkpoint: **61/61 tests across 14 files PASS** using the temporary Vitest setup that skips the unrelated global DB bootstrap. Not rerun for this CSS-only adjustment.
- Preview route smoke: Vite page HTTP 200, `/api/storefront/customization` HTTP 404. This is an incompatible local API target, not evidence about Hostinger.
- Browser acceptance, desktop/tablet/mobile screenshots (360, 390, 768, 1024, 1440, 1920), publication/reload persistence, and MariaDB integration remain **blocked/unverified**. `MYSQL_DATABASE_URL` is unavailable; do not claim the visual acceptance gate passed.
