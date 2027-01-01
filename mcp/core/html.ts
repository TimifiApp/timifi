import { PublicError } from '../sdk/index.ts'
export async function html(url: URL, signal: AbortSignal) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    headers: { Accept: 'text/html', 'User-Agent': 'Timifi-MCP/0.1 (+https://mcp.timifi.ir)' },
  })
  if (
    !response.ok ||
    !response.body ||
    !/^text\/html\b/i.test(response.headers.get('content-type') || '')
  ) {
    await response.body?.cancel()
    throw new PublicError('صفحهٔ عمومی در دسترس نیست. وضعیت HTTP ' + response.status)
  }
  const parts = []
  let size = 0
  for await (const part of response.body) {
    size += part.length
    if (size > 3 * 1024 * 1024) throw new PublicError('حجم صفحه بیش از حد مجاز است.')
    parts.push(part)
  }
  return Buffer.concat(parts).toString()
}
