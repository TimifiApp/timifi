// Match the app before first paint and share explicit choices across tabs.
;(() => {
  const key = 'timifi.ui.theme'
  const system = matchMedia('(prefers-color-scheme: dark)')
  const root = document.documentElement
  const en = root.lang === 'en'
  const labels = en
    ? { system: 'System', light: 'Light', dark: 'Dark' }
    : { system: 'سیستم', light: 'روشن', dark: 'تیره' }
  let mode
  function read() {
    try {
      mode = localStorage.getItem(key)
    } catch {}
    if (mode !== 'dark' && mode !== 'light') mode = 'system'
    apply()
  }
  function next() {
    const first = system.matches ? 'light' : 'dark'
    return mode === 'system' ? first : mode === first ? (first === 'dark' ? 'light' : 'dark') : 'system'
  }
  function apply() {
    const dark = mode === 'system' ? system.matches : mode === 'dark'
    root.dataset.theme = dark ? 'dark' : 'light'
    root.dataset.mode = mode
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.content = dark ? '#12141c' : '#ffffff'
    const button = document.querySelector('.appearance')
    if (!button) return
    button.title = en
      ? `Theme · ${labels[mode]} — switch to ${labels[next()]}`
      : `نمایش ${labels[mode]}، تغییر به ${labels[next()]}`
    button.setAttribute('aria-label', button.title)
  }
  read()
  system.addEventListener?.('change', apply)
  addEventListener('storage', read)
  addEventListener('pageshow', read)
  addEventListener('DOMContentLoaded', () => {
    apply()
    document.querySelector('.appearance').onclick = () => {
      mode = next()
      try {
        localStorage.setItem(key, mode)
      } catch {}
      apply()
    }
  })
})()
