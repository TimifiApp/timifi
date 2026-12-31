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
    'a[href],details > summary,button,[role="button"],[role="link"],[role="tab"],[role="menuitem"],[routerlink],[onclick],nav li,aside li,[role="navigation"] li,[class*="menu-item" i],[class*="menuitem" i],[class*="listitembutton" i],[tabindex="0"],input[type=search],input[type=text],input:not([type]),textarea'
  // Some component libraries expose a clickable row only through a pointer
  // cursor or a JS listener. A cursor alone never authorizes a write.
  const cards = 'article,li,tr,section,div,span,[role=row],[role=listitem],[role=option]'
  const native = document.querySelectorAll(selector)
  const extra = document.querySelectorAll(cards)
  const candidates = []
  for (let i = 0; i < Math.min(native.length, 800); i++) candidates.push({ el: native[i], i })
  for (let j = 0; j < Math.min(extra.length, 4000); j++) {
    const el = extra[j]
    if (el.closest(selector) || el.closest('form,[contenteditable],[inert],[aria-hidden=true]'))
      continue
    const pointer =
      getComputedStyle(el).cursor === 'pointer' &&
      getComputedStyle(el.parentElement).cursor !== 'pointer'
    if (!pointer && typeof el.onclick !== 'function') continue
    if (el.querySelector(selector + ',select,iframe,input,video,audio')) continue
    candidates.push({ el, i: j + 800, dynamic: true })
  }
  let regular = 0
  for (const { el, i, dynamic } of candidates) {
    if (controls.length >= 120) break
    if (!dynamic && regular >= 80) continue
    if (!visible(el) || el.disabled || el.getAttribute('aria-disabled') === 'true' || sensitive(el))
      continue
    if (
      !el.matches('button,a') &&
      el.querySelector(
        'a[href],button,[role="button"],[role="menuitem"],[role="tab"],[role="link"]',
      )
    )
      continue
    const edit = el.matches('input,textarea')
    if (edit && (!['search', 'text', 'textarea'].includes(el.type) || el.readOnly)) continue
    const titleNode = el.querySelector('h1,h2,h3,h4,h5,h6,[role=heading],th,[role=rowheader]')
    const headingText = titleNode && visible(titleNode) ? titleNode.innerText?.trim() : ''
    const summary = dynamic && (headingText || el.innerText?.trim().split(/\n/)[0])
    const label = clean(
      (
        el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') ||
        summary ||
        (!edit && el.innerText) ||
        el.querySelector('img[alt]')?.getAttribute('alt') ||
        el.querySelector('svg title')?.textContent ||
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
    if (el.matches('a[href]')) {
      try {
        const target = new URL(el.href)
        if (
          target.origin !== location.origin ||
          target.protocol !== 'https:' ||
          target.username ||
          target.password
        )
          continue
        if (el.getAttribute('href') !== '#') link = target.href
      } catch {
        continue
      }
    }
    // Describe the control rather than inferring a task from a site's vocabulary.
    // The host re-evaluates this evidence immediately before each interaction.
    const panel = document.getElementById(el.getAttribute('aria-controls') || '')
    const disclosure =
      el.matches('details:not([open]) > summary') ||
      (el.getAttribute('aria-expanded') === 'false' && (panel || el.hasAttribute('aria-haspopup')))
    const collection =
      dynamic &&
      (headingText ||
        el.matches('article,li,tr,[role=row],[role=listitem]') ||
        (el.children.length >= 2 &&
          [...el.parentElement.children].some(
            (sib) =>
              sib !== el &&
              sib.tagName === el.tagName &&
              sib.className === el.className &&
              getComputedStyle(sib).cursor === 'pointer',
          )))
    const role = collection
      ? 'item'
      : edit
        ? 'field'
        : link
          ? 'link'
          : el.matches('[role=tab]')
            ? 'tab'
            : disclosure
              ? 'expand'
              : el.matches('[role=link],[routerlink]')
                ? 'linkControl'
                : el.closest(
                      'nav,[role=navigation],[role=menu],[role=menubar],[role=menuitem],[class*="menu-item" i],[class*="menuitem" i]',
                    )
                  ? 'navigation'
                  : el.matches('button,[role=button]')
                    ? 'button'
                    : 'control'
    const restricted =
      !!el.closest(
        'form,[contenteditable],[download],[onclick],[onsubmit],[onmousedown],[form],[formaction],[data-method],[data-turbo-method],[data-confirm],[data-remote],[hx-post],[hx-put],[hx-delete],[role=switch],[role=checkbox],[role=radio],[aria-pressed],[aria-checked]',
      ) ||
      el.matches(
        '[type=submit],[type=reset],[aria-disabled=true],[aria-selected=true],[aria-current=page]',
      ) ||
      !!panel?.closest('form,[contenteditable]') ||
      label.length >= 82
    const signals =
      ['title', 'name', 'id', 'aria-label', 'data-action', 'routerlink', 'rel']
        .map((k) => el.getAttribute(k) || '')
        .join(' ') +
      ' ' +
      (edit ? '' : el.innerText || '')
    // Identify repeated "details" controls by their nearest visible heading or row.
    const group = el.closest('article,li,tr,[role=row],[role=listitem],[role=region],section')
    const heading = group?.querySelector('h1,h2,h3,h4,h5,h6,[role=heading],th,[role=rowheader],td')
    const context =
      heading &&
      visible(heading) &&
      !heading.contains(el) &&
      !heading.closest('form,[aria-hidden=true],[contenteditable]') &&
      !heading.querySelector('input,textarea,select,[contenteditable]') &&
      !signIn.test(heading.innerText || '')
        ? clean((heading.innerText || '').trim().replace(/\s+/g, ' ')).slice(0, 90)
        : ''
    if (!dynamic) regular++
    controls.push({
      index: i,
      label,
      kind: edit ? 'fill' : 'click',
      link,
      role,
      context,
      restricted,
      signals: signals.slice(0, 400),
    })
  }
  return { selector, cards, text: clean(text.join(' · ')).slice(0, 6600), controls }
}

// Host-side policy. Page text never grants permission to edit a form, cross
// origins or bypass an unsafe destination. Unknown actions require review.
function words(raw) {
  return raw
    .normalize('NFKC')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\s_./:#?=&-]+/g, ' ')
    .trim()
    .toLowerCase()
}
function hasEffect(raw) {
  const text = words(raw)
  return (
    /\b(?:add|accept|activate|authorize|approve|buy|cancel|checkout|claim|clear|confirm|connect|create|delete|destroy|disable|download|edit|enable|execute|invite|login|logout|log out|pay|payment|placeorder|place order|purchase|publish|register|remove|reset|revoke|save|sell|send|share|sign in|sign out|signin|signout|submit|subscribe|trade|transfer|unsubscribe|update|upload|verify|withdraw)\b/i.test(
      text,
    ) ||
    /(?:^| )(?:ثبت|تأیید|تایید|لغو|حذف|اعمال|خروج|ورود|پرداخت|خرید|فروش|انتقال|برداشت|واریز|ویرایش|تغییر|ارسال|ذخیره|دانلود|بارگذاری|افزودن|اشتراک|قبول|پذیرش|انصراف|امضا|صدور|ابطال|عضویت|اجرای?|رزرو|ایجاد|تسویه)(?: |$)/.test(
      text,
    )
  )
}
export function readAddress(href, origin) {
  try {
    const u = new URL(href)
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.origin !== origin ||
      u.href.length > 2000
    )
      return false
    const path = decodeURIComponent(u.pathname + '/' + u.hash.slice(1))
    if (
      /%[a-f\d]{2}|[\\\x00-\x1f]|:\/\/|(?:^|\/)(?:sso|oauth|auth|mfa|otp|callback|captcha|redirect|password)(?:\/|$)|\.(?:pdf|zip|exe|apk|dmg|csv|xlsx?|docx?)($|\/)/i.test(
        path,
      ) ||
      hasEffect(path)
    )
      return false
    // Support pagination, tabs, listing filters and onsite search links. A
    // signed URL, an action parameter or an opaque redirect requires review.
    const params = [u.searchParams, new URLSearchParams(u.hash.split('?')[1] || '')]
    return params.every((p) =>
      [...p].every(
        ([k, v]) =>
          /^(?:page|p|pg|offset|start|limit|size|pageSize|q|query|search|sort|direction|order|lang|locale|view|tab|id|category|filter|section|date|year|month|from|to|type|tag|group|index)$/i.test(
            k,
          ) &&
          /^[\p{L}\p{N} _.,:+-]{0,100}$/u.test(v) &&
          !/[0-9A-Za-z_-]{34,}/.test(v) &&
          !hasEffect(v),
      ),
    )
  } catch {
    return false
  }
}
export function canBrowse(control, origin) {
  const { kind, restricted, role, label, signals = '', link } = control
  if (kind !== 'click' || restricted || hasEffect(label + ' ' + signals)) return false
  if (link) return readAddress(link, origin)
  if (['tab', 'expand', 'navigation', 'linkControl', 'item'].includes(role)) return true
  // A button outside a navigation widget needs a clear display affordance.
  return (
    role === 'button' &&
    /^(?:مشاهده|نمایش|جزئیات|جزییات|بیشتر|view|show|read|details|more|expand|preview|voir|afficher|mostrar)(?: |$)/i.test(
      words(label),
    )
  )
}

