// The model has no clock of its own. Both calendars avoid a guess about "this week".
export function today(now = new Date()) {
  const format = (locale: string, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tehran', ...o }).format(now)
  return (
    format('fa-IR-u-nu-latn', { dateStyle: 'full' }) +
    ' = ' +
    format('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }) +
    ', ' +
    format('en-GB', { hour: '2-digit', minute: '2-digit' }) +
    ' Tehran'
  )
}
