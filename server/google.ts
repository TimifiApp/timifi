import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { z } from 'zod'
import { context, type Ctx } from './config.ts'
import { one, rows, hash, token } from './db.ts'
import { isPersonal } from './personal.ts'

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), {
  timeoutDuration: 5500,
  cooldownDuration: 30000,
})
function client() {
  const id = process.env.TIMIFI_GOOGLE_CLIENT_ID || ''
  return /^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(id) ? id : null
}
type Guard = {
  origins: Set<string>
  issue: (ctx: Ctx, req: FastifyRequest) => Promise<unknown>
  account: (req: FastifyRequest) => Ctx
  current: (req: FastifyRequest) => string
  stepUp: (req: FastifyRequest) => Promise<string | undefined>
}
const identity = z.object({
  sub: z.string().min(1).max(255),
  email: z.email().max(320),
  email_verified: z.literal(true),
  nonce: z.string(),
  azp: z.string().optional(),
})
const body = z.strictObject({
  challenge: z.string().regex(/^[a-f0-9]{60}$/),
  credential: z.string().min(100).max(16000),
  code: z.string().max(6).optional(),
})
export async function googleAccess(account: string) {
  const link = await one('SELECT email FROM personal_google WHERE account=?', account)
  return { enabled: !!client(), email: link?.email || null }
}
export function googleLogin(app: FastifyInstance, g: Guard, getKeys: JWTVerifyGetKey = keys) {
  const challenges = new Map<string, { origin: string; session: string; until: number }>()
  const invalid = { error: 'ورود با گوگل تأیید نشد. دوباره تلاش کن.' }
  for (const link of [false, true]) {
    const path = link ? '/v1/access/google' : '/v1/login/google'
    app.post(path + '/options', async (req, r) => {
      const origin = req.headers.origin
      if (!origin || !g.origins.has(origin)) return r.code(403).send(invalid)
      const id = client()
      if (!id) return { clientId: null }
      if (link && g.account(req).name !== 'owner') return r.code(403).send(invalid)
      const time = Date.now()
      for (const [n, x] of challenges) if (x.until <= time) challenges.delete(n)
      if (challenges.size >= 1500) return r.code(429).send(invalid)
      const challenge = token()
      challenges.set(challenge, { origin, session: link ? g.current(req) : '', until: time + 600000 })
      return { clientId: id, challenge }
    })
    app.post(path, async (req, r) => {
      const input = body.parse(req.body),
        id = client(),
        ch = challenges.get(input.challenge)
      if (
        !id ||
        !ch ||
        ch.until <= Date.now() ||
        ch.origin !== req.headers.origin ||
        ch.session !== (link ? g.current(req) : '')
      )
        return r.code(403).send(invalid)
      challenges.delete(input.challenge)
      let payload
      try {
        const verified = await jwtVerify(input.credential, getKeys, {
          algorithms: ['RS256'],
          issuer: ['https://accounts.google.com', 'accounts.google.com'],
          audience: id,
          requiredClaims: ['iat', 'exp', 'nonce', 'sub'],
          maxTokenAge: '10m',
          clockTolerance: 10,
        })
        payload = identity.parse(verified.payload)
        if (payload.nonce !== input.challenge || (payload.azp && payload.azp !== id))
          return r.code(403).send(invalid)
      } catch {
        return r.code(403).send(invalid)
      }
      // Identity comes from the verified, stable subject. Email is only a display label.
      const subject = hash('google:' + payload.sub)
      if (link) {
        if (g.account(req).name !== 'owner' || !(await g.stepUp(req)))
          return r
            .code(403)
            .send({ error: 'برای اتصال گوگل، دوباره وارد تیمیفی شو یا کد تازهٔ Authenticator را بده.' })
        const linked = await one(
          'INSERT INTO personal_google(account,subject,email,created) VALUES(?,?,?,?) ON CONFLICT DO NOTHING RETURNING account',
          'owner',
          subject,
          payload.email,
          Date.now(),
        )
        if (!linked)
          return r
            .code(409)
            .send({ error: 'این حساب قبلاً متصل شده است. حساب‌ها خودکار ادغام نمی‌شوند.' })
        return { ok: true }
      }
      // A first login always creates a separate member. Never bootstrap an owner by email.
      const member = 'g_' + token().slice(0, 28)
      const row = await one(
        'INSERT INTO personal_google(account,subject,email,created) VALUES(?,?,?,?) ON CONFLICT(subject) DO UPDATE SET email=excluded.email RETURNING account',
        member,
        subject,
        payload.email,
        Date.now(),
      )
      const ctx = context(row.account)
      if (!isPersonal(ctx)) return r.code(403).send(invalid)
      return g.issue(ctx, req)
    })
  }
  app.post('/v1/access/google/remove', async (req, r) => {
    if (g.account(req).name !== 'owner' || !(await g.stepUp(req)))
      return r
        .code(403)
        .send({ error: 'برای قطع اتصال، دوباره وارد شو یا کد تازهٔ Authenticator را بده.' })
    await rows('DELETE FROM personal_google WHERE account=?', 'owner')
    return { ok: true }
  })
}
