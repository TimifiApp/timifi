import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { Connector } from '../sdk/index.ts'
import { publicPages } from './pages.ts'

const token = () => randomBytes(32).toString('base64url')
const digest = (v: string) => createHash('sha256').update(v).digest('hex')
const day = () => new Date().toISOString().slice(0, 10)
export async function payload(req: IncomingMessage) {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req) {
    if ((size += part.length) > 32768) throw new RangeError()
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts).toString())
}

const files = new Map(
  [
    '/guide.js',
    '/app.js',
    '/style.css',
    '/timifi.svg',
    '/va.woff2',
    '/paziresh24.svg',
    '/aparat.ico',
  ].map((path, i) => [
    path,
    {
      type: [
        'text/javascript; charset=utf-8',
        'text/javascript; charset=utf-8',
        'text/css; charset=utf-8',
        'image/svg+xml',
        'font/woff2',
        'image/svg+xml',
        'image/x-icon',
      ][i],
      data: readFileSync(new URL('../public' + path, import.meta.url)),
    },
  ]),
)
const daily = 100
const maxKeys = 5

export function portal(path: string, connectors: Connector[], panelKey?: string) {
  const db = new DatabaseSync(path)
  db.exec(
    'PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2000;' +
      'CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT UNIQUE);' +
      'CREATE TABLE IF NOT EXISTS keys(id INTEGER PRIMARY KEY,owner INTEGER REFERENCES users(id) ON DELETE CASCADE,label TEXT,scope TEXT,hash TEXT UNIQUE,created TEXT,revoked TEXT);' +
      'CREATE TABLE IF NOT EXISTS usage(key INTEGER REFERENCES keys(id) ON DELETE CASCADE,day TEXT,n INTEGER,PRIMARY KEY(key,day));' +
      'CREATE INDEX IF NOT EXISTS keys_owner ON keys(owner);',
  )
  const total = db.prepare(
    'SELECT coalesce(sum(n),0) AS n FROM usage JOIN keys ON usage.key=keys.id WHERE owner=? AND day=?',
  )
  const active = db.prepare('SELECT count(*) AS n FROM keys WHERE owner=? AND revoked IS NULL')
  const catalog = connectors.map(({ id, title, available = true, relay = false, tools }) => ({
    id,
    title,
    path: '/' + id + '/mcp',
    available,
    relay,
    tools,
  }))

  const { pages, sitemap } = publicPages(
    readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'),
    catalog,
    daily,
    maxKeys,
  )
  let nextCleanup = 0
  function cleanup() {
    if (Date.now() < nextCleanup) return
    db.exec(
      "DELETE FROM usage WHERE day<date('now','-30 days'); DELETE FROM keys WHERE revoked<date('now','-30 days')",
    )
    nextCleanup = Date.now() + 3600000
  }
  function authorize(secret: string) {
    if (!/^tmf_[\w-]{43}$/.test(secret)) return
    const key = db
      .prepare('SELECT id,owner,scope FROM keys WHERE hash=? AND revoked IS NULL')
      .get(digest(secret))
    if (!key) return
    return {
      scope: key.scope,
      consume() {
        const today = day()
        // One conditional write for the account, even across concurrent keys.
        return (
          db
            .prepare(
              'INSERT INTO usage(key,day,n) SELECT id,?,1 FROM keys WHERE id=? AND revoked IS NULL AND (SELECT coalesce(sum(n),0) FROM usage JOIN keys k ON usage.key=k.id WHERE k.owner=? AND day=?)<? ON CONFLICT(key,day) DO UPDATE SET n=n+1',
            )
            .run(today, key.id, key.owner, today, daily).changes === 1
        )
      },
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const send = (code: number, value: unknown = {}) => {
      res
        .writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify(value))
    }
    const path = req.url?.split('?')[0] || '/'
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' https://my.timifi.ir; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
    )
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (['GET', 'HEAD'].includes(req.method || '')) {
      const redirect = path === '/index.html' ? '/' : pages.has(path + '/') ? path + '/' : null
      if (redirect)
        return res.writeHead(308, { Location: redirect + (req.url || '').slice(path.length) }).end()
      const html = pages.get(path)
      if (html) return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
      if (path === '/sitemap.xml')
        return res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' }).end(sitemap)
      if (path === '/robots.txt')
        return res
          .writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
          .end(
            'User-agent: *\nAllow: /\nDisallow: /internal/\nDisallow: /api/\nSitemap: https://mcp.timifi.ir/sitemap.xml\n',
          )
      const file = files.get(path)
      if (file) return res.writeHead(200, { 'Content-Type': file.type }).end(file.data)
      if (path === '/api/catalog') {
        res.setHeader('X-Robots-Tag', 'noindex')
        return send(200, { catalog, daily, maxKeys })
      }
    }

    if (!['/internal/me', '/internal/create', '/internal/revoke'].includes(path)) return send(404)
    const auth = Buffer.from(req.headers.authorization || '')
    const expected = Buffer.from('Bearer ' + panelKey)
    if (
      req.method !== 'POST' ||
      req.headers.origin !== undefined ||
      !panelKey ||
      !/^[a-f0-9]{64}$/.test(panelKey) ||
      auth.length !== expected.length ||
      !timingSafeEqual(auth, expected)
    )
      return send(403)
    let body
    try {
      body = await payload(req)
    } catch {
      return send(400)
    }
    if (typeof body?.subject !== 'string' || !/^[a-f0-9]{64}$/.test(body.subject)) return send(400)
    cleanup()
    const data = body.input
    const name = 'timifi:' + body.subject
    db.prepare('INSERT OR IGNORE INTO users(name) VALUES(?)').run(name)
    const user = db.prepare('SELECT id FROM users WHERE name=?').get(name)!
    if (path === '/internal/me') {
      const keys = db
        .prepare(
          "SELECT id,label,scope,created,revoked,coalesce(sum(n),0) AS month,coalesce(sum(CASE WHEN day=? THEN n ELSE 0 END),0) AS today FROM keys LEFT JOIN usage ON id=key AND day>=date('now','-29 days') WHERE owner=? GROUP BY id ORDER BY id DESC",
        )
        .all(day(), user.id)
      return send(200, { keys, used: total.get(user.id, day())?.n })
    }
    if (path === '/internal/create') {
      const input = z
        .strictObject({ label: z.string().trim().min(1).max(40), scope: z.string() })
        .safeParse(data)
      if (!input.success || !catalog.some((c) => c.id === input.data.scope && c.available))
        return send(400)
      if (
        Number(active.get(user.id)?.n) >= maxKeys ||
        Number(
          db.prepare('SELECT count(*) AS n FROM keys WHERE owner=? AND created=?').get(user.id, day())
            ?.n,
        ) >= 20
      )
        return send(429)
      const secret = 'tmf_' + token()
      db.prepare('INSERT INTO keys(owner,label,scope,hash,created) VALUES(?,?,?,?,?)').run(
        user.id,
        input.data.label,
        input.data.scope,
        digest(secret),
        day(),
      )
      return send(201, { secret })
    }
    if (path === '/internal/revoke') {
      if (!Number.isSafeInteger(data?.id)) return send(400)
      return send(
        db
          .prepare('UPDATE keys SET revoked=? WHERE id=? AND owner=? AND revoked IS NULL')
          .run(day(), data.id, user.id).changes
          ? 200
          : 404,
      )
    }
    send(404)
  }
  return { authorize, handle, close: () => db.close() }
}
