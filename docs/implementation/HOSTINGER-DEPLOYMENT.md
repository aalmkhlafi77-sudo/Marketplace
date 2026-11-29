# Hostinger Business Web Hosting — staged deployment runbook

**حالة هذا المستند:** حسب إفادة المالك، محرك قاعدة البيانات المستقل على Hostinger هو **MariaDB 10.5**. أبلغ المالك أن محاولة النشر السابقة على Node.js 22 نجحت في `npm install` ثم فشلت لأن منصة Hostinger لم تجد Entry file `dist/src/server/main.js`، مع Build command وOutput directory مضبوطين على `None`. أضيفت آلية بناء `postinstall` ونقطة دخول `server.js` لمعالجة ذلك. محاكاة CI على MariaDB 10.5 و10.11 نجحت في [run 46284231090](https://github.com/aalmkhlafi77-sudo/Marketplace/actions/runs/46284231090)، بما في ذلك install إنتاجي نظيف وتشغيل الخادم والواجهة وAPI. لم يُعَد النشر الفعلي على Hostinger بعد الإصلاح، ولم يجرِ اتصال تقني بحساب المضيف؛ رقم patch وإعدادات الاستضافة لم تُفحص مستقلاً. ما زال يلزم تأكيد دعم الخطة لتشغيل Node.js 22/Fastify كعملية طويلة العمر ومساحة كتابة دائمة خارج مجلد الإصدار.

## ما تم تحضيره والتحقق منه

- نقطة الدخول المستقرة في جذر المشروع هي `server.js` (ES module بلا top-level await)؛ تتحقق من artifacts ثم تستورد `dist/src/server/main.js` فقط، ولا تبني عند بدء التشغيل أو إعادة التشغيل. الخادم المبني يخدم الواجهة و`/health` ويرتبط على `0.0.0.0` باستخدام `PORT`.
- `postinstall` يشغل `npm run build` تلقائياً مرة ضمن `npm install`/`npm ci`: ينتج `dist/src/server/main.js` و`web/dist/index.html`. أدوات Vite/TypeScript والأنواع اللازمة موجودة ضمن `dependencies` ليبقى البناء ممكناً حتى مع `NODE_ENV=production` وnpm omit للـdevDependencies. لا يشغل postinstall أي migration أو اتصال بقاعدة البيانات.
- إعداد DB صريح عبر `MYSQL_DATABASE_URL` من أسرار البيئة فقط؛ لا يوجد تشغيل migrations عند boot. الأمر المخصص `npm run db:mysql:migrate` (أو المبني `npm run db:mysql:migrate:built`) يشغّل فقط `drizzle/mysql/`.
- `UPLOAD_ROOT` قابل للتعيين كمسار مطلق دائم. CI يشغل الخادم المبني على MariaDB، ينشئ ملفاً داخل المسار المُعدّ، ثم يطلبه من عملية الخادم ويتحقق من تطابق bytes، إضافةً إلى health وSPA.
- إعداد جلسة الإنتاج المطلوب معروف ومتحقق بتكوين التطبيق: TTL 14 يوماً، SameSite=Lax، Secure=true، Partitioned=false، Diagnostics=false.
- يوجد رفض تشغيل إنتاجي دون `MYSQL_DATABASE_URL` صريح، ولا seed تلقائي ولا مدير ثابت.
- عولج غياب `SKIP LOCKED` في MariaDB 10.5 بإقفال named lock حصري لدفعات claim للـoutbox حول transaction `FOR UPDATE`؛ يفرض ذلك تسلسلاً محافظاً بين العمال بدلاً من خفض سلامة lease/منع التكرار.

هذا لا يثبت سلوك حساب Hostinger الفعلي، إصدار قاعدة البيانات المتاح، limits الاتصالات، HTTPS/proxy أو بقاء المسار بعد إعادة تشغيل/نشر على المنصة. هذه النقاط تحتاج مراجعة صاحب الحساب واختباراً على قاعدة/مسار تجريبيين جديدين معزولين.

## شروط ما قبل أي تجربة خارج CI

اطلب من مالك الحساب التحقق وتسجيل النتيجة خارج Git:

1. هل خطة Business الحالية تشغل تطبيق Node.js 22/Fastify كعملية مستمرة؟ ما طريقة build/start/restart وموعد الإيقاف؟ هل يسمح المنفذ والارتباط بـ`0.0.0.0`؟
2. أُبلغ أن محرك قاعدة البيانات المستقلة هو MariaDB 10.5؛ اطلب رقم patch/build الدقيق واسم المضيف/المنفذ وTLS وحد الاتصالات ودعم InnoDB/foreign keys/check constraints/JSON/`GET_LOCK` وهل الوصول remote مسموح. تختبر CI صورتَي MariaDB 10.5 و10.11؛ لا نفترض تكافؤاً مع MySQL أو مزود آخر.
3. مسار ملفات writable مستقل عن release وحصته وسياسة الاحتفاظ/النسخ الاحتياطي، وهل يبقى بعد restart/redeploy. استخدم مساراً جديداً مخصصاً لهذا التطبيق.
4. سلوك reverse proxy لـ`Host` و`Origin` و`X-Forwarded-Proto` و`PORT`، وإصدار TLS وHTTPS للنطاق.
5. لا تستخدم أو تعِد استخدام قاعدة/ملفات موقع قائم. أنشئ قاعدة ومساراً تجريبيين فارغين ومعزولين، وحدد إجراء حذفهما بعد التجربة.

## إعدادات بيئة التطبيق

أدخلها في لوحة الأسرار/المتغيرات الخاصة لدى المضيف، وليس في الملفات أو shell history:

```dotenv
NODE_ENV=production
MYSQL_DATABASE_URL=<secret URL for a new isolated MySQL/MariaDB database>
PORT=<port provided by the host>
UPLOAD_ROOT=<absolute persistent writable path outside the release directory>
SESSION_TTL_DAYS=14
SESSION_COOKIE_SAME_SITE=lax
SESSION_COOKIE_SECURE=true
SESSION_COOKIE_PARTITIONED=false
SESSION_DIAGNOSTICS=false
```

لا تضف `ALLOW_INSECURE_DB`. لا تعرض `MYSQL_DATABASE_URL` في logs أو build artifacts ولا ترسله للواجهة. `SESSION_COOKIE_SECURE=true` يتطلب HTTPS أمام المستخدم. أنشئ `UPLOAD_ROOT` وصحح مالكه/صلاحياته وفق مزود الاستضافة؛ لا تضع الرفع ضمن `dist/` أو مجلد إصدار قد يحذف عند النشر.

## تسلسل تجربة آمنة (بعد اجتياز الشروط أعلاه)

1. راجع commit/hash و`package-lock.json`، وأنشئ قاعدة اختبار فارغة ومعزولة ونسخة احتياطية؛ لا تستخدم قاعدة production أو نسخة موقع قائم.
2. في إعداد Hostinger اختر Node.js 22 وnpm. اجعل Build command وOutput directory على `None`، واضبط Entry file إلى `server.js` في جذر التطبيق. عند تثبيت الاعتماديات ينفذ `npm install` تلقائياً البناء عبر `postinstall`; تحقق من سجل التثبيت بحثاً عن اكتمال `build:web` و`build:server`.
3. يجب أن يتضمن مصدر النشر `server.js` و`package.json` و`package-lock.json` وملفات TS/Vite والواجهة `web/` ومجلد `drizzle/mysql/` كاملاً. تحقق بعد التثبيت من وجود `dist/src/server/main.js` و`web/dist/index.html`. لا حاجة إلى أمر بناء في لوحة Hostinger، ولا يُعاد البناء عند كل تشغيل.
4. **نفّذ migrations صراحةً وبشكل منفصل** كما في فقرة “تشغيل migrations دون Terminal” أدناه. لا يستخدم التثبيت أو بدء الخادم أي DDL ولا يشغّل أي migration تلقائياً. لا تستخدم SQL من `drizzle/0000...`؛ المسار النشط فقط `drizzle/mysql/`.
5. شغّل entry file `server.js` مع إعدادات البيئة المخصصة للمضيف. تحقق من `/health`، الصفحة `/` وملفات Vite وdeep links، ومسارات API وتسجيل الدخول والصلاحيات وHTTPS cookie، وحفظ/عرض/حذف صورة اختبار.
6. ارفع صورة اختبار ثم أوقف وأعد تشغيل التطبيق/أعد نشره دون حذف مسار الوسائط. تحقق من بقاء الصورة ورابطها. سجّل engine/version ونتيجة الاختبار خارج الأسرار.
7. لا تنقل بيانات PostgreSQL ولا توجّه هذا الإصدار إلى قاعدة قائمة. أوقف التجربة واحذف قاعدة/ملفات الاختبار وفق سياسة المالك إذا لم تعتمد.

### تشغيل migrations دون Terminal على Hostinger

غياب Terminal في لوحة Hostinger لا يعني تشغيل DDL أثناء `npm install` أو boot. شغّل migration runner من محطة عمل موثوقة أو CI runner منفصل يملك Node.js 22 واتصالاً شبكياً بقاعدة MariaDB البعيدة:

1. استخدم نفس release commit و`package-lock.json` المراد نشرهما. ثبّت الاعتماديات والبناء بالطريقة المعتادة (`npm ci`، أو `NODE_ENV=production npm install`)؛ postinstall يبني التطبيق فقط ولا يلمس قاعدة البيانات.
2. أنشئ `MYSQL_DATABASE_URL` كـsecret في بيئة التشغيل المؤقتة، مع قاعدة الاختبار الجديدة. لا تحفظه في Git أو ملف artifact أو سجل أوامر. اسمح مؤقتاً بعنوان IP للـrunner في إعدادات Remote MySQL لدى المضيف إذا تطلبت الخطة ذلك، ثم أزل السماح بعد انتهاء المهمة.
3. نفّذ مرة واحدة وبشكل صريح من جذر نفس release: `npm run db:mysql:migrate:built`. راجع الخرج وسجل migrations ثم شغّل `npm run db:mysql:check` إذا كان متاحاً في بيئة التنفيذ. لا تكرر المحاولة عميانياً عند فشل DDL؛ راجع ledger والمخطط أولاً لأن بعض DDL قد يكون قد تم.
4. إذا كانت الخطة تمنع الوصول البعيد ولا توفر Terminal أو وسيلة تنفيذ معتمدة، أوقف النشر واطلب من دعم Hostinger/مالك الخطة تنفيذ migration أو تفعيل قناة آمنة مؤقتة. لا تتجاوز ذلك باستيراد SQL غير متعقب يدوياً عبر phpMyAdmin، ولا تضف migration آلية إلى install/startup.

أزل secret وقاعدة الاختبار أو احتفظ بها وفق سياسة المالك بعد قبول النتيجة؛ لا تكشف قيمة الاتصال في logs.

## التراجع والقيود

- هذه المهمة لا تتصل بـHostinger، ولا تنفذ deploy/DDL خارجه، ولا تلمس `marketplace.carpetbazar.org` أو موقعاً موجوداً.
- المرجع السابق PostgreSQL محفوظ في Git وتاريخ migrations؛ لا توجّه binaries MySQL إلى قاعدة PostgreSQL أو العكس. هذا التحويل لا يتضمن نقل بيانات بين المحركات.
- لا تعلن “جاهزية Hostinger مؤكدة” حتى تُعرف خصائص الخطة الفعلية ويجتاز اختبار staging معزول على المضيف. ناتج CI يثبت صور MariaDB 10.5 و10.11 على GitHub-hosted runners؛ لا يثبت patch أو إعدادات الحساب الفعلية.
- يبقى Draft PR #2 مفتوحاً للمراجعة، ولا دمج إلى `main` أو بدء M04 ضمن هذا العمل.
