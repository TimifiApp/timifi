// Durations and pauses in ms. Only the featured mark has an idle cycle.
export const timings = {
  timifi: [820, 10900],
  robot: [1280, 12400],
  orbit: [1810, 15200],
  spark: [1180, 13200],
  pixel: [1240, 14800],
  echo: [1450, 12700],
  nova: [1510, 13700],
  pilot: [1550, 15800],
} as const
export function ease(time: number, start: number, end: number) {
  const x = Math.max(0, Math.min(1, (time - start) / (end - start)))
  return x * x * (3 - 2 * x)
}
export function beat(time: number, start: number, peak: number, end: number) {
  return ease(time, start, peak) - ease(time, peak, end)
}
export function pivot(x: number, y: number, scale: number, angle = 0) {
  return (
    'translate(' +
    x +
    ' ' +
    y +
    ') rotate(' +
    angle +
    ') scale(' +
    scale +
    ') translate(' +
    -x +
    ' ' +
    -y +
    ')'
  )
}
