import { tr } from './locale.ts'
import type { Job } from './net'
export const buckets = [
  tr('امروز'),
  tr('دیروز'),
  tr('هفتهٔ گذشته'),
  tr('۳۰ روز گذشته'),
  tr('قدیمی‌تر'),
]
function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[\s\u200c\u0640\u064b-\u065f]+/gu, '')
}
function plain(value: string) {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_#\x60>~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
export function threadTitle(thread: Job[]) {
  const titled = thread.filter((j) => j.roomTitle)
  const chosen = titled.filter((j) => j.titleManual).at(-1) || titled.at(-1)
  if (chosen?.roomTitle) return chosen.roomTitle
  const first =
    thread.find(
      (j) =>
        !j.output?.notification && !/^(سلام|درود|hi|hello|خوبی)[!؟.\s]*$/iu.test(j.input.trim()),
    ) || thread[0]
  return (first && plain(first.input).slice(0, 72)) || tr('گفتگوی تازه')
}
export function conversationIndex(jobs: Job[], query: string, now = Date.now()) {
  const groups = new Map<string, Job[]>()
  const needle = normalize(query)
  for (const j of jobs) {
    const thread = groups.get(j.room) || []
    thread.push(j)
    groups.set(j.room, thread)
  }
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  const list = []
  for (const [room, thread] of groups) {
    thread.sort((a, b) => a.created - b.created)
    const last = thread[thread.length - 1]
    const title = threadTitle(thread)
    const folder = thread.filter((j) => j.folder).at(-1)?.folder ?? 'main'
    let preview = plain(last.output?.text || last.input)
    if (needle) {
      const hit = thread.find(
        (j) =>
          normalize(j.input).includes(needle) || normalize(j.output?.text || '').includes(needle),
      )
      if (!hit && !normalize(title).includes(needle)) continue
      if (hit)
        preview = plain(
          normalize(hit.input).includes(needle) && plain(hit.input) !== title
            ? hit.input
            : hit.output?.text || hit.input,
        )
    }
    const days = Math.round((midnight - new Date(last.created).setHours(0, 0, 0, 0)) / 86400000)
    const group = days <= 0 ? 0 : days === 1 ? 1 : days < 7 ? 2 : days < 30 ? 3 : 4
    list.push({
      room,
      folder,
      group: folder === 'pinned' ? -1 : group,
      title,
      preview: preview === title ? '' : preview,
      created: last.created,
    })
  }
  return list.sort(
    (a, b) =>
      Number(b.folder === 'pinned') - Number(a.folder === 'pinned') || b.created - a.created,
  )
}
