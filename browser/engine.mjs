import { randomBytes } from 'node:crypto'
import { address } from './egress.mjs'
import { digest, cookieId, applies, valid, stored } from './vault.mjs'
import { inspect, focusField, canBrowse, readAddress } from './surface.mjs'
const nonce = () => randomBytes(16).toString('hex')
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const mobileUA = (browser) =>
  'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' +
  browser.version() +
  ' Mobile Safari/537.36'
const current = (s) => s.context.pages().at(-1)
const origin = (s) => {
  try {
    return address(current(s)?.url()).origin
  } catch {
    return ''
  }
}
const fail = (code) => {
  throw Error(code)
}
// Stable, opaque navigation identity. Never put URL tokens in the model or job.
function routeDigest(href) {
  const u = new URL(href)
  const params = [...u.searchParams]
    .filter(([key]) => !/^(_|ts|timestamp|nonce|token|session|sig|cache)/i.test(key))
    .sort()
  return digest(JSON.stringify([u.pathname, u.hash, params]))
}
function revision(s) {
  s.rev = nonce()
  s.controls = null
}
function take(s) {
  s.parents = []
  s.browsing = false
  s.room = ''
  s.allowed = ''
  s.grant = ''
  revision(s)
}
const handoff = (s) => {
  take(s)
  return { manual: true, origin: origin(s) }
}
const idle = 600000
const working = (tab) => !!tab.room && Date.now() - tab.at < 60000
function retention(s, q) {
  s.autoSave = q.remember === 'auto'
  s.days = q.days
  if (!s.autoSave) s.signed.clear()
}
// A page that stopped answering must not hold up the other chats.
const ask = (p, fn) =>
  Promise.race([p.evaluate(fn), pause(2500).then(() => Promise.reject(Error('loading')))])
