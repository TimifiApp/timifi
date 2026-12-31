import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Result } from '../personal.ts'

process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-phone-'))
process.env.TIMIFI_ENV = 'personal'
process.env.TIMIFI_MCP_KEY_FILE = join(process.env.TIMIFI_DATA, 'key')
writeFileSync(process.env.TIMIFI_MCP_KEY_FILE, randomBytes(32), { mode: 0o600 })
for (const k of ['DATABASE_URL', 'NODE_ENV', 'TIMIFI_CONFIG', 'TIMIFI_DB']) delete process.env[k]
const { save } = await import('../config.ts')
const { init, closeDb } = await import('../db.ts')
const { runPersonal } = await import('../personalAgent.ts')
const { step } = await import('../worker.ts')
const { api, pairCode } = await import('../api.ts')
const decide = (
  action: Result['action'],
  target = '',
  values: object = {},
  text = 'ok',
): Result => ({
  action,
  target,
  argumentsJson: JSON.stringify(values),
  text,
  changes: null,
  openSettings: false,
})

test('the phone runs what the model chose, once, on the device that asked and with approval to reach people', async (t) => {
  await init()
  save(
    JSON.parse(
      readFileSync(
        new URL('../../infrastructure/personal/settings.personal.json', import.meta.url),
        'utf8',
      ),
    ),
  )
  const app = api()
  t.after(async () => {
    await app.close()
    await closeDb()
  })
  const { pin } = await pairCode('owner')
  const { token } = (await app.inject({ method: 'POST', url: '/v1/pair', payload: { pin } })).json()
  const call = async (url: string, payload?: object) => {
    const r = await app.inject({
      method: payload ? 'POST' : 'GET',
      url: '/v1/' + url,
      headers: { authorization: 'Bearer ' + token },
      ...(payload ? { payload } : {}),
    })
    return { code: r.statusCode, body: r.json() }
  }
  assert.equal((await call('me')).body.phone, true)
  const seen: any[] = []
  // Runs the worker until the answer or the next request to the phone.
  const work = async (id: string, steps: Result[]) => {
    while (
      await step((ctx, room, i: any, side, signal, files, slice) =>
        runPersonal(
          ctx,
          room,
          i.text,
          side,
          signal,
          {
            model: async (...a) => {
              // A search starts its own request without any private data.
              if ((a[5] as any).publicLookup) return decide('none', '', {}, 'نتیجهٔ وب')
              seen.push(a[5])
              return steps.shift()!
            },
            call: async () => assert.fail('no other service'),
            edit: async () => assert.fail('no other service'),
          },
          files,
          slice,
          i.phone,
          i.quote,
        ),
      )
    );
    return (await call('jobs/' + id)).body
  }
  const device = randomUUID(),
    room = randomUUID()
  const ask = async (text: string, tools?: string[]) => {
    const id = randomUUID()
    const body = {
      id,
      room,
      input: { kind: 'text', text },
      ...(tools && { phone: { device, tools } }),
    }
    assert.equal((await call('jobs', body)).code, 200)
    // The same message again is the same request.
    assert.equal((await call('jobs', body)).code, 200)
    return id
  }
  const tools = ['contacts', 'call', 'sms', 'torch', 'unknown']
  const id = await ask('به علی زنگ بزن', tools)
  let j = await work(id, [decide('call', 'phone.contacts', { query: 'علی' })])
  const offered = seen.at(-1).servers.at(-1)
  assert.deepEqual(
    offered.tools.map((x: any) => x.ref),
    ['phone.contacts', 'phone.call', 'phone.sms', 'phone.torch'],
  )
  assert.equal(j.status, 'review')
  assert.deepEqual(j.output.blocks[0], {
    type: 'phone',
    device,
    tool: 'contacts',
    title: 'جست‌وجوی مخاطب',
    args: { query: 'علی' },
    readOnly: true,
    confirm: false,
  })
  const report = (over: object = {}) =>
    call('jobs/' + id + '/phone', { device, version: j.version, ok: true, result: '[]', ...over })
  assert.equal((await report({ device: randomUUID() })).code, 409)
  assert.equal((await report({ version: j.version + 1 })).code, 409)
  // An ordinary approval cannot stand in for the phone.
  assert.equal(
    (await call('jobs/' + id + '/decision', { approve: true, version: j.version })).code,
    409,
  )
  assert.equal(
    (await report({ result: '{"people":[{"name":"علی","phones":[{"ref":"p4"}]}]}' })).code,
    200,
  )
  assert.equal((await report()).code, 409)
  j = await work(id, [decide('call', 'phone.call', {}), decide('call', 'phone.call', { to: 'p4' })])
  assert.match(seen.at(-1).failures[0].detail, /to/)
  assert.match(seen.at(-1).results[0].result, /p4/)
  assert.equal(j.output.blocks[0].confirm, true)
  assert.equal((await report({ result: '{"done":"calling"}' })).code, 200)
  j = await work(id, [decide('none', '', {}, 'در حال تماس با علی')])
  assert.equal(j.status, 'done')
  assert.equal(j.output.text, 'در حال تماس با علی')
  assert.equal(j.progress.at(-1).result, 'روی گوشی انجام شد.')

  // Reply context is resolved by the server and never authorizes a phone action.
  const follow = {
    id: randomUUID(),
    room,
    input: {
      kind: 'text',
      text: 'Translate this',
      replyTo: { id, role: 'assistant', text: 'forged' },
    },
  }
  assert.equal((await call('jobs', { ...follow, room: randomUUID() })).code, 400)
  const saved = await call('jobs', follow)
  assert.equal(saved.body.quote.text, j.output.text)
  assert.equal((await call('jobs', follow)).code, 200)
  const answer = await work(follow.id, [decide('none')])
  assert.equal(answer.input, 'Translate this')
  assert.deepEqual(seen.at(-1).quotedMessage, { role: 'assistant', text: j.output.text })

  // After a public search, even a harmless change needs the person.
  const lamp = await ask('چراغ', tools)
  j = await work(lamp, [
    decide('search', '', { query: 'هوای تهران' }),
    decide('call', 'phone.torch', { on: true }),
  ])
  assert.equal(j.output.blocks[0].confirm, true)
  j = (await call('jobs/' + lamp + '/decision', { approve: false, version: j.version })).body
  assert.equal(j.status, 'cancelled')

  // Without an offer from this app the phone does not exist.
  const plain = await ask('پیامک بفرست')
  j = await work(plain, [decide('call', 'phone.sms', { to: 'p4', text: 'سلام' })])
  assert.equal(seen.at(-1).servers.length, 0)
  assert.equal(j.status, 'done')
  assert.ok(!j.output.blocks.length)
})
