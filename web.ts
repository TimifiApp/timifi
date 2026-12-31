import http from 'node:http'
import https from 'node:https'
import { lookup as resolve } from 'node:dns/promises'
import { BlockList, connect as dial, isIP } from 'node:net'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { z } from 'zod'
import { auth, type Web } from './config.ts'
import { ToolError } from './mcp.ts'

// Everything here is reachable by text a stranger wrote on a web page, so every
// connection is checked against the resolved address, not only the host name.
const internal = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  internal.addSubnet(net, bits, 'ipv4')
const global6 = new BlockList()
global6.addSubnet('2000::', 3, 'ipv6')
// Transition prefixes can carry a private IPv4 address inside a public one.
const carrier6 = new BlockList()
carrier6.addSubnet('2001::', 23, 'ipv6')
carrier6.addSubnet('2001:db8::', 32, 'ipv6')
carrier6.addSubnet('2002::', 16, 'ipv6')
export function isPublic(ip: string) {
  if (isIP(ip) === 4) return !internal.check(ip, 'ipv4')
  return isIP(ip) === 6 && global6.check(ip, 'ipv6') && !carrier6.check(ip, 'ipv6')
}
// Tests replace this to reach a local fixture.
export const policy = { allow: (ip: string, port: number) => isPublic(ip) && [80, 443].includes(port) }
async function address(host: string, port: number) {
  const name = host.replace(/^\[|\]$/g, '')
  const found = isIP(name)
    ? [{ address: name, family: isIP(name) }]
    : await resolve(name, { all: true }).catch(() => {
        throw new ToolError('WEB', 'The site address was not found.')
      })
  if (!found.length || !found.every((x) => policy.allow(x.address, port)))
    throw new ToolError('WEB', 'This address is not allowed.')
  return found.find((x) => x.family === 4) || found[0]
}
const portOf = (u: URL) => Number(u.port) || (u.protocol === 'https:' ? 443 : 80)

const LIMIT = 1500000
type Page = { url: string; type: string; body: string }
async function download(link: string, signal: AbortSignal): Promise<Page> {
  let u = new URL(link)
  for (let hop = 0; hop < 5; hop++) {
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
      throw new ToolError('WEB', 'This address is not allowed.')
    const target = await address(u.hostname, portOf(u))
    const res = await new Promise<http.IncomingMessage>((ok, fail) => {
      const lib = u.protocol === 'https:' ? https : http
      lib
        .get(
          u,
          {
            // A pinned address closes the gap between the check and the connection.
            agent: false,
            signal,
            lookup: (_h: string, o: any, cb: any) =>
              o.all ? cb(null, [target]) : cb(null, target.address, target.family),
            headers: {
              'user-agent': 'Mozilla/5.0 (compatible; TimifiAssistant/1.0)',
              accept: 'text/html,application/json,text/plain;q=0.9',
              'accept-language': 'fa,en;q=0.7',
              'accept-encoding': 'identity',
            },
          },
          ok,
        )
        .on('error', fail)
    })
    const next = res.headers.location
    if (next && [301, 302, 303, 307, 308].includes(res.statusCode!)) {
      res.destroy()
      u = new URL(next, u)
      continue
    }
    if (res.statusCode !== 200) {
      res.destroy()
      throw new ToolError('WEB', 'The site answered with status ' + res.statusCode + '.')
    }
    const type = (res.headers['content-type'] || 'text/html').toLowerCase()
    if (!/html|json|text\/|xml/.test(type)) {
      res.destroy()
      throw new ToolError('WEB', 'Only text pages can be read, this one is ' + type.split(';')[0] + '.')
    }
    const parts: Buffer[] = []
    let size = 0
    for await (const c of res) {
      parts.push(c)
      if ((size += c.length) > LIMIT) break
    }
    const charset = /charset=["']?([\w-]+)/.exec(type)?.[1] || 'utf-8'
    let decoder: TextDecoder
    try {
      decoder = new TextDecoder(charset)
    } catch {
      decoder = new TextDecoder()
    }
    return { url: u.href, type, body: decoder.decode(Buffer.concat(parts)) }
  }
  throw new ToolError('WEB', 'Too many redirects.')
}

const names: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  zwnj: '\u200c',
  laquo: '«',
  raquo: '»',
  ndash: '–',
  mdash: '—',
  hellip: '…',
}
const decode = (s: string) =>
  s.replace(/&(#x[\da-f]{1,6}|#\d{1,7}|\w{2,8});/gi, (all, k: string) => {
    if (k[0] !== '#') return names[k.toLowerCase()] ?? all
    const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : Number(k.slice(1))
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
  })
