const $ = (id) => document.getElementById(id)
const fa =
  (localStorage.getItem('lang') ||
    (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Tehran' ||
    navigator.language.startsWith('fa')
      ? 'fa'
      : 'en')) === 'fa'
const tr = (f, e) => (fa ? f : e)
const lang = tr('fa', 'en')
const words = {
  catalog: tr('فهرست ابزارها', 'Catalog'),
  docs: tr('راهنما', 'Docs'),
  panel: tr('پنل توسعه‌دهنده', 'Dashboard'),
  headline: tr('ابزارهای وب برای دستیار تو', 'Web tools for your assistant'),
  sub: tr(
    'دستیار هوش مصنوعی‌ات را با یک کلید به داده‌های عمومی وب وصل کن. ابزارها در تیمیفی شخصی از قبل فعال‌اند.',
    'Connect your AI client to public web data with one key. Tools are already enabled in Timifi Personal.',
  ),
  key: tr('دریافت کلید', 'Get a key'),
  quick: tr('شروع سریع', 'Quickstart'),
  readonly: tr('فقط خواندنی', 'Read only'),
  connect: tr('اتصال کلاینت', 'Connect a client'),
  steps: tr(
    'در پنل حساب مستقلی بساز و برای سرویس دلخواه کلید بگیر. در کلاینت سمت سرور، نشانی کامل کارت سرویس را با روش Streamable HTTP و هدر زیر وارد کن. کلید را در متغیر محیطی نگه دار.',
    'Create a separate hub account and issue a service key. Use the full URL on the service card with Streamable HTTP and the following headers in a server-side client. Keep your key in an environment variable.',
  ),
  example: tr('نمونهٔ جست‌وجو', 'Search example'),
  init: tr(
    'بعد از initialize و notifications/initialized فهرست را با tools/list بخوان. برای جست‌وجو نام یا تخصص را بده. شناسهٔ انگلیسی شهر و تعداد نتیجه از ۱ تا ۱۰ اختیاری‌اند.',
    'After initialize and notifications/initialized, use tools/list. Search by name or specialty. The city slug and limit from 1 to 10 are optional.',
  ),
  profile: tr(
    'برای پروفایل، مقدار url یکی از نتایج را به عنوان آرگومان url به paziresh24_get_profile بده. اطلاعات بیمار را وارد نکن. این ابزار نوبت نمی‌گیرد و ظرفیت را تأیید نمی‌کند.',
    'Pass a result URL as the url argument of paziresh24_get_profile. Do not include patient information. No booking or availability checks.',
  ),
  privacy: tr(
    'برای آمار فقط تعداد روزانهٔ درخواست هر کلید ثبت می‌شود. جست‌وجو برای دریافت نتیجه به سایت مبدأ می‌رود. کلید لغوشده فوراً از کار می‌افتد.',
    'Only daily counts per key are stored for analytics. Queries are sent to the source website. Revocation takes effect immediately.',
  ),
  contribute: tr('افزودن یک اتصال', 'Contribute a connector'),
  contrib: tr(
    'با قالب SDK یک اتصال بساز، نمونهٔ آزمون بی‌نام اضافه کن و تغییر را برای بررسی بفرست. پیش از انتشار، مجوز استفاده از داده‌ها و محدودیت‌های مبدأ را بررسی کن.',
    'Start with the SDK template, include anonymized test fixtures and submit a pull request. Check data permissions and source restrictions before deployment.',
  ),
  source: tr('کد و راهنمای مشارکت', 'Source & contributing'),
  personal: tr('تیمیفی شخصی', 'Timifi Personal'),
  username: tr('نام کاربری', 'Username'),
  syntax: tr(
    '۳ تا ۴۰ نویسه، با حرف یا عدد انگلیسی شروع کن.',
    '3–40 characters, start with a Latin letter or digit.',
  ),
  password: tr('گذرواژه', 'Password'),
  hint: tr(
    'حداقل ۱۲ نویسه. حساب این پنل جدا از تیمیفی است.',
    'At least 12 characters. This account is separate from Timifi.',
  ),
  signup: tr('ساخت حساب', 'Create account'),
  signin: tr('ورود', 'Sign in'),
  logout: tr('خروج', 'Sign out'),
  usage: tr('مصرف امروز', 'Today’s calls'),
  create: tr('ساخت کلید', 'Create key'),
  once: tr(
    'کلید را همین حالا در جای امن ذخیره کن. فقط همین یک‌بار نمایش داده می‌شود.',
    'Store this key safely now. It will only be shown once.',
  ),
  copy: tr('کپی', 'Copy'),
  hide: tr('ذخیره کردم', 'Done'),
  keys: tr('کلیدهای من', 'My keys'),
  refresh: tr('تازه‌سازی', 'Refresh'),
  quota: '',
  error: tr('درخواست انجام نشد. دوباره تلاش کن.', 'Request failed. Please try again.'),
  400: tr('مقدارهای فرم را بررسی کن.', 'Check the form values.'),
  401: tr('نام کاربری یا گذرواژه درست نیست.', 'Invalid username or password.'),
  409: tr('نام کاربری گرفته شده است.', 'Username already taken.'),
  429: tr('سقف درخواست یا کلید فعال پر شده است.', 'Request or active key limit reached.'),
}
document.documentElement.lang = lang
document.documentElement.dir = tr('rtl', 'ltr')
$('locale').textContent = tr('EN', 'فارسی')
$('locale').onclick = () => {
  localStorage.setItem('lang', tr('en', 'fa'))
  location.reload()
}
document.querySelectorAll('[data-t]').forEach((el) => (el.textContent = words[el.dataset.t]))
document
  .querySelectorAll('.source')
  .forEach((el) => (el.href = 'https://github.com/TimifiApp/timifi/tree/feature/mcp-hub/mcp'))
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
async function api(action, data = {}) {
  const res = await fetch(
    '/api/' + action,
    action === 'catalog'
      ? {}
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) },
  )
  if (!res.ok) throw res.status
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
const info = {
  paziresh24: {
    name: tr('پذیرش۲۴', 'Paziresh24'),
    desc: tr(
      'جست‌وجوی پزشکان بر اساس نام، تخصص و شهر، همراه با اطلاعات عمومی مطب‌ها.',
      'Find doctors by name, specialty and city, then read public practice details.',
    ),
    tools: ['paziresh24_search_doctors', 'paziresh24_get_profile'],
  },
}
async function catalog() {
  const { catalog, daily, maxKeys } = await api('catalog')
  $('meter').max = daily
  document
    .querySelectorAll('[data-t="quota"]')
    .forEach(
      (el) =>
        (el.textContent = tr(
          'تا ' +
            maxKeys +
            ' کلید فعال و مجموعاً ' +
            daily +
            ' تلاش اجرای ابزار در روز. سهمیه نیمه‌شب UTC تازه می‌شود. فهرست ابزارها رایگان است.',
          'Up to ' +
            maxKeys +
            ' active keys and ' +
            daily +
            ' tool attempts per account per day. Resets at midnight UTC. Discovery is free.',
        )),
    )
  for (const service of catalog) {
    const { name, desc, tools } = info[service.id] || { name: service.title, tools: [] }
    $('scopes').add(new Option(name, service.id))
    const card = add($('connectors'), 'article', '')
    const row = add(card, 'div', '', 'title')
    if (service.id === 'paziresh24') add(row, 'span', '+', 'medical')
    add(row, 'h2', name)
    add(row, 'small', tr('اتصال مستقل', 'Independent connector'))
    if (desc) add(card, 'p', desc)
    const list = add(card, 'div', '', 'tools')
    for (const tool of tools) add(list, 'code', tool)
    const box = add(card, 'div', '', 'copy')
    const url = location.origin + service.path
    add(box, 'code', url)
    copy(add(box, 'button', words.copy), () => url)
  }
}
function clearKey() {
  $('secret').textContent = ''
  $('once').hidden = true
}
$('hide').onclick = clearKey
copy($('copy'), () => $('secret').textContent)
function reset() {
  clearKey()
  $('account').hidden = true
  $('login').hidden = false
  $('keys').replaceChildren()
  $('name').textContent = ''
  $('create').reset()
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
let register = false
$('mode').onclick = () => {
  register = !register
  $('auth').querySelector('[type=submit]').textContent = register ? words.signup : words.signin
  $('mode').textContent = register ? words.signin : words.signup
  $('auth').elements.password.autocomplete = register ? 'new-password' : 'current-password'
  alertUser()
}
$('auth').onsubmit = (e) => {
  e.preventDefault()
  task(async () => {
    await api(register ? 'register' : 'login', Object.fromEntries(new FormData($('auth'))))
    $('auth').reset()
    await refresh()
  }, e.submitter)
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
  if (current === 'panel') task(refresh)
  window.scrollTo(0, 0)
}
window.addEventListener('hashchange', route)
window.addEventListener('pagehide', reset)
window.addEventListener('pageshow', (e) => {
  if (e.persisted) route()
})
task(async () => {
  await catalog()
  route()
})
