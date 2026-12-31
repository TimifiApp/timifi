<div dir="rtl">

# مشارکت در تیمیفی

[English](#contributing-in-english)

گزارش خطا، پیشنهاد، اصلاح متن، ترجمه و کد همه مفیدند. برای تغییر بزرگ اول یک Issue باز کن تا دربارهٔ مسیر توافق کنیم. اصلاح کوچک را مستقیم بفرست.

## شروع

پروژه را با «شروع سریع» در [README](README.md) اجرا کن. از `main` شاخه بگیر و درخواست ادغام را به `main` بفرست.

## پیش از ارسال

</div>

```bash
(cd server && npm run check && npm test)
(cd mobile && npm run check && npm test)
```

<div dir="rtl">

- همین بررسی‌ها با PostgreSQL موقت و ساخت بستهٔ Expo روی گیت‌هاب هم اجرا می‌شوند.
- برای رفتار تازه یا رفع خطا آزمون بگذار. برای تغییر ظاهر، تصویر عرض گوشی و دسکتاپ را ضمیمه کن.
- قالب کد Prettier با این گزینه‌هاست. فقط فایل‌هایی را قالب‌بندی کن که تغییر داده‌ای.

</div>

```bash
npx prettier --no-semi --single-quote --print-width 105 --write <files>
```

<div dir="rtl">

## اصول

- **مدل کار را هدایت می‌کند.** نام سایت، شغل یا مسیر ثابت را وارد کد و دستورالعمل عمومی نکن. نیاز یک سازمان باید با تنظیمات حل شود. متن کامل در [AGENTS.md](AGENTS.md) است.
- **سرور مرز اختیار است.** مجوز، جداسازی حساب‌ها، تأیید و جلوگیری از تکرار همیشه در سرور بررسی می‌شوند، حتی اگر اپ گزینه را پنهان کرده باشد.
- **رابط خلوت و فارسی است.** [زبان طراحی](mobile/DESIGN.md) را ببین.
- کلید، رمز و دادهٔ واقعی افراد را در کد، آزمون، تصویر یا Issue نگذار.
- اثر انگشت گفتگوها در `server/config.ts` را عوض نکن. تغییر آن گفتگوهای قبلی کاربران را پنهان می‌کند.

کد تولیدشده با کمک هوش مصنوعی پذیرفته می‌شود، به شرط آنکه خودت آن را خوانده و آزموده باشی و بتوانی توضیحش بدهی.

## مجوز مشارکت

با ارسال مشارکت می‌پذیری که حق ارائهٔ آن را داری و با همان مجوز پروژه، [AGPL-3.0](LICENSE)، منتشر شود. حق مؤلف کارت برای خودت می‌ماند.

</div>

# Contributing in English

Bug reports, ideas, text fixes, translations and code are all welcome. Open an issue before a large change. Small fixes can go straight to a pull request.

1. Run the project with the quick start in [README.en.md](README.en.md). Branch from `main` and target `main`.
2. Run `npm run check` and `npm test` in both `server/` and `mobile/`. Add a test for new behavior or a fixed bug, and phone and desktop screenshots for visual changes.
3. Format only the files you touched: `npx prettier --no-semi --single-quote --print-width 105 --write <files>`.

Principles:

- The model leads the work. Do not put site names, professions or fixed routes in code or general prompts. The needs of one organization belong in its settings.
- The server is the boundary. Permissions, isolation, approvals and protection against repeated actions are always enforced there, even when the app hides an option.
- The interface is Persian, right-to-left and quiet. See [mobile/DESIGN.md](mobile/DESIGN.md).
- Never include keys, passwords or real personal data in code, tests, screenshots or issues.
- Do not change the conversation fingerprint in `server/config.ts`. It would hide people's existing conversations.
- AI-assisted code is fine if you have read and tested it and can explain it.

By contributing, you confirm that you have the right to submit your work and agree to publish it under the project license, [AGPL-3.0](LICENSE). You keep your copyright.
