import { setTimeout as sleep } from 'node:timers/promises'
import { init, one, rows } from './db.ts'
import { context } from './config.ts'
import { run, type Step } from './agent.ts'
import { ToolError } from './mcp.ts'

const message = (text: string, retry = false) => JSON.stringify({ text, blocks: [], retry })
export async function step() {
  const now = Date.now()
  // A possibly executed write must never be replayed after a worker crash.
  await rows(
    "UPDATE jobs SET status='failed',output=?,pending=NULL WHERE status='writing' AND changed<?",
    message('نتیجه نامشخص است. پیش از تلاش دوباره، سوابق را بررسی کن.'),
    now - 100000,
  )
  await rows(
    "UPDATE jobs SET status='failed',output=?,pending=NULL WHERE status='running' AND changed<?",
    message('پاسخ نیمه‌کاره ماند. دوباره بفرست.', true),
    now - 100000,
  )
  await rows(
    "UPDATE jobs SET status='expired',output=?,pending=NULL WHERE status IN ('review','approved') AND until_at<?",
    message('زمان تأیید تمام شد و چیزی ثبت نشد.', true),
    now,
  )
  const job = await one(
    "UPDATE jobs SET status=CASE WHEN status='approved' THEN 'writing' ELSE 'running' END,changed=? WHERE id=(SELECT id FROM jobs WHERE status IN ('queued','approved') ORDER BY created LIMIT 1) AND status IN ('queued','approved') RETURNING *",
    now,
  )
  if (!job) return false
  const writing = job.status === 'writing'
  const stop = new AbortController()
  const late = AbortSignal.timeout(writing ? 45000 : 90000)
  // Stop paying for an answer as soon as the person cancels it.
  const watch = setInterval(async () => {
    const now = await one('SELECT status FROM jobs WHERE id=?', job.id).catch(() => job)
    if (now?.status !== job.status) stop.abort()
  }, 1000)
  const report = (steps: Step[]) =>
    rows(
      'UPDATE jobs SET changed=?,output=? WHERE id=? AND status=?',
      Date.now(),
      JSON.stringify({ steps }),
      job.id,
      job.status,
    ).then(
      () => {},
      () => {},
    )
  let written = Promise.resolve()
  try {
    const ctx = context(job.account)
    if (ctx.generation !== job.generation || (writing && Number(job.until_at) < Date.now()))
      throw Error('DENIED')
    const signal = AbortSignal.any([stop.signal, late])
    const result = await run(
      ctx,
      job.room,
      JSON.parse(job.payload),
      writing ? JSON.parse(job.pending) : null,
      signal,
      (steps) => {
        const copy = structuredClone(steps)
        written = written.then(() => report(copy))
      },
    )
    await written
    signal.throwIfAborted()
    const { pending, ...output } = result
    const at = Date.now()
    await rows(
      'UPDATE jobs SET status=?,changed=?,output=?,pending=?,until_at=? WHERE id=? AND status=?',
      pending ? 'review' : 'done',
      at,
      JSON.stringify(output),
      pending ? JSON.stringify(pending) : null,
      pending ? at + 300000 : null,
      job.id,
      job.status,
    )
  } catch (e) {
    await written
    if (stop.signal.aborted) return true
    const reason = e instanceof Error ? e.message : ''
    console.warn(
      'Job',
      job.id,
      /^(DENIED|TOOL_ERROR|INVALID_TOOL|MISSING_KEY|MODEL_\d+|OUTPUT)$/.test(reason)
        ? reason
        : 'provider or connection error',
    )
    const hint =
      reason === 'DENIED'
        ? 'دسترسی یا ابزار تغییر کرده است. درخواست را دوباره بررسی کن.'
        : writing
          ? e instanceof ToolError && reason === 'TOOL_ERROR' && e.detail
            ? 'ثبت پذیرفته نشد: ' + e.detail
            : 'رسید قطعی دریافت نشد. پیش از اقدام دوباره سوابق را بررسی کن.'
          : late.aborted
            ? 'پاسخ بیش از حد طول کشید. درخواست را کوتاه‌تر کن یا دوباره بفرست.'
            : reason === 'MODEL_429'
              ? 'دستیار شلوغ است. کمی بعد دوباره بفرست.'
              : 'پاسخ آماده نشد. کمی بعد دوباره بفرست.'
    await rows(
      "UPDATE jobs SET status='failed',changed=?,output=?,pending=NULL WHERE id=? AND status=?",
      Date.now(),
      message(hint, !writing && reason !== 'DENIED'),
      job.id,
      job.status,
    )
  } finally {
    clearInterval(watch)
  }
  return true
}
if (import.meta.main) {
  await init()
  // One slow answer must not hold back every other account.
  const lanes = Math.min(8, Math.max(1, Number(process.env.TIMIFI_LANES) || 3))
  console.log('Worker ready', lanes)
  async function lane() {
    for (;;) {
      try {
        if (!(await step())) await sleep(400)
      } catch {
        console.error('Worker storage unavailable')
        await sleep(2500)
      }
    }
  }
  await Promise.all(Array.from({ length: lanes }, lane))
}
