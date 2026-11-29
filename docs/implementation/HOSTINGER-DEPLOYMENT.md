# Hostinger Business Web Hosting — staged deployment runbook

**حالة هذا المستند:** حسب إفادة المالك، محرك قاعدة البيانات المستقل على Hostinger هو **MariaDB 10.5**. نجحت مصفوفة GitHub Actions على MariaDB 10.5 و10.11 (الترحيلات، فحص المخطط، الاختبارات الكاملة، وبناء وتشغيل الخادم المبني). لم يجرِ اتصال تقني بحساب Hostinger أو نشر إليه؛ رقم patch وإعدادات المضيف لم تُفحص مستقلاً. ما زال يلزم تأكيد دعم الخطة لتشغيل Node.js 22/Fastify كعملية طويلة العمر ومساحة كتابة دائمة خارج مجلد الإصدار.

## ما تم تحضيره والتحقق منه

- خادم Node.js مبني (`dist/src/server/main.js`) يخدم الواجهة الثابتة و`/health`، ويرتبط على `0.0.0.0` ويستخدم منفذ `PORT`.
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

1. راجع commit/hash و`package-lock.json`، أنشئ backup لقاعدة الاختبار الفارغة قبل أي DDL؛ لا تستخدم قاعدة production أو نسخة موقع قائم.
2. ثبّت Node 22، ثم `npm ci` و`npm run typecheck` و`npm test` و`npm run build` في pipeline/بيئة التجربة.
3. تأكد أن artifact يتضمن `dist/` و`package.json` و`package-lock.json` ومجلد `drizzle/mysql/` كاملاً (migration SQL وmeta). اربط `MYSQL_DATABASE_URL` بقاعدة التجربة الجديدة، ثم نفّذ **مرة وبشكل صريح** `npm run db:mysql:migrate:built` من جذر الإصدار. لا تستخدم أي SQL من `drizzle/0000...`؛ المجلد الوحيد النشط هو `drizzle/mysql/`.
4. شغّل `node dist/src/server/main.js` مع `PORT` الخاص بالمضيف. تحقق من `/health`، الصفحة `/`، ملفات Vite، deep links، تسجيل الدخول، الصلاحيات، HTTPS cookie، وحفظ/عرض/حذف صورة اختبار.
5. ارفع صورة اختبار ثم أوقف وأعد تشغيل التطبيق/أعد نشر artifact دون حذف مسار الوسائط. تحقق من استمرار الصورة ورابطها. كرر نفس تحقق DB بعد restart. سجّل engine/version ونتيجة الاختبار خارج الأسرار.
6. لا تنقل بيانات PostgreSQL ولا توجه هذا الإصدار إلى قاعدة قائمة. أوقف التجربة واحذف قاعدة/ملفات الاختبار وفق سياسة المالك إذا لم تعتمد.

## التراجع والقيود

- هذه المهمة لا تتصل بـHostinger، ولا تنفذ deploy/DDL خارجه، ولا تلمس `marketplace.carpetbazar.org` أو موقعاً موجوداً.
- المرجع السابق PostgreSQL محفوظ في Git وتاريخ migrations؛ لا توجّه binaries MySQL إلى قاعدة PostgreSQL أو العكس. هذا التحويل لا يتضمن نقل بيانات بين المحركات.
- لا تعلن “جاهزية Hostinger مؤكدة” حتى تُعرف خصائص الخطة الفعلية ويجتاز اختبار staging معزول على المضيف. ناتج CI يثبت صور MariaDB 10.5 و10.11 على GitHub-hosted runners؛ لا يثبت patch أو إعدادات الحساب الفعلية.
- يبقى Draft PR #2 مفتوحاً للمراجعة، ولا دمج إلى `main` أو بدء M04 ضمن هذا العمل.
