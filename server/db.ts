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
  if (process.env.TIMIFI_ENV === 'personal') {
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
  }
}
export async function closeDb() {
  local?.close()
  await pool?.end()
}
