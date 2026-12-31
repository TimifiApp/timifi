import { randomBytes } from 'node:crypto'
import { address } from './egress.mjs'
import { digest } from './vault.mjs'
import { inspect, focusKind, canBrowse, readAddress } from './surface.mjs'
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
// For the account owner only. No text, field values, or cookies leave the tab.
function loginHint() {
  const visible = (e) => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
  if (
    [...document.querySelectorAll('input[type="password"],input[autocomplete="one-time-code"]')].some(
      visible,
    )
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
  async drop(owner) {
    const s = this.tabs.get(owner)
    this.tabs.delete(owner)
    await s?.context.close().catch(() => {})
    if (!this.tabs.size && this.browser) {
      const b = this.browser
      this.browser = null
      await b.close().catch(() => {})
    }
  }
  async create(q, user) {
    const { owner, url, mobile = true, restore } = q
    const u = address(url)
    if (this.tabs.size >= 2) fail('busy')
    const storageState = user && restore ? this.vault.get(owner, digest(u.origin)).state : undefined
    const viewport =
      (user && q.viewport) || (mobile ? { width: 412, height: 660 } : { width: 1080, height: 690 })
    const s = {
      id: nonce(),
      session: user ? q.session : '',
      room: '',
      allowed: '',
      at: Date.now(),
      mobile,
      originalMobile: mobile,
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
      this.tabs.set(owner, s)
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
          if (frame === p.mainFrame()) revision(s)
        })
        p.on('close', () => revision(s))
      })
      const p = await s.context.newPage()
      await p.goto(u.href, { waitUntil: 'domcontentloaded' })
      if (!origin(s)) fail('address')
      if (!user && origin(s) === u.origin) {
        s.allowed = u.origin
        s.grant = nonce()
        s.room = q.room
      }
      return s
    } catch (e) {
      await this.drop(owner)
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
    const keyboard = await focusKind(p)
    if (rev !== s.rev || p !== current(s) || origin(s) !== host) fail('loading')
    const stamp = digest(image)
    return {
      ...this.info(s, q),
      stamp,
      image: stamp === q.seen ? undefined : image.toString('base64'),
      keyboard,
    }
  }
  async read(s, q) {
    if (!s.room) return handoff(s)
    if (s.room !== q.room) fail('other')
    if (origin(s) !== s.allowed) return handoff(s)
    const p = current(s),
      rev = s.rev
    const view = await p.evaluate(inspect)
    if (view.private || s.rev !== rev || current(s) !== p || origin(s) !== s.allowed) return handoff(s)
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
      for (const [key, s] of this.tabs) if (Date.now() - s.at > idle || !current(s)) await this.drop(key)
      this.vault.prune()
      return {}
    }
    if (!/^[a-f0-9]{64}$/.test(owner)) fail('owner')
    let s = this.tabs.get(owner)
    if (s && (!current(s) || Date.now() - s.at > idle)) {
      await this.drop(owner)
      s = null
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
    if (op === 'logout') {
      if (s && s.session === session) await this.drop(owner)
      return {}
    }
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
    if (op === 'forget') {
      this.vault.forget(owner, address(q.origin).origin)
      return this.info(s, q)
    }
    if (op === 'navigate') {
      if (!session) fail('locked')
      const target = address(q.url)
      if (!s) return this.info(await this.create(q, true), q)
      if (s.session && s.session !== session) fail('locked')
      const same =
        origin(s) === target.origin &&
        (target.href === current(s).url() || target.href === target.origin + '/')
      if (!same && s.context.pages().length >= 3) fail('tabs')
      take(s)
      s.session = session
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
      s = await this.create(q, op === 'open')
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
      const target = view.controls.find((v) => v.index === item.index)
      if (
        !target ||
        target.kind !== item.kind ||
        target.label !== item.label ||
        target.context !== item.context ||
        target.role !== item.role ||
        (op === 'browse' && (!canBrowse(target, s.allowed) || !item.browse || item.kind !== 'click')) ||
        target.link !== item.link ||
        p.url() !== item.href ||
        current(s) !== p ||
        rev !== s.rev
      )
        fail('stale')
      const el = await p.locator(view.selector).nth(item.index).elementHandle({ timeout: 1500 })
      if (s.rev !== rev || origin(s) !== s.allowed) fail('stale')
      s.browsing = op === 'browse'
      if (s.browsing && item.link) await p.goto(item.link, { waitUntil: 'domcontentloaded' })
      else if (item.kind === 'click') await el.click()
      else if (typeof q.value === 'string' && q.value.length <= 500) await el.fill(q.value)
      else fail('stale')
      await pause(s.browsing ? 750 : 550)
      return { ...(await this.read(s, q)), completed: { kind: item.kind, label: item.label } }
    }
    if (!session || q.id !== s.id) fail('gone')
    if (op === 'stop') {
      await this.drop(owner)
      return this.info(null, q)
    }
    if (s.session && s.session !== session) fail('locked')
    if (op !== 'frame') s.at = Date.now()
    if (op === 'claim') {
      take(s)
      s.session = session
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
      if (q.remember) {
        const state = await s.context.storageState()
        if (q.rev !== s.rev || origin(s) !== host) fail('stale')
        this.vault.put(owner, host, state, q.days)
      }
      if (q.rev !== s.rev || origin(s) !== host) fail('stale')
      revision(s)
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
      if (!(await focusKind(p)) || q.rev !== s.rev || current(s) !== p) fail('stale')
      await p.keyboard.insertText(q.value)
    } else if (op === 'back') {
      if (s.context.pages().length > 1) await p.close()
      else await p.goBack({ waitUntil: 'domcontentloaded' })
    } else if (op === 'reload') await p.reload({ waitUntil: 'domcontentloaded' })
    else fail('unknown')
    await pause(op === 'scroll' ? 65 : 160)
    return this.capture(s, q)
  }
}
