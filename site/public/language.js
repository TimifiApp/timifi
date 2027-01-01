// Choose before first paint. An explicit language link always wins.
;(() => {
  const here = new URL(location.href)
  const explicit = here.searchParams.get('lang')
  const key = 'timifi.ui.language'
  let saved
  try {
    if (explicit === 'fa' || explicit === 'en') localStorage.setItem(key, explicit)
    saved = localStorage.getItem(key)
  } catch {}
  const fa = explicit === 'fa' || explicit === 'en' ? explicit : saved
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const language =
    fa ||
    (['Iran', 'Asia/Tehran', 'Asia/Kabul'].includes(zone) ||
    (!zone && navigator.language.startsWith('fa'))
      ? 'fa'
      : 'en')
  if (['/', '/download/'].includes(here.pathname) && language === 'en') {
    here.pathname = '/en' + here.pathname
    location.replace(here.href)
  }
})()
