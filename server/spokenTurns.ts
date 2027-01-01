import { available, offlineSpeech } from './localSpeech.ts'
import { WebSocket } from 'ws'
import { consult, type voiceThread, type VoiceScope } from './voiceThread.ts'

// Mono 24 kHz signed 16-bit little-endian samples, consumed in memory by Nava.
export function pcmWave(samples: Buffer) {
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.writeUInt32LE(samples.length + 36, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(24000, 24)
  header.writeUInt32LE(48000, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(samples.length, 40)
  return Buffer.concat([header, samples])
}

// Bind a tool request to a committed, transcribed user audio item. Never use
// text from a model's tool arguments as an authenticated user instruction.
export class SpokenTurns {
  private scope: VoiceScope
  private thread: typeof voiceThread
  private remote: WebSocket
  private emit: (event: string, data?: string) => void
  private close: () => void
  private controller = new AbortController()
  private item = ''
  private text = ''
  private answer = ''
  private handled = false
  private calls = new Set<string>()
  private finished = new Set<string>()
  private committed = false
  busy = false
  // Only the audio actually forwarded after echo suppression. Keep a short
  // pre-roll for VAD latency and discard the clip on every new utterance.
  private chunks: Buffer[] = []
  private length = 0
  private hearing = false
  private overflow = false
  private clip?: Buffer
  capture(base64: string) {
    if (this.scope.language !== 'fa' || this.busy || this.overflow) return
    const chunk = Buffer.from(base64, 'base64')
    if (!chunk.length) return
    this.chunks.push(chunk)
    this.length += chunk.length
    if (!this.hearing) {
      while (this.length > 72000 && this.chunks.length > 1)
        this.length -= this.chunks.shift()!.length
    } else if (this.length > 46 * 48000) {
      this.overflow = true
      this.chunks = []
      this.length = 0
    }
  }

  private async transcript(text: string) {
    const clip = this.clip
    this.clip = undefined
    if (!clip || !available()) return text
    try {
      return await offlineSpeech(clip)
    } catch {
      return text
    }
  }

  constructor(
    scope: VoiceScope,
    thread: typeof voiceThread,
    remote: WebSocket,
    emit: (type: string, data?: string) => void,
    close: () => void,
  ) {
    this.scope = scope
    this.thread = thread
    this.remote = remote
    this.emit = emit
    this.close = close
  }

  stop() {
    this.controller.abort()
    this.clip = undefined
    this.chunks = []
  }

  observe(e: any) {
    if (this.busy) return
    switch (e.type) {
      case 'input_audio_buffer.speech_started':
        this.hearing = true
        this.clip = undefined
        this.item = ''
        this.text = ''
        this.committed = false
        this.answer = ''
        break
      case 'input_audio_buffer.committed':
        if (typeof e.item_id !== 'string' || !e.item_id || this.finished.has(e.item_id)) return
        this.clip =
          this.hearing && !this.overflow && this.length >= 12000
            ? pcmWave(Buffer.concat(this.chunks, this.length))
            : undefined
        this.hearing = this.overflow = false
        this.chunks = []
        this.length = 0
        this.finished.add(e.item_id)
        this.item = e.item_id
        this.text = ''
        this.answer = ''
        this.committed = true
        this.handled = false
        break
      case 'conversation.item.input_audio_transcription.completed':
        if (
          this.committed &&
          e.item_id === this.item &&
          typeof e.transcript === 'string' &&
          e.transcript.length <= 3500
        )
          this.text = e.transcript.trim()
        break
      case 'response.output_audio_transcript.done':
      case 'response.audio_transcript.done':
        if (typeof e.transcript === 'string') this.answer = e.transcript
        break
    }
  }

  complete(response: any) {
    if (this.busy) return true
    if (response?.status !== 'completed') return false
    const calls = Array.isArray(response.output)
      ? response.output.filter((o: any) => o?.type === 'function_call')
      : []
    if (!calls.length) {
      if (this.committed && !this.handled && (this.text || this.clip) && this.answer) {
        this.handled = true
        const answer = this.answer
        const transcript = /[\u0600-\u06FF]/u.test(this.text)
          ? Promise.resolve(this.text)
          : this.transcript(this.text)
        this.clip = undefined
        void transcript
          .then((text) => (text ? this.thread.save(this.scope, text, answer) : false))
          .then((saved) => {
            if (saved && !this.controller.signal.aborted) this.emit('saved')
          })
          .catch(() => console.warn('Live history unavailable'))
      }
      return false
    }
    const call = calls[0]
    if (
      calls.length !== 1 ||
      call.name !== consult.name ||
      typeof call.call_id !== 'string' ||
      !call.call_id ||
      call.call_id.length > 256
    ) {
      this.close()
      return true
    }
    if (this.calls.has(call.call_id)) return true
    this.calls.add(call.call_id)
    if (this.handled) {
      // Never repeat a delegated action, including after a tool timeout.
      this.emit('end')
      return true
    }
    this.handled = true
    this.busy = true
    this.emit('working')
    void this.run(call.call_id, this.committed ? this.text : '').catch(this.close)
    return true
  }

  private async run(id: string, text: string) {
    const signal = this.controller.signal
    if (this.committed && this.clip) text = await this.transcript(text)
    if (signal.aborted) return
    const result = text
      ? await this.thread
          .consult(this.scope, text, signal, (job, review) => {
            if (!signal.aborted) this.emit(review ? 'review' : 'job', job)
          })
          .catch(() => ({
            status: 'unavailable',
            message: 'Could not verify the result. Check chat before retrying.',
          }))
      : {
          status: 'missing_speech',
          message: 'Ask the user to repeat or type this request. No action was taken.',
        }
    if (signal.aborted || this.remote.readyState !== WebSocket.OPEN) return
    this.remote.send(
      JSON.stringify({
        type: 'conversation.item.create',
        item: {
          type: 'function_call_output',
          call_id: id,
          output: JSON.stringify(result),
        },
      }),
    )
    this.busy = false
    this.remote.send(JSON.stringify({ type: 'response.create' }))
  }
}
