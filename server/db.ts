import pg from 'pg'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'

export const home = process.env.TIMIFI_DATA || './data'
mkdirSync(home, { recursive: true })
export const postgres = !!process.env.DATABASE_URL || process.env.TIMIFI_DB === 'postgres'
if (process.env.NODE_ENV === 'production' && !postgres)
  throw Error('PostgreSQL is required for a deployed service')
const pool = postgres
  ? new pg.Pool({
      connectionString: process.env.DATABASE_URL || undefined,
      max: 5,
      connectionTimeoutMillis: 5000,
    })
  : null
const local = pool ? null : new DatabaseSync(home + '/app.sqlite')
local?.exec('PRAGMA busy_timeout=7000; PRAGMA journal_mode=WAL;')
export const hash = (x: string) => createHash('sha256').update(x).digest('hex')
export const token = () => randomBytes(30).toString('hex')
type Param = string | number | null
export async function rows(sql: string, ...args: Param[]): Promise<any[]> {
  if (local) return local.prepare(sql).all(...args)
  let i = 0
  return (
    await pool!.query(
      sql.replace(/\?/g, () => '$' + ++i),
      args,
    )
  ).rows
}
export async function one(sql: string, ...args: Param[]) {
  return (await rows(sql, ...args))[0]
}
export async function init() {
  if (postgres) {
    const v = await one('SELECT current_database() AS name')
    if (process.env.TIMIFI_ENV && v.name !== 'timifi_' + process.env.TIMIFI_ENV)
      throw Error('Database environment mismatch')
  }
  for (const sql of [
    'CREATE TABLE IF NOT EXISTS codes (digest TEXT PRIMARY KEY,account TEXT NOT NULL,expires BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY,account TEXT NOT NULL,expires BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, account TEXT NOT NULL, room TEXT NOT NULL, generation TEXT NOT NULL, payload TEXT NOT NULL, created BIGINT NOT NULL, changed BIGINT NOT NULL, status TEXT NOT NULL, output TEXT, pending TEXT, until_at BIGINT)',
    'CREATE INDEX IF NOT EXISTS workqueue ON jobs(status,created)',
    'CREATE INDEX IF NOT EXISTS history_idx ON jobs(account,room,created)',
  ])
    await rows(sql)
  if (process.env.TIMIFI_ENV !== 'personal')
    await rows(
      'CREATE TABLE IF NOT EXISTS account_settings (account TEXT PRIMARY KEY,revision INTEGER NOT NULL,body TEXT NOT NULL)',
    )
  if (process.env.TIMIFI_ENV === 'personal') {
    // Existing conversations are already seen. Only new completions enter the inbox.
    if (postgres)
      await rows('ALTER TABLE jobs ADD COLUMN IF NOT EXISTS unread INTEGER NOT NULL DEFAULT 0')
    else if (!(await rows('PRAGMA table_info(jobs)')).some((c) => c.name === 'unread'))
      await rows('ALTER TABLE jobs ADD COLUMN unread INTEGER NOT NULL DEFAULT 0')
    await rows(
      'CREATE INDEX IF NOT EXISTS jobs_unread ON jobs(account,generation,changed) WHERE unread=1',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_room_lists(account TEXT NOT NULL,generation TEXT NOT NULL,room TEXT NOT NULL,folder TEXT NOT NULL,PRIMARY KEY(account,generation,room))',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_rooms(account TEXT NOT NULL,generation TEXT NOT NULL,room TEXT NOT NULL,title TEXT NOT NULL,manual INTEGER NOT NULL,turn_no BIGINT NOT NULL,PRIMARY KEY(account,generation,room))',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_files(account TEXT NOT NULL,job TEXT NOT NULL,digest TEXT NOT NULL,body TEXT NOT NULL,created BIGINT NOT NULL,PRIMARY KEY(account,job,digest))',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_usage (id TEXT PRIMARY KEY, account TEXT NOT NULL, created BIGINT NOT NULL, model TEXT NOT NULL, input_tokens BIGINT, output_tokens BIGINT, cached_tokens BIGINT, reasoning_tokens BIGINT)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_room_models(account TEXT NOT NULL,generation TEXT NOT NULL,room TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT,created BIGINT NOT NULL,PRIMARY KEY(account,generation,room,revision))',
    )
    // Leave historic readings unknown. A present-day preference cannot reconstruct them.
    for (const [table, fields] of Object.entries({
      jobs: ['inference'],
      personal_usage: ['effort', 'request_id', 'room', 'choice_source', 'choice_version'],
    })) {
      const existing = postgres ? [] : await rows('PRAGMA table_info(' + table + ')')
      for (const field of fields)
        if (!existing.some((c) => c.name === field))
          await rows(
            'ALTER TABLE ' +
              table +
              ' ADD COLUMN ' +
              (postgres ? 'IF NOT EXISTS ' : '') +
              field +
              ' TEXT',
          )
    }
    await rows(
      'CREATE INDEX IF NOT EXISTS personal_usage_account ON personal_usage(account,created)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_google (account TEXT PRIMARY KEY, subject TEXT UNIQUE NOT NULL, email TEXT NOT NULL, created BIGINT NOT NULL)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_panel (digest TEXT PRIMARY KEY,session TEXT UNIQUE NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_devices (digest TEXT PRIMARY KEY REFERENCES sessions(digest) ON DELETE CASCADE,label TEXT NOT NULL,mobile INTEGER NOT NULL,seen BIGINT NOT NULL)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_memory (account TEXT PRIMARY KEY,revision INTEGER NOT NULL,body TEXT NOT NULL)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_preferences (account TEXT PRIMARY KEY,revision INTEGER NOT NULL,body TEXT NOT NULL)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_mcp (account TEXT PRIMARY KEY,revision INTEGER NOT NULL,body TEXT NOT NULL)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_otp (account TEXT PRIMARY KEY, secret TEXT NOT NULL, last_step BIGINT NOT NULL, backups TEXT NOT NULL)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_keys (id TEXT PRIMARY KEY, account TEXT NOT NULL, public_key TEXT NOT NULL, counter BIGINT NOT NULL, created BIGINT NOT NULL)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS watches (id TEXT PRIMARY KEY,account TEXT NOT NULL,generation TEXT NOT NULL,room TEXT NOT NULL,fingerprint TEXT NOT NULL,service TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,created BIGINT NOT NULL,until_at BIGINT NOT NULL,next_at BIGINT NOT NULL,changed BIGINT NOT NULL,status TEXT NOT NULL,seen INTEGER NOT NULL DEFAULT 0)',
    )
    await rows(
      "CREATE UNIQUE INDEX IF NOT EXISTS watch_once ON watches(account,generation,room,fingerprint) WHERE status='active'",
    )
    await rows('CREATE INDEX IF NOT EXISTS watch_due ON watches(status,next_at)')
    await rows(
      'CREATE TABLE IF NOT EXISTS push_devices (id TEXT PRIMARY KEY,account TEXT NOT NULL,generation TEXT NOT NULL,session TEXT NOT NULL,subscription TEXT NOT NULL)',
    )
    await rows(
      'CREATE TABLE IF NOT EXISTS personal_phones (device TEXT PRIMARY KEY,binding TEXT NOT NULL,account TEXT NOT NULL,generation TEXT NOT NULL,session TEXT NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE,name TEXT NOT NULL,tools TEXT NOT NULL,subscription TEXT NOT NULL,seen BIGINT NOT NULL)',
    )
  }
}
export async function closeDb() {
  local?.close()
  await pool?.end()
}
