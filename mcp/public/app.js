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
    'با MCP دستیار می‌تواند موقع پاسخ به سؤال تو، اطلاعات را از سایت مبدأ بخواند. در تیمیفی شخصی این ابزارها آماده‌اند و برای اپ خودت هم می‌توانی کلید بگیری.',
    'MCP lets an assistant look up public data right when you ask. Use these tools in Timifi Personal or connect your own app with a key.',
  ),
  key: tr('دریافت کلید', 'Get a key'),
  quick: tr('شروع سریع', 'Quickstart'),
  video: tr('جست‌وجو در آپارات', 'Search Aparat'),
  videoGuide: tr(
    'کلید آپارات را برای مسیر /aparat/mcp بساز. برای جزئیات، لینک یکی از نتایج را در ورودی url ابزار aparat_get_video بده. این ابزار توضیحات منتشرشده را می‌خواند و متن گفتار را استخراج نمی‌کند.',
    'Use an Aparat key with /aparat/mcp. Pass a result URL to aparat_get_video as url for published details. No transcription or video download.',
  ),
  readonly: tr('فقط خواندنی', 'Read only'),
  connect: tr('اتصال کلاینت', 'Connect a client'),
  steps: tr(
    'با حساب تیمیفی وارد پنل شو و برای سرویس دلخواه کلید بگیر. در کلاینت سمت سرور، نشانی کامل کارت سرویس را با روش Streamable HTTP و هدر زیر وارد کن. کلید را در متغیر محیطی نگه دار.',
    'Sign in with Timifi and issue a service key. Use the full URL on the service card with Streamable HTTP and the following headers in a server-side client. Keep your key in an environment variable.',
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
  oneAccount: tr(
    'با حساب تیمیفی وارد شو تا کلید بسازی و مصرف ابزارهایت را ببینی. بعد از ورود به همین صفحه برمی‌گردی.',
    'Use your Timifi account to create keys and track usage. You’ll return here after signing in.',
  ),
  signin: tr('ورود با تیمیفی', 'Continue with Timifi'),
  logout: tr('خروج از پنل', 'Leave dashboard'),
  how: tr('چطور از این ابزارها استفاده کنم؟', 'How do I use these tools?'),
  chat: tr(
    'در یک گفتگو درخواستت را بنویس. دستیار ابزار مناسب را انتخاب می‌کند و نتیجه را با لینک منبع می‌آورد. برای خاموش کردن هر سرویس به تنظیمات ← اتصال‌های MCP برو.',
    'Ask in a chat. Timifi can choose a tool and show results with source links. Turn individual services off in Settings → MCP connections.',
  ),
  open: tr('رفتن به گفتگو', 'Open Timifi'),
  external: tr('در دستیار یا برنامهٔ خودت', 'In your own app or assistant'),
  setup: tr(
    'با حساب تیمیفی وارد پنل شو، برای این سرویس یک کلید بساز و نشانی همان سرویس را در کلاینت MCP وارد کن. هر برنامه می‌تواند کلید جداگانه داشته باشد.',
    'Sign in with Timifi, create a key for this service and use the service URL in an MCP client. Give each app its own key.',
  ),
  stepsLink: tr('دیدن نمونهٔ اتصال', 'See a connection example'),
  limits: tr('سهمیهٔ کلیدهای توسعه‌دهنده چقدر است؟', 'What are the developer limits?'),
  private: tr('چه داده‌ای ذخیره می‌شود؟', 'What is stored?'),
  add: tr('چطور یک سرویس جدید اضافه کنم؟', 'How do I add a new service?'),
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
  401: tr('دوباره با تیمیفی وارد شو.', 'Sign in with Timifi again.'),
  409: tr('حساب عوض شده است. پنل را دوباره باز کن.', 'Account changed. Reopen the dashboard.'),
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
let account
async function api(action, input = {}) {
  const res = await (action === 'catalog'
    ? fetch('/api/catalog')
    : fetch('https://my.timifi.ir/v1/identity/mcp', {
        method: 'POST',
        credentials: 'include',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, account, input }),
      }))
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
const services = {
  aparat: [
    'آپارات',
    'Aparat',
    'جست‌وجوی ویدئو و خواندن عنوان، توضیح، کانال، مدت و تعداد بازدید.',
    'Search public videos and read descriptions, channels, duration and views.',
    'AP',
  ],
  paziresh24: [
    'پذیرش۲۴',
    'Paziresh24',
    'جست‌وجوی پزشک با نام، تخصص و شهر و دریافت نشانی مطب‌ها.',
    'Find doctors by name, specialty and city, then check practice addresses.',
    '24',
  ],
  behtarino: [
    'بهترینو',
    'Behtarino',
    'جست‌وجوی کسب‌وکارها و خدمات محلی بر اساس شهر و محله.',
    'Find local businesses by city and neighborhood.',
    'B',
  ],
  digikala: [
    'دیجی‌کالا',
    'Digikala',
    'جست‌وجو و مقایسهٔ کالاها، قیمت‌ها و پیشنهادهای فروشندگان.',
    'Search products and compare prices and seller offers.',
    'D',
  ],
  technolife: [
    'تکنولایف',
    'Technolife',
    'جست‌وجوی کالای دیجیتال، مقایسهٔ مدل‌ها و بررسی قیمت روز.',
    'Find electronics, compare models and check prices.',
    'T',
  ],
  tsetmc: [
    'بورس تهران',
    'TSETMC',
    'جست‌وجوی نمادها، اطلاعات معاملات و تغییرات بازار.',
    'Look up securities, trading snapshots and market movers.',
    'TS',
  ],
  codal: [
    'کدال',
    'Codal',
    'جست‌وجوی ناشران و خواندن اطلاعیه‌های منتشرشده.',
    'Find issuers and read company disclosures.',
    'C',
  ],
  fipiran: [
    'فیپیران',
    'Fipiran',
    'جست‌وجو و مقایسهٔ صندوق‌های سرمایه‌گذاری.',
    'Find and compare investment funds.',
    'F',
  ],
  ifb: [
    'فرابورس',
    'Iran Fara Bourse',
    'جست‌وجوی اوراق و بررسی ابزارهای فرابورس.',
    'Search instruments and fixed-income securities.',
    'IF',
  ],
  tgju: [
    'قیمت طلا و ارز',
    'TGJU',
    'بررسی قیمت طلا، ارز و سکه از TGJU.',
    'Look up gold, currency and coin prices.',
    'TG',
  ],
  nobitex: [
    'نوبیتکس',
    'Nobitex',
    'مرور بازارها، قیمت‌ها و تغییرات رمزارزها.',
    'Browse crypto markets, prices and movers.',
    'N',
  ],
  neshan: ['نشان', 'Neshan', 'نقشه و جست‌وجوی مکان‌ها.', 'Map and place search.', 'NS'],
}
const nativeTools = {
  aparat: ['aparat_search_videos', 'aparat_get_video'],
  paziresh24: ['paziresh24_search_doctors', 'paziresh24_get_profile'],
}
const samples = {
  aparat: tr(
    '«سه ویدئوی آموزش پایتون پیدا کن و مدت و لینک تماشای هر کدوم رو بده.»',
    '“Find three Python tutorials with durations and watch links.”',
  ),
  paziresh24: tr(
    '«سه متخصص پوست در تهران با لینک پروفایل پیدا کن.» اطلاعات بیمار را وارد نکن.',
    '“Find three dermatologists in Tehran with profile links.” Do not include patient details.',
  ),
}
function renderDirectory(catalog) {
  const field = $('search')
  field.placeholder = tr('جست‌وجوی سرویس یا ابزار…', 'Search services or tools…')
  field.setAttribute('aria-label', field.placeholder)
  const entries = []
  for (const service of catalog) {
    const [faTitle, enTitle, faText, enText, initials] = services[service.id] || [
      service.title,
      service.title,
      '',
      '',
      service.id.slice(0, 2),
    ]
    const tools = service.tools || nativeTools[service.id] || []
    const name = tr(faTitle, enTitle)
    if (service.available) $('scopes').add(new Option(name, service.id))
    const card = add($('connectors'), 'article', '')
    entries.push({
      card,
      text: [faTitle, enTitle, service.title, service.id, faText, enText, ...tools]
        .join(' ')
        .toLowerCase(),
    })
    const row = add(card, 'div', '', 'title')
    const icon = add(row, 'div', '', 'avatar')
    if (nativeTools[service.id]) {
      const img = add(icon, 'img', '', 'medical')
      img.src = service.id === 'aparat' ? '/aparat.ico' : '/paziresh24.svg'
      img.alt = ''
    } else icon.textContent = initials
    add(row, 'h2', name)
    add(
      row,
      'small',
      service.available
        ? service.relay
          ? tr('از طریق بازار', 'Via Bazaar')
          : tr('اتصال تیمیفی', 'By Timifi')
        : tr('در انتظار فعال‌سازی', 'Pending activation'),
    )
    add(card, 'p', tr(faText, enText))
    if (!service.available) continue
    const details = add(card, 'details', '')
    add(details, 'summary', tr(tools.length + ' ابزار', tools.length + ' tools'))
    if (samples[service.id]) add(details, 'p', samples[service.id], 'sample')
    const list = add(details, 'div', '', 'tools')
    for (const t of tools) add(list, 'code', t)
    const box = add(card, 'div', '', 'copy')
    const url = location.origin + service.path
    add(box, 'code', url)
    copy(add(box, 'button', words.copy), () => url)
    const link = add(card, 'a', words.key, 'key-link')
    link.href = '#panel'
    link.setAttribute('aria-label', words.key + ' · ' + name)
    link.onclick = () => {
      sessionStorage.setItem('mcp-selection', service.id)
      $('scopes').value = service.id
    }
  }
  const selected = sessionStorage.getItem('mcp-selection')
  if (catalog.some((s) => s.available && s.id === selected)) $('scopes').value = selected
  field.oninput = () => {
    const term = field.value.trim().toLowerCase()
    for (const { card, text } of entries) card.hidden = !text.includes(term)
    $('empty').hidden = entries.some((e) => !e.card.hidden)
  }
  $('empty').textContent = tr('ابزاری با این نام پیدا نشد.', 'No matching tools.')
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
  renderDirectory(catalog)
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
  window.scrollTo(0, 0)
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
