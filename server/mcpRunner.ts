import { Worker } from 'node:worker_threads'
import { toolTimeout } from './mcpNetwork.ts'
import { Rejected, type Operation, type SessionResult } from './mcpSession.ts'
// Bound SDK parsing, JSON Schema compilation and network calls independently of the API event loop.
let active = 0
export async function runSession(op: Operation, signal?: AbortSignal): Promise<SessionResult> {
  signal?.throwIfAborted()
  if (active >= 3) throw Error('MCP_BUSY')
  const worker = new Worker(new URL('./mcpSession.ts', import.meta.url), {
    env: process.env.TIMIFI_LOCAL_MCP === '1' ? { TIMIFI_LOCAL_MCP: '1' } : {},
    stdout: true,
    stderr: true,
    resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16 },
    workerData: { type: 'personal-mcp', op },
  })
  active++
  const abort = AbortSignal.any([
    AbortSignal.timeout(op.invoke ? toolTimeout + 25000 : 16500),
    ...(signal ? [signal] : []),
  ])
  let stop = () => {}
  try {
    return await new Promise<SessionResult>((resolve, reject) => {
      stop = () => reject(Error(abort.aborted ? 'MCP_TIMEOUT' : 'MCP_CONNECTION'))
      abort.addEventListener('abort', stop, { once: true })
      worker.once('error', stop)
      worker.once('exit', stop)
      worker.once('message', (m) =>
        m.value
          ? resolve(m.value)
          : reject(m.detail ? new Rejected(m.reason, m.detail) : Error(m.reason)),
      )
    })
  } finally {
    abort.removeEventListener('abort', stop)
    await worker.terminate().catch(() => {})
    active--
  }
}
