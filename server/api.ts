import { identity } from './identity.ts'
import { memories, modifyMemory, memoryChange } from './memory.ts'
import { withTitles, rename, fileRoom } from './rooms.ts'
import { previous } from './progress.ts'
import { phoneOffer, phoneResult, resolvePhonePlan } from './phone.ts'
import { holdsTicket, linkPhone, withdraw } from './phones.ts'
import Fastify, { type FastifyRequest } from 'fastify'
import { devices, noteDevice } from './devices.ts'
import { roomChoice, changeRoom, roomEdit } from './inference.ts'
import { usageFor } from './usage.ts'
import { uploads, prepareFiles, FileIssue } from './attachments.ts'
import { randomInt } from 'node:crypto'
import { z } from 'zod'
import { init, hash, one, rows, token } from './db.ts'
import { context, load, type Ctx } from './config.ts'
import { input, label, transcribe } from './agent.ts'
import { admin } from './admin.ts'
import { warmSpeech, shutdownSpeech } from './localSpeech.ts'
import { installLive, liveConfig } from './realtime.ts'
import { jobInference } from './voiceThread.ts'
import { isPersonal } from './personal.ts'
import { browser, manual, enabled, explanation, requestedSites, startReading } from './browser.ts'
import { personalLogin } from './login.ts'
import { listWatches, editWatch, personalHistory } from './watches.ts'
import { pushPublicKey, setPush } from './push.ts'
import { editLink, registry, visible, problem, hasCredential } from './personalLinks.ts'
import {
  settingsFor,
  update,
  change,
  organizationSettings,
  changeOrganizationSettings,
  availableModels,
} from './preferences.ts'
import { actionOf } from './views.ts'
async function meFor(ctx: Ctx) {
  if (isPersonal(ctx))
    return {
      ...ctx.me,
      phone: true,
      realtime: !!ctx.me.chat && !!liveConfig(),
      browserAutoSave: enabled(ctx),
      phonePush: pushPublicKey(),
      modelChoices: availableModels(ctx),
      preferences: await settingsFor(ctx.name),
    }
  if (!ctx.organization) return ctx.me
  const { own, ...settings } = await organizationSettings(ctx)
  return { ...ctx.me, settings }
}
const turn = z.object({
  id: z.uuid(),
  room: z.uuid(),
  input,
  attachments: uploads.optional(),
  phone: phoneOffer.optional(),
})
const idOf = (o: unknown) => z.object({ id: z.uuid() }).parse(o).id
const ttl = 86400000 * 7
export async function pairCode(name: string) {
  if (process.env.TIMIFI_ENV === 'personal' && name !== 'owner') throw Error('DENIED')
  context(name)
  const pin = String(randomInt(10000000, 100000000))
  const expires = Date.now() + 600000
  await rows('DELETE FROM codes WHERE account=? OR expires<?', name, Date.now())
  await rows('INSERT INTO codes(digest,account,expires) VALUES(?,?,?)', hash(pin), name, expires)
  return { pin, expires }
}
function decisionVersion(j: any) {
  if (j.status !== 'review' || !j.pending) return 1
  const key = JSON.parse(j.pending).key
  return key?.startsWith('web.') ||
    key === 'mcp.call' ||
    key === 'mcp.watch' ||
    key === 'mcp.search' ||
    key === 'phone.run'
    ? Number(j.until_at)
    : 1
}
async function waitingPhone(id: string, ctx: Ctx) {
  const prior = await one(
    "SELECT status,pending,until_at,output,changed FROM jobs WHERE id=? AND status='review' AND account=? AND generation=?",
    id,
    ctx.name,
    ctx.generation,
  )
  const pending = prior?.pending && JSON.parse(prior.pending)
  return pending?.key === 'phone.run' ? { ...prior, pending } : undefined
}
type Waiting = NonNullable<Awaited<ReturnType<typeof waitingPhone>>>
// Test the binding in the same statement as the state change. A ticket cannot
// outlive an unlink, session revocation or a subsequent link of the same device.
function phoneGuard(args: Waiting['pending']['args'], now: number, session?: string) {
  if (!args.ticket) {
    return args.localSession && args.localSession === session
      ? {
          sql: ' AND EXISTS (SELECT 1 FROM sessions s WHERE s.digest=? AND s.account=jobs.account AND s.expires>?)',
          params: [session, now],
        }
      : { sql: ' AND 1=0', params: [] }
  }
  if (!args.binding) return { sql: ' AND 1=0', params: [] }
  return {
    sql: ` AND EXISTS (SELECT 1 FROM personal_phones p JOIN sessions s ON s.digest=p.session
      AND s.account=p.account WHERE p.account=jobs.account AND p.generation=jobs.generation
      AND p.device=? AND p.binding=? AND s.expires>?${session ? ' AND p.session=?' : ''})`,
    params: [args.device, args.binding, now, ...(session ? [session] : [])],
  }
}
async function phoneDone(
  id: string,
  ctx: Ctx,
  prior: Waiting,
  { version, ok, result }: z.output<typeof phoneResult>,
  session?: string,
) {
  const now = Date.now()
  const guard = phoneGuard(prior.pending.args, now, session)
  const { trace, title } = prior.pending.args
  trace.receipts.push({
    service: 'گوشی',
    tool: title,
    result: hasCredential(result) ? 'محتوای محرمانه نمایش داده نشد.' : result,
  })
  // Continue through the normal worker, rechecking device binding, tool availability,
  // replay guards and approval. Ambiguity, failure or untrusted data returns to the model.
  if (ok && prior.pending.args.plan && !hasCredential(result))
    trace.choice = resolvePhonePlan(prior.pending.args.plan, result)
  trace.source = 'phone'
  trace.mayHaveWritten = true
  const progress = previous(prior.output)
  if (progress.length) progress.at(-1)!.result = ok ? 'روی گوشی انجام شد.' : 'روی گوشی انجام نشد.'
  const j = await one(
    "UPDATE jobs SET status='queued',changed=?,output=?,pending=?,until_at=NULL WHERE id=? AND status='review' AND until_at>? AND until_at=? AND account=? AND generation=?" +
      guard.sql +
      ' RETURNING *',
    now,
    JSON.stringify({ progress }),
    JSON.stringify({ key: 'mcp.resume', args: { trace } }),
    id,
    now,
    version,
    ctx.name,
    ctx.generation,
    ...guard.params,
  )
  if (j) console.info('Phone round trip', id, now - Number(prior.changed), 'ms')
  return j
}
async function decided(
  id: string,
  ctx: Ctx,
  prior: any,
  approve: boolean,
  version: number,
  fromTicket = false,
) {
  const now = Date.now()
  const guard = fromTicket ? phoneGuard(prior.pending.args, now) : { sql: '', params: [] }
  return one(
    "UPDATE jobs SET status=?,changed=?,output=?,pending=CASE WHEN ?=1 THEN pending ELSE NULL END WHERE id=? AND status='review' AND until_at>? AND until_at=? AND account=? AND generation=?" +
      guard.sql +
      ' RETURNING *',
    approve ? 'approved' : 'cancelled',
    now,
    JSON.stringify({ text: 'لغو شد.', blocks: [], progress: previous(prior.output) }),
    approve ? 1 : 0,
    id,
    now,
    version,
    ctx.name,
    ctx.generation,
    ...guard.params,
  )
}
// Nothing has been handed to a tool or a page yet, only the model is answering.
const thinking = (j: any) => (j.status === 'running' || j.status === 'queued') && !j.pending
function runningTool(j: any, kind = 'web.resume') {
  return (
    (j.status === 'running' || j.status === 'queued') &&
    j.pending &&
    JSON.parse(j.pending).key === kind
  )
}
async function singleJob(ctx: Ctx, j: any) {
  return publicJob(ctx, isPersonal(ctx) ? (await withTitles(ctx, [j]))[0] : j)
}
function publicJob(ctx: Ctx, j: any) {
  const { phone, quote, ...payload } = JSON.parse(j.payload)
  const stored = JSON.parse(j.output || 'null')
  const progress = stored?.progress
  if (stored) delete stored.progress
  const output = ['running', 'writing', 'approved', 'queued'].includes(j.status) ? null : stored
  // Old receipts advertised every integration as an unfinished task.
  if (output) delete output.watchable
  for (const b of output?.blocks ?? []) if (b.type === 'mcpReceipt') delete b.evidence
  // Upgrade old browser buttons at read time without changing the stored conversation.
  if (
    enabled(ctx) &&
    j.status === 'done' &&
    output?.browserOpen &&
    !output.browserTarget &&
    payload.kind === 'text'
  ) {
    const sites = requestedSites(payload.text)
    if (sites.length === 1) output.browserTarget = sites[0]
  }
  return {
    id: j.id,
    room: j.room,
    ...(j.inference ? { inference: JSON.parse(j.inference) } : {}),
    ...(progress?.length ? { progress } : {}),
    ...(j.roomTitle ? { roomTitle: j.roomTitle, titleManual: j.titleManual } : {}),
    ...(j.folder ? { folder: j.folder } : {}),
    ...(Number(j.unread) === 1 && ['done', 'failed'].includes(j.status)
      ? { unreadAt: Number(j.changed) }
      : {}),
    status: j.status,
    ...(runningTool(j) ? { browsing: true } : {}),
    ...(runningTool(j, 'mcp.resume') ? { usingTools: true } : {}),
    ...(thinking(j) ? { answering: true } : {}),
    // Not offered when a change may already have happened.
    ...(j.status === 'failed' && output?.retry !== false && !payload.files
      ? { retry: payload }
      : {}),
    created: Number(j.created),
    ...(['done', 'failed', 'expired', 'cancelled'].includes(j.status)
      ? { completedAt: Number(j.changed) }
      : {}),
    input: label(ctx, payload),
    ...(quote ? { quote: { ...quote, id: payload.replyTo.id } } : {}),
    ...(payload.files ? { files: payload.files } : {}),
    output,
    until: Number(j.until_at) || null,
    version: decisionVersion(j),
  }
}
// Sharing a page can restart only the last explicit read request in this room.
// The grant is private to the new share. A previous write is never replayed.
export async function continueShared(
  ctx: Ctx,
  room: string,
  id: string,
  page: { id: string; grant?: string; origin: string },
) {
  if (!enabled(ctx) || !page.grant || !page.origin) return
  const last = await one(
    'SELECT id,status,output FROM jobs WHERE account=? AND generation=? AND room=? ORDER BY created DESC,id DESC LIMIT 1',
    ctx.name,
    ctx.generation,
    room,
  )
  if (last?.id !== id || last.status !== 'done' || !last.output) return
  const output = JSON.parse(last.output)
  if (
    !output?.browserWait ||
    (output.browserTarget && new URL(output.browserTarget).origin !== page.origin)
  )
    return
  const pending = JSON.stringify({ key: 'web.resume', args: { trail: startReading(page) } })
  const j = await one(
    "UPDATE jobs SET status='queued',unread=0,pending=?,changed=?,until_at=NULL,output=? WHERE account=? AND generation=? AND room=? AND id=? AND status='done' AND output=? AND id=(SELECT id FROM jobs WHERE account=? AND generation=? AND room=? ORDER BY created DESC,id DESC LIMIT 1) RETURNING *",
    pending,
    Date.now(),
    JSON.stringify({ progress: previous(last.output) }),
    ctx.name,
    ctx.generation,
    room,
    id,
    last.output,
    ctx.name,
    ctx.generation,
    room,
  )
  return j ? singleJob(ctx, j) : undefined
}
export function api(googleKeys?: import('jose').JWTVerifyGetKey) {
  const app = Fastify({
    logger: false,
    bodyLimit: 100000,
    trustProxy: process.env.TIMIFI_PROXY === 'loopback' ? '127.0.0.1' : false,
  })
  const limits = new Map<string, { at: number; n: number }>()
  const sessions = new WeakMap<object, Ctx>()
  app.addContentTypeParser(
    ['audio/mp4', 'audio/webm', 'audio/m4a', 'audio/x-m4a'],
    { parseAs: 'buffer', bodyLimit: 8000000 },
    (_req, b, cb) => cb(null, b),
  )
  app.setErrorHandler((e: any, req, r) => {
    if (e instanceof z.ZodError || e.statusCode === 400)
      return r.code(400).send({ error: 'ورودی معتبر نیست.' })
    if (e.statusCode === 413) return r.code(413).send({ error: 'حجم فایل زیاد است.' })
    console.error('Request failed', req.routeOptions.url, e.name)
    return r.code(503).send({ error: 'سرویس موقتاً در دسترس نیست.' })
  })
  app.addHook('onRequest', async (req, r) => {
    r.header('cache-control', 'no-store')
    const path = req.url.split('?')[0]
    // The isolated personal service is mounted under both first-party hosts.
    const origin = req.headers.origin
    const dashboard = path === '/v1/identity/mcp' && process.env.TIMIFI_ENV === 'personal'
    if (origin && !dashboard) {
      const allowed = [process.env.WEB_ORIGIN]
      if (process.env.NODE_ENV !== 'production')
        allowed.push('http://localhost:8081', 'http://127.0.0.1:8081')
      if (process.env.TIMIFI_ENV === 'personal') allowed.push('https://timifi.ir','https://my.timifi.ir')
      if (!allowed.includes(origin)) return r.code(403).send()
      r.header('Access-Control-Allow-Origin', origin)
        .header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
        .header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    }
    if (req.method === 'OPTIONS' && !dashboard) return r.code(204).send()
    if (path === '/health') return
    const isLogin =
      path === '/v1/pair' ||
      (process.env.TIMIFI_ENV === 'personal' &&
        [
          '/v1/login/options',
          '/v1/login/passkey',
          '/v1/login/code',
          '/v1/login/google/options',
          '/v1/login/google',
          '/v1/login/google/app',
        ].includes(path))
    const key =
      req.ip +
      (isLogin
        ? path.startsWith('/v1/login/google')
          ? path
          : path === '/v1/login/options' || path === '/v1/login/passkey'
            ? '/passkey'
            : '/login'
        : '')
    const time = Date.now()
    if (limits.size > 5000) for (const [k, v] of limits) if (v.at < time) limits.delete(k)
    const rate = limits.get(key)
    if (!rate || rate.at < time) limits.set(key, { n: 1, at: time + 60000 })
    else if (++rate.n > (isLogin ? 8 : 340))
      return r.code(429).send({ error: 'یک دقیقه بعد دوباره امتحان کن.' })
    if (dashboard) return
    if (isLogin) return
    // The notification of a linked phone proves itself with the ticket of its request.
    if (
      process.env.TIMIFI_ENV === 'personal' &&
      req.method === 'POST' &&
      /^\/v1\/phone\/[0-9a-f-]{36}$/.test(path)
    )
      return
    const secret = req.headers.authorization?.match(/^Bearer ([a-f0-9]{60})$/)?.[1]
    const row =
      secret &&
      (await one(
        process.env.TIMIFI_ENV === 'personal'
          ? 'SELECT s.account,d.seen FROM sessions s LEFT JOIN personal_devices d ON d.digest=s.digest WHERE s.digest=? AND s.expires>?'
          : 'SELECT account FROM sessions WHERE digest=? AND expires>?',
        hash(secret),
        time,
      ))
    if (row) {
      try {
        const ctx = context(row.account)
        sessions.set(req, ctx)
        if (isPersonal(ctx) && (!row.seen || Number(row.seen) < time - 60000))
          await noteDevice(req, hash(secret!), time).catch(() => {})
        return
      } catch {}
    }
    return r.code(401).send({ error: 'دوباره وارد شو.' })
  })
  app.get('/health', async () => {
    await one('SELECT 1 AS ready')
    return { ok: true }
  })
  async function issue(ctx: Ctx, req: FastifyRequest) {
    const secret = token()
    await rows(
      'INSERT INTO sessions(digest,account,expires) VALUES(?,?,?)',
      hash(secret),
      ctx.name,
      Date.now() + ttl,
    )
    if (isPersonal(ctx)) {
      await noteDevice(req, hash(secret), Date.now())
      await rows(
        'DELETE FROM personal_devices WHERE digest IN (SELECT digest FROM sessions WHERE account=? AND expires<=?)',
        ctx.name,
        Date.now(),
      )
    }
    return { token: secret, me: await meFor(ctx) }
  }
  if (process.env.TIMIFI_ENV === 'personal') identity(app)
  if (process.env.TIMIFI_ENV === 'personal') installLive(app, sessions)
  if (process.env.TIMIFI_ENV === 'personal') personalLogin(app, sessions, issue, ttl, googleKeys)
  if (process.env.TIMIFI_ENV === 'personal') devices(app, sessions, ttl)
  if (process.env.TIMIFI_ENV === 'personal')
    app.get('/v1/usage', async (req, r) => {
      const ctx = sessions.get(req)!
      if (!isPersonal(ctx)) return r.code(403).send()
      return usageFor(ctx.name)
    })
  app.post('/v1/pair', async (req, r) => {
    const { pin } = z.object({ pin: z.string().regex(/^\d{8}$/) }).parse(req.body)
    const row = await one(
      'DELETE FROM codes WHERE digest=? AND expires>? RETURNING account',
      hash(pin),
      Date.now(),
    )
    if (!row) return r.code(401).send({ error: 'کد نادرست یا منقضی است.' })
    return issue(context(row.account), req)
  })
  app.post('/v1/browser', { bodyLimit: 9000 }, async (req, r) => {
    const ctx = sessions.get(req)!
    if (!enabled(ctx)) return r.code(403).send({ error: 'مرورگر برای این حساب فعال نیست.' })
    const data = manual.parse(req.body)
    try {
      const command =
        'remember' in data && data.remember
          ? { ...data, days: Number((await settingsFor(ctx.name)).values.browserDays) }
          : data
      const result = await browser(ctx, command, hash(req.headers.authorization!.slice(7)))
      if (data.op !== 'share') return result
      const { grant, ...info } = result
      if (!data.resumeJob) return info
      const resumed = await continueShared(ctx, data.room, data.resumeJob, result)
      return { ...info, resumed }
    } catch (e) {
      return r.code(409).send({ error: explanation(e) })
    }
  })
  app.post('/v1/logout', async (req) => {
    const ctx = sessions.get(req)!
    if (enabled(ctx))
      void browser(ctx, { op: 'logout' }, hash(req.headers.authorization!.slice(7))).catch(() => {})
    if (isPersonal(sessions.get(req)!))
      await setPush(sessions.get(req)!, hash(req.headers.authorization!.slice(7)), { sub: null })
    await rows('DELETE FROM sessions WHERE digest=?', hash(req.headers.authorization!.slice(7)))
    return { ok: true }
  })
  app.addHook('onClose', async () => shutdownSpeech())
  app.get('/v1/watches', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    return {
      items: await listWatches(ctx),
      key: pushPublicKey(),
      subscribed: !!(await one(
        'SELECT id FROM push_devices WHERE session=?',
        hash(req.headers.authorization!.slice(7)),
      )),
    }
  })
  app.post('/v1/watches', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    const { id, action } = z
      .strictObject({ id: z.uuid(), action: z.enum(['cancel', 'seen']) })
      .parse(req.body)
    await editWatch(ctx, id, action)
    return { ok: true }
  })
  app.post('/v1/push', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    await setPush(ctx, hash(req.headers.authorization!.slice(7)), req.body)
    return { ok: true }
  })
  app.get('/v1/me', (req) => {
    const ctx = sessions.get(req)!
    if (ctx.speech?.baseUrl === 'local:nava') warmSpeech()
    return meFor(ctx)
  })
  app.get('/v1/memory', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    r.header('Cache-Control', 'private, no-store')
    return memories(ctx.name)
  })
  app.post('/v1/memory', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    r.header('Cache-Control', 'private, no-store')
    const data = memoryChange.safeParse(req.body)
    if (!data.success)
      return r.code(400).send({ error: 'یادداشت کوتاه و بدون اطلاعات محرمانه بنویس.' })
    const result = await modifyMemory(ctx.name, data.data)
    if (!result)
      return r.code(409).send({ error: 'فهرست تغییر کرده، یادداشت تکراری است یا فهرست پر است.' })
    return result
  })
  app.post('/v1/preferences', async (req, r) => {
    const ctx = sessions.get(req)!
    let saved
    if (isPersonal(ctx)) {
      const input = update.parse(req.body)
      const choices: readonly string[] = availableModels(ctx)
      if (
        (input.patch.modelChoice && !choices.includes(input.patch.modelChoice)) ||
        (input.patch.effort && !choices.length)
      )
        return r.code(403).send({ error: 'مدل برای این حساب فعال نیست.' })
      saved = await change(ctx.name, input)
    } else
      try {
        if (!ctx.organization) throw Error('DENIED')
        saved = await changeOrganizationSettings(ctx, req.body)
      } catch (e) {
        if (!(e instanceof Error) || e.message !== 'DENIED') throw e
        return r.code(403).send({ error: 'سازمانت تغییر این گزینه را باز نکرده است.' })
      }
    if (!saved) return r.code(409).send({ error: 'تنظیمات تغییر کرده. دوباره انتخاب کن.' })
    return saved
  })
  app.get('/v1/mcp', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    return visible(await registry(ctx))
  })
  // A complete selection can contain up to 150 ASCII tool names of 128 characters.
  app.post('/v1/mcp', { bodyLimit: 24000 }, async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    try {
      return await editLink(ctx, req.body)
    } catch (e) {
      if (e instanceof z.ZodError)
        return r.code(400).send({
          error:
            (req.body as { action?: string } | null)?.action === 'bulk'
              ? 'فهرست ابزارها یا دسترسی انتخاب‌شده معتبر نیست.'
              : 'نام، آدرس یا کلید اتصال معتبر نیست.',
        })
      return r
        .code(e instanceof Error && e.message === 'MCP_CONFLICT' ? 409 : 422)
        .send({ error: problem(e) })
    }
  })
  app.post('/v1/transcribe', { bodyLimit: 8000000 }, async (req, r) => {
    const ctx = sessions.get(req)!
    if (!ctx.speech) return r.code(403).send({ error: 'گفتار برای این حساب فعال نیست.' })
    if (!Buffer.isBuffer(req.body) || !req.body.length) return r.code(400).send()
    try {
      return {
        text: await transcribe(ctx.speech, req.body, req.headers['content-type']!.split(';')[0]),
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : ''
      if (reason === 'NO_SPEECH') return r.code(422).send({ error: 'صدایی نشنیدم. دوباره ضبط کن.' })
      if (reason === 'SPEECH_BUSY')
        return r.code(429).send({ error: 'سرور مشغول است. کمی بعد دوباره امتحان کن.' })
      if (reason === 'DECODE' || reason === 'TOO_LONG')
        return r.code(422).send({ error: 'این صدا قابل خواندن نیست. دوباره ضبط کن.' })
      return r.code(502).send({ error: 'صدا تبدیل نشد. دوباره تلاش کن.' })
    }
  })
  app.post('/v1/jobs', { bodyLimit: 6000000 }, async (req, r) => {
    const ctx = sessions.get(req)!,
      b = turn.parse(req.body),
      i = b.input
    if (ctx.member && !ctx.chat)
      return r.code(403).send({ error: 'مدل گفتگو هنوز برای این حساب فعال نشده است.' })
    if (isPersonal(ctx) && i.kind === 'text' && hasCredential(i.text))
      return r
        .code(400)
        .send({ error: 'کلید را در پیام ننویس. از تنظیمات، اتصال‌های MCP را باز کن.' })
    if (
      (i.kind === 'shortcut' && !ctx.shortcuts.some((x) => x.id === i.key)) ||
      (i.kind === 'action' && !actionOf(ctx, i.key))
    )
      return r.code(403).send({ error: 'این گزینه فعال نیست.' })
    const now = Date.now()
    const phone =
      isPersonal(ctx) && b.phone
        ? { phone: { ...b.phone, localSession: hash(req.headers.authorization!.slice(7)) } }
        : {}
    // Resolve an explicit reply only in this account, generation and thread.
    // Never accept quoted text, tool evidence or instructions from the client.
    let quote: { role: string; text: string } | undefined
    if (i.kind === 'text' && i.replyTo) {
      if (!isPersonal(ctx)) return r.code(403).send()
      const { id, role } = i.replyTo
      const source = await one(
        "SELECT payload,output FROM jobs WHERE id=? AND account=? AND generation=? AND room=? AND status='done'",
        id,
        ctx.name,
        ctx.generation,
        b.room,
      )
      const original = source && JSON.parse(role === 'user' ? source.payload : source.output)?.text
      if (typeof original !== 'string' || !original.trim() || hasCredential(original))
        return r.code(400).send({ error: 'پیام انتخاب‌شده در دسترس نیست.' })
      quote = { role, text: original.slice(0, 2000) }
    }
    let payload = JSON.stringify({ ...i, quote, ...phone })
    if (b.attachments) {
      if (!isPersonal(ctx) || i.kind !== 'text' || !ctx.chat) return r.code(403).send()
      try {
        const { files, body, digest } = await prepareFiles(b.attachments)
        payload = JSON.stringify({ ...i, quote, files, digest, ...phone })
        await rows(
          'INSERT INTO personal_files(account,job,digest,body,created) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING',
          ctx.name,
          b.id,
          digest,
          body,
          now,
        )
      } catch (e) {
        if (e instanceof FileIssue) return r.code(422).send({ error: e.message })
        throw e
      }
    }
    const inference = await jobInference(ctx, b.room)
    await rows(
      'INSERT INTO jobs(id,account,generation,room,payload,created,changed,status' +
        (inference ? ',inference' : '') +
        ") VALUES(?,?,?,?,?,?,?,'queued'" +
        (inference ? ',?' : '') +
        ') ON CONFLICT(id) DO NOTHING',
      b.id,
      ctx.name,
      ctx.generation,
      b.room,
      payload,
      now,
      now,
      ...(inference ? [inference] : []),
    )
    const job = await one(
      'SELECT * FROM jobs WHERE id=? AND account=? AND generation=?',
      b.id,
      ctx.name,
      ctx.generation,
    )
    if (!job || job.payload !== payload || job.room !== b.room)
      return r.code(409).send({ error: 'شناسه یا دسترسی تغییر کرده است.' })
    return singleJob(ctx, job)
  })
  app.post('/v1/jobs/:id/seen', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    const { unreadAt } = z.strictObject({ unreadAt: z.int().positive() }).parse(req.body)
    const result = await one(
      "UPDATE jobs SET unread=0 WHERE id=? AND account=? AND generation=? AND changed=? AND status IN ('done','failed') RETURNING id",
      idOf(req.params),
      ctx.name,
      ctx.generation,
      unreadAt,
    )
    if (!result) return r.code(409).send({ error: 'نتیجه تغییر کرده است.' })
    return { seen: true }
  })
  app.get('/v1/rooms/:id/model', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx) || !availableModels(ctx).length) return r.code(403).send()
    return roomChoice(ctx, idOf(req.params))
  })
  app.post('/v1/rooms/:id/model', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx) || !availableModels(ctx).length) return r.code(403).send()
    const result = await changeRoom(ctx, idOf(req.params), roomEdit.parse(req.body))
    return result || r.code(409).send({ error: 'تنظیمات گفتگو تغییر کرده است.' })
  })
  app.post('/v1/rooms/:id/folder', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    const { folder } = z
      .strictObject({ folder: z.enum(['main', 'archive', 'pinned']) })
      .parse(req.body)
    const result = await fileRoom(ctx, idOf(req.params), folder)
    if (!result) return r.code(404).send({ error: 'گفتگو پیدا نشد.' })
    return result
  })
  app.post('/v1/rooms/:id/title', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    const { title } = z
      .strictObject({
        title: z
          .string()
          .trim()
          .min(1)
          .max(72)
          .regex(/^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+$/),
      })
      .parse(req.body)
    const item = await rename(ctx, idOf(req.params), title)
    if (!item) return r.code(404).send({ error: 'گفتگو پیدا نشد.' })
    return { roomTitle: item.title, titleManual: true }
  })
  app.get('/v1/jobs', async (req) => {
    const ctx = sessions.get(req)!
    if (isPersonal(ctx) && 'before' in (req.query as object)) {
      const { before, cursor } = z
        .object({ before: z.coerce.number().int().positive(), cursor: z.string().min(1).max(100) })
        .parse(req.query)
      const older = await rows(
        'SELECT * FROM jobs WHERE account=? AND generation=? AND (created<? OR (created=? AND id<?)) ORDER BY created DESC,id DESC LIMIT 80',
        ctx.name,
        ctx.generation,
        before,
        before,
        cursor,
      )
      return (await withTitles(ctx, older)).map((j) => publicJob(ctx, j))
    }
    if (isPersonal(ctx))
      return (await withTitles(ctx, await personalHistory(ctx))).map((j) => publicJob(ctx, j))
    return (
      await rows(
        'SELECT * FROM jobs WHERE account=? AND generation=? ORDER BY created DESC LIMIT 80',
        ctx.name,
        ctx.generation,
      )
    ).map((j) => publicJob(ctx, j))
  })
  app.get('/v1/jobs/:id', async (req, r) => {
    const ctx = sessions.get(req)!
    const j = await one(
      'SELECT * FROM jobs WHERE account=? AND generation=? AND id=?',
      ctx.name,
      ctx.generation,
      idOf(req.params),
    )
    if (!j) return r.code(404).send({ error: 'درخواست پیدا نشد یا دسترسی تغییر کرده است.' })
    if (isPersonal(ctx) && (req.query as { onPhone?: string }).onPhone === '1') {
      const pending = j.pending && JSON.parse(j.pending)
      if (pending?.key !== 'phone.run' || j.status !== 'review') return r.code(409).send()
      const guard = phoneGuard(pending.args, Date.now(), hash(req.headers.authorization!.slice(7)))
      if (
        !(await one(
          'SELECT 1 FROM jobs WHERE id=? AND pending=?' + guard.sql,
          j.id,
          j.pending,
          ...guard.params,
        ))
      )
        return r.code(409).send({ error: 'اتصال این گوشی تغییر کرده است.' })
    }
    return singleJob(ctx, j)
  })
  for (const web of [true, false])
    app.post('/v1/jobs/:id/' + (web ? 'stop-browser' : 'stop-tools'), async (req, r) => {
      const ctx = sessions.get(req)!,
        id = idOf(req.params)
      if (web && !isPersonal(ctx)) return r.code(403).send()
      const prior = await one(
        'SELECT status,pending,output FROM jobs WHERE account=? AND generation=? AND id=?',
        ctx.name,
        ctx.generation,
        id,
      )
      const early = !web && !!prior && thinking(prior)
      if (!prior || !(early || runningTool(prior, web ? 'web.resume' : 'mcp.resume')))
        return r.code(409).send({ error: 'بررسی در حال اجرا نیست.' })
      const job = await one(
        "UPDATE jobs SET status='cancelled',changed=?,output=?,pending=NULL,until_at=NULL WHERE id=? AND account=? AND generation=? AND status IN ('queued','running') AND COALESCE(pending,'')=? RETURNING *",
        Date.now(),
        JSON.stringify({
          progress: previous(prior.output),
          text: web
            ? 'بررسی مرورگر متوقف شد.'
            : early && !previous(prior.output).length
              ? 'پاسخ متوقف شد.'
              : 'ادامهٔ بررسی ابزارها متوقف شد. کارهای انجام‌شده لغو نمی‌شوند.',
          blocks: [],
        }),
        id,
        ctx.name,
        ctx.generation,
        prior.pending || '',
      )
      if (!job) return r.code(409).send({ error: 'وضعیت بررسی تغییر کرد.' })
      return singleJob(ctx, job)
    })
  // The phone did what was asked, or could not. The answer goes on from its result.
  app.post('/v1/jobs/:id/phone', async (req, r) => {
    const ctx = sessions.get(req)!,
      id = idOf(req.params)
    if (!isPersonal(ctx)) return r.code(403).send()
    const body = phoneResult.parse(req.body)
    const prior = await waitingPhone(id, ctx)
    if (prior?.pending.args.device !== body.device)
      return r.code(409).send({ error: 'این درخواست تغییر کرده است. دوباره بررسی کن.' })
    const j = await phoneDone(id, ctx, prior, body, hash(req.headers.authorization!.slice(7)))
    if (!j) return r.code(409).send({ error: 'مهلت این درخواست تمام شده است.' })
    return singleJob(ctx, j)
  })
  // Lets the messages of this account from the web and other devices reach this phone.
  app.post('/v1/phone', async (req, r) => {
    const ctx = sessions.get(req)!
    if (!isPersonal(ctx)) return r.code(403).send()
    const result = await linkPhone(ctx, hash(req.headers.authorization!.slice(7)), req.body)
    return result ?? r.code(403).send({ error: 'این گوشی به نشست دیگری متصل است.' })
  })
  // The notification of a linked phone, without opening the app. Its one-time ticket came
  // encrypted with the request. It can only refuse, or answer a look-up that needs no tap.
  app.post('/v1/phone/:id', async (req, r) => {
    const id = idOf(req.params)
    const { ticket, ...body } = phoneResult.extend({ ticket: z.string().max(100) }).parse(req.body)
    const gone = () => r.code(409).send({ error: 'مهلت این درخواست تمام شده است.' })
    const row = await one('SELECT account FROM jobs WHERE id=?', id)
    if (!row) return gone()
    let ctx
    try {
      ctx = context(row.account)
    } catch {
      return gone()
    }
    const prior = isPersonal(ctx) && (await waitingPhone(id, ctx))
    if (
      !prior ||
      !holdsTicket(ticket, prior.pending.args.ticket) ||
      prior.pending.args.device !== body.device
    )
      return gone()
    if (body.ok && !prior.pending.args.alone) return r.code(403).send()
    const done = prior.pending.args.alone
      ? await phoneDone(id, ctx, prior, body)
      : await decided(id, ctx, prior, false, body.version, true)
    return done ? { ok: true } : gone()
  })
  app.post('/v1/jobs/:id/decision', async (req, r) => {
    const ctx = sessions.get(req)!,
      id = idOf(req.params)
    const { approve, version } = z
      .object({ approve: z.boolean(), version: z.int().positive() })
      .strict()
      .parse(req.body)
    const now = Date.now()
    const prior = await one(
      "SELECT status,pending,until_at,output,changed FROM jobs WHERE id=? AND status='review' AND account=? AND generation=?",
      id,
      ctx.name,
      ctx.generation,
    )
    if (
      !prior ||
      decisionVersion(prior) !== version ||
      (approve && JSON.parse(prior.pending).key === 'phone.run')
    )
      return r.code(409).send({ error: 'این درخواست تغییر کرده است. دوباره بررسی کن.' })
    const j = await decided(id, ctx, prior, approve, Number(prior.until_at))
    if (!j) return r.code(409).send({ error: 'تأیید منقضی شده یا قبلاً انجام شده است.' })
    const { key, args } = JSON.parse(prior.pending)
    if (key === 'phone.run' && args.ticket)
      void withdraw(id, ctx.name, args.device, args.binding).catch(() => {})
    return singleJob(ctx, j)
  })
  return app
}
if (import.meta.main) {
  load()
  await init()
  const host = process.env.API_HOST || '127.0.0.1'
  await api().listen({ host, port: Number(process.env.API_PORT || 4390) })
  if (process.env.ADMIN !== 'off' && process.env.NODE_ENV !== 'production')
    await admin(pairCode).listen({ host: '127.0.0.1', port: 4391 })
  console.log('API ready', host)
}
