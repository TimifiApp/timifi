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
    'a[href],button,[role="button"],input[type=search],input[type=text],input:not([type]),textarea'
  const nodes = document.querySelectorAll(selector)
  for (let i = 0; i < Math.min(nodes.length, 800) && controls.length < 38; i++) {
    const el = nodes[i]
    if (!visible(el) || el.disabled || el.getAttribute('aria-disabled') === 'true' || sensitive(el))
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
      /log.?in|sign.?in|ورود|پرداخت|purchase|checkout|bank|خرید|حذف حساب|delete account/i.test(label)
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
    controls.push({ index: i, label, kind: edit ? 'fill' : 'click', link })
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
