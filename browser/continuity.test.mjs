import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Engine } from './engine.mjs'
import { Vault, stored } from './vault.mjs'
import { launch, relay } from './service.mjs'
const chrome = (name, fn) => test(name, { skip: process.env.TIMIFI_CHROME_TEST !== '1' }, fn)
const owner = 'a'.repeat(64),
  A = 'https://example.org',
  B = 'https://example.net'
async function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'review-'))
  const proxy = await relay()
  const v = new Vault(dir, randomBytes(32))
  const engine = new Engine(async () => {
    const browser = await launch(proxy)
    const make = browser.newContext.bind(browser)
    browser.newContext = async (opts) => {
      const ctx = await make(opts),
        route = ctx.route.bind(ctx)
      ctx.route = async (...args) => {
        await route(...args)
        await route('https://**/*', (r) =>
          r.fulfill({
            contentType: 'text/html',
            body: r.request().url().startsWith(B)
              ? '<input id="pwd" type="password"/>'
              : '<button>Log out</button><p>Home</p>',
          }),
        )
      }
      return ctx
    }
    return browser
  }, v)
  t.after(async () => {
    for (const k of [...engine.tabs.keys()]) await engine.drop(k)
    proxy.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const run = (op, extra = {}) =>
    engine.dispatch({
      owner,
      session: 'device',
      room: 'first',
      url: A + '/',
      op,
      ...extra,
    })
  const tab = (id) => [...engine.tabs.values()].find((x) => x.id === id)
  const page = (id) => tab(id).context.pages().at(-1)
  return { v, run, tab, page }
}
chrome('forget A, type on B and go back without any new login to A', async (t) => {
  const { v, run, page } = await setup(t)
  const { id } = await run('open', { remember: 'auto', days: 7 })
  await page(id).evaluate(() => (document.cookie = 'sid=demo;path=/;secure'))
  await run('prune')
  assert.ok(v.find(owner, A))
  await run('forget', { origin: A })
  assert.equal(v.find(owner, A), null)
  await run('navigate', { url: B + '/', remember: 'auto', days: 7 })
  await page(id).locator('#pwd').focus()
  const f = await run('frame', { id })
  assert.ok(f.field.secret)
  const x = await run('text', { id, rev: f.rev, value: 'fixture' })
  await run('back', { id, rev: x.rev })
  assert.equal(page(id).url(), A + '/')
  await run('prune')
  assert.equal(!!v.find(owner, A), false, 'Forgotten A was saved again')
})
chrome('renewal in a second chat survives an unrelated theme change in the first', async (t) => {
  const { v, run, page } = await setup(t)
  v.put(
    owner,
    A,
    {
      cookies: [],
      origins: [{ origin: A, localStorage: [{ name: 'authToken', value: 'old' }] }],
    },
    7,
  )
  const a = await run('open', { remember: 'auto', days: 7 })
  const b = await run('open', { room: 'second', remember: 'auto', days: 7 })
  const token = () =>
    v.find(owner, A).state.origins[0].localStorage.find((x) => x.name === 'authToken')?.value
  await page(b.id).evaluate(() => localStorage.setItem('authToken', 'new'))
  await run('prune')
  assert.equal(token(), 'new')
  await page(a.id).evaluate(() => localStorage.setItem('theme', 'dark'))
  await run('prune')
  assert.equal(token(), 'new')
  assert.ok(
    v
      .find(owner, A)
      .state.origins[0].localStorage.some((x) => x.name === 'theme' && x.value === 'dark'),
  )
  await page(a.id).evaluate(() => localStorage.removeItem('authToken'))
  await run('prune')
  assert.equal(token(), 'new')
})
chrome('third room does not silently close an assistant page marked as working', async (t) => {
  const { run, tab } = await setup(t)
  const first = await run('open')
  const grant = await run('share', {
    id: first.id,
    rev: first.rev,
    remember: false,
    days: 7,
  })
  await run('open', { room: 'second', session: 'second-device', url: B + '/' })
  tab(first.id).at -= 25000
  assert.ok((await run('info', { room: 'third' })).other)
  await assert.rejects(run('visit', { room: 'third', session: undefined }), /busy/)
  assert.ok(tab(first.id), 'Active first page evicted')
  assert.match((await run('read', { id: first.id, grant: grant.grant })).text, /Home/)
})
chrome('old client declines saving a login', async (t) => {
  const { v, run, page } = await setup(t)
  const { id, rev } = await run('open')
  await page(id).evaluate(() => (document.cookie = 'sid=demo;path=/;secure'))
  await run('prune')
  assert.equal(v.find(owner, A), null)
  await run('share', { id, rev, remember: false })
  const other = await run('open', { room: 'second', session: 'new', remember: 'auto', days: 1 })
  assert.equal(await page(other.id).evaluate(() => document.cookie), '')
  await run('stop', { room: 'second', session: 'new', id: other.id })
  await run('stop', { id })
  assert.equal(!!v.find(owner, A), false, 'Login persisted despite remember=false')
})

test('session storage merges independent edits without undoing renewal or logout', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'continuity-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const vault = new Vault(dir, randomBytes(32))
  const session = [
    ['auth', 'first'],
    ['sessionToken', 'old'],
  ]
  const until = vault.put(owner, A, { cookies: [], origins: [], session }, 1)
  const original = stored([], session)
  const renewed = stored([], [['auth', 'second']])
  vault.refreshStorage(owner, A, until, original, renewed)
  vault.refreshStorage(
    owner,
    A,
    until,
    original,
    stored(
      [],
      [
        ['auth', 'stale'],
        ['sessionToken', 'other'],
        ['authDraft', 'ignored'],
      ],
    ),
  )
  vault.refreshStorage(owner, A, until - 1, renewed, original)
  assert.deepEqual(vault.find(owner, A).session, [['auth', 'second']])
  assert.equal(vault.find(owner, A).until, until)
  vault.refreshStorage(owner, A, until, renewed, stored([], []))
  vault.refreshStorage(owner, A, until, renewed, original)
  assert.equal(vault.find(owner, A), null)
})
