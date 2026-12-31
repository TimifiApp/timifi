import { tr } from './locale.ts'
export const fieldHeight = (height: number) => Math.min(154, Math.max(46, Math.ceil(height)))
export function replyTime(at?: number, start?: number) {
  if (!at || !Number.isFinite(at)) return ''
  const date = new Date(at)
  if (!Number.isFinite(date.getTime())) return ''
  const two = (n: number) => String(n).padStart(2, '0')
  const clock = two(date.getHours()) + ':' + two(date.getMinutes())
  if (!start || start > at || !Number.isFinite(start)) return clock
  const sec = Math.floor((at - start) / 1000)
  if (sec < 1) return clock + tr(' · زیر ۱ ثانیه')
  if (sec < 60) return clock + ' · ' + sec + tr(' ثانیه')
  const minutes = Math.floor(sec / 60)
  if (minutes >= 60)
    return clock + ' · ' + Math.floor(minutes / 60) + tr(' ساعت و ') + (minutes % 60) + tr(' دقیقه')
  return (
    clock + ' · ' + minutes + tr(' دقیقه') + (sec % 60 ? tr(' و ') + (sec % 60) + tr(' ثانیه') : '')
  )
}
export function submitKey(
  event: { key: string; isComposing?: boolean; keyCode?: number; shiftKey?: boolean },
  enabled: boolean,
) {
  return (
    enabled &&
    event.key === 'Enter' &&
    !event.isComposing &&
    event.keyCode !== 229 &&
    !event.shiftKey
  )
}
export function rtl(text: string) {
  // First strong letter for the input. A blank line starts in Persian.
  const letter = text.match(/[A-Za-z\u0590-\u05ff\u0620-\u064a\u066e-\u06d5]/)?.[0]
  return !letter || letter.charCodeAt(0) > 255
}
export function safeHref(href: string) {
  if (!/^https?:\/\//i.test(href)) return false
  try {
    const u = new URL(href)
    return !u.username && !u.password
  } catch {
    return false
  }
}
