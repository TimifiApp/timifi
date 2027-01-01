import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { gateway } from '../gateway.ts'
import { reader, type Connector } from '../sdk/index.ts'
const fixture = (id: string): Connector => ({
  id,
  title: id,
  register(server) {
    reader(server, id + '_info', 'info', {}, async () => ({ ok: true }))
  },
})
test('central identity, service scope, shared account limits, isolation and revocation', async (t) => {
  const app = gateway(
    [fixture('one'), fixture('two'), { ...fixture('waiting'), available: false }],
    ['x'.repeat(48)],
    ':memory:',
    'f'.repeat(64),
  )
  app.listen(0, '127.0.0.1')
  t.after(() => {
    app.close()
    app.closeAllConnections()
  })
  await once(app, 'listening')
  const addr = app.address()
  assert.ok(addr && typeof addr === 'object')
  const base = 'http://127.0.0.1:' + addr.port
  const api = (action: string, input = {}, subject = '', key = 'f'.repeat(64)) =>
    fetch(base + '/internal/' + action, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject, input }),
    })
  const a = 'a'.repeat(64),
    b = 'b'.repeat(64)
  assert.equal((await api('me', {}, a, 'x'.repeat(48))).status, 403)
  assert.equal((await fetch(base + '/api/register', { method: 'POST' })).status, 404)
  const me = async (cookie: string) => (await api('me', {}, cookie)).json()
  const create = async (label: string) => (await api('create', { label, scope: 'one' }, a)).json()
  const { secret } = await create('first')
  assert.equal((await api('create', { label: 'pending', scope: 'waiting' }, a)).status, 400)
  const second = (await create('second')).secret
  const key = (await me(a)).keys[1]
  assert.equal(JSON.stringify(await me(a)).includes(secret), false)
  assert.deepEqual((await me(b)).keys, [])
  assert.equal((await api('revoke', { id: key.id }, b)).status, 404)
  const request = (token: string, path = '/mcp', method = 'tools/list', name = 'one_info') =>
    fetch(base + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method,
        params: method === 'tools/list' ? {} : { name, arguments: {} },
      }),
    })
  assert.equal((await request(secret, '/two/mcp')).status, 403)
  assert.equal((await (await request(secret)).json()).result.tools.length, 1)
  assert.equal((await me(a)).used, 0)
  const call = (token: string) => request(token, '/one/mcp', 'tools/call')
  for (let i = 0; i < 99; i++)
    assert.equal((await (await call(secret)).json()).result.structuredContent.ok, true)
  const pair = await Promise.all([call(secret), call(second)])
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 429])
  assert.equal((await me(a)).used, 100)
  assert.equal((await me(b)).used, 0)
  assert.equal((await api('revoke', { id: key.id }, a)).status, 200)
  assert.equal((await request(secret)).status, 401)
  assert.equal((await request(second)).status, 200)
  assert.equal((await call(second)).status, 429)
})
