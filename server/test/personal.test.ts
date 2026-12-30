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
const { closeDb } = await import('../db.ts')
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
  assert.throws(() => personalChat({ ...owner, name: 'demo' }, [], 'test', new AbortController().signal), /DENIED/)
  const multi = structuredClone(obj)
  multi.accounts.demo = multi.accounts.owner
  assert.equal(settings.safeParse(multi).success, false)
  const audio = structuredClone(obj)
  audio.profiles.personal.speech = 'owner_chat'
  assert.equal(settings.safeParse(audio).success, false)
  const key = structuredClone(obj)
  key.models.owner_chat.key = 'TIMIFI_KEY_INVALID'
  assert.equal(settings.safeParse(key).success, false)
})
