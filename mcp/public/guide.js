const fa = document.documentElement.lang === 'fa'
document.getElementById('locale').onclick = () => {
  try {
    localStorage.setItem('lang', fa ? 'en' : 'fa')
  } catch {}
}
for (const button of document.querySelectorAll('[data-copy]')) {
  if (!navigator.clipboard) continue
  button.hidden = false
  const text = button.previousElementSibling.textContent
  const label = button.textContent
  button.setAttribute('aria-label', label + ' ' + text)
  button.setAttribute('aria-live', 'polite')
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text)
      button.textContent = fa ? 'کپی شد' : 'Copied'
    } catch {
      button.textContent = fa ? 'دستی کپی کن' : 'Copy manually'
    }
    setTimeout(() => (button.textContent = label), 1600)
  }
}

const filter = document.getElementById('filter-tools')
if (filter) {
  filter.hidden = false
  const rows = [...document.querySelectorAll('.tool-list>div')]
  const normalize = (s) =>
    s
      .toLowerCase()
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[\s‌_\p{M}]/gu, '')
      .replaceAll('تاریخچه', 'سابقه')
  filter.oninput = () => {
    const q = normalize(filter.value)
    rows.forEach((el) => (el.hidden = !normalize(el.textContent).includes(q)))
    document.getElementById('none').hidden = rows.some((el) => !el.hidden)
  }
  filter.oninput()
}