const plain = (s: string) =>
  decode(s.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
export function readable(html: string, base: string) {
  const title = plain(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '').slice(0, 160)
  let body = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
  const links: { title: string; url: string }[] = []
  for (const m of body.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const name = plain(m[2]).slice(0, 90)
    if (!name || links.length >= 40) continue
    try {
      const u = new URL(decode(m[1]), base)
      u.hash = ''
      if (/^https?:$/.test(u.protocol) && u.href !== base && !links.some((x) => x.url === u.href))
        links.push({ title: name, url: u.href })
    } catch {}
  }
  body = body.replace(/<(nav|footer|aside|select|button)\b[\s\S]*?<\/\1\s*>/gi, ' ')
  // Prefer the part the page itself marks as its content.
  const main = /<main\b[\s\S]*<\/main\s*>/i.exec(body)?.[0]
  if (main && plain(main).length > 400) body = main
  const lines = decode(
    body
      .replace(/<a\b[^>]*>/gi, '\u0001')
      .replace(/<\/a\s*>/gi, '\u0002')
      .replace(/<\/(td|th)\s*>/gi, ' | ')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<(br|\/p|\/div|\/tr|\/h\d|\/li|\/section|\/article)\b[^>]*>/gi, '\n')
      .replace(/<[^>]*>/g, ' '),
  )
    .split('\n')
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter((x) => /[\p{L}\p{N}]/u.test(x))
  // A long run of lines that are only links is a menu, not an answer.
  const menu = (x: string) => !/[\p{L}\p{N}]/u.test(x.replace(/\u0001[^\u0002]*\u0002?/g, ''))
  const kept: string[] = []
  for (let i = 0; i < lines.length;) {
    let end = i
    while (end < lines.length && menu(lines[end])) end++
    if (end - i < 5) kept.push(...lines.slice(i, Math.max(end, i + 1)))
    i = Math.max(end, i + 1)
  }
  const text = kept
    .join('\n')
    .replace(/[\u0001\u0002]/g, '')
    .trim()
  return { title, text, links }
}

