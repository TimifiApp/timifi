const $ = (id) => document.getElementById(id)
const fa = document.documentElement.lang === 'fa'
const tr = (f, e) => (fa ? f : e)
const words = JSON.parse($('labels').textContent)
const locale = $('locale')
locale.onclick = () => {
  try {
    localStorage.setItem('lang', tr('en', 'fa'))
  } catch {}
}
const preferred = () => {
  try {
    return (
      localStorage.getItem('lang') ||
      (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Tehran' ||
      navigator.language.startsWith('fa')
        ? 'fa'
        : 'en')
    )
  } catch {
    return 'fa'
  }
}
if (
  location.hash === '#panel' &&
  location.pathname === '/' &&
  preferred() === 'en' &&
  !location.search &&
  !document.referrer.startsWith(location.origin + '/')
)
  location.replace('/en/' + location.hash)
$('create').elements.label.placeholder = tr('نام کلید، مثلاً لپ‌تاپ', 'Key name, e.g. Laptop')
$('create').elements.label.setAttribute('aria-label', $('create').elements.label.placeholder)
$('scopes').setAttribute('aria-label', words.catalog)
function add(parent, tag, text, cls = '') {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  parent.append(el)
  return el
}
function alertUser(message = '') {
  $('alert').hidden = !message
  $('alert').textContent = message
  if (message) $('alert').scrollIntoView({ block: 'nearest' })
}
let account
async function api(action, input = {}) {
  const res = await fetch('https://my.timifi.ir/v1/identity/mcp', {
    method: 'POST',
    credentials: 'include',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, account, input }),
  })
  if (!res.ok) {
    if (res.status === 401 || res.status === 409) reset()
    throw res.status
  }
  return res.json()
}
async function task(fn, btn) {
  if (btn) btn.disabled = true
  alertUser()
  try {
    await fn()
  } catch (e) {
    alertUser(words[e] || words.error)
  } finally {
    if (btn) btn.disabled = false
  }
}
function copy(btn, value) {
  btn.onclick = () =>
    task(async () => {
      await navigator.clipboard.writeText(value())
      btn.textContent = tr('کپی شد', 'Copied')
      setTimeout(() => (btn.textContent = words.copy), 1600)
    })
}

function catalog() {
  const field = $('search')
  const cards = [...document.querySelectorAll('#connectors article')]
  field.hidden = false
  const normalized = (value) =>
    value
      .toLowerCase()
      .replace(/[ي]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) & 15))
      .replace(/[\s‌_\p{M}]/gu, '')
      .replaceAll('تاریخچه', 'سابقه')
  const index = cards.map((el) => [el, normalized(el.dataset.search + ' ' + el.textContent)])
  field.oninput = () => {
    const q = normalized(field.value)
    for (const [el, text] of index) el.hidden = !text.includes(q)
    $('empty').hidden = cards.some((el) => !el.hidden)
  }
  field.oninput()
  function select(id) {
    if (!id || ![...$('scopes').options].some((o) => o.value === id)) return
    $('scopes').value = id
    try {
      sessionStorage.setItem('mcp-selection', id)
    } catch {}
  }
  let previous
  try {
    previous = sessionStorage.getItem('mcp-selection')
  } catch {}
  const params = new URLSearchParams(location.search)
  select(params.get('service') || previous)
  if (params.has('service')) history.replaceState(null, '', location.pathname + location.hash)
  for (const a of document.querySelectorAll('[data-select]')) a.onclick = () => select(a.dataset.select)
  for (const btn of document.querySelectorAll('[data-copy]')) {
    btn.hidden = false
    copy(btn, () => btn.previousElementSibling.textContent)
  }
}
function clearKey() {
  $('secret').textContent = ''
  $('once').hidden = true
}
$('hide').onclick = clearKey
copy($('copy'), () => $('secret').textContent)
function reset() {
  account = undefined
  clearKey()
  $('account').hidden = true
  $('login').hidden = false
  $('keys').replaceChildren()
  $('name').textContent = ''
  $('create').elements.label.value = ''
}
async function refresh() {
  let me
  try {
    me = await api('me')
  } catch (e) {
    if (e === 401) {
      reset()
      return
    }
    throw e
  }
  if (account && account !== me.account) clearKey()
  account = me.account
  $('login').hidden = true
  $('account').hidden = false
  $('name').textContent = me.name
  $('used').textContent = me.used + ' / ' + $('meter').max
  $('meter').value = me.used
  $('keys').replaceChildren()
  if (!me.keys.length) add($('keys'), 'p', tr('هنوز کلیدی نساخته‌ای.', 'No keys yet.'))
  for (const k of me.keys) {
    const item = add($('keys'), 'article', '', 'row')
    const col = add(item, 'div', '')
    add(col, 'strong', k.label).dir = 'auto'
    add(col, 'small', k.scope + ' · ' + k.created).dir = 'ltr'
    add(
      col,
      'small',
      tr(
        'امروز ' + k.today + ' · ۳۰ روز اخیر ' + k.month,
        'Today ' + k.today + ' · Last 30 days ' + k.month,
      ),
    )
    if (k.revoked) add(item, 'small', tr('لغوشده', 'Revoked'))
    else {
      const btn = add(item, 'button', tr('لغو کلید', 'Revoke'), 'danger')
      btn.onclick = () => {
        if (confirm(tr('این کلید لغو شود؟', 'Revoke this key?')))
          task(async () => {
            await api('revoke', { id: k.id })
            clearKey()
            await refresh()
          }, btn)
      }
    }
  }
}
$('create').onsubmit = (e) => {
  e.preventDefault()
  task(async () => {
    const { secret } = await api('create', Object.fromEntries(new FormData($('create'))))
    $('secret').textContent = secret
    $('once').hidden = false
    $('create').elements.label.value = ''
    await refresh()
  }, e.submitter)
}
$('refresh').onclick = () => task(refresh, $('refresh'))
$('logout').onclick = () =>
  task(async () => {
    clearKey()
    await api('logout')
    reset()
  }, $('logout'))
function route() {
  clearKey()
  alertUser()
  const current = ['#docs', '#panel'].includes(location.hash) ? location.hash.slice(1) : 'home'
  for (const id of ['home', 'docs', 'panel']) $(id).hidden = current !== id
  if (current === 'panel') {
    $('login').hidden = true
    $('account').hidden = true
    task(refresh)
  }
  locale.hash = location.hash
  if (location.hash === '#connectors') $('search').scrollIntoView()
  else window.scrollTo(0, 0)
}
document.addEventListener('visibilitychange', () => {
  if (location.hash !== '#panel') return
  if (document.hidden) {
    $('account').hidden = true
  } else task(refresh)
})
window.addEventListener('hashchange', route)
window.addEventListener('pagehide', reset)
window.addEventListener('pageshow', (e) => {
  if (e.persisted) route()
})
task(async () => {
  await catalog()
  route()
})
