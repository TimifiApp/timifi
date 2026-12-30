import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const scratch = mkdtempSync(join(tmpdir(), 'timifi-deploy-'))
process.env.TIMIFI_DATA = scratch
process.env.TIMIFI_CONFIG = join(scratch, 'runtime.json')
delete process.env.DATABASE_URL
delete process.env.TIMIFI_DB
delete process.env.NODE_ENV
const { load } = await import('../config.ts')
const { closeDb } = await import('../db.ts')
test('missing config and demo connectors fail closed in production', async (t) => {
  t.after(closeDb)
  const demo = load()
  process.env.NODE_ENV = 'production'
  process.env.TIMIFI_ENV = 'production'
  assert.throws(() => load(), /Missing deployed/)
  writeFileSync(process.env.TIMIFI_CONFIG!, JSON.stringify(demo))
  assert.throws(() => load(), /Sample configuration/)
  demo.accounts = {}
  writeFileSync(process.env.TIMIFI_CONFIG!, JSON.stringify(demo))
  assert.throws(() => load(), /Sample configuration/)
  demo.servers = {}
  for (const p of Object.values(demo.profiles)) Object.assign(p, { servers: [], shortcuts: [] })
  writeFileSync(process.env.TIMIFI_CONFIG!, JSON.stringify(demo))
  assert.deepEqual(load().accounts, {})
})
