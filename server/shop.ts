import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { home } from './db.ts'

const db = new DatabaseSync(home + '/sample-shop.sqlite')
db.exec(
  'CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,sku INTEGER,customer TEXT,qty INTEGER,created INTEGER)',
)
const goods = [
  [214, 'زنجیر فیگارو', 4250, 2],
  [328, 'زنجیر ونیزی', 3100, 3],
  [127, 'زنجیر کارتیه', 5500, 1],
  [510, 'انگشتر نگین‌دار', 2700, 4],
  [407, 'دستبند طنابی', 6400, 2],
  [601, 'گوشواره حلقه‌ای', 1800, 3],
  [717, 'النگو ساده', 5000, 2],
] as const
function inventory() {
  return goods.map(([sku, name, weight, count]) => {
    const sold = db.prepare('SELECT COALESCE(SUM(qty),0) sold FROM orders WHERE sku=?').get(sku)!
      .sold as number
    return { sku, name, grams: weight / 1000, available: count - sold }
  })
}
const result = (data: Record<string, unknown>) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data) }],
  structuredContent: data,
})
function shop() {
  const m = new McpServer({ name: 'sample-jeweler', version: '1.0.0' })
  m.registerTool(
    'inventory',
    {
      description: 'موجودی طلای ۱۸ عیار. sku کد، grams وزن هر عدد و available تعداد باقی‌مانده است.',
      inputSchema: { query: z.string().optional(), maxGrams: z.number().positive().optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ query, maxGrams }) => {
      return result({
        rows: inventory().filter(
          (x) =>
            (!query || x.name.includes(query) || String(x.sku) === query) &&
            (!maxGrams || x.grams <= maxGrams),
        ),
      })
    },
  )
  m.registerTool(
    'sales',
    {
      description: 'وزن طلای فروخته شده در هفته بر حسب گرم',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () =>
      result({
        rows: ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'].map((day, i) => ({
          روز: day,
          گرم: [18.5, 24.2, 16.3, 29, 33.8, 22.1, 41.7][i],
        })),
      }),
  )
  m.registerTool(
    'clients',
    {
      description: 'خریدهای ۹۰ روز اخیر و روزهای عدم مراجعه مشتریان نمونه',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () =>
      result({
        rows: [
          { نام: 'سارا اسدی', گرم: 82.5, غیبت: 43 },
          { نام: 'آرش بهرامی', گرم: 71.4, غیبت: 61 },
          { نام: 'لاله مرادی', گرم: 64.1, غیبت: 36 },
          { نام: 'مریم نوری', گرم: 53.2, غیبت: 48 },
        ],
      }),
  )
  m.registerTool(
    'order',
    {
      description: 'ثبت سفارش داخلی آزمایشی از موجودی با کد کالا، کد مشتری و تعداد',
      inputSchema: {
        sku: z.number().int(),
        customer: z.string().regex(/^[1-9][0-9]{0,7}$/),
        qty: z.number().int().min(1).max(99),
      },
      annotations: { readOnlyHint: false },
    },
    async ({ sku, customer, qty }) => {
      db.exec('BEGIN IMMEDIATE')
      try {
        const item = inventory().find((i) => i.sku === sku)
        if (!item || item.available < qty) {
          db.exec('ROLLBACK')
          return { isError: true, content: [{ type: 'text', text: 'موجودی کافی نیست.' }] }
        }
        const id = db
          .prepare('INSERT INTO orders(sku,customer,qty,created) VALUES(?,?,?,?)')
          .run(sku, customer, qty, Date.now()).lastInsertRowid
        db.exec('COMMIT')
        return result({
          رسید: Number(id),
          کالا: item.name,
          مشتری: customer,
          تعداد: qty,
          'وزن کل (گرم)': +(qty * item.grams).toFixed(3),
        })
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  )
  return m
}
const app = createMcpExpressApp({ host: '127.0.0.1' })
app.post('/mcp', async (req, res) => {
  if (req.headers.origin) {
    res.sendStatus(403)
    return
  }
  const m = shop()
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  res.on('close', () => {
    void transport.close()
    void m.close()
  })
  await m.connect(transport)
  await transport.handleRequest(req, res, req.body)
})
export function shopApp(port = 4392) {
  return app.listen(port, '127.0.0.1')
}
if (import.meta.main) shopApp(Number(process.env.SHOP_PORT || 4392))