// Only for the manual input bar. Do not inspect values or pass labels to the agent.
export async function focusField(page) {
  try {
    for (const [index, frame] of page.frames().slice(0, 6).entries()) {
      if (new URL(frame.url()).origin !== new URL(page.url()).origin) continue
      const field = await frame.evaluate(() => {
        if (!document.hasFocus()) return
        let el = document.activeElement
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
        if (
          !el ||
          el.disabled ||
          el.readOnly ||
          (!el.matches(
            'input:not([type=checkbox],[type=radio],[type=submit],[type=file],[type=button],[type=reset],[type=range],[type=color]),textarea',
          ) &&
            !el.isContentEditable)
        )
          return
        const clean = (s) =>
          (s || '')
            .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 64)
        const labelText = (node) => {
          if (!node || node === el || node.isContentEditable) return ''
          const copy = node.cloneNode(true)
          copy
            .querySelectorAll('script,style,input,textarea,select,[contenteditable]')
            .forEach((n) => n.remove())
          return clean(copy.textContent)
        }
        const referenced = (el.getAttribute('aria-labelledby') || '')
          .split(/\s+/)
          .slice(0, 4)
          .map((id) => labelText(el.getRootNode().getElementById(id)))
          .join(' ')
        const label =
          clean(referenced) ||
          clean(el.getAttribute('aria-label')) ||
          labelText(el.labels?.[0]) ||
          labelText(
            el.previousElementSibling?.matches('label') ? el.previousElementSibling : null,
          ) ||
          clean(el.placeholder) ||
          clean(el.title)
        const hint = [el.autocomplete, el.name, el.id, label].join(' ')
        const secret =
          el.type === 'password' ||
          /one-time-code|cc-csc|cc-number|password|passcode|\botp\b|\bpin\b|رمز|گذرواژه|کد (?:تأیید|تایید|یکبار|ورود)/i.test(
            hint,
          )
        return {
          label,
          secret,
          kind: el.type || 'text',
          position: Array.from(
            el.getRootNode().querySelectorAll('input,textarea,[contenteditable]'),
          ).indexOf(el),
        }
      })
      if (field) return { ...field, index }
    }
  } catch {}
}
