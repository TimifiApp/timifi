import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Result } from '../personal.ts'
import type { Call } from '../personalLinks.ts'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-watch-'))
process.env.TIMIFI_ENV = 'personal'
for (const key of ['DATABASE_URL', 'TIMIFI_DB', 'NODE_ENV', 'TIMIFI_CONFIG']) delete process.env[key]
const { save, context } = await import('../config.ts')
const { one, rows, init, closeDb } = await import('../db.ts')
const { editLink, registry } = await import('../personalLinks.ts')
const { runPersonal } = await import('../personalAgent.ts')
const { planWatch, startWatch, listWatches, editWatch, watchStep, personalHistory } =
  await import('../watches.ts')
const { destination } = await import('../push.ts')
after(closeDb)
test('web push subscriptions are restricted to HTTPS browser push services', () => {
  for (const url of [
    'https://fcm.googleapis.com/fcm/send/test',
    'https://web.push.apple.com/test',
    'https://updates.push.services.mozilla.com/wpush/v2/test',
  ])
    assert.ok(destination.safeParse(url).success)
  for (const url of [
    'https://example.com/push',
    'http://fcm.googleapis.com/test',
    'https://127.0.0.1',
    'https://fcm.googleapis.com.example.org',
  ])
    assert.equal(destination.safeParse(url).success, false)
})
test('Timifi understands a pending task, persists a watch, checks exact task and delivers once to the same room', async (t) => {
  await init()
  save(
    JSON.parse(
      readFileSync(
        new URL('../../infrastructure/personal/settings.personal.json', import.meta.url),
        'utf8',
      ),
    ),
  )
  const ctx = context('owner'),
    room = randomUUID(),
    signal = new AbortController().signal
  const service = 'گریفین'
  const tools = ['griffin_tasks', 'griffin_wait', 'griffin_send', 'status'].map((name, i) => ({
    name,
    description: name,
    input: { type: 'object' as const },
    readOnly: i === 3,
    noRepeat: i === 2,
    digest: 'v1',
  }))
  const data = await editLink(
    ctx,
    { action: 'save', revision: 0, name: service, auth: 'none', url: 'https://example.org/mcp' },
    async () => ({ tools }),
  )
  const link = data.links[0]
  const state = await registry(ctx)
  const prompt = 'خب آماده شد تو خبرم میکنی؟'
  const reply = (action: Result['action'], target = '', params: object = {}): Result => ({
    action,
    target,
    argumentsJson: JSON.stringify(params),
    text: 'جواب',
    openSettings: false,
    changes: null,
  })
  let activeCount = 0
  const simulated = (result: Result, confirmed: any = null) =>
    runPersonal(ctx, room, prompt, confirmed, signal, {
      model: async (...params) => {
        const mcp = params[5] as any
        activeCount = mcp.activeWatches.length
        if (mcp.results.length) {
          assert.equal(mcp.canCall, true)
          assert.equal(mcp.servers[0].enabled, true)
          assert.equal(mcp.servers[0].activeToolCount, 4)
          assert.equal(mcp.servers[0].tools[0].name, 'griffin_tasks')
          assert.equal(mcp.results[0].service, service)
        }
        return result
      },
      edit: editLink,
      call: async () => ({
        service,
        tool: 'griffin_tasks',
        result: JSON.stringify({ tasks: [{ taskId: 'task-test-a', state: 'working' }] }),
      }),
    }) as Promise<any>
  const first = await simulated(reply('call', 's1.t1'))
  const answer = await simulated(reply('none'), first.pending)
  assert.match(answer.blocks[0].evidence, /task-test-a/)
  assert.equal(answer.watchable, undefined)
  const priorId = randomUUID()
  await rows(
    "INSERT INTO jobs(id,account,generation,room,payload,created,changed,status,output) VALUES(?,?,?,?,?,?,?,'done',?)",
    priorId,
    ctx.name,
    ctx.generation,
    room,
    JSON.stringify({ text: 'وضعیت گریفین' }),
    1,
    1,
    JSON.stringify(answer),
  )
  const proposal = await simulated(
    reply('watch', 's1.t2', {
      args: { taskId: 'task-test-a', waitSec: 1 },
      goal: 'نتیجهٔ کار task-test-a را گزارش کن',
    }),
  )
  assert.ok(proposal.blocks[0].unverified)
  const independent = await simulated(reply('watch', 's1.t1', { args: {}, goal: 'تغییر فهرست' }))
  assert.equal(independent.pending.args.name, 'griffin_tasks')
  assert.deepEqual(independent.pending.args.values, {})
  assert.equal(proposal.pending.key, 'mcp.watch')
  assert.equal(proposal.pending.args.name, 'griffin_wait')
  assert.equal(proposal.pending.args.values.taskId, 'task-test-a')
  assert.equal((await simulated(reply('none'))).pending, undefined)
  assert.equal((await listWatches(ctx)).length, 0)
  assert.equal(
    (await simulated(reply('watch', 's1.t3', { args: {}, goal: 'آزمون' }))).pending,
    undefined,
  )
  const started = await simulated(reply('none'), proposal.pending)
  assert.ok(started.tracking)
  await simulated(reply('none'), proposal.pending)
  const [watch] = await listWatches(ctx)
  assert.equal((await listWatches(ctx)).length, 1)
  assert.equal((await simulated(reply('none'))).pending, undefined)
  assert.equal(activeCount, 1)
  const now = watch.created + 1000
  let checks = 0,
    events = 0
  const call = async (_c: typeof ctx, request: Call, approved: boolean) => {
    assert.equal(request.tool, 'griffin_wait')
    assert.equal(approved, true)
    assert.equal(request.args.taskId, 'task-test-a')
    checks++
    return {
      service,
      tool: 'griffin_wait',
      result: JSON.stringify({
        taskId: 'task-test-a',
        state: checks === 1 ? 'working' : 'completed',
        answer: 'نتیجهٔ نمونه',
      }),
    }
  }
  const notify = async () => {
    events++
  }
  const evaluate: typeof import('../personal.ts').personalChat = async (
    _ctx,
    h,
    _goal,
    _sig,
    _prefs,
    data,
  ) => {
    assert.deepEqual(h, [])
    assert.equal(data?.canCall, false)
    const check = data?.watchCheck as { current: string }
    const current = JSON.parse(check.current)
    const pending = current.state === 'working' || current.value === 1
    return { ...reply('none', pending ? 'pending' : 'notify'), text: current.answer || 'پیام نمونه' }
  }
  await Promise.all([watchStep(now, call, notify, evaluate), watchStep(now, call, notify, evaluate)])
  assert.equal(checks, 1)
  assert.equal((await listWatches(ctx))[0].active, true)
  await watchStep(now + 59000, call, notify, evaluate)
  assert.equal(checks, 1)
  await watchStep(now + 61000, call, notify, evaluate)
  await watchStep(now + 125000, call, notify, evaluate)
  assert.equal(checks, 2)
  assert.equal(events, 1)
  const job = await one('SELECT * FROM jobs WHERE id=?', watch.id)
  assert.equal(job.room, room)
  assert.match(JSON.parse(job.output).text, /نتیجهٔ نمونه/)
  await editWatch(ctx, watch.id, 'seen')
  assert.equal((await listWatches(ctx))[0].seen, true)
  const another = planWatch(state, link.id, 'griffin_tasks', {}, 'پیگیری فهرست', true)
  await startWatch(ctx, room, prompt, another)
  const second = (await listWatches(ctx))[0]
  await editWatch(ctx, second.id, 'cancel')
  assert.equal(await watchStep(now + 180000, call, notify, evaluate), false)
  await startWatch(ctx, room, prompt, another)
  await watchStep(
    now + 240000,
    async () => ({
      service,
      tool: 'griffin_tasks',
      result: '{"tasks":[{"taskId":"one"},{"taskId":"two"}]}',
    }),
    notify,
    evaluate,
  )
  assert.equal((await listWatches(ctx)).filter((w) => w.active).length, 0)
  const generic = planWatch(state, link.id, 'status', {}, 'وقتی مقدار بیشتر از یک شد', true)
  await startWatch(ctx, room, 'بررسی وضعیت', generic)
  let status = 0
  const probe = async () => ({ service, tool: 'status', result: JSON.stringify({ value: ++status }) })
  await watchStep(now + 300000, probe, notify, evaluate)
  await watchStep(now + 361000, probe, notify, evaluate)
  assert.equal(status, 2)
  assert.equal(events, 3)
  await startWatch(ctx, room, prompt, generic)
  await editLink(ctx, { action: 'disable', id: link.id, revision: 1 })
  await watchStep(now + 440000, probe, notify, evaluate)
  assert.equal(status, 2)
  assert.equal(events, 4)
  const activeId = randomUUID(),
    expiredId = randomUUID(),
    otherId = randomUUID()
  for (const [id, account, until] of [
    [activeId, ctx.name, now + 60000],
    [expiredId, ctx.name, now - 1],
    [otherId, 'another', now + 60000],
  ] as const) {
    await rows(
      "INSERT INTO jobs(id,account,generation,room,payload,created,changed,status,until_at) VALUES(?,?,?,?,?,1,1,'review',?)",
      id,
      account,
      ctx.generation,
      randomUUID(),
      '{}',
      until,
    )
  }
  for (let i = 0; i < 81; i++)
    await rows(
      "INSERT INTO jobs(id,account,generation,room,payload,created,changed,status) VALUES(?,?,?,?,?,?,?,'done')",
      randomUUID(),
      ctx.name,
      ctx.generation,
      randomUUID(),
      '{}',
      now + 500000 + i,
      now + 500000 + i,
    )
  const ids = (await personalHistory(ctx, now)).map((j) => j.id)
  assert.ok(ids.includes(activeId) && ids.includes(priorId))
  assert.ok(!ids.includes(otherId) && !ids.includes(expiredId))
  assert.equal(ids.length, new Set(ids).size)
  for (const w of await listWatches(ctx)) if (!w.seen) assert.ok(ids.includes(w.id))
})
test('an unread answer is announced once its reader had time to see it', async () => {
  const { announce } = await import('../push.ts')
  const ctx = { name: 'owner' } as any
  const jobs = [
    ['done', 1],
    ['done', 0],
    ['review', 0],
  ] as const
  const sent: string[] = []
  for (const [status, unread] of jobs) {
    const id = randomUUID()
    await rows(
      "INSERT INTO jobs(id,account,generation,room,payload,created,changed,status,unread) VALUES(?,'owner','g','room','{}',1,1,?,?)",
      id,
      status,
      unread,
    )
    announce(ctx, id, 'room', async (_ctx, _id, room) => void sent.push(status + unread + room), 5)
  }
  await new Promise((ok) => setTimeout(ok, 60))
  assert.deepEqual(sent.sort(), ['done1room', 'review0room'])
})
