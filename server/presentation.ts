export type Side = { key: string; args: Record<string, unknown> }
export type Reply = { text: string; blocks: any[]; pending?: Side }
export function answer(text: string, ...blocks: any[]): Reply {
  return { text, blocks }
}
function flat(x: any) {
  return typeof x === 'object' ? JSON.stringify(x) : String(x)
}
export function facts(data: Record<string, unknown>) {
  return Object.entries(data).map(([k, v]) => [k, flat(v)])
}
export function dataRows(data: any): Record<string, unknown>[] {
  const a = Array.isArray(data) ? data : (data?.rows ?? data?.items ?? data?.data)
  return Array.isArray(a)
    ? a.filter((x) => x && typeof x === 'object' && !Array.isArray(x)).slice(0, 60)
    : []
}
export function table(data: any) {
  const list = dataRows(data)
  if (!list.length)
    return {
      type: 'summary',
      rows: facts(data)
        .slice(0, 16)
        .map(([k, v]) => [k, v.slice(0, 600)]),
    }
  const headers = Object.keys(list[0]).slice(0, 9)
  return {
    type: 'table',
    headers,
    rows: list.map((x) => headers.map((h) => flat(x[h] ?? '').slice(0, 200))),
  }
}
export function chart(data: any, x: string, y: string) {
  const points = dataRows(data)
  if (
    !points.length ||
    points.length > 18 ||
    !points.every(
      (row) =>
        typeof row[y] === 'number' &&
        Number.isFinite(row[y]) &&
        Number(row[y]) >= 0 &&
        ['string', 'number'].includes(typeof row[x]),
    )
  )
    return table(data)
  return {
    type: 'chart',
    unit: y,
    points: points.map((row) => ({ label: String(row[x]).slice(0, 36), value: row[y] })),
  }
}
