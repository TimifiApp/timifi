import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-private-'))
delete process.env.DATABASE_URL
delete process.env.TIMIFI_DB
delete process.env.NODE_ENV
delete process.env.TIMIFI_CONFIG
const { settings, save, context } = await import('../config.ts')
const { closeDb, init } = await import('../db.ts')
const { api, pairCode } = await import('../api.ts')
const { settingsFor, applySuggestion } = await import('../preferences.ts')
const { isPersonal, personalChat } = await import('../personal.ts')
test('the ChatGPT connector only works in the isolated owner profile', async (t) => {
  t.after(closeDb)
  const file = new URL('../../infrastructure/personal/settings.personal.json', import.meta.url)
  const obj = JSON.parse(readFileSync(file, 'utf8'))
  for (const name of ['staging', 'production', 'local']) {
    process.env.TIMIFI_ENV = name
    assert.equal(settings.safeParse(obj).success, false)
  }
  process.env.TIMIFI_ENV = 'personal'
  save(obj)
  const owner = context('owner')
  assert.equal(isPersonal(owner), true)
  assert.equal(owner.me.voice, true)
  assert.throws(() => context('demo'), /DENIED/)
  assert.throws(
    () => personalChat({ ...owner, name: 'demo' }, [], 'test', new AbortController().signal),
    /DENIED/,
  )
  const multi = structuredClone(obj)
  multi.accounts.demo = multi.accounts.owner
  assert.equal(settings.safeParse(multi).success, false)
  const audio = structuredClone(obj)
  audio.profiles.personal.speech = 'owner_chat'
  assert.equal(settings.safeParse(audio).success, false)
  const key = structuredClone(obj)
  key.models.owner_chat.key = 'TIMIFI_KEY_INVALID'
  assert.equal(settings.safeParse(key).success, false)
  await init()
  const app = api()
  t.after(() => app.close())
  const pin = (await pairCode('owner')).pin
  const login = (await app.inject({ method: 'POST', url: '/v1/pair', payload: { pin } })).json()
  const headers = { authorization: 'Bearer ' + login.token, origin: 'https://timifi.ir' }
  const post = (revision: number, patch: object) =>
    app.inject({ method: 'POST', url: '/v1/preferences', headers, payload: { revision, patch } })
  assert.equal(login.me.preferences.values.accent, 'iris')
  assert.equal(
    (await app.inject({ method: 'POST', url: '/v1/preferences', payload: {} })).statusCode,
    401,
  )
  assert.equal((await post(0, { admin: true })).statusCode, 400)
  assert.equal((await post(0, { tone: 'loud' })).statusCode, 400)
  assert.equal((await post(0, { context: false, accent: 'blue' })).statusCode, 200)
  assert.equal((await post(0, { accent: 'jade' })).statusCode, 409)
  const before = await settingsFor(owner.name)
  assert.equal(before.values.context, false)
  const result = { text: 'ok', openSettings: false, changes: { accent: 'jade', replyStyle: 'concise' } }
  const bad = await applySuggestion(owner.name, before, {
    ...result,
    changes: { servers: [], accent: 'rose' },
  })
  assert.equal(bad.settingsChange, undefined)
  const done = await applySuggestion(owner.name, before, result)
  assert.equal(done.settingsChange?.revision, 2)
  assert.deepEqual(done.settingsChange?.undo, { accent: 'blue', replyStyle: 'balanced' })
  assert.equal((await applySuggestion(owner.name, before, result)).settingsChange, undefined)
  const me = async () => (await app.inject({ url: '/v1/me', headers })).json()
  assert.equal((await me()).preferences.values.accent, 'jade')
  assert.equal((await post(2, done.settingsChange!.undo)).statusCode, 200)
  assert.deepEqual((await me()).preferences.values, before.values)
  assert.equal((await post(2, done.settingsChange!.undo)).statusCode, 409)
  assert.equal((await me()).scope, login.me.scope)
})
