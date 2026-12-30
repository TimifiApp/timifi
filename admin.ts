import Fastify from 'fastify'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { load, save, linkSchema } from './config.ts'
import { discover } from './mcp.ts'
import { rows } from './db.ts'
import { z } from 'zod'
const qr = createRequire(import.meta.url)('qrcode')
export function admin(pair: (name: string) => Promise<any>) {
  const app = Fastify({ logger: false })
  app.addHook('onRequest', async (req, r) => {
    const host = req.headers.host
    r.header('cache-control', 'no-store')
      .header('X-Frame-Options', 'DENY')
      .header(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'",
      )
    if (
      !['127.0.0.1:4391', 'localhost:4391'].includes(host || '') ||
      (req.method === 'POST' &&
        (req.headers.origin !== 'http://' + host || req.headers['x-timifi'] !== 'local'))
    )
      return r.code(403).send()
  })
  app.setErrorHandler((e: any, _req, r) =>
    r
      .code(400)
      .send({
        error:
          e instanceof z.ZodError
            ? e.issues.map((i: any) => i.path.join('.') + ' ' + i.message).join(' · ')
            : 'تنظیمات، نام حساب، کلید یا اتصال را بررسی کن.',
      }),
  )
  app.get('/', (_, r) => r.type('text/html; charset=utf-8').send(readFileSync('dashboard.html')))
  app.get('/setup', async () => {
    const address = process.env.EXPO_LAN_URL
    return {
      config: load(),
      address,
      qr: address ? await qr.toDataURL(address, { width: 228, margin: 2 }) : null,
    }
  })
  app.post('/save', (req) => {
    save(req.body)
    return { ok: true }
  })
  app.post('/discover', (req) => discover(linkSchema.parse(req.body)))
  app.post('/pin', (req) => pair(z.object({ account: z.string() }).parse(req.body).account))
  app.post('/revoke', async (req) => {
    const a = z.object({ account: z.string() }).parse(req.body).account
    await rows('DELETE FROM sessions WHERE account=?', a)
    await rows('DELETE FROM codes WHERE account=?', a)
    return { ok: true }
  })
  return app
}
