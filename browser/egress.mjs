import { createServer } from 'node:http'
import { connect, isIP } from 'node:net'
import { lookup } from 'node:dns/promises'
import { networkInterfaces } from 'node:os'
import ipaddr from 'ipaddr.js'

export const tunnelPath = '/run/timifi-egress/out.sock'
export function validHost(s) {
  return (
    typeof s === 'string' &&
    s.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(s) &&
    !/(^|\.)(timifi\.ir|localhost|home|arpa|internal|onion|local|lan|corp|invalid|test|example|localdomain|alt)$/i.test(
      s,
    )
  )
}
export function address(s) {
  // Sign-in redirects and signed asset URLs can exceed the manual address field.
  if (typeof s !== 'string' || s.length > 16384 || /[\\\x00-\x20]/.test(s)) throw Error('address')
  const u = new URL(s)
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !validHost(u.hostname))
    throw Error('address')
  return u
}
export function permitted(ip, own) {
  if (isIP(ip) !== 4 || own.has(ip)) return false
  const a = ipaddr.parse(ip)
  return a.range() === 'unicast' && !a.match(ipaddr.parse('192.0.0.0'), 24)
}
// Only connect to the already-checked IP. TLS is end-to-end between Chrome and the site.
export async function destination(authority, resolve = lookup, local = networkInterfaces) {
  const [name, port, ...extra] = authority.split(':')
  if (port !== '443' || extra.length || !validHost(name)) throw Error('address')
  const own = new Set(
    Object.values(local())
      .flat()
      .map((i) => i.address),
  )
  const rows = await resolve(name, { all: true, family: 4 })
  if (!rows.length || rows.some((r) => !permitted(r.address, own))) throw Error('address')
  return rows[0].address
}
if (import.meta.main) {
  process.umask(0o007)
  const gateway = createServer({ maxHeaderSize: 8192, headersTimeout: 8000 }, (_req, res) =>
    res.writeHead(403).end(),
  )
  gateway.maxConnections = 112
  gateway.on('connect', async (req, socket, head) => {
    socket.setTimeout(12000, () => socket.destroy())
    socket.on('error', () => socket.destroy())
    try {
      const host = await destination(req.url)
      if (socket.destroyed) return
      const upstream = connect({ host, port: 443, family: 4 })
      upstream.setTimeout(90000, () => upstream.destroy())
      const release = () => {
        upstream.destroy()
        socket.destroy()
      }
      upstream.on('error', release)
      upstream.on('close', release)
      socket.once('close', release)
      upstream.once('connect', () => {
        socket.setTimeout(90000)
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        if (head.length) upstream.write(head)
        socket.pipe(upstream).pipe(socket)
      })
    } catch {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    }
  })
  gateway.listen(tunnelPath)
}
