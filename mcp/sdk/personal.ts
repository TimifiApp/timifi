import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { directory } from '../gateway.ts'
import type { Connector } from './index.ts'

type Entry = {
  id: string
  name: string
  url: string
  dailyLimit?: number
  verifiedReads?: Record<string, string>
}

// Generate the personal service's operator manifest from the SAME registry
// as /api/catalog. No user preferences or upstream secrets leave their stores.
export function personalCatalog(
  feeds: Connector[],
  previous: Entry[],
  tokenFile: string,
  migrated = new Map<string, string>(),
) {
  const used = new Set<string>()
  const result = feeds.map((c) => {
    if (!/^[a-z][a-z0-9-]{1,39}$/.test(c.id) || used.has(c.id)) throw Error('Invalid connector ID')
    used.add(c.id)
    const url = 'https://mcp.timifi.ir/' + c.id + '/mcp'
    const prior = previous.find((p) => p.url === url || p.url === migrated.get(c.id))
    const id = prior?.id ?? randomUUID()
    return {
      id,
      name: prior?.name ?? c.title,
      url,
      auth: 'bearer',
      secretFile: tokenFile,
      dailyLimit: prior ? prior.dailyLimit : 100,
      verifiedReads: prior?.verifiedReads ?? {},
    }
  })
  if (
    !result.length ||
    result.length > 32 ||
    new Set(result.map((r) => r.name)).size !== result.length ||
    new Set(result.map((r) => r.id)).size !== result.length ||
    previous.some((p) => !result.some((r) => r.id === p.id))
  )
    throw Error('Inconsistent catalog or missing service. Review the migration.')
  return result
}
if (import.meta.main) {
  const [old, tokenFile] = process.argv.slice(2)
  if (!old || !tokenFile) throw Error('Supply previous catalog and operator token file paths')
  const file = process.env.MCP_SOURCES_FILE
  const migrated = new Map<string, string>()
  if (file)
    for (const source of JSON.parse(readFileSync(file, 'utf8'))) migrated.set(source.id, source.url)
  const entries = personalCatalog(
    directory(file),
    JSON.parse(readFileSync(old, 'utf8')),
    tokenFile,
    migrated,
  )
  process.stdout.write(JSON.stringify(entries, null, 2) + '\n')
}
