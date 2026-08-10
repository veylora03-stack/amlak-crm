# گزارش کامل تغییرات — ۲۰۲۶/۰۸/۱۰

## 📌 خلاصه

در این جلسه چند دسته کار انجام شد:

1. **رفع شکست کامل تستهای vitest** روی این ویندوز — هر ۱۷ سوت با `Cannot find module '/test/setup.tsx'` از کار میافتادند (ریشه: مسیر نسبی setupFiles با مسیر غیر-ASCII + چک `~` در vite برای ویندوز).
2. **بررسی سیستماتیک کد CRM و رفع باگها** — ۳ باگ رانتایم (کرش قیف فروش، کامنت نمایشدادهشده در پروفایل مشتری، خطای TDZ در تقویم شمسی)، یک باگ 500 با ورودی نامعتبر pagination، و پاکسازی کامل lint (۳۰ خطا + ۷ هشدار ARIA → ۰).
3. **تست واحد برای هر سه فیکس** (۱۶ تست جدید — مجموع ۳۶۳ تست پاس).
4. **تست E2E با Playwright برای داشبورد فروش و قیف فروش** — ۴ تست (دسکتاپ + موبایل) که سناریوی دقیق کرش قبلی را پوشش میدهند.
5. **انتشار سورس تمیز در گیتهاب** — کامیت واحد `50ff034` جایگزین ریپوی zip-only شد (فایلهای حساس خارج از کامیت).

**نتیجه نهایی:** `vitest` ۳۶۳/۳۶۳، `eslint` ۰ خطا، `tsc` بدون خطا، Playwright e2e ۶/۶ پاس (علیه build پروداکشن).

---

## ✅ فایلهای تغییر داده شده

### ۱. `vitest.config.ts` — رفع شکست کامل تستها 🐛 (در کامیت اولیه گیتهاب)

**مشکل:** همهی ۱۷ فایل تست با خطای زیر fail میشدند و عملاً ۰ تست اجرا میشد:
```
Cannot find module '/test/setup.tsx'
```

**ریشهی دو لایه:**
1. `setupFiles` با `new URL('./test/setup.tsx', import.meta.url).pathname` روی ویندوز مسیر خراب `/D:/املاک/…` میساخت → جایگزین با `fileURLToPath(...)` شد که مسیر واقعی `D:\…` را تولید میکند.
2. **مقصر اصلی:** vite روی ویندوز هر فایلی که مسیرش شامل `~` باشد را رد میکند (فرض میکند اسم کوتاه 8.3 مثل `PROGRA~1` است). پوشهی ورکاسپیس Freebuff به `…workspace-ddbb8251-…~` ختم میشود → vite همهی ماژولها را با «Failed to load url … Does the file exist?» رد میکرد.

**فیکس:**
```ts
import { fileURLToPath } from 'node:url';
// ...
setupFiles: [fileURLToPath(new URL('./test/setup.tsx', import.meta.url))],
// ...
server: {
  fs: { strict: false },   // رد شدن از چک ~ (فقط برای تست)
},
```

**تأیید:** `npx vitest run` → ۱۷ فایل، ۳۴۷ تست، همه پاس. پچهای آزمایشی قبلی در `node_modules` (لاگهای DBGIMPORT و فیکس `/@id/`) برگردانده شدند و با تأیید مشخص شد **هیچ پچ node_modules لازم نیست** — کل فیکس در کانفیگ است. فایل منسوخ `vitest.tmp.config.ts` حذف شد.

> این تغییر بههمراه فیکس نمودارهای `src/components/crm/reports.tsx` (هماهنگ با پاسخ `/api/dashboard`) در کامیت اولیهی گیتهاب قرار گرفت.

---

### ۲. انتشار سورس در گیتهاب — کامیت `50ff034`

| مورد | توضیح |
|------|-------|
| ریپو | `github.com/veylora03-stack/amlak-crm` (قبلاً فقط `CRM-v1.1-source-code.zip` داشت) |
| روش | یک کامیت تمیز واحد از ایندکس (شاخهی orphan) + `force-with-lease` جایگزین `main` |
| محتوا | ۳۷۵ فایل / ۱۰۳٬۹۰۹ خط — سورس واقعی |
| حذف از تاریخچه | کامیتهای محلی UUID که شامل `.env` و `db/custom.db` بودند دور ریخته شدند |
| خارج از کامیت | `.env`، `db/custom.db*`، `backups/`، `cookies.txt`، `*.pid`، `tool-results/`، `public/uploads/`، `upload/` |
| امن | `.env.example` (فقط placeholder)، `test/setup.tsx`، `templates/*.csv` (نمونهی ساختگی) |

