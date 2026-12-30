// Local shop demo only. Deployment validation rejects this connector in production.
import type { Ctx } from './config.ts'
import type { Catalog } from './mcp.ts'
import type { Input } from './agent.ts'
import { answer, table, chart, type Reply } from './presentation.ts'
export function isSample(ctx: Ctx) {
  return (
    ctx.account.shop === 'timifi' &&
    ctx.allowed.includes('sample') &&
    ctx.config.servers.sample.url === (process.env.SAMPLE_URL || 'http://127.0.0.1:4392/mcp')
  )
}
export async function sample(
  ctx: Ctx,
  tools: Catalog,
  i: Input,
  proposal: (ctx: Ctx, tools: Catalog, key: string, args: Record<string, unknown>) => Promise<Reply>,
) {
  async function invoke(name: string) {
    const key = tools.find('sample', name)
    if (!key) throw Error('DENIED')
    return tools.call(key, {})
  }
  if (i.kind === 'order') {
    const key = tools.find('sample', 'order')
    if (!key) throw Error('DENIED')
    return proposal(ctx, tools, key, { sku: i.sku, customer: i.customer, qty: i.qty })
  }
  if (i.kind !== 'shortcut') throw Error('INVALID')
  const name = ctx.shortcuts.find((s) => s.id === i.key)?.sample
  if (name === 'stock' || name === 'order') {
    const data = await invoke('inventory')
    return answer(name === 'order' ? 'انتخاب کالا' : 'موجودی ۱۸ عیار', {
      type: 'list',
      items: data.rows,
      canOrder: !!tools.find('sample', 'order'),
    })
  }
  if (name === 'sales') {
    const data = await invoke('sales')
    const total = data.rows.reduce((s: number, r: any) => s + r.گرم, 0)
    const peak = data.rows.reduce((a: any, b: any) => (a.گرم > b.گرم ? a : b))
    return answer(
      'فروش روزانه',
      {
        type: 'metric',
        rows: [
          ['وزن کل فروش', +total.toFixed(3) + ' گرم'],
          ['بیشترین فروش · ' + peak.روز, peak.گرم + ' گرم'],
        ],
      },
      chart(data, 'روز', 'گرم'),
    )
  }
  if (name === 'clients') return answer('خرید ۹۰ روز اخیر و روزهای غیبت', table(await invoke('clients')))
  throw Error('DENIED')
}
export async function sampleReview(
  ctx: Ctx,
  tools: Catalog,
  key: string,
  args: Record<string, unknown>,
) {
  const e = tools.check(key, args)
  if (e.link === 'sample' && e.t.name === 'order' && isSample(ctx)) {
    const inv = tools.find('sample', 'inventory')
    if (!inv) throw Error('DENIED')
    const item = (await tools.call(inv, {})).rows.find((r: any) => r.sku === args.sku)
    if (!item || item.available < Number(args.qty))
      return answer('موجودی کافی نیست. دوباره موجودی را بررسی کن.')
    return [
      ['کالا', item.name + ' · ' + item.sku],
      ['کد مشتری', String(args.customer)],
      ['تعداد', String(args.qty)],
      ['وزن کل', +(item.grams * Number(args.qty)).toFixed(3) + ' گرم'],
    ]
  }
  return undefined
}
