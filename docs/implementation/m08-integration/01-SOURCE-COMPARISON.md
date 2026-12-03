# مقارنة المصدر والمستودع التشغيلي

| المرجع | الالتزام |
|---|---|
| Marketplace عند بدء التكامل، ومرجع التراجع البرمجي | `0b70caf58d04bf3c1b76c581a3ca568400510a05` |
| Marketplace UI Studio قبل M08 | `421c90d8435a7efaf2f10b43763bb5d736447a42` |
| Marketplace UI Studio بعد M08 | `f42f3a5e51acd8a216eef5189c3fbaf53c21e8e0` |

قورنت شجرة Marketplace مع قاعدة Studio أولاً. ظهرت فروق في إعدادات البيئة والحزم وملفات اتصال قاعدة البيانات ومعاينة Studio والوسائط والبيانات الوصفية. استُخدمت شجرة Marketplace أساساً لفرع `feature/m08-subscriptions-integration`، ثم قورنت نسختا Studio لحصر فرق M08. لكل ملف قرار في [سجل النقل](02-TRANSFER-MANIFEST.md).

رُوجعت وثائق `STUDIO-M08-BASELINE` و`M08-IMPLEMENTATION` و`M08-CHANGESET` و`M08-TEST-REPORT` و`M08-CODEX-HANDOFF`، وتقارير R1 وR2 وR3 وR4 والتزامن في 11.8 وتصحيحَي R6 وR6.1 وتشخيص R7. استُخدمت لفهم مخاطر نقل المعاينة، وسباق MariaDB، وسلوك 401 عند تسجيل الدخول، ولتحديد إعادة التحقق على المستودع التشغيلي.

[تشغيل CI المرجعي في Studio](https://github.com/aalmkhlafi77-sudo/Marketplace-UI-Studio/actions/runs/47147541751) سجّل على MariaDB ‏10.5.29 و10.11.20 و11.8.10 نجاح 236 اختباراً برمجياً و31 اختبار متصفح في كل إصدار، و48 جدولاً و87 مفتاحاً خارجياً و99 قيد CHECK، بالإضافة إلى فحص الحزم وخادمَي التشغيل. نتائج الفرع التشغيلي لها [تشغيل مستقل](https://github.com/aalmkhlafi77-sudo/Marketplace/actions?query=branch%3Afeature%2Fm08-subscriptions-integration).
