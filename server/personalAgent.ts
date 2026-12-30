import type { Ctx } from './config.ts'
import { rows } from './db.ts'
import { isPersonal, personalChat } from './personal.ts'
import { browser, browserAnswer, enabled, requestedSites, siteHandoff } from './browser.ts'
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
import { listWatches, planWatch, startWatch, taskRefs } from './watches.ts'

type Side = { key: string; args: Record<string, unknown> }
type Page = { page: 'list' | 'new' | 'edit' | 'detail'; id?: string; name?: string; url?: string }
type Receipt = { service: string; tool: string; result: string }
type ToolEntry = { link: Registry['links'][number]; tool: Registry['links'][number]['tools'][number] }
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
    blocks: [{ type: 'mcpReview', title, service, url, params, access }],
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
  return { page: link ? 'edit' : 'new', id: link?.id, name: name || link?.name, url: url || link?.url }
}
function summary(receipts: Receipt[], text?: string) {
  return {
    text: text || 'اجرا انجام شد، ولی خلاصه‌سازی در دسترس نیست. نتیجه را قبل از تکرار بررسی کن.',
    blocks: receipts.map((r) => ({
      type: 'mcpReceipt',
      service: r.service,
      tool: r.tool,
      taskRefs: r.tool.startsWith('griffin_') ? taskRefs(r.result) : undefined,
      result: text ? undefined : r.result,
    })),
  }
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
) {
  if (!isPersonal(ctx)) throw Error('DENIED')
  signal.throwIfAborted()
  const before = await settingsFor(ctx.name)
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
  const receipts: Receipt[] = []
  if (files?.length) {
    // The attachment turn is analysis-only. Data inside a file cannot trigger a tool or a setting change.
    const answer = await services.model(
      ctx,
      history,
      prompt,
      signal,
      before.values,
      { canCall: false, final: true, attachments: files.map(({ image, ...part }) => part) },
      files.flatMap((p) => (p.image ? [p.image] : [])),
    )
    return { text: answer.text, blocks: [] }
  }
  const recentRequests = past
    .filter((h) => JSON.parse(h.output).browserOpen)
    .slice(-5)
    .map((h) => String(JSON.parse(h.payload).text || '').slice(0, 900))
    .filter((v) => !hasCredential(v))
  const seen = new Set<string>()
  let detail: unknown
  const safeCall = async (request: Call, approved: boolean) => {
    try {
      receipts.push(await services.call(ctx, request, approved, signal))
    } catch (e) {
      const unknown = e instanceof Error && e.message === 'MCP_CONNECTION'
      return panel(
        unknown ? 'نتیجهٔ اجرا نامشخص است. قبل از تکرار، سرویس مقصد را بررسی کن.' : problem(e),
        { page: 'detail', id: request.id },
      )
    }
  }
  const schedule = async (id: string, name: string, values: Record<string, unknown>) => {
    const plan = planWatch(state, id, name, values)
    const source =
      plan.call.tool === 'griffin_wait' &&
      plan.call.args.taskId &&
      [...past]
        .reverse()
        .find((h) =>
          JSON.parse(h.output).blocks?.some(
            (b: any) =>
              b.type === 'mcpReceipt' &&
              b.service === state.links.find((l) => l.id === id)?.name &&
              b.taskRefs?.includes(plan.call.args.taskId),
          ),
        )
    return await startWatch(ctx, room, (source && JSON.parse(source.payload).text) || prompt, plan)
  }
  if (confirmed) {
    if (enabled(ctx) && ['web.act', 'web.open', 'web.resume'].includes(confirmed.key))
      return browserAnswer(
        ctx,
        room,
        prompt,
        confirmed,
        signal,
        services.model,
        before.values,
        browser,
        recentRequests,
        slice,
      )
    if (confirmed.key === 'mcp.watch') {
      const { id, name, revision, values } = confirmed.args
      if (typeof id !== 'string' || typeof name !== 'string' || revision !== state.revision)
        return panel(problem(Error('MCP_CONFLICT')))
      try {
        return await schedule(id, name, values as Record<string, unknown>)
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
    if (confirmed.key !== 'mcp.call') throw Error('DENIED')
    const error = await safeCall(confirmed.args as Call, true)
    if (error) return error
  }
  const start = Date.now()
  const web = enabled(ctx)
    ? await browser(ctx, { op: 'status', room }).catch(() => ({ state: 'offline' }))
    : undefined
  let retried = false
  for (let step = 0; step < 5; step++) {
    signal.throwIfAborted()
    const final = !!confirmed || receipts.length >= 3 || step === 4
    // Retry only model inference. Never replay a tool or an approved change.
    const askModel = () =>
      services.model(ctx, history, prompt, signal, before.values, {
        // Summarising a receipt forbids additional calls, not knowledge of connected services.
        servers: final
          ? servers.map(({ tools, ...server }) => ({
              ...server,
              tools: tools.map(({ ref, name, mode, readOnly }) => ({ ref, name, mode, readOnly })),
            }))
          : servers,
        priorReceipts: prior.map(({ service, tool, taskRefs }) => ({ service, tool, taskRefs })),
        activeWatches,
        browser: web ? { ...web, requestedSites: requestedSites(prompt) } : undefined,
        canCall: !final,
        detail,
        results: receipts,
        final,
      })
    let reply: Awaited<ReturnType<typeof personalChat>>
    let offerOnly = false
    try {
      reply = await askModel().catch((e) => {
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
      })
    } catch (e) {
      if (receipts.length) return summary(receipts)
      throw e
    }
    signal.throwIfAborted()
    if (
      !final &&
      step === 0 &&
      reply.action === 'none' &&
      activeWatches.length === 0 &&
      !/(نکن|نمی.?خوام|متوقف|لغو|توقف|cancel|stop)/i.test(prompt) &&
      /(خبرم|پیگیری کن|اطلاع.*بده|notify me|keep checking)/i.test(prompt) &&
      /(آماده|تمام|نتیجه|انجام|وقتی|پیگیری|done|finish)/i.test(prompt)
    ) {
      // A missed intent can only offer a review for a known service. Never start it implicitly.
      const last = prior[0]
      const entry = [...tools.entries()].find(
        ([, v]) =>
          v.link.name === last?.service &&
          last?.tool.startsWith('griffin_') &&
          v.tool.name === 'griffin_tasks',
      )
      if (entry) {
        offerOnly = true
        reply = { ...reply, action: 'watch', target: entry[0], argumentsJson: '{}' }
      }
    }
    if (web && !final && step === 0) {
      const handoff = siteHandoff(prompt, reply, web)
      if (handoff) return handoff
    }
    if (final || reply.action === 'none') {
      if (receipts.length) return summary(receipts, reply.action === 'none' ? reply.text : undefined)
      if (final) return panel('برای ادامه، ابزار یا درخواستت رو دقیق‌تر مشخص کن.')
      if (step > 0) return { text: reply.text, blocks: [] }
      return { blocks: [], ...(await applySuggestion(ctx.name, before, reply)) }
    }
    if (enabled(ctx) && step === 0 && reply.action === 'browser')
      return browserAnswer(
        ctx,
        room,
        prompt,
        reply,
        signal,
        services.model,
        before.values,
        browser,
        recentRequests,
        slice,
      )
    const link = links.get(reply.target)
    const entry = tools.get(reply.target)
    if (reply.action === 'describe' && entry) {
      detail = { target: reply.target, input: entry.tool.input, description: entry.tool.description }
      continue
    }
    if (reply.action === 'call' && entry) {
      let values
      try {
        values = args(reply.argumentsJson)
      } catch (e) {
        return panel(problem(e))
      }
      const { link, tool } = entry
      const request: Call = {
        id: link.id,
        revision: state.revision,
        tool: tool.name,
        digest: tool.digest,
        args: values,
      }
      if (receipts.length && (tool.mode !== 'auto' || receipts[0].service !== link.name))
        return summary(receipts)
      if (tool.mode === 'ask')
        return review(tool.name, link.name, link.url, values, { key: 'mcp.call', args: request })
      const key = reply.target + JSON.stringify(values)
      if (seen.has(key)) return summary(receipts)
      seen.add(key)
      const error = await safeCall(request, false)
      if (error) return error
      continue
    }
    // Remote data cannot request administrative or preference changes.
    if (receipts.length) return summary(receipts)
    if (step > 0) return panel('ابزار موردنظر رو از اتصال‌ها انتخاب کن.')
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
    if (reply.action === 'watch') {
      if (!entry) return panel('کدام کار را پیگیری کنم؟ نام سرویس و کار را بگو.')
      const { link, tool } = entry
      let name = tool.name
      let values: Record<string, unknown>
      try {
        values = args(reply.argumentsJson)
        const last = prior.find((p) => p.service === link.name && p.tool.startsWith('griffin_'))
        if (name === 'griffin_wait' && !values.taskId && last) {
          name = 'griffin_tasks'
          values = {}
        }
        if (name === 'griffin_tasks' && last?.taskRefs?.length > 1 && !values.contextId) {
          return {
            text:
              'چند کار در گریفین پیدا شد. شناسهٔ کدام کار را پیگیری کنم؟\n\n' +
              last.taskRefs.map((id: string) => '• ' + id).join('\n'),
            blocks: [],
          }
        }
        if (name === 'griffin_tasks' && last?.taskRefs?.length === 1 && !values.contextId) {
          name = 'griffin_wait'
          values = { taskId: last.taskRefs[0] }
        }
        if (
          name === 'griffin_wait' &&
          (!values.taskId ||
            (!prompt.includes(String(values.taskId)) &&
              !prior.some((p) => p.service === link.name && p.taskRefs?.includes(values.taskId))))
        )
          return panel('شناسهٔ دقیق این کار را در گفتگو ندارم. ابتدا فهرست کارهای گریفین را بگیر.')
        const plan = planWatch(state, link.id, name, values)
        const calls = plan.list ? [plan.list, plan.call] : [plan.call]
        if (
          !offerOnly &&
          calls.every((c) => link.tools.some((t) => t.name === c.tool && t.mode === 'auto'))
        )
          return await schedule(link.id, name, values)
        const title = plan.list ? 'پیگیری تنها کار فهرست گریفین' : 'پیگیری در پس‌زمینه'
        const request = review(
          title,
          link.name,
          link.url,
          { tools: calls.map((c) => c.tool), ...values },
          { key: 'mcp.watch', args: { id: link.id, name, revision: state.revision, values } },
        )
        return { ...request, blocks: request.blocks.map((b) => ({ ...b, watch: true })) }
      } catch {
        return panel('برای پیگیری به ابزار خواندن وضعیت نیاز دارم. وضعیت اتصال را بررسی کن.', {
          page: 'detail',
          id: link.id,
        })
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
        { key: 'mcp.bulk', args: { id: link.id, mode, scope, tools: names, revision: state.revision } },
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
      return review(words[reply.action as keyof typeof words] + ' اتصال', link.name, link.url, null, {
        key: 'mcp.manage',
        args: { action: reply.action, id: link.id, revision: state.revision },
      })
    }
    return panel('این اتصال یا ابزار رو پیدا نکردم. فهرست اتصال‌ها رو بررسی کن.')
  }
  return panel('درخواستت رو کوتاه‌تر کن.')
}