اسکن امنیتی کامل قبل از push انجام شد (درخت HEAD، بزرگترین فایلها، محتوای CSVها) — هیچ دادهی واقعی مشتری یا کلیدی در کامیت نیست.

---

### ۳. باگهای رانتایم CRM 🐛

#### ۳.۱ `src/features/dashboard/components/SalesFunnelChart.tsx` — کرش «Rendered more hooks» 🚨
**مشکل:** دو `useMemo` بعد از `return` های شرطی (loading/funnel) صدا زده میشدند — نقض Rules of Hooks. هنگام تغییر `loading → loaded` (۰ hook → ۲ hook) خطای «Rendered more hooks than during the previous render» میداد و کل داشبورد کرش میکرد.

**فیکس:** هر دو `useMemo` به بالای کامپوننت (قبل از return ها) منتقل شدند.

#### ۳.۲ `src/components/crm/customer-profile.tsx` — کامنت در UI + badge منبع خالی 🐛
- سه خط `// @ts-expect-error` داخل JSX بودند و بهصورت **متن واقعی** در بخش «روش اولین ارتباط» پروفایل مشتری رندر میشدند → حذف شدند.
- badge منبع مشتری، `CUSTOMER_SOURCE_MAP` را با **آبجکت** (بهجای مقدار enum) ایندکس میکرد و همیشه خالی بود → اصلاح شد (حالا «دیوار»، «معرفی» و… نمایش داده میشود).

#### ۳.۳ `src/components/crm/jalali-date-picker.tsx` — خطای TDZ در تقویم شمسی 🐛
**مشکل:** `handleDragStart` به `handleDragMove`/`handleDragEnd` که **بعداً** تعریف میشدند ارجاع میداد (Temporal Dead Zone).

**فیکس:** بازنویسی با ترتیب درست + الگوی ref استاندارد برای self-reference، بهگونهای که re-render وسط درگ listener ها را جدا نکند.

#### ۳.۴ `src/lib/api-helpers.ts` — خطای 500 با ورودی نامعتبر pagination 🐛
**مشکل:** `parseInt("abc")` → `NaN` → `skip`/`take` نان → کرش Prisma با 500.

**فیکس:** helper `safeParseInt` — ورودی نامعتبر به مقدار پیشفرض برمیگردد (و ترکیب پارامتر معتبر+نامعتبر هم فقط مقدار خراب را fallback میکند).

---

### ۴. پاکسازی lint — از ۳۰ خطا و ۷ هشدار به ۰ ✅

| فایل | تغییر |
|------|-------|
| `src/lib/cache.ts` | نوع `{}` → `object` |
| `src/components/crm/theme-toggle.tsx` | disable موجه برای الگوی استاندارد hydration |
| `src/features/dashboard/hooks/use-sales-dashboard.ts` | disable موجه برای fetch-on-mount |
| `src/features/deals/components/DealsPage.tsx` | disable موجه برای fetch-on-mount |
| `src/lib/sentry.ts` | disable موجه برای require پویای عمدی |
| `eslint.config.mjs` | اسکریپتهای Node (`scripts/**`) از lint خارج شدند |
| `src/features/deals/components/DealDetailPage.tsx` | حذف دیِرکتیو `eslint-disable` استفادهنشده |
| `src/features/pipeline/components/PipelineBoard.tsx` | حذف دیِرکتیو `eslint-disable` استفادهنشده |

**رفع هشدارهای jsx-a11y (`role=option` بدون `aria-selected`)** — ۷ هشدار در ۵ فرم جستوجوی مشتری/مستاجر/درخواست/قرارداد: به هر option مقدار `aria-selected={false}` اضافه شد (در لحظهی رندر هیچ آیتمی انتخاب نشده است):

| فایل | تعداد |
|------|-------|
| `src/components/crm/forms/contact-log-form.tsx` | ۱ |
| `src/components/crm/forms/contract-form.tsx` | ۲ |
| `src/components/crm/forms/followup-form.tsx` | ۲ |
| `src/components/crm/forms/rental-property-form.tsx` | ۱ |
| `src/components/crm/forms/requirement-form.tsx` | ۱ |

> ⚠️ این خطاها build را میشکستند (چون lint بخشی از CI-style چکهاست) — نه فقط هشدار.

---

### ۵. تستهای واحد برای فیکسهای امروز (۱۶ تست جدید)

