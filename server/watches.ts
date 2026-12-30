import { randomUUID } from 'node:crypto'
import { context, type Ctx } from './config.ts'
import { hash, one, rows } from './db.ts'
import { isPersonal } from './personal.ts'
import { invoke, registry, hasCredential, type Call, type Registry } from './personalLinks.ts'
import { notify } from './push.ts'

type State = { call: Call; list?: Call; baseline?: string; failures: number; checks: number }
const minute = 60000,
  day = 1440 * minute
const validId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,150}$/.test(v)
const parse = (raw: string) => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}
export function taskRefs(raw: string): string[] {
  const value = parse(raw)
  const list = Array.isArray(value?.tasks) ? value.tasks : [value]
  return list
    .slice(0, 12)
    .map((t: any) => t?.taskId)
    .filter(validId)
}
export function planWatch(
  state: Registry,
  id: string,
  name: string,
  args: Record<string, unknown>,
): State {
  const link = state.links.find((l) => l.id === id && l.enabled)
  if (!link || hasCredential(JSON.stringify(args))) throw Error('MCP_OFF')
  function bind(tool: string, params: Record<string, unknown>) {
    const t = link!.tools.find((t) => t.name === tool && t.mode !== 'off')
    if (
      !t ||
      (!t.readOnly && !['griffin_tasks', 'griffin_wait'].includes(tool)) ||
      ['griffin_send', 'griffin_cancel', 'griffin_reply'].includes(tool)
    )
      throw Error('MCP_OFF')
    return { id, revision: state.revision, tool, digest: t.digest, args: params }
  }
  const base = { failures: 0, checks: 0 }
  if (name === 'griffin_wait') {
    if (!validId(args.taskId)) throw Error('MCP_ARGS')
    return { ...base, call: bind(name, { taskId: args.taskId, waitSec: 1 }) }
  }
  if (name === 'griffin_tasks') {
    if (
      Object.keys(args).some((k) => k !== 'contextId') ||
      ('contextId' in args && !validId(args.contextId))
    )
      throw Error('MCP_ARGS')
    return { ...base, list: bind(name, args), call: bind('griffin_wait', { waitSec: 1 }) }
  }
  return { ...base, call: bind(name, args) }
}
export async function startWatch(ctx: Ctx, room: string, title: string, plan: State) {
  if (!isPersonal(ctx)) throw Error('DENIED')
  const state = await registry(ctx)
  const link = state.links.find((l) => l.id === plan.call.id && l.enabled)
  if (!link || state.revision !== plan.call.revision) throw Error('MCP_CONFLICT')
  const fingerprint = hash(JSON.stringify([link.id, plan.call.tool, plan.call.args, plan.list?.args]))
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
      text:
        'پیگیری «' +
        link.name +
        '» روی سرور شروع شد. هر دقیقه تا ۲۴ ساعت بررسی می‌کنم و نتیجه را همین‌جا می‌فرستم. از زنگ بالای گفتگو می‌توانی اعلان دستگاه را روشن کنی یا پیگیری را متوقف کنی.',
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
    text: existing ? 'این پیگیری از قبل فعال است.' : '۸ پیگیری فعال داری. برای شروع، یکی را متوقف کن.',
    blocks: [],
    tracking: true,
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
 ), pinned AS (
    SELECT id FROM recent UNION SELECT id FROM watching
    UNION SELECT (SELECT j.id FROM jobs j WHERE j.room=w.room AND j.account=? AND j.generation=? AND j.created<=w.created ORDER BY j.created DESC LIMIT 1) FROM watching w
 )
 SELECT * FROM jobs WHERE account=? AND generation=? AND
 (id IN (SELECT id FROM pinned) OR status IN ('running','writing','approved','queued') OR (status='review' AND until_at>?))
 ORDER BY created DESC,id DESC`,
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
function outcome(raw: string, body: State) {
  const value = parse(raw)
  const state = String(value?.state ?? value?.status?.state ?? value?.status ?? '')
    .toLowerCase()
    .replace(/_/g, '-')
  const result =
    value?.answer ?? value?.question ?? value?.message ?? value?.result ?? value?.output ?? value?.error
  const clean = (typeof result === 'string' ? result : JSON.stringify(result ?? value) || raw)
    .trim()
    .slice(0, 11500)
  if (
    [
      'working',
      'running',
      'queued',
      'pending',
      'processing',
      'submitted',
      'in-progress',
      'waiting',
      'started',
    ].includes(state)
  )
    return
  if (['auth-required', 'input-required', 'requires-action', 'requires-input'].includes(state))
    return 'این کار به اقدام تو نیاز دارد.\n\n' + (result ? clean : 'وضعیت سرویس را بررسی کن.')
  if (['failed', 'cancelled', 'canceled', 'rejected', 'error', 'expired'].includes(state))
    return 'کار با موفقیت تمام نشد.\n\n' + clean
  if (['completed', 'done', 'finished', 'success', 'succeeded', 'ready', 'complete'].includes(state))
    return 'نتیجه آماده است.\n\n' + clean
  if (body.call.tool === 'griffin_wait') throw Error('STATE')
  const digest = hash(raw)
  if (body.baseline && body.baseline !== digest)
    return 'نتیجه تغییر کرد.\n\n' + (value ? clean : raw.slice(0, 11500))
  body.baseline = digest
}
export async function watchStep(now = Date.now(), execute = invoke, send = notify) {
  // A lease and an idempotent inbox insert allow a worker restart at either boundary.
  const w = await one(
    "UPDATE watches SET next_at=? WHERE id=(SELECT id FROM watches WHERE status IN ('active','ready') AND next_at<=? ORDER BY next_at LIMIT 1) AND next_at<=? AND status IN ('active','ready') RETURNING *",
    now + minute,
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
        const live = await registry(ctx)
        const signal = AbortSignal.timeout(45000)
        async function call(request: Call) {
          const link = live.links.find((l) => l.id === request.id && l.enabled)
          const tool = link?.tools.find((t) => t.name === request.tool)
          if (
            !tool ||
            tool.mode === 'off' ||
            tool.digest !== request.digest ||
            live.revision !== request.revision
          )
            throw Error('MCP_CONFLICT')
          return (await execute(ctx, request, tool.mode === 'ask', signal)).result
        }
        if (body.list) {
          const ids = taskRefs(await call(body.list))
          if (ids.length !== 1) message = 'کار مشخصی پیدا نکردم. شناسهٔ همان کار را بفرست تا پیگیری کنم.'
          else {
            body.call.args.taskId = ids[0]
            delete body.list
          }
        }
        if (!message) {
          const raw = await call(body.call)
          if (body.call.tool === 'griffin_wait' && parse(raw)?.taskId !== body.call.args.taskId)
            throw Error('STATE')
          message = outcome(raw, body)
        }
        body.failures = 0
      } catch (e) {
        const reason = e instanceof Error ? e.message : ''
        if (
          ['MCP_CONFLICT', 'MCP_OFF', 'MCP_CHANGED', 'MCP_AUTH', 'DENIED', 'MCP_ARGS'].includes(reason)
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
        now + minute,
        w.id,
        now + minute,
      )
      return true
    }
    if (hasCredential(message)) message = 'پاسخ حاوی اطلاعات ورود است. نتیجه را در سرویس اصلی ببین.'
    const done = await one(
      "UPDATE watches SET status='ready',body=?,changed=? WHERE id=? AND status='active' AND next_at=? RETURNING id",
      message,
      now,
      w.id,
      now + minute,
    )
    if (!done) return true
  }
  const title = 'نتیجهٔ پیگیری · ' + w.service
  await rows(
    "INSERT INTO jobs(id,account,room,generation,payload,created,changed,status,output) VALUES(?,?,?,?,?,?,?,'done',?) ON CONFLICT(id) DO NOTHING",
    w.id,
    w.account,
    w.room,
    w.generation,
    JSON.stringify({ kind: 'text', text: title }),
    now,
    now,
    JSON.stringify({ text: message, blocks: [], notification: true }),
  )
  const sent = await one(
    "UPDATE watches SET status='sent',body='{}',changed=? WHERE id=? AND status='ready' RETURNING id",
    now,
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
