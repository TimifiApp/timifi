import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.TIMIFI_ENV = 'personal'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-usage-'))
for (const k of ['DATABASE_URL', 'TIMIFI_DB', 'TIMIFI_CONFIG', 'NODE_ENV', 'TIMIFI_BROWSER'])
  delete process.env[k]
const { save, context } = await import('../config.ts')
const { init, rows, token, hash, closeDb } = await import('../db.ts')
const { api } = await import('../api.ts')

const { recordUsage, usageFor } = await import('../usage.ts')
const { personalChat } = await import('../personal.ts')
test('meter each model call, isolate usage, count cached and reasoning once, respect Tehran midnight', async (t) => {
  await init()
  const config = JSON.parse(
    readFileSync(
      new URL('../../infrastructure/personal/settings.personal.json', import.meta.url),
      'utf8',
    ),
  )
  config.models.test_member = { baseUrl: 'http://127.0.0.1:8000/v1', model: 'fixture-model' }
  save(config)
  const app = api()
  const original = globalThis.fetch
  t.after(async () => {
    globalThis.fetch = original
    await app.close()
    await closeDb()
  })
  const name = 'g_' + token().slice(0, 28)
  const now = Date.parse('2026-12-29T20:30:01.000Z')
  await recordUsage(
    'owner',
    'sol',
    { input: 100, output: 20, cached: 40, reasoning: 8 },
    now - 2000,
  )
  await recordUsage('owner', 'sol', { input: 6, output: 3, cached: 2 }, now)
  await recordUsage('owner', 'old', { input: 4, output: 7 }, now - 32 * 86400000)
  await recordUsage('owner', 'sol', { input: 10, cached: 20, output: 2 }, now)
  const u = await usageFor('owner', now)
  assert.equal(u.today, now - 1000)
  assert.equal(u.entries.length, 2)
  assert.equal(u.entries[0].calls, 2)
  assert.equal(u.entries[0].measured, 1)
  assert.equal(u.entries[1].date, now - 1000 - 86400000)
  assert.equal(u.lifetime.input + u.lifetime.output, 140)
  assert.equal(u.lifetime.cached, 42)
  assert.equal(u.lifetime.reasoning, 8)
  assert.equal(u.hourly.length, 24)
  assert.equal(u.hourly[0].input, 6)
  assert.equal(u.hourly[0].calls, 2)
  assert.equal(u.hourly[0].measured, 1)
  assert.equal(u.daily.length, 30)
  assert.equal(u.daily.at(-2)?.input, 100)
  assert.equal(u.weekly.length, 5)
  assert.equal(u.monthly.length, 2)
  for (const buckets of [u.weekly, u.monthly]) {
    assert.equal(
      buckets.reduce((n, b) => n + b.input + b.output, 0),
      140,
    )
    assert.equal(buckets[1].calls === 0 || buckets.length === 2, true)
  }
  assert.equal(u.monthly[0].input, 4)
  const edge = Date.parse('2026-03-20T20:30:00Z')
  await recordUsage('edge', 'sol', { input: 5, output: 10 }, edge - 1)
  await recordUsage('edge', 'sol', { input: 7, output: 10 }, edge)
  const march = await usageFor('edge', edge)
  for (const series of [march.monthly, march.weekly]) {
    assert.equal(series.length, 2)
    assert.equal(series[1].date, edge)
    assert.equal(series[1].input, 7)
  }
  assert.equal((await usageFor('empty', now)).lifetime.calls, 0)
  process.env.TIMIFI_MEMBER_MODEL = 'owner_chat'
  assert.equal(context(name).chat, null)
  await assert.rejects(
    personalChat(context(name), [], 'test', new AbortController().signal),
    /DENIED/,
  )
  process.env.TIMIFI_MEMBER_MODEL = 'test_member'
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'http://127.0.0.1:8000/v1/chat/completions')
    assert.equal(JSON.parse(String(init!.body)).model, 'fixture-model')
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ text: 'سلام' }) } }],
      usage: {
        prompt_tokens: 41,
        completion_tokens: 11,
        prompt_tokens_details: { cached_tokens: 10 },
        completion_tokens_details: { reasoning_tokens: 1 },
      },
    })
  }
  assert.equal(
    (await personalChat(context(name), [], 'test', new AbortController().signal)).text,
    'سلام',
  )
  const key = token()
  await rows(
    'INSERT INTO sessions(digest,account,expires) VALUES(?,?,?)',
    hash(key),
    name,
    Date.now() + 120000,
  )
  assert.equal((await app.inject({ url: '/v1/usage' })).statusCode, 401)
  const read = await app.inject({
    url: '/v1/usage?account=owner',
    headers: { authorization: 'Bearer ' + key },
  })
  assert.equal(read.statusCode, 200)
  assert.deepEqual(read.json().lifetime, {
    calls: 1,
    measured: 1,
    input: 41,
    output: 11,
    cached: 10,
    reasoning: 1,
  })
  assert.equal(read.json().monthly.at(-1).input, 41)
  assert.ok(!read.body.includes('owner') && !read.body.includes('sol'))

  const { withinRequest } = await import('../inference.ts')
  const second = 'g_' + token().slice(0, 28)
  const unused = 'g_' + token().slice(0, 28)
  for (const account of [name, second, unused])
    await rows(
      'INSERT INTO personal_google(account,subject,email,created) VALUES(?,?,?,?)',
      account,
      hash(account),
      account + '@example.test',
      Date.now(),
    )
  const run = (account: string, id: string, attempts: number) => {
    const ctx = context(account)
    return withinRequest(ctx, { id, room: 'same-room' }, async () => {
      for (let i = 0; i < attempts; i++)
        await personalChat(ctx, [], 'test', new AbortController().signal)
    })
  }
  await Promise.all([run(name, 'job-a', 1), run(second, 'job-b', 2)])
  await recordUsage(second, 'unknown', undefined)
  const report = await rows(
    readFileSync(new URL('../../infrastructure/personal/usage.sql', import.meta.url), 'utf8'),
  )
  const other = report.find((r) => r.account === second)
  assert.equal(other.calls, 3)
  assert.equal(other.linked_requests, 1)
  assert.equal(other.unmeasured_calls, 1)
  assert.equal(other.measured_tokens, 104)
  assert.equal(other.cached_subset, 20)
  assert.equal(other.reasoning_subset, 2)
  assert.equal(report.find((r) => r.account === unused).calls, 0)
  assert.equal(report.find((r) => r.account === name).unmeasured_calls, 0)
  assert.equal(report.find((r) => r.account === 'owner').measured_tokens, 140)
  assert.ok(!JSON.stringify(report).includes('@example.test'))
  const scoped = await app.inject({
    url: '/v1/usage?account=' + second,
    headers: { authorization: 'Bearer ' + key },
  })
  assert.equal(scoped.json().lifetime.calls, 2)
  assert.ok(scoped.body.includes('job-a') && !scoped.body.includes('job-b'))
})
