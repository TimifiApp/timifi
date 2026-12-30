import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Result } from '../personal.ts'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-web-'))
process.env.TIMIFI_ENV = 'personal'
for (const key of ['DATABASE_URL', 'TIMIFI_DB', 'NODE_ENV', 'TIMIFI_CONFIG', 'TIMIFI_BROWSER'])
  delete process.env[key]
const { manual, browserAnswer, browser, requestedSites, siteHandoff } = await import('../browser.ts')
const { init, closeDb, rows } = await import('../db.ts')
const { save, context } = await import('../config.ts')
const { defaults } = await import('../preferences.ts')
const { api, pairCode } = await import('../api.ts')
const room = randomUUID(),
  id = 'a'.repeat(32),
  rev = 'b'.repeat(32)
const origin = 'https://example.org'
test('a named login destination wins over history, current page and model suggestions', () => {
  const prompt = 'سایت my.example.org رو باز کن تا لاگین کنم'
  const current = { state: 'connected', origin: 'https://www.example.com' }
  const reply: Result = {
    action: 'browser',
    target: 'manage',
    argumentsJson: '{"url":"https://www.example.com/"}',
    changes: null,
    text: '',
    openSettings: false,
  }
  assert.deepEqual(requestedSites(prompt), ['https://my.example.org/'])
  for (const target of ['manage', 'open', 'read']) {
    const result = siteHandoff(prompt, { ...reply, target }, current)
    assert.ok(result && 'browserTarget' in result)
    assert.equal(result.browserTarget, 'https://my.example.org/')
  }
  assert.deepEqual(requestedSites('لطفاً «https://My.Example.org/path» رو باز کن.'), [
    'https://my.example.org/path',
  ])
  for (const v of [
    'test@example.com',
    'https://x.local/',
    'https://example.org/auth?token=value',
    '127.0.0.1',
    'https://other.example.com@localhost',
    'http://abc.net/',
  ]) {
    assert.deepEqual(requestedSites(v), [])
  }
  assert.equal(
    siteHandoff(
      'در example.org چه خبر است؟',
      { ...reply, target: 'read' },
      { origin, state: 'connected' },
    ),
    undefined,
  )
  assert.equal(siteHandoff('example.org و example.com رو باز کن', reply, current)?.browserOpen, false)
  assert.equal(
    siteHandoff('سایت example.org رو باز نکن', { ...reply, action: 'none' }, current),
    undefined,
  )
})
test('client operations never impersonate an agent, owner, or device', () => {
  for (const op of ['execute', 'browse', 'read', 'status', 'visit', 'logout', 'prune'])
    assert.equal(manual.safeParse({ room, op }).success, false)
  for (const override of [
    { owner: 'owner' },
    { session: 'session' },
    { room: 'x' },
    { script: 'hello' },
    { rev: '' },
  ]) {
    assert.equal(
      manual.safeParse({ op: 'text', room, id, rev, value: 'synthetic', ...override }).success,
      false,
    )
  }
  for (const data of [
    { op: 'info', room },
    { op: 'forget', room, origin },
    { op: 'open', room, url: origin, mobile: true },
    { op: 'frame', room, id },
    { op: 'claim', room, id },
    { op: 'stop', room, id },
    { op: 'share', room, id, rev, remember: false },
    { op: 'text', room, id, rev, value: 'synthetic' },
    { op: 'scroll', room, id, rev, dy: -10 },
    { op: 'tap', room, id, rev, x: 0, y: 2 },
  ])
    assert.deepEqual(manual.parse(data), data)
})
test('personal browser access, step-scoped decision and agent isolation', async (t) => {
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
    app = api()
  t.after(async () => {
    await app.close()
    await closeDb()
  })
  const post = (path: string, payload: object, token?: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/' + path,
      payload,
      headers: token ? { authorization: 'Bearer ' + token } : {},
    })
  const token = (await post('pair', { pin: (await pairCode('owner')).pin })).json().token
  assert.equal((await post('browser', { room, op: 'info' })).statusCode, 401)
  assert.equal((await post('browser', { room, op: 'info' }, token)).statusCode, 403)
  process.env.TIMIFI_BROWSER = '1'
  assert.equal((await post('browser', { room, op: 'visit' }, token)).statusCode, 400)
  const signal = new AbortController().signal
  const ref = 'c'.repeat(32)
  const page = {
    origin,
    id,
    text: 'untrusted',
    controls: [{ ref, label: 'Search', kind: 'fill' as const }],
  }
  let calls = 0
  const call: typeof browser = async (_, data) => {
    calls++
    assert.equal(data.room, room)
    return page
  }
  const output = (target: string, args: unknown): Result => ({
    target,
    action: 'browser',
    text: 'answer',
    argumentsJson: JSON.stringify(args),
    changes: null,
    openSettings: false,
  })
  const route: string[] = []
  const views = ['سبد سهام', 'ترکیب پرتفوی']
  const inspect: typeof browser = async (_, data) => {
    assert.equal(data.room, room)
    route.push(String(data.op))
    const label = views[route.length - 1]
    return {
      ...page,
      text: label || 'profit 405',
      controls: label ? [{ kind: 'click' as const, label, ref, browse: true }] : [],
    }
  }
  const agent = await browserAnswer(
    ctx,
    room,
    'وارد شدم. بررسی کن',
    output('read', {}),
    signal,
    async (_ctx, h, _prompt, _signal, _prefs, mcp) => {
      assert.deepEqual(h, [])
      assert.deepEqual(mcp?.servers, [])
      assert.equal(mcp?.canCall, false)
      return route.length < 3
        ? output('click', { ref })
        : { ...output('', {}), action: 'none', text: 'profit 405' }
    },
    defaults,
    inspect,
    ['وضعیت سبد را ببین'],
  )
  assert.deepEqual(route, ['read', 'browse', 'browse'])
  assert.equal(agent.text, 'profit 405')
  const uncertain = await browserAnswer(
    ctx,
    room,
    'بررسی کن',
    output('read', {}),
    signal,
    async () => output('click', { ref }),
    defaults,
    async () => ({ ...page, controls: [{ kind: 'click', ref, label: 'تغییر اطلاعات', browse: false }] }),
  )
  assert.ok('pending' in uncertain && uncertain.pending.key === 'web.act')
  const model = async () => output('fill', { ref, value: 'today' })
  const pending = await browserAnswer(
    ctx,
    room,
    'today',
    output('open', { url: origin }),
    signal,
    model,
    defaults,
    call,
  )
  assert.ok('pending' in pending && pending.pending.key === 'web.open')
  assert.equal(calls, 0)
  const action = await browserAnswer(ctx, room, 'today', pending.pending, signal, model, defaults, call)
  assert.equal(calls, 1)
  assert.ok('pending' in action && action.pending.key === 'web.act' && action.pending.args.ref === ref)
  const ignored = await browserAnswer(
    ctx,
    room,
    'today',
    output('read', {}),
    signal,
    async () => ({ ...output('call', {}), action: 'call' }),
    defaults,
    call,
  )
  assert.ok(!('pending' in ignored))
  const refused = await browserAnswer(
    ctx,
    room,
    'today',
    output('read', {}),
    signal,
    async () => output('fill', { ref, value: 'not from user' }),
    defaults,
    call,
  )
  assert.ok(!('pending' in refused))
  const handoff = await browserAnswer(
    ctx,
    room,
    'today',
    output('read', {}),
    signal,
    async () => {
      throw Error('never called')
    },
    defaults,
    async () => ({ ...page, manual: true }),
  )
  assert.equal(handoff.browserOpen, true)
  const job = randomUUID(),
    stamp = Date.now()
  await rows(
    "INSERT INTO jobs(id,account,generation,room,payload,created,changed,status,pending,until_at,output) VALUES(?,?,?,?,?,?,?,'review',?,?,?)",
    job,
    ctx.name,
    ctx.generation,
    room,
    JSON.stringify({ kind: 'text', text: 'today' }),
    stamp,
    stamp,
    JSON.stringify(action.pending),
    stamp + 300000,
    JSON.stringify({ text: 'step', blocks: [] }),
  )
  const path = 'jobs/' + job + '/decision'
  const get = () =>
    app.inject({ method: 'GET', url: '/v1/jobs/' + job, headers: { authorization: 'Bearer ' + token } })
  const version = (await get()).json().version
  assert.equal(version, stamp + 300000)
  assert.equal((await post(path, { approve: true, version: 1 }, token)).statusCode, 409)
  assert.equal((await post(path, { approve: true, version }, token)).statusCode, 200)
  await rows("UPDATE jobs SET status='review',until_at=? WHERE id=?", stamp + 310000, job)
  assert.equal((await post(path, { approve: true, version }, token)).statusCode, 409)
  await rows(
    "UPDATE jobs SET status='done',pending=NULL,payload=?,output=? WHERE id=?",
    JSON.stringify({ kind: 'text', text: 'my.example.org رو باز کن تا لاگین کنم' }),
    JSON.stringify({ text: 'مرورگر را باز کن', browserOpen: true, blocks: [] }),
    job,
  )
  assert.equal((await get()).json().output.browserTarget, 'https://my.example.org/')
})
