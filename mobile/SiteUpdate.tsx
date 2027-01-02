import Constants from 'expo-constants'
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AppState, Pressable, Platform, Switch, View } from 'react-native'
import { assistReady } from './assist'
import { keep } from './keep'
import { isFa, uiLocale } from './locale'
import { UpdatePrompt, type Target } from './UpdatePrompt'
import { Icon, T } from './kit'
import { Brand } from './identity'
import { personal } from './identity'
import { useTheme } from './theme'
import { newer } from './releaseRules'
import { personalPath } from './net'

const installed = assistReady ? Constants.expoConfig?.extra?.siteRelease : null
const url = 'https://timifi.ir/downloads/android/'
let checking = false
let androidCheck: ReturnType<typeof requestAndroidRelease> | undefined
let last = 0
const web = Platform.OS === 'web' && personal
const enabled = () =>
  web
    ? (() => {
        try {
          return localStorage.getItem('timifi-updates') !== 'off'
        } catch {
          return true
        }
      })()
    : keep.read<boolean>('auto-updates') !== false
const currentWeb = () =>
  web
    ? Array.from(document.scripts)
        .map((x) => x.src)
        .join(' ')
        .match(/index-([a-f0-9]{32})\.js/)?.[1]
    : undefined
type Present = (target: Target) => void
async function checkWeb(manual: boolean, present: Present) {
  if (!web || checking || document.hidden || (!manual && !enabled())) return
  if (!manual && Date.now() - Math.max(last, keep.read<number>('last-release') || 0) < 6 * 3600000)
    return
  checking = true
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)
  try {
    const res = await fetch(personalPath, {
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    })
    const next = (await res.text()).match(/index-([a-f0-9]{32})\.js/)?.[1]
    if (!res.ok || !next || !currentWeb()) throw Error()
    last = Date.now()
    keep.write('last-release', last)
    if (next === currentWeb()) return 'current'
    if (manual || (enabled() && keep.read<string>('skip-web') !== next)) present({ web: next })
    return 'available'
  } catch {
    return 'error'
  } finally {
    checking = false
    clearTimeout(timer)
  }
}
async function findUpdate(manual: boolean, present: Present) {
  if (web) return checkWeb(manual, present)
  if (!manual && !enabled()) return
  if (!installed || AppState.currentState !== 'active') return
  // A returning foreground timer must see a pending failure so it can own the retry.
  if (androidCheck) return manual ? undefined : androidCheck
  const age = Date.now() - Math.max(last, keep.read<number>('last-release') || 0)
  if (!manual && age >= 0 && age < 6 * 3600000) return
  androidCheck = requestAndroidRelease(manual, present, installed.versionCode)
  try {
    return await androidCheck
  } finally {
    androidCheck = undefined
  }
}
async function requestAndroidRelease(manual: boolean, present: Present, versionCode: number) {
  const control = new AbortController()
  const timer = setTimeout(() => control.abort(), 12000)
  try {
    const res = await fetch(url + 'latest.json', {
      signal: control.signal,
      headers: { 'Cache-Control': 'no-cache' },
    })
    if (!res.ok) throw Error()
    const item = newer(await res.json(), versionCode)
    if (AppState.currentState !== 'active') return
    last = Date.now()
    keep.write('last-release', last)
    if (!item) return 'current'
    if (manual || (enabled() && keep.read<number>('later-release') !== item.versionCode))
      present({ apk: item })
    return 'available'
  } catch {
    return 'error'
  } finally {
    clearTimeout(timer)
  }
}
const CheckContext = createContext<(manual: boolean) => ReturnType<typeof findUpdate>>(
  async () => undefined,
)
export function UpdateCheck({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<Target | null>(null)
  const opened = useRef(false)
  const check = useCallback(async (manual: boolean) => {
    if (opened.current) return
    return findUpdate(manual, (item) => {
      opened.current = true
      setTarget(item)
    })
  }, [])
  function close(later: boolean) {
    if (later && target) {
      if ('web' in target) keep.write('skip-web', target.web)
      else keep.write('later-release', target.apk.versionCode)
    }
    opened.current = false
    setTarget(null)
  }
  useEffect(() => {
    if (!installed && !web) return
    // A cold launch can precede connectivity. Retry only a failed foreground check once.
    let generation = 0
    function start() {
      const current = ++generation
      return setTimeout(async () => {
        const result = await check(false)
        if (
          !web &&
          result === 'error' &&
          current === generation &&
          AppState.currentState === 'active'
        ) {
          timer = setTimeout(() => void check(false), 9000)
        }
      }, 3500)
    }
    let timer = start()
    const sub = AppState.addEventListener('change', (state) => {
      generation++
      clearTimeout(timer)
      if (state === 'active') timer = start()
    })
    return () => {
      generation++
      clearTimeout(timer)
      sub.remove()
    }
  }, [check])
  return (
    <CheckContext.Provider value={check}>
      {children}
      {!!target && (
        <UpdatePrompt
          target={target}
          close={close}
          key={'apk' in target ? target.apk.versionCode : target.web}
          recheck={() =>
            findUpdate(true, (item) => setTarget((prev) => (prev === target ? item : prev)))
          }
        />
      )}
    </CheckContext.Provider>
  )
}
export function UpdateRow() {
  const check = useContext(CheckContext)
  const { s, dim, muted } = useTheme()
  const [busy, set] = useState(false)
  const [message, status] = useState('')
  const [automatic, toggle] = useState(enabled)
  const [date, updated] = useState(() => keep.read<number>('last-release'))
  const version = web
    ? (currentWeb()?.slice(0, 8) ?? 'Web')
    : (installed?.version ?? Constants.expoConfig?.version)
  const alertLabel = isFa ? 'خبر دادن از نسخهٔ جدید' : 'Notify me about updates'
  return (
    <View style={{ gap: 14 }}>
      <View style={{ alignItems: 'center', paddingVertical: 16, gap: 7 }}>
        <Brand size={48} />
        <T bold style={{ fontSize: 20 }}>
          Timifi
        </T>
        <T style={s.sub}>
          {web ? (isFa ? 'نسخهٔ وب' : 'Web build') : isFa ? 'نسخه' : 'Version'} · {version}
        </T>
      </View>
      {!!(installed || web) && (
        <>
          <View style={{ backgroundColor: muted, borderRadius: 20, paddingHorizontal: 15 }}>
            <View style={[s.row, { minHeight: 56 }]}>
              <T style={{ flex: 1 }}>{alertLabel}</T>
              <Switch
                accessibilityLabel={alertLabel}
                value={automatic}
                onValueChange={(value) => {
                  try {
                    if (web) localStorage.setItem('timifi-updates', value ? 'on' : 'off')
                    else if (!keep.write('auto-updates', value)) throw Error()
                    toggle(value)
                  } catch {
                    status(isFa ? 'ذخیره نشد.' : 'Could not save.')
                  }
                }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              style={[s.row, { minHeight: 56 }]}
              disabled={busy}
              onPress={async () => {
                set(true)
                status('')
                const result = await check(true)
                updated(keep.read<number>('last-release'))
                set(false)
                if (result)
                  status(
                    result === 'error'
                      ? isFa
                        ? 'بررسی نسخه ممکن نشد.'
                        : 'Check failed.'
                      : result === 'current'
                        ? isFa
                          ? 'آخرین نسخه را داری.'
                          : 'You’re up to date.'
                        : '',
                  )
              }}
            >
              <Icon name="download" color={dim} size={18} />
              <T style={{ flex: 1 }}>
                {busy
                  ? isFa
                    ? 'در حال بررسی…'
                    : 'Checking…'
                  : isFa
                    ? 'بررسی به‌روزرسانی'
                    : 'Check for updates'}
              </T>
            </Pressable>
          </View>
          {!!message && <T accessibilityLiveRegion="polite">{message}</T>}
          <T style={s.sub}>
            {isFa ? 'آخرین بررسی موفق' : 'Last successful check'} ·{' '}
            {date
              ? new Date(date).toLocaleString(uiLocale, {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '—'}
          </T>
          {automatic && (
            <T style={s.sub}>
              {isFa
                ? 'هنگام باز کردن برنامه، حداکثر هر شش ساعت یک‌بار بررسی می‌شود.'
                : 'Checks when you open the app, up to once every six hours.'}
            </T>
          )}
        </>
      )}
    </View>
  )
}
