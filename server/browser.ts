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
export const manual = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('info'), room }),
  z.strictObject({
    op: z.literal('open'),
    room,
    url,
    mobile: z.boolean(),
    restore: z.boolean().optional(),
  }),
  z.strictObject({ op: z.literal('forget'), room, origin: url }),
  ...(['claim', 'stop'] as const).map((op) => z.strictObject({ op: z.literal(op), ...base })),
  z.strictObject({
    op: z.literal('frame'),
    ...base,
    seen: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  ...(['back', 'reload'] as const).map((op) => z.strictObject({ op: z.literal(op), ...live })),
  z.strictObject({
    op: z.literal('tap'),
    ...live,
    x: z.int().min(0).max(1080),
    y: z.int().min(0).max(690),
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
type Control = { ref: string; kind: 'fill' | 'click'; label: string }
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
function proposal(origin: string, title: string, args: Record<string, unknown>, opening = false) {
  const params = opening ? { نشانی: args.url } : args.value ? { متن: args.value } : null
  return {
    text: opening ? 'این صفحه را در یک نشست تازه باز کنم؟' : 'این مرحله را روی سایت انجام بدهم؟',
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
      const u = new URL(input.url)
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
        'مرورگر را باز کن. بعد از ورود به سایت، «اتصال به گفتگو» را بزن. رمز و کد ورود را در چت نفرست.',
      )
  } catch (e) {
    return show(acting ? 'وضعیت این مرحله قطعی نیست. قبل از تکرار، صفحه را بررسی کن.' : explanation(e))
  }
  if (page.manual)
    return show(
      'ادامهٔ کار در مرورگر با خودت است. پس از ورود یا بررسی سایت، صفحه را به همین گفتگو وصل کن.',
    )
  signal.throwIfAborted()
  // Isolate untrusted site content from history, MCP and settings. Only one visible control can be proposed.
  const out = await model(ctx, [], prompt, signal, preferences, {
    browser: {
      page,
      recentRequests: preferences.context ? recentRequests : [],
      previous: acting ? 'approved-step-completed' : 'read',
    },
    servers: [],
    results: [],
    canCall: false,
    final: false,
  })
  if (out.action === 'none') return show(out.text)
  if (out.action === 'browser' && ['click', 'fill'].includes(out.target)) {
    try {
      const args = z
        .strictObject({ ref: id, value: z.string().min(1).max(500).optional() })
        .parse(JSON.parse(out.argumentsJson))
      const item = page.controls.find((c) => c.ref === args.ref && c.kind === out.target)
      if (item && item.kind === page.completed?.kind && item.label === page.completed.label)
        return show('این مرحله اجرا شد. برای جلوگیری از تکرار، نتیجه را در مرورگر بررسی کن.')
      if (item && item.kind === 'click' && args.value === undefined)
        return proposal(page.origin, 'انتخاب «' + item.label + '»', { id: page.id, ref: item.ref })
      if (
        item &&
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
    } catch {}
  }
  return show('برای این مرحله کنترل صفحه را بگیر. بعد می‌توانی آن را دوباره به همین گفتگو وصل کنی.')
}
