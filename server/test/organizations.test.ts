import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
const scratch = mkdtempSync(join(tmpdir(), 'timifi-organizations-'))
for (const k of ['DATABASE_URL', 'TIMIFI_DB', 'TIMIFI_ENV', 'NODE_ENV']) delete process.env[k]
process.env.TIMIFI_DATA = scratch
process.env.TIMIFI_CONFIG = join(scratch, 'settings.json')
const { load, save, context, settings } = await import('../config.ts')
const { api, pairCode } = await import('../api.ts')
const { step } = await import('../worker.ts')
const { serveExamples } = await import('../examples.ts')
const { init, closeDb } = await import('../db.ts')
const logo =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

test('one server gives two organizations their own look, tools, rules and data', async (t) => {
  const examples = serveExamples(0)
  await once(examples, 'listening')
  const cfg = load()
  for (const s of Object.values(cfg.servers))
    s.url = s.url.replace(':4392', ':' + (examples.address() as AddressInfo).port)
  cfg.accounts.guard = { ...cfg.accounts.demo_facility, role: 'viewer' }
  cfg.organizations.clinic.logo = logo
  save(cfg)
  await init()
  const app = api()
  t.after(async () => {
    examples.close()
    await app.close()
    await closeDb()
  })
  const post = (url: string, payload: object, token = '') =>
    app.inject({
      method: 'POST',
      url: '/v1/' + url,
      payload,
      headers: { authorization: 'Bearer ' + token },
    })
  const get = async (url: string, token: string) =>
    (await app.inject({ url: '/v1/' + url, headers: { authorization: 'Bearer ' + token } })).json()
  const enter = async (name: string) => (await post('pair', await pairCode(name))).json()
  const clinic = await enter('demo'),
    facility = await enter('demo_facility'),
    guard = await enter('guard')
  assert.equal(clinic.me.brand.name, 'درمانگاه مهر')
  assert.equal(clinic.me.brand.logo, logo)
  assert.equal(facility.me.brand.color, '#8A4B17')
  assert.notEqual(clinic.me.scope, facility.me.scope)
  assert.deepEqual(
    facility.me.shortcuts.map((s: any) => s.id),
    ['requests', 'costs'],
  )
  assert.ok(!JSON.stringify([clinic.me, facility.me]).includes('127.0.0.1'))

  const room = randomUUID()
  async function job(token: string, input: object) {
    const id = randomUUID()
    const sent = await post('jobs', { id, room, input }, token)
    assert.equal(sent.statusCode, 200, sent.body)
    assert.ok(await step())
    return get('jobs/' + id, token)
  }
  const list = () => job(facility.token, { kind: 'shortcut', key: 'requests' })
  const first = await list()
  const block = first.output.blocks[0]
  assert.deepEqual(block.items[0].details, ['ساختمان ب', 'اولویت فوری'])
  assert.equal(block.action.fields[0].kind, 'choice')

  // A shortcut, an action, a conversation and a tool of one organization do not exist for the other.
  for (const input of [
    { kind: 'shortcut', key: 'requests' },
    { kind: 'action', key: 'requests', item: 'B-204', values: { technician: 'برق' } },
  ])
    assert.equal(
      (await post('jobs', { id: randomUUID(), room, input }, clinic.token)).statusCode,
      403,
    )
  assert.equal((await get('jobs/' + first.id, clinic.token)).id, undefined)
  assert.deepEqual(await get('jobs', clinic.token), [])
  assert.deepEqual(context('demo').allowed, ['sample_clinic'])
  // Sharing a profile by mistake still does not share the connection.
  const mixed = structuredClone(cfg)
  mixed.profiles.clinic.servers.push('sample_facility')
  save(mixed)
  assert.deepEqual(context('demo').allowed, ['sample_clinic'])
  save(cfg)

  // A reader sees the list without its action, and cannot send the action either.
  const read = await job(guard.token, { kind: 'shortcut', key: 'requests' })
  assert.equal(read.output.blocks[0].action, undefined)
  const act = (values: object, item = 'B-204') => ({
    kind: 'action',
    key: 'requests',
    item,
    values,
  })
  assert.equal(
    (await post('jobs', { id: randomUUID(), room, input: act({ technician: 'برق' }) }, guard.token))
      .statusCode,
    403,
  )
  assert.match((await job(facility.token, act({ technician: 'نجار' }))).output.text, /تکنسین/)
  assert.match((await job(facility.token, act({}, 'Z-1'))).output.text, /در دسترس نیست/)
  const review = await job(facility.token, act({ technician: 'تأسیسات' }))
  assert.equal(review.status, 'review')
  assert.deepEqual(review.output.blocks[0].rows, [
    ['سازمان', 'خدمات ساختمان آسمان'],
    ['سپردن کار', 'نشتی آب سرویس طبقهٔ دوم · B-204'],
    ['تکنسین', 'تأسیسات'],
  ])
  assert.equal((await list()).output.blocks[0].items[0].left, 1, 'nothing happens before approval')
  await post('jobs/' + review.id + '/decision', { approve: true, version: 1 }, facility.token)
  await step()
  assert.equal((await get('jobs/' + review.id, facility.token)).output.blocks[0].type, 'receipt')
  const after = (await list()).output.blocks[0].items[0]
  assert.equal(after.left, 0)
  assert.equal(after.details.at(-1), 'سپرده شد')

  // People change what their organization opened, and nothing else.
  assert.deepEqual(clinic.me.settings.allowed, ['fontSize', 'tone', 'replyStyle'])
  assert.equal(clinic.me.settings.values.tone, 'formal')
  assert.deepEqual(facility.me.settings.allowed, [])
  assert.equal(facility.me.settings.values.replyStyle, 'concise')
  const change = (token: string, patch: object, revision = 0) =>
    post('preferences', { revision, patch }, token)
  assert.equal((await change(facility.token, { fontSize: 'large' })).statusCode, 403)
  assert.equal((await change(clinic.token, { language: 'en' })).statusCode, 403)
  assert.equal((await change(clinic.token, { assistantName: 'x' })).statusCode, 400)
  assert.equal((await change(clinic.token, { tone: 'loud' })).statusCode, 400)
  const saved = (await change(clinic.token, { tone: 'friendly', fontSize: 'large' })).json()
  assert.equal(saved.revision, 1)
  assert.equal(saved.values.fontSize, 'large')
  assert.equal(saved.own, undefined)
  assert.equal((await change(clinic.token, { tone: 'formal' })).statusCode, 409)
  // Closing an option returns to the choice of the organization, and hides no conversation.
  const before = context('demo').generation
  cfg.organizations.clinic.personalize = ['fontSize']
  cfg.organizations.clinic.color = '#145A46'
  save(cfg)
  const now = await get('me', clinic.token)
  assert.equal(now.settings.values.tone, 'formal')
  assert.equal(now.settings.values.fontSize, 'large')
  assert.equal(now.brand.color, '#145A46')
  assert.equal(context('demo').generation, before)
})

