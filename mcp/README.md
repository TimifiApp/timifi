# Timifi MCP Hub

[Catalog](https://mcp.timifi.ir/) · [Developer dashboard](https://mcp.timifi.ir/#panel) · [Quickstart](https://mcp.timifi.ir/#docs) · [AGPLv3](../LICENSE)

<div dir="rtl">

## اتصال و استفاده

در تنظیمات تیمیفی شخصی، از بخش اتصال‌های MCP هر سرویس را جداگانه روشن یا خاموش کنید. برای کلاینت دیگر، با همان حساب تیمیفی وارد پنل شوید. اگر در این مرورگر وارد نشده‌اید، پس از ورود به تیمیفی به پنل برمی‌گردید. سرویس و نام کلید را انتخاب کنید و کلید را همان لحظه در مخزن امن ذخیره کنید. این کلید فقط برای همان سرویس کار می‌کند. نشانی کارت سرویس و هدر زیر را در کلاینت سمت سرور با روش Streamable HTTP تنظیم کنید.

اتصال آپارات در `/aparat/mcp` با ابزار `aparat_search_videos` ویدئوهای عمومی را جست‌وجو می‌کند. لینک یا شناسهٔ نتیجه را به `aparat_get_video` بدهید تا توضیح منتشرشده، کانال، مدت و تعداد بازدید را بخواند. این ابزار ویدئو را دانلود یا پیاده‌سازی صوتی نمی‌کند.

هر حساب پنل تا ۵ کلید فعال و مجموعاً ۱۰۰ تلاش اجرای ابزار در روز دارد. سهمیه در نیمه‌شب UTC تازه می‌شود. کشف ابزار مصرف ندارد. لغو کلید درخواست‌های بعدی را متوقف می‌کند و مصرف قبلی را پاک نمی‌کند. پنل مصرف امروز و ۳۰ روز اخیر را به تفکیک کلید نشان می‌دهد.

پذیرش۲۴ یک اتصال مستقل به صفحات عمومی است. جست‌وجو به سایت مبدأ فرستاده می‌شود. اطلاعات بیمار یا اطلاعات ورود را در ورودی ننویسید. این سرویس نوبت نمی‌گیرد و زمان آزاد را تضمین نمی‌کند. پیش از اجرای مستقل، مجوز استفاده و نمایش داده‌ها را از مبدأ بگیرید. مجوز نرم‌افزار شامل داده‌های سایت نیست.

### مشارکت در توسعه

۱. در پوشهٔ `mcp` با Node نسخهٔ ۲۴٫۱۰ یا جدیدتر، `npm ci --ignore-scripts` و سپس `npm run create-connector -- example` را اجرا کنید. به‌جای example شناسهٔ سرویس را بنویسید.

۲. در `connectors/example/index.ts` ابزارهای خواندنی را بسازید و نام آن‌ها را با شناسهٔ سرویس شروع کنید. دامنه و مسیر، زمان دریافت و اندازهٔ پاسخ را محدود کنید. اگر ساختار سایت تغییر کرد، خطای روشن برگردانید.

۳. اتصال را در `gateway.ts` ثبت کنید و توضیح فارسی و انگلیسی آن را به `public/app.js` بیفزایید. با داده‌های ساختگی، نتیجهٔ عادی و خالی، تغییر ساختار و ورودی غیرمجاز را تست کنید.

۴. `npm run check` و `npm test` را اجرا کنید. با نصب وابستگی‌های پوشهٔ server می‌توانید `npm run integration` را نیز اجرا کنید. سپس درخواست ادغام را همراه توضیح محدودهٔ دسترسی و آزمون‌ها بفرستید.

</div>

## Client setup

Sign in with your Timifi account and issue a key scoped to your connector. Copy it once into a secret store. Use a server-side Streamable HTTP client. Browser origins are refused. No OAuth, patient sessions or booking actions.

```http
POST https://mcp.timifi.ir/paziresh24/mcp
Authorization: Bearer <YOUR_KEY>
Content-Type: application/json
Accept: application/json, text/event-stream
```

Use the SDK handshake, then `tools/list` and `tools/call`. The aggregate endpoint `/mcp` also respects key scope. Discovery is free. The default dashboard limit is 100 tool attempts per account per UTC day, including failed attempts. Up to five active keys and twenty creations per day. The dashboard shows daily and rolling 30-day totals by key. Revocation blocks subsequent calls without resetting usage. HTTP 401 indicates missing or invalid credentials, 403 a disallowed scope or origin, 429 a request or usage limit.

| Tool | Arguments | Result |
| --- | --- | --- |
| `paziresh24_search_doctors` | `query` name or specialty, optional `city` slug and `limit` 1–10 | First-page suggestions in source order with public profile links |
| `paziresh24_get_profile` | `url` from a search result | Public heading, medical code, specialties and practice addresses when present |

Verify matches. Source content is untrusted. Do not submit patient information. Queries go to the source. This independent connector does not check availability. Obtain source permissions for your deployment. Data rights are separate from the code license.

## Local development · Node 24.10+

```sh
cd mcp
npm ci --ignore-scripts
npm run check
npm test
# Optional integration test after installing ../server dependencies
npm run integration
export MCP_TOKENS="$(openssl rand -hex 32)"
npm start
```

Open http://127.0.0.1:4470 for the catalog. Operator access works independently. The dashboard requires the Timifi Personal server and trusted HTTPS origins. The local database defaults to `hub.sqlite`. Operator tokens in `MCP_TOKENS` are comma-separated high-entropy credentials with all connector access. Keep them server-side. Rotate by editing the protected environment file and restarting. Operator clients enforce their own account quotas. Timifi can pin the canonical HTTPS endpoint to loopback with `TIMIFI_LOCAL_MCP=1` on a co-located host serving a valid TLS certificate. Leave unset elsewhere.

## Deployment

Use the example systemd and nginx files under `infrastructure/`. Adjust installation paths and host. Install with `npm ci --omit=dev --ignore-scripts`, provision TLS, set the operator credential in a root-only environment file and configure an independent random 32-byte hex `MCP_PANEL_KEY` on both the hub and the personal API only. Keep the hub loopback-only, block `/internal/` publicly, and configure the exact web origins in server/identity.ts, mobile/App.tsx and mcp/core/portal.ts and the dashboard web files. Use a private persistent `MCP_DB` path and a single service instance. Keep proxy caching disabled. Never log credentials or payloads. The dashboard has no local password. The personal API revalidates the web grant against its parent session for every dashboard action, forwards a service-specific account identifier and never sends chat credentials to the hub. Existing keys remain active until revoked. Usage stores counts per key and UTC day. Expired records are cleaned on portal activity. Configure a trusted client address at your edge for per-IP throttling. With an upstream proxy, the sample nginx limits apply per proxy address.

## Directory and scoped relays

`GET /api/catalog` lists the installed services. Use `/aparat/mcp` with an Aparat key to call `aparat_search_videos` with `{"query":"guitar","limit":3}`, then `aparat_get_video` with the returned watch URL in `url`. Only public metadata is returned. The [Aparat icon](https://www.aparat.com/clover/aparat/favicon.ico) identifies its source and belongs to the provider.

Native connectors work without a relay file. For approved upstream services, point `MCP_SOURCES_FILE` at a protected credential file outside the repository. Supply a JSON array of records containing `id`, `title`, fixed HTTPS `url`, `header` (Authorization for Bearer, Api-Key or X-API-Key), `secret` and `verifiedReads`. Map each audited read-only tool name to the digest from `fingerprint` in core/relay.ts. An empty map marks a pending connector and prevents key creation. Calls recheck the upstream schema. Operator tokens use service-specific paths for relays to avoid name collisions. Panel tokens select a single service and share the account limit across all services.

For a personal deployment supporting managed connections, run `npm run --silent personal-catalog -- previous.json /path/to/operator.token > candidate.json` with the same registry. Start with an empty JSON array for a new deployment. Review new tool fingerprints and check for user-owned provider keys before replacing a direct route. The generator keeps matching IDs, limits and verified reads, rejects missing services, and only writes Timifi URLs. Install the reviewed catalog privately and reload both personal processes. Keep provider secrets out of clients, logs and source control.

## Contributing

1. Run `npm run create-connector -- example`. Implement the typed reader in `connectors/example/index.ts`. Prefix unique tool names with the connector ID.
2. Limit destinations and paths, bound time and payload size, and respect source permissions. Return only necessary public fields. Reject unexpected source layouts explicitly.
3. Register the reviewed connector in `gateway.ts`, add localized catalog copy in `public/app.js` and test synthetic success, empty results, schema changes and rejected inputs.
4. Run the checks above and submit a pull request. With permission, an optional smoke test against the running local gateway is `node test/live.mjs "احمدی" tehran` in an environment containing the same operator token. Keep logs private.

The [Paziresh24 logo](https://www.paziresh24.com/_next/static/media/logo.5e03fe79.svg) identifies the source and belongs to its owner. Vazirmatn font license is in [public/LICENSE.txt](public/LICENSE.txt).

## Public guides

The hub serves an HTML directory and one guide per configured, documented connector in Persian and English. Start with [Paziresh24](https://mcp.timifi.ir/paziresh24/) or [Aparat](https://mcp.timifi.ir/en/aparat/). The first action opens Timifi Personal. Developers can select a service-specific key and inspect a sample request.

For a new service, add its display copy to core/labels.ts, guide and reviewed sample to core/guides.ts, and localized tool names to core/tools.ts. Keep example requests read-only and omit personal data. The sitemap and language alternates follow the published directory. The MCP client endpoint still ends in /mcp. Run npm test to check the HTML and route boundaries.
