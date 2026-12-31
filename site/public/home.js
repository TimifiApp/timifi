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

const examples = [
  [
    english ? 'Let me know when the report is ready.' : 'گزارش آماده شد، خبرم کن.',
    english ? 'Your sales report is ready.' : 'گزارش فروش آماده‌ست.',
  ],
  [
    english ? 'When’s my next meeting?' : 'جلسهٔ بعدی چه ساعتیه؟',
    english ? 'It starts at 3 pm.' : 'جلسه‌ات ساعت ۳ شروع می‌شه.',
  ],
  [
    english ? 'Summarize this for me.' : 'این متن رو خلاصه کن.',
    english ? 'Your three-line summary is ready.' : 'خلاصهٔ سه‌خطی آماده‌ست.',
  ],
]
let index = 0
const next = $('.another')
next.hidden = false
next.onclick = () => {
  index = (index + 1) % examples.length
  const [q, a] = examples[index]
  $('.question span').textContent = q
  $('.reply span').textContent = a
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.querySelectorAll('.speech').forEach((bubble, i) =>
      bubble.animate?.(
        [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 280, delay: i * 120, fill: 'backwards', easing: 'ease-out' },
      ),
    )
  }
}

function ribbon(group, density, makePath) {
  const fragment = document.createDocumentFragment()
  for (let i = 0; i <= density; i++) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    const t = i / density
    line.setAttribute('d', makePath(t))
    line.setAttribute('opacity', 0.19 + t * 0.47)
    fragment.append(line)
  }
  $(group).append(fragment)
}
ribbon(
  '#silk-a',
  42,
  (t) =>
    `M-20 ${236 + 236 * t} C190 ${-55 + 410 * t} 298 ${463 + 70 * t} 459 ${276 + 23 * t} S693 ${47 + 229 * t} 940 ${260 - 139 * t}`,
)
ribbon(
  '#silk-b',
  29,
  (t) =>
    `M-20 ${150 + 65 * t} C183 ${390 + 246 * t} 304 ${-40 + 182 * t} 490 ${259 - 6 * t} S711 ${94 + 289 * t} 941 ${197 + 212 * t}`,
)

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
