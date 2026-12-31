import { readFileSync, writeFileSync, renameSync, rmSync, readdirSync, statSync } from 'node:fs'
import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto'
import { join } from 'node:path'
import { address } from './egress.mjs'

export const digest = (s) => createHash('sha256').update(s).digest('hex')
const day = 86400000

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
    const prefix = digest(owner) + '-'
    return readdirSync(this.dir)
      .filter((f) => f.startsWith(prefix) && f.endsWith('.bin'))
      .flatMap((f) => {
        try {
          const { origin, until } = this.get(owner, f.slice(prefix.length, -4))
          return [{ origin, until }]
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
    const cookies = state.cookies.filter(
      (c) =>
        c.domain === u.hostname ||
        (c.domain.startsWith('.') &&
          (u.hostname === c.domain.slice(1) || u.hostname.endsWith(c.domain))),
    )
    const origins = state.origins
      .filter((v) => v.origin === origin)
      .map((v) => ({
        origin: v.origin,
        localStorage: v.localStorage.filter(
          (p) => !/(password|passcode|passwd|otp|secret|credit.card)/i.test(p.name),
        ),
      }))
    // Only explicit session credentials, never arbitrary form drafts or the full tab.
    const session = (state.session || []).filter(
      ([k, v]) =>
        typeof k === 'string' &&
        typeof v === 'string' &&
        /token|auth|session|logged.?in/i.test(k) &&
        !/password|passcode|passwd|otp|secret|credit.card|draft/i.test(k) &&
        !/"(?:password|passwd|passcode|otp|secret)"\s*:/i.test(v),
    )
    if (!cookies.length && !session.length && !origins.some((v) => v.localStorage.length))
      throw Error('empty')
    const data = Buffer.from(
      JSON.stringify({
        origin,
        until: Date.now() + days * day,
        state: { cookies, origins },
        session,
      }),
    )
    if (data.length > 1500000) throw Error('limit')
    const list = this.list(owner)
    if (!list.some((v) => v.origin === origin) && list.length >= 8) throw Error('limit')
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
