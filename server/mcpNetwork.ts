import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { networkInterfaces } from 'node:os'
import { readFileSync } from 'node:fs'
import { request } from 'node:https'
import ipaddr from 'ipaddr.js'

function ownAddresses(): string[] {
  try {
    return Object.values(networkInterfaces()).flatMap((entries) => entries?.map((e) => e.address) || [])
  } catch {
    // The hardened systemd services deliberately do not have AF_NETLINK.
    // Fail closed unless a root-provisioned snapshot of local addresses is available.
    const ips = readFileSync('/etc/timifi/personal/mcp-local-ips', 'utf8').trim().split(/\s+/)
    if (!ips.length || ips.some((ip) => !isIP(ip))) throw Error('MCP_ADDRESS')
    return ips
  }
}
export function publicIP(ip: string) {
  if (!isIP(ip)) return false
  const parsed = ipaddr.parse(ip)
  if (parsed.range() !== 'unicast') return false
  if (parsed.kind() === 'ipv6' && (parsed.toByteArray()[0] & 0xe0) !== 0x20) return false
  return !ownAddresses().some(
    (entry) => ipaddr.parse(entry).toNormalizedString() === parsed.toNormalizedString(),
  )
}

// The local operator may pin only the canonical TLS MCP routes, never a
// user-provided destination, redirects, or other services on this machine.
function hub(value: string) {
  return (
    process.env.TIMIFI_LOCAL_MCP === '1' &&
    /^https:\/\/mcp\.timifi\.ir\/(?:[a-z][a-z0-9-]{1,39}\/)?mcp$/.test(value)
  )
}

export function endpoint(value: string) {
  if (!/^https:\/\//i.test(value) || /[\s\\?#@\x00-\x1F]/.test(value) || value.length > 600)
    throw Error('MCP_ADDRESS')
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash)
    throw Error('MCP_ADDRESS')
  if (hub(value)) return url
  const host = url.hostname
  if (
    !host.includes('.') ||
    host.endsWith('.') ||
    /(?:^|\.)(local|localhost|test|internal|invalid|home|onion|lan|timifi\.ir)$/i.test(host) ||
    (isIP(host) && !publicIP(host))
  )
    throw Error('MCP_ADDRESS')
  return url
}

// Resolve once per session. Pin the TCP peer, preserve the original TLS name and Host.
// The transport has no proxy, cookie jar, OAuth discovery or redirects.
// The HTTP transport must outlive the protocol deadline, including long-polling tools.
export const toolTimeout = 65000
export async function lockedFetch(url: URL): Promise<typeof fetch> {
  const local = hub(url.href)
  const addresses = local
    ? [{ address: '127.0.0.1', family: 4 }]
    : await lookup(url.hostname, { all: true })
  if (!addresses.length || (!local && addresses.some((a) => !publicIP(a.address))))
    throw Error('MCP_ADDRESS')
  const address = (addresses.find((a) => a.family === 4) || addresses[0]).address
  return async (target, init = {}) => {
    if (String(target) !== url.href) throw Error('MCP_ADDRESS')
    // No unsolicited server events. POST still accepts both JSON and SSE responses.
    if (init.method === 'GET') return new Response(null, { status: 405 })
    if (!['POST', 'DELETE'].includes(init.method || '')) throw Error('MCP_ADDRESS')
    const headers = new Headers(init.headers)
    headers.set('host', url.host)
    headers.set('accept-encoding', 'identity')
    headers.set('connection', 'close')
    const invocation =
      init.method === 'POST' &&
      typeof init.body === 'string' &&
      JSON.parse(init.body)?.method === 'tools/call'
    return new Promise<Response>((resolve, reject) => {
      const req = request(
        {
          hostname: address,
          port: 443,
          method: init.method,
          path: url.pathname,
          headers: Object.fromEntries(headers),
          servername: isIP(url.hostname) ? '' : url.hostname,
          rejectUnauthorized: true,
          agent: false,
          signal: AbortSignal.any([
            AbortSignal.timeout(invocation ? toolTimeout + 3000 : 10500),
            ...(init.signal ? [init.signal] : []),
          ]),
        },
        (res) => {
          const status = res.statusCode || 500
          if (status >= 300 && status < 400) {
            res.destroy()
            reject(Error('MCP_REDIRECT'))
            return
          }
          const out = new Headers()
          for (const key of ['mcp-session-id', 'mcp-protocol-version', 'content-type']) {
            const value = res.headers[key]
            if (typeof value === 'string') out.set(key, value)
          }
          if (status === 202 || status === 204 || status === 205 || status >= 400) {
            res.resume()
            resolve(new Response(null, { status, headers: out }))
            return
          }
          let size = 0
          const stream = new ReadableStream<Uint8Array>({
            start(ctrl) {
              res.on('data', (chunk: Buffer) => {
                size += chunk.length
                if (size > 1024 * 1024) {
                  res.destroy(Error('MCP_LIMIT'))
                  return
                }
                ctrl.enqueue(chunk)
              })
              res.once('end', () => ctrl.close())
              res.once('error', (e) => ctrl.error(e))
            },
            cancel() {
              res.destroy()
            },
          })
          resolve(new Response(stream, { status, headers: out }))
        },
      )
      req.on('error', reject)
      req.end(init.body)
    })
  }
}
