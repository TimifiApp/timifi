import type { Ctx } from './config.ts'
import { rows, one } from './db.ts'
import { publicLine } from './progress.ts'

export async function withTitles(ctx: Ctx, jobs: any[]) {
  const rooms = [...new Set<string>(jobs.map((j) => j.room))]
  if (!rooms.length) return jobs
  const titles = await rows(
    'SELECT room,title,manual FROM personal_rooms WHERE account=? AND generation=? AND room IN (' +
      rooms.map(() => '?').join(',') +
      ')',
    ctx.name,
    ctx.generation,
    ...rooms,
  )
  const flags = await rows(
    'SELECT room,folder FROM personal_room_lists WHERE account=? AND generation=? AND room IN (' +
      rooms.map(() => '?').join(',') +
      ')',
    ctx.name,
    ctx.generation,
    ...rooms,
  )
  const folders = new Map(flags.map((row) => [row.room, row.folder]))
  const index = new Map(titles.map((r) => [r.room, r]))
  return jobs.map((j) => {
    const t = index.get(j.room)
    return {
      ...j,
      folder: folders.get(j.room) || 'main',
      ...(t ? { roomTitle: t.title, titleManual: !!t.manual } : {}),
    }
  })
}

export async function rename(ctx: Ctx, room: string, title: string) {
  return one(
    'INSERT INTO personal_rooms(account,generation,room,title,manual,turn_no) SELECT account,generation,room,?,1,0 FROM jobs WHERE account=? AND generation=? AND room=? LIMIT 1 ON CONFLICT(account,generation,room) DO UPDATE SET title=excluded.title,manual=1 RETURNING title',
    title,
    ctx.name,
    ctx.generation,
    room,
  )
}

// Review on the first meaningful turn and then every four turns. The model
// decides whether the recent conversation represents a lasting change of topic.
export async function titleRequest(ctx: Ctx, room: string, context: boolean) {
  const existing = await one(
    'SELECT title,manual,turn_no FROM personal_rooms WHERE account=? AND generation=? AND room=?',
    ctx.name,
    ctx.generation,
    room,
  )
  if (existing?.manual || (existing && !context)) return
  const { n } = await one(
    "SELECT count(*) AS n FROM jobs WHERE account=? AND generation=? AND room=? AND status='done' AND output NOT LIKE ?",
    ctx.name,
    ctx.generation,
    room,
    '%"notification":true%',
  )
  const turn = Number(n) + 1
  if (existing && turn < Number(existing.turn_no) + 4) return
  return {
    request: { current: existing?.title ?? '' },
    async accept(value?: string) {
      const title = publicLine(value, 64)
        .replace(/^["«]|["»]$/g, '')
        .trim()
      if (!title && !existing) return
      // CAS protects a manual edit or a more recent answer during inference.
      await rows(
        'INSERT INTO personal_rooms(account,generation,room,title,manual,turn_no) VALUES(?,?,?,?,0,?) ON CONFLICT(account,generation,room) DO UPDATE SET title=excluded.title,turn_no=excluded.turn_no WHERE personal_rooms.manual=0 AND personal_rooms.turn_no<excluded.turn_no',
        ctx.name,
        ctx.generation,
        room,
        title || existing.title,
        turn,
      )
    },
  }
}
export async function fileRoom(ctx: Ctx, room: string, folder: 'main' | 'pinned' | 'archive') {
  return one(
    'INSERT INTO personal_room_lists(account,generation,room,folder) SELECT account,generation,room,? FROM jobs WHERE account=? AND generation=? AND room=? LIMIT 1 ON CONFLICT(account,generation,room) DO UPDATE SET folder=excluded.folder RETURNING folder',
    folder,
    ctx.name,
    ctx.generation,
    room,
  )
}