// The browser runs scripts, so it only gets a proxy that repeats the address check
// for each connection. Without the check a page could read services on this host.
async function gate() {
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url!)
      const to = await address(u.hostname, portOf(u))
      const out = http.request(
        {
          host: to.address,
          port: portOf(u),
          path: u.pathname + u.search,
          method: req.method,
          headers: req.headers,
        },
        (r) => {
          res.writeHead(r.statusCode!, r.headers)
          r.pipe(res)
        },
      )
      out.on('error', () => res.destroy())
      req.pipe(out)
    } catch {
      res.writeHead(403).end()
    }
  })
  const open = new Set<{ destroy(): void }>()
  server.on('connection', (s) => {
    open.add(s)
    s.on('close', () => open.delete(s))
  })
  server.on('connect', async (req, client, head) => {
    client.on('error', () => {})
    try {
      const u = new URL('https://' + req.url)
      const to = await address(u.hostname, portOf(u))
      const up = dial(portOf(u), to.address, () => {
        client.write('HTTP/1.1 200 OK\r\n\r\n')
        up.write(head)
        up.pipe(client).pipe(up)
      })
      open.add(up)
      up.on('close', () => {
        open.delete(up)
        client.destroy()
      })
      up.on('error', () => client.destroy())
      client.on('close', () => up.destroy())
    } catch {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    port: (server.address() as any).port as number,
    close() {
      for (const s of open) s.destroy()
      server.close()
    },
  }
}
let rendering = false
async function render(link: string, signal: AbortSignal) {
  const chrome = process.env.TIMIFI_CHROME
  // One browser at a time keeps a small host responsive.
  if (!chrome || rendering) return ''
  rendering = true
  const dir = await mkdtemp(join(tmpdir(), 'timifi-page-'))
  const proxy = await gate()
  try {
    const child = spawn(
      chrome,
      [
        '--headless=new',
        '--dump-dom',
        '--disable-gpu',
        '--disable-extensions',
        '--disable-background-networking',
        '--no-first-run',
        '--mute-audio',
        '--blink-settings=imagesEnabled=false',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--virtual-time-budget=7000',
        '--user-data-dir=' + dir,
        '--proxy-server=http://127.0.0.1:' + proxy.port,
        '--proxy-bypass-list=<-loopback>',
        ...(process.env.TIMIFI_CHROME_ARGS?.split(' ').filter(Boolean) || []),
        link,
      ],
      // Service credentials stay out of the process that runs unknown scripts.
      {
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { PATH: process.env.PATH, HOME: dir, LANG: 'C.UTF-8' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
        killSignal: 'SIGKILL',
      },
    )
    child.on('error', () => {})
    let out = ''
    child.stdout.setEncoding('utf8')
    for await (const c of child.stdout) {
      out += c
      if (out.length > LIMIT * 2) {
        child.kill('SIGKILL')
        break
      }
    }
    return out
  } catch {
    return ''
  } finally {
    rendering = false
    proxy.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
  }
}

const PAGE = 9000
export async function openPage(web: Web, url: string, part: number, signal: AbortSignal) {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(15000)])
  let page: Page
  try {
    page = await download(url, limit)
  } catch (e) {
    if (limit.aborted) throw new ToolError('WEB', 'The site did not answer in time.')
    throw e
  }
  let view = /html|xml/.test(page.type)
    ? readable(page.body, page.url)
    : { title: '', text: page.body.trim(), links: [] }
  // Pages built in the browser arrive almost empty. Only those pay for a real one.
  if (web.browser && /html/.test(page.type) && view.text.length < 400) {
    const live = readable(await render(page.url, signal), page.url)
    if (live.text.length > view.text.length) view = live
  }
  if (!view.text) throw new ToolError('WEB', 'The page has no readable text.')
  const parts = Math.ceil(view.text.length / PAGE)
  return {
    url: page.url,
    title: view.title || new URL(page.url).hostname,
    part,
    parts,
    text: view.text.slice((part - 1) * PAGE, part * PAGE),
    links: part === 1 ? view.links : [],
  }
}

const hit = z.object({ title: z.string(), url: z.string(), content: z.string().nullish() })
export async function searchWeb(web: Web, query: string, signal: AbortSignal) {
  const s = web.search!
  const init: RequestInit = {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    redirect: 'error',
  }
  let list: unknown
  if (s.kind === 'searxng') {
    const u = new URL(s.url!.replace(/\/$/, '') + '/search')
    u.search = new URLSearchParams({ q: query, format: 'json', language: 'fa' }).toString()
    list = (await json(await fetch(u, { ...init, headers: auth(s.key) }))).results
  } else if (s.kind === 'brave') {
    const u = new URL(s.url || 'https://api.search.brave.com/res/v1/web/search')
    u.search = new URLSearchParams({ q: query, count: '8' }).toString()
    const headers = { 'X-Subscription-Token': auth(s.key).Authorization.slice(7) }
    list = (await json(await fetch(u, { ...init, headers }))).web?.results?.map((r: any) => ({
      ...r,
      content: r.description,
    }))
  } else {
    const headers = { 'content-type': 'application/json', ...auth(s.key) }
    const body = JSON.stringify({ query, max_results: 8 })
    const u = s.url || 'https://api.tavily.com/search'
    list = (await json(await fetch(u, { ...init, method: 'POST', headers, body }))).results
  }
  return z
    .array(hit)
    .parse(list ?? [])
    .filter((r) => /^https?:\/\//.test(r.url))
    .slice(0, 8)
    .map((r) => ({
      title: plain(r.title).slice(0, 160),
      url: r.url,
      text: plain(r.content || '').slice(0, 420),
    }))
}
async function json(r: Response): Promise<any> {
  if (!r.ok) throw new ToolError('WEB', 'Search service answered with status ' + r.status + '.')
  return r.json()
}
