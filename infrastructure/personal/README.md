# تیمیفی شخصی

نسخهٔ آزمایشی تک‌کاربره در [صفحهٔ شخصی](https://timifi.ir/personal/) در دسترس است. فرایند نصب این شاخه مستقل از انتشار خودکار main است. فقط حساب owner و پروفایل personal می‌توانند از اتصال محلی Codex استفاده کنند. محیط اصلی و فروشگاه آزمایشی به آن دسترسی ندارند.

- هر درخواست متنی و حداکثر شش رفت‌وبرگشت اخیر همان گفتگو به Codex ارسال می‌شود. صدا با Nava روی سرور به متن تبدیل می‌شود. گفتگوها در PostgreSQL شخصی می‌مانند. پشتیبان زمان‌بندی‌شدهٔ دو محیط قبلی شامل پایگاه شخصی نمی‌شود.
- دسترسی این نسخه به MCP، فایل‌های پروژه، جست‌وجوی وب و اجرای فرمان از طریق چت غیرفعال است. حساب ویژهٔ timifi_codex نشست ChatGPT را روی سرور نگه می‌دارد. مصرف از سهمیهٔ Codex مالک کم می‌شود. فعال کردن این اتصال برای سایر کاربران در نظر گرفته نشده است.
- برای به‌روزرسانی وب، در mobile با متغیرهای `TIMIFI_PERSONAL_WEB=1`، `EXPO_PUBLIC_PERSONAL=1` و `EXPO_PUBLIC_API_URL=https://timifi.ir/personal` دستور `node expo.mjs export --platform web` را اجرا کن. خروجی فقط در `/var/www/timifi/personal` مستقر می‌شود. هر دو میزبان timifi.ir و staging.timifi.ir مسیر personal را به یک سرویس خصوصی وصل می‌کنند. در هر دامنه باید جداگانه وارد شوی.
- سرویس‌های API و صف از الگوهای موجود systemd با نام محیط personal استفاده می‌کنند. تنظیمات جداگانه در `/etc/timifi/personal/` قرار می‌گیرند. سوکت `/run/timifi-codex.sock` با مجوز 0600 و کاربر timifi_personal به سرویس مستقل Codex متصل است. پردازش هر درخواست با codex exec و نشست موقت انجام می‌شود.
- [محدودهٔ مناطق پشتیبانی‌شده](https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories) را پیش از استفاده بررسی کن. ورود با ChatGPT به تأیید شخصی صاحب حساب نیاز دارد. اطلاعات ورود را در مخزن، کلاینت یا متغیرهای عمومی Expo قرار نده.

## تنظیمات شخصی

- در چرخ‌دندهٔ بالای صفحه رنگ، اندازهٔ متن، رفتار Enter، طول، لحن و زبان پاسخ و استفاده از سابقهٔ گفتگو را انتخاب کن. گزینهٔ آخر ارسال شش تبادل اخیر به مدل را کنترل می‌کند. خاموش کردنش سابقه را پاک نمی‌کند.
- تنظیمات در جدول `personal_preferences` ذخیره می‌شوند. درخواست تغییر به `POST /v1/preferences` همراه شمارهٔ نسخه فرستاده می‌شود. اگر دستگاه دیگری زودتر تغییری ثبت کرده باشد، پاسخ ۴۰۹ برمی‌گردد و باید گزینه را دوباره انتخاب کنی.
- دستیار می‌تواند همین گزینه‌ها را پیشنهاد و عوض کند. تغییر معتبر به همراه گزینهٔ بازگردانی برمی‌گردد. بازگردانی فقط تا پیش از تغییر بعدی فعال است. دسترسی مدل، ابزارها و ورود با گفتگو قابل تغییر نیست.
- برای به‌روزرسانی، ابتدا صف را بررسی کن. برنامه و فایل bridge.py باید همزمان با نسخهٔ یکسان فعال شوند. قبل از بازگردانی، هر دو فایل قبلی و پیوند current را بازیابی کن. آزمون‌های npm در پوشه‌های server و mobile با `npm test` و `npm run check` اجرا می‌شوند.

## بررسی و صدور کد

در اتصال SSH مدیر این دستورات را اجرا کن. کد فقط یک بار تا ده دقیقه معتبر است. صدور کد جدید قبلی را باطل می‌کند.

```bash
systemctl is-active timifi-codex.socket timifi-api@personal timifi-worker@personal
cd /srv/timifi/personal/current
runuser -u timifi_personal -- /opt/timifi/node/bin/node --env-file=/etc/timifi/personal/service.env manage.ts pair owner
```

## قطع اتصال از سرور

برای توقف پاسخ‌گویی و خروج از حساب، پس از پایان درخواست فعال در نشست مدیر این دستورات را اجرا کن. این کار تاریخچهٔ تیمیفی را پاک نمی‌کند.

```bash
systemctl disable --now timifi-codex.socket timifi-worker@personal timifi-api@personal
cd /opt/timifi/empty
runuser -u timifi_codex -- env HOME=/var/lib/timifi-codex CODEX_HOME=/var/lib/timifi-codex/.codex /opt/timifi/codex/bin/codex logout
```
