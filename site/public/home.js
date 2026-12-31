'use strict'
const english = document.documentElement.lang === 'en'
const $ = (s) => document.querySelector(s)
const menu = $('.menu')
function expand(value) {
  menu.setAttribute('aria-expanded', String(value))
  menu.setAttribute(
    'aria-label',
    value ? (english ? 'Close menu' : 'بستن فهرست') : english ? 'Menu' : 'فهرست',
  )
}
menu.onclick = () => expand(menu.getAttribute('aria-expanded') !== 'true')
document.addEventListener('click', (e) => {
  if (!menu.contains(e.target)) expand(false)
})
document.addEventListener('focusin', (e) => {
  if (!e.target.closest('.nav')) expand(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    expand(false)
    menu.focus()
  }
})

// Keep examples local. The first conversation is readable even without JavaScript.
const next = $('.another')
const labels = [...document.querySelectorAll('#demo b, .ask, .step span, .answer, .agenda span')]
const examples = [
  labels.map((node) => node.textContent),
  english
    ? [
        'Weekly sales',
        'How did our store do this week?',
        'Checked the sales report',
        'Sales rose 12% this week. Friday was your busiest day.',
        'Total sales',
        '$8,640',
        'Orders',
        '120',
        'Average order',
        '$72',
      ]
    : [
        'فروش هفتگی',
        'فروش این هفته چطور بود؟',
        'گزارش فروش رو بررسی کردم',
        'فروش این هفته ۱۲٪ رشد داشته. پنجشنبه بیشترین سفارش رو داشتی.',
        'فروش کل',
        '۸۴ میلیون تومان',
        'سفارش‌ها',
        '۱۲۰',
        'میانگین خرید',
        '۷۰۰ هزار تومان',
      ],
  english
    ? [
        'Project update',
        'Let me know when the files are ready.',
        'Followed up in the background',
        'All three files are ready. I checked the project folder.',
        'Design',
        'PDF',
        'Budget',
        'XLSX',
        'Slide deck',
        'PPTX',
      ]
    : [
        'پیگیری پروژه',
        'فایل‌ها که آماده شد خبرم کن.',
        'در پس‌زمینه پیگیری کردم',
        'پوشهٔ پروژه رو بررسی کردم. هر سه فایل آماده‌ست.',
        'طرح نهایی',
        'PDF',
        'بودجه',
        'XLSX',
        'ارائه',
        'PPTX',
      ],
]
let index = 0
next.hidden = false
next.onclick = () => {
  index = (index + 1) % examples.length
  labels.forEach((label, i) => {
    label.textContent = examples[index][i]
  })
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.querySelectorAll('.ask, .step, .answer, .agenda').forEach((node, i) =>
      node.animate?.(
        [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 260, delay: i * 140, fill: 'backwards', easing: 'ease-out' },
      ),
    )
  }
}

const modal = $('#request'),
  form = $('#lead'),
  error = $('#error'),
  submit = $('form button')
$('#order').onclick = () => modal.showModal()
$('.close').onclick = $('#receipt button').onclick = () => modal.close()
modal.onclick = (e) => {
  if (e.target === modal) modal.close()
}
modal.onclose = () => {
  if (!$('#receipt').hidden) {
    $('#receipt').hidden = true
    $('#fields').hidden = false
    form.reset()
  }
  error.textContent = ''
}
const digits = (s) => s.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
form.onsubmit = async (e) => {
  e.preventDefault()
  if (submit.disabled) return
  error.textContent = ''
  const values = Object.fromEntries(new FormData(form))
  for (const k of ['name', 'organization']) {
    if (values[k].trim().length < 2) {
      error.textContent = english
        ? 'Enter your name and organization.'
        : 'نام و نام مجموعه را کامل وارد کنید.'
      form.elements[k].focus()
      return
    }
  }
  values.phone = digits(values.phone)
    .replace(/[\s\-()]/g, '')
    .replace(/^(\+98|0098)/, '0')
  if (!/^09\d{9}$/.test(values.phone)) {
    error.textContent = english
      ? 'Enter an 11-digit Iranian mobile number starting with 09.'
      : 'شمارهٔ همراه را با ۰۹ و ۱۱ رقم وارد کنید.'
    form.elements.phone.focus()
    return
  }
  submit.disabled = true
  submit.textContent = english ? 'Sending…' : 'در حال ثبت…'
  const cancel = new AbortController(),
    limit = setTimeout(() => cancel.abort(), 14000)
  try {
    const res = await fetch('/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
      signal: cancel.signal,
      redirect: 'error',
    })
    if (res.status === 429) {
      error.textContent = english
        ? 'Too many requests. Please try later.'
        : 'تعداد درخواست‌ها زیاد است. بعداً دوباره تلاش کنید.'
      return
    }
    const data = await res.json()
    if (!res.ok || !/^[A-F0-9]{10}$/.test(data.reference)) throw Error()
    $('#receipt bdi').textContent = data.reference
    $('#fields').hidden = true
    $('#receipt').hidden = false
    $('#receipt button').focus()
  } catch {
    error.textContent = english
      ? 'Couldn’t confirm your request. Try again.'
      : 'ثبت درخواست تأیید نشد. دوباره امتحان کنید.'
  } finally {
    clearTimeout(limit)
    submit.disabled = false
    submit.textContent = english ? 'Send request' : 'ثبت درخواست'
  }
}

// Keep the stable download link working without JavaScript or a metadata response.
const download = $('.get-app')
if (download)
  fetch('/downloads/android/latest.json', { cache: 'no-store', credentials: 'omit' })
    .then((res) => (res.ok ? res.json() : null))
    .then((release) => {
      if (
        !release ||
        !/^\d+\.\d+\.\d+$/.test(release.version) ||
        !Number.isSafeInteger(release.bytes) ||
        release.bytes <= 0 ||
        !Number.isSafeInteger(release.versionCode) ||
        release.versionCode <= 0 ||
        typeof release.sha256 !== 'string' ||
        !/^[a-f0-9]{64}$/.test(release.sha256)
      )
        return
      const info =
        'Timifi ' + release.version + ' · APK · ' + Math.ceil(release.bytes / 1000000) + ' MB'
      // Pin the download to the release shown, even if a newer build is published mid-click.
      download.href = '/downloads/android/' + release.versionCode + '/Timifi.apk?v=' + release.sha256
      download.download = 'Timifi-' + release.version + '.apk'
      download.title = info
      download.setAttribute('aria-label', download.innerText + ' · ' + info)
    })
    .catch(() => {})