const siteStorage = () => ({
  local: Object.entries(localStorage).map(([name, value]) => ({ name, value })),
  session: Object.entries(sessionStorage),
})
const cookieMap = (cookies) => new Map(cookies.filter(valid).map((c) => [cookieId(c), c]))
const belongs = (c, sites) => [...sites.keys()].some((site) => applies(c, new URL(site).hostname))
// For the account owner only. No text, field values, or cookies leave the tab.
function loginHint() {
  const visible = (e) => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
  if (
    [
      ...document.querySelectorAll('input[type="password"],input[autocomplete="one-time-code"]'),
    ].some(visible)
  )
    return 'login'
  const controls = document.querySelectorAll(
    'button,a,[role="button"],[role="menuitem"],nav li,aside li',
  )
  for (let i = 0; i < Math.min(controls.length, 300); i++) {
    const c = controls[i]
    if (
      visible(c) &&
      /^(?:log\s*out|sign\s*out|خروج(?: از حساب(?: کاربری)?)?)$/i.test(
        (c.getAttribute('aria-label') || c.innerText || '').trim(),
      )
    )
      return 'logout'
  }
  return 'unknown'
}
export class Engine {
  constructor(launch, vault) {
    this.launch = launch
    this.vault = vault
    this.tabs = new Map()
    this.pending = 0
    this.chain = Promise.resolve()
  }
  dispatch(q) {
    if (this.pending >= 12) return Promise.reject(Error('busy'))
    this.pending++
    const next = this.chain.then(() => this.handle(q))
    this.chain = next
      .catch(() => {})
      .finally(() => {
        this.pending--
      })
    return next
  }
  async checkpoint(s) {
    if (!s.cookies) return
    const current = cookieMap(await s.context.cookies())
    if (s.sites.size) this.vault.refreshCookies(s.owner, s.cookies, current, s.sites)
    s.cookies = current
    await this.keep(s).catch(() => {})
  }
  // A sign-in belongs to the account, like in any browser. The person typed a secret on this
  // tab and got past the form, or the page offers to sign out. A visited page alone is not kept.
  async keep(s, shared) {
    const p = current(s),
      host = origin(s)
    if (!p || !host) return
    const hint = await ask(p, loginHint)
    const storage = await ask(p, siteStorage)
    if (current(s) !== p || origin(s) !== host) return
    const now = stored(storage.local, storage.session)
    const before = s.storage
    s.storage = { host, value: now }
    if (s.sites.has(host) && before?.host === host && !s.forgotten.has(host))
      this.vault.refreshStorage(s.owner, host, s.sites.get(host), before.value, now)
    if (!s.session || !s.autoSave || hint === 'login') return
    const known = s.forgotten.has(host) || s.sites.has(host) || !!this.vault.find(s.owner, host)
    // Sites without a password field or a sign-out button still show a session of their own.
    const session =
      shared &&
      ([...s.cookies.values()].some((c) => c.httpOnly && applies(c, new URL(host).hostname)) ||
        now.session.size > 0 ||
        storage.local.some((v) => /token|auth|session|logged.?in/i.test(v.name)))
    if (!s.signed.size && (known || (hint !== 'logout' && !session))) return
    const state = await s.context.storageState()
    if (current(s) !== p || origin(s) !== host) return
    state.session = storage.session
    for (const site of new Set([...s.signed, host])) {
      // Credentials entered elsewhere cannot reauthorize this origin or
      // replace a newer saved session with the current tab's snapshot.
      if (!s.signed.has(site) && known) continue
      try {
        const session = site === host ? state.session : []
        s.sites.set(site, this.vault.put(s.owner, site, { ...state, session }, s.days))
        s.forgotten.delete(site)
      } catch {
        // A site without any sign-in data, or no more room. The tab itself keeps working.
      }
    }
    s.signed.clear()
    s.cookies = cookieMap(state.cookies)
  }
  async sync(owner, tabs) {
    for (const tab of tabs) await this.checkpoint(tab)
    const profile = this.vault.profile(owner)
    for (const tab of tabs) {
      // A sign-in may have been saved after this chat was opened. Keep
      // tombstones for forgotten origins so they never seed a new context.
      for (const [site, until] of profile.allowed) tab.sites.set(site, until)
      const changes = []
      for (const [id, c] of profile.cookies) {
        if (JSON.stringify(tab.cookies.get(id)) !== JSON.stringify(c)) changes.push(c)
      }
      for (const [id, c] of tab.cookies) {
        if (!profile.cookies.has(id) && belongs(c, profile.allowed))
          changes.push({ ...c, value: '', expires: 1 })
      }
      if (changes.length) {
        await tab.context.addCookies(changes)
        for (const c of changes) {
          if (valid(c)) tab.cookies.set(cookieId(c), c)
          else tab.cookies.delete(cookieId(c))
        }
      }
    }
    return profile
  }
  async drop(owner) {
    const s = this.tabs.get(owner)
    if (s) await this.checkpoint(s).catch(() => {})
    this.tabs.delete(owner)
    await s?.context.close().catch(() => {})
    if (!this.tabs.size && this.browser) {
      const b = this.browser
      this.browser = null
      await b.close().catch(() => {})
    }
  }
  async create(q, user, saved, profile) {
    const { owner, url, mobile = true, restore } = q
    const u = address(url)
    if (restore && !saved) fail('expired')
    if (this.tabs.size >= 2) {
      // Sign-ins are kept, so a page left behind in another chat can make room. The person is
      // in one place at a time, so their own page there counts as left behind at once.
      const left = [...this.tabs.values()]
        .filter(
          (tab) =>
            tab.owner === owner &&
            !working(tab) &&
            (Date.now() - tab.at > 20000 || (user && !tab.room && tab.session === q.session)),
        )
        .sort((a, b) => a.at - b.at)[0]
      if (!left) fail('busy')
      await this.drop(left.slot)
    }
    // Chromium enforces domain, path, SameSite and Secure on each request,
    // including redirects. Never copy a live page or its grant between chats.
    const storageState = {
      cookies: [...profile.cookies.values()],
      origins: saved?.state.origins || [],
    }
    const slot = this.tabs.has(owner) ? owner + ':' + nonce() : owner
    const viewport =
      (user && q.viewport) || (mobile ? { width: 412, height: 660 } : { width: 1080, height: 690 })
    const s = {
      id: nonce(),
      owner,
      slot,
      space: q.room,
      fieldId: '',
      document: nonce(),
      session: user ? q.session : '',
      room: '',
      allowed: '',
      at: Date.now(),
      mobile,
      originalMobile: mobile,
      days: q.days,
      autoSave: user && q.remember === 'auto',
      signed: new Set(),
      forgotten: new Set(),
      storage: saved && {
        host: u.origin,
        value: stored(saved.state.origins[0]?.localStorage || [], saved.session),
      },
      overrides: new WeakMap(),
      ...viewport,
    }
    try {
      this.browser ??= await this.launch()
      s.context = await this.browser.newContext({
        viewport,
        storageState,
        acceptDownloads: false,
        locale: 'fa-IR',
        isMobile: mobile,
        hasTouch: mobile,
        ...(mobile ? { userAgent: mobileUA(this.browser) } : {}),
        timezoneId: 'Asia/Tehran',
        serviceWorkers: 'block',
        permissions: [],
      })
      s.sites = new Map(profile.allowed)
      s.cookies = cookieMap(await s.context.cookies())
      this.tabs.set(slot, s)
      s.context.setDefaultTimeout(4300)
      s.context.setDefaultNavigationTimeout(14500)
      await s.context.route('**/*', (route) => {
        const req = route.request()
        try {
          const target = address(req.url())
          if (
            s.browsing &&
            (!['GET', 'HEAD', 'OPTIONS'].includes(req.method()) ||
              (req.isNavigationRequest() && !readAddress(target.href, s.allowed)))
          )
            return route.abort()
          if (req.resourceType() === 'media') return route.abort()
          if (
            req.isNavigationRequest() &&
            s.room &&
            target.origin !== s.allowed &&
            !req.frame().parentFrame()
          )
            return route.abort()
          return route.continue()
        } catch {
          return route.abort()
        }
      })
      s.context.on('page', (p) => {
        if (s.context.pages().length > 3) {
          void p.close().catch(() => {})
          return
        }
        revision(s)
        p.on('dialog', (d) => void d.dismiss().catch(() => {}))
        p.on('download', (d) => void d.cancel().catch(() => {}))
        p.on('framenavigated', (frame) => {
          if (frame === p.mainFrame()) {
            s.document = nonce()
            revision(s)
          }
        })
        p.on('close', () => revision(s))
      })
      const p = await s.context.newPage()
      const seed = saved?.session?.length
        ? await p.addInitScript(
            ({ host, entries }) => {
              if (window !== window.top || location.origin !== host) return
              for (const [key, value] of entries) sessionStorage.setItem(key, value)
            },
            { host: u.origin, entries: saved.session },
          )
        : undefined
      try {
        await p.goto(u.href, { waitUntil: 'domcontentloaded' })
      } finally {
        await seed?.dispose()
      }
      if (!origin(s)) fail('address')
      if (!user && origin(s) === u.origin) {
        s.allowed = u.origin
        s.grant = nonce()
        s.room = q.room
      }
      return s
    } catch (e) {
      await this.drop(slot)
      throw e
    }
  }
  info(s, q) {
    return {
      live: !!s,
      id: s?.id,
      rev: s?.rev,
      origin: s ? origin(s) : '',
      width: s?.width,
      height: s?.height,
      mobile: s?.mobile,
      shared: !!s?.room && s.room === q.room,
      other: !!s?.room && s.room !== q.room,
      locked: !!s?.session && s.session !== q.session,
      saved: this.vault.list(q.owner),
    }
  }
  // Adapt an existing tab in place on takeover. Never reload a form or replay a POST.
  async fit(s, p, q) {
    const mobile = q.mobile ?? s.mobile
    const { width, height } = q.viewport || s
    const changed = mobile !== s.mobile || width !== s.width || height !== s.height
    const resized = p.viewportSize()?.width !== width || p.viewportSize()?.height !== height
    if (resized) await p.setViewportSize({ width, height })
    let device = s.overrides.get(p)
    if (!device && mobile !== s.originalMobile) {
      const client = await s.context.newCDPSession(p)
      device = { client }
      s.overrides.set(p, device)
    }
    if (device && (resized || changed || device.mobile !== mobile)) {
      const { client } = device
      if (device.mobile !== mobile) {
        const userAgent = mobile
          ? mobileUA(this.browser)
          : (await client.send('Browser.getVersion')).userAgent
        await client.send('Emulation.setUserAgentOverride', { userAgent })
        await client.send('Emulation.setTouchEmulationEnabled', { enabled: mobile })
      }
      await client.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        mobile,
        deviceScaleFactor: 1,
        screenWidth: width,
        screenHeight: height,
      })
      device.mobile = mobile
    }
    if (changed || resized) {
      Object.assign(s, { width, height, mobile })
      revision(s)
    }
  }
  async capture(s, q) {
    const p = current(s)
    await this.fit(s, p, q)
    const rev = s.rev
    const host = origin(s)
    if (!host) fail('loading')
    const image = await p.screenshot({ type: 'jpeg', quality: 78, timeout: 4000 })
    const focus = await focusField(p)
    if (rev !== s.rev || p !== current(s) || origin(s) !== host) fail('loading')
    const fieldId = focus ? digest(s.document + JSON.stringify(focus)) : ''
    if (fieldId !== s.fieldId) {
      s.fieldId = fieldId
      revision(s)
    }
    const stamp = digest(image)
    return {
      ...this.info(s, q),
      stamp,
      image: stamp === q.seen ? undefined : image.toString('base64'),
      keyboard: focus ? 'keyboard' : '',
      field: focus
        ? { id: fieldId, label: focus.label, secret: focus.secret, kind: focus.kind }
        : undefined,
    }
  }
  async read(s, q) {
    if (!s.room) return handoff(s)
    if (s.room !== q.room) fail('other')
    if (origin(s) !== s.allowed) return handoff(s)
    const p = current(s),
      rev = s.rev
    const view = await p.evaluate(inspect)
    if (view.private || s.rev !== rev || current(s) !== p || origin(s) !== s.allowed)
      return handoff(s)
    s.controls = new Map()
    const controls = view.controls.map((item) => {
      const ref = nonce()
      const browse = canBrowse(item, s.allowed)
      s.controls.set(ref, { ...item, browse, href: p.url(), at: Date.now() })
      return {
        ref,
        kind: item.kind,
        label: item.label,
        browse,
        role: item.role,
        context: item.context || undefined,
        destination: item.link ? routeDigest(item.link) : undefined,
      }
    })
    const parent = s.parents?.at(-1)
    if (
      parent &&
      parent.child === p.url() &&
      parent.page === p &&
      readAddress(parent.href, s.allowed)
    ) {
      const ref = nonce()
      const label = 'بازگشت به صفحهٔ قبلی'
      s.controls.set(ref, {
        back: true,
        kind: 'click',
        label,
        href: p.url(),
        at: Date.now(),
        parent,
      })
      controls.push({
        ref,
        label,
        role: 'back',
        kind: 'click',
        browse: true,
        destination: routeDigest(parent.href),
      })
    }
    return {
      id: s.id,
      grant: s.grant,
      route: routeDigest(p.url()),
      origin: s.allowed,
      text: view.text,
      controls,
      login: await p.evaluate(loginHint).catch(() => 'unknown'),
    }
  }
  async handle(q) {
    const { owner, op, session } = q
    if (op === 'prune') {
      for (const [key, s] of this.tabs)
        if (Date.now() - s.at > idle || !current(s)) await this.drop(key)
        else await this.checkpoint(s).catch(() => {})
      this.vault.prune()
      return {}
    }
    if (!/^[a-f0-9]{64}$/.test(owner)) fail('owner')
    // A login belongs to an account. Live tabs, form inputs and grants never transfer.
    for (const [slot, tab] of this.tabs)
      if (!current(tab) || Date.now() - tab.at > idle) await this.drop(slot)
    const mine = [...this.tabs.values()]
      .filter((tab) => tab.owner === owner)
      .sort((a, b) => b.at - a.at)
    const opening = ['navigate', 'open', 'visit'].includes(op)
    const targetOrigin = opening ? address(q.url).origin : ''
    const profile =
      opening ||
      (mine.length > 1 &&
        !['info', 'sites', 'status', 'logout', 'forget', 'stop', 'frame'].includes(op))
        ? await this.sync(owner, mine)
        : null
    const saved = opening ? this.vault.find(owner, targetOrigin) : null
    // Other unsaved cookies stay in memory only while a manual browser is live.
    // They are never silently granted to an agent or written to the vault.
    if (opening && op !== 'visit') {
      for (const tab of mine) {
        // A second device running a newer client cannot promote a temporary
        // sign-in from a legacy client to a saved account session.
        if (q.remember === 'auto' && !tab.autoSave) continue
        for (const [key, c] of tab.cookies) {
          if (!belongs(c, tab.sites) && !belongs(c, profile.allowed) && !profile.cookies.has(key))
            profile.cookies.set(key, c)
        }
      }
    }
    const compatible = (tab) =>
      (!tab.session || tab.session === session || (op === 'visit' && tab.room === q.room)) &&
      (tab.room || tab.space) === q.room
    const elsewhere = (tab) => (tab.room || tab.space) !== q.room
    let s = q.id
      ? mine.find((tab) => tab.id === q.id)
      : mine.find((tab) => compatible(tab) && (!opening || origin(tab) === targetOrigin)) ||
        mine.find((tab) => tab.room === q.room) ||
        mine.find((tab) => tab.session === session) ||
        mine[0]
    if (op === 'logout') {
      for (const tab of mine) if (tab.session === session) await this.drop(tab.slot)
      return {}
    }
    if (op === 'forget') {
      const site = address(q.origin).origin
      this.vault.forget(owner, site)
      // An open tab may still be signed in. Only a new sign-in there is kept again.
      for (const tab of mine) {
        tab.forgotten.add(site)
        tab.signed.delete(site)
      }
      return this.info(s, q)
    }
    if (
      (saved &&
        (!s || !compatible(s) || origin(s) !== targetOrigin || (op === 'visit' && !s.room))) ||
      (opening &&
        s &&
        !compatible(s) &&
        (op === 'open' ||
          (op === 'visit' &&
            !mine.some((tab) => tab.room === q.room) &&
            (profile.allowed.size || elsewhere(s))) ||
          (op === 'navigate' && elsewhere(s) && (working(s) || s.session !== session))))
    )
      s = null
    // One browser for the whole account: the page that is open in another chat of this device
    // continues here. Only the assistant's current work keeps its page until the person takes it.
    if (op === 'info' && s && elsewhere(s) && (!s.session || s.session === session))
      return { ...this.info(s, q), shared: false, other: working(s) }
    if (
      op === 'info' &&
      s &&
      !compatible(s) &&
      (s.space !== q.room || this.vault.list(owner).length)
    )
      return this.info(null, q)
    if (
      op === 'visit' &&
      saved &&
      s?.room === q.room &&
      origin(s) === s.allowed &&
      (q.url === current(s).url() || new URL(q.url).href === targetOrigin + '/')
    )
      return this.read(s, q)
    if (op === 'status' && (!s || s.room !== q.room)) {
      const savedOrigins = this.vault.list(owner).map((v) => v.origin)
      if (savedOrigins.length) return { state: 'ready', savedOrigins }
      // A page in another chat never blocks this one.
      if (s && elsewhere(s)) return { state: 'ready' }
    }
    if (op === 'status')
      return !s
        ? { state: 'ready' }
        : s.room === q.room && s.allowed === origin(s)
          ? {
              state: 'connected',
              origin: s.allowed,
              login: await current(s)
                .evaluate(loginHint)
                .catch(() => 'unknown'),
            }
          : { state: s.room ? 'other' : 'manual' }
    if (op === 'info') return this.info(s, q)
    if (op === 'sites') {
      const details = this.info(s, q)
      const pages = []
      for (const p of s?.context.pages() || []) {
        let origin
        try {
          origin = address(p.url()).origin
        } catch {
          continue
        }
        const hint = details.locked ? 'unknown' : await p.evaluate(loginHint).catch(() => 'unknown')
        pages.push({ origin, hint, active: p === current(s) })
      }
      return { ...details, pages }
    }
    if (op === 'navigate') {
      if (!session) fail('locked')
      const target = address(q.url)
      if (!s) return this.info(await this.create(q, true, saved, profile), q)
      if (s.session && s.session !== session) fail('locked')
      const same =
        origin(s) === target.origin &&
        (target.href === current(s).url() || target.href === target.origin + '/')
      if (!same && s.context.pages().length >= 3) fail('tabs')
      take(s)
      s.session = session
      retention(s, q)
      s.space = q.room
      s.at = Date.now()
      if (same) await this.fit(s, current(s), q)
      if (!same) {
        const page = await s.context.newPage()
        try {
          await this.fit(s, page, q)
          await page.goto(target.href, { waitUntil: 'domcontentloaded' })
          if (current(s) !== page || !origin(s)) fail('loading')
        } catch (e) {
          await page.close().catch(() => {})
          throw e
        }
      }
      return this.info(s, q)
    }
    if (op === 'visit' || op === 'open') {
      if (s) fail('busy')
      s = await this.create(q, op === 'open', saved, profile)
      if (op === 'visit') return this.read(s, q)
      return this.info(s, q)
    }
    if (!s) fail('gone')
    if (op === 'read' || op === 'execute' || op === 'browse') {
      if (!s.room || s.room !== q.room) fail('other')
      if (op === 'read' && q.id && (q.id !== s.id || q.grant !== s.grant)) fail('stale')
      s.at = Date.now()
      if (op === 'read') return this.read(s, q)
      const item = s.controls?.get(q.ref),
        p = current(s),
        rev = s.rev
      if (
        !item ||
        q.id !== s.id ||
        Date.now() - item.at > 300000 ||
        p.url() !== item.href ||
        origin(s) !== s.allowed
      )
        fail('stale')
      s.controls = null
      const view = await p.evaluate(inspect)
      if (view.private) return handoff(s)
      if (item.back) {
        const prev = s.parents?.at(-1)
        if (
          op !== 'browse' ||
          !prev ||
          prev !== item.parent ||
          prev.page !== p ||
          prev.child !== p.url() ||
          !readAddress(prev.href, s.allowed) ||
          s.rev !== rev
        )
          fail('stale')
        s.browsing = true
        await p.goto(prev.href, { waitUntil: 'domcontentloaded' })
        s.parents.pop()
        await pause(650)
        return { ...(await this.read(s, q)), completed: { kind: item.kind, label: item.label } }
      }
      const target = view.controls.find((v) => v.index === item.index)
      if (
        !target ||
        target.kind !== item.kind ||
        target.label !== item.label ||
        target.context !== item.context ||
        target.role !== item.role ||
        (op === 'browse' &&
          (!canBrowse(target, s.allowed) || !item.browse || item.kind !== 'click')) ||
        target.link !== item.link ||
        p.url() !== item.href ||
        current(s) !== p ||
        rev !== s.rev
      )
        fail('stale')
      const dynamic = item.index >= 800
      const handle = await p.evaluateHandle(
        ({ selector, index }) => document.querySelectorAll(selector)[index],
        {
          selector: dynamic ? view.cards : view.selector,
          index: dynamic ? item.index - 800 : item.index,
        },
      )
      const el = handle.asElement()
      if (!el) fail('stale')
      if (s.rev !== rev || origin(s) !== s.allowed) fail('stale')
      s.browsing = op === 'browse'
      if (s.browsing && item.link) await p.goto(item.link, { waitUntil: 'domcontentloaded' })
      else if (item.kind === 'click') await el.click()
      else if (typeof q.value === 'string' && q.value.length <= 500) await el.fill(q.value)
      else fail('stale')
      await handle.dispose()
      await pause(s.browsing ? 750 : 550)
      if (
        s.browsing &&
        current(s) === p &&
        origin(s) === s.allowed &&
        item.href !== p.url() &&
        readAddress(item.href, s.allowed)
      ) {
        s.parents = [...(s.parents || []), { page: p, href: item.href, child: p.url() }].slice(-10)
      }
      return { ...(await this.read(s, q)), completed: { kind: item.kind, label: item.label } }
    }
    if (!session || q.id !== s.id) fail('gone')
    if (op === 'stop') {
      await this.drop(s.slot)
      return this.info(null, q)
    }
    if (s.session && s.session !== session) fail('locked')
    if (op !== 'frame') s.at = Date.now()
    if (op === 'claim') {
      take(s)
      s.session = session
      retention(s, q)
      s.space = q.room
      return this.info(s, q)
    }
    if (op === 'share' && !s.room && !s.session) s.session = session
    if (s.room || s.session !== session) fail('locked')
    if (op === 'frame') return this.capture(s, q)
    const p = current(s)
    if (!origin(s) || q.rev !== s.rev) fail('stale')
    if (op === 'share') {
      const host = origin(s)
      if ((await p.evaluate(inspect)).private) fail('private')
      retention(s, q)
      if (q.remember === true) {
        const state = await s.context.storageState()
        state.session = await p
          .evaluate(() =>
            Object.keys(sessionStorage)
              .filter(
                (k) =>
                  /token|auth|session|logged.?in/i.test(k) &&
                  !/password|passcode|passwd|otp|secret|credit.card|draft/i.test(k),
              )
              .map((k) => [k, sessionStorage.getItem(k)]),
          )
          .catch(() => [])
        if (q.rev !== s.rev || origin(s) !== host) fail('stale')
        const until = this.vault.put(owner, host, state, q.days)
        s.sites.set(host, until)
        s.forgotten.delete(host)
        s.cookies = cookieMap(state.cookies)
      } else if (s.autoSave) await this.keep(s, true).catch(() => {})
      if (q.rev !== s.rev || origin(s) !== host) fail('stale')
      revision(s)
      s.space = q.room
      s.room = q.room
      s.allowed = host
      s.grant = nonce()
      return { ...this.info(s, q), grant: s.grant }
    }
    if (op === 'tap') {
      if (q.x < 0 || q.y < 0 || q.x >= s.width || q.y >= s.height) fail('stale')
      await p.mouse.click(q.x, q.y)
    } else if (op === 'scroll') {
      await p.mouse.move(s.width / 2, s.height / 2)
      await p.mouse.wheel(0, q.dy)
    } else if (op === 'key') {
      if (!['Tab', 'Enter', 'Backspace'].includes(q.key)) fail('stale')
      await p.keyboard.press(q.key)
    } else if (op === 'text') {
      const focus = await focusField(p)
      if (
        !focus ||
        digest(s.document + JSON.stringify(focus)) !== s.fieldId ||
        q.rev !== s.rev ||
        current(s) !== p
      )
        fail('stale')
      const site = origin(s)
      await p.keyboard.insertText(q.value)
      if (focus.secret && s.autoSave && site) s.signed.add(site)
    } else if (op === 'back') {
      if (s.context.pages().length > 1) await p.close()
      else await p.goBack({ waitUntil: 'domcontentloaded' })
    } else if (op === 'reload') await p.reload({ waitUntil: 'domcontentloaded' })
    else fail('unknown')
    await pause(op === 'scroll' ? 65 : 160)
    return this.capture(s, q)
  }
}
