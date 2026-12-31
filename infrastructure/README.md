# راهنمای عملیات تیمیفی

این پوشه استقرار واقعی timifi.ir را توصیف می‌کند. برای نصب نسخهٔ خودت از [راهنمای میزبانی](../docs/self-hosting.md) شروع کن.

| محیط | وب | بررسی سلامت | حساب سیستم و پایگاه PostgreSQL |
| --- | --- | --- | --- |
| آزمایشی | [staging.timifi.ir](https://staging.timifi.ir) | [همان دامنه](https://staging.timifi.ir/health) | `timifi_staging` |
| سایت و سرویس اصلی | [timifi.ir](https://timifi.ir) | [api.timifi.ir](https://api.timifi.ir/health) | `timifi_production` |
| شخصی | [ورود](https://timifi.ir/personal/) | [راهنمای سرویس](personal/README.md) | `timifi_personal` |

میزبان اصلی، [سایت معرفی و فرم درخواست](../site/README.md) را نمایش می‌دهد. سرویس سفارش‌ها پایگاه جدا دارد.

## ورود آزمایشی

در نشست SSH مدیر این فرمان را اجرا کن. کد هشت‌رقمی فقط یک بار و تا ده دقیقه معتبر است. صدور دوباره، کد استفاده‌نشدهٔ قبلی را باطل می‌کند.

```bash
cd /srv/timifi/staging/current
runuser -u timifi_staging -- /opt/timifi/node/bin/node --env-file=/etc/timifi/staging/service.env manage.ts pair demo
```

در مرورگر گوشی نسخهٔ آزمایشی را باز کن، کد را وارد کن و «نوبت‌ها» را بزن. ثبت رزرو نمونه روی داده‌های مشترک تست اثر دارد. برای تبدیل صدا از Nava Nano Q8 روی خود سرور استفاده می‌شود. مکالمهٔ آزاد به مدل چت تنظیم‌شده نیاز دارد. هیچ اطلاعات واقعی مشتری را وارد حساب نمونه نکن.

## تنظیم هر محیط

- پرونده‌های `settings.json` و `service.env` در `/etc/timifi/staging/` و `/etc/timifi/production/` قرار دارند. مالک root و گروه همان سرویس با مجوز 0640 باشد. تغییرات را ابتدا در تست بررسی کن. کلیدها در فایل محیطی سرور می‌مانند. در [تنظیمات نمونه](../server/settings.example.json) فقط ساختار را ببین. نمونه در محیط اصلی مجاز نیست.
- در `models` نشانی، شناسهٔ مدل و نام متغیر کلید را تعریف کن. `profiles.clinic.chat` را روی شناسهٔ مدل بگذار. در `servers` برای هر سازمان نشانی و مجوز ابزارهایش را ثبت کن. با همان فرمان ورود و جایگزینی `pair demo` با `discover <server>` فهرست ابزارها را بخوان و قرارداد را پیش از ثبت digest بررسی کن. ابزارهای تغییردهنده به حالت `confirm` نیاز دارند.
- حساب هر کاربر در `accounts` با سازمان، پروفایل، نقش و طرح سرویس تعریف می‌شود. دسترسی به ابزار به اشتراک مجوزها و تطابق سازمان وابسته است. برای افزودن حرفه‌ای دیگر یک پروفایل مستقل با ابزارها و میان‌برهای خودش تعریف کن. [راهنمای مدل و MCP](../docs/setup.md) جزئیات بیشتری دارد.
- سرورهایی که پیش از این آماده شده‌اند سرویس نمونه را با واحد `timifi-shop` اجرا می‌کنند و بدون تغییر کار می‌کند. برای نام تازه، واحد `timifi-examples` را مثل `bootstrap.sh` بساز، مجوز sudo آن را اضافه کن و واحد قبلی را غیرفعال کن.
- برای خواندن دوبارهٔ متغیرهای محیطی تست، `systemctl restart timifi-api@staging timifi-worker@staging` را اجرا کن. تغییرات محیط اصلی را جداگانه و پس از آزمون انجام بده. پنل مدیریت محلی در هر دو محیط خاموش است.

## انتشار و بازگشت

[گردش‌کار بررسی و انتشار](../.github/workflows/validate.yml) سرور، اتصال به PostgreSQL موقت، کلاینت و خروجی Expo را بررسی می‌کند. تنها push روی `main` با `STAGING_ENABLED=true` انتشار را آغاز می‌کند. فقط مرحلهٔ انتشار مجوز موقت نوشتن محتوای مخزن دارد. خروجی وب و کد سرور را با کلید اختصاصی `STAGING_KEY` در GitHub Secrets امضا می‌کند و در شاخهٔ `staging-release` می‌گذارد.

هر دو دقیقه `timifi-fetch.timer` سرویس دریافت را اجرا می‌کند. حساب مستقل `timifi_fetch` با Deploy Key فقط‌خواندنی از مخزن می‌خواند. کلید خصوصی در `/etc/timifi/fetch/identity` است و حساب اپ به آن دسترسی ندارد. سرویس دریافت امضای commit را با `/etc/timifi/staging-signers` می‌سنجد و فقط بسته‌ای را می‌پذیرد که پیام commit آن شناسهٔ آخرین main باشد. سرویس `timifi-apply` آن را با کاربر تست نصب می‌کند. ورود مستقیم از GitHub به سرور لازم نیست. برای بررسی، `journalctl -u timifi-fetch -u timifi-apply -n 40` را بخوان.

برای توقف فوری دریافت، `systemctl disable --now timifi-fetch.timer` را اجرا کن و وضعیت انتشار در حال اجرا را بررسی کن. برای توقف ساخت نسخه‌های بعدی متغیر بالا را false کن. کلید فقط‌خواندنی را از تنظیمات همان مخزن می‌توان لغو کرد. برای راه‌اندازی دوباره، `systemctl enable --now timifi-fetch.timer` را اجرا کن.

بستهٔ انتشار شامل خروجی `git archive --format=tar HEAD:server` و پوشهٔ `web/` از خروجی وب Expo است. کد در `/srv/timifi/staging/releases/` و وب تست در `/var/www/timifi/staging-releases/` نسخه‌بندی می‌شوند. نصب وابستگی و بررسی سلامت پیش از تعویض وب انجام می‌شود. شکست راه‌اندازی سرویس باعث تلاش برای برگشت به نسخهٔ قبلی می‌شود. شکست بررسی بیرونی پس از انتشار در GitHub گزارش می‌شود. اگر نسخهٔ قبلی موجود بود، برای برگشت دستی در نشست مدیر از این فرمان‌ها استفاده کن.

```bash
cd /srv/timifi/staging
cat current/.revision previous/.revision
runuser -u timifi_staging -- /usr/local/lib/timifi/deploy --rollback
curl -fsS https://staging.timifi.ir/health
```

بازگشت کد، داده‌ها و تنظیمات را به عقب برنمی‌گرداند. پیش از مهاجرت داده نسخهٔ پشتیبان بگیر. انتشار اصلی دستی است. پس از تأیید نسخه، آرشیو server همان commit را به ورودی استاندارد `runuser -u timifi_production -- /usr/local/lib/timifi/deploy <sha>` بده. خروجی وب همان commit را با `EXPO_PUBLIC_API_URL=https://api.timifi.ir` بساز و پس از نگهداری نسخهٔ قبلی، در `/var/www/timifi/production/` منتشر کن. GitHub دسترسی انتشار اصلی ندارد. تغییر فایل‌های زیرساخت در Git به‌تنهایی فایل‌های مدیریتی سرور را جایگزین نمی‌کند.

[ساخت موبایل](../.github/workflows/mobile.yml) دستی است. ابتدا از پوشهٔ mobile پروژهٔ Expo را با `eas init` متصل کن، شناسهٔ پروژه را ثبت و توکن مخصوص ساخت را در Secret با نام `EXPO_TOKEN` بگذار. امضای هر پلتفرم باید برای اولین ساخت آماده شود. پروفایل preview به تست و production به API اصلی وصل می‌شود. export آزمایشی CI فایل نصبی نیست.

## نگهداری

- روی Ubuntu 24.04 سرویس‌های Node.js 24 و PostgreSQL 16 زیر نظر systemd فعال‌اند. Nginx تنها درخواست‌های API و بررسی سلامت را به پورت‌های محلی ۴۴۱۰ و ۴۴۲۰ می‌فرستد. NSIN جلوی Nginx است. برای تمدید گواهی مبدأ، مسیر `/.well-known/acme-challenge/` و پورت ۸۰ در دسترس بمانند. با `certbot renew --dry-run` تمدید را بررسی کن.
- `bootstrap.sh` به نصب قبلی Node در `/opt/timifi/node`، PostgreSQL، Python، sudo و ابزارهای سیستم نیاز دارد. صدور گواهی، نصب Nginx و قطعه‌تنظیمات، تنظیم شبکه، نصب مدل در `/opt/timifi/voice` و دسترسی محدود SSH جداگانه انجام می‌شوند. روی سرور آماده لازم نیست bootstrap را تکرار کنی.
- فهرست مخازن APT در `/etc/apt/mirrors/`، میرورهای Docker در `/etc/docker/daemon.json` و تنظیمات npm و pip در `/opt/timifi/node/etc/npmrc` و `/etc/pip.conf` هستند. برای بررسی از `apt-get update`، `docker info` و `npm ping` استفاده کن. اعتبارسنجی امضای بسته‌های سیستم را روشن نگه دار.
- هر شب حدود ۰۱:۳۰ UTC از دو پایگاه PostgreSQL و تنظیمات سرویس‌ها در `/var/backups/timifi/` پشتیبان محلی تهیه می‌شود. نگهداری حدود ۱۴ روز است. فایل SQLite فروشگاه نمونه و فایل‌های سیستم جزو این پشتیبان نیستند. برای بازیابی بعد از خرابی دیسک یک مقصد رمزگذاری‌شدهٔ جدا لازم است.
- برای پشتیبان فوری `systemctl start timifi-backup` و برای بررسی آرشیو `pg_restore --list <dump>` را اجرا کن. بازیابی را ابتدا در یک پایگاه موقت جدا آزمایش کن. فایل‌های تنظیمات پشتیبان حاوی اطلاعات محرمانه‌اند.
- با `systemctl --failed`، `systemctl list-timers`، `df -h /` و `journalctl -u timifi-worker@staging -n 50` سلامت سرویس‌ها، زمان‌بندی، فضای آزاد و خطاها را بررسی کن. هنگام پاک‌سازی نسخه‌ها، مقصد current و previous را برای وب و سرور نگه دار.
