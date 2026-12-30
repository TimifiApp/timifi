'use strict'
const $ = s => document.querySelector(s)
for (let i = 0; i < 37; ++i) {
  const t = i / 36
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  line.setAttribute('d', `M-10 ${240+165*t} C165 ${-60+490*t},280 ${402+86*t},442 ${221+33*t} S640 ${60+258*t},817 ${76+182*t}`)
  line.setAttribute('opacity', .25 + t*.44)
  $('#lines').append(line)
}
const modal = $('#request'), form = $('#lead'), error = $('#error'), submit = $('form button')
$('#order').onclick = () => modal.showModal()
$('.close').onclick = $('#receipt button').onclick = () => modal.close()
modal.onclick = e => { if (e.target === modal) modal.close() }
modal.onclose = () => {
  if (!$('#receipt').hidden) {
    $('#receipt').hidden = true
    $('#fields').hidden = false
    form.reset()
  }
  error.textContent = ''
}
const digits = s => s.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)%16))
form.onsubmit = async e => {
  e.preventDefault()
  if (submit.disabled) return
  error.textContent = ''
  const values = Object.fromEntries(new FormData(form))
  for (const k of ['name','organization']) {
    if (values[k].trim().length < 2) {
      error.textContent = 'نام و نام مجموعه را کامل وارد کنید.'
      form.elements[k].focus()
      return
    }
  }
  values.phone=digits(values.phone).replace(/[\s\-()]/g,'').replace(/^(\+98|0098)/,'0')
  if (!/^09\d{9}$/.test(values.phone)) {
    error.textContent='شمارهٔ همراه را با ۰۹ و ۱۱ رقم وارد کنید.'
    form.elements.phone.focus()
    return
  }
  submit.disabled = true
  submit.textContent = 'در حال ثبت…'
  const cancel = new AbortController(), limit = setTimeout(()=>cancel.abort(),14000)
  try {
    const res=await fetch('/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values),signal:cancel.signal,redirect:'error'})
    if (res.status===429) {error.textContent='تعداد درخواست‌ها زیاد است. بعداً دوباره تلاش کنید.';return}
    const data=await res.json()
    if (!res.ok || !/^[A-F0-9]{10}$/.test(data.reference)) throw Error()
    $('#receipt bdi').textContent = data.reference
    $('#fields').hidden = true
    $('#receipt').hidden = false
    $('#receipt button').focus()
  } catch {
    error.textContent='ثبت درخواست تأیید نشد. دوباره امتحان کنید.'
  } finally {
    clearTimeout(limit)
    submit.disabled=false
    submit.textContent='ثبت درخواست'
  }
}
