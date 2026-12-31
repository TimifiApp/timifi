import { setTimeout as delay } from 'node:timers/promises'
import { request } from 'node:http'
import { z } from 'zod'
import { hash } from './db.ts'
import type { Ctx } from './config.ts'
import { isPersonal, type Result, type personalChat } from './personal.ts'
import { hasCredential } from './personalLinks.ts'
import { defaults } from './preferences.ts'

const id = z.string().regex(/^[a-f0-9]{32}$/),
  rev = id,
  room = z.uuid(),
  url = z.string().min(1).max(1200)
const base = { room, id },
  live = { ...base, rev }
// Legacy clients decide at handoff. An omitted field never opts into saving.
const auto = z.literal('auto')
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
    remember: auto.optional(),
  }),
  z.strictObject({ op: z.literal('forget'), room, origin: url }),
  z.strictObject({ op: z.literal('claim'), ...base, remember: auto.optional() }),
  z.strictObject({ op: z.literal('stop'), ...base }),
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
  z.strictObject({
    op: z.literal('share'),
    ...live,
    remember: z.union([z.boolean(), auto]),
    resumeJob: z.uuid().optional(),
  }),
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
type Control = {
  role?: string
  context?: string
  destination?: string
  browse?: boolean
  ref: string
  kind: 'fill' | 'click'
  label: string
}
type Page = {
  grant?: string
  route?: string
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
// Tool descriptions are shared by all providers. They describe capabilities,
// not a plan. No site, page labels or task-specific routes belong here.
export function browserEntry(web: { state?: string; origin?: string }, prompt: string) {
  const requested = requestedSites(prompt)
  const tools: Record<string, string> = {}
  if (web.state !== 'offline') {
    if (web.state === 'connected')
      tools.read =
        '{} Inspect the page already shared with this chat. login=logout indicates a session; unknown is inconclusive.'
    if (web.state === 'ready')
      tools.open = '{"url":"https://…"} Read a site. A savedOrigins match can reuse the account sign-in if still valid. Prefer an explicit requestedSites address.'
    tools.manage =
      '{"resume":true} Private handoff for sign-in, CAPTCHA, or sharing. Set resume=false for manual use only. Optional url must come from requestedSites.'
  }
  return { ...web, requestedSites: requested, tools }
}
function pageTools(controls: Control[]) {
  const tools: Record<string, string> = { manage: '{} Request private user interaction if required.' }
  if (controls.some((c) => c.browse))
    tools.browse =
      '{"ref":"…"} Open a read-only view using a current browse=true control. Items can open details. A back control returns to the list to inspect other items. Keep useful findings in the working note.'
  if (controls.some((c) => c.kind === 'click' && !c.browse))
    tools.click = '{"ref":"…"} Request approval for a change or an uncertain click.'
  if (controls.some((c) => c.kind === 'fill'))
    tools.fill =
      '{"ref":"…","value":"…"} Request approval to enter non-secret text supplied by the user.'
  return tools
}
function wantsResume(reply: Result) {
  if (reply.action !== 'browser') return false
  if (reply.target === 'read' || reply.target === 'open') return true
  return (
    reply.target === 'manage' &&
    z.object({ resume: z.literal(true) }).safeParse(parseArguments(reply.argumentsJson)).success
  )
}
const waitForPage = (text: string) => ({ ...show(text), browserWait: true })
export function siteHandoff(prompt: string, reply: Result, web?: { state?: string; origin?: string }) {
  const sites = requestedSites(prompt)
  if (!sites.length || web?.state === 'offline') return
  const wantsLogin = /لاگ[\s‌]*ین|وارد\s+(?:بشم|شو|حساب)|ورود|sign[\s-]*in|log[\s-]*in/i.test(prompt)
  if (reply.action !== 'browser') return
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
  if (reply.action === 'browser' && reply.target === 'read' && web?.origin === u.origin && !wantsLogin)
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
    ...(wantsResume(reply) ? { browserWait: true } : {}),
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
// Only the worker can issue or resume this checkpoint. No raw DOM, unredacted
// URLs, page handles or previously approved operations are stored in it.
const progress = z.object({
  id,
  grant: id.optional(),
  origin: z.string().length(64),
  seen: z.array(z.string().length(64)),
  path: z.array(z.string().max(82)).max(8),
  note: z.string().max(1600),
  findings:z.array(z.string().max(500)).max(8).optional(),
  retry: z.boolean(),
  waited: z.string().optional(),
  afterApproval: z.boolean(),
})
type Progress = z.infer<typeof progress>
export type BrowserSlice = {
  check: () => Promise<void>
  progress?: ReturnType<typeof import('./progress.ts').activityLog>
}
function resume(trail: Progress): { text: string; blocks: never[]; pending: Side; browserOpen?: false } {
  return { text: '', blocks: [], pending: { key: 'web.resume', args: { trail } } }
}
export function startReading(page: Pick<Page, 'id' | 'grant' | 'origin'>): Progress {
  return {
    id: page.id,
    grant: page.grant,
    origin: hash(page.origin),
    seen: [],
    path: [],
    note: '',
    retry: false,
    afterApproval: false,
  }
}
function signature(page: Page, structural = false) {
  // Refs change on every read. Ignore clocks, preserve pagination and content.
  const body = page.text
    .replace(/[۰-۹0-9]{1,2}:[۰-۹0-9]{2}(?::[۰-۹0-9]{2})?/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return hash(
    JSON.stringify([
      page.origin,
      page.route,
      structural ? body.replace(/[\d۰-۹٠-٩,.٬٫]+/g, '#') : body,
      page.controls.map((c) => [c.kind, c.role, c.label, c.context, c.destination]),
    ]),
  )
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
  slice?: BrowserSlice,
  sources?: {
    catalog: Record<string, unknown>
    switchTo: (
      choice: Result,
      trail: Progress,
    ) => { text: string; blocks: never[]; pending: Side; browserOpen?: false }
  },
) {
  signal.throwIfAborted()
  let page: Page
  const activity = slice?.progress
  const read = async (arg: Parameters<typeof call>[1], label?: string) => {
    await activity?.start(
      'browser',
      label,
      arg.op === 'visit'
        ? 'باز کردن سایت'
        : arg.op === 'read'
          ? 'بررسی صفحه'
          : 'بررسی مرحلهٔ بعد در سایت',
    )
    try {
      const next = await call(ctx, arg)
      await activity?.end(next.manual ? 'صفحه به بررسی شما نیاز دارد.' : 'اطلاعات صفحه دریافت شد.')
      return next
    } catch (e) {
      await activity?.end(
        e instanceof Error && e.message === 'stale'
          ? 'صفحه تغییر کرد، دوباره بررسی می‌کنم.'
          : 'نتیجهٔ این مرحله تأیید نشد.',
      )
      throw e
    }
  }
  const acting = 'key' in step && step.key === 'web.act'
  const resuming = 'key' in step && step.key === 'web.resume'
  let saved: Progress | undefined
  try {
    if ('key' in step) {
      if (!acting && !resuming && step.key !== 'web.open') throw Error('stale')
      const { trail, ...args } = step.args
      if (resuming || trail) saved = progress.parse(trail)
      if (resuming && saved) {
        page = await call(ctx, { op: 'read', room, id: saved.id, grant: saved.grant })
      } else page = await read({ ...args, room, op: acting ? 'execute' : 'visit' })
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
      const requested = sites.includes(u.href)
      if (!requested || /ورود|لاگین|نکن|نرو|نمی[‌ ]?خوا|sign.?in|log.?in|do not|don't/i.test(prompt))
        return proposal(u.origin, 'باز کردن سایت و خواندن متن صفحه', { url: u.href }, true)
      page = await read({ op: 'visit', room, url: u.href }, step.progress)
    } else if (step.target === 'read') page = await read({ room, op: 'read' }, step.progress)
    else
      return (wantsResume(step) ? waitForPage : show)(
        'مرورگر را باز کن. بعد از ورود به سایت، «ادامه در چت» را بزن. رمز و کد ورود را در چت نفرست.',
      )
  } catch (e) {
    if (!acting && e instanceof Error && ['other', 'private', 'gone'].includes(e.message))
      return waitForPage(explanation(e))
    return show(acting ? 'وضعیت این مرحله قطعی نیست. قبل از تکرار، صفحه را بررسی کن.' : explanation(e))
  }

  const handoff = () =>
    waitForPage(
      'این صفحه به ورود یا بررسی شخصی نیاز دارد. مرحله را در سایت تمام کن و «ادامه در چت» را بزن.',
    )
  if (page.manual) return handoff()
  const trail: Progress = saved ?? startReading(page)
  function sameGrant(p: Page) {
    return p.id === trail.id && p.grant === trail.grant && hash(p.origin) === trail.origin
  }
  const changed = () =>
    waitForPage('نشست یا دسترسی این صفحه عوض شد. برای ادامه صفحهٔ موردنظر را با همین چت به اشتراک بگذار.')
  if (!sameGrant(page)) return changed()
  if (acting) trail.afterApproval = true

  // Each production slice gets its own provider deadline. Yield to the queue
  // between decisions so long searches don't block other conversations.
  if (slice && !resuming) return resume(trail)
  const tried = new Set(trail.seen)
  for (;;) {
    signal.throwIfAborted()
    if (page.manual) return handoff()
    if (!sameGrant(page)) return changed()
    // A public page may still be hydrating. Read the same granted tab, never
    // reload it or replay a click while waiting for visible content.
    const waitForChange = async () => {
      const before = signature(page)
      for (const ms of [400, 850, 1500, 2000]) {
        await delay(ms, undefined, { signal })
        await slice?.check()
        page = await call(ctx, { op: 'read', room, id: trail.id, grant: trail.grant })
        if (page.manual || !sameGrant(page) || signature(page) !== before) break
      }
    }
    if (!page.text?.trim() && !page.controls.length && trail.waited !== signature(page)) {
      trail.waited = signature(page)
      try {
        await waitForChange()
      } catch (e) {
        return show(explanation(e))
      }
      if (page.manual) return handoff()
      if (!sameGrant(page)) return changed()
    }
    const view = signature(page)
    // Live quotes and counters can refresh between clicks. A static section or
    // a confirmed action must not be repeated merely because a number changed.
    const layout = signature(page, true)
    const key = (item: Control) => {
      return hash(
        JSON.stringify([
          item.destination || item.role === 'navigation' || !item.browse ? layout : view,
          item.kind,
          item.role,
          item.label,
          item.context,
          item.destination,
        ]),
      )
    }
    const controls = page.controls.filter((c) => !tried.has(key(c)))
    const repeated = controls.length < page.controls.length
    const final = repeated && !controls.length
    const { grant, route, ...visible } = page
    const out = await model(ctx, [], prompt, signal, preferences, {
      browser: {
        tools: {
          ...(final ? {} : pageTools(controls)),
          ...(!final && trail.waited !== view
            ? {
                wait: '{} Wait for dynamic content and read this same page again without navigating or repeating the previous action.',
              }
            : {}),
        },
        page: {
          ...visible,
          controls: controls.map(({ destination, ...entry }) => ({
            ...entry,
            kind: entry.browse ? 'browse' : entry.kind,
          })),
        },
        recentRequests: preferences.context ? recentRequests : [],
        visited: trail.path,
        notes: trail.note,
        earlierFindings:trail.findings,
        previous: trail.afterApproval
          ? 'approved-step-completed'
          : trail.seen.length
            ? 'view-opened'
            : 'read',
        noProgress: repeated,
        refreshed: trail.retry,
      },
      servers: [],
      results: [],
      canCall: !!sources,
      ...sources?.catalog,
      final: final && !sources,
    })
    signal.throwIfAborted()
    await activity?.finding('browser', out.finding)
    if (out.action === 'none') return show(out.text)
    if (!final && out.action === 'browser' && out.target === 'wait' && trail.waited !== view) {
      trail.waited = view
      await activity?.start('browser', out.progress, 'انتظار برای بارگذاری محتوای صفحه')
      try {
        await waitForChange()
      } catch (e) {
        await activity?.end('خواندن مجدد صفحه ممکن نشد.')
        return show(explanation(e))
      }
      if (page.manual) return handoff()
      if (!sameGrant(page)) return changed()
      await activity?.end(
        signature(page) === view ? 'محتوای صفحه تغییری نکرد.' : 'محتوای تازه دریافت شد.',
      )
      if (slice) return resume(trail)
      continue
    }
    if (sources && ['call', 'describe', 'watch', 'search'].includes(out.action))
      return sources.switchTo(out, trail)
    if (final) return show('صفحه بعد از این انتخاب تغییر نکرد و مسیر تازه‌ای برای ادامه پیدا نشد.')
    if (out.action !== 'browser' || !['browse', 'click', 'fill'].includes(out.target))
      return waitForPage(
        'این بخش سایت به کنترل دستی نیاز دارد. بعد از انجام مرحله، «ادامه در چت» را بزن.',
      )
    const args = z
      .strictObject({ ref: id, value: z.string().min(1).max(500).optional() })
      .safeParse(parseArguments(out.argumentsJson)).data
    const item =
      args &&
      controls.find(
        (c) => c.ref === args.ref && c.kind === (out.target === 'browse' ? 'click' : out.target),
      )
    if (!item) {
      if (trail.retry)
        return show('گزینهٔ موردنظر در صفحهٔ فعلی در دسترس نیست. برای جلوگیری از انتخاب اشتباه متوقف شدم.')
      trail.retry = true
      if (slice) return resume(trail)
      try {
        page = await call(ctx, { room, op: 'read', id: trail.id, grant: trail.grant })
      } catch (e) {
        return show(explanation(e))
      }
      continue
    }
    const wasRetry = trail.retry
    trail.retry = false
    trail.afterApproval = false
    if (out.text && !hasCredential(out.text)) trail.note = out.text.slice(0, 1600)
    const finding = (out.finding || (item.role === 'back' ? out.text : ''))?.trim()
    if (finding && !hasCredential(finding) && !trail.findings?.includes(finding)) {
      trail.findings = [...(trail.findings || []), finding.slice(0, 500)].slice(-8)
    }
    const actionKey = key(item)
    tried.add(actionKey)
    trail.seen.push(actionKey)
    trail.path = [...trail.path, item.label].slice(-8)
    const action = { id: page.id, ref: item.ref, trail }
    if (item.kind === 'click' && args.value === undefined) {
      if (!item.browse)
        return proposal(
          page.origin,
          'انتخاب «' + item.label + '»' + (item.context ? ' در «' + item.context + '»' : ''),
          action,
        )
      await slice?.check()
      signal.throwIfAborted()
      try {
        page = await read({ op: 'browse', room, id: page.id, ref: item.ref }, out.progress)
      } catch (e) {
        // A stale ref is rejected before dispatch. Never replay an ambiguous click.
        if (e instanceof Error && e.message === 'stale') {
          // The browser rejected the ref before dispatch. Refresh once with
          // fresh refs, then avoid retrying an unstable control indefinitely.
          if (!wasRetry && trail.seen.at(-1) === actionKey) {
            trail.seen.pop()
            tried.delete(actionKey)
            trail.path.pop()
          }
          trail.retry = true
          if (slice) return resume(trail)
          try {
            page = await call(ctx, { room, op: 'read', id: trail.id, grant: trail.grant })
          } catch (err) {
            return show(explanation(err))
          }
          continue
        }
        return show(
          'نتوانستم باز شدن «' +
            item.label +
            '» را تأیید کنم. برای جلوگیری از تکرار، دوباره کلیک نکردم.',
        )
      }
      if (page.manual) return handoff()
      if (!sameGrant(page)) return changed()
      if (slice) return resume(trail)
      continue
    }
    if (
      item.kind === 'fill' &&
      args.value &&
      prompt.includes(args.value) &&
      !/\d{4,}|[۰-۹]{4,}|رمز|token|secret|password/i.test(args.value)
    )
      return proposal(page.origin, 'نوشتن در «' + item.label + '»', { ...action, value: args.value })
    return show('متن ورودی قابل تأیید نیست. اطلاعات ورود را فقط در خود سایت وارد کن.')
  }
}
function parseArguments(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}
