// Physical directions. The history drawer starts at the leading edge of the UI.
// A quoted reply starts inside a bubble, away from the navigation gesture.
export const gutter = 42
export function horizontal(dx: number, dy: number) {
  return Math.abs(dx) > 10 && Math.abs(dx) > 1.65 * Math.abs(dy)
}
export function completes(distance: number, speed: number, target: number) {
  return distance >= target || (distance >= 26 && speed > 0.65)
}
export function positionAt(x: number, width: number) {
  return width > 0 ? Math.max(0, Math.min(1, x / width)) : 0
}
