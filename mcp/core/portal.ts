import { DatabaseSync } from 'node:sqlite'
import { createHash, scrypt, randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { Connector } from '../sdk/index.ts'

const token = () => randomBytes(32).toString('base64url')
const digest = (v: string) => createHash('sha256').update(v).digest('hex')
const day = () => new Date().toISOString().slice(0, 10)
const credentials = z.strictObject({
  name: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_.-]{2,39}$/),
  password: z.string().min(12).max(128),
})
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  )
}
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
  ['/index.html', '/app.js', '/style.css', '/timifi.svg', '/va.woff2'].map((path, i) => [
    path,
    {
      type: [
        'text/html; charset=utf-8',
        'text/javascript; charset=utf-8',
        'text/css; charset=utf-8',
        'image/svg+xml',
        'font/woff2',
      ][i],
      data: readFileSync(new URL('../public' + path, import.meta.url)),
    },
  ]),
)
const daily = 100
const maxKeys = 5

export function portal(path: string, connectors: Connector[], origin = 'https://mcp.timifi.ir') {
  const db = new DatabaseSync(path)
  db.exec(
    'PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2000;' +
      'CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT UNIQUE,salt TEXT,password BLOB);' +
      'CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,owner INTEGER REFERENCES users(id) ON DELETE CASCADE,expires INTEGER);' +
      'CREATE TABLE IF NOT EXISTS keys(id INTEGER PRIMARY KEY,owner INTEGER REFERENCES users(id) ON DELETE CASCADE,label TEXT,scope TEXT,hash TEXT UNIQUE,created TEXT,revoked TEXT);' +
      'CREATE TABLE IF NOT EXISTS usage(key INTEGER REFERENCES keys(id) ON DELETE CASCADE,day TEXT,n INTEGER,PRIMARY KEY(key,day));' +
      'CREATE INDEX IF NOT EXISTS keys_owner ON keys(owner);CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires)',
  )
  const total = db.prepare(
    'SELECT coalesce(sum(n),0) AS n FROM usage JOIN keys ON usage.key=keys.id WHERE owner=? AND day=?',
  )
  const active = db.prepare('SELECT count(*) AS n FROM keys WHERE owner=? AND revoked IS NULL')
  const secure = origin.startsWith('https://')
  const cookie = secure ? '__Host-hub' : 'hub'
  const catalog = connectors.map(({ id, title }) => ({ id, title, path: '/' + id + '/mcp' }))
  let deriving = 0
  let nextCleanup = 0
  function cleanup() {
    if (Date.now() < nextCleanup) return
    db.exec(
      "DELETE FROM usage WHERE day<date('now','-30 days'); DELETE FROM keys WHERE revoked<date('now','-30 days')",
    )
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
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
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
    )
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (['GET', 'HEAD'].includes(req.method || '')) {
      const file = files.get(path === '/' ? '/index.html' : path)
      if (file) return res.writeHead(200, { 'Content-Type': file.type }).end(file.data)
      if (path === '/api/catalog') return send(200, { catalog, daily, maxKeys })
    }
    if (!path.startsWith('/api/')) return send(404)
    if (
      req.method !== 'POST' ||
      req.headers.origin !== origin ||
      req.headers['content-type']?.split(';')[0] !== 'application/json'
    )
      return send(403)
    let data
    try {
      data = await payload(req)
    } catch {
      return send(400)
    }
    cleanup()
    const hash = digest(
      req.headers.cookie
        ?.split(/;\s*/)
        .find((c) => c.startsWith(cookie + '='))
        ?.slice(cookie.length + 1) || '',
    )
    const setCookie = (id: string) =>
      res.setHeader(
        'Set-Cookie',
        cookie +
          '=' +
          id +
          '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
          (id ? 604800 : 0) +
          (secure ? '; Secure' : ''),
      )
    if (path === '/api/login' || path === '/api/register') {
      const parsed = credentials.safeParse(data)
      if (!parsed.success) return send(400)
      if (deriving >= 2) return send(429)
      const { name, password } = parsed.data
      const register = path === '/api/register'
      const user = db.prepare('SELECT * FROM users WHERE name=?').get(name)
      const salt = String(user?.salt ?? token())
      deriving++
      let key
      try {
        key = await derive(password, salt)
      } finally {
        deriving--
      }
      if (register) {
        if (
          !db
            .prepare('INSERT OR IGNORE INTO users(name,salt,password) VALUES(?,?,?)')
            .run(name, salt, key).changes
        )
          return send(409)
      } else if (!user || !timingSafeEqual(key, user.password as Uint8Array)) return send(401)
      const id = token()
      db.prepare('DELETE FROM sessions WHERE hash=?').run(hash)
      db.prepare('INSERT INTO sessions SELECT ?,id,? FROM users WHERE name=?').run(
        digest(id),
        Date.now() + 604800000,
        name,
      )
      setCookie(id)
      return send(200)
    }
    if (path === '/api/logout') {
      db.prepare('DELETE FROM sessions WHERE hash=?').run(hash)
      setCookie('')
      return send(200)
    }
    const user = db
      .prepare('SELECT id,name FROM users JOIN sessions ON owner=id WHERE hash=? AND expires>?')
      .get(hash, Date.now())
    if (!user) return send(401)
    if (path === '/api/me') {
      const keys = db
        .prepare(
          "SELECT id,label,scope,created,revoked,coalesce(sum(n),0) AS month,coalesce(sum(CASE WHEN day=? THEN n ELSE 0 END),0) AS today FROM keys LEFT JOIN usage ON id=key AND day>=date('now','-29 days') WHERE owner=? GROUP BY id ORDER BY id DESC",
        )
        .all(day(), user.id)
      return send(200, { name: user.name, keys, used: total.get(user.id, day())?.n })
    }
    if (path === '/api/create') {
      const input = z
        .strictObject({ label: z.string().trim().min(1).max(40), scope: z.string() })
        .safeParse(data)
      if (!input.success || !catalog.some((c) => c.id === input.data.scope)) return send(400)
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
    if (path === '/api/revoke') {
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
