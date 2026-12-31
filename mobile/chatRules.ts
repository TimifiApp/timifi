import { tr, isFa } from './locale.ts'
import type { Job } from './net'

// PhoneTask owns device prompts. WorkProgress already shows successful tool runs.
export function visibleCards(job: Job) {
  if (job.version !== 1) return []
  return (job.output?.blocks ?? []).filter(
    (b) =>
      b.type !== 'phone' && (b.type !== 'mcpReceipt' || b.result?.trim() || !job.progress?.length),
  )
}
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
// Pick the direction of the prose, ignoring URLs, code, bullets and digits.
export function rtl(text: string, fallback = !text || isFa) {
  const prose = text.replace(/https?:\/\/\S+|`[^`\n]*`/gi, ' ')
  const words = prose.match(
    /[A-Za-z\u00c0-\u02af\u0370-\u052f]+|[\u05d0-\u05ea\u0620-\u064a\u066e-\u06d3\u06fa-\u06ff]+/g,
  )
  if (!words) return /[a-z]/i.test(text) ? false : fallback
  const right = (word: string) => word.charCodeAt(0) >= 0x590
  const first = right(words[0])
  // A leading product name or acronym should not flip the rest of a sentence.
  const others = words.filter((w) => right(w) !== first).length
  return others >= 2 && others > words.length / 2 ? !first : first
}

export function messageAlign(text: string, fallback = isFa) {
  const right = rtl(text, fallback)
  return {
    writingDirection: right ? 'rtl' : 'ltr',
    textAlign: right ? 'right' : 'left',
  } as const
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
