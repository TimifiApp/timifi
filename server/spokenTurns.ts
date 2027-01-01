import { WebSocket } from 'ws'
import { consult, type voiceThread, type VoiceScope } from './voiceThread.ts'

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
  }

  observe(e: any) {
    if (this.busy) return
    switch (e.type) {
      case 'input_audio_buffer.speech_started':
        this.item = ''
        this.text = ''
        this.committed = false
        this.answer = ''
        break
      case 'input_audio_buffer.committed':
        if (typeof e.item_id !== 'string' || !e.item_id || this.finished.has(e.item_id)) return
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
      if (this.committed && !this.handled && this.text && this.answer) {
        this.handled = true
        void this.thread
          .save(this.scope, this.text, this.answer)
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
