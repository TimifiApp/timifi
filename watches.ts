import { randomUUID } from 'node:crypto'
import { context, type Ctx } from './config.ts'
import { one, rows } from './db.ts'
import { fingerprint as digestOf, observation } from './toolData.ts'
import { settingsFor } from './preferences.ts'
import { withinRequest } from './inference.ts'
import { isPersonal, personalChat } from './personal.ts'
import { invoke, registry, hasCredential, type Call, type Registry } from './personalLinks.ts'
import { notify } from './push.ts'

type WatchTool = Registry['links'][number]['tools'][number]
type State = {
  call: Call
  goal: string
  approved: boolean
  baseline?: string
  previous?: string
  failures: number
  checks: number
}
const minute = 60000,
  day = 1440 * minute,
  lease = 7 * minute
export function watchMode(t: WatchTool) {
  if (t.mode === 'off' || t.noRepeat) return 'off'
  return t.readOnly && t.mode === 'auto' ? 'auto' : 'ask'
}
export function planWatch(
  state: Registry,
  id: string,
  name: string,
  args: Record<string, unknown>,
  goal: string,
  approved = false,
): State {
  const link = state.links.find((l) => l.id === id && l.enabled)
  const tool = link?.tools.find((t) => t.name === name)
  if (!tool || watchMode(tool) === 'off') throw Error('MCP_OFF')
  if (
    !args ||
    typeof args !== 'object' ||
    Array.isArray(args) ||
    !goal?.trim() ||
    goal.length > 600 ||
    hasCredential(JSON.stringify([args, goal]))
  )
    throw Error('MCP_ARGS')
  return {
    call: { id, revision: state.revision, tool: name, digest: tool.digest, args, recurring: true },
    goal,
    approved,
    failures: 0,
    checks: 0,
  }
}
function validate(state: Registry, plan: State) {
  const link = state.links.find((l) => l.id === plan.call.id && l.enabled)
  const tool = link?.tools.find((t) => t.name === plan.call.tool)
  if (
    !link ||
    !tool ||
    !plan.call.recurring ||
    state.revision !== plan.call.revision ||
    tool.digest !== plan.call.digest ||
    watchMode(tool) === 'off' ||
    (watchMode(tool) === 'ask' && !plan.approved)
  )
    throw Error('MCP_CONFLICT')
  return { link, tool }
}
export async function startWatch(ctx: Ctx, room: string, title: string, plan: State) {
  if (!isPersonal(ctx)) throw Error('DENIED')
  const state = await registry(ctx)
  const { link } = validate(state, plan)
  const fingerprint = digestOf([link.id, plan.call.tool, plan.call.args, plan.goal])
  const now = Date.now()
  const item = await one(
    "INSERT INTO watches(id,account,generation,room,service,title,body,created,until_at,next_at,changed,status,fingerprint) SELECT ?,?,?,?,?,?,?,?,?,?,?,'active',? WHERE (SELECT count(*) FROM watches WHERE account=? AND generation=? AND status='active')<8 ON CONFLICT DO NOTHING RETURNING id",
    randomUUID(),
    ctx.name,
    ctx.generation,
    room,
    link.name,
    title.slice(0, 110),
    JSON.stringify(plan),
    now,
    now + day,
    now,
    now,
    fingerprint,
    ctx.name,
    ctx.generation,
  )
  if (item)
    return {
      started: true,
      text: 'منتظر نتیجهٔ «' + link.name + '» هستم. تا ۲۴ ساعت پیگیری می‌کنم و همین‌جا خبر می‌دهم.',
      blocks: [],
      tracking: true,
    }
  const existing = await one(
    "SELECT id FROM watches WHERE account=? AND generation=? AND room=? AND fingerprint=? AND status='active'",
    ctx.name,
    ctx.generation,
    room,
    fingerprint,
  )
  return {
    started: false,
    text: existing
      ? 'این پیگیری از قبل فعال است.'
      : '۸ پیگیری فعال داری. برای شروع، یکی را متوقف کن.',
    blocks: [],
    tracking: !!existing,
  }
}
// Keep actionable turns and the context of older monitors available beyond the normal chat window.
export async function personalHistory(ctx: Ctx, now = Date.now()) {
  if (!isPersonal(ctx)) throw Error('DENIED')
  return rows(
    `WITH recent AS (
    SELECT id FROM jobs WHERE account=? AND generation=? ORDER BY created DESC,id DESC LIMIT 80
 ), watching AS (
    SELECT id,room,created FROM watches WHERE account=? AND generation=? AND status IN ('active','sent')
    ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END,seen,changed DESC LIMIT 40
 ), marked AS (
    SELECT (SELECT j.id FROM jobs j WHERE j.account=l.account AND j.generation=l.generation AND j.room=l.room ORDER BY created DESC,id DESC LIMIT 1) AS id
    FROM personal_room_lists l WHERE l.account=? AND l.generation=? AND folder<>'main'
 ), pinned AS (
    SELECT id FROM marked UNION SELECT id FROM recent UNION SELECT id FROM watching
    UNION SELECT (SELECT j.id FROM jobs j WHERE j.room=w.room AND j.account=? AND j.generation=? AND j.created<=w.created ORDER BY j.created DESC LIMIT 1) FROM watching w
 )
 SELECT * FROM jobs WHERE account=? AND generation=? AND
 (id IN (SELECT id FROM pinned) OR unread=1 OR status IN ('running','writing','approved','queued') OR (status='review' AND until_at>?))
 ORDER BY created DESC,id DESC`,
    ctx.name,
    ctx.generation,
    ctx.name,
    ctx.generation,
    ctx.name,
    ctx.generation,
    ctx.name,
    ctx.generation,
    ctx.name,
    ctx.generation,
    now,
  )
}
export async function listWatches(ctx: Ctx) {
  if (!isPersonal(ctx)) throw Error('DENIED')
  const data = await rows(
    "SELECT id,room,service,title,status,created,until_at,changed,seen FROM watches WHERE account=? AND generation=? AND status IN ('active','sent') ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END,seen,changed DESC LIMIT 40",
    ctx.name,
    ctx.generation,
  )
  return data.map((w) => ({
    id: w.id,
    room: w.room,
    service: w.service,
    title: w.title,
    active: w.status === 'active',
    seen: !!w.seen,
    created: Number(w.created),
    until: Number(w.until_at),
    changed: Number(w.changed),
  }))
}
export async function editWatch(ctx: Ctx, id: string, action: 'cancel' | 'seen') {
  if (!isPersonal(ctx)) throw Error('DENIED')
  if (action === 'cancel')
    await rows(
      "UPDATE watches SET status='cancelled',body='{}',changed=? WHERE id=? AND account=? AND generation=? AND status='active'",
      Date.now(),
      id,
      ctx.name,
      ctx.generation,
    )
  else
    await rows(
      "UPDATE watches SET seen=1 WHERE id=? AND account=? AND generation=? AND status='sent'",
      id,
      ctx.name,
      ctx.generation,
    )
}
// Only the selected, fixed read can run. The evaluator has no tool loop and
// cannot modify the schedule, its arguments, account, or notification target.
async function outcome(
  ctx: Ctx,
  body: State,
  raw: string,
  model: typeof personalChat,
  signal: AbortSignal,
) {
  if (hasCredential(raw)) return 'پاسخ شامل اطلاعات محرمانه است. نتیجه را در سرویس اصلی ببین.'
  const digest = observation(raw)
  if (digest === body.baseline) return
  const { values } = await settingsFor(ctx.name)
  const answer = await model(ctx, [], body.goal, signal, values, {
    watchCheck: {
      tool: body.call.tool,
      args: body.call.args,
      previous: body.previous,
      current: raw,
    },
    servers: [],
    results: [],
    canCall: false,
    final: true,
  })
  if (
    answer.action !== 'none' ||
    !['pending', 'notify'].includes(answer.target) ||
    (answer.target === 'notify' && !answer.text.trim())
  )
    throw Error('OUTPUT')
  if (answer.target === 'notify') return answer.text.slice(0, 11500)
  body.baseline = digest
  body.previous = raw.slice(0, 3200)
}
export async function watchStep(
  now = Date.now(),
  execute = invoke,
  send = notify,
  model = personalChat,
) {
  // A lease and an idempotent inbox insert allow a worker restart at either boundary.
  const w = await one(
    "UPDATE watches SET next_at=? WHERE id=(SELECT id FROM watches WHERE status IN ('active','ready') AND next_at<=? ORDER BY next_at LIMIT 1) AND next_at<=? AND status IN ('active','ready') RETURNING *",
    now + lease,
    now,
    now,
  )
  if (!w) return false
  const ctx = context(w.account)
  if (!isPersonal(ctx) || ctx.generation !== w.generation) {
    await rows("UPDATE watches SET status='cancelled',body='{}' WHERE id=?", w.id)
    return true
  }
  let message: string | undefined
  if (w.status === 'ready') message = w.body
  else {
    const body: State = JSON.parse(w.body)
    if (now >= Number(w.until_at))
      message = 'مهلت ۲۴ ساعتهٔ پیگیری تمام شد. هنوز نتیجهٔ قطعی دریافت نکردم.'
    else
      try {
        const { tool } = validate(await registry(ctx), body)
        const signal = AbortSignal.timeout(400000)
        const active = async () =>
          !!(await one(
            "SELECT 1 FROM watches WHERE id=? AND status='active' AND next_at=?",
            w.id,
            now + lease,
          ))
        if (!(await active())) return true
        const result = await execute(ctx, body.call, tool.mode === 'ask', signal)
        if (!(await active())) return true
        validate(await registry(ctx), body)
        message = await withinRequest(ctx, w, () =>
          outcome(ctx, body, result.result, model, signal),
        )
        validate(await registry(ctx), body)
        body.failures = 0
      } catch (e) {
        message = undefined
        const reason = e instanceof Error ? e.message : ''
        if (
          ['MCP_CONFLICT', 'MCP_OFF', 'MCP_CHANGED', 'MCP_AUTH', 'DENIED', 'MCP_ARGS'].includes(
            reason,
          )
        )
          message = 'دسترسی یا مشخصات ابزار تغییر کرده است. پیگیری متوقف شد. اتصال را بررسی کن.'
        else if (++body.failures >= 5)
          message = 'پس از پنج تلاش نتوانستم وضعیت را بگیرم. پیگیری متوقف شد.'
      }
    body.checks++
    if (!message) {
      await rows(
        "UPDATE watches SET body=?,changed=?,next_at=? WHERE id=? AND status='active' AND next_at=?",
        JSON.stringify(body),
        now,
        Math.min(Math.max(now + minute, Date.now() + 1000), Number(w.until_at)),
        w.id,
        now + lease,
      )
      return true
    }
    if (hasCredential(message)) message = 'پاسخ حاوی اطلاعات ورود است. نتیجه را در سرویس اصلی ببین.'
    const done = await one(
      "UPDATE watches SET status='ready',body=?,changed=? WHERE id=? AND status='active' AND next_at=? RETURNING id",
      message,
      now,
      w.id,
      now + lease,
    )
    if (!done) return true
  }
  const title = 'نتیجهٔ پیگیری · ' + w.service
  const deliveredAt = Math.max(now, Date.now())
  await rows(
    "INSERT INTO jobs(id,account,room,generation,payload,created,changed,status,output) VALUES(?,?,?,?,?,?,?,'done',?) ON CONFLICT(id) DO NOTHING",
    w.id,
    w.account,
    w.room,
    w.generation,
    JSON.stringify({ kind: 'text', text: title }),
    deliveredAt,
    deliveredAt,
    JSON.stringify({ text: message, blocks: [], notification: true }),
  )
  const sent = await one(
    "UPDATE watches SET status='sent',body='{}',changed=? WHERE id=? AND status='ready' RETURNING id",
    deliveredAt,
    w.id,
  )
  if (sent) await send(ctx, w.id).catch(() => {})
  return true
}
export function runWatches() {
  async function check() {
    let again = false
    try {
      again = await watchStep()
    } catch {
      console.error('Background check failed')
    }
    setTimeout(check, again ? 300 : 4000)
  }
  void check()
}
