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
test('developer sessions, service scope, shared account limits, isolation and revocation', async (t) => {
  const app = gateway([fixture('one'), fixture('two')], ['x'.repeat(48)])
  app.listen(0, '127.0.0.1')
  t.after(() => {
    app.close()
    app.closeAllConnections()
  })
  await once(app, 'listening')
  const addr = app.address()
  assert.ok(addr && typeof addr === 'object')
  const base = 'http://127.0.0.1:' + addr.port
  const api = (action: string, body = {}, cookie = '', origin = 'https://mcp.timifi.ir') =>
    fetch(base + '/api/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin, cookie },
      body: JSON.stringify(body),
    })
  const credentials = { name: 'test-a', password: 'very long test pass' }
  assert.equal((await api('register', credentials, '', 'https://other.example')).status, 403)
  const reg = await api('register', credentials)
  const session = reg.headers.get('set-cookie')!
  assert.match(session, /HttpOnly; SameSite=Strict;.*Secure/)
  const a = session.split(';')[0]
  const b = (await api('register', { ...credentials, name: 'test-b' })).headers
    .get('set-cookie')!
    .split(';')[0]
  const me = async (cookie: string) => (await api('me', {}, cookie)).json()
  const create = async (label: string) => (await api('create', { label, scope: 'one' }, a)).json()
  const { secret } = await create('first')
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
  await api('logout', {}, a)
  assert.equal((await api('me', {}, a)).status, 401)
  assert.equal((await api('login', credentials)).status, 200)
})
