import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import { generateSync } from 'otplib'

process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-access-'))
process.env.TIMIFI_ENV = 'personal'
process.env.TIMIFI_OTP_KEY_FILE = join(process.env.TIMIFI_DATA, 'test.key')
writeFileSync(process.env.TIMIFI_OTP_KEY_FILE, randomBytes(32))
for (const k of ['DATABASE_URL', 'NODE_ENV', 'TIMIFI_CONFIG', 'TIMIFI_DB']) delete process.env[k]
const { save } = await import('../config.ts')
const { one, init, closeDb } = await import('../db.ts')
const { api, pairCode } = await import('../api.ts')
const origin = 'https://timifi.ir'

test('owner enrolment, one-use codes and WebAuthn sign-in', async (t) => {
  await init()
  save(
    JSON.parse(
      readFileSync(
        new URL('../../infrastructure/personal/settings.personal.json', import.meta.url),
        'utf8',
      ),
    ),
  )
  const app = api()
  t.after(async () => {
    await app.close()
    await closeDb()
  })
  const post = (path: string, payload: object = {}, token = '', site = origin) =>
    app.inject({
      method: 'POST',
      url: '/v1/' + path,
      payload,
      headers: { origin: site, ...(token ? { authorization: 'Bearer ' + token } : {}) },
    })
  const pair = async () => (await post('pair', { pin: (await pairCode('owner')).pin })).json().token
  const session = await pair()
  assert.ok(session)
  assert.equal((await post('access/setup')).statusCode, 401)
  const { image, secret } = (await post('access/setup', {}, session)).json()
  assert.ok(image.startsWith('data:image/png;base64,'))
  const current = generateSync({ secret })
  assert.equal((await post('access/confirm', { code: current }, await pair())).statusCode, 409)
  const confirm = await post('access/confirm', { code: current }, session)
  assert.equal(confirm.statusCode, 200)
  const { backups } = confirm.json()
  assert.equal(backups.length, 6)
  const row = await one('SELECT * FROM personal_otp')
  assert.ok(!row.secret.includes(secret) && !row.backups.includes(backups[0]))
  assert.equal((await post('access/setup', {}, session)).statusCode, 409)
  assert.equal((await post('login/code', { code: current })).statusCode, 401)
  const oneUse = async (code: string) => {
    const login = () => post('login/code', { code })
    const both = await Promise.all([login(), login()])
    assert.deepEqual(both.map((r) => r.statusCode).sort(), [200, 401])
  }
  await oneUse(generateSync({ secret, epoch: (Number(row.last_step) + 1) * 30 }))
  await oneUse(backups[0])
  const access = () => app.inject({ url: '/v1/access', headers: { authorization: 'Bearer ' + session } })
  const details = await access()
  assert.equal(details.json().otp, true)
  assert.ok(!details.body.includes(secret) && !details.body.includes(backups[1]))
  await t.test(
    'enrol a synthetic resident credential, sign in, revoke and check challenge reuse',
    async () => {
      // Independent test key and valid WebAuthn "none" attestation. No external authenticator.
      const hash = (v: string | Buffer) => createHash('sha256').update(v).digest()
      const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
      const { x, y } = publicKey.export({ format: 'jwk' })
      const cose = isoCBOR.encode(
        new Map<number, number | Uint8Array>([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, Buffer.from(x!, 'base64url')],
          [-3, Buffer.from(y!, 'base64url')],
        ]),
      )
      const key = randomBytes(32),
        id = key.toString('base64url')
      const rp = hash('timifi.ir')
      const client = (type: string, challenge: string) =>
        Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
      const reg = (await post('access/options', {}, session)).json()
      assert.equal(reg.options.authenticatorSelection.userVerification, 'required')
      const attested = Buffer.concat([
        rp,
        Buffer.from([0x45, 0, 0, 0, 0]),
        Buffer.alloc(16),
        Buffer.from([0, 32]),
        key,
        cose,
      ])
      const attObj = isoCBOR.encode(
        new Map([
          ['fmt', 'none' as any],
          ['attStmt', new Map()],
          ['authData', attested],
        ]),
      )
      const registration = {
        id: reg.id,
        response: {
          id,
          rawId: id,
          type: 'public-key',
          clientExtensionResults: {},
          response: {
            attestationObject: Buffer.from(attObj).toString('base64url'),
            clientDataJSON: client('webauthn.create', reg.options.challenge).toString('base64url'),
          },
        },
      }
      assert.equal((await post('access/register', registration, session)).statusCode, 200)
      assert.equal((await post('access/register', registration, session)).statusCode, 400)
      assert.equal((await access()).json().keys.length, 1)
      const auth = (await post('login/options')).json()
      const data = client('webauthn.get', auth.options.challenge)
      const a = Buffer.concat([rp, Buffer.from([5, 0, 0, 0, 1])])
      const signed = sign('sha256', Buffer.concat([a, hash(data)]), privateKey)
      const authBody = {
        id: auth.id,
        response: {
          id,
          rawId: id,
          type: 'public-key',
          clientExtensionResults: {},
          response: {
            clientDataJSON: data.toString('base64url'),
            authenticatorData: a.toString('base64url'),
            signature: signed.toString('base64url'),
            userHandle: reg.options.user.id,
          },
        },
      }
      assert.equal((await post('login/passkey', authBody)).statusCode, 200)
      assert.equal((await post('login/passkey', authBody)).statusCode, 401)
      assert.equal((await post('access/remove', { id }, session)).statusCode, 200)
      assert.equal((await access()).json().keys.length, 0)
    },
  )
})
