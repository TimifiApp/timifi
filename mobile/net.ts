import { tr, isFa } from './locale.ts'
import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { customer } from './identity'
import * as Crypto from 'expo-crypto'
import { File } from 'expo-file-system'
export const uuid = () => Crypto.randomUUID()
export type Options = {
  userProfile?: { given: string; family: string } | null
  modelChoice?: 'gpt-6.1-terra' | 'gpt-6.2-sol' | 'gpt-6.3-astra'
  liveModel?: string | null
  effort?: 'low' | 'medium' | 'high'
  assistantIcon: import('./Companions').CompanionId
  browserDays: '1' | '7' | '30'
  assistantName: string
  assistantTitle: string
  accent: 'iris' | 'blue' | 'jade' | 'rose' | 'graphite'
  fontSize: 'small' | 'medium' | 'large'
  enterToSend: boolean
  replyStyle: 'concise' | 'balanced' | 'detailed'
  tone: 'friendly' | 'formal'
  language: 'auto' | 'fa' | 'en'
  context: boolean
}
// What an organization can open to its people. 'brand' keeps the color of the organization.
export type Shared = Pick<
  Options,
  'fontSize' | 'enterToSend' | 'replyStyle' | 'tone' | 'language' | 'context'
> & { accent: 'brand' | Options['accent'] }
export type SharedSettings = { revision: number; values: Shared; allowed: (keyof Shared)[] }
export type Brand = {
  name: string
  color?: string
  logo?: string
  welcome?: string
  placeholder?: string
}
export type Preferences = { revision: number; values: Options }
export type McpPage = {
  page: 'list' | 'detail' | 'edit' | 'new'
  id?: string
  name?: string
  url?: string
}
export type McpTool = {
  name: string
  description: string
  readOnly: boolean
  mode: 'ask' | 'auto' | 'off'
}
export type McpLink = {
  managed?: boolean
  ownKey?: boolean
  pending?: boolean
  id: string
  name: string
  url: string
  auth: 'none' | 'bearer' | 'apiKey'
  enabled: boolean
  checked: number
  tools: McpTool[]
}
export type McpRegistry = { revision: number; links: McpLink[] }
export type User = {
  agents?: boolean
  browserAutoSave?: boolean
  // The server can hand a step to the phone this app runs on.
  phone?: boolean
  phonePush?: string | null
  modelChoices?: NonNullable<Options['modelChoice']>[]
  member?: boolean
  preferences?: Preferences
  settings?: SharedSettings
  brand?: Brand
  name: string
  assistant: string
  scope: string
  chat: boolean
  voice: boolean
  realtime?: boolean
  liveModels?: { defaultId: string; choices: { id: string; name: string; provider: string }[] }
  shortcuts: { id: string; icon: string; title: string }[]
}
export type Quote = { id: string; role: 'user' | 'assistant'; text: string }
export type Turn =
  | { kind: 'text'; text: string; replyTo?: Pick<Quote, 'id' | 'role'> }
  | { kind: 'shortcut'; key: string }
  | { kind: 'action'; key: string; item: string; values: Record<string, string | number> }
export type Upload = {
  kind: 'image' | 'pdf' | 'text'
  name: string
  data: string
  preview?: string
}
export type FileLabel = Omit<Upload, 'data'> & { size: number }
export type Folder = 'main' | 'pinned' | 'archive'
export type Job = {
  inference?: { modelChoice: string; effort: string; source: 'account' | 'room'; revision: number }
  quote?: Quote
  unreadAt?: number
  folder?: Folder
  progress?: {
    n: number
    kind: 'tool' | 'browser' | 'watch' | 'search'
    label: string
    result?: string
  }[]
  roomTitle?: string
  titleManual?: boolean
  browsing?: boolean
  usingTools?: boolean
  answering?: boolean
  // Present on a failed request that changed nothing, so it is safe to send again.
  retry?: Turn
  // Why the server did not take a message that still waits on this device.
  fault?: string
  files?: FileLabel[]
  id: string
  room: string
  status: string
  input: string
  created: number
  completedAt?: number
  until: number | null
  version: number
  output: {
    text: string
    blocks: any[]
    tracking?: boolean
    notification?: boolean
    openSettings?: boolean
    browserOpen?: boolean
    browserWait?: boolean
    browserTarget?: string
    mcpOpen?: McpPage
    developerSetup?: boolean
    settingsChange?: { revision: number; undo: Partial<Options> }
  } | null
}
export const live = (j: Job) => ['queued', 'running', 'approved', 'writing'].includes(j.status)
export const digits = (s: string) => s.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
export const fa = (s: unknown) =>
  !isFa ? String(s) : String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const web = Platform.OS === 'web'