| فایل | تستها | پوشش |
|------|-------|------|
| `src/lib/__tests__/api-helpers.test.ts` | ۸ | pagination با ورودی نامعتبر (`page=abc`) → fallback به پیشفرض؛ clamp ها؛ ترکیب معتبر+نامعتبر |
| `src/features/dashboard/__tests__/SalesFunnelChart.test.tsx` | ۴+ | انتقالهای `loading → loaded`، `loaded → loading`، `data → null → data` — همه `not.toThrow()` |
| `src/components/crm/__tests__/customer-profile.test.tsx` | ۴ | عدم رندر کامنت در پروفایل + badge منبع «دیوار» |

`@/lib/db` در تست pagination mock شد تا PrismaClient واقعی ساخته نشود.

---

### ۶. تست E2E با Playwright — داشبورد فروش و قیف فروش 🎭

#### ۶.۱ `tests/e2e/sales-dashboard.spec.ts` — **ایجاد**
۲ تست × ۲ پروژه (desktop-chrome + mobile-chrome) = **۴ تست پاس**:
1. **انتقال loading → loaded بدون کرش** — سناریوی دقیق باگ قبلی: لاگین → ورود به داشبورد فروش → قیف باید بعد از لود ظاهر شود، هر ۷ مرحله (جدید، تماسگرفته، واجد شرایط، بازدید برنامهریزی شده، مذاکره، تبدیل شده، از دست رفته) رندر شوند، KPI ها نمایش داده شوند و **هیچ page error** ثبت نشود.
2. **دکمهی refresh** — چرخهی دوبارهی loading → loaded و رندر سالم قیف.

#### ۶.۲ `prisma/seed-e2e.ts` — فیکس باگ واقعی seed 🐛
اسکیمای Prisma پیشفرض `mustChangePassword @default(true)` دارد ولی seed کاربران تستی را بدون آن میساخت → اولین لاگین همیشه به صفحهی «تغییر رمز عبور» میافتاد (و کل اپ جایگزین میشد). به هر ۴ کاربر (`admin@crm.ir` و…) `mustChangePassword: false` اضافه شد.

#### ۶.۳ `playwright.config.ts` — قابلاجرا شدن روی این ماشین
| تغییر | دلیل |
|-------|------|
| webServer با `node` بهجای `bun` | bun روی این سیستم نصب نیست (server.js پلین Node است) |
| `channel: 'chrome'` | دانلود کرومیوم توسط شبکه blocked بود؛ از کروم نصبشدهی سیستم استفاده میشود |
| `PORT: '3000'` پین شد | محیط شِل `PORT=62745` داشت و سرور روی پورت اشتباه بالا میآمد |
| `DATABASE_URL` → مسیر مطلق `db/e2e-test.db` | Prisma در standalone مسیر نسبی را نسبت به schema-dir باندلشده resolve میکند، نه CWD |

#### ۶.۴ زیرساخت تست (عملیات)
- **DB تستی جداگانه** `db/e2e-test.db` — چون `seed-e2e` همهی جدولها را پاک میکند، روی DB واقعی ریسک داشت. ساخته شد با `prisma db push` + seed (migrations موجود روی DB تازه fail میشدند: «index User_email_idx already exists» — مثل همان نکتهی گزارش ۷ مرداد).
- **build production نوسازی شد** — build قبلی (۷ آگوست) پیش از فیکس قیف بود.
- `.gitignore`: آرتیفکتهای گزارش e2e (`/tests/e2e-report/`, `/tests/e2e-results.json`) اضافه شدند.

### ۷. اجرای پروژه و تست تکبهتک قسمتها — باگهای جدید پیدا و رفع شد 🚨

پروژه با dev server (روی DB تستی `e2e-test.db`) بالا آمد و همهی ماژولها، دیالوگها و API ها تست شدند. چهار باگ واقعی جدید پیدا و رفع شد:

#### ۷.۱ `src/app/api/contracts/deadlines/route.ts` — 500 در سررسید قراردادها 🐛
**مشکل:** `endDate: { not: null, lte: futureDate }` — Prisma 6 این ترکیب را رد میکند («Argument `not` must not be null.») و کل صفحهی سررسید قراردادها 500 میداد.
**فیکس:** `endDate: { lte: futureDate }` (فیلد در schema اجباری است، پس `not: null` زائد بود).

#### ۷.۲ Quick-Add: «ایجاد لید» و «ایجاد قرارداد فروش» هیچ کاری نمیکردند 🐛
**مشکل:** منوی افزودن سریع `setActiveDialog('add-lead'/'add-deal')` را صدا میزد ولی **هیچ دیالوگی** این شناسهها را مصرف نمیکرد (دیالوگهای سراسری فقط add-rental/sale/customer/requirement/contract را دارند).
**فیکس:** `LeadsPage` و `DealsPage` حالا به `activeDialog` از store واکنش نشان میدهند — وقتی برابر `add-lead`/`add-deal` باشد، فرم ساخت را باز و رویداد را مصرف میکنند.

