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
export async function usageFor(account: string, now = Date.now()) {
  const today = Math.floor((now + tehran) / day) * day - tehran
  const from = today - 29 * day
  const entries = await rows(
    `SELECT CAST((created+12600000)/86400000 AS BIGINT) AS bucket,model,
 count(*) AS calls,count(input_tokens) AS measured,sum(input_tokens) AS inp,sum(output_tokens) AS outp,
 sum(cached_tokens) AS cached,sum(reasoning_tokens) AS reasoning
 FROM personal_usage WHERE account=? AND created>=? AND created<=? GROUP BY 1,2 ORDER BY 1 DESC,2`,
    account,
    from,
    now,
  )
  const lifetime = await rows(
    'SELECT count(*) AS calls,count(input_tokens) AS measured,sum(input_tokens) AS inp,sum(output_tokens) AS outp,sum(cached_tokens) AS cached,sum(reasoning_tokens) AS reasoning,min(created) AS first FROM personal_usage WHERE account=?',
    account,
  )
  const normalize = (v: any) => ({
    calls: Number(v.calls),
    measured: Number(v.measured),
    input: Number(v.inp),
    output: Number(v.outp),
    cached: Number(v.cached),
    reasoning: Number(v.reasoning),
  })
  return {
    since: lifetime[0].first === null ? null : Number(lifetime[0].first),
    lifetime: normalize(lifetime[0]),
    today,
    entries: entries.map((row) => ({
      ...normalize(row),
      date: Number(row.bucket) * day - tehran,
      model: row.model,
    })),
  }
}
