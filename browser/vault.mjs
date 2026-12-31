import { readFileSync, writeFileSync, renameSync, rmSync, readdirSync, statSync } from 'node:fs'
import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto'
import { join } from 'node:path'
import { address } from './egress.mjs'

export const digest = (s) => createHash('sha256').update(s).digest('hex')
const day = 86400000
// Preserve Chrome's host-only/domain distinction, path and partition.
export const cookieId = (c) => JSON.stringify([c.domain, c.path, c.name, c.partitionKey])
export const applies = (c, host) =>
  c.domain === host ||
  (c.domain.startsWith('.') && (host === c.domain.slice(1) || host.endsWith(c.domain)))
export const valid = (c) => c.expires == null || c.expires < 0 || c.expires * 1000 > Date.now()
const localOf = (entries) =>
  entries.filter((p) => !/(password|passcode|passwd|otp|secret|credit.card)/i.test(p.name))
// Only explicit session credentials, never arbitrary form drafts or the full tab.
const sessionOf = (entries = []) =>
  entries.filter(
    ([k, v]) =>
      typeof k === 'string' &&
      typeof v === 'string' &&
      /token|auth|session|logged.?in/i.test(k) &&
      !/password|passcode|passwd|otp|secret|credit.card|draft/i.test(k) &&
      !/"(?:password|passwd|passcode|otp|secret)"\s*:/i.test(v),
  )
