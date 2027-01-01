import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createRequire } from 'node:module'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { generateSecret, generateURI, verifySync } from 'otplib'
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import { z } from 'zod'
import { one, rows, hash, token } from './db.ts'
import { context, type Ctx } from './config.ts'
import { isPersonal } from './personal.ts'
import { googleLogin, googleAccess } from './google.ts'

const qr = createRequire(import.meta.url)('qrcode') as {
  toDataURL: (uri: string, options: { width: number; margin: number }) => Promise<string>
}
const rpID = 'timifi.ir'
const origins = new Set(['https://my.timifi.ir', 'https://timifi.ir', 'https://staging.timifi.ir'])
const handle = Buffer.from(hash('timifi.ir/personal/owner'), 'hex')
const otpCode = z.string().regex(/^\d{6}$/)
const challengeTTL = 120000
const freshTTL = 300000
function protect(secret?: string, box?: string) {
  const key = readFileSync(process.env.TIMIFI_OTP_KEY_FILE || '/etc/timifi/personal/login.key')
  const aad = Buffer.from('timifi.personal.owner.totp.v1')
  if (secret) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(aad)
    const content = Buffer.concat([cipher.update(secret, 'ascii'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64')
  }
  const data = Buffer.from(box!, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
  cipher.setAAD(aad)
  cipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('ascii')
}
function check(secret: string, code: string) {
  const result = verifySync({ secret, token: code, epochTolerance: 30 })
  return result.valid && 'timeStep' in result ? result.timeStep : undefined
}
async function redeem(account: string, code: string) {
  const entry = await one('SELECT secret,backups FROM personal_otp WHERE account=?', account)
  if (!entry) return false
  if (code.length === 6) {
    const step = check(protect(undefined, entry.secret), code)
    if (step === undefined) return false
    return !!(await one(
      'UPDATE personal_otp SET last_step=? WHERE account=? AND secret=? AND last_step<? RETURNING account',
      step,
      account,
      entry.secret,
      step,
    ))
  }
  const backup: string[] = JSON.parse(entry.backups)
  const digest = hash(code)
  if (!backup.includes(digest)) return false
  const rest = JSON.stringify(backup.filter((h) => h !== digest))
  return !!(await one(
    'UPDATE personal_otp SET backups=? WHERE account=? AND backups=? RETURNING account',
    rest,
    account,
    entry.backups,
  ))
}
type Challenge = { until: number; challenge: string; origin: string; session: string }
const proof = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{60}$/),
  response: z.object({ id: z.string().max(2048) }).passthrough(),
})
const unauth = { error: 'کد معتبر نیست یا قبلاً استفاده شده است.' }
const invalidKey = { error: 'تأیید کلید ورود انجام نشد. دوباره تلاش کن.' }
export function personalLogin(
  app: FastifyInstance,
  sessions: WeakMap<object, Ctx>,
  issue: (c: Ctx, req: FastifyRequest) => Promise<unknown>,
  ttl: number,
  googleKeys?: import('jose').JWTVerifyGetKey,
) {
  // Single API process: pending enrolments/challenges are deliberately lost on restart.
  const pending = new Map<string, Challenge>()
  const setup = new Map<string, { until: number; secret: string; attempts: number }>()
  const fresh = new Map<string, number>()
  const owner = () => {
    const c = context('owner')
    if (!isPersonal(c)) throw Error('DENIED')
    return c
  }
  function current(req: FastifyRequest) {
    const c = sessions.get(req)
    if (!c || !isPersonal(c)) throw Error('DENIED')
    return hash(req.headers.authorization!.slice(7))
  }
  function account(req: FastifyRequest) {
    current(req)
    return sessions.get(req)!
  }
  function prune() {
    const now = Date.now()
    for (const [id, p] of pending) if (p.until <= now) pending.delete(id)
    for (const [id, p] of setup) if (p.until <= now) setup.delete(id)
    for (const [id, until] of fresh) if (until <= now) fresh.delete(id)
  }
  function start(origin: string, session: string, options: { challenge: string }) {
    prune()
    if (pending.size >= 1024) throw Error('LOGIN_BUSY')
    const id = token()
    pending.set(id, { session, origin, challenge: options.challenge, until: Date.now() + challengeTTL })
    return { id, options }
  }
  function consume(id: string, req: FastifyRequest, session: string) {
    const p = pending.get(id)
    if (!p || p.session !== session || p.origin !== req.headers.origin || p.until <= Date.now()) return
    pending.delete(id)
    return p.challenge
  }
  async function recent(session: string) {
    prune()
    return (
      fresh.has(session) ||
      !!(await one(
        'SELECT account FROM sessions WHERE digest=? AND expires>?',
        session,
        Date.now() + ttl - freshTTL,
      ))
    )
  }
  let attempts = 0,
    windowEnd = 0
  function allowed() {
    const now = Date.now()
    if (now >= windowEnd) {
      windowEnd = now + 300000
      attempts = 0
    }
    return ++attempts <= 12
  }
  app.get('/v1/access', async (req) => {
    const session = current(req)
    const who = account(req)
    const otp = await one('SELECT account FROM personal_otp WHERE account=?', who.name)
    const keys = await rows(
      'SELECT id,created FROM personal_keys WHERE account=? ORDER BY created',
      who.name,
    )
    return {
      otp: !!otp,
      google: await googleAccess(who.name),
      member: who.member,
      keys: keys.map((k) => ({ id: k.id, created: Number(k.created) })),
      recent: await recent(session),
    }
  })
  app.post('/v1/access/setup', async (req, r) => {
    if (account(req).member) return r.code(403).send(invalidKey)
    const session = current(req)
    prune()
    if (await one('SELECT account FROM personal_otp WHERE account=?', owner().name))
      return r.code(409).send({ error: 'Authenticator قبلاً فعال شده است.' })
    const secret = generateSecret()
    const uri = generateURI({ issuer: 'Timifi', label: 'Personal', secret })
    setup.set(session, { secret, attempts: 0, until: Date.now() + freshTTL })
    return { secret, image: await qr.toDataURL(uri, { width: 400, margin: 4 }) }
  })
  app.post('/v1/access/confirm', async (req, r) => {
    if (account(req).member) return r.code(403).send(invalidKey)
    const session = current(req)
    const { code } = z.strictObject({ code: otpCode }).parse(req.body)
    const p = setup.get(session)
    if (!p || p.until <= Date.now() || ++p.attempts > 5) {
      setup.delete(session)
      return r.code(409).send({ error: 'مهلت اتصال تمام شد. یک کد QR جدید بگیر.' })
    }
    const step = check(p.secret, code)
    if (step === undefined) return r.code(400).send(unauth)
    setup.delete(session)
    const backups = Array.from({ length: 6 }, () => randomBytes(10).toString('hex'))
    const saved = await one(
      'INSERT INTO personal_otp(account,secret,last_step,backups) VALUES(?,?,?,?) ON CONFLICT(account) DO NOTHING RETURNING account',
      owner().name,
      protect(p.secret),
      step,
      JSON.stringify(backups.map(hash)),
    )
    if (!saved) return r.code(409).send({ error: 'Authenticator قبلاً فعال شده است.' })
    fresh.set(session, Date.now() + freshTTL)
    return { backups }
  })
  app.post('/v1/login/code', async (req, r) => {
    const { code } = z
      .strictObject({ code: z.union([otpCode, z.string().regex(/^[a-f0-9]{20}$/)]) })
      .parse(req.body)
    if (!allowed()) return r.code(429).send({ error: 'چند دقیقه بعد دوباره تلاش کن.' })
    const c = owner()
    if (!(await redeem(c.name, code))) return r.code(401).send(unauth)
    return issue(c, req)
  })
  async function stepUp(req: FastifyRequest) {
    const session = current(req)
    if (await recent(session)) return session
    const code = otpCode.safeParse((req.body as { code?: unknown })?.code)
    if (
      account(req).member ||
      !code.success ||
      !allowed() ||
      !(await redeem(account(req).name, code.data))
    )
      return
    fresh.set(session, Date.now() + freshTTL)
    return session
  }
  googleLogin(app, { origins, issue, current, stepUp, account }, googleKeys)
  app.post('/v1/access/options', async (req, r) => {
    const origin = req.headers.origin
    if (!origin || !origins.has(origin)) return r.code(403).send(invalidKey)
    const session = await stepUp(req)
    if (!session)
      return r.code(403).send({ error: 'کد تازهٔ Authenticator را وارد کن یا دوباره وارد حساب شو.' })
    const who = account(req)
    const keys = await rows('SELECT id FROM personal_keys WHERE account=?', who.name)
    if (keys.length >= 10) return r.code(400).send({ error: 'ابتدا یکی از کلیدهای قبلی را حذف کن.' })
    const options = await generateRegistrationOptions({
      rpName: 'Timifi',
      rpID,
      userName: who.member ? 'Timifi ' + who.name.slice(-6) : 'Timifi Personal',
      userID: who.member ? Buffer.from(hash('timifi.ir/personal/' + who.name), 'hex') : handle,
      timeout: 90000,
      attestationType: 'none',
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      excludeCredentials: keys.map((k) => ({ id: k.id })),
    })
    return start(origin, session, options)
  })
  app.post('/v1/access/register', async (req, r) => {
    const { id, response } = proof.parse(req.body)
    const expectedChallenge = consume(id, req, current(req))
    if (!expectedChallenge) return r.code(400).send(invalidKey)
    const verified = await verifyRegistrationResponse({
      response: response as unknown as Parameters<typeof verifyRegistrationResponse>[0]['response'],
      expectedRPID: rpID,
      expectedChallenge,
      expectedOrigin: req.headers.origin!,
      requireUserVerification: true,
    }).catch(() => null)
    if (!verified?.verified) return r.code(400).send(invalidKey)
    const c = verified.registrationInfo.credential
    const saved = await one(
      'INSERT INTO personal_keys(id,account,public_key,counter,created) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id',
      c.id,
      account(req).name,
      Buffer.from(c.publicKey).toString('base64'),
      c.counter,
      Date.now(),
    )
    if (!saved) return r.code(409).send({ error: 'این کلید قبلاً ثبت شده است.' })
    return { ok: true }
  })
  app.post('/v1/access/remove', async (req, r) => {
    const { id } = z.object({ id: z.string().max(2048) }).parse(req.body)
    if (!(await stepUp(req)))
      return r.code(403).send({ error: 'کد تازهٔ Authenticator لازم است یا دوباره وارد حساب شو.' })
    await rows('DELETE FROM personal_keys WHERE account=? AND id=?', account(req).name, id)
    return { ok: true }
  })
  app.post('/v1/login/options', async (req, r) => {
    const origin = req.headers.origin
    if (!origin || !origins.has(origin)) return r.code(403).send(invalidKey)
    return start(
      origin,
      '',
      await generateAuthenticationOptions({ rpID, timeout: 90000, userVerification: 'required' }),
    )
  })
  app.post('/v1/login/passkey', async (req, r) => {
    const { id, response } = proof.parse(req.body)
    const expectedChallenge = consume(id, req, '')
    if (!expectedChallenge) return r.code(401).send(invalidKey)
    const key = await one('SELECT * FROM personal_keys WHERE id=?', response.id)
    if (!key) return r.code(401).send(invalidKey)
    const c = context(key.account)
    if (!isPersonal(c)) return r.code(401).send(invalidKey)
    const result = await verifyAuthenticationResponse({
      response: response as unknown as Parameters<typeof verifyAuthenticationResponse>[0]['response'],
      expectedChallenge,
      expectedOrigin: req.headers.origin!,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: key.id,
        publicKey: new Uint8Array(Buffer.from(key.public_key, 'base64')),
        counter: Number(key.counter),
      },
    }).catch(() => null)
    if (!result?.verified) return r.code(401).send(invalidKey)
    const valid = await one(
      'UPDATE personal_keys SET counter=? WHERE id=? AND counter=? AND account=? RETURNING id',
      result.authenticationInfo.newCounter,
      key.id,
      key.counter,
      c.name,
    )
    if (!valid) return r.code(401).send(invalidKey)
    return issue(c, req)
  })
}
