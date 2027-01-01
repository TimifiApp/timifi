import { labels, nativeTools, services } from './labels.ts'
import { guides } from './guides.ts'
import { toolLabels } from './tools.ts'
const origin = 'https://mcp.timifi.ir'
const chat = 'https://my.timifi.ir/'
const escape = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c')
type Entry = {
  id: string
  title: string
  path: string
  available: boolean
  relay: boolean
  tools?: string[]
}
export function publicPages(template: string, catalog: Entry[], daily: number, maxKeys: number) {
  const pages = new Map<string, string>()
  const listed = catalog.filter((c) => Object.hasOwn(guides, c.id))

  for (const fa of [true, false]) {
    const i = fa ? 0 : 1
    const tr = (f: string, e: string) => (fa ? f : e)
    const lang = tr('fa', 'en'),
      dir = tr('rtl', 'ltr'),
      root = tr('/', '/en/'),
      other = tr('/en/', '/')
    const t = labels(fa)
    const name = (c: Entry) => services[c.id]?.[i] ?? c.title
    const serviceName = (c: Entry) =>
      tr('MCP ' + name(c) + (c.id === 'tgju' ? ' TGJU' : ''), name(c) + ' MCP')
    const count = (n: number) => tr(n.toLocaleString('fa') + ' ابزار', n + ' tools')
    const tools = (c: Entry) => c.tools ?? nativeTools[c.id] ?? []
    const detail = (c: Entry) => root + c.id + '/'
    const action = tr('استفاده در دستیار تیمیفی', 'Use in Timifi Assistant')
    const source = (c: Entry) =>
      !c.available
        ? tr('در انتظار فعال‌سازی', 'Pending activation')
        : c.relay
          ? tr('از طریق بازار', 'Via Bazaar')
          : tr('اتصال تیمیفی', 'By Timifi')
    const icon = (c: Entry) =>
      `<span class="avatar" aria-hidden="true">${c.id === 'aparat' || c.id === 'paziresh24' ? `<img class="medical" src="${c.id === 'aparat' ? '/aparat.ico' : '/paziresh24.svg'}" alt="">` : escape(services[c.id]?.[4] || c.id.slice(0, 2))}</span>`
    const language = (path: string) =>
      `<a id="locale" lang="${tr('en', 'fa')}" hreflang="${tr('en', 'fa')}" href="${other + path}">${tr('EN', 'فارسی')}</a>`
    const quota = tr(
      `هر حساب تا ${maxKeys.toLocaleString('fa')} کلید فعال و در مجموع ${daily.toLocaleString('fa')} تلاش اجرای ابزار در روز دارد. سهمیه نیمه‌شب UTC تازه می‌شود. فهرست ابزارها رایگان است.`,
      `Up to ${maxKeys} active keys and ${daily} tool attempts per account per day. Resets at midnight UTC. Discovery is free.`,
    )
    const copy = `<button type="button" data-copy hidden>${t.copy}</button>`
    const endpoint = (c: Entry) => `<div class="copy"><code>${origin + c.path}</code>${copy}</div>`
    const head = (path: string, title: string, description: string, service?: Entry) => {
      const url = origin + root + path
      const data = service
        ? {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: t.catalog, item: origin + root },
              { '@type': 'ListItem', position: 2, name: serviceName(service), item: url },
            ],
          }
        : {
            '@type': 'ItemList',
            itemListElement: listed.map((c, n) => ({
              '@type': 'ListItem',
              position: n + 1,
              name: serviceName(c),
              url: origin + detail(c),
            })),
          }
      return `<title>${escape(title)}</title>
 <meta name="description" content="${escape(description)}">
 <link rel="canonical" href="${url}">
 <link rel="alternate" hreflang="fa" href="${origin}/${path}">
 <link rel="alternate" hreflang="en" href="${origin}/en/${path}">
 <link rel="alternate" hreflang="x-default" href="${origin}/${path}">
 <link rel="preload" href="/va.woff2" as="font" type="font/woff2" crossorigin>
 <meta property="og:type" content="website">
 <meta property="og:site_name" content="Timifi MCP">
 <meta property="og:locale" content="${tr('fa_IR', 'en_US')}">
 <meta property="og:url" content="${url}">
 <meta property="og:title" content="${escape(title)}">
 <meta property="og:description" content="${escape(description)}">
 <meta property="og:image" content="https://timifi.ir/brand/preview.png">
 <meta name="twitter:card" content="summary_large_image">
 <script type="application/ld+json">${json({
   '@context': 'https://schema.org',
   '@graph': [
     {
       '@type': service ? 'WebPage' : 'CollectionPage',
       name: title,
       description,
       url,
       inLanguage: lang,
       isPartOf: { '@type': 'WebSite', name: 'Timifi MCP', url: origin + '/' },
     },
     data,
   ],
 })}</script>`
    }
    const cards = catalog
      .map((c) => {
        const info = services[c.id]
        const list = tools(c)
        const link = Object.hasOwn(guides, c.id)
        return `<article data-search="${escape([c.id, ...(info || []), ...list.map((k) => toolLabels[k]?.[i])].join(' '))}">
 <div class="title">${icon(c)}<h2>${link ? `<a href="${detail(c)}">${escape(name(c))}</a>` : escape(name(c))}</h2><small>${source(c)}</small></div>
 <p>${escape(info?.[2 + i] ?? c.title)}</p>
 ${c.available ? `<details><summary>${count(list.length)}</summary><div class="tools">${list.map((k) => `<code>${escape(k)}</code>`).join('')}</div></details>${endpoint(c)}` : ''}
 <div class="card-actions">${link ? `<a href="${detail(c)}">${tr('راهنما و مثال‌ها', 'Guide & examples')} <span aria-hidden="true">${tr('←', '→')}</span></a>` : ''}
 ${c.available ? `<a href="#panel" class="key-link" data-select="${c.id}" aria-label="${t.key} · ${escape(name(c))}">${t.key}</a>` : ''}</div></article>`
      })
      .join('')
    const options = catalog
      .filter((c) => c.available)
      .map((c) => `<option value="${c.id}">${escape(name(c))}</option>`)
      .join('')
    const search = tr('جست‌وجوی سرویس یا ابزار…', 'Search services or tools…')
    const dictionary: Record<string, string> = { ...t, quota, open: action }
    pages.set(
      root,
      template
        .replace('<html lang="fa" dir="rtl">', `<html lang="${lang}" dir="${dir}">`)
        .replace(
          '<!--head-->',
          head(
            '',
            tr(
              'فهرست سرورهای MCP فارسی | ابزارهای دستیار تیمیفی',
              'Iranian MCP servers and tools | Timifi Assistant',
            ),
            tr(
              'راهنمای استفاده از سرورهای MCP در تیمیفی، از جست‌وجوی پزشک در پذیرش۲۴ و ویدئوی آپارات تا مقایسهٔ کالا، قیمت طلا و گزارش‌های بورس. همراه با مثال و راه اتصال.',
              'Explore Iranian MCP servers for healthcare, video, shopping and market data. Try example questions with Timifi or connect your own MCP client.',
            ),
          ) + `<script type="application/json" id="labels">${json(t)}</script>`,
        )
        .replace('<!--language-->', language(''))
        .replace('<!--options-->', () => options)
        .replace('<!--max-->', String(daily))
        .replace(
          '<!--search-->',
          `<input hidden id="search" type="search" placeholder="${search}" aria-label="${search}">`,
        )
        .replace(
          '<p id="empty" hidden></p>',
          `<p id="empty" hidden>${tr('ابزاری با این نام پیدا نشد.', 'No matching tools.')}</p>`,
        )
        .replace(/data-t="(\w+)">\s*<\//g, (_, k) => `data-t="${k}">${escape(dictionary[k])}</`)
        .replace('<!--cards-->', () => cards),
    )
    for (const c of listed) {
      const g = guides[c.id],
        path = c.id + '/',
        list = tools(c)
      const title = serviceName(c) + ' | ' + g.title[i] + tr(' | تیمیفی', ' | Timifi')
      const links = g.related.map((id) => listed.find((s) => s.id === id)).filter((r): r is Entry => !!r)
      const example =
        g.example && list.includes(g.example[0])
          ? JSON.stringify(
              {
                jsonrpc: '2.0',
                id: 2,
                method: 'tools/call',
                params: { name: g.example[0], arguments: g.example[1] },
              },
              null,
              2,
            )
          : ''
      const key = root + '?service=' + c.id + '#panel'
      const prompts = g.prompts
        .map((p) => `<div class="question"><span>${escape(p[i])}</span>${copy}</div>`)
        .join('')
      const setup = tr(
        'در تنظیمات تیمیفی، «اتصال‌های MCP» را باز کن و مطمئن شو ' +
          name(c) +
          ' روشن است. یکی از سؤال‌ها را کپی کن و در گفتگو بفرست. برای استفاده در تیمیفی به کلید جداگانه نیاز نداری.',
        'Open Settings → MCP connections in Timifi and make sure ' +
          name(c) +
          ' is on. Copy a question and send it in a chat. You don’t need a separate key inside Timifi.',
      )
      pages.set(
        root + path,
        `<!doctype html>
 <html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 ${head(path, title, g.intro[i], c)}
 <link rel="icon" href="/timifi.svg"><link rel="stylesheet" href="/style.css"><script defer src="/guide.js"></script></head>
 <body class="guide">
 <header><nav><a class="brand" dir="ltr" href="${root}"><img src="/timifi.svg" alt="">Timifi <span>MCP</span></a>
 <div class="links"><a href="${root}">${t.catalog}</a><a href="${root}#docs">${t.docs}</a></div>
 ${language(path)}<a class="btn" href="${chat}">${tr('ورود به تیمیفی', 'Open Timifi')}</a></nav></header>
 <main>
 <div class="crumb"><a href="${root}">${t.catalog}</a><span aria-hidden="true">/</span>${serviceName(c)}</div>
 <section class="cover"><div class="lead">
 <div class="title">${icon(c)}<span>${g.category[i]}</span><span class="dot"></span><span>${source(c)}</span></div>
 <h1>${serviceName(c)}</h1><h2>${g.title[i]}</h2>
 <p>${g.intro[i]}</p>
 <div class="actions"><a class="btn" href="${chat}">${action} <span aria-hidden="true">${tr('↖', '↗')}</span></a>
 ${c.available ? `<a class="soft btn" href="#connect">${tr('اتصال برنامهٔ دیگر', 'Connect another app')}</a>` : ''}</div>
 </div>
 ${
   c.available
     ? `<div class="try"><div class="title"><img src="/timifi.svg" alt=""><h2>${tr('از تیمیفی بپرس', 'Ask Timifi')}</h2></div>${prompts}
 <small>${tr('سؤال نمونه را کپی کن و در گفتگو بفرست.', 'Copy a sample prompt to use in a chat.')}</small></div>`
     : `<div class="try"><h2>${source(c)}</h2><p>${g.answer[i]}</p></div>`
 }
 </section>
 ${
   c.available
     ? `<div class="columns">
 <div class="content">
 <section><h2>${tr('چطور از ' + name(c) + ' در تیمیفی استفاده کنم؟', 'How do I use ' + name(c) + ' in Timifi?')}</h2><p>${setup}</p><p>${g.answer[i]}</p></section>
 <section><div class="row"><h2>${tr('ابزارهای ' + name(c), name(c) + ' tools')}</h2><span class="badge">${count(list.length)}</span></div>
 ${list.length > 6 ? `<input id="filter-tools" type="search" hidden aria-label="${search}" placeholder="${search}"><p id="none" hidden>${tr('ابزاری با این نام پیدا نشد.', 'No matching tools.')}</p>` : ''}<div class="tool-list">${list.map((k) => `<div><span>${escape(toolLabels[k]?.[i] || t.readonly)}</span><code>${escape(k)}</code></div>`).join('')}</div></section>
 </div>
 <aside id="connect"><span class="kicker" dir="ltr">MCP / STREAMABLE HTTP</span><h2>${tr('اتصال به برنامهٔ خودت', 'Connect your own app')}</h2>
 <p>${tr('با حساب تیمیفی یک کلید مخصوص ' + name(c) + ' بساز. نشانی زیر را در کلاینت سمت سرور وارد کن.', 'Create a key for ' + name(c) + ' with your Timifi account. Use this address in a server-side client.')}</p>
 ${endpoint(c)}<pre>Authorization: Bearer &lt;YOUR_KEY&gt;</pre>
 <a class="btn" href="${key}">${tr('دریافت کلید ' + name(c), 'Get a ' + name(c) + ' key')}</a>
 <a class="manual" href="${root}#docs">${tr('راهنمای اتصال', 'Setup guide')}</a>
 ${example ? `<details><summary>${tr('نمونهٔ درخواست ابزار', 'Example tool call')}</summary><p>${tr('پس از راه‌اندازی نشست و دریافت فهرست ابزارها، این درخواست را با کلاینت بفرست.', 'Send this through your client after initializing the session and listing tools.')}</p><pre dir="ltr">${escape(example)}</pre></details>` : ''}
 <small>${quota}</small></aside></div>`
     : ''
 }
 <section class="faq"><h2>${tr('پرسش‌های متداول', 'Common questions')}</h2>
 <details open><summary>${g.faq[0][i]}</summary><p>${g.faq[1][i]}</p></details>
 ${
   c.available
     ? `<details><summary>${tr('چطور دسترسی ' + name(c) + ' را خاموش کنم؟', 'How do I turn off ' + name(c) + '?')}</summary>
 <p>${tr('در تنظیمات دستیار، بخش اتصال‌های MCP را باز کن. می‌توانی کل اتصال یا یک ابزار را خاموش کنی. برای قطع دسترسی برنامهٔ دیگر، کلید همان برنامه را در پنل توسعه‌دهنده لغو کن.', 'In Timifi Settings, open MCP connections to disable the service or an individual tool. Revoke external app keys separately in the developer dashboard.')}</p></details>`
     : ''
 }</section>
 ${links.length ? `<section><h2>${tr('اتصال‌های مرتبط', 'Related connections')}</h2><div class="related">${links.map((r) => `<a href="${detail(r)}">${icon(r)}${serviceName(r)}<span aria-hidden="true">${tr('←', '→')}</span></a>`).join('')}</div></section>` : ''}
 </main><footer><span dir="ltr">Timifi MCP · AGPLv3</span><a href="${tr('https://timifi.ir/', 'https://timifi.ir/en/')}">${tr('سایت تیمیفی', 'Timifi')}</a><a href="${root}">${t.catalog}</a></footer></body></html>`,
      )
    }
  }
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...pages.keys()].map((p) => `<url><loc>${origin + p}</loc></url>`).join('\n')}\n</urlset>`
  return { pages, sitemap }
}
