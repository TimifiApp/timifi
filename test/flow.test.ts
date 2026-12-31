import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-test-'))
delete process.env.DATABASE_URL
delete process.env.TIMIFI_DB
delete process.env.TIMIFI_ENV
delete process.env.NODE_ENV
if (process.env.TIMIFI_TEST_POSTGRES === '1') {
  if (
    !['127.0.0.1', 'localhost', '/var/run/postgresql'].includes(process.env.PGHOST || '') ||
    process.env.PGDATABASE !== 'timifi_ci'
  )
    throw Error('Expected local disposable timifi_ci')
  process.env.TIMIFI_DB = 'postgres'
}
delete process.env.TIMIFI_CONFIG
const { api, pairCode } = await import('../api.ts')
const { step } = await import('../worker.ts')
const { serveExamples } = await import('../examples.ts')
const { init, closeDb, rows } = await import('../db.ts')
const { load, save } = await import('../config.ts')
const { admin } = await import('../admin.ts')
test('pairing, durable jobs, real MCP, role checks, chat tool loop, speech and receipts', async (t) => {
  const examples = serveExamples(0)
  await once(examples, 'listening')
  const endpoint = 'http://127.0.0.1:' + (examples.address() as AddressInfo).port + '/mcp/clinic'
  const cfg = load()
  cfg.servers.sample_clinic.url = endpoint
  cfg.accounts.viewer = { ...cfg.accounts.demo, role: 'viewer' }
  save(cfg)
  await init()
  const app = api()
  const mgr = admin(pairCode)
  t.after(async () => {
    examples.close()
    await app.close()
    await mgr.close()
    await closeDb()
  })
  const post = (url: string, payload: any, token = '') =>
    app.inject({ method: 'POST', url, payload, headers: { authorization: 'Bearer ' + token } })
  const get = (path: string, token: string) =>
    app.inject({ url: '/v1/' + path, headers: { authorization: 'Bearer ' + token } })
  assert.equal((await mgr.inject({ url: '/setup', headers: { host: 'evil' } })).statusCode, 403)
  assert.equal(
    (
      await mgr.inject({
        method: 'POST',
        url: '/save',
        headers: { host: 'localhost:4391' },
        payload: {},
      })
    ).statusCode,
    403,
  )
  assert.equal((await get('me', '')).statusCode, 401)
  const pin = await pairCode('demo')
  const login = await post('/v1/pair', pin)
  assert.equal(login.statusCode, 200, login.body)
  assert.equal((await post('/v1/pair', pin)).statusCode, 401)
  const token = login.json().token
  const viewer = (await post('/v1/pair', await pairCode('viewer'))).json().token
  const room = randomUUID()
  async function job(input: any) {
    const body = { room, id: randomUUID(), input }
    const submit = await post('/v1/jobs', body, token)
    assert.equal(submit.statusCode, 200, submit.body)
    assert.equal((await post('/v1/jobs', body, token)).json().id, body.id)
    assert.equal((await get('jobs/' + body.id, viewer)).statusCode, 404)
    assert.ok(await step())
    return (await get('jobs/' + body.id, token)).json()
  }
  const slots = () => job({ kind: 'shortcut', key: 'slots' })
  const initial = await slots()
  assert.equal(initial.status, 'done', JSON.stringify(initial))
  assert.equal(initial.output.blocks[0].items.length, 6)
  assert.equal(initial.output.blocks[0].action.label, 'رزرو نوبت')
  assert.equal((await job({ kind: 'shortcut', key: 'visits' })).output.blocks[1].points.length, 6)
  const book = {
    kind: 'action',
    key: 'slots',
    item: '101',
    values: { patient: '48', people: 1 },
  }
  assert.equal((await post('/v1/jobs', { id: randomUUID(), room, input: book }, viewer)).statusCode, 403)
  const review = await job(book)
  assert.equal(review.status, 'review')
  const decide = (id: string, approve = true) =>
    post('/v1/jobs/' + id + '/decision', { approve, version: 1 }, token)
  const decisions = await Promise.all([decide(review.id), decide(review.id)])
  assert.deepEqual(decisions.map((x) => x.statusCode).sort(), [200, 409])
  await step()
  assert.equal((await get('jobs/' + review.id, token)).json().output.blocks[0].type, 'receipt')
  assert.equal((await slots()).output.blocks[0].items[0].left, 1)
  const cancel = await job(book)
  assert.equal((await decide(cancel.id, false)).statusCode, 200)
  assert.equal((await decide(cancel.id)).statusCode, 409)
  const expired = await job(book)
  await rows('UPDATE jobs SET until_at=0 WHERE id=?', expired.id)
  assert.equal((await decide(expired.id)).statusCode, 409)
  const revoked = await job(book)
  await decide(revoked.id)
  cfg.accounts.demo.role = 'viewer'
  save(cfg)
  await step()
  cfg.accounts.demo.role = 'staff'
  save(cfg)
  assert.equal((await get('jobs/' + revoked.id, token)).json().status, 'failed')
  assert.equal((await slots()).output.blocks[0].items[0].left, 1)
  let chatCalls = 0,
    speechCalls = 0
  const provider = http.createServer(async (req, res) => {
    const parts = []
    for await (const chunk of req) parts.push(chunk)
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/v1/audio/transcriptions') {
      assert.match(Buffer.concat(parts).toString(), /voice.m4a/)
      speechCalls++
      res.end(JSON.stringify({ text: 'مراجعهٔ هفته' }))
      return
    }
    chatCalls++
    const body = JSON.parse(Buffer.concat(parts).toString())
    const tool = body.tools.find((e: any) => e.function.name.startsWith('sample_clinic__visits'))
    const follow = body.messages.at(-1).role === 'tool'
    const messageText = body.messages.at(-1).content
    let name = follow ? 'display_results' : tool.function.name
    let args: any = follow
      ? { text: 'گزارش', blocks: [{ source: 1, kind: 'chart', x: 'روز', y: 'مراجعه' }] }
      : {}
    if (messageText === 'فرم') {
      name = 'ask_fields'
      args = {
        text: 'مشخصات',
        fields: [
          { label: 'کد بیمار', kind: 'number' },
          { label: 'نوع', kind: 'choice', options: ['حضوری', 'تلفنی'] },
        ],
      }
    }
    if (messageText === 'ثبت') {
      name = body.tools.find((e: any) => e.function.name.startsWith('sample_clinic__book')).function.name
      args = { slot: 101, people: 1, patient: '71' }
    }
    if (body.messages.findLast((m: any) => m.role === 'user').content === 'اصلاح') {
      const replies = body.messages.filter((m: any) => m.role === 'tool')
      const call = (id: string, start: string, args: string) => ({
        id,
        type: 'function',
        function: {
          name: body.tools.find((e: any) => e.function.name.startsWith(start)).function.name,
          arguments: args,
        },
      })
      const turn = !replies.length
        ? {
            role: 'assistant',
            content: null,
            tool_calls: [
              call('a', 'sample_clinic__book', '{"slot":"x"}'),
              call('b', 'sample_clinic__visits', '{}'),
              call('c', 'sample_clinic__slots', '{bad'),
            ],
          }
        : { role: 'assistant', content: 'اصلاح شد' }
      if (replies.length) {
        assert.match(replies[0].content, /input/)
        assert.equal(JSON.parse(replies[1].content).source, 1)
        assert.match(replies[2].content, /JSON/)
        assert.match(body.messages[0].content, /Tehran/)
      }
      res.end(JSON.stringify({ choices: [{ message: turn }] }))
      return
    }
    const message = {
      role: 'assistant',
      content: null,
      tool_calls: [
        { id: 'c' + chatCalls, type: 'function', function: { name, arguments: JSON.stringify(args) } },
      ],
    }
    res.end(JSON.stringify({ choices: [{ message }] }))
  })
  provider.listen(0, '127.0.0.1')
  await once(provider, 'listening')
  t.after(() => {
    provider.close()
  })
  cfg.models.engine = {
    baseUrl: 'http://127.0.0.1:' + (provider.address() as AddressInfo).port + '/v1',
    model: 'test',
  }
  cfg.profiles.clinic.chat = 'engine'
  cfg.profiles.clinic.speech = 'engine'
  save(cfg)
  const result = await job({ kind: 'text', text: 'گزارش مراجعه' })
  assert.equal(result.output.blocks[0].type, 'chart')
  assert.equal(chatCalls, 2)
  const fixed = await job({ kind: 'text', text: 'اصلاح' })
  assert.equal(fixed.output.text, 'اصلاح شد')
  const form = await job({ kind: 'text', text: 'فرم' })
  assert.equal(form.output.blocks[0].type, 'form')
  const proposal = await job({ kind: 'text', text: 'ثبت' })
  assert.equal(proposal.status, 'review')
  assert.equal(proposal.output.blocks[0].type, 'confirmation')
  assert.equal((await decide(proposal.id, false)).statusCode, 200)
  cfg.profiles.clinic.chat = null
  cfg.servers.sample_clinic.tools.slots.digest = '0'.repeat(64)
  save(cfg)
  assert.equal((await slots()).status, 'failed')
  const speech = await app.inject({
    method: 'POST',
    url: '/v1/transcribe',
    payload: Buffer.from('test audio fixture'),
    headers: { authorization: 'Bearer ' + token, 'content-type': 'audio/mp4' },
  })
  assert.equal(speech.json().text, 'مراجعهٔ هفته')
  assert.equal(speechCalls, 1)
  assert.ok(!(await get('me', token)).body.includes(endpoint))
  await post('/v1/logout', {}, token)
  assert.equal((await get('me', token)).statusCode, 401)
})
