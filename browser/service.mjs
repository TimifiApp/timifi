import { createServer, connect } from 'node:net'
import { createServer as http } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { chromium } from 'playwright-core'
import { Vault } from './vault.mjs'
import { Engine } from './engine.mjs'
import { tunnelPath } from './egress.mjs'
import { once } from 'node:events'

export async function relay() {
  const server = createServer((client) => {
    const peer = connect(tunnelPath)
    const close = () => {
      client.destroy()
      peer.destroy()
    }
    for (const socket of [peer, client]) {
      socket.on('error', close)
      socket.on('close', close)
    }
    client.pipe(peer).pipe(client)
  })
  server.maxConnections = 104
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server
}
export function launch(server) {
  return chromium.launch({
    headless: true,
    chromiumSandbox: true,
    executablePath: '/opt/google/chrome/chrome',
    proxy: { server: 'http://127.0.0.1:' + server.address().port },
    timeout: 12500,
    args: [
      '--disable-quic',
      '--disable-background-networking',
      '--disable-dev-shm-usage',
      '--proxy-bypass-list=<-loopback>',
      '--disable-gpu',
      '--lang=fa-IR',
    ],
  })
}
if (import.meta.main) {
  process.umask(0o007)
  const folder = '/var/lib/timifi-browser'
  const key = folder + '/key'
  try {
    writeFileSync(key, randomBytes(32), { flag: 'wx', mode: 0o600 })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  const server = await relay()
  const engine = new Engine(() => launch(server), new Vault(folder, readFileSync(key)))
  setInterval(() => engine.dispatch({ op: 'prune' }).catch(() => {}), 30000).unref()
  const service = http({ requestTimeout: 8000 }, async (req, res) => {
    res.setHeader('content-type', 'application/json')
    try {
      if (req.method !== 'POST' || req.url !== '/' || Number(req.headers['content-length']) > 16000)
        throw Error('request')
      let data = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        data += chunk
        if (data.length > 16000) throw Error('request')
      }
      // If a renderer stops responding, discard ephemeral tabs and let systemd recover.
      const watchdog = setTimeout(() => process.exit(1), 42000)
      try {
        const result = await engine.dispatch(JSON.parse(data))
        res.end(JSON.stringify(result))
      } finally {
        clearTimeout(watchdog)
      }
    } catch (e) {
      const safe = [
        'busy',
        'tabs',
        'address',
        'gone',
        'other',
        'locked',
        'stale',
        'empty',
        'private',
        'limit',
        'loading',
        'expired',
      ]
      res.end(JSON.stringify({ error: safe.includes(e.message) ? e.message : 'failed' }))
    }
  })
  service.listen('/run/timifi-browser/control.sock')
}
