import { withinRequest } from './inference.ts'
import { activityLog } from './progress.ts'
import { setTimeout as sleep } from 'node:timers/promises'
import { init, one, rows } from './db.ts'
import { context } from './config.ts'
import { run } from './agent.ts'
import { isPersonal } from './personal.ts'
import { runWatches } from './watches.ts'
import { cleanFiles, loadParts } from './attachments.ts'
import { ToolError } from './mcp.ts'
import { announce } from './push.ts'
import { askPhone } from './phones.ts'

const message = (text: string, retry?: false) => JSON.stringify({ text, blocks: [], retry })
export async function step(execute: typeof run = run, ask = askPhone) {
  const now = Date.now()
  const personal = process.env.TIMIFI_ENV === 'personal'
  // A possibly executed write must never be replayed after a worker crash.
  await rows(
    "UPDATE jobs SET status='failed',changed=?,output=?,pending=NULL" +
      (personal ? ',unread=1' : '') +
      " WHERE status IN ('writing','running') AND changed<?",
    now,
    message('نتیجه نامشخص است. پیش از تلاش دوباره، سوابق را بررسی کن.', false),
    now - (personal ? 420000 : 100000),
  )
  await rows(
    "UPDATE jobs SET status='expired',changed=?,output=?,pending=NULL WHERE status IN ('review','approved') AND until_at<?",
    now,
    message('زمان تأیید تمام شد. درخواست را دوباره بفرست.'),
    now,
  )
  const job = await one(
    "UPDATE jobs SET status=CASE WHEN status='approved' THEN 'writing' ELSE 'running' END,changed=? WHERE id=(SELECT id FROM jobs WHERE status IN ('queued','approved') ORDER BY changed,created,id LIMIT 1) AND status IN ('queued','approved') RETURNING *",
    now,
  )
  if (!job) return false
  if (personal && !job.pending && now - Number(job.created) > 2000)
    console.info('Initial queue wait', job.id, now - Number(job.created), 'ms')
  const continuation = (key?: string) => key === 'web.resume' || key === 'mcp.resume'
  const progress = activityLog(job.output, async (partial) => {
    const written = await one(
      'UPDATE jobs SET output=? WHERE id=? AND status=? AND changed=? RETURNING id',
      partial,
      job.id,
      job.status,
      job.changed,
    )
    if (!written) throw Error('CANCELLED')
  })
  const writing = job.status === 'writing'
  // A cancelled answer frees the model at once. A tool that is already running
  // is left to finish, because its outcome would otherwise be unknown.
  const cancelled = new AbortController()
  const watch = setInterval(async () => {
    const step = progress.snapshot().progress?.at(-1)
    if (step && !step.result) return
    const row = await one('SELECT status FROM jobs WHERE id=?', job.id).catch(() => undefined)
    if (row?.status === 'cancelled') cancelled.abort()
  }, 1000)
  try {
    const ctx = context(job.account)
    if (ctx.generation !== job.generation || (writing && Number(job.until_at) < Date.now()))
      throw Error('DENIED')
    const saved = job.pending ? JSON.parse(job.pending) : null
    const resuming = !!saved && !writing
    if (resuming && (!isPersonal(ctx) || !continuation(saved.key))) throw Error('DENIED')
    if (writing && continuation(saved?.key)) throw Error('DENIED')
    // This deadline protects one provider call and the tool calls in its slice,
    // not the lifetime of the user's task.
    const signal = AbortSignal.any([
      cancelled.signal,
      AbortSignal.timeout(isPersonal(ctx) ? 400000 : 45000),
    ])
    const check = async () => {
      const live = await one(
        'SELECT 1 FROM jobs WHERE id=? AND status=? AND changed=?',
        job.id,
        job.status,
        job.changed,
      )
      if (!live) throw Error('CANCELLED')
    }
    const payload = JSON.parse(job.payload)
    const result = await withinRequest(ctx, job, async () =>
      execute(
        ctx,
        job.room,
        payload,
        saved,
        signal,
        isPersonal(ctx) && payload.digest && !writing
          ? await loadParts(ctx.name, job.id, payload.digest)
          : undefined,
        { check, progress },
      ),
    )
    signal.throwIfAborted()
    const { pending, ...output } = result
    const at = Date.now()
    if (continuation(pending?.key)) {
      if (!isPersonal(ctx)) throw Error('DENIED')
      // The action (if any) is complete. Persist only the next read checkpoint,
      // never the old approval. A stop wins even when the model was in flight.
      await rows(
        "UPDATE jobs SET status='queued',changed=?,pending=?,until_at=NULL,output=? WHERE id=? AND status=? AND changed=?",
        at,
        JSON.stringify(pending),
        JSON.stringify(progress.snapshot()),
        job.id,
        job.status,
        job.changed,
      )
      return true
    }
    // A scheduling receipt is represented by the active watch. Only the
    // eventual notification should appear as a new result in the inbox.
    const monitoring = 'tracking' in output && output.tracking === true
    await rows(
      'UPDATE jobs SET status=?,changed=?,output=?,pending=?,until_at=?' +
        (personal && !pending && !monitoring ? ',unread=1' : '') +
        ' WHERE id=? AND status=?',
      pending ? 'review' : 'done',
      at,
      JSON.stringify({ ...output, ...progress.snapshot() }),
      pending ? JSON.stringify(pending) : null,
      pending ? at + 300000 : null,
      job.id,
      job.status,
    )
    const ticket = pending?.key === 'phone.run' && (pending.args as { ticket?: string }).ticket
    if (ticket) {
      const block = (output.blocks as { type: string }[]).find((b) => b.type === 'phone')
      const binding = (pending.args as { binding: string }).binding
      if (
        !(await ask(
          { ...job, binding },
          at + 300000,
          block as unknown as Parameters<typeof ask>[2],
          ticket,
        ))
      )
        await rows(
          "UPDATE jobs SET status='failed',changed=?,output=?,pending=NULL,until_at=NULL,unread=1 WHERE id=? AND status='review' AND until_at=?",
          Date.now(),
          message(
            'اعلان به گوشی نرسید. تیمیفی را روی گوشی باز کن و دوباره بفرست.',
            (pending.args as { trace?: { mayHaveWritten?: boolean } }).trace?.mayHaveWritten
              ? false
              : undefined,
          ),
          job.id,
          at + 300000,
        )
    } else if (isPersonal(ctx) && !monitoring) announce(ctx, job.id, job.room)
  } catch (e) {
    const reason = e instanceof Error ? e.message : ''
    if (reason === 'CANCELLED' || cancelled.signal.aborted) return true
    console.warn(
      'Job',
      job.id,
      /^(DENIED|TOOL_ERROR|INVALID_TOOL|MISSING_KEY|MODEL_\d+|OUTPUT|CODEX_(LOGIN|TIMEOUT|FAILED|LIMIT|BUSY|CONNECTION|SEARCH))$/.test(
        reason,
      )
        ? reason
        : 'provider or connection error',
    )
    const hints: Record<string, string> = {
      ATTACHMENT_EXPIRED: 'فایل دیگر در دسترس نیست. دوباره آن را بفرست.',
      CODEX_BUSY: 'مدل هنوز مشغول درخواست قبلی است. چند لحظهٔ دیگر دوباره تلاش کن.',
      CODEX_CONNECTION: 'ارتباط با سرویس مدل برقرار نشد. دوباره تلاش کن.',
      CODEX_SEARCH: 'جست‌وجوی وب پاسخی برنگرداند.',
      CODEX_LOGIN: 'اتصال به حساب ChatGPT برقرار نیست. ورود سرور را بررسی کن.',
      CODEX_TIMEOUT: 'پاسخ بیش از حد طول کشید. کمی بعد دوباره امتحان کن.',
      CODEX_LIMIT: 'به محدودیت استفاده رسیدی. بعداً دوباره امتحان کن.',
      CODEX_FAILED: 'از Codex پاسخی نرسید. اتصال حساب را بررسی کن.',
    }
    // A continuation may have written before the model failed. Never start a new
    // job from this input if an earlier operation could have had side effects.
    const trace = job.pending && JSON.parse(job.pending)?.args?.trace
    const uncertainWrite =
      trace?.uncertain ||
      trace?.failures?.some(
        (f: { reason: string; readOnly: boolean }) => f.reason === 'refused' && !f.readOnly,
      ) ||
      trace?.mayHaveWritten
    const hint = uncertainWrite
      ? 'نتیجهٔ عملیات قطعی نیست. پیش از تکرار، سوابق را بررسی کن.'
      : Object.hasOwn(hints, reason)
        ? hints[reason]
        : reason === 'DENIED'
          ? 'دسترسی یا ابزار تغییر کرده است. درخواست را دوباره بررسی کن.'
          : writing
            ? e instanceof ToolError && reason === 'TOOL_ERROR' && e.detail
              ? 'ثبت پذیرفته نشد: ' + e.detail
              : 'رسید قطعی دریافت نشد. پیش از اقدام دوباره سوابق را بررسی کن.'
            : 'سرویس پاسخ نداد. کمی بعد دوباره تلاش کن.'
    await rows(
      "UPDATE jobs SET status='failed',changed=?,output=?,pending=NULL" +
        (personal ? ',unread=1' : '') +
        ' WHERE id=? AND status=?',
      Date.now(),
      JSON.stringify({
        text: hint,
        blocks: [],
        ...(writing || uncertainWrite ? { retry: false } : {}),
        ...progress.snapshot(),
      }),
      job.id,
      job.status,
    )
  } finally {
    clearInterval(watch)
  }
  if (process.env.TIMIFI_ENV === 'personal' && job.payload.includes('"digest"'))
    await rows('DELETE FROM personal_files WHERE account=? AND job=?', job.account, job.id)
  return true
}
if (import.meta.main) {
  await init()
  if (process.env.TIMIFI_ENV === 'personal') {
    runWatches()
    await cleanFiles()
    setInterval(
      () => void cleanFiles().catch(() => console.warn('Attachment cleanup failed')),
      3600000,
    ).unref()
  }
  console.log('Worker ready')
  for (;;) {
    try {
      if (!(await step())) await sleep(400)
    } catch {
      console.error('Worker storage unavailable')
      await sleep(2500)
    }
  }
}
