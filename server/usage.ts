import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { rows } from './db.ts'

const count = z.int().min(0).max(1_000_000_000)
const measurement = z
  .object({ input: count, output: count, cached: count.default(0), reasoning: count.default(0) })
  .refine((x) => x.cached <= x.input && x.reasoning <= x.output)

export async function recordUsage(account: string, model: string, usage: unknown, created = Date.now()) {
  const u = measurement.safeParse(usage).data
  // A missing report is different from a turn consuming zero tokens.
  await rows(
    'INSERT INTO personal_usage(id,account,created,model,input_tokens,output_tokens,cached_tokens,reasoning_tokens) VALUES(?,?,?,?,?,?,?,?)',
    randomUUID(),
    account,
    created,
    model.slice(0, 100),
    u?.input ?? null,
    u?.output ?? null,
    u?.cached ?? null,
    u?.reasoning ?? null,
  )
}
const day = 86400000
const tehran = 210 * 60000
const hour = 3600000
type Counts = {
  calls: number
  measured: number
  input: number
  output: number
  cached: number
  reasoning: number
}
const empty = (): Counts => ({ calls: 0, measured: 0, input: 0, output: 0, cached: 0, reasoning: 0 })
function add(target: Counts, item: Counts) {
  target.calls += item.calls
  target.measured += item.measured
  target.input += item.input
  target.output += item.output
  target.cached += item.cached
  target.reasoning += item.reasoning
}
const persianDay = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
  timeZone: 'Asia/Tehran',
  day: 'numeric',
})
function startOfMonth(date: number) {
  return date - (Number(persianDay.format(date)) - 1) * day
}
function startOfWeek(date: number) {
  return date - ((new Date(date + tehran).getUTCDay() + 1) % 7) * day
}
// One snapshot for all graphs. Keep today's hours, collapse older activity to days
// and omit model names from the historical aggregate beyond 30 days.
export async function usageFor(account: string, now = Date.now()) {
  const today = Math.floor((now + tehran) / day) * day - tehran
  const from = today - 29 * day
  const usage = await rows(
    `SELECT CAST((created+12600000)/86400000 AS BIGINT) AS bucket,
 CASE WHEN created>=? THEN model ELSE '' END AS group_model,
 CASE WHEN created>=? THEN CAST((created+12600000)/3600000 AS BIGINT) ELSE NULL END AS slot,
 min(created) AS first,count(*) AS calls,count(input_tokens) AS measured,sum(input_tokens) AS inp,sum(output_tokens) AS outp,
 sum(cached_tokens) AS cached,sum(reasoning_tokens) AS reasoning
 FROM personal_usage WHERE account=? AND created<=? GROUP BY 1,2,3 ORDER BY 1 DESC,2,3`,
    from,
    today,
    account,
    now,
  )
  const lifetime = empty(),
    entries = new Map<string, Counts & { model: string; date: number }>()
  const series = (date: number, step: number, length: number) =>
    Array.from({ length }, (_, i) => ({ date: date + i * step, ...empty() }))
  const hourly = series(today, hour, 24),
    daily = series(from, day, 30)
  const since = usage.length ? Math.min(...usage.map((r) => Number(r.first))) : null
  const firstDay = Math.floor(((since ?? today) + tehran) / day) * day - tehran
  const firstWeek = startOfWeek(firstDay)
  const weekly = series(firstWeek, 7 * day, 1 + (startOfWeek(today) - firstWeek) / (7 * day))
  const monthly = []
  for (let date = startOfMonth(today); date >= startOfMonth(firstDay); date = startOfMonth(date - day))
    monthly.push({ date, ...empty() })
  monthly.reverse()
  let month = monthly.length - 1
  for (const row of usage) {
    const date = Number(row.bucket) * day - tehran
    const item = {
      calls: Number(row.calls),
      measured: Number(row.measured),
      input: Number(row.inp),
      output: Number(row.outp),
      cached: Number(row.cached),
      reasoning: Number(row.reasoning),
    }
    add(lifetime, item)
    add(weekly[Math.floor((date - firstWeek) / (7 * day))], item)
    while (month > 0 && monthly[month].date > date) month--
    add(monthly[month], item)
    if (date < from) continue
    add(daily[(date - from) / day], item)
    if (date === today) add(hourly[Number(row.slot) % 24], item)
    const k = date + '|' + row.group_model
    if (!entries.has(k)) entries.set(k, { date, model: row.group_model, ...empty() })
    add(entries.get(k)!, item)
  }
  return { since, lifetime, today, now, entries: [...entries.values()], hourly, daily, weekly, monthly }
}
