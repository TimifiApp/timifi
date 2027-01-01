// A phone's speaker can leak into its microphone even with device AEC enabled.
// Compare short frames with this connection's own outgoing speech before VAD.
// Both directions are 24 kHz mono PCM16. Use 4 kHz for the comparison only.
const perMs = 4
const delay = 1400 * perMs
const capacity = 16000 * perMs

// The native player queues PCM and has no playback acknowledgement. Generation
// can finish seconds before the last sample reaches the speaker. Keep the input
// closed for that queue and a short allowance for network and device latency.
export class LivePlayback {
  private until = 0

  enqueue(bytes: number, now: number) {
    this.until = Math.max(now, this.until) + bytes / 48
  }

  remaining(now: number) {
    return this.until ? Math.max(0, Math.ceil(this.until + 600 - now)) : 0
  }
}

function samples(pcm: Buffer) {
  const out = new Float32Array(Math.floor(pcm.length / 12))
  for (let i = 0; i < out.length; i++) {
    let sum = 0
    for (let j = 0; j < 12; j += 2) sum += pcm.readInt16LE(i * 12 + j)
    out[i] = sum / 6
  }
  return out
}

export class LiveEcho {
  // Mirrored ring allows contiguous reads across wraparound. Model audio can
  // arrive much faster than playback, so match by playout time, not arrival.
  private ring = new Float32Array(2 * capacity)
  private start = 0
  private end = 0
  private voice = 0

  output(pcm: Buffer, now: number) {
    const tick = now * perMs
    if (tick > this.end) {
      if (tick - this.end >= delay) this.start = this.end = tick
      else while (this.end < tick) this.push(0)
    }
    for (const sample of samples(pcm)) this.push(sample)
    this.start = Math.max(this.start, this.end - capacity)
  }

  private push(value: number) {
    const index = this.end++ % capacity
    this.ring[index] = this.ring[index + capacity] = value
  }

  // The client flushes its speaker queue as soon as a real interruption starts.
  interrupt() {
    if (this.end) this.ring.fill(0)
    this.start = this.end = 0
  }

  filter(pcm: Buffer, now: number) {
    const input = samples(pcm)
    const n = input.length
    if (n < 60) return pcm
    let energy = 0
    for (const value of input) energy += value * value
    const level = Math.sqrt(energy / n)
    const tick = now * perMs
    if (!this.end || tick > this.end + delay) {
      if (this.end) this.interrupt()
      if (level > 80) this.voice = Math.max(this.voice * 0.97, level)
      return pcm
    }

    // Suppress quiet residual noise only during likely playback. Keep the
    // same duration of silence so turn detection still receives its clock.
    if (level < Math.max(55, Math.min(550, this.voice * 0.18))) return Buffer.alloc(pcm.length)
    const first = Math.max(this.start, tick - delay - n)
    const last = Math.min(this.end - n, tick + 40 * perMs)
    if (last < first) return pcm
    const base = first % capacity
    const ref = this.ring
    let power = 0
    for (let i = 0; i < n; i++) power += ref[base + i] ** 2
    // Normalized cross-correlation is insensitive to gain and polarity.
    // Independent speech can still interrupt the assistant during playback.
    for (let at = base; at <= base + last - first; at++) {
      if (power > n * 40 ** 2) {
        let dot = 0
        for (let i = 0; i < n; i++) dot += input[i] * ref[at + i]
        if (dot * dot >= 0.61 ** 2 * energy * power) return Buffer.alloc(pcm.length)
      }
      power += ref[at + n] ** 2 - ref[at] ** 2
    }
    return pcm
  }
}
