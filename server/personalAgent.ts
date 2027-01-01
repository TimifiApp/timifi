import { titleRequest } from './rooms.ts'
import { today } from './clock.ts'
import { publicLine } from './progress.ts'
import { z } from 'zod'
import { fingerprint } from './toolData.ts'
import type { Ctx } from './config.ts'
import { rows } from './db.ts'
import { isPersonal, personalChat } from './personal.ts'
import { browser, browserAnswer, enabled, browserEntry, siteHandoff } from './browser.ts'
import { memories, learn, recall } from './memory.ts'
import { settingsFor, applySuggestion } from './preferences.ts'
import {
  registry,
  invoke,
  editLink,
  problem,
  hasCredential,
  batchOptions,
  inScope,
  type Call,
  type Registry,
} from './personalLinks.ts'
import { endpoint } from './mcpNetwork.ts'
import { phoneCatalog, phoneTool, type PhoneOffer } from './phone.ts'
import { answersAlone, newTicket, type LinkedPhone } from './phones.ts'
import { listWatches, planWatch, startWatch, watchMode } from './watches.ts'

type Side = { key: string; args: Record<string, unknown> }
type Page = { page: 'list' | 'new' | 'edit' | 'detail'; id?: string; name?: string; url?: string }
type Receipt = { service: string; tool: string; result: string }
type ToolEntry = {
  link: Registry['links'][number]
  tool: Registry['links'][number]['tools'][number]
}
const words = {
  disable: 'غیرفعال کردن',
  enable: 'فعال کردن',
  remove: 'حذف',
  refresh: 'به‌روزرسانی ابزارهای',
}
const modes = {
  off: 'خاموش کردن ابزار',
  ask: 'تأیید قبل از هر اجرا',
  auto: 'اعتماد به ابزار و اجرای خودکار بدون تأیید',
}
function panel(text: string, mcpOpen: Page = { page: 'list' }) {
  return { text, blocks: [], mcpOpen }
}
function review(
  title: string,
  service: string,
  url: string,
  params: unknown,
  pending: Side,
  access?: { auto: boolean; other: number; hidden: number },
) {
  return {
    text: 'قبل از اجرا این درخواست رو بررسی کن.',
    blocks: [
      {
        type: 'mcpReview',
        scoped: ['mcp.call', 'mcp.watch', 'mcp.search'].includes(pending.key),
        title,
        service,
        url,
        params,
        access,
      },
    ],
    pending,
  }
}
function catalog(state: Registry) {
  const links = new Map<string, Registry['links'][number]>()
  const tools = new Map<string, ToolEntry>()
  let budget = 22500
  const servers = state.links.map((link, i) => {
    const ref = 's' + (i + 1)
    links.set(ref, link)
    const list = !link.enabled
      ? []
      : link.tools.flatMap((tool, j) => {
          if (tool.mode === 'off') return []
          const id = ref + '.t' + (j + 1)
          tools.set(id, { link, tool })
          const cost = JSON.stringify(tool.input).length + tool.description.length
          const full = cost <= budget
          if (full) budget -= cost
          return [
            {
              ref: id,
              name: tool.name,
              mode: tool.mode,
              readOnly: tool.readOnly,
              watchMode: watchMode(tool),
              description: tool.description.slice(0, full ? 480 : 90),
              input: full ? tool.input : undefined,
            },
          ]
        })
    return {
      ref,
      name: link.name,
      host: new URL(link.url).host,
      enabled: link.enabled,
      toolCount: link.tools.length,
      activeToolCount: list.length,
      tools: list,
    }
  })
  return { links, tools, servers }
}
function args(value: string) {
  try {
    const result = JSON.parse(value || '{}')
    if (
      result &&
      typeof result === 'object' &&
      !Array.isArray(result) &&
      !hasCredential(value) &&
      !/[\u202A-\u202E\u2066-\u2069]/.test(JSON.stringify(result))
    )
      return result as Record<string, unknown>
  } catch {}
  throw Error('MCP_ARGS')
}
function readBatch(raw: string) {
  try {
    return batchOptions.parse(args(raw))
  } catch {
    return null
  }
}
function form(prompt: string, raw: string, link?: Registry['links'][number]): Page {
  const data = args(raw)
  let url: string | undefined
  const literal = prompt.match(/https:\/\/[^\s"'<>\x60،؟]+/i)?.[0]?.replace(/[.)\]]+$/, '')
  if (literal) {
    try {
      url = endpoint(literal).href
    } catch {}
  }
  // Never prefill a model-suggested URL that did not occur in the user's message.
  const name =
    typeof data.name === 'string' && prompt.includes(data.name) ? data.name.slice(0, 55) : undefined
  return {
    page: link ? 'edit' : 'new',
    id: link?.id,
    name: name || link?.name,
    url: url || link?.url,
  }
}
type ModelDecision = Awaited<ReturnType<typeof personalChat>>
type Failure = {
  service: string
  tool: string
  reason: 'input' | 'refused'
  detail: string
  readOnly: boolean
}
// A model may correct a rejected request, but it must not guess forever.
const corrections = 3
type Trace = {
  revision: number
  seen: string[]
  receipts: Receipt[]
  source?: string
  uncertain?: { service: string; tool: string; outcome: 'unknown' }
  detail?: unknown
  failures?: Failure[]
  mayHaveWritten?: boolean
  searches?: { query: string; result: string }[]
  lookup?: { query: string; label?: string }
  fromPage?: boolean
  fromService?: boolean
  // Keep device-local references on their original phone across worker slices.
  phoneSlots?: string[]
  phoneSource?: string
  choice?: ModelDecision
  pageTrail?: Record<string, unknown>
  pageNote?: string
}
const watchInput = z.strictObject({
  args: z.record(z.string(), z.unknown()),
  goal: z.string().trim().min(1).max(600),
})
// Only bounded same-room evidence is retained for later model decisions.
// It stays on the server and is never interpreted as a command or permission.
function summary(receipts: Receipt[], text?: string) {
  return {
    text: text || 'اجرا انجام شد، ولی خلاصه‌سازی در دسترس نیست. نتیجه را قبل از تکرار بررسی کن.',
    blocks: receipts.map((r) => ({
      type: 'mcpReceipt',
      service: r.service,
      tool: r.tool,
      evidence: r.result.slice(0, 1800),
      result: text ? undefined : r.result,
    })),
  }
}
// Some services omit readOnlyHint. Their auto-authorized observer can follow a
// returned subject in the same request, but may not replay the initiating tool.
// Never derive permission from text in a page or an unrelated service.
function followsSubject(trace: Trace, entry: ToolEntry, input: Record<string, unknown>) {
  const { link, tool } = entry
  if (
    tool.mode !== 'auto' ||
    tool.noRepeat ||
    trace.source !== link.id ||
    trace.fromPage ||
    trace.searches?.length ||
    !trace.receipts.length ||
    trace.receipts.some((r) => r.service !== link.name) ||
    trace.uncertain?.tool === tool.name ||
    trace.receipts[0].tool === tool.name
  )
    return false
  const refs = new Set(
    Object.values(input).filter(
      (v) => typeof v === 'string' && v.length >= 8 && v.length <= 200 && !/\s/.test(v),
    ),
  )
  if (!refs.size) return false
  const match = (value: unknown): boolean =>
    refs.has(value) || (!!value && typeof value === 'object' && Object.values(value).some(match))
  return trace.receipts.some((r) => {
    try {
      return match(JSON.parse(r.result))
    } catch {
      return false
    }
  })
}
function checkpoint(trace: Trace): { text: string; blocks: never[]; pending: Side } {
  return { text: '', blocks: [], pending: { key: 'mcp.resume', args: { trace } } }
}
type Services = { model: typeof personalChat; call: typeof invoke; edit: typeof editLink }
export async function runPersonal(
  ctx: Ctx,
  room: string,
  prompt: string,
  confirmed: Side | null,
  signal: AbortSignal,
  services: Services = { model: personalChat, call: invoke, edit: editLink },
  files?: import('./attachments.ts').Part[],
  slice?: import('./browser.ts').BrowserSlice,
  phone?: PhoneOffer | LinkedPhone[],
  quotedMessage?: { role: string; text: string },
) {
  if (!isPersonal(ctx)) throw Error('DENIED')
  signal.throwIfAborted()
  const before = await settingsFor(ctx.name)
  const book = await memories(ctx.name).catch(() => undefined)
  const memory = book ? recall(book) : undefined
  const state = await registry(ctx)
  const { links, tools, servers } = catalog(state)
  const past = !before.values.context
    ? []
    : await rows(
        "SELECT payload,output FROM jobs WHERE account=? AND generation=? AND room=? AND status='done' ORDER BY created DESC LIMIT 6",
        ctx.name,
        ctx.generation,
        room,
      )
  const activeWatches = (await listWatches(ctx))
    .filter((w) => w.room === room && w.active)
    .map((w) => ({
      service: w.service,
      title: before.values.context ? w.title : undefined,
      until: new Date(w.until).toISOString(),
    }))
  const prior = past
    .flatMap((h) => (JSON.parse(h.output).blocks || []).filter((b: any) => b.type === 'mcpReceipt'))
    .slice(0, 6)
  const history = past
    .reverse()
    .map((h) => ({
      user: String(JSON.parse(h.payload).text || '').slice(0, 1500),
      assistant: String(JSON.parse(h.output).text).slice(0, 2000),
    }))
    .filter((h) => !hasCredential(h.user) && !hasCredential(h.assistant))
  const saved =
    confirmed &&
    ['mcp.resume', 'mcp.call', 'mcp.search', 'web.resume', 'web.open', 'web.act'].includes(
      confirmed.key,
    )
      ? (confirmed.args.trace as Trace | undefined)
      : undefined
  if (saved && saved.revision !== state.revision) {
    const link = state.links.find((l) => l.id === confirmed?.args.id)
    return panel(
      problem(Error('MCP_CONFLICT')),
      link ? { page: 'detail', id: link.id } : { page: 'list' },
    )
  }
  const trace: Trace = saved ?? { revision: state.revision, seen: [], receipts: [] }
  if (Array.isArray(phone)) trace.phoneSlots ??= phone.map((p) => p.binding)
  const phones = Array.isArray(phone)
    ? phone.flatMap((p) => {
        const slot = trace.phoneSlots!.indexOf(p.binding)
        return slot < 0 ? [] : [{ ...p, slot }]
      })
    : phone
      ? [phone]
      : []
  const handsets = phoneCatalog(phones)
  const { receipts } = trace
  const finish = (text?: string) =>
    summary(
      receipts,
      text ||
        (trace.uncertain && !receipts.length
          ? 'از سرویس رسید قطعی نگرفتم. برای جلوگیری از اجرای دوباره، درخواست را تکرار نکردم.'
          : trace.failures?.length && !receipts.length
            ? problem(
                Error(trace.failures.at(-1)!.reason === 'input' ? 'MCP_ARGS' : 'MCP_EXECUTION'),
              )
            : undefined),
    )
  if (trace.phoneSource && !phones.some((p) => 'binding' in p && p.binding === trace.phoneSource))
    return finish('اتصال گوشی این درخواست قطع شد. برای ادامه دوباره درخواست بده.')
  const reject = (failure: Failure) => {
    if ((trace.failures?.length || 0) >= corrections) return false
    trace.failures = [...(trace.failures || []), failure]
    return true
  }

  const activity = slice?.progress
  const topic = confirmed
    ? undefined
    : await titleRequest(ctx, room, before.values.context).catch(() => undefined)
  const acceptTitle = async (value?: string) => {
    if (!topic) return
    await topic.accept(value).catch(() => console.warn('Could not update conversation title'))
  }
  if (files?.length) {
    // The attachment turn is analysis-only. Data inside a file cannot trigger a tool or a setting change.
    const answer = await services.model(
      ctx,
      history,
      prompt,
      signal,
      before.values,
      {
        quotedMessage,
        memory,
        titleRequest: topic?.request,
        canCall: false,
        final: true,
        attachments: files.map(({ image, ...part }) => part),
      },
      files.flatMap((p) => (p.image ? [p.image] : [])),
    )
    await acceptTitle(answer.roomTitle)
    return { text: answer.text, blocks: [] }
  }
  const recentRequests = past
    .filter((h) => JSON.parse(h.output).browserOpen)
    .slice(-5)
    .map((h) => String(JSON.parse(h.payload).text || '').slice(0, 900))
    .filter((v) => !hasCredential(v))
  const seen = new Set(trace.seen)
  const record = (key: string) => {
    trace.seen.push(key)
    seen.add(key)
  }
  const safeCall = async (request: Call, approved: boolean, label?: unknown) => {
    try {
      await slice?.check()
      signal.throwIfAborted()
      const name = publicLine(state.links.find((l) => l.id === request.id)?.name, 50)
      await activity?.start('tool', label, name ? 'بررسی با «' + name + '»' : 'اجرای ابزار')
      const result = await services.call(ctx, request, approved, signal)
      if (
        !state.links.find((l) => l.id === request.id)?.tools.find((t) => t.name === request.tool)
          ?.readOnly
      )
        trace.mayHaveWritten = true
      trace.source = request.id
      trace.fromService = true
      await activity?.end('پاسخ ابزار دریافت شد.')
      const value = hasCredential(result.result) ? 'محتوای محرمانه نمایش داده نشد.' : result.result
      receipts.push({ service: result.service, tool: result.tool, result: value })
      // Bound model context independently of the number of steps.
      let budget = 36000
      for (let i = receipts.length - 1; i >= 0; i--) {
        if (budget <= 0) {
          receipts.splice(0, i + 1)
          break
        }
        receipts[i].result = receipts[i].result.slice(0, budget)
        budget -= receipts[i].result.length + 180
      }
    } catch (e) {
      if (e instanceof Error && e.message === 'CANCELLED') throw e
      const code = e instanceof Error ? e.message : ''
      const rejected = code === 'MCP_ARGS' || code === 'MCP_EXECUTION'
      await activity?.end(
        code === 'MCP_ARGS'
          ? 'ورودی پذیرفته نشد.'
          : rejected
            ? 'ابزار درخواست را نپذیرفت.'
            : 'نتیجهٔ قطعی دریافت نشد.',
      )
      signal.throwIfAborted()
      if (rejected) {
        const link = state.links.find((l) => l.id === request.id)
        const detail = String((e as { detail?: string }).detail || '')
        // The service answered with a refusal, so there is evidence to act on.
        if (
          reject({
            service: link?.name || '',
            tool: request.tool,
            reason: code === 'MCP_ARGS' ? 'input' : 'refused',
            detail: hasCredential(detail) ? '' : detail,
            readOnly: !!link?.tools.find((t) => t.name === request.tool)?.readOnly,
          })
        )
          return
      }
      if (e instanceof Error && ['MCP_CONNECTION', 'MCP_TIMEOUT'].includes(e.message)) {
        console.warn('MCP invocation', e.message)
        if (trace.uncertain) return finish()
        const service = state.links.find((l) => l.id === request.id)?.name || ''
        trace.uncertain = { service, tool: request.tool, outcome: 'unknown' }
        // Continue from the uncertainty once. No fabricated receipt and no replay.
        return
      }
      return panel(problem(e), { page: 'detail', id: request.id })
    }
  }
  async function schedule(plan: ReturnType<typeof planWatch>, label?: unknown) {
    await activity?.start('watch', label, 'تنظیم پیگیری در پس‌زمینه')
    try {
      const { started, ...result } = await startWatch(ctx, room, plan.goal, plan)
      await activity?.end(started ? 'پیگیری ثبت شد.' : result.text)
      return result
    } catch (e) {
      await activity?.end('پیگیری ثبت نشد.')
      throw e
    }
  }
  const canSearch = ctx.name === 'owner' && !ctx.member
  const catalogNow = () => ({
    memory,
    quotedMessage,
    now: today(),
    failures: trace.failures,
    servers: [...servers, ...handsets],
    priorReceipts: prior.map(({ service, tool, evidence, taskRefs }) => ({
      service,
      tool,
      evidence: evidence ?? taskRefs,
    })),
    activeWatches,
    uncertain: trace.uncertain,
    watch: tools.size
      ? {
          action: 'watch',
          target: 'repeatable observation ref for an outstanding result or requested notification',
          argumentsJson:
            '{"args":{...exact tool input...},"goal":"what to report for this user request"}',
          intervalMinutes: 1,
          expiresHours: 24,
        }
      : undefined,

    search: canSearch
      ? {
          action: 'search',
          description:
            'Live public web research with sources. Only public terms, no account or private data.',
          argumentsJson: '{"query":"public question"}',
        }
      : undefined,
    searchResults: trace.searches,
    pageNote: trace.pageNote,
    results: receipts,
    detail: trace.detail,
  })
  async function inBrowser(step: Side | ModelDecision) {
    const decision = 'key' in step ? { key: step.key, args: { ...step.args } } : step
    if ('key' in decision) delete decision.args.trace
    const result = await browserAnswer(
      ctx,
      room,
      prompt,
      decision,
      signal,
      services.model,
      before.values,
      browser,
      recentRequests,
      slice,
      {
        catalog: catalogNow(),
        switchTo: (choice, trail) => {
          trace.fromPage = true
          trace.pageTrail = trail
          trace.pageNote = publicLine(choice.finding) || trail.note
          trace.choice = choice
          return checkpoint(trace)
        },
      },
    )
    if ('pending' in result && result.pending?.key.startsWith('web.')) {
      // Never forward private trace data to the browser process.
      return { ...result, pending: { ...result.pending, args: { ...result.pending.args, trace } } }
    }
    return result
  }

  if (confirmed?.key === 'mcp.search' && (!saved?.lookup || !canSearch)) throw Error('DENIED')
  if (confirmed) {
    if (enabled(ctx) && ['web.act', 'web.open', 'web.resume'].includes(confirmed.key))
      return inBrowser(confirmed)
    if (confirmed.key === 'mcp.watch') {
      const { id, name, revision, values, goal } = confirmed.args
      if (typeof id !== 'string' || typeof name !== 'string' || revision !== state.revision)
        return panel(problem(Error('MCP_CONFLICT')))
      try {
        const plan = planWatch(
          state,
          id,
          name,
          values as Record<string, unknown>,
          goal as string,
          true,
        )
        return await schedule(plan)
      } catch (e) {
        return panel(problem(e))
      }
    }
    if (confirmed.key === 'mcp.add') {
      const { revision, name, url } = confirmed.args
      if (typeof name !== 'string' || typeof url !== 'string' || revision !== state.revision)
        return panel(problem(Error('MCP_CONFLICT')))
      try {
        const data = await services.edit(ctx, { revision, name, url, auth: 'none', action: 'save' })
        const latest = data.links.at(-1)!
        return panel(
          'اتصال «' + latest.name + '» ثبت شد. ' + latest.tools.length + ' ابزار شناسایی شد.',
          { page: 'detail', id: latest.id },
        )
      } catch (e) {
        return panel(problem(e), { page: 'new', name, url })
      }
    }
    if (confirmed.key === 'mcp.bulk') {
      const { id, revision, mode, scope, tools: selected } = confirmed.args
      if (typeof id !== 'string' || revision !== state.revision || !Array.isArray(selected))
        return panel(problem(Error('MCP_CONFLICT')))
      try {
        await services.edit(ctx, { action: 'bulk', id, revision, mode, scope, tools: selected })
        return panel('دسترسی ' + selected.length.toLocaleString('fa-IR') + ' ابزار تغییر کرد.', {
          page: 'detail',
          id,
        })
      } catch (e) {
        return panel(problem(e))
      }
    }
    if (confirmed.key === 'mcp.mode') {
      const { id, revision, mode, tool } = confirmed.args
      if (typeof id !== 'string' || revision !== state.revision)
        return panel(problem(Error('MCP_CONFLICT')))
      try {
        await services.edit(ctx, { action: 'mode', id, revision, mode, tool })
        return panel('مجوز ابزار تغییر کرد.', { page: 'detail', id })
      } catch (e) {
        return panel(problem(e))
      }
    }
    if (confirmed.key === 'mcp.manage') {
      const { action, id, revision } = confirmed.args
      if (typeof action !== 'string' || !Object.hasOwn(words, action)) throw Error('DENIED')
      const target = state.links.find((l) => l.id === id)
      if (!target || revision !== state.revision) return panel(problem(Error('MCP_CONFLICT')))
      try {
        await services.edit(ctx, { action, id, revision })
        return panel(
          words[action as keyof typeof words] + ' «' + target.name + '» انجام شد.',
          action === 'remove' ? { page: 'list' } : { page: 'detail', id: target.id },
        )
      } catch (e) {
        return panel(problem(e))
      }
    }
    if (confirmed.key === 'mcp.call') {
      const { trace: _trace, progress, ...request } = confirmed.args
      const tool = state.links
        .find((l) => l.id === request.id)
        ?.tools.find((t) => t.name === request.tool)
      const error = await safeCall(request as Call, tool?.mode === 'ask', progress)
      if (error) return error
      if (slice) return checkpoint(trace)
    } else if (!['mcp.resume', 'mcp.search'].includes(confirmed.key) || !saved)
      throw Error('DENIED')
  }
  const start = Date.now()
  const web = enabled(ctx)
    ? await browser(ctx, { op: 'status', room }).catch(() => ({ state: 'offline' }))
    : undefined
  let retried = false
  for (;;) {
    signal.throwIfAborted()
    if (trace.lookup) {
      if (!canSearch) throw Error('DENIED')
      const { query, label } = trace.lookup
      delete trace.lookup
      await slice?.check()
      await activity?.start('search', label, 'جست‌وجو در وب')
      let result: string
      try {
        // The search-only process receives no conversation, private tools, browser or attachments.
        const report = await services.model(ctx, [], query, signal, undefined, {
          publicLookup: true,
        })
        if (report.action !== 'none' || !report.text || hasCredential(report.text))
          throw Error('CODEX_SEARCH')
        result = report.text.slice(0, 9000)
        await activity?.end('نتیجهٔ جست‌وجو دریافت شد.')
      } catch (err) {
        signal.throwIfAborted()
        if (err instanceof Error && err.message === 'CANCELLED') throw err
        result = 'Search unavailable. No verified evidence returned.'
        await activity?.end('جست‌وجو نتیجهٔ قابل استناد نداد.')
      }
      trace.searches = [...(trace.searches || []), { query, result }].slice(-4)
      if (slice) return checkpoint(trace)
    }
    const first = !trace.fromPage && !trace.seen.length && !receipts.length
    const last = receipts.at(-1)
    const askModel = (final = false) =>
      services.model(ctx, history, prompt, signal, before.values, {
        ...catalogNow(),
        browser: web ? browserEntry(web, prompt) : undefined,
        learn: !!book?.enabled && first && !confirmed && !trace.searches?.length,
        titleRequest: first ? topic?.request : undefined,
        canCall: !final,
        final,
      })
    let reply: Awaited<ReturnType<typeof personalChat>>
    try {
      const routed = trace.choice
      delete trace.choice
      reply =
        routed ??
        (await askModel().catch((e) => {
          if (
            retried ||
            signal.aborted ||
            Date.now() - start > 45000 ||
            !(e instanceof Error) ||
            e.message !== 'CODEX_FAILED'
          )
            throw e
          retried = true
          return askModel()
        }))
    } catch (e) {
      if (receipts.length || trace.uncertain) return finish()
      throw e
    }
    signal.throwIfAborted()
    if (first) await acceptTitle(reply.roomTitle)
    if (first && book?.enabled && !confirmed && !trace.searches?.length && reply.memories)
      await learn(
        ctx.name,
        book,
        prompt,
        reply.memories,
        web?.state === 'connected' && 'origin' in web ? web.origin : undefined,
      ).catch(() => console.warn('Could not save a memory'))
    if (!first)
      await activity?.finding(
        activity.snapshot().progress?.at(-1)?.kind === 'search' ? 'search' : 'tool',
        reply.finding,
      )
    if (web && first) {
      const handoff = siteHandoff(prompt, reply, web)
      if (handoff) return handoff
    }
    if (reply.action === 'none') {
      if (receipts.length) return finish(reply.text)
      if (!first) return { text: reply.text, blocks: [] }
      return { blocks: [], ...(await applySuggestion(ctx.name, before, reply)) }
    }
    if (enabled(ctx) && reply.action === 'browser') {
      if (reply.target === 'read' && trace.pageTrail)
        return inBrowser({ key: 'web.resume', args: { trail: trace.pageTrail } })
      return inBrowser(reply)
    }
    if (reply.action === 'search' && canSearch) {
      let query = ''
      try {
        query = publicLine(args(reply.argumentsJson).query, 240)
      } catch {}
      if (!query)
        return { text: 'برای جست‌وجو یک عبارت عمومی بدون اطلاعات خصوصی لازم است.', blocks: [] }
      const key = fingerprint(['search', query])
      if (seen.has(key)) {
        const answer = await askModel(true)
        return {
          text: answer.action === 'none' ? answer.text : 'جست‌وجوی تکراری نتیجهٔ تازه‌ای نداشت.',
          blocks: [],
        }
      }
      record(key)
      trace.lookup = { query, label: publicLine(reply.progress, 100) }
      if (last || trace.fromPage)
        return review(
          'جست‌وجوی عمومی',
          'وب',
          '',
          { 'عبارت جست‌وجو': query },
          { key: 'mcp.search', args: { trace } },
        )
      if (slice) return checkpoint(trace)
      continue
    }
    const onPhone = phoneTool(phones, reply.target)
    if (onPhone && (reply.action === 'call' || reply.action === 'describe')) {
      let parsed
      try {
        if (reply.action === 'call') parsed = onPhone.input.safeParse(args(reply.argumentsJson))
      } catch {}
      if (!parsed?.success) {
        const failure: Failure = {
          service: 'phone',
          tool: onPhone.name,
          reason: 'input',
          detail: parsed
            ? z.prettifyError(parsed.error).slice(0, 600)
            : 'Use action=call with one JSON object that fits the input in mcp.servers.',
          readOnly: !!onPhone.read,
        }
        if (!reject(failure))
          return finish('ورودی این کار گوشی کامل نشد. جزئیاتش را در یک پیام بنویس.')
        record('rejected:' + trace.failures!.length)
        if (slice) return checkpoint(trace)
        continue
      }
      // Keep the plan on the server. The handset sees only the current tool's arguments.
      const { then: next, ...stepArgs } = parsed.data as Record<string, unknown>
      const key = fingerprint(['phone', onPhone.offer.device, onPhone.name, stepArgs])
      if (seen.has(key)) {
        const final = await askModel(true).catch(() => undefined)
        return finish(final?.action === 'none' ? final.text : undefined)
      }
      record(key)
      await activity?.start('tool', reply.progress, onPhone.title)
      // What came from a page, a search or another service never acts on the phone by itself.
      const { device } = onPhone.offer
      const remote = onPhone.offer.remote && onPhone.offer
      if (remote) trace.phoneSource = remote.binding
      const outside =
        !!onPhone.confirm ||
        !!trace.fromPage ||
        !!trace.fromService ||
        !!trace.searches?.length ||
        (!!last && trace.source !== 'phone')
      // On a phone that is not in the hand, its owner taps for everything except a look-up.
      const confirm = outside || (!!remote && !answersAlone(remote, onPhone.name))
      return {
        text: '',
        blocks: [
          {
            type: 'phone',
            device,
            ...(remote ? { remote: true, phone: remote.name } : {}),
            tool: onPhone.name,
            readOnly: !!onPhone.read,
            title: onPhone.title,
            args: stepArgs,
            confirm,
          },
        ],
        pending: {
          key: 'phone.run',
          args: {
            trace,
            device,
            title: onPhone.title,
            ...(next ? { plan: { source: reply.target, next } } : {}),
            ...(remote
              ? { ticket: newTicket(), binding: remote.binding, alone: !confirm }
              : { localSession: onPhone.offer.localSession }),
          },
        } as Side,
      }
    }
    const link = links.get(reply.target)
    const entry = tools.get(reply.target)
    if (reply.action === 'describe' && entry) {
      const key = 'describe:' + reply.target
      if (seen.has(key))
        return receipts.length
          ? finish()
          : panel('تعریف ابزار تغییری نکرد. ورودی موردنیاز را بررسی کن.')
      record(key)
      await activity?.start('tool', reply.progress, 'بررسی ورودی‌های ابزار')
      trace.detail = {
        target: reply.target,
        input: entry.tool.input,
        description: entry.tool.description,
      }
      await activity?.end('مشخصات ابزار دریافت شد.')
      if (slice) return checkpoint(trace)
      continue
    }
    if (reply.action === 'call' && entry) {
      let values: Record<string, unknown>
      try {
        values = args(reply.argumentsJson)
      } catch (e) {
        const { link, tool } = entry
        const detail = 'argumentsJson must be one JSON object without credentials.'
        if (
          !reject({
            service: link.name,
            tool: tool.name,
            reason: 'input',
            detail,
            readOnly: tool.readOnly,
          })
        )
          return panel(problem(e))
        record('rejected:' + trace.failures!.length)
        if (slice) return checkpoint(trace)
        continue
      }
      const { link, tool } = entry
      if (trace.uncertain?.service === link.name && trace.uncertain.tool === tool.name)
        return finish()
      const request: Call = {
        id: link.id,
        revision: state.revision,
        tool: tool.name,
        digest: tool.digest,
        args: values,
      }
      const key = fingerprint([link.id, tool.name, values])
      if (seen.has(key)) {
        const final = await askModel(true).catch(() => undefined)
        return finish(final?.action === 'none' ? final.text : undefined)
      }
      record(key)
      // Output data is never permission for another service or a new write.
      const reviewRequired =
        tool.mode === 'ask' ||
        trace.fromPage ||
        (!!trace.searches?.length && !tool.readOnly) ||
        // A refused write may have changed something. The next one needs the user.
        (!tool.readOnly && !!trace.failures?.some((f) => f.reason === 'refused' && !f.readOnly)) ||
        (last && (!tool.readOnly || trace.source !== link.id))
      if (reviewRequired)
        return review(tool.name, link.name, link.url, values, {
          key: 'mcp.call',
          args: { ...request, trace, progress: publicLine(reply.progress, 100) },
        })
      const error = await safeCall(request, false, reply.progress)
      if (error) return error
      if (slice) return checkpoint(trace)
      continue
    }
    if (reply.action === 'watch' && entry) {
      const { link, tool } = entry
      try {
        const { args: values, goal } = watchInput.parse(args(reply.argumentsJson))
        if (trace.uncertain?.service === link.name && trace.uncertain.tool === tool.name)
          return finish()
        const bound = followsSubject(trace, entry, values)
        const plan = planWatch(state, link.id, tool.name, values, goal, bound)
        await slice?.check()
        if (
          bound ||
          (watchMode(tool) === 'auto' &&
            (!last || trace.source === link.id) &&
            !trace.fromPage &&
            !trace.searches?.length)
        )
          return await schedule(plan, reply.progress)
        const request = review(
          'پیگیری در پس‌زمینه',
          link.name,
          link.url,
          { ابزار: tool.name, هدف: goal, ورودی: values },
          {
            key: 'mcp.watch',
            args: { id: link.id, name: tool.name, revision: state.revision, values, goal },
          },
        )
        return {
          ...request,
          blocks: request.blocks.map((b) => ({ ...b, watch: true, unverified: !tool.readOnly })),
        }
      } catch (e) {
        if (e instanceof Error && e.message === 'CANCELLED') throw e
        return panel('پیگیری به یک ابزار برای بررسی وضعیت، هدف روشن و ورودی معتبر نیاز دارد.', {
          page: 'detail',
          id: link.id,
        })
      }
    }
    // No administrative or preference changes can be triggered by remote data.
    if (receipts.length || trace.uncertain) return finish()
    if (!first) return panel('ابزار موردنظر رو از اتصال‌ها انتخاب کن.')
    if (reply.action === 'add' || (reply.action === 'edit' && link)) {
      try {
        const draft = form(prompt, reply.argumentsJson, reply.action === 'edit' ? link : undefined)
        if (reply.action === 'add' && draft.url && args(reply.argumentsJson).public === true) {
          const name = draft.name || new URL(draft.url).hostname
          return review('افزودن اتصال بدون کلید', name, draft.url, null, {
            key: 'mcp.add',
            args: { name, url: draft.url, revision: state.revision },
          })
        }
        return panel('مشخصات اتصال رو بررسی کن. اگر کلید لازم داره، فقط در فرم واردش کن.', draft)
      } catch {
        return panel('مشخصات رو در فرم اتصال وارد کن.', { page: 'new' })
      }
    }
    if (reply.action === 'manage')
      return panel(reply.text, link ? { page: 'detail', id: link.id } : { page: 'list' })
    if (link && reply.action === 'bulk') {
      const page = { page: 'detail', id: link.id } as const
      const options = readBatch(reply.argumentsJson)
      if (!options || !link.enabled)
        return panel('گروه و دسترسی موردنظر را در «تغییر گروهی» انتخاب کن.', page)
      const { mode, scope } = options
      const candidates = link.tools.filter((t) => inScope(t, scope))
      const selected = candidates.filter((t) => t.mode !== 'off' && t.mode !== mode)
      if (!selected.length)
        return panel(
          'در این گروه ابزاری برای تغییر نیست. ابزارهای خاموش از بخش «تغییر گروهی» قابل انتخاب‌اند.',
          page,
        )
      const names = selected.map((t) => t.name)
      const label = { auto: 'اجرای خودکار', ask: 'هر بار بپرس', off: 'خاموش' }[mode]
      const group = { readOnly: 'فقط‌خواندنی‌ها', other: 'سایر ابزارها', all: 'همهٔ ابزارها' }[scope]
      return review(
        label + ' · ' + group + ' · ' + names.length.toLocaleString('fa-IR') + ' تغییر',
        link.name,
        link.url,
        { tools: names },
        {
          key: 'mcp.bulk',
          args: { id: link.id, mode, scope, tools: names, revision: state.revision },
        },
        {
          auto: mode === 'auto',
          other: selected.filter((t) => !t.readOnly).length,
          hidden: candidates.filter((t) => t.mode === 'off').length,
        },
      )
    }
    if (entry && (reply.action === 'off' || reply.action === 'ask' || reply.action === 'auto')) {
      return review(
        modes[reply.action],
        entry.link.name,
        entry.link.url,
        { tool: entry.tool.name },
        {
          key: 'mcp.mode',
          args: {
            id: entry.link.id,
            tool: entry.tool.name,
            mode: reply.action,
            revision: state.revision,
          },
        },
        { auto: reply.action === 'auto', other: entry.tool.readOnly ? 0 : 1, hidden: 0 },
      )
    }
    if (link && Object.hasOwn(words, reply.action)) {
      return review(
        words[reply.action as keyof typeof words] + ' اتصال',
        link.name,
        link.url,
        null,
        {
          key: 'mcp.manage',
          args: { action: reply.action, id: link.id, revision: state.revision },
        },
      )
    }
    return panel('این اتصال یا ابزار رو پیدا نکردم. فهرست اتصال‌ها رو بررسی کن.')
  }
}
