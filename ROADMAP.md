<div dir="rtl">

# نقشهٔ راه

[English](#roadmap)

ترتیب قطعی نیست. اگر می‌خواهی یکی را برداری، یک Issue باز کن تا دو نفر روی یک کار نروند. روش کار در [راهنمای مشارکت](CONTRIBUTING.md) است.

## شروع آسان

- **رقم‌های فارسی در پیام اقدام:** بعد از رزرو در نمونهٔ درمانگاه، پیام کاربر «رزرو نوبت · 124» است و باید «۱۲۴» باشد. شروع از `label` در `server/agent.ts` و پیام در `mobile/App.tsx`.
- **وضعیت انتخاب برای صفحه‌خوان در وب:** گزینه‌های `Choice` در `mobile/SettingsUI.tsx` در خروجی وب `aria-checked` ندارند.
- **سازمان نمونهٔ تازه:** فقط با داده در `server/examples/` و `server/settings.example.json`، مثلاً آموزشگاه یا کتابخانه. اگر به تغییر کد نیاز شد، همان کمبود را گزارش کن.
- **ترجمهٔ راهنماها:** `docs/setup.md` و `docs/self-hosting.md` به انگلیسی.

## کارهای بزرگ‌تر

- فرم ساخت میان‌بر، فهرست و اقدام در پنل مدیریت، به‌جای ویرایش JSON.
- ورود مستقل و امن برای پنل مدیریت تا روی سرور هم قابل استفاده باشد.
- رابط چندزبانه و چپ‌به‌راست.
- صف ارسال برای پیام صوتی هنگام قطع اینترنت.
- دستیار اندروید: پنجرهٔ کوچک روی برنامهٔ فعلی و دیدن صفحه با اجازهٔ کاربر.
- راه‌اندازی ساده‌تر نسخهٔ شخصی با مدل‌های سازگار با Chat Completions.

</div>

# Roadmap

The order is not fixed. Open an issue before you take one, so two people do not do the same work. See [CONTRIBUTING.md](CONTRIBUTING.md).

Good first tasks:

- **Persian digits in action messages.** After a booking in the clinic example the person's message reads «رزرو نوبت · 124» and should use Persian digits. Start at `label` in `server/agent.ts` and the message in `mobile/App.tsx`.
- **Selected state for screen readers on the web.** `Choice` options in `mobile/SettingsUI.tsx` have no `aria-checked` in the web output.
- **A new example organization**, with data only, in `server/examples/` and `server/settings.example.json`. If it needs a code change, report what was missing.
- **English translations** of `docs/setup.md` and `docs/self-hosting.md`.

Larger work: a panel form for shortcuts, lists and actions; a secure sign-in for the admin panel; a multilingual and left-to-right interface; queued voice messages without a connection; an Android assistant overlay that can see the screen with permission; an easier setup of the personal product with Chat Completions compatible models.