const host = web ? location.hostname : Constants.expoConfig?.hostUri?.split(':')[0]
export const personalPath = web && host === 'my.timifi.ir' ? '/' : '/personal/'
export const personalHost = web && ['my.timifi.ir', 'timifi.ir', 'staging.timifi.ir'].includes(host || '')
export const url = (
  personalHost && process.env.EXPO_PUBLIC_PERSONAL === '1'
    ? location.origin + personalPath
    : customer?.server ||
      process.env.EXPO_PUBLIC_API_URL ||
      (__DEV__ && host ? 'http://' + host + ':4390' : '')
).replace(/\/$/, '')
export const storageKey = 'timifi.' + url.replace(/[^a-zA-Z0-9_-]/g, '_')
export const storage = {
  get: (k: string) =>
    web
      ? Promise.resolve(sessionStorage.getItem(storageKey + k))
      : SecureStore.getItemAsync(storageKey + k),
  set: (k: string, v: string) =>
    web
      ? Promise.resolve(sessionStorage.setItem(storageKey + k, v))
      : // The background task also runs while the phone is locked.
        SecureStore.setItemAsync(storageKey + k, v, {
          keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
        }),
  del: (k: string) =>
    web
      ? Promise.resolve(sessionStorage.removeItem(storageKey + k))
      : SecureStore.deleteItemAsync(storageKey + k),
}
export class NetworkError extends Error {
  status = 0
}
let offset = 0
export const serverNow = () => Date.now() + offset
export async function api<T>(
  path: string,
  token: string,
  body?: unknown,
  mime?: string,
  signal?: AbortSignal,
): Promise<T> {
  if (!url || (!__DEV__ && !url.startsWith('https://')))
    throw new Error(tr('نشانی امن سرور در این نسخه تنظیم نشده است.'))
  const control = new AbortController()
  if (signal?.aborted) throw Error(tr('لغو شد.'))
  const cancel = () => control.abort()
  signal?.addEventListener('abort', cancel)
  const timer = setTimeout(
    () => control.abort(),
    path === 'jobs' && (body as { attachments?: unknown })?.attachments
      ? 65000
      : mime
        ? 48000
        : path === 'browser'
          ? 34500
          : path === 'mcp'
            ? 25000
            : 12500,
  )
  try {
    const res = await fetch(url + '/v1/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      signal: control.signal,
      headers: {
        ...(body !== undefined ? { 'Content-Type': mime || 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: mime ? (body as any) : body === undefined ? undefined : JSON.stringify(body),
    })
    const stamp = Date.parse(res.headers.get('date') || '')
    if (Number.isFinite(stamp)) offset = stamp - Date.now()
    const json = await res.json().catch(() => null)
    if (!res.ok || !json) {
      const e = new NetworkError(
        (typeof json?.error === 'string' && tr(json.error)) || tr('پاسخ سرور معتبر نیست.'),
      )
      e.status = res.status
      throw e
    }
    return json
  } catch (e) {
    if (e instanceof NetworkError) throw e
    throw new NetworkError(
      control.signal.aborted
        ? tr('سرور دیر جواب داد. دوباره امتحان کن.')
        : tr('اتصال اینترنت را بررسی کن.'),
    )
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
export async function transcribe(token: string, uri: string, signal: AbortSignal) {
  const clip = web ? await (await fetch(uri)).blob() : new File(uri)
  if (!clip.size || clip.size > 8000000)
    throw new NetworkError(tr('اندازهٔ فایل صدا مناسب نیست. دوباره ضبط کن.'))
  const mime = web && !clip.type.includes('mp4') ? 'audio/webm' : 'audio/mp4'
  return api<{ text: string }>('transcribe', token, await clip.arrayBuffer(), mime, signal)
}
export function discard(uri: string) {
  try {
    if (web) URL.revokeObjectURL(uri)
    else new File(uri).delete()
  } catch {}
}
