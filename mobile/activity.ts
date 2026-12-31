import type { Job } from './net'
export type WatchItem = {
  id: string
  room: string
  title: string
  service: string
  active: boolean
  seen: boolean
  created: number
  changed: number
  until: number
}
type Kind = 'review' | 'result' | 'live' | 'watch'
export type Activity = {
  room: string
  kind: Kind
  title: string
  service?: string
  changed: number
  watch?: WatchItem
  count: number
}
const order = { review: 0, result: 1, live: 2, watch: 3 }
const compare = (a: Activity, b: Activity) => order[a.kind] - order[b.kind] || b.changed - a.changed
export function activity(jobs: Job[], reviews: Job[], watches: WatchItem[], current: string) {
  const entries: Activity[] = []
  const titles = new Map<string, string>()
  for (const j of jobs) if (j.roomTitle) titles.set(j.room, j.roomTitle)
  for (const j of [
    ...reviews,
    ...jobs.filter((j) => ['queued', 'approved', 'running', 'writing'].includes(j.status)),
  ]) {
    const block = j.output?.blocks?.find((b) => b.type === 'mcpReview')
    entries.push({
      room: j.room,
      kind: j.status === 'review' ? 'review' : 'live',
      title: titles.get(j.room) || j.input,
      changed: j.created,
      service: block?.service,
      count: 1,
    })
  }
  for (const j of jobs) {
    if (!j.unreadAt || j.output?.notification || !['done', 'failed'].includes(j.status)) continue
    entries.push({
      room: j.room,
      kind: 'result',
      title: titles.get(j.room) || j.input,
      changed: j.unreadAt,
      count: 1,
    })
  }
  for (const w of watches) {
    if (!w.active && w.seen) continue
    const source = jobs
      .filter(
        (j) =>
          j.room === w.room &&
          j.created <= w.created &&
          !j.input.startsWith(w.title) &&
          !j.output?.notification &&
          j.output?.blocks?.some((b) => b.type === 'mcpReceipt' && b.service === w.service),
      )
      .at(-1)
    entries.push({
      room: w.room,
      title: titles.get(w.room) || source?.input || w.title || w.service,
      kind: w.active ? 'watch' : 'result',
      service: w.service,
      changed: w.active ? w.created : w.changed,
      watch: w,
      count: 1,
    })
  }
  const byRoom = new Map<string, Activity>()
  for (const item of entries.sort(compare)) {
    if (current === item.room) continue
    const previous = byRoom.get(item.room)
    if (previous) previous.count++
    else byRoom.set(item.room, item)
  }
  return [...byRoom.values()]
}
