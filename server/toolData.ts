import { hash } from './db.ts'

// Field order in a JSON object does not identify a new action or observation.
export function fingerprint(value: unknown) {
  return hash(
    JSON.stringify(value, (_key, item) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, item[key]]),
          )
        : item,
    ),
  )
}
export function observation(raw: string) {
  try {
    return fingerprint(JSON.parse(raw))
  } catch {
    return hash(raw.trim())
  }
}
