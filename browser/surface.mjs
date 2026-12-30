// This runs only for agent-authorized pages. It never reads form field values.
export function inspect() {
  const visible = (e) => {
    const r = e.getBoundingClientRect(),
      s = getComputedStyle(e)
    return (
      r.width > 2 &&
      r.height > 2 &&
      s.visibility === 'visible' &&
      s.display !== 'none' &&
      s.opacity !== '0'
    )
  }
  const signIn =
    /pass(word|code)|\botp\b|one.time.code|verification.code|authenticator|رمز|گذرواژه|کد (تأیید|تایید|ورود|امنیتی)|captcha|two.factor|recovery.code|security.code|cvv|card.number|secret.key|api.key|access.token/i
  const sensitive = (e) =>
    signIn.test(
      ['type', 'autocomplete', 'placeholder', 'aria-label', 'name', 'id', 'title', 'src']
        .map((k) => e.getAttribute(k) || '')
        .join(' '),
    )
  if (
    [...document.querySelectorAll('input,iframe')].some(
      (e) => visible(e) && (e.type === 'password' || sensitive(e)),
    ) ||
    /\/(login|log-in|sign-in|signin|oauth|authorize|auth|verify|checkout|payment|captcha|mfa|sso|password)(\/|$)/i.test(
      location.pathname,
    )
  )
    return { private: true }
  const root = document.body
  if (!root) return { private: true }
  const text = [],
    controls = []
  let n = 0,
    count = 0
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let t = walk.nextNode(); t && n < 6500 && count++ < 6000; t = walk.nextNode()) {
    const p = t.parentElement
    if (
      !p ||
      p.closest(
        'input,textarea,select,script,noscript,style,template,[hidden],[contenteditable],[aria-hidden=true]',
      ) ||
      !visible(p)
    )
      continue
    const v = t.textContent.trim().replace(/\s+/g, ' ').slice(0, 600)
    if (!v) continue
    if (signIn.test(v) && /\d{4}|[a-z0-9_-]{12,}/i.test(v)) return { private: true }
    if (!signIn.test(v)) {
      text.push(v)
      n += v.length
    }
  }
  const clean = (v) =>
    v
      .replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
      .replace(/(https?:\/\/[^?\s#]+)[?#]\S*/gi, '$1')
      .replace(/[a-zA-Z0-9_\-]{34,}|\b\d{12,19}\b/g, '…')
  const selector =
    'a[href],button,[role="button"],[role="link"],[role="tab"],[role="menuitem"],[routerlink],[onclick],nav li,aside li,[role="navigation"] li,[class*="menu-item" i],[class*="menuitem" i],[class*="listitembutton" i],[tabindex="0"],input[type=search],input[type=text],input:not([type]),textarea'
  const nodes = document.querySelectorAll(selector)
  for (let i = 0; i < Math.min(nodes.length, 800) && controls.length < 72; i++) {
    const el = nodes[i]
    if (!visible(el) || el.disabled || el.getAttribute('aria-disabled') === 'true' || sensitive(el))
      continue
    if (
      !el.matches('button,a') &&
      el.querySelector('a[href],button,[role="button"],[role="menuitem"],[role="tab"],[role="link"]')
    )
      continue
    const edit = el.matches('input,textarea')
    if (edit && (!['search', 'text', 'textarea'].includes(el.type) || el.readOnly)) continue
    const label = clean(
      (
        el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') ||
        (!edit && el.innerText) ||
        el.title ||
        ''
      )
        .trim()
        .replace(/\s+/g, ' '),
    ).slice(0, 82)
    if (
      !label ||
      signIn.test(label) ||
      /log.?in|sign.?in|ورود|پرداخت|purchase|checkout|bank|خرید|فروش|برداشت|واریز|ثبت سفارش|حذف حساب|delete account|\b(?:sell|buy|trade|withdraw|transfer|submit order)\b/i.test(
        label,
      )
    )
      continue
    let link = ''
    if (el.matches('a')) {
      try {
        const target = new URL(el.href)
        if (
          target.origin !== location.origin ||
          target.protocol !== 'https:' ||
          target.username ||
          target.password
        )
          continue
        link = target.href
      } catch {
        continue
      }
    }
    const name = label.replace(/[\u200c\u200d\s]+/g, ' ').trim()
    const section =
      /^(?:(?:مشاهده|نمایش|گزارش|ترکیب|جزئیات) )?(?:سبد(?: سهام| دارایی| سرمایه گذاری)?|دارایی(?: ها| های من| من)?|پرتفوی|پرتفو|پورتفوی|پورتفو|سود و زیان|گزارش(?: ها)?|صورت حساب|داشبورد|گردش حساب|وضعیت دارایی|سرمایه گذاری|منو|portfolio|holdings|assets|positions|reports|dashboard|overview|menu)(?: من| لحظه ای| سپرده گذاری| سهام)?$/i.test(
        name,
      )
    // Auto-navigation is reserved for recognized view destinations on this origin.
    // Never authorize a form or an arbitrary scripted button by its text alone.
    let browse = false
    if (
      section &&
      !edit &&
      !el.closest('form,[contenteditable]') &&
      !el.hasAttribute('download') &&
      !el.hasAttribute('onclick') &&
      label.length < 82
    ) {
      if (link) {
        const u = new URL(link)
        const route = (u.pathname + '/' + u.hash.slice(1)).replace(/^\/+|\/+$/g, '')
        browse =
          !u.search &&
          route.length > 0 &&
          route
            .split('/')
            .filter(Boolean)
            .every((segment) =>
              /^(?:my|app|user|account|panel|home|main|reports?|investment|portfolio|assets?|stocks?|holdings|positions|dashboard|overview|balance|details|portfolio-summary|my-portfolio|profit-loss|client|wealth|basket|summary|securities|orders-history|portfolio-composition)$/i.test(
                segment,
              ),
            )
      } else {
        browse =
          el.matches(
            '[role="tab"],[role="menuitem"],[role="link"],nav li,aside li,[role="navigation"] li,nav button,aside button,nav [role="button"],aside [role="button"],[role="navigation"] [role="button"],[class*="menu-item" i],[class*="menuitem" i],[class*="listitembutton" i],[routerlink]',
          ) &&
          !el.hasAttribute('form') &&
          !el.hasAttribute('formaction')
      }
    }
    controls.push({ index: i, label, kind: edit ? 'fill' : 'click', link, browse })
  }
  return { selector, text: clean(text.join(' · ')).slice(0, 6600), controls }
}

export async function focusKind(page) {
  try {
    for (const frame of page.frames().slice(0, 6)) {
      if (new URL(frame.url()).origin !== new URL(page.url()).origin) continue
      const kind = await frame.evaluate(() => {
        if (!document.hasFocus()) return ''
        const el = document.activeElement
        if (!el) return ''
        if (
          el.matches(
            'input:not([type=checkbox],[type=radio],[type=submit],[type=file],[type=button]),textarea',
          ) ||
          el.isContentEditable
        )
          return 'keyboard'
        return ''
      })
      if (kind) return kind
    }
  } catch {}
  return ''
}
