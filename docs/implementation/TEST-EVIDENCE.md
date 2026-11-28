# TEST-EVIDENCE — أدلة الاختبار والفحص

**القاعدة:** كل سطر = أمر + بيئة + نتيجة + وقت/Commit. بلا أسرار ولا بيانات مستخدمين (وثيقة 25 §11). تسميات النتائج: `implemented_verified` · `implemented_unverified` · `blocked_environment` · `blocked_external` · `not_implemented` · `deferred_out_of_scope` (§10).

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

> اختبارات وحدة/تكامل/API/E2E تُسجَّل هنا عند تنفيذها لكل مرحلة مع الـCommit المُختبَر.
