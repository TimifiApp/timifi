'use strict'
const en = document.documentElement.lang === 'en'
const select = (s) => document.querySelector(s)
const dialog = select('dialog')
const scan = select('.scan')
if (dialog.showModal) {
  scan.hidden = false
  scan.onclick = () => dialog.showModal()
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return
    const { left, right, top, bottom } = dialog.getBoundingClientRect()
    if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom)
      dialog.close()
  })
}
const entries = [...document.querySelectorAll('details[data-code]')]
const toggle = select('.toggle')
function sync() {
  const all = entries.filter((d) => !d.hidden).every((d) => d.open)
  toggle.querySelector('span').textContent = all
    ? en
      ? 'Collapse all'
      : 'بستن همه'
    : en
      ? 'Expand all'
      : 'باز کردن همه'
  toggle.classList.toggle('collapse', all)
}
toggle.onclick = () => {
  const open = !toggle.classList.contains('collapse')
  for (const d of entries) if (!d.hidden) d.open = open
  sync()
}
for (const d of entries) d.addEventListener('toggle', sync)
sync()
toggle.hidden = false

// The same atomic feed drives the app updater. The public URL always resolves
// to the current release, including on old tabs or when metadata is unavailable.
async function refresh() {
  const res = await fetch('/downloads/android/latest.json', {
    cache: 'no-store',
    credentials: 'omit',
  })
  if (!res.ok) return
  const { version, versionCode, bytes, sha256 } = await res.json()
  if (
    typeof version !== 'string' ||
    !/^\d+\.\d+\.\d+$/.test(version) ||
    !Number.isSafeInteger(versionCode) ||
    versionCode < 1 ||
    !Number.isSafeInteger(bytes) ||
    bytes < 1 ||
    typeof sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(sha256)
  )
    return
  const mb = new Intl.NumberFormat(en ? 'en' : 'fa', { maximumFractionDigits: 1 }).format(
    bytes / 1e6,
  )
  const label = en ? 'Version ' + version : 'نسخهٔ ' + version.replace(/\d/g, (n) => '۰۱۲۳۴۵۶۷۸۹'[n])
  select('.meta').textContent = label + '   ·   ' + mb + (en ? ' MB' : ' مگابایت') + '   ·   APK'
  const apk = select('.apk')
  apk.href = '/downloads/android/latest/Timifi.apk?v=' + sha256
  apk.setAttribute('aria-label', apk.textContent.trim() + ' · ' + label)
  for (const entry of entries) {
    entry.hidden = Number(entry.dataset.code) > versionCode
    const current = Number(entry.dataset.code) === versionCode && entry.dataset.version === version
    entry.querySelector('.current').hidden = !current
    entry.classList.toggle('featured', current)
  }
  sync()
}
window.addEventListener('pageshow', () => refresh().catch(() => {}))
