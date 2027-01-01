// Capture in the audio thread. The worklet passes one 40 ms PCM16 frame per message.
const processor = `class Capture extends AudioWorkletProcessor {
  constructor(){ super(); this.frame=new Int16Array(960); this.offset=0 }
  process(inputs) {
    const samples=inputs[0]?.[0]
    if (samples) for(const value of samples){
      this.frame[this.offset++]=Math.max(-32768, Math.min(32767, value*32768))
      if(this.offset===960){this.port.postMessage(this.frame);this.offset=0}
    }
    return true
  }
}
registerProcessor('timifi-input',Capture)`
export const liveSupported =
  typeof window !== 'undefined' && !!window.AudioContext && !!navigator.mediaDevices?.getUserMedia
export async function microphone() {}
export async function sound(send: (pcm: string) => void) {
  const ctx = new AudioContext({ sampleRate: 24000 })
  const src = URL.createObjectURL(new Blob([processor], { type: 'text/javascript' }))
  const playing = new Set<AudioBufferSourceNode>()
  let stream: MediaStream | undefined
  let start = 0
  const cut = () => {
    playing.forEach((n) => n.stop())
    playing.clear()
    start = 0
  }
  const close = () => {
    stream?.getTracks().forEach((t) => t.stop())
    cut()
    void ctx.close()
  }
  try {
    await ctx.resume()
    await ctx.audioWorklet.addModule(src)
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    })
    stream.getAudioTracks()[0].onended = () => send('')
    const input = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, 'timifi-input')
    node.port.onmessage = (e) => send(btoa(String.fromCharCode(...new Uint8Array(e.data.buffer))))
    input.connect(node).connect(ctx.destination)
    return {
      close,
      cut,
      mute(value: boolean) {
        stream!.getAudioTracks()[0].enabled = !value
      },
      play(data: string) {
        const raw = atob(data)
        const pcm = new Int16Array(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer)
        const buffer = ctx.createBuffer(1, pcm.length, 24000)
        const channel = buffer.getChannelData(0)
        for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.connect(ctx.destination)
        source.onended = () => playing.delete(source)
        playing.add(source)
        start = Math.max(start, ctx.currentTime)
        source.start(start)
        start += buffer.duration
      },
    }
  } catch (error) {
    close()
    throw error
  } finally {
    URL.revokeObjectURL(src)
  }
}
