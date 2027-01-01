export type Release = { version: string; versionCode: number; sha256: string; bytes: number }
export function newer(value: unknown, installed: number) {
  const item = value as Release
  if (
    !item ||
    typeof item.version !== 'string' ||
    !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(item.version) ||
    !Number.isSafeInteger(item.versionCode) ||
    item.versionCode <= 0 ||
    item.versionCode > 2100000000 ||
    !Number.isSafeInteger(item.bytes) ||
    item.bytes < 1 ||
    item.bytes > 200000000 ||
    typeof item.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(item.sha256)
  )
    throw Error('Invalid release')
  return item.versionCode > installed ? item : null
}

export function spoken(text: string) {
  return text
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/^[>#-]+\s*/gm, '')
    .replace(/[*_`|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
