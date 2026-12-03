# Marketplace

سوق متعدد البائعين بواجهة عربية RTL، مبني على Node.js 22 وTypeScript وFastify وReact/Vite وDrizzle ORM. محرك التطبيق الحالي MySQL/MariaDB عبر `mysql2`؛ PostgreSQL migrations تحت `drizzle/` سجل تاريخي فقط ولا تستخدمها للتشغيل.

## المتطلبات

- Node.js 22.x وnpm.
- خادم MySQL أو MariaDB متوافق ومخصص للتطوير؛ CI يشغل مجموعة التوافق الكاملة على MariaDB 10.5 و10.11 و11.8.
- قاعدة بيانات اختبار منفصلة تماماً عن التطوير والبيانات الحقيقية. الاختبارات تمسح جداولها.

## التشغيل المحلي

```sh
npm ci
cp .env.example .env
# عدّل MYSQL_DATABASE_URL إلى قاعدة MySQL/MariaDB محلية مخصصة
npm run db:mysql:migrate
npm run dev
```

لا يطبق التطبيق migrations تلقائياً عند الإقلاع، ولا ينشئ بيانات demo أو مديراً افتراضياً. `npm run seed:demo` اختياري للتطوير فقط، ويتطلب إعداداً صريحاً؛ لا تشغله على بيانات حقيقية. أنشئ مالك المنصة عبر إعداد المالك المحمي في `/setup`، واحفظ بيانات الدخول خارج المستودع.

## أوامر DB والبناء

- `npm run db:mysql:generate` — توليد SQL على مخطط MySQL؛ راجع التغييرات قبل اعتمادها.
- `npm run db:mysql:migrate` أو `npm run migrate` — تطبيق migrations من `drizzle/mysql/` على `MYSQL_DATABASE_URL` الصريح.
- `npm run db:mysql:check` — فحص محرك InnoDB وUTF-8 والعلاقات.
- `npm test` — مجموعة وحدات وتكامل على MariaDB حقيقية؛ تتطلب `MYSQL_DATABASE_URL` لقاعدة اختبار معزولة.
- `npm run typecheck`، `npm run build`، `npm start` — فحص TypeScript، بناء الواجهة وخادم JavaScript، وتشغيل `server.js` في جذر المستودع.
- `npm install` و`npm ci` يشغّلان `postinstall` للبناء مرة بعد تثبيت الاعتماديات، حتى في `NODE_ENV=production`؛ يلزم وجود `dist/src/server/main.js` و`web/dist/index.html`. لا تنفّذ خطوة postinstall أي migrations. بناء الخادم لا يتكرر عند كل تشغيل.

GitHub Actions يشغل مصفوفة MariaDB 10.5 و10.11 و11.8، ويتأكد أن install lifecycle لا يلمس قاعدة فارغة، ثم يطبق migrations صراحةً ويعيدها في كل إصدار ويشغل الاختبارات الكاملة والبناء. كما يحاكي `NODE_ENV=production npm install` من artifacts نظيفة ثم يختبر `node server.js` و`/health` و`/api/brands` وSPA والوسائط من `UPLOAD_ROOT`.

توثق [حزمة تكامل M08](docs/implementation/m08-integration/09-FINAL-INTEGRATION-REPORT.md) الاشتراكات ووثائق التحقق وسجل التحصيل اليدوي. عند تقييم نشر M08، راجع [خطة الترحيل والتراجع](docs/implementation/m08-integration/07-HOSTINGER-DEPLOYMENT-PLAN.md) و[السياسات المعلقة](docs/implementation/m08-integration/08-PENDING-BUSINESS-POLICIES.md) قبل تطبيق 0008 على بيئة حقيقية.

## إعداد الإنتاج (قالب؛ لا يحتوي أسراراً)

```dotenv
NODE_ENV=production
MYSQL_DATABASE_URL=<secret supplied privately by the database host>
PORT=<port supplied by the host>
UPLOAD_ROOT=<durable writable directory outside the release directory>
SESSION_TTL_DAYS=14
SESSION_COOKIE_SAME_SITE=lax
SESSION_COOKIE_SECURE=true
SESSION_COOKIE_PARTITIONED=false
SESSION_DIAGNOSTICS=false
```

لا تحفظ عنوان القاعدة أو كلمة مرورها في Git أو سجلات CI أو ملفات build عامة. طبّق migration بأمر منفصل بعد مراجعة نسخة احتياطية، ثم شغّل الخادم المبني. مجلد `UPLOAD_ROOT` يجب أن يبقى موجوداً وقابلاً للكتابة بعد إعادة إصدار التطبيق؛ storage داخل مجلد release المؤقت غير مقبول.

## حدود التحقق والنشر التجريبي

- تم التحقق فعلياً في CI على MariaDB 10.5 و10.11. هذا لا يثبت تكافؤهما مع جميع إصدارات MySQL، ولا يثبت patch أو إعدادات قاعدة Hostinger الفعلية؛ لا تفترض تطابقاً يتجاوز إصدارَي المصفوفة.
- لم يتم الاتصال بـHostinger أو بقاعدة إنتاج، ولم ينشر هذا المستودع. دليل الإعداد التجريبي الآمن في [`docs/implementation/HOSTINGER-DEPLOYMENT.md`](docs/implementation/HOSTINGER-DEPLOYMENT.md).
- يوجد smoke test محلي في CI لخادم JavaScript المبني. اختبار التشغيل على استضافة Hostinger الحقيقية وفحص استمرار مجلد الوسائط بعد إعادة تشغيل/إصدار هناك يظلان خطوة قبول منفصلة.
- لا تبدأ M04 ضمن هذا التحويل. حالة DB02–DB08 والأدلة وحدود الجاهزية في [`docs/implementation/DB-MIGRATION-STATUS.md`](docs/implementation/DB-MIGRATION-STATUS.md).