test('unsafe or incomplete organization settings are refused', () => {
  const base = JSON.parse(readFileSync('settings.example.json', 'utf8'))
  const refuse = (edit: (c: any) => void) => {
    const c = structuredClone(base)
    edit(c)
    assert.equal(settings.safeParse(c).success, false)
  }
  assert.equal(settings.safeParse(base).success, true)
  refuse((c) => (c.organizations.clinic.color = '#F2E08A'))
  refuse((c) => (c.organizations.clinic.logo = 'https://example.com/logo.png'))
  refuse((c) => c.organizations.clinic.personalize.push('instruction'))
  refuse((c) => (c.accounts.demo.organization = 'unknown'))
  refuse((c) => (c.servers.sample_clinic.tools.slots.mode = 'confirm'))
  refuse((c) => (c.servers.sample_clinic.tools.book.mode = 'read'))
  refuse((c) => (c.profiles.clinic.shortcuts[0].run.server = 'sample_facility'))
})

test('settings of the first release open in the new form', () => {
  const old = JSON.parse(readFileSync('test/legacy-settings.json', 'utf8'))
  old.models.engine = { baseUrl: 'https://model.example/v1', model: 'm' }
  old.profiles.demo_profile.chat = 'engine'
  old.servers.sample.url = 'http://127.0.0.1:4555/mcp'
  writeFileSync(process.env.TIMIFI_CONFIG!, JSON.stringify(old))
  const now = load()
  assert.equal(now.accounts.demo.name, 'نمونهٔ قدیمی')
  assert.equal(now.accounts.demo.organization, 'first')
  assert.equal(now.organizations.second.name, 'سازمان دوم')
  assert.deepEqual(now.organizations.second.personalize, [])
  assert.equal(now.profiles.demo_profile.chat, 'engine')
  assert.equal(now.servers.sample_clinic.url, 'http://127.0.0.1:4555/mcp/clinic')
  assert.deepEqual(now.profiles.demo_profile.servers, ['sample_clinic', 'desk'])
  const ctx = context('demo')
  assert.deepEqual(
    ctx.me.shortcuts.map((s) => s.id + ':' + s.icon),
    ['slots:calendar', 'visits:chart', 'followups:people', 'desk:people'],
  )
  assert.ok(ctx.caps.includes('book'))
  assert.deepEqual(context('second').caps, ['inventory', 'sales'])
  save(old)
  const stored = readFileSync(process.env.TIMIFI_CONFIG!, 'utf8')
  assert.ok(!/"(shop|store|sample)"/.test(stored))
  assert.deepEqual(load(), now)
})

test('upgrading ordinary shortcut icons preserves historical job identities', async () => {
  const { hash } = await import('../db.ts')
  const old = JSON.parse(readFileSync('test/legacy-settings.json', 'utf8'))
  delete old.accounts.demo
  delete old.profiles.demo_profile
  old.servers = {}
  for (const icon of ['stock', 'clients', 'sales', 'report', 'bag']) {
    old.profiles.plain.shortcuts = [
      { id: 'desk', icon, title: 'Desk', prompt: 'Desk', capability: 'inventory' },
    ]
    writeFileSync(process.env.TIMIFI_CONFIG!, JSON.stringify(old))
    const before = hash(
      JSON.stringify([
        old.accounts.second,
        old.profiles.plain,
        ['inventory', 'sales'],
        null,
        null,
        [],
      ]),
    )
    assert.equal(context('second').generation, before)
    save(old)
    assert.equal(context('second').generation, before)
  }
})
