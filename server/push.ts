import { readFileSync } from 'node:fs'
import { z } from 'zod'
import webpush from 'web-push'
import { rows, one, hash } from './db.ts'
import type { Ctx } from './config.ts'
export function config() {
  try {
    const cfg = JSON.parse(
      readFileSync(process.env.TIMIFI_PUSH_KEY_FILE || '/etc/timifi/personal/push.json', 'utf8'),
    )
    return {
      subject: 'https://timifi.ir',
      publicKey: String(cfg.publicKey),
      privateKey: String(cfg.privateKey),
    }
  } catch {
    return null
  }
}
export function pushPublicKey() {
  return config()?.publicKey || null
}
export const destination = z
  .string()
  .max(3000)
  .url()
  .refine((s) => {
    try {
      const u = new URL(s)
      return (
        u.protocol === 'https:' &&
        !u.port &&
        !u.username &&
        !u.password &&
        !u.hash &&
        /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(
          u.hostname,
        )
      )
    } catch {
      return false
    }
  })
export const subscription = z.object({
  endpoint: destination,
  keys: z.object({ p256dh: z.base64url().max(140), auth: z.base64url().max(64) }),
})
export async function setPush(ctx: Ctx, session: string, body: unknown) {
  const { sub } = z.strictObject({ sub: subscription.nullable() }).parse(body)
  if (sub) {
    if (!config()) throw Error('NO_PUSH')
    await rows(
      'INSERT INTO push_devices(id,account,generation,session,subscription) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET session=excluded.session,subscription=excluded.subscription,generation=excluded.generation',
      hash(sub.endpoint),
      ctx.name,
      ctx.generation,
      session,
      JSON.stringify(sub),
    )
  } else await rows('DELETE FROM push_devices WHERE session=?', session)
}
// An answer that nobody has read a few seconds after it is ready is worth an alert.
export function announce(ctx: Ctx, id: string, room: string, send = notify, delay = 8000) {
  if (send === notify && !config()) return
  setTimeout(async () => {
    try {
      const j = await one('SELECT status,unread FROM jobs WHERE id=? AND account=?', id, ctx.name)
      if (j && (Number(j.unread) === 1 || j.status === 'review')) await send(ctx, id, room)
    } catch {
      console.warn('Answer alert failed')
    }
  }, delay).unref()
}
export async function notify(ctx: Ctx, id: string, room?: string) {
  const vapidDetails = config()
  if (!vapidDetails) return
  await rows(
    'DELETE FROM push_devices WHERE NOT EXISTS (SELECT 1 FROM sessions s WHERE s.digest=push_devices.session AND s.expires>?)',
    Date.now(),
  )
  const clients = await rows(
    'SELECT * FROM push_devices WHERE account=? AND generation=? LIMIT 25',
    ctx.name,
    ctx.generation,
  )
  await Promise.allSettled(
    clients.map(async (c) => {
      try {
        const sub = subscription.parse(JSON.parse(c.subscription))
        await webpush.sendNotification(sub, JSON.stringify({ id, room }), {
          TTL: 7200,
          timeout: 8000,
          vapidDetails,
        })
      } catch (e) {
        if ([404, 410].includes((e as { statusCode: number }).statusCode))
          await rows('DELETE FROM push_devices WHERE id=? AND session=?', c.id, c.session)
      }
    }),
  )
}
