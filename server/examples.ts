import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js'
import { Ajv } from 'ajv'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { home } from './db.ts'

// Stand-in services for trying the app. Each file in examples/ describes the tools
// and made-up data of one organization. Production settings refuse these connections.
type Row = Record<string, string | number>
type Example = {
  tools: (Tool & {
    rows?: Row[]
    // A write takes from one row of a list and leaves less of it.
    takes?: { from: string; arg: string; id: string; left: string; count?: string }
    receipt?: Record<string, string>
    refusal?: string
  })[]
}
const ajv = new Ajv({ strict: false })
const db = new DatabaseSync(home + '/examples.sqlite')
db.exec(
  'CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY,example TEXT,list TEXT,item TEXT,count INTEGER,args TEXT,created INTEGER)',
)
function load(name: string): Example | undefined {
  if (!/^[a-z]{1,20}$/.test(name)) return
  try {
    return JSON.parse(readFileSync(join(import.meta.dirname, 'examples', name + '.json'), 'utf8'))
  } catch {}
}
function listed(name: string, example: Example, list: string) {
  const rows = example.tools.find((t) => t.name === list)?.rows || []
  const rule = example.tools.find((t) => t.takes?.from === list)?.takes
  if (!rule) return rows
  const taken = db.prepare('SELECT SUM(count) n FROM records WHERE example=? AND list=? AND item=?')
  return rows.map((r) => ({
    ...r,
    [rule.left]: Number(r[rule.left]) - Number(taken.get(name, list, String(r[rule.id]))!.n || 0),
  }))
}
const result = (data: Record<string, unknown>) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data) }],
  structuredContent: data,
})
const refused = (text: string) => ({ isError: true, content: [{ type: 'text' as const, text }] })
function service(name: string, example: Example) {
  const server = new Server(
    { name: 'example-' + name, version: '1.0.0' },
    { capabilities: { tools: {} } },
  )
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: example.tools.map(({ name, description, inputSchema, annotations }) => ({
      name,
      description,
      inputSchema,
      annotations,
    })),
  }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const tool = example.tools.find((t) => t.name === params.name)
    const args = (params.arguments || {}) as Row
    if (!tool || !ajv.validate(tool.inputSchema, args)) return refused('ورودی معتبر نیست.')
    const { takes: rule } = tool
    if (!rule) return result({ rows: listed(name, example, tool.name) })
    db.exec('BEGIN IMMEDIATE')
    try {
      const row = listed(name, example, rule.from).find((r) => r[rule.id] === args[rule.arg])
      const count = rule.count ? Number(args[rule.count]) : 1
      if (!row || Number(row[rule.left]) < count) {
        db.exec('ROLLBACK')
        return refused(tool.refusal || 'این مورد دیگر در دسترس نیست.')
      }
      const id = db
        .prepare('INSERT INTO records(example,list,item,count,args,created) VALUES(?,?,?,?,?,?)')
        .run(
          name,
          rule.from,
          String(row[rule.id]),
          count,
          JSON.stringify(args),
          Date.now(),
        ).lastInsertRowid
      db.exec('COMMIT')
      const known: Row = { ...row, ...args }
      return result({
        رسید: Number(id),
        ...Object.fromEntries(
          Object.entries(tool.receipt || {})
            .filter(([, key]) => known[key] !== undefined)
            .map(([label, key]) => [label, known[key]]),
        ),
      })
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  })
  return server
}
const app = createMcpExpressApp({ host: '127.0.0.1' })
app.post('/mcp/:name', async (req, res) => {
  const example = load(req.params.name)
  if (req.headers.origin || !example) {
    res.sendStatus(req.headers.origin ? 403 : 404)
    return
  }
  const server = service(req.params.name, example)
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  res.on('close', () => {
    void transport.close()
    void server.close()
  })
  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)
})
export function serveExamples(port = Number(process.env.EXAMPLES_PORT || 4392)) {
  return app.listen(port, '127.0.0.1')
}
if (import.meta.main) serveExamples()
