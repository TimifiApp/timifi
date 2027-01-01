# وب‌سایت تیمیفی

## انتشار

- محتوای `public/` را در یک پوشهٔ نسخه‌دار زیر `/var/www/timifi/home` قرار بده و پیوند `current` را به آن تغییر بده. برای بازگشت، پیوند را به نسخهٔ قبل برگردان.
- فایل `home.conf` در مسیر `/etc/nginx/snippets/timifi-home.conf` و فایل `../infrastructure/personal/personal-location.conf` در `/etc/nginx/snippets/timifi-personal.conf` قرار می‌گیرند. تنظیمات میزبان‌ها در [nginx.conf](../infrastructure/nginx.conf) آمده‌اند. قبل از بارگذاری دوباره، `nginx -t` را اجرا کن.
- سرویس `timifi-orders.service` از Node 24 و حساب سیستمی `timifi_orders` با گروه `www-data` استفاده می‌کند. فایل `requests.mjs` در `/usr/local/lib/timifi` قرار می‌گیرد. سرویس به یک سوکت یونیکس گوش می‌دهد.

## درخواست‌های سازمانی

فرم سازمانی با ثبت یک درخواست کد پیگیری برمی‌گرداند. ثبت دوبارهٔ همان اطلاعات تا ۲۴ ساعت همان کد را نشان می‌دهد. اطلاعات تماس در `/var/lib/timifi-orders/orders.sqlite` هستند. درگاه عمومی برای فهرست، ارسال ایمیل یا پیامک فعال نیست. فایل سفارش‌ها و پایگاه شخصی خارج از پشتیبان دو محیط فروشگاهی هستند.

برای دیدن هزار درخواست اخیر از نشست مدیر روی سرور این دستور را اجرا کن. خروجی شامل اطلاعات تماس است و نباید در مخزن یا گزارش عمومی قرار بگیرد.

```bash
runuser -u timifi_orders -- /opt/timifi/node/bin/node /usr/local/lib/timifi/requests.mjs list
```

## نسخهٔ مستقل سازمان

نشان‌های محصولات در [پوشهٔ برند](public/brand/) هستند. برای ساخت اپ سازمانی، در `mobile/customer/` یک `mark.png` با پس‌زمینهٔ شفاف، آیکن مربعی `icon.png` و یک فایل `brand.json` با سه کلید عمومی قرار بده. نام و لوگو در خروجی اپ دیده می‌شوند. نمونهٔ ساختگی زیر فقط قالب را نشان می‌دهد.

```json
{"name":"دستیار نمونه","color":"#214764","id":"ir.example.assistant"}
```

متغیر `TIMIFI_WHITE_LABEL=1` و آدرس سرویس همان مشتری را در `EXPO_PUBLIC_API_URL` تنظیم کن. این ساخت با نسخهٔ شخصی قابل ترکیب نیست. حساب و پروفایل ابزارها را جداگانه روی سرور همان سازمان تنظیم کن. این پوشه در گیت ثبت نمی‌شود و باید هنگام ساخت موجود باشد.

## Downloads

The two localized download pages read the live Android manifest. Add a details entry with the new version code and release notes to both download/index.html files on each release. The archive is informational. The QR opens the download page. Run browser/download.test.mjs with TIMIFI_TEST_SITE=1 and TIMIFI_CHROME set to the browser executable.
