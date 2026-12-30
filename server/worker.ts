import { setTimeout as sleep } from 'node:timers/promises'
import { init, one, rows } from './db.ts'
import { context } from './config.ts'
import { run } from './agent.ts'
import { isPersonal } from './personal.ts'
import { runWatches } from './watches.ts'
import { cleanFiles, loadParts } from './attachments.ts'

const message = (text: string) => JSON.stringify({ text, blocks: [] })
export async function step() {
  const now = Date.now()
  // A possibly executed write must never be replayed after a worker crash.
  await rows(
    "UPDATE jobs SET status='failed',output=?,pending=NULL WHERE status IN ('writing','running') AND changed<?",
    message('نتیجه نامشخص است. پیش از تلاش دوباره، سوابق را بررسی کن.'),
    now - (process.env.TIMIFI_ENV === 'personal' ? 210000 : 100000),
  )
  await rows(
    "UPDATE jobs SET status='expired',output=?,pending=NULL WHERE status IN ('review','approved') AND until_at<?",
    message('زمان تأیید تمام شد. درخواست را دوباره بفرست.'),
    now,
  )
  const job = await one(
    "UPDATE jobs SET status=CASE WHEN status='approved' THEN 'writing' ELSE 'running' END,changed=? WHERE id=(SELECT id FROM jobs WHERE status IN ('queued','approved') ORDER BY created LIMIT 1) AND status IN ('queued','approved') RETURNING *",
    now,
  )
  if (!job) return false
  const writing = job.status === 'writing'
  try {
    const ctx = context(job.account)
    if (ctx.generation !== job.generation || (writing && Number(job.until_at) < Date.now()))
      throw Error('DENIED')
    const signal = AbortSignal.timeout(isPersonal(ctx) ? 165000 : 45000)
    const payload = JSON.parse(job.payload)
    const result = await run(
      ctx,
      job.room,
      payload,
      writing ? JSON.parse(job.pending) : null,
      signal,
      isPersonal(ctx) && payload.digest && !writing
        ? await loadParts(ctx.name, job.id, payload.digest)
        : undefined,
    )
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
    const reason = e instanceof Error ? e.message : ''
    console.warn(
      'Job',
      job.id,
      /^(DENIED|TOOL_ERROR|INVALID_TOOL|MISSING_KEY|MODEL_\d+|OUTPUT|CODEX_(LOGIN|TIMEOUT|FAILED|LIMIT))$/.test(
        reason,
      )
        ? reason
        : 'provider or connection error',
    )
    const hints: Record<string, string> = {
      ATTACHMENT_EXPIRED: 'فایل دیگر در دسترس نیست. دوباره آن را بفرست.',
      CODEX_LOGIN: 'اتصال به حساب ChatGPT برقرار نیست. ورود سرور را بررسی کن.',
      CODEX_TIMEOUT: 'پاسخ بیش از حد طول کشید. کمی بعد دوباره امتحان کن.',
      CODEX_LIMIT: 'به محدودیت استفاده رسیدی. بعداً دوباره امتحان کن.',
      CODEX_FAILED: 'از Codex پاسخی نرسید. اتصال حساب را بررسی کن.',
    }
    const hint = Object.hasOwn(hints, reason)
      ? hints[reason]
      : reason === 'DENIED'
        ? 'دسترسی یا ابزار تغییر کرده است. درخواست را دوباره بررسی کن.'
        : writing
          ? 'رسید قطعی دریافت نشد. پیش از اقدام دوباره سوابق را بررسی کن.'
          : 'سرویس در دسترس نیست. اتصال و تنظیمات سرور را بررسی کن.'
    await rows(
      "UPDATE jobs SET status='failed',changed=?,output=?,pending=NULL WHERE id=? AND status=?",
      Date.now(),
      message(hint),
      job.id,
      job.status,
    )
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
