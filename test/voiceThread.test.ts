import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'

process.env.TIMIFI_ENV = 'personal'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'voice-thread-'))
for (const k of ['DATABASE_URL', 'TIMIFI_DB', 'TIMIFI_CONFIG', 'NODE_ENV', 'TIMIFI_BROWSER'])
  delete process.env[k]
const { context, save } = await import('../config.ts')
const { init, closeDb, one, rows } = await import('../db.ts')
const { voiceThread } = await import('../voiceThread.ts')
const { SpokenTurns, pcmWave } = await import('../spokenTurns.ts')
const { change } = await import('../preferences.ts')
const { step } = await import('../worker.ts')

test('voice shares scoped text history, model selection, approvals and device binding', async (t) => {
  await init()
  t.after(closeDb)
  save(
    JSON.parse(
      readFileSync(
        new URL('../../infrastructure/personal/settings.personal.json', import.meta.url),
        'utf8',
      ),
    ),
  )
  const scope = {
    account: 'owner',
    generation: context('owner').generation,
    room: randomUUID(),
    digest: 'fixture',
    phone: { device: randomUUID(), tools: ['contacts'] },
  }
  await rows(
    'INSERT INTO sessions(digest,account,expires) VALUES(?,?,?)',
    scope.digest,
    scope.account,
    Date.now() + 60000,
  )
  await change('owner', {
    revision: 0,
    patch: { assistantName: 'Luna', modelChoice: 'gpt-6.1-terra' },
  })
  await voiceThread.save(scope, 'my previous message', 'previous reply')
  await voiceThread.save({ ...scope, room: randomUUID() }, 'unrelated', 'another room')
  const prompt = await voiceThread.instructions(scope)
  assert.match(prompt, /Luna/)
  assert.match(prompt, /previous reply/)
  assert.doesNotMatch(prompt, /another room/)
  await change('owner', { revision: 1, patch: { context: false } })
  assert.doesNotMatch(await voiceThread.instructions(scope), /previous reply/)
  await assert.rejects(voiceThread.save({ ...scope, generation: 'wrong' }, 'x', 'y'))
  await assert.rejects(voiceThread.save(scope, 'Bearer private-secret', 'x'))
  let id = ''
  const result = await voiceThread.consult(
    scope,
    'look up my calendar',
    AbortSignal.timeout(5000),
    (job) => {
      id = job
      void step(async () => ({ text: 'meeting at ten', blocks: [] }))
    },
  )
  assert.deepEqual(result, { status: 'done', answer: 'meeting at ten' })
  const row = await one('SELECT * FROM jobs WHERE id=?', id)
  assert.equal(row.room, scope.room)
  assert.equal(JSON.parse(row.inference).modelChoice, 'gpt-6.1-terra')
  assert.equal(JSON.parse(row.payload).phone.localSession, scope.digest)
  const seen: boolean[] = []
  const approval = await voiceThread.consult(
    scope,
    'send the report',
    AbortSignal.timeout(5000),
    (job, review) => {
      seen.push(review)
      if (!review) void rows("UPDATE jobs SET status='review' WHERE id=?", job)
    },
  )
  assert.equal(approval.status, 'review')
  assert.deepEqual(seen, [false, true])
  const reviews: boolean[] = []
  const continued = await voiceThread.consult(
    { ...scope, inlineReview: true },
    'share the file',
    AbortSignal.timeout(5000),
    (job, review) => {
      reviews.push(review)
      if (!review)
        void rows("UPDATE jobs SET status='review',until_at=? WHERE id=?", Date.now() + 60000, job)
      else
        void rows(
          "UPDATE jobs SET status='done',output=? WHERE id=?",
          JSON.stringify({ text: 'delivered' }),
          job,
        )
    },
  )
  assert.deepEqual(continued, { status: 'done', answer: 'delivered' })
  assert.deepEqual(reviews, [false, true])
  await rows('DELETE FROM sessions WHERE digest=?', scope.digest)
  assert.equal(await voiceThread.save(scope, 'revoked', 'no'), false)
  await assert.rejects(
    voiceThread.consult(scope, 'revoked', AbortSignal.timeout(2000), () => assert.fail()),
  )
})

test('live mono PCM is wrapped for the local recognizer without altering samples', () => {
  const original = Buffer.from([1, 2, 3, 4])
  const wav = pcmWave(original)
  assert.equal(wav.readUInt32LE(24), 24000)
  assert.equal(wav.readUInt16LE(22), 1)
  assert.equal(wav.readUInt32LE(40), original.length)
  assert.deepEqual(wav.subarray(44), original)
})

test('a tool can delegate only once and only with the transcript for the current speech item', async () => {
  const requests: string[] = []
  const outputs: any[] = []
  const scope = { account: 'a', generation: 'b', digest: 'c', room: randomUUID() }
  const socket = {
    readyState: WebSocket.OPEN,
    send: (raw: string) => outputs.push(JSON.parse(raw)),
  } as unknown as WebSocket
  const turns = new SpokenTurns(
    scope,
    {
      ...voiceThread,
      consult: async (_p, text) => {
        requests.push(text)
        return { status: 'done', answer: 'a verified answer' }
      },
    },
    socket,
    () => {},
    () => assert.fail(),
  )
  const call = (id: string) =>
    turns.complete({
      status: 'completed',
      output: [
        {
          type: 'function_call',
          call_id: id,
          name: 'consult_assistant',
          arguments: '{"text":"invented"}',
        },
      ],
    })
  turns.observe({ type: 'input_audio_buffer.committed', item_id: 'turn1' })
  turns.observe({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'wrong',
    transcript: 'stale',
  })
  call('bad')
  assert.equal(requests.length, 0)
  turns.observe({ type: 'input_audio_buffer.committed', item_id: 'turn2' })
  turns.observe({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'turn2',
    transcript: 'what is next?',
  })
  call('good')
  call('replay')
  await new Promise((resolve) => setImmediate(resolve))
  call('good')
  call('repeat')
  assert.deepEqual(requests, ['what is next?'])
  assert.match(outputs.at(-2).item.output, /verified answer/)
  assert.equal(outputs.at(-1).type, 'response.create')
  turns.stop()
})
