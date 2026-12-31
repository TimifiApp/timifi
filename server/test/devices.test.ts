import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.TIMIFI_ENV = 'personal'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-devices-'))
for (const k of ['DATABASE_URL', 'TIMIFI_DB', 'TIMIFI_CONFIG', 'NODE_ENV', 'TIMIFI_BROWSER'])
  delete process.env[k]
const { save } = await import('../config.ts')
const { init, rows, hash, closeDb } = await import('../db.ts')
const { api, pairCode } = await import('../api.ts')
test('session list is owner scoped, legacy sessions work, single and batch removal preserve current login', async (t) => {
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
  const joinDevice = async (agent: string) =>
    (
      await app.inject({
        method: 'POST',
        url: '/v1/pair',
        payload: { pin: (await pairCode('owner')).pin },
        headers: { 'user-agent': agent },
      })
    ).json().token
  const first = await joinDevice('Windows Chrome/128.0 private-string'),
    second = await joinDevice('iPhone Safari/17')
  const list = async (token: string) =>
    app.inject({ method: 'GET', url: '/v1/sessions', headers: { authorization: 'Bearer ' + token } })
  const revoke = async (id: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/sessions/revoke',
      headers: { authorization: 'Bearer ' + first },
      payload: { id },
    })
  assert.equal((await list('')).statusCode, 401)
  const both = await list(first)
  assert.ok(
    !both.body.includes(first) &&
      !both.body.includes('private-string') &&
      !both.body.includes(hash(second)),
  )
  const [a, b] = both.json().items
  assert.ok(a.current && !a.mobile && b.mobile && !b.current)
  assert.equal((await revoke(a.id)).statusCode, 409)
  assert.equal((await revoke(b.id)).json().count, 1)
  assert.equal((await list(second)).statusCode, 401)
  assert.equal((await revoke(b.id)).statusCode, 404)
  const third = await joinDevice('Android')
  await rows('DELETE FROM personal_devices WHERE digest=?', hash(third))
  await rows(
    'INSERT INTO sessions(digest,account,expires) VALUES(?,?,?)',
    hash('other'),
    'another',
    Date.now() + 120000,
  )
  await rows(
    'INSERT INTO sessions(digest,account,expires) VALUES(?,?,?)',
    hash('expired'),
    'owner',
    Date.now() - 10,
  )
  const remaining = (await list(first)).json().items
  assert.equal(remaining.length, 2)
  assert.equal(remaining[1].seen, null)
  assert.equal((await revoke('others')).json().count, 1)
  assert.equal((await list(first)).statusCode, 200)
  assert.equal((await list(third)).statusCode, 401)
  assert.equal((await rows('SELECT account FROM sessions WHERE account=?', 'another')).length, 1)
  const post = (browserDays: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/preferences',
      headers: { authorization: 'Bearer ' + first },
      payload: { revision: 0, patch: { browserDays } },
    })
  assert.equal((await post('2')).statusCode, 400)
  assert.equal((await post('30')).json().values.browserDays, '30')
})
