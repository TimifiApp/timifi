import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { hash, rows } from './db.ts'
import { browser, enabled } from './browser.ts'
import { isPersonal } from './personal.ts'
import type { Ctx } from './config.ts'

function describe(agent: string) {
  const mobile = /Android|iPhone|iPad|CFNetwork|okhttp/i.test(agent)
  const os = /iPhone/i.test(agent)
    ? 'iPhone'
    : /iPad/i.test(agent)
      ? 'iPad'
      : /Android|okhttp/i.test(agent)
        ? 'Android'
        : /CFNetwork/i.test(agent)
          ? 'iOS'
          : /Windows/i.test(agent)
            ? 'Windows'
            : /Mac OS|Macintosh/i.test(agent)
              ? 'macOS'
              : /Linux/i.test(agent)
                ? 'Linux'
                : ''
  const client = /Edg\//i.test(agent)
    ? 'Edge'
    : /Firefox|FxiOS/i.test(agent)
      ? 'Firefox'
      : /SamsungBrowser/i.test(agent)
        ? 'Samsung Internet'
        : /Chrome|CriOS/i.test(agent)
          ? 'Chrome'
          : /Safari/i.test(agent)
            ? 'Safari'
            : /CFNetwork|okhttp/i.test(agent)
              ? 'تیمیفی'
              : ''
  return { label: [client, os].filter(Boolean).join(' · ') || 'دستگاه ناشناس', mobile }
}
export async function noteDevice(req: FastifyRequest, digest: string, time: number) {
  const { label, mobile } = describe(req.headers['user-agent'] || '')
  await rows(
    'INSERT INTO personal_devices(digest,label,mobile,seen) SELECT digest,?,?,? FROM sessions WHERE digest=? AND expires>? ON CONFLICT(digest) DO UPDATE SET seen=excluded.seen,label=excluded.label,mobile=excluded.mobile WHERE personal_devices.seen < ?',
    label,
    mobile ? 1 : 0,
    time,
    digest,
    time,
    time - 60000,
  )
}
const key = (digest: string) => hash('timifi-device:' + digest)
const digestFor = (req: FastifyRequest) => hash(req.headers.authorization!.slice(7))
async function active(ctx: Ctx) {
  return rows(
    'SELECT s.digest,s.expires,d.label,d.mobile,d.seen FROM sessions s LEFT JOIN personal_devices d ON s.digest=d.digest WHERE s.account=? AND s.expires>? ORDER BY s.expires DESC',
    ctx.name,
    Date.now(),
  )
}
export function devices(app: FastifyInstance, sessions: WeakMap<object, Ctx>, ttl: number) {
  app.get('/v1/sessions', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    const current = digestFor(req)
    const items = (await active(ctx)).map((row) => ({
      id: key(row.digest),
      current: row.digest === current,
      label: row.label || 'دستگاه ناشناس',
      mobile: !!row.mobile,
      created: Number(row.expires) - ttl,
      seen: Number(row.seen) || null,
      expires: Number(row.expires),
    }))
    return {
      items: items.sort(
        (a, b) => Number(b.current) - Number(a.current) || (b.seen || b.created) - (a.seen || a.created),
      ),
    }
  })
  app.post('/v1/sessions/revoke', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    const { id } = z
      .strictObject({ id: z.union([z.literal('others'), z.string().regex(/^[a-f0-9]{64}$/)]) })
      .parse(req.body)
    const current = digestFor(req)
    if (id === key(current))
      return r.code(409).send({ error: 'برای خروج از این دستگاه، از حساب من خارج شو.' })
    const found = id === 'others' ? null : (await active(ctx)).find((v) => key(v.digest) === id)
    if (id !== 'others' && !found) return r.code(404).send({ error: 'این نشست دیگر فعال نیست.' })
    const revoked = await rows(
      'DELETE FROM sessions WHERE account=? AND digest<>? AND expires>?' +
        (found ? ' AND digest=?' : '') +
        ' RETURNING digest',
      ctx.name,
      current,
      Date.now(),
      ...(found ? [found.digest] : []),
    )
    for (const item of revoked) {
      await rows('DELETE FROM push_devices WHERE session=?', item.digest)
      if (enabled(ctx)) await browser(ctx, { op: 'logout' }, item.digest).catch(() => {})
    }
    return { count: revoked.length }
  })
}
