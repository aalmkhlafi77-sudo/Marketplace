# START HERE — حالة تسليم MySQL/MariaDB

المهمة النشطة هي تنفيذ DB02–DB08 لتحويل طبقة بيانات Marketplace إلى MySQL/MariaDB وتهيئة نشر تجريبي آمن دون الوصول إلى Hostinger. المرجع التنفيذي الحالي: [`docs/implementation/DB-MIGRATION-STATUS.md`](docs/implementation/DB-MIGRATION-STATUS.md)، مع [`HOSTINGER-DEPLOYMENT.md`](docs/implementation/HOSTINGER-DEPLOYMENT.md) للتشغيل التجريبي.

- الفرع النشط فقط: `arena/c0d47223-marketplace`؛ لا تبدّله أو تنشئ فرعاً آخر.
- Node.js 22 وTypeScript وFastify وReact/Vite وDrizzle MySQL و`mysql2`.
- الاختبارات الكاملة تعمل في GitHub Actions ضد MariaDB 10.11؛ Arena لا يتطلب خدمة DB محلية.
- PostgreSQL SQL migrations تحت `drizzle/` محفوظة كسجل ترحيل تاريخي؛ التنفيذ الفعلي حصراً من `drizzle/mysql/` وبأمر صريح.
- لا تضع أسراراً في Git أو سجلات CI، ولا تتصل بقاعدة Hostinger أو تنشر عليها من هذه المهمة.
- لا تدمج إلى `main` ولا تبدأ M04؛ يبقى Draft PR #2 مفتوحاً حتى اكتمال التحويل ومراجعة المستخدم.

تشغيل محلي: `npm ci`, ضبط `MYSQL_DATABASE_URL` لقاعدة محلية/معزولة، `npm run db:mysql:migrate`, ثم `npm run dev`. لا تشغّل demo تلقائياً ولا يوجد مدير ثابت؛ تأسيس المالك يتم بإجراء محمي وببيانات سرية يختارها المشغل.