export const stored = (local, session) => ({
  local: new Map(localOf(local).map(({ name, value }) => [name, value])),
  session: new Map(sessionOf(session)),
})
// Apply just this page's edits, and only if the saved value is still the one
// the page saw. A stale page cannot overwrite another chat's renewal or logout.
function mergeStorage(saved, before, after) {
  let dirty = false
  for (const [key, value] of after) {
    if (before.get(key) === value || saved.get(key) !== before.get(key)) continue
    saved.set(key, value)
    dirty = true
  }
  for (const [key, value] of before) {
    if (!after.has(key) && saved.get(key) === value) dirty = saved.delete(key) || dirty
  }
  return dirty
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Save only first-party session data for an exact origin. No screenshots, passwords,
// page contents, history, or third-party identity-provider sessions are archived.
export class Vault {
  constructor(dir, key) {
    this.dir = dir
    this.key = key
  }
  name(owner, origin) {
    return join(this.dir, digest(owner) + '-' + digest(origin) + '.bin')
  }
  forget(owner, origin) {
    rmSync(this.name(owner, origin), { force: true })
  }
  prune() {
    for (const file of readdirSync(this.dir)) {
      if (!/^[0-9a-f]{64}-[0-9a-f]{64}\.(bin|tmp)$/.test(file)) continue
      const path = join(this.dir, file)
      if (file.endsWith('.tmp')) {
        rmSync(path, { force: true })
        continue
      }
      if (statSync(path).mtimeMs > Date.now() - day) continue
      try {
        this.read(file.slice(0, 64), file.slice(65, -4))
      } catch (e) {
        if (e.message === 'expired') rmSync(path, { force: true })
      }
    }
  }
  get(owner, key) {
    return this.read(digest(owner), key)
  }
  read(ownerHash, key) {
    if (!/^[0-9a-f]{64}$/.test(ownerHash)) throw Error('address')
    if (!/^[0-9a-f]{64}$/.test(key)) throw Error('address')
    const file = join(this.dir, ownerHash + '-' + key + '.bin')
    const bytes = readFileSync(file)
    const c = createDecipheriv('aes-256-gcm', this.key, bytes.subarray(0, 12))
    c.setAAD(Buffer.from(ownerHash + key))
    c.setAuthTag(bytes.subarray(12, 28))
    const data = JSON.parse(Buffer.concat([c.update(bytes.subarray(28)), c.final()]).toString())
    if (digest(data.origin) !== key || data.until <= Date.now()) throw Error('expired')
    return data
  }
  list(owner) {
    return this.entries(owner).map(({ origin, until }) => ({ origin, until }))
  }
  entries(owner) {
    const prefix = digest(owner) + '-'
    return readdirSync(this.dir)
      .filter((f) => f.startsWith(prefix) && f.endsWith('.bin'))
      .flatMap((f) => {
        try {
          return [this.get(owner, f.slice(prefix.length, -4))]
        } catch {
          return []
        }
      })
  }
  find(owner, origin) {
    try {
      return this.get(owner, digest(origin))
    } catch (e) {
      if (e.code === 'ENOENT' || e.message === 'expired') return null
      throw e
    }
  }
  put(owner, origin, state, days = 7) {
    if (![1, 7, 30].includes(days)) throw Error('limit')
    const u = address(origin)
    if (u.origin !== origin) throw Error('address')
    const cookies = state.cookies.filter((c) => applies(c, u.hostname) && valid(c))
    const origins = state.origins
      .filter((v) => v.origin === origin)
      .map((v) => ({
        origin: v.origin,
        localStorage: localOf(v.localStorage),
      }))
    const session = sessionOf(state.session)
    if (!cookies.length && !session.length && !origins.some((v) => v.localStorage.length))
      throw Error('empty')
    const list = this.list(owner)
    if (!list.some((v) => v.origin === origin) && list.length >= 24) throw Error('limit')
    const until = Date.now() + days * day
    this.write(owner, {
      origin,
      until,
      state: { cookies, origins },
      session,
    })
    return until
  }
  // Only a sign-in or a save by the user creates an entry or extends its lifetime.
  // Merge changes from live tabs against their last observed values. An idle
  // tab cannot roll back a token rotation or undo a logout in another chat.
  refreshCookies(owner, previous, current, allowed) {
    const changes = new Set([...previous.keys(), ...current.keys()])
    for (const key of changes) if (same(previous.get(key), current.get(key))) changes.delete(key)
    if (!changes.size) return
    const entries = this.entries(owner)
    const stored = this.profile(owner, entries).cookies
    for (const key of changes) if (!same(stored.get(key), previous.get(key))) changes.delete(key)
    for (const entry of entries) {
      if (allowed.get(entry.origin) !== entry.until) continue
      const host = new URL(entry.origin).hostname
      const cookies = new Map(entry.state.cookies.map((c) => [cookieId(c), c]))
      let dirty = false
      for (const key of changes) {
        const before = previous.get(key)
        const next = current.get(key)
        if (!applies(next || before, host) || (before && !cookies.has(key))) continue
        if (next && valid(next)) cookies.set(key, next)
        else cookies.delete(key)
        dirty = true
      }
      if (dirty) {
        entry.state.cookies = [...cookies.values()]
        if (
          !cookies.size &&
          !entry.session?.length &&
          !entry.state.origins.some((site) => site.localStorage.length)
        )
          this.forget(owner, entry.origin)
        else this.write(owner, entry)
      }
    }
  }
  // Sites that keep their sign-in in page storage renew it there. The entry keeps its lifetime.
  refreshStorage(owner, origin, until, before, after) {
    const entry = this.find(owner, origin)
    if (!entry || entry.until !== until) return
    const saved = stored(entry.state.origins[0]?.localStorage || [], entry.session)
    const localChanged = mergeStorage(saved.local, before.local, after.local)
    const sessionChanged = mergeStorage(saved.session, before.session, after.session)
    if (!localChanged && !sessionChanged) return
    const localStorage = Array.from(saved.local, ([name, value]) => ({ name, value }))
    entry.state.origins = localStorage.length ? [{ origin, localStorage }] : []
    entry.session = [...saved.session]
    if (!entry.state.cookies.length && !entry.session.length && !localStorage.length)
      this.forget(owner, origin)
    else this.write(owner, entry)
  }
  // Never expose this profile through info/status or to a model. Only cookies
  // travel with requests. Storage and page grants stay scoped to the origin.
  profile(owner, entries = this.entries(owner)) {
    const cookies = new Map()
    const allowed = new Map()
    for (const entry of entries.sort((a, b) => (a.updated || 0) - (b.updated || 0))) {
      allowed.set(entry.origin, entry.until)
      for (const c of entry.state.cookies) if (valid(c)) cookies.set(cookieId(c), c)
    }
    return { cookies, allowed }
  }
  write(owner, entry) {
    const { origin } = entry
    const data = Buffer.from(JSON.stringify({ ...entry, updated: Date.now() }))
    if (data.length > 1500000) throw Error('limit')
    const iv = randomBytes(12),
      c = createCipheriv('aes-256-gcm', this.key, iv)
    c.setAAD(Buffer.from(digest(owner) + digest(origin)))
    const body = Buffer.concat([c.update(data), c.final()])
    const file = this.name(owner, origin)
    const tmp = file.replace(/\.bin$/, '.tmp')
    writeFileSync(tmp, Buffer.concat([iv, c.getAuthTag(), body]), { mode: 0o600 })
    renameSync(tmp, file)
  }
}