#### ۷.۳ `src/app/api/settings/route.ts` — 500 در ذخیرهی تنظیمات 🐛
**مشکل:** فرم آرایهای `$transaction([...])` با wrapper سریالسازی نوشتنها در `src/lib/db.ts` ناسازگار است — متدهای wrapped شده Promise عادی (فوراً اجراشونده) برمیگردانند ولی Prisma در فرم آرایهای PrismaPromise های lazy میخواهد («All elements of the array need to be Prisma Client promises»). نتیجه: ذخیرهی هر تنظیمی 500.
**فیکس:** تبدیل به فرم interactive (`$transaction(async (tx) => {...})`) + هشدار در `db.ts` که فقط از فرم interactive استفاده شود.

#### ۷.۴ favicon گمشده — خطای 404 در کنسول 🐛
`/favicon.ico` و `/apple-touch-icon.png` 404 میدادند. `src/app/icon.svg` (هگزاگون ایندیگو هماهنگ با لوگوی اپ) اضافه شد — Next آن را بهصورت خودکار بهعنوان icon سرو میکند.

#### ۷.۵ `tests/e2e/module-smoke.spec.ts` — **ایجاد** 🎭
تست دود که در همهی ۲۴ ماژول منو قدم میزند و هر ۷ دیالوگ quick-add را باز میکند (دسکتاپ) و برای هر ماژول page error، console error و درخواست API ناموفق جمع میکند — دسکتاپ + موبایل (روی موبایل quick-add چون در هدر دسکتاپی است skip میشود).

#### ۷.۶ `next.config.ts` — رفع بلاک شدن dev resources برای کلاینتهای cross-origin 🐛
**مشکل:** Next.js 16 بهصورت پیشفرض درخواستهای cross-origin به منابع dev (`/_next/webpack-hmr`، فونتها) را مسدود میکند — وبویوی پیشنمایش (و هر کلاینت پروکسیشده) بدون این منابع، SPA هرگز hydrate نمیشد (صفحه فقط اسکلتون SSR نشان میداد).
**فیکس:** `allowedDevOrigins: ["localhost", "127.0.0.1"]` در `next.config.ts` (فقط dev).

**تأیید نهایی با پیشنمایش زنده:** هر ۲۴ ماژول منو (داشبورد، داشبورد فروش با قیف، لیدها، پایپلاین با کانبان ۸ معامله، معاملات، وظایف، فعالیتها، املاک اجاره/فروش، مشتریان/دیوار/داخلی، درخواستها، پیشنهادهای ملک، قراردادها، سررسید، پیگیریها، مناطق، گزارشها، خروجیها، کاربران، تنظیمات، بایگانی، لاگ فعالیتها) رندر شدند + یک جریان واقعی end-to-end (ساخت لید از UI → `POST /api/leads 201` → دیدهشدن در DB) + ۰ خطای کنسول.

**تأیید API (CRUD مستقیم با curl روی DB تستی):** login، regions، customers (POST/GET/PUT/DELETE)، leads (POST/status/DELETE)، properties (POST/GET/DELETE)، tasks (POST/complete/DELETE)، settings (PUT + restore)، notifications، search، audit-logs، users، dashboard، sales-dashboard، excel export (فایل xlsx معتبر)، backups (VACUUM INTO + DELETE) — همه 200/201. موارد 400 اولیه همگی خطای payload تست بودند (dedupe تلفن/نام، نام فیلدها)، نه باگ؛ Persian خام در URL هم 400 استاندارد llhttp است (مرورگرها encode میکنند).

---

## 🧪 تستهای انجام شده

| بررسی | نتیجه |
|-------|-------|
| `npx vitest run` | ✅ ۱۹ فایل / ۳۶۳ تست (قبلاً ۳۴۷) |
| `npx eslint .` | ✅ ۰ خطا و ۰ هشدار |
| `npx tsc --noEmit` | ✅ بدون خطا |
| `npx playwright test` (e2e اصلی) | ✅ ۴/۴ (desktop + mobile) |
| `npx playwright test` (module-smoke) | ✅ ۲/۲ — ۲۴ ماژول + ۷ دیالوگ، بدون خطا |
| `npx playwright test` (علیه build پروداکشن، پس از فیکس `E2E_TEST`) | ✅ ۶/۶ — sales-dashboard + module-smoke، دسکتاپ و موبایل |
| `GET /api/auth` + `/api/sales-dashboard` (curl) | ✅ 200 — login موفق، `mustChangePassword: false`، دادهی کامل funnel |

