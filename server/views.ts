import type { z } from 'zod'
import type { chosen, run, view } from './viewSchema.ts'
import type { Ctx } from './config.ts'
import type { Catalog, Entry } from './mcp.ts'
import { ToolError } from './mcp.ts'
import { answer, chart, dataRows, facts, table, type Reply } from './presentation.ts'

type Run = z.infer<typeof run>
type Items = Extract<z.infer<typeof view>, { type: 'items' }>
type Row = Record<string, unknown>
type Chosen = z.infer<typeof chosen>

const shown = (v: unknown) => (typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')).slice(0, 200)
const leftOf = (v: Items, row: Row) => (v.left ? Math.max(0, Number(row[v.left.key]) || 0) : undefined)
function shortcut(ctx: Ctx, id: string) {
  return ctx.shortcuts.find((s) => s.id === id)
}
export function actionOf(ctx: Ctx, id: string) {
  const r = shortcut(ctx, id)?.run
  if (!r || r.view.type !== 'items' || !r.view.action) return undefined
  const policy = ctx.config.servers[r.server].tools[r.view.action.tool]
  return ctx.caps.includes(policy.capability)
    ? { run: r, view: r.view, action: r.view.action }
    : undefined
}
async function read(tools: Catalog, r: Run) {
  const tool = tools.find(r.server, r.tool)
  if (!tool) throw Error('DENIED')
  return tools.call(tool, r.args)
}
export async function open(ctx: Ctx, tools: Catalog, id: string): Promise<Reply> {
  const s = shortcut(ctx, id)
  if (!s?.run) throw Error('DENIED')
  const data = await read(tools, s.run),
    v = s.run.view
  if (v.type === 'table') {
    if (!v.columns) return answer(s.title, table(data))
    return answer(s.title, {
      type: 'table',
      headers: v.columns.map((c) => c.label),
      rows: dataRows(data).map((row) => v.columns!.map((c) => shown(row[c.key]))),
    })
  }
  if (v.type === 'chart') {
    const card: any = chart(data, v.x, v.y)
    if (card.type !== 'chart') return answer(s.title, card)
    if (v.unit) card.unit = v.unit
    const points = card.points as { label: string; value: number }[]
    const say = (n: number) => +n.toFixed(3) + (v.unit ? ' ' + v.unit : '')
    const top = points.reduce((a, b) => (a.value >= b.value ? a : b))
    const metrics = [
      ...(v.total ? [[v.total, say(points.reduce((n, p) => n + p.value, 0))]] : []),
      ...(v.top ? [[v.top + ' · ' + top.label, say(top.value)]] : []),
    ]
    return answer(s.title, ...(metrics.length ? [{ type: 'metric', rows: metrics }] : []), card)
  }
  const act = actionOf(ctx, id)?.action
  return answer(s.title, {
    type: 'items',
    search: v.search,
    empty: v.empty,
    items: dataRows(data).map((row) => {
      const left = leftOf(v, row)
      return {
        id: shown(row[v.id]),
        title: shown(row[v.title]),
        details: [
          ...v.details
            .filter((d) => row[d.key] != null && row[d.key] !== '')
            .map((d) => [d.label, shown(row[d.key]), d.unit].filter(Boolean).join(' ')),
          // Without a unit only an unavailable row is marked.
          ...(left === 0 ? [v.left!.none] : left && v.left!.unit ? [left + ' ' + v.left!.unit] : []),
        ],
        ...(left === undefined ? {} : { left }),
      }
    }),
    ...(act && tools.find(s.run.server, act.tool)
      ? { action: { key: id, label: act.label, fields: act.fields } }
      : {}),
  })
}
// The row is read again, so neither the identifier nor what is left comes from the phone.
export async function choose(
  ctx: Ctx,
  tools: Catalog,
  i: Chosen,
  propose: (key: string, args: Row, rows: string[][]) => Reply,
): Promise<Reply> {
  const found = actionOf(ctx, i.key)
  const tool = found && tools.find(found.run.server, found.action.tool)
  if (!found || !tool) throw Error('DENIED')
  const { view: v, action: act } = found
  const row = dataRows(await read(tools, found.run)).find((r) => shown(r[v.id]) === i.item)
  const left = row && leftOf(v, row)
  if (!row || left === 0) return answer('این مورد دیگر در دسترس نیست. فهرست را دوباره باز کن.')
  const args: Row = { [act.item]: row[v.id] }
  const rows = [[act.label, shown(row[v.title]) + ' · ' + shown(row[v.id])]]
  for (const f of act.fields) {
    const raw = String(i.values[f.name] ?? '').trim()
    if (!raw && f.optional) continue
    const n = Number(raw)
    const ok =
      !!raw &&
      (f.kind === 'text'
        ? raw.length <= 280
        : f.kind === 'code'
          ? /^\d{1,20}$/.test(raw)
          : f.kind === 'choice'
            ? f.options!.includes(raw)
            : f.kind === 'count'
              ? Number.isInteger(n) && n >= 1 && n <= (left ?? 99)
              : Number.isFinite(n))
    if (!ok) return answer('مقدار «' + f.label + '» درست نیست. فهرست را باز کن و دوباره وارد کن.')
    args[f.name] = f.kind === 'number' || f.kind === 'count' ? n : raw
    rows.push([f.label, raw])
  }
  try {
    return propose(tool, args, rows)
  } catch (e) {
    if (e instanceof ToolError) return answer('این سرویس مقدارهای واردشده را نپذیرفت. دوباره وارد کن.')
    throw e
  }
}
// Titles in the tool contract read better than raw input names.
export function named(e: Entry, args: Row) {
  const props = (e.t.inputSchema.properties || {}) as Record<string, { title?: unknown }>
  return facts(args).map(([k, v]) => {
    const title = Object.hasOwn(props, k) ? props[k]?.title : undefined
    return [typeof title === 'string' && title ? title.slice(0, 60) : k, v]
  })
}
