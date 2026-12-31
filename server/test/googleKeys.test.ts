import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SignJWT, jwtVerify } from 'jose'
import { googleKeys, readSnapshot } from '../googleKeys.ts'

test('only trusted, live Google key snapshots are used locally', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'timifi-snapshot-'))
  const file = join(dir, 'keys.json'),
    signer = join(dir, 'signer.pem')
  const oldFile = process.env.TIMIFI_GOOGLE_KEY_SNAPSHOT,
    oldSigner = process.env.TIMIFI_GOOGLE_KEY_SIGNER
  t.after(() => {
    if (oldFile === undefined) delete process.env.TIMIFI_GOOGLE_KEY_SNAPSHOT
    else process.env.TIMIFI_GOOGLE_KEY_SNAPSHOT = oldFile
    if (oldSigner === undefined) delete process.env.TIMIFI_GOOGLE_KEY_SIGNER
    else process.env.TIMIFI_GOOGLE_KEY_SIGNER = oldSigner
    rmSync(dir, { recursive: true, force: true })
  })
  const pair = generateKeyPairSync('ed25519')
  const pem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const key = { ...rsa.publicKey.export({ format: 'jwk' }), kid: 'fixture', use: 'sig', alg: 'RS256' }
  const now = Date.now()
  const payload = JSON.stringify({
    source: 'https://www.googleapis.com/oauth2/v3/certs',
    fetched: now,
    expires: now + 60000,
    keys: [key],
  })
  const signature = sign(null, Buffer.from(payload), pair.privateKey).toString('base64')
  const data = JSON.stringify({ payload, signature })
  assert.throws(() => readSnapshot(data, pem, now + 60000), /Expired/)
  assert.throws(() => readSnapshot(data, pem, now - 120000), /future/)
  assert.throws(
    () => readSnapshot(JSON.stringify({ payload: payload + ' ', signature }), pem),
    /Untrusted/,
  )
  assert.throws(
    () =>
      readSnapshot(
        data,
        generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' }).toString(),
      ),
    /Untrusted/,
  )
  writeFileSync(file, data)
  writeFileSync(signer, pem)
  process.env.TIMIFI_GOOGLE_KEY_SNAPSHOT = file
  process.env.TIMIFI_GOOGLE_KEY_SIGNER = signer
  const token = await new SignJWT({ sub: 'fixture' })
    .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
    .sign(rsa.privateKey)
  assert.equal((await jwtVerify(token, googleKeys)).payload.sub, 'fixture')
  const other = await new SignJWT({})
    .setProtectedHeader({ alg: 'RS256', kid: 'other' })
    .sign(rsa.privateKey)
  await assert.rejects(jwtVerify(other, googleKeys), { code: 'ERR_JWKS_NO_MATCHING_KEY' })
})
