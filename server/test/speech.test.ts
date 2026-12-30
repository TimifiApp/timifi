import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { settings } from '../config.ts'
import { available, offlineSpeech, shutdownSpeech, warmSpeech } from '../localSpeech.ts'

test('local voice model can only be assigned to speech', () => {
  const config = settings.parse(JSON.parse(readFileSync('settings.example.json', 'utf8')))
  config.models.nava = { baseUrl: 'local:nava', model: 'nava-nano-q8' }
  config.profiles.jeweler.speech = 'nava'
  assert.equal(settings.safeParse(config).success, true)
  config.profiles.jeweler.chat = 'nava'
  assert.equal(settings.safeParse(config).success, false)
  config.profiles.jeweler.chat = null
  config.models.nava.key = 'TIMIFI_KEY_CHAT'
  assert.equal(settings.safeParse(config).success, false)
})

// Exercise the real process when installed, without user audio or an API key.
test(
  'local ASR distinguishes silence and invalid media and bounds the queue',
  {
    skip: !available(),
    timeout: 45000,
  },
  async (t) => {
    t.after(() => shutdownSpeech())
    const wav = Buffer.alloc(44 + 32000)
    wav.write('RIFF')
    wav.writeUInt32LE(wav.length - 8, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(1, 22)
    wav.writeUInt32LE(16000, 24)
    wav.writeUInt32LE(32000, 28)
    wav.writeUInt16LE(2, 32)
    wav.writeUInt16LE(16, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(wav.length - 44, 40)
    warmSpeech()
    const bad = Buffer.from('invalid file')
    await Promise.all([
      assert.rejects(offlineSpeech(wav), /NO_SPEECH/),
      assert.rejects(offlineSpeech(bad), /DECODE/),
      assert.rejects(offlineSpeech(wav), /NO_SPEECH/),
      assert.rejects(offlineSpeech(bad), /DECODE/),
      assert.rejects(offlineSpeech(wav), /SPEECH_BUSY/),
    ])
  },
)