---

## ⚠️ نکات مهم

1. **`seed-e2e` همهی جدولها را پاک میکند** — فقط روی `db/e2e-test.db` اجرا شود، نه `custom.db` واقعی:
   ```bash
   DATABASE_URL=file:../db/e2e-test.db node prisma/seed-e2e.ts
   ```
2. **پوشهی `/db/` کاملاً gitignored است** — `e2e-test.db` هم شامل آن است؛ هیچ DB ای (واقعی یا تستی) به گیتهاب نمیرود.
3. **مigrations روی DB تازه fail میشوند** («index User_email_idx already exists») — برای ساخت DB تستی از `prisma db push` استفاده شد، نه `migrate deploy`.
4. **سرور تست e2e با node اجرا میشود** (بندل standalone پلین Node است) — bun لازم نیست.
5. **تغییرات کامیتشده:** فیکس vitest و `reports.tsx` داخل کامیت `50ff034` هستند؛ بقیهی فایلهای این گزارش در working tree هستند و هنوز commit نشدهاند.

---

## 🗂 فهرست نهایی فایلهای تغییر داده شده

```
vitest.config.ts                          (فیکس تستها — در کامیت 50ff034)
src/components/crm/reports.tsx            (فیکس نمودار گزارشها — در کامیت 50ff034)
src/features/dashboard/components/SalesFunnelChart.tsx  (کرش hooks)
src/components/crm/customer-profile.tsx   (کامنت در UI + badge منبع)
src/components/crm/jalali-date-picker.tsx (خطای TDZ + الگوی ref)
src/lib/api-helpers.ts                    (NaN-guard در pagination)
src/lib/cache.ts                          (نوع {} → object)
src/components/crm/theme-toggle.tsx       (disable موجه)
src/features/dashboard/hooks/use-sales-dashboard.ts (disable موجه + حذف کامنت unused)
src/features/deals/components/DealsPage.tsx         (disable موجه)
src/features/deals/components/DealDetailPage.tsx    (حذف disable استفادهنشده)
src/features/pipeline/components/PipelineBoard.tsx  (حذف disable استفادهنشده)
src/components/crm/forms/contact-log-form.tsx       (aria-selected روی option)
src/components/crm/forms/contract-form.tsx          (aria-selected روی option ×۲)
src/components/crm/forms/followup-form.tsx          (aria-selected روی option ×۲)
src/components/crm/forms/rental-property-form.tsx   (aria-selected روی option)
src/components/crm/forms/requirement-form.tsx       (aria-selected روی option)
src/lib/sentry.ts                         (disable موجه require)
eslint.config.mjs                         (خروج scripts/** از lint)
src/lib/__tests__/api-helpers.test.ts     (ایجاد — ۸ تست)
src/features/dashboard/__tests__/SalesFunnelChart.test.tsx (۴ تست جدید)
src/components/crm/__tests__/customer-profile.test.tsx    (ایجاد — ۴ تست)
tests/e2e/sales-dashboard.spec.ts         (ایجاد — ۴ تست e2e)
prisma/seed-e2e.ts                        (mustChangePassword: false)
playwright.config.ts                      (node + chrome + PORT + DB تستی)
.gitignore                                (آرتیفکتهای e2e)
src/app/api/contracts/deadlines/route.ts   (فیکس 500 — not: null)
src/features/leads/components/LeadsPage.tsx        (Quick-Add باز شدن فرم)
src/features/deals/components/DealsPage.tsx        (Quick-Add باز شدن فرم)
src/app/api/settings/route.ts                      (فیکس 500 — $transaction interactive)
src/lib/db.ts                                      (هشدار: فقط فرم interactive)
src/app/icon.svg                                   (ایجاد — favicon)
tests/e2e/module-smoke.spec.ts                     (ایجاد — قدم زدن در همهی ماژولها)
docs/CHANGES_REPORT_2026-08-10.md         (این گزارش)
next.config.ts                              (allowedDevOrigins برای پریویو)
src/proxy.ts                                (فیکس E2E_TEST در پروداکشن)
.github/workflows/ci.yml                    (ایجاد — CI کامل)
db/.gitkeep                                 (ایجاد — حفظ پوشه‌ی db در git)
playwright.config.ts                        (channel: chrome در لوکال، chromium در CI)
```
