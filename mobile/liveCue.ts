import { fromByteArray } from 'base64-js'

// A short rising fifth in the same format as live playback. No network fetch
// or second audio session while the microphone is open.
let cached: string | undefined
export function readyCue() {
  if (cached) return cached
  const rate = 24000
  const duration = 0.42
  const buffer = new Uint8Array(2 * rate * duration)
  const samples = new DataView(buffer.buffer)
  function bell(t: number, hz: number) {
    if (t <= 0) return 0
    const angle = t * hz * 2 * Math.PI
    const envelope = (1 - Math.exp(-t * 220)) * Math.exp(-t * 12)
    return envelope * (Math.sin(angle) + 0.13 * Math.sin(2.003 * angle))
  }
  for (let i = 0; i < buffer.length / 2; i++) {
    const t = i / rate
    const note = bell(t, 659.25) + 0.86 * bell(t - 0.095, 987.77)
    const fade = Math.min(1, (duration - t) / 0.05)
    samples.setInt16(i * 2, Math.round(6700 * note * fade), true)
  }
  cached = fromByteArray(buffer)
  return cached
}
