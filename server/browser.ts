import { request } from 'node:http'
import { z } from 'zod'
import { hash } from './db.ts'
import type { Ctx } from './config.ts'
import { isPersonal, type Result, type personalChat } from './personal.ts'
import { defaults } from './preferences.ts'

const id = z.string().regex(/^[a-f0-9]{32}$/),
  rev = id,
  room = z.uuid(),
  url = z.string().min(1).max(1200)
const base = { room, id },
  live = { ...base, rev }
const viewport = z
  .strictObject({ width: z.int().min(300).max(1600), height: z.int().min(240).max(1100) })
  .optional()
export const manual = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('info'), room }),
  z.strictObject({ op: z.literal('sites'), room }),
  z.strictObject({
    op: z.literal(['open', 'navigate']),
    room,
    url,
    mobile: z.boolean(),
    viewport,
    restore: z.boolean().optional(),
  }),
  z.strictObject({ op: z.literal('forget'), room, origin: url }),
  ...(['claim', 'stop'] as const).map((op) => z.strictObject({ op: z.literal(op), ...base })),
  z.strictObject({
    op: z.literal('frame'),
    ...base,
    mobile: z.boolean().optional(),
    viewport,
    seen: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  ...(['back', 'reload'] as const).map((op) => z.strictObject({ op: z.literal(op), ...live })),
  z.strictObject({
    op: z.literal('tap'),
    ...live,
    x: z.int().min(0).max(1600),
    y: z.int().min(0).max(1100),
  }),
  z.strictObject({ op: z.literal('scroll'), ...live, dy: z.int().min(-1500).max(1500) }),
  z.strictObject({ op: z.literal('key'), ...live, key: z.enum(['Enter', 'Tab', 'Backspace']) }),
  z.strictObject({ op: z.literal('text'), ...live, value: z.string().min(1).max(1200) }),
  z.strictObject({ op: z.literal('share'), ...live, remember: z.boolean() }),
])
export const enabled = (ctx: Ctx) => isPersonal(ctx) && process.env.TIMIFI_BROWSER === '1'
const hints: Record<string, string> = {
  address: 'نشانی یک سایت عمومی با HTTPS را وارد کن.',
  failed: 'صفحه پاسخ نداد. نشانی و وضعیت مرورگر را بررسی کن.',
  stale: 'صفحه تغییر کرده. وضعیت جدید را بررسی کن.',
  busy: 'ابتدا صفحهٔ باز را ببند یا کنترل آن را در دست بگیر.',
  tabs: 'سه صفحه باز است. در کنترل دستی با دکمهٔ بازگشت به صفحهٔ قبلی برگرد و دوباره امتحان کن.',
  locked: 'این صفحه روی دستگاه دیگری باز است. می‌توانی نشست را پایان بدهی.',
  other: 'برای این گفتگو ابتدا صفحه را به دستیار وصل کن.',
  private: 'ابتدا ورود یا مرحلهٔ حساس را خودت در سایت تمام کن.',
  gone: 'نشست بسته شده. سایت را دوباره باز کن.',
  empty: 'این سایت هنوز داده‌ای برای ذخیرهٔ ورود ندارد. بدون ذخیره ادامه بده.',
  expired: 'مهلت نگهداری ورود تمام شده. دوباره وارد سایت شو.',
  limit: 'ذخیرهٔ ورود ممکن نیست. یکی از ورودهای قبلی را حذف کن.',
  loading: 'صفحه در حال تغییر است. کمی صبر کن.',
}
export function explanation(e: unknown) {
  const key = e instanceof Error ? e.message : ''
  return Object.hasOwn(hints, key) ? hints[key] : 'مرورگر در دسترس نیست. کمی بعد دوباره امتحان کن.'
}
type Control = { browse?: boolean; ref: string; kind: 'fill' | 'click'; label: string }
type Page = {
  id: string
  origin: string
  text: string
  controls: Control[]
  completed?: Pick<Control, 'label' | 'kind'>
  manual?: boolean
  state?: string
}
export function browser(ctx: Ctx, data: Record<string, unknown>, session?: string) {
  if (!enabled(ctx)) throw Error('disabled')
  const body = JSON.stringify({ ...data, owner: hash(ctx.name + '|' + ctx.generation), session })
  return new Promise<Page>((resolve, reject) => {
    const req = request(
      {
        socketPath: '/run/timifi-browser/control.sock',
        method: 'POST',
        agent: false,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
      },
      (res) => {
        let response = ''
        res.setEncoding('utf8')
        res.on('data', (v: string) => {
          response += v
          if (response.length > 3500000) req.destroy(Error('limit'))
        })
        res.on('error', reject)
        res.on('end', () => {
          try {
            const result = JSON.parse(response)
            if (result.error) reject(Error(result.error))
            else resolve(result)
          } catch {
            reject(Error('failed'))
          }
        })
      },
    )
    req.setTimeout(data.op === 'status' ? 1400 : 30000, () => req.destroy(Error('timeout')))
    req.on('error', reject)
    req.end(body)
  })
}
type Side = { key: string; args: Record<string, unknown> }
const show = (text: string) => ({ text, blocks: [], browserOpen: true })
// A login button may only point to a host written by the user in this turn.
// Never take its address from a previous tab, a tool response or model prose.
export function requestedSites(prompt: string) {
  const sites = new Set<string>()
  const pattern =
    /(?:^|[\s»«(){}\[\]،؛"'<>:])((?:https:\/\/)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?:\/[^\s«»،؛؟"'<>()[\]{}]*)?)(?=[.?!]?(?:$|[\s«»،؛؟,;'"<>(){}\[\]]))/gi
  for (const match of prompt.matchAll(pattern)) {
    try {
      const raw = match[1].replace(/[.,;!]+$/, '')
      if (/[\\@?#]/.test(raw) || raw.length > 450 || /[a-z0-9_-]{40,}/i.test(raw)) continue
      const u = new URL(raw.includes('://') ? raw : 'https://' + raw)
      if (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !u.port &&
        !/(^|\.)(timifi\.ir|local|localhost|internal|test|invalid|lan|home|onion|arpa)$/i.test(
          u.hostname,
        )
      )
        sites.add(u.href)
    } catch {}
  }
  return [...sites]
}
export function siteHandoff(prompt: string, reply: Result, web?: { state?: string; origin?: string }) {
  const sites = requestedSites(prompt)
  if (!sites.length || web?.state === 'offline') return
  const wantsLogin = /لاگ[\s‌]*ین|وارد\s+(?:بشم|شو|حساب)|ورود|sign[\s-]*in|log[\s-]*in/i.test(prompt)
  const wantsOpen = /باز\s*(?:کن|بکن|شه)|برو\s+(?:به|تو)|\bopen\b/i.test(prompt)
  const explicit =
    (wantsLogin || wantsOpen) && !/(?:نکن|نمی[\s‌]*خوا|نرو|نشه|نکنید|don't|do not)/i.test(prompt)
  if (
    reply.action !== 'browser' &&
    !(['none', 'manage'].includes(reply.action) && reply.changes === null && explicit && wantsOpen)
  )
    return
  let target = sites.length === 1 ? sites[0] : undefined
  if (!target && reply.action === 'browser') {
    try {
      const chosen = new URL(JSON.parse(reply.argumentsJson).url).href
      if (sites.includes(chosen)) target = chosen
    } catch {}
  }
  if (!target)
    return {
      text: 'کدام نشانی را باز کنم؟ لطفاً فقط نشانی سایت موردنظرت را بفرست.',
      blocks: [],
      browserOpen: false,
    }
  const u = new URL(target)
  if (
    reply.action === 'browser' &&
    reply.target === 'read' &&
    web?.origin === u.origin &&
    !wantsLogin &&
    !wantsOpen
  )
    return
  if (
    reply.action === 'browser' &&
    reply.target === 'open' &&
    !wantsLogin &&
    (!web || web.state === 'ready')
  )
    return
  return {
    ...show(
      wantsLogin
        ? 'برای ورود، دکمهٔ زیر را بزن و اطلاعاتت را در خود سایت وارد کن. بعد «ادامه در چت» را بزن.'
        : 'این دکمه سایت درخواستی را باز می‌کند. برای ادامه با دستیار، «ادامه در چت» را بزن.',
    ),
    browserTarget: target,
  }
}
function proposal(origin: string, title: string, args: Record<string, unknown>, opening = false) {
  const params = opening ? { نشانی: args.url } : args.value ? { متن: args.value } : null
  return {
    text: opening ? 'این صفحه را در یک نشست تازه باز کنم؟' : title + ' را انجام بدهم؟',
    browserOpen: true,
    blocks: [{ type: 'mcpReview', browser: true, service: 'مرورگر من', title, url: origin, params }],
    pending: { key: opening ? 'web.open' : 'web.act', args },
  }
}
export async function browserAnswer(
  ctx: Ctx,
  room: string,
  prompt: string,
  step: Side | Result,
  signal: AbortSignal,
  model: typeof personalChat,
  preferences: typeof defaults,
  call = browser,
  recentRequests: string[] = [],
) {
  signal.throwIfAborted()
  let page: Page
  const acting = 'key' in step && step.key === 'web.act'
  try {
    if ('key' in step) {
      if (!acting && step.key !== 'web.open') throw Error('stale')
      page = await call(ctx, { ...step.args, room, op: acting ? 'execute' : 'visit' })
    } else if (step.target === 'open') {
      const input = z.strictObject({ url }).parse(JSON.parse(step.argumentsJson))
      const sites = requestedSites(prompt)
      const u = new URL(sites.length === 1 ? sites[0] : input.url)
      if (
        u.protocol !== 'https:' ||
        u.username ||
        u.password ||
        u.port ||
        u.hash ||
        u.search ||
        !u.hostname.includes('.') ||
        /(@|\\|[a-z0-9_-]{40,})/i.test(input.url)
      )
        throw Error('address')
      return proposal(u.origin, 'باز کردن سایت و خواندن متن صفحه', { url: u.href }, true)
    } else if (step.target === 'read') page = await call(ctx, { room, op: 'read' })
    else
      return show(
        'مرورگر را باز کن. بعد از ورود به سایت، «ادامه در چت» را بزن. رمز و کد ورود را در چت نفرست.',
      )
  } catch (e) {
    return show(acting ? 'وضعیت این مرحله قطعی نیست. قبل از تکرار، صفحه را بررسی کن.' : explanation(e))
  }

  // Keep every page separate from the agent's tool catalog and settings. The engine
  // revalidates the opaque ref and destination immediately before navigating.
  const visited: string[] = []
  const started = Date.now()
  let refreshed = false
  for (;;) {
    signal.throwIfAborted()
    if (page.manual)
      return show(
        'این صفحه به ورود یا بررسی شخصی نیاز دارد. مرحله را در سایت تمام کن و «ادامه در چت» را بزن.',
      )
    const exhausted = visited.length >= 4 || Date.now() - started > 88000
    const out = await model(ctx, [], prompt, signal, preferences, {
      browser: {
        page,
        recentRequests: preferences.context ? recentRequests : [],
        visited,
        exhausted,
        previous: visited.length ? 'view-opened' : acting ? 'approved-step-completed' : 'read',
      },
      servers: [],
      results: [],
      canCall: false,
      final: exhausted,
    })
    if (out.action === 'none') return show(out.text)
    if (exhausted) return show('صفحه‌های مرتبط را بررسی کردم، اما نتوانستم نتیجهٔ درخواست را تأیید کنم.')
    if (out.action === 'browser' && ['click', 'fill'].includes(out.target)) {
      const args = z
        .strictObject({ ref: id, value: z.string().min(1).max(500).optional() })
        .safeParse(parseArguments(out.argumentsJson)).data
      const item = args && page.controls.find((c) => c.ref === args.ref && c.kind === out.target)
      if (!item) {
        if (refreshed)
          return show('گزینهٔ موردنظر در فهرست کنترل‌های فعلی سایت پیدا نشد. عملی انجام ندادم.')
        refreshed = true
        try {
          page = await call(ctx, { room, op: 'read' })
        } catch (e) {
          return show(explanation(e))
        }
        continue
      }
      if (
        visited.includes(item.label) ||
        (item.kind === page.completed?.kind && item.label === page.completed.label)
      )
        return show('گزینهٔ «' + item.label + '» را باز کردم، اما محتوای تازه‌ای برای ادامه پیدا نکردم.')
      if (item.kind === 'click' && args.value === undefined) {
        if (!item.browse)
          return proposal(page.origin, 'انتخاب «' + item.label + '»', { id: page.id, ref: item.ref })
        signal.throwIfAborted()
        try {
          page = await call(ctx, { op: 'browse', room, id: page.id, ref: item.ref })
        } catch {
          return show(
            'نتوانستم باز شدن «' +
              item.label +
              '» را تأیید کنم. برای جلوگیری از تکرار، دوباره کلیک نکردم.',
          )
        }
        visited.push(item.label)
        continue
      }
      if (
        item.kind === 'fill' &&
        args.value &&
        prompt.includes(args.value) &&
        !/\d{4,}|[۰-۹]{4,}|رمز|token|secret|password/i.test(args.value)
      )
        return proposal(page.origin, 'نوشتن در «' + item.label + '»', {
          id: page.id,
          ref: item.ref,
          value: args.value,
        })
      return show(
        'متن ورودی را در کنترل‌های مجاز صفحه پیدا نکردم. اطلاعات ورود را فقط در خود سایت وارد کن.',
      )
    }
    return show(
      'در صفحهٔ فعلی گزینهٔ قابل استفاده‌ای برای ادامهٔ خودکار پیدا نکردم. در مرورگر می‌توانی بخش موردنظر را باز کنی و «ادامه در چت» را بزنی.',
    )
  }
}
function parseArguments(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}
