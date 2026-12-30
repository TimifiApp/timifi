export const fieldHeight = (height: number) => Math.min(154, Math.max(46, Math.ceil(height)))
export function submitKey(
  event: { key: string; isComposing?: boolean; keyCode?: number; shiftKey?: boolean },
  enabled: boolean,
) {
  return (
    enabled && event.key === 'Enter' && !event.isComposing && event.keyCode !== 229 && !event.shiftKey
  )
}
export function rtl(text: string) {
  // First strong letter for the input. A blank line starts in Persian.
  const letter = text.match(/[A-Za-z\u0590-\u05ff\u0620-\u064a\u066e-\u06d5]/)?.[0]
  return !letter || letter.charCodeAt(0) > 255
}
export function safeHref(href: string) {
  if (!/^https?:\/\//i.test(href)) return false
  try {
    const u = new URL(href)
    return !u.username && !u.password
  } catch {
    return false
  }
}
