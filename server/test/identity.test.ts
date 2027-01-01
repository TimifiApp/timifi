import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'central-'))
process.env.TIMIFI_ENV = 'personal'
process.env.MCP_PANEL_KEY = 'd'.repeat(64)
for (const k of ['DATABASE_URL', 'TIMIFI_CONFIG', 'NODE_ENV', 'TIMIFI_DB', 'TIMIFI_BROWSER'])
  delete process.env[k]
const { save } = await import('../config.ts')
const { init, closeDb, rows, hash } = await import('../db.ts')
const { api, pairCode } = await import('../api.ts')
test('only Timifi establishes a hub grant, scoped to its live session and account', async (t) => {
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
  const token = (
    await app.inject({
      method: 'POST',
      url: '/v1/pair',
      payload: { pin: (await pairCode('owner')).pin },
    })
  ).json().token
  const my = 'https://my.timifi.ir',
    hub = 'https://mcp.timifi.ir'
  const start = (origin: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/identity/start',
      headers: { origin, authorization: 'Bearer ' + token },
      payload: {},
    })
  assert.equal((await start(hub)).statusCode, 403)
  const grant = await start(my)
  assert.equal(grant.statusCode, 200)
  const header = String(grant.headers['set-cookie'])
  assert.match(header, /Secure; HttpOnly; Path=\/; SameSite=Strict/)
  assert(!header.includes(token))
  const cookie = header.split(';')[0]
  const url = '/v1/identity/mcp'
  const preflight = await app.inject({ url, method: 'OPTIONS', headers: { origin: hub } })
  assert.equal(preflight.statusCode, 204)
  assert.equal(preflight.headers['access-control-allow-credentials'], 'true')
  const request = (action: string, account = '', origin = hub) =>
    app.inject({
      url,
      method: 'POST',
      headers: { origin, cookie },
      payload: { action, account, input: {} },
    })
  assert.equal((await app.inject({ url: '/v1/me', method: 'GET', headers: { cookie } })).statusCode, 401)
  assert.equal((await request('me', '', 'https://other.timifi.ir')).statusCode, 403)
  assert.equal((await request('create', 'someone-else')).statusCode, 409)
  let seen = 0
  t.mock.method(globalThis, 'fetch', async (target: string, opts: RequestInit) => {
    assert.equal(target, 'http://127.0.0.1:4470/internal/me')
    assert.equal(new Headers(opts.headers).get('authorization'), 'Bearer ' + process.env.MCP_PANEL_KEY)
    assert.match(JSON.parse(String(opts.body)).subject, /^[a-f0-9]{64}$/)
    assert(!String(opts.body).includes(token))
    seen++
    return Response.json({ keys: [], used: 0 })
  })
  const result = await request('me')
  assert.equal(result.statusCode, 200)
  assert.equal(seen, 1)
  assert.equal((await request('logout', result.json().account)).statusCode, 200)
  assert.equal((await request('me')).statusCode, 401)
  const again = String((await start(my)).headers['set-cookie']).split(';')[0]
  await rows('DELETE FROM sessions WHERE digest=?', hash(token))
  assert.equal(
    (
      await app.inject({
        url,
        method: 'POST',
        headers: { origin: hub, cookie: again },
        payload: { action: 'me' },
      })
    ).statusCode,
    401,
  )
})
