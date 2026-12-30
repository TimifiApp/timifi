import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.TIMIFI_ENV = 'personal'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-google-'))
for (const k of ['DATABASE_URL', 'TIMIFI_DB', 'TIMIFI_CONFIG', 'NODE_ENV', 'TIMIFI_BROWSER'])
  delete process.env[k]
const { save, context } = await import('../config.ts')
const { init, rows, closeDb } = await import('../db.ts')
const { api, pairCode } = await import('../api.ts')
import { SignJWT, generateKeyPair } from 'jose'
import { randomUUID } from 'node:crypto'
const origin = 'https://timifi.ir'
const clientId = '123456-timifi.apps.googleusercontent.com'
const { publicKey, privateKey } = await generateKeyPair('RS256')
const identity = async (sub: string, nonce: string, extra: Record<string, unknown> = {}) =>
  new SignJWT({
    sub,
    nonce,
    email: 'person@example.org',
    email_verified: true,
    iss: 'https://accounts.google.com',
    aud: clientId,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 90,
    ...extra,
  })
    .setProtectedHeader({ alg: 'RS256' })
    .sign(privateKey)

test('Google signup, repeat login, isolation and explicit owner link', async (t) => {
  delete process.env.TIMIFI_GOOGLE_CLIENT_ID
  await init()
  save(
    JSON.parse(
      readFileSync(
        new URL('../../infrastructure/personal/settings.personal.json', import.meta.url),
        'utf8',
      ),
    ),
  )
  const app = api(async () => publicKey)
  t.after(async () => {
    await app.close()
    await closeDb()
  })
  const call = (path: string, payload?: Record<string, unknown>, auth = '') =>
    app.inject({
      method: payload ? 'POST' : 'GET',
      url: '/v1/' + path,
      headers: { origin, ...(auth ? { authorization: 'Bearer ' + auth } : {}) },
      payload,
    })
  const options = async (auth = '') =>
    (await call((auth ? 'access' : 'login') + '/google/options', {}, auth)).json()
  assert.equal((await options()).clientId, null)
  process.env.TIMIFI_GOOGLE_CLIENT_ID = clientId
  const proof = async (sub: string, auth = '') => {
    const { challenge } = await options(auth)
    return { challenge, credential: await identity(sub, challenge) }
  }
  const first = await proof('new-user')
  const login = await call('login/google', first)
  assert.equal(login.statusCode, 200)
  const a = login.json()
  assert.equal(a.me.member, true)
  assert.equal(a.me.chat, false)
  assert.notEqual(a.me.scope, context('owner').scope)
  assert.equal((await call('login/google', first)).statusCode, 403)
  assert.equal((await call('access/setup', {}, a.token)).statusCode, 403)
  assert.equal((await call('access/google/options', {}, a.token)).statusCode, 403)
  assert.equal((await call('access/google/remove', {}, a.token)).statusCode, 403)
  assert.equal(
    (
      await call(
        'jobs',
        { id: randomUUID(), room: randomUUID(), input: { kind: 'text', text: 'سلام' } },
        a.token,
      )
    ).statusCode,
    403,
  )
  const prefs = await call(
    'preferences',
    { revision: 0, patch: { assistantName: 'نوا', assistantTitle: 'همیار روزانه' } },
    a.token,
  )
  assert.equal(prefs.statusCode, 200)
  const b = (await call('login/google', await proof('different-user'))).json()
  assert.notEqual(b.me.scope, a.me.scope)
  assert.equal(b.me.preferences.revision, 0)
  assert.notEqual(b.me.preferences.values.assistantName, 'نوا')
  const again = (await call('login/google', await proof('new-user'))).json()
  assert.equal(again.me.scope, a.me.scope)
  assert.equal(again.me.preferences.values.assistantTitle, 'همیار روزانه')
  assert.equal((await call('sessions', undefined, a.token)).json().items.length, 2)
  assert.equal((await call('sessions', undefined, b.token)).json().items.length, 1)
  const registration = (await call('access/options', {}, b.token)).json()
  assert.ok(registration.options.user.id)
  const owner = (await call('pair', { pin: (await pairCode('owner')).pin })).json()
  assert.notEqual(
    (await call('access/options', {}, owner.token)).json().options.user.id,
    registration.options.user.id,
  )
  assert.equal(
    (await call('access/google', await proof('new-user', owner.token), owner.token)).statusCode,
    409,
  )
  assert.equal(
    (await call('access/google', await proof('mine', owner.token), owner.token)).statusCode,
    200,
  )
  assert.equal((await call('login/google', await proof('mine'))).json().me.scope, owner.me.scope)
  assert.equal((await call('access/google/remove', {}, owner.token)).statusCode, 200)
  assert.equal((await rows('SELECT account FROM personal_google')).length, 2)
})
test('Google requires correct audience, issuer, nonce, freshness and verified email', async (t) => {
  process.env.TIMIFI_GOOGLE_CLIENT_ID = clientId
  const app = api(async () => publicKey)
  t.after(async () => {
    await app.close()
  })
  for (const extra of [
    { aud: 'other' },
    { iss: 'other' },
    { nonce: 'wrong' },
    { exp: 1 },
    { email_verified: false },
    { azp: 'different' },
    { iat: 1 },
  ]) {
    const { challenge } = (
      await app.inject({
        method: 'POST',
        url: '/v1/login/google/options',
        headers: { origin },
        payload: {},
      })
    ).json()
    const credential = await identity('invalid', challenge, extra)
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/login/google',
          headers: { origin },
          payload: { challenge, credential },
        })
      ).statusCode,
      403,
    )
  }
})
