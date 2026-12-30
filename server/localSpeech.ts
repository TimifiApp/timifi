import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const speechRoot = resolve(process.env.TIMIFI_SPEECH_ROOT || 'data')
const exe = resolve(
  speechRoot,
  process.platform === 'win32' ? 'speech-env/Scripts/python.exe' : 'speech-env/bin/python',
)
const entry = resolve('speech/recognize.py')
export const available = () =>
  existsSync(exe) &&
  existsSync(entry) &&
  ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'].every((name) =>
    existsSync(resolve(speechRoot, 'nava/q8', name)),
  )

// Process one recording at a time. A single warm process keeps the CPU and RAM bounded.
// Credentials, transcripts and audio stay out of command lines, logs and temp files.
type Task = { bytes: Buffer; resolve: (s: string) => void; reject: (err: Error) => void }
let worker: ChildProcessWithoutNullStreams | undefined
const queue: Task[] = []
let current: Task | undefined, deadline: NodeJS.Timeout | undefined, idle: NodeJS.Timeout | undefined
function reset(child: ChildProcessWithoutNullStreams) {
  if (child !== worker) return
  worker = undefined
  clearTimeout(deadline)
  clearTimeout(idle)
  child.kill()
  current?.reject(Error('SPEECH_RUNTIME'))
  current = undefined
  if (queue.length) next()
}
function start() {
  const child = spawn(exe, ['-B', '-u', entry], {
    windowsHide: true,
    env: {
      SystemRoot: process.env.SystemRoot,
      PATH: process.env.PATH,
      TIMIFI_SPEECH_ROOT: speechRoot,
      OMP_NUM_THREADS: '2',
      OPENBLAS_NUM_THREADS: '1',
    },
  })
  worker = child
  child.stderr.resume()
  child.on('error', () => reset(child))
  child.on('exit', () => reset(child))
  child.stdin.on('error', () => reset(child))
  createInterface({ input: child.stdout }).on('line', (line) => {
    if (child !== worker || !current) return
    const job = current
    clearTimeout(deadline)
    try {
      const result = JSON.parse(line)
      if (typeof result.text !== 'string') throw Error()
      const text = result.text.trim()
      if (!text) job.reject(Error('NO_SPEECH'))
      else if (text.length > 3500) job.reject(Error('TOO_LONG'))
      else job.resolve(text)
    } catch {
      job.reject(Error('DECODE'))
    }
    current = undefined
    next()
  })
  return child
}
function next() {
  if (current) return
  clearTimeout(idle)
  current = queue.shift()
  if (!current) {
    idle = setTimeout(() => {
      if (worker && !current) reset(worker)
    }, 5 * 60_000)
    idle.unref()
    return
  }
  const child = worker ?? start()
  deadline = setTimeout(() => reset(child), 35000)
  const size = Buffer.alloc(4)
  size.writeUInt32BE(current.bytes.length)
  child.stdin.write(size)
  child.stdin.write(current.bytes)
}
export function offlineSpeech(bytes: Buffer) {
  return new Promise<string>((resolve, reject) => {
    if (!available()) return reject(Error('SPEECH_RUNTIME'))
    if (queue.length >= 3) return reject(Error('SPEECH_BUSY'))
    queue.push({ bytes, resolve, reject })
    next()
  })
}
// Start model loading while the user opens the app. No audio is sent on warm-up.
export function warmSpeech() {
  if (worker || !available()) return
  start()
  next()
}
export function shutdownSpeech() {
  for (const task of queue.splice(0)) task.reject(Error('SPEECH_RUNTIME'))
  if (worker) reset(worker)
}
