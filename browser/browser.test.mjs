import { readAddress, canBrowse } from './surface.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { address, destination } from './egress.mjs'
import { Vault, digest } from './vault.mjs'
import { Engine } from './engine.mjs'
import { launch, relay } from './service.mjs'
const owner = 'a'.repeat(64),
  session = 'b'.repeat(64),
  url = 'https://example.org'
function vault(t) {
  const dir = mkdtempSync(join(tmpdir(), 'timifi-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return new Vault(dir, randomBytes(32))
}
test('only HTTPS public DNS pinned to non-local IPv4', async () => {
  for (const s of [
    'http://example.org',
    'https://127.1',
    'https://[::1]',
    'https://a.local',
    'https://api.timifi.ir',
    'https://user@a.org',
    'https://a.org:8443',
    'file:///etc/hosts',
  ])
    assert.throws(() => address(s))
  const local = () => ({ eth: [{ address: '93.184.216.34' }] })
  for (const ip of [
    '10.0.0.1',
    '169.254.169.254',
    '127.0.0.1',
    '100.64.0.1',
    '192.168.0.1',
    '224.1.2.3',
    '172.16.0.1',
    '::1',
    '0.0.0.0',
    '93.184.216.34',
  ]) {
    await assert.rejects(
      destination('example.org:443', async () => [{ address: '1.1.1.1' }, { address: ip }], local),
    )
  }
  assert.equal(
    await destination('example.org:443', async () => [{ address: '1.1.1.1' }], local),
    '1.1.1.1',
  )
})
test('only supported opt-in retention periods can be stored', (t) => {
  const v = vault(t)
  const state = { cookies: [{ domain: 'example.org', value: 'demo' }], origins: [] }
  for (const days of [1, 7, 30]) {
    const start = Date.now()
    v.put(owner, url, state, days)
    const expiry = v.get(owner, digest(url)).until
    assert.ok(expiry >= start + days * 86400000 && expiry <= Date.now() + days * 86400000)
  }
  assert.throws(() => v.put(owner, url, state, 120))
})
test('first-party state isolated, encrypted, authenticated and removable', (t) => {
  const v = vault(t)
  v.put(owner, url, {
    cookies: [
      { domain: 'example.org', value: 'private-session-value' },
      { domain: 'different.com', value: 'x' },
    ],
    origins: [],
  })
  const f = v.name(owner, url),
    data = readFileSync(f)
  assert.equal(data.includes('private-session-value'), false)
  assert.equal(v.list('other').length, 0)
  assert.equal(v.get(owner, digest(url)).state.cookies.length, 1)
  data[30] ^= 1
  writeFileSync(f, data)
  assert.throws(() => v.get(owner, digest(url)))
  v.forget(owner, url)
  assert.equal(v.list(owner).length, 0)
})
test('account sign-ins do not renew implicitly or cross origins', (t) => {
  const v = vault(t)
  const now = Date.now()
  t.mock.method(Date, 'now', () => now)
  v.put(owner, url, {
    cookies: [],
    origins: [],
    session: [
      ['sessionToken', 'x'],
      ['userDraft', 'ignore'],
      ['authPassword', 'ignore'],
    ],
  })
  assert.equal(v.find('other', url), null)
  assert.equal(v.find(owner, 'https://my.example.org'), null)
  assert.deepEqual(v.find(owner, url).session, [['sessionToken', 'x']])
  Date.now.mock.mockImplementation(() => now + 7 * 86400000)
  assert.equal(v.find(owner, url), null)
})
test('account cookies retain path, partition and expiry without renewing or reviving a forgotten login', (t) => {
  const v = vault(t)
  const cookie = {
    domain: '.example.org',
    path: '/',
    name: 'session',
    value: 'initial',
    expires: -1,
  }
  v.put(owner, url, {
    cookies: [
      cookie,
      { ...cookie, path: '/a' },
      { ...cookie, partitionKey: 'https://example.org' },
      { ...cookie, path: '/old', expires: 1 },
    ],
    origins: [],
  })
  const { cookies, allowed } = v.profile(owner)
  assert.equal(cookies.size, 3)
  const id = [...cookies.keys()][0]
  const change = (value) => new Map(cookies).set(id, { ...cookie, value })
  v.refreshCookies(owner, cookies, change('new'), allowed)
  v.refreshCookies(owner, cookies, change('stale'), allowed)
  assert.equal(v.profile(owner).cookies.get(id).value, 'new')
  assert.equal(v.find(owner, url).until, allowed.get(url))
  assert.equal(v.profile('another').cookies.size, 0)
  v.refreshCookies(owner, change('new'), new Map(), allowed)
  assert.equal(v.profile(owner).cookies.size, 0)
  v.forget(owner, url)
  v.refreshCookies(owner, new Map(), cookies, allowed)
  assert.equal(v.find(owner, url), null)
})

test('navigation policy is independent of site, language and subject', () => {
  const origin = 'https://example.org'
  for (const path of [
    '/museum/collections/288?lang=de',
    '/راهنما/فصل-اول',
    '/events#/schedule?tab=week',
    '/topics/planting?page=7',
    '/people?q=Ali',
  ]) {
    assert.ok(readAddress(origin + path, origin), path)
  }
  for (const path of [
    '/notes/%64elete/7',
    '/x/confirm',
    '/x?cmd=submit',
    '/collections#/%D8%AD%D8%B0%D9%81',
    '/go?url=https://other.example.org',
    '/records?token=secret',
    '/x/%2564elete',
    '/forgot/password',
    '/x/export.zip',
  ]) {
    assert.equal(readAddress(origin + path, origin), false, path)
  }
  assert.equal(readAddress('https://other.example.org/news', origin), false)
  const entry = { kind: 'click', role: 'tab', label: 'Δρομολόγια' }
  assert.equal(canBrowse(entry, origin), true)
  assert.equal(canBrowse({ ...entry, role: 'button' }, origin), false)
  assert.equal(canBrowse({ ...entry, signals: 'deleteItem' }, origin), false)
  assert.equal(canBrowse({ ...entry, restricted: true }, origin), false)
})
test(
  'sandboxed Chrome: synthetic sign-in, handoff, approval, isolation, expiry and restore',
  { skip: process.env.TIMIFI_CHROME_TEST !== '1' },
  async (t) => {
    const proxy = await relay()
    const v = vault(t)
    const engine = new Engine(async () => {
      const b = await launch(proxy)
      const make = b.newContext.bind(b)
      b.newContext = async (params) => {
        const c = await make(params)
        const route = c.route.bind(c)
        c.route = async (...args) => {
          await route(...args)
          for (const host of ['www.example.com', 'my.example.org']) {
            await route('https://' + host + '/**', (r) =>
              r.fulfill({
                contentType: 'text/html',
                body: host === 'www.example.com' ? '<p>Old tab</p>' : '<input type="password">',
              }),
            )
          }
          await route(url + '/**', (r) =>
            r.fulfill({
              contentType: 'text/html',
              body:
                '<meta name="viewport" content="width=device-width"><style>input,button{width:200px;height:60px}</style>' +
                '<body><script>function home(){document.body.innerHTML=\' <p>Ready</p><button onclick="this.innerText=&quot;Done&quot;">Check</button> <input placeholder="Search">\'};' +
                'if(document.cookie.includes("sample=ok"))home();else document.body.innerHTML=\'<input type="password" aria-label="Access code" id="code" onkeydown="if(event.key===&quot;Enter&quot; && this.value.length===6){document.cookie=&quot;sample=ok;secure&quot;;home()}">\'</script>',
            }),
          )
        }
        return c
      }
      return b
    }, v)
    t.after(async () => {
      await engine.drop(owner)
      proxy.close()
    })
    const run = (op, extra = {}) =>
      engine.dispatch({ op, owner, url, session, room: 'one', ...extra })
    const initial = await run('visit')
    assert.equal(initial.manual, true)
    const { id, rev } = await run('claim', { id: (await run('info')).id })
    await assert.rejects(run('frame', { id, session: 'x' }), /locked/)
    await assert.rejects(run('share', { id, rev, remember: true }), /private/)
    await assert.rejects(run('read'), /other/)
    await assert.rejects(run('text', { id, rev: 'old', value: 'sample' }), /stale/)
    const view = await run('tap', { id, rev, x: 50, y: 35 })
    assert.equal(view.keyboard, 'keyboard')
    assert.equal(view.field.secret, true)
    assert.equal(view.field.label, 'Access code')
    const typed = await run('text', { id, rev: view.rev, value: 'sample' })
    await run('key', { id, rev: typed.rev, key: 'Enter' })
    const captured = await run('frame', { id })
    assert.ok(captured.image)
    assert.ok(!(await run('frame', { id, seen: captured.stamp })).image)
    await engine.tabs
      .get(owner)
      .context.pages()[0]
      .evaluate(() => {
        sessionStorage.setItem('accessToken', 'fixture')
        sessionStorage.setItem('draft', 'ignore')
      })
    const info = await run('share', { id, rev: captured.rev, remember: true })
    assert.equal(info.saved.length, 1)
    await assert.rejects(run('frame', { id }), /locked/)
    await assert.rejects(run('read', { room: 'two' }), /other/)
    assert.match((await run('visit', { session: undefined })).text, /Ready/)
    assert.equal(engine.tabs.size, 1)
    const other = { room: 'two', session: 'x' }
    const clone = await run('navigate', { ...other, mobile: false })
    assert.notEqual(clone.id, id)
    const twin = [...engine.tabs.values()].find((t) => t.id === clone.id).context.pages()[0]
    assert.deepEqual(
      await twin.evaluate(() => [
        document.body.innerText.includes('Ready'),
        sessionStorage.getItem('accessToken'),
        sessionStorage.getItem('draft'),
      ]),
      [true, 'fixture', null],
    )
    await twin.setContent(
      '<label for="q">City</label><input id="q"><input aria-label="Secret" type="password">',
    )
    await twin.locator('#q').focus()
    const f = await run('frame', { ...other, id: clone.id })
    assert.equal(f.field.label, 'City')
    assert.equal(f.field.secret, false)
    await twin.locator('[type=password]').focus()
    await assert.rejects(
      run('text', { ...other, id: clone.id, rev: f.rev, value: 'sample' }),
      /stale/,
    )
    await run('stop', { ...other, id: clone.id })
    const page = await run('read')
    assert.ok(!page.image)
    assert.ok(!JSON.stringify(page).includes('sample'))
    const ref = page.controls.find((x) => x.label === 'Check').ref
    const changed = await run('execute', { id, ref })
    assert.match(changed.text, /Done/)
    await assert.rejects(run('execute', { id, ref }), /stale/)
    const field = changed.controls.find((x) => x.kind === 'fill')
    await run('execute', { id, ref: field.ref, value: 'hello' })
    await run('stop', { id })
    assert.equal(engine.browser, null)
    const fromChat = await run('visit', { room: 'three' })
    assert.match(fromChat.text, /Ready/)
    await run('stop', { id: fromChat.id, room: 'three' })
    const next = await run('open', { restore: true, mobile: false })
    const restored = engine.tabs.get(owner).context.pages()[0]
    for (const [mobile, width] of [
      [true, 390],
      [false, 1204],
    ]) {
      const frame = await run('frame', { id: next.id, mobile, viewport: { width, height: 740 } })
      assert.equal(frame.mobile, mobile)
      assert.equal(frame.width, width)
      assert.deepEqual(
        await restored.evaluate(() => [
          innerWidth,
          navigator.maxTouchPoints > 0,
          /Mobile/.test(navigator.userAgent),
        ]),
        [width, mobile, mobile],
      )
    }
    await assert.rejects(run('share', { id: next.id, rev: next.rev }), /stale/)
    await run('share', { id: next.id, rev: (await run('info')).rev })
    assert.match((await run('read')).text, /Ready/)
    await restored.setContent(`<nav>
     <button>خروج از حساب</button>
     <a href="/portfolio">سبد سهام</a>
     <a href="/portfolio?page=2">صفحه بعدی</a>
     <a href="/portfolio?submit=1">صفحه بعد</a>
     <a href="/my-funds">صندوق‌های من</a>
     <a href="/funds/confirm">مشاهده صندوق‌ها</a>
     <a href="/trade/submit">دارایی</a>
     <form><button>پرتفو</button></form>
     <span role="tab" id="section">ترکیب پرتفوی</span>
     </nav>
     <button role="tab" aria-controls="trends">روند بازده</button>
     <div role="tabpanel" id="trends"></div>
     <button role="tab" aria-controls="trends">تأیید</button>
     <button type="button" id="funds">مشاهده صندوق‌ها</button>
     <form><button>مشاهده صندوق‌ها</button></form>
     <button onclick="void 0">مشاهده صندوق‌ها</button>
     <button>خرید صندوق‌ها</button>
     <section id="summary"></section>
     <script>document.querySelector('#funds').addEventListener('click',()=>document.querySelector('#summary').textContent='Fund report 301')
     document.querySelector('#section').addEventListener('click',()=>document.querySelector('#summary').textContent='Portfolio report 405')</script>`)
    assert.equal((await run('status')).login, 'logout')
    assert.equal((await run('status', { room: 'other' })).login, undefined)
    const firstShare = await run('read')
    assert.match(firstShare.grant, /^[a-f0-9]{32}$/)
    assert.match(firstShare.route, /^[a-f0-9]{64}$/)
    await run('claim', { id: next.id })
    await run('share', { id: next.id, rev: (await run('info')).rev })
    await assert.rejects(run('read', { id: next.id, grant: firstShare.grant }), /stale/)
    const account = await run('read')
    assert.notEqual(firstShare.grant, account.grant)
    assert.equal(
      account.controls.find((c) => c.label === 'خرید صندوق‌ها'),
      undefined,
    )
    assert.deepEqual(
      account.controls.filter((x) => x.browse).map((x) => x.label),
      ['سبد سهام', 'صفحه بعدی', 'صندوق‌های من', 'ترکیب پرتفوی', 'روند بازده', 'مشاهده صندوق‌ها'],
    )
    await assert.rejects(
      run('browse', { id: next.id, ref: account.controls.find((x) => x.label === 'دارایی').ref }),
      /stale/,
    )
    const fundRef = (await run('read')).controls.find(
      (x) => x.browse && x.label === 'مشاهده صندوق‌ها',
    ).ref
    const fund = await run('browse', { id: next.id, ref: fundRef })
    assert.match(fund.text, /Fund report 301/)
    const report = await run('read', { id: next.id, grant: account.grant })
    const pick = report.controls.find((x) => x.label === 'ترکیب پرتفوی').ref
    await assert.rejects(run('browse', { room: 'other', id: next.id, ref: pick }), /other/)
    const section = await run('browse', { id: next.id, ref: pick })
    assert.match(section.text, /Portfolio report 405/)
    await assert.rejects(run('browse', { id: next.id, ref: pick }), /stale/)
    const link = section.controls.find((x) => x.label === 'سبد سهام')
    await run('browse', { id: next.id, ref: link.ref })
    assert.equal(new URL(restored.url()).pathname, '/portfolio')
    await restored.setContent(`<article><h3>Rain</h3><a href="/collections/weather?id=123">Details</a></article>
      <article><h3>Sun</h3><a href="/collections/weather?id=456">Details</a></article>
      <details><summary>Opening hours</summary><p>Friday 07:30</p></details>
      <form><button>Show all</button></form><a data-method="post" href="/topics">Topics</a>
      <a href="/collections/%64elete/9">More</a>`)
    const library = await run('read')
    const entries = library.controls.filter((x) => x.browse && x.role !== 'back')
    assert.deepEqual(
      entries.map((e) => e.role),
      ['link', 'link', 'expand'],
    )
    assert.deepEqual(
      entries.slice(0, 2).map((e) => e.context),
      ['Rain', 'Sun'],
    )
    assert.notEqual(entries[0].destination, entries[1].destination)
    const hours = await run('browse', { id: next.id, ref: entries[2].ref })
    assert.match(hours.text, /Friday/)
    await run('browse', { id: next.id, ref: hours.controls.find((c) => c.context === 'Sun').ref })
    assert.equal(restored.url(), url + '/collections/weather?id=456')
    const detail = await run('read')
    const back = detail.controls.find((c) => c.role === 'back')
    assert.ok(back?.browse)
    const listing = await run('browse', { id: next.id, ref: back.ref })
    assert.equal(restored.url(), url + '/portfolio')
    assert.match(listing.text, /Ready/)
    await restored.setContent(
      '<main><div class="tile" style="cursor:pointer"><h3>عیار</h3><div>۳۴۵</div></div><article><h3>Sunrise</h3><span>Trail</span></article><div style="cursor:pointer">Unknown</div><div style="cursor:pointer"><h3>Delete item</h3></div></main>',
    )
    await restored.evaluate(() => {
      document.querySelector('article').onclick = () =>
        (document.querySelector('article span').textContent = 'Alpine route')
      document
        .querySelector('.tile')
        .addEventListener(
          'click',
          () => (document.querySelector('.tile div').textContent = 'جزئیات'),
        )
    })
    const cards = await run('read')
    assert.equal(cards.controls.find((c) => c.label === 'Unknown')?.browse, false)
    assert.equal(cards.controls.find((c) => c.label === 'Delete item')?.browse, false)
    const firstCard = cards.controls.find((c) => c.label === 'عیار')
    assert.ok(firstCard?.browse)
    const more = await run('browse', { id: next.id, ref: firstCard.ref })
    assert.match(more.text, /جزئیات/)
    const secondCard = more.controls.find((c) => c.label === 'Sunrise')
    assert.match((await run('browse', { id: next.id, ref: secondCard.ref })).text, /Alpine route/)
    await run('forget', { origin: url })
    await run('stop', { id: next.id })
    const previous = await run('open', { url: 'https://www.example.com/' })
    await run('share', { id: previous.id, rev: previous.rev })
    await assert.rejects(
      run('navigate', { url: 'https://my.example.org/', session: 'invalid' }),
      /locked/,
    )
    const requested = await run('navigate', { url: 'https://my.example.org/' })
    assert.equal(requested.origin, 'https://my.example.org')
    assert.equal(requested.shared, false)
    assert.deepEqual(
      (await run('sites')).pages.map((p) => p.hint),
      ['unknown', 'login'],
    )
    assert.equal((await run('sites', { session: 'invalid' })).pages[1].hint, 'unknown')
    await assert.rejects(run('read'), /other/)
    assert.equal((await run('frame', { id: requested.id })).origin, requested.origin)
    const oldTab = await run('back', { id: requested.id, rev: requested.rev })
    assert.equal(oldTab.origin, 'https://www.example.com')
    await assert.rejects(run('read'), /other/)
    engine.tabs.get(owner).at -= 610000
    await run('prune')
    assert.equal((await run('info')).live, false)
    assert.equal(engine.browser, null)
  },
)

test(
  'Chrome shares current cookies across account chats while isolating pages, secrets and other users',
  { skip: process.env.TIMIFI_CHROME_TEST !== '1' },
  async (t) => {
    const proxy = await relay()
    const v = vault(t)
    const engine = new Engine(async () => {
      const b = await launch(proxy)
      const make = b.newContext.bind(b)
      b.newContext = async (options) => {
        const c = await make(options)
        const route = c.route.bind(c)
        c.route = async (...args) => {
          await route(...args)
          await route('https://**/*', (r) =>
            r.fulfill({ contentType: 'text/html', body: '<body>Test page</body>' }),
          )
        }
        return c
      }
      return b
    }, v)
    t.after(async () => {
      for (const slot of [...engine.tabs.keys()]) await engine.drop(slot)
      proxy.close()
    })
    const run = (op, extra = {}) =>
      engine.dispatch({ owner, session, room: 'first', url, op, ...extra })
    const tab = (id) => [...engine.tabs.values()].find((x) => x.id === id).context
    const get = async (id, at = url) => (await tab(id).cookies(at)).map((c) => c.value).sort()
    const first = await run('open')
    const cookie = {
      name: 'sid',
      domain: 'example.org',
      path: '/',
      secure: true,
      httpOnly: true,
      value: 'initial',
    }
    await tab(first.id).addCookies([
      cookie,
      { ...cookie, name: 'group', domain: '.example.org', value: 'common' },
    ])
    const shared = await run('share', { id: first.id, rev: first.rev, remember: true, days: 7 })
    const second = { room: 'second', session: 'desktop', url: 'https://my.example.org/' }
    await tab(first.id).addCookies([{ ...cookie, value: 'rotated' }])
    const other = await run('open', second)
    assert.notEqual(other.id, first.id)
    assert.deepEqual(await get(other.id, second.url), ['common'])
    assert.deepEqual(await get(other.id), ['common', 'rotated'])
    assert.deepEqual(await get(other.id, 'https://example.net/'), [])
    assert.ok(!JSON.stringify(other).includes('rotated'))
    await assert.rejects(run('read', { ...second, id: first.id, grant: shared.grant }), /other/)
    await tab(other.id).addCookies([{ ...cookie, value: 'latest' }])
    await run('read', { id: first.id, grant: shared.grant })
    assert.deepEqual(await get(first.id), ['common', 'latest'])
    await run('stop', { ...second, id: other.id })
    const foreign = { owner: 'b'.repeat(64), session: 'other' }
    const separate = await run('open', foreign)
    assert.deepEqual(await get(separate.id), [])
    await run('stop', { ...foreign, id: separate.id })
    await run('stop', { id: first.id })
    const again = await run('open', { room: 'third', restore: true })
    assert.deepEqual(await get(again.id), ['common', 'latest'])
    await tab(again.id).clearCookies()
    await run('stop', { room: 'third', id: again.id })
    assert.equal(v.profile(owner).cookies.size, 0)
    const manual = await run('open')
    await tab(manual.id).addCookies([{ ...cookie, value: 'in-memory' }])
    const temp = await run('open', second)
    assert.deepEqual(await get(temp.id), ['in-memory'])
    assert.equal(v.profile(owner).cookies.size, 0)
    await run('stop', { ...second, id: temp.id })
    await run('stop', { id: manual.id })
    const fresh = await run('open')
    assert.deepEqual(await get(fresh.id), [])
  },
)

test(
  'Chrome keeps a sign-in for every chat of the account without a separate save step',
  { skip: process.env.TIMIFI_CHROME_TEST !== '1' },
  async (t) => {
    const proxy = await relay()
    const v = vault(t)
    const app = 'https://app.example.net',
      login = 'https://login.example.org'
    // Sign-in on one site, the result on another, like a common identity provider.
    const serve = (r) => {
      const u = new URL(r.request().url())
      const html = (body) => r.fulfill({ contentType: 'text/html; charset=utf-8', body })
      if (u.origin === login)
        return html(`<title>Login</title><input id="u" autocomplete="username"><input id="p" type="password">
          <button onclick="document.cookie='idp=1; path=/; secure';location='${app}/done'">Go</button>`)
      if (u.pathname === '/done')
        return html(
          `<script>document.cookie='sid=1; path=/; secure';localStorage.setItem('authToken','first');location='/'</script>`,
        )
      return html(`<body><script>
        document.body.textContent = document.cookie.includes('sid=1') && localStorage.getItem('authToken')
          ? 'Welcome ' + localStorage.getItem('authToken') : 'Signed out'</script></body>`)
    }
    const engine = new Engine(async () => {
      const b = await launch(proxy)
      const make = b.newContext.bind(b)
      b.newContext = async (options) => {
        const c = await make(options)
        const route = c.route.bind(c)
        c.route = async (...args) => {
          await route(...args)
          await route('https://**/*', serve)
        }
        return c
      }
      return b
    }, v)
    t.after(async () => {
      for (const slot of [...engine.tabs.keys()]) await engine.drop(slot)
      proxy.close()
    })
    const run = (op, extra = {}) =>
      engine.dispatch({
        owner,
        session,
        room: 'first',
        url: app + '/',
        op,
        ...(op === 'open' ? { remember: 'auto', days: 7 } : {}),
        ...extra,
      })
    const page = (id) =>
      [...engine.tabs.values()]
        .find((x) => x.id === id)
        .context.pages()
        .at(-1)
    const says = async (id, text) => assert.equal(await page(id).locator('body').innerText(), text)

    // Looking at a sign-in form, or leaving it, stores nothing.
    let tab = await run('open', { url: login + '/' })
    await run('stop', { id: tab.id })
    assert.deepEqual(v.list(owner), [])

    tab = await run('open', { url: login + '/' })
    await page(tab.id).locator('#p').focus()
    const frame = await run('frame', { id: tab.id })
    assert.equal(frame.field.secret, true)
    await run('text', { id: tab.id, rev: frame.rev, value: 'demo' })
    await page(tab.id).getByText('Go').click()
    await page(tab.id).waitForURL(app + '/')
    await says(tab.id, 'Welcome first')
    await run('stop', { id: tab.id })
    assert.deepEqual(
      v
        .list(owner)
        .map((x) => x.origin)
        .sort(),
      [app, login],
    )

    // A new chat by hand, and another where the assistant opens the site.
    tab = await run('open', { room: 'second' })
    await says(tab.id, 'Welcome first')
    // The site renews its token while this chat uses it.
    await page(tab.id).evaluate(() => localStorage.setItem('authToken', 'renewed'))
    const until = v.find(owner, app).until
    const read = await run('visit', { room: 'third', session: '' })
    assert.match(read.text, /Welcome renewed/)
    assert.equal(v.find(owner, app).until, until)
    // A third chat does not find the browser full because of chats left behind.
    for (const s of engine.tabs.values()) s.at -= 60000
    const next = await run('open', { room: 'fourth', session: 'phone' })
    await says(next.id, 'Welcome renewed')

    // Another account sees nothing, and a forgotten sign-in does not come back by itself.
    assert.deepEqual(v.list('b'.repeat(64)), [])
    await run('forget', { origin: app, room: 'fourth', session: 'phone' })
    await run('prune')
    assert.equal(v.find(owner, app), null)
  },
)

test(
  'Chrome lets every chat use the open browser without ending it in the first chat',
  { skip: process.env.TIMIFI_CHROME_TEST !== '1' },
  async (t) => {
    const proxy = await relay()
    const engine = new Engine(async () => {
      const b = await launch(proxy)
      const make = b.newContext.bind(b)
      b.newContext = async (options) => {
        const c = await make(options)
        const route = c.route.bind(c)
        c.route = async (...args) => {
          await route(...args)
          await route('https://**/*', (r) =>
            r.fulfill({
              contentType: 'text/html',
              body: '<body><p>Ready</p><input id="q"></body>',
            }),
          )
        }
        return c
      }
      return b
    }, vault(t))
    t.after(async () => {
      for (const slot of [...engine.tabs.keys()]) await engine.drop(slot)
      proxy.close()
    })
    const run = (op, extra = {}) =>
      engine.dispatch({ owner, session, room: 'first', url: url + '/', op, ...extra })
    const page = (id) =>
      [...engine.tabs.values()]
        .find((x) => x.id === id)
        .context.pages()
        .at(-1)

    // The same live page, with what was typed, continues in the second chat.
    const first = await run('open')
    await page(first.id).locator('#q').fill('half written')
    let there = await run('info', { room: 'second' })
    assert.deepEqual(
      [there.live, there.id, there.other, there.shared, there.locked],
      [true, first.id, false, false, false],
    )
    there = await run('claim', { room: 'second', id: there.id })
    assert.equal(await page(there.id).locator('#q').inputValue(), 'half written')
    const shared = await run('share', { room: 'second', id: there.id, rev: there.rev })
    assert.match((await run('read', { room: 'second' })).text, /Ready/)
    // The first chat has no access until the person takes the page back there.
    await assert.rejects(run('read'), /other/)

    // While the assistant works on it, a third chat is told so and can still open its own site.
    assert.equal((await run('info', { room: 'third' })).other, true)
    assert.equal((await run('status', { room: 'third', session: '' })).state, 'ready')
    const own = await run('navigate', { room: 'third', url: 'https://www.example.com/' })
    assert.notEqual(own.id, first.id)
    assert.match((await run('read', { room: 'second', grant: shared.grant })).text, /Ready/)
    // The assistant of a fourth chat, with nothing saved, is not refused either.
    for (const s of engine.tabs.values()) if (s.id === own.id) s.at -= 30000
    assert.match((await run('visit', { room: 'fourth', session: '' })).text, /Ready/)
    assert.match((await run('read', { room: 'second', grant: shared.grant })).text, /Ready/)

    // After the work is done the page opens anywhere, but never on another account or device.
    for (const s of engine.tabs.values()) s.at -= 61000
    const back = await run('info')
    assert.equal(back.live, true)
    assert.equal(back.other, false)
    assert.equal((await run('info', { owner: 'c'.repeat(64) })).live, false)
    const taken = await run('claim', { id: first.id })
    await assert.rejects(run('read', { room: 'second', grant: shared.grant }), /other/)
    assert.equal(taken.live, true)
    await assert.rejects(run('claim', { id: first.id, session: 'x' }), /locked/)
  },
)
