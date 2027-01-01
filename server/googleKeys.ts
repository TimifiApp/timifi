import { readFile } from 'node:fs/promises'
import { verify } from 'node:crypto'
import { createLocalJWKSet, createRemoteJWKSet, type JWTVerifyGetKey } from 'jose'
import { z } from 'zod'

const endpoint = 'https://www.googleapis.com/oauth2/v3/certs'
const remote = createRemoteJWKSet(new URL(endpoint), { timeoutDuration: 5500, cooldownDuration: 30000 })
export class GoogleKeysUnavailable extends Error {}
const direct: JWTVerifyGetKey = async (header, token) => {
  try {
    return await remote(header, token)
  } catch (e) {
    const code = (e as { code?: string })?.code
    if (code === 'ERR_JWKS_NO_MATCHING_KEY' || code === 'ERR_JOSE_NOT_SUPPORTED') throw e
    throw new GoogleKeysUnavailable()
  }
}
const envelope = z.strictObject({ payload: z.string().max(24000), signature: z.string().length(88) })
const snapshot = z.strictObject({
  source: z.literal(endpoint),
  fetched: z.int().positive(),
  expires: z.int().positive(),
  keys: z
    .array(
      z.strictObject({
        kty: z.literal('RSA'),
        kid: z.string().min(1).max(128),
        use: z.literal('sig'),
        alg: z.literal('RS256'),
        n: z.string().regex(/^[a-zA-Z0-9_-]{342,1400}$/),
        e: z.literal('AQAB'),
      }),
    )
    .min(1)
    .max(12),
})
export function readSnapshot(data: string, pem: string, now = Date.now()) {
  if (Buffer.byteLength(data) > 32000) throw Error('Oversized key snapshot')
  const { signature, payload } = envelope.parse(JSON.parse(data))
  if (!verify(null, Buffer.from(payload), pem, Buffer.from(signature, 'base64')))
    throw Error('Untrusted snapshot')
  const parsed = snapshot.parse(JSON.parse(payload))
  if (
    parsed.fetched > now + 90000 ||
    parsed.expires <= now ||
    parsed.expires <= parsed.fetched ||
    parsed.expires - parsed.fetched > 86400000
  )
    throw Error('Expired or future key snapshot')
  return parsed
}
// This pinned signer is provisioned outside the repository. Only public Google keys are mirrored.
let cache: { source: string; expires: number; resolve: ReturnType<typeof createLocalJWKSet> } | undefined
export const googleKeys: JWTVerifyGetKey = async (header, token) => {
  const file = process.env.TIMIFI_GOOGLE_KEY_SNAPSHOT
  const signer = process.env.TIMIFI_GOOGLE_KEY_SIGNER
  if (!file || !signer) return direct(header, token)
  let local
  try {
    const [data, pem] = await Promise.all([readFile(file, 'utf8'), readFile(signer, 'utf8')])
    const source = data + '\n' + pem
    if (!cache || cache.source !== source || cache.expires <= Date.now()) {
      const { keys, expires } = readSnapshot(data, pem)
      cache = { source, expires, resolve: createLocalJWKSet({ keys }) }
    }
    local = cache.resolve
  } catch {
    // A missing, untrusted or expired cache may only fall back to Google's own TLS endpoint.
    return direct(header, token)
  }
  return local(header, token)
}
