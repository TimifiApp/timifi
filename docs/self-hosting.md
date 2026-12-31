# میزبانی تیمیفی روی سرور خودت

این راهنما نسخهٔ سازمانی را روی یک سرور لینوکس نصب می‌کند. نمونهٔ کامل‌تر، با محیط آزمایشی و انتشار خودکار، در [infrastructure](../infrastructure/README.md) است. آن فایل‌ها برای timifi.ir نوشته شده‌اند، پس پیش از استفاده نام دامنه، مسیرها و کاربرها را عوض کن.

## نیازها

- Node.js نسخهٔ ۲۴٫۱۰ یا جدیدتر از سری ۲۴
- PostgreSQL. گردش‌کار پروژه با نسخهٔ ۱۶ آزموده می‌شود.
- یک دامنه با گواهی HTTPS و یک پراکسی معکوس مثل Nginx

## ۱. کد و پایگاه

برای سرویس یک کاربر سیستم جدا و بدون دسترسی مدیر بساز و یک پایگاه خالی در اختیارش بگذار. جدول‌ها در اولین اجرا ساخته می‌شوند.

```bash
git clone https://github.com/TimifiApp/timifi.git /srv/timifi
cd /srv/timifi/server
npm ci --omit=dev
```

## ۲. تنظیمات

فایل محیطی `/etc/timifi/service.env` را بساز. فقط root و گروه سرویس باید بتوانند آن را بخوانند (`0640`). کلید سرویس‌ها هم با نام‌هایی که با `TIMIFI_KEY_` شروع می‌شوند همین‌جا می‌آیند، نه در `settings.json`.

```dotenv
NODE_ENV=production
ADMIN=off
API_HOST=127.0.0.1
API_PORT=4390
WEB_ORIGIN=https://assistant.example.org
DATABASE_URL=postgresql://user:password@127.0.0.1:5432/timifi
TIMIFI_DATA=/var/lib/timifi
TIMIFI_CONFIG=/etc/timifi/settings.json
TIMIFI_PROXY=loopback
TIMIFI_KEY_CHAT=
```

سپس `/etc/timifi/settings.json`:

```json
{
  "organizations": { "acme": { "name": "سازمان من", "color": "#335C81" } },
  "models": {
    "main": { "baseUrl": "https://provider.example/v1", "model": "model-name", "key": "TIMIFI_KEY_CHAT" }
  },
  "servers": {},
  "profiles": {
    "assistant": {
      "label": "دستیار", "instruction": "کوتاه و دقیق کمک کن.",
      "chat": "main", "speech": null, "servers": [], "shortcuts": []
    }
  },
  "plans": { "full": ["voice"] },
  "roles": { "staff": ["voice"] },
  "accounts": {
    "first": { "organization": "acme", "name": "مدیر", "profile": "assistant", "enabled": true, "plan": "full", "role": "staff" }
  }
}
```

ظاهر، ابزارها، میان‌برها و اجازهٔ شخصی‌سازی را از روی [راهنمای تنظیم](setup.md#تعریف-یک-سازمان) کامل کن. راه راحت‌تر این است که تنظیمات را در پنل نسخهٔ محلی بسازی و فایل `server/data/settings.json` را منتقل کنی. حساب‌ها و اتصال‌های نمونه را به سرور اصلی نبر. پنل مدیریت ورود جداگانه ندارد و نباید روی اینترنت باز شود.

## ۳. اجرا

دو فرایند لازم است: `api.ts` و `worker.ts`. هر دو را با systemd اجرا کن. برای نمونه:

```ini
[Unit]
Description=Timifi API
After=network.target postgresql.service

[Service]
User=timifi
WorkingDirectory=/srv/timifi/server
EnvironmentFile=/etc/timifi/service.env
ExecStart=/usr/bin/node api.ts
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/timifi

[Install]
WantedBy=multi-user.target
```

واحد دوم همین است با `worker.ts`. سلامت را با `curl -fsS http://127.0.0.1:4390/health` بررسی کن.

کد ورود هشت‌رقمی بگیر. هر کد یک بار و تا ده دقیقه معتبر است:

```bash
cd /srv/timifi/server
node --env-file=/etc/timifi/service.env manage.ts pair first
```

## ۴. وب و پراکسی

نسخهٔ وب را روی کامپیوتر خودت یا سرور بساز و خروجی را در `/var/www/timifi` بگذار:

```bash
cd mobile
npm ci
EXPO_PUBLIC_API_URL=https://assistant.example.org node expo.mjs export --platform web --output-dir /tmp/timifi-web
```

```nginx
server {
  listen 443 ssl;
  server_name assistant.example.org;
  # ssl_certificate and ssl_certificate_key
  root /var/www/timifi;
  client_max_body_size 8m;
  location ~ ^/(health$|v1/) {
    proxy_pass http://127.0.0.1:4390;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 65s;
    access_log off;
  }
  location / { try_files $uri $uri/ /index.html; }
}
```

برای ساخت اپ گوشی با نام و نشانی خودت [این بخش](setup.md#اپ-با-نام-خود-سازمان) را ببین.

## ۵. نگهداری

- از پایگاه و پوشهٔ `/etc/timifi` پشتیبان بگیر.
- برای به‌روزرسانی، کد را بگیر، `npm ci --omit=dev` را اجرا کن، هر دو سرویس را دوباره راه بینداز و سلامت را بررسی کن. نسخهٔ وب و سرور را با هم به‌روز کن.
- متن گفتگو و دادهٔ ابزار به سرویس مدلی که انتخاب کرده‌ای فرستاده می‌شود. سیاست نگهداری آن سرویس را بررسی کن.
- اگر کد را تغییر داده‌ای و دیگران از سرور تو استفاده می‌کنند، [AGPL-3.0](../LICENSE) می‌خواهد کد همان نسخه را در اختیارشان بگذاری.
