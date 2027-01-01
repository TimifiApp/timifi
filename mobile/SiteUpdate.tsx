import Constants from 'expo-constants'
import React, { useEffect, useState } from 'react'
import {
  Alert,
  AppState,
  Linking,
  Pressable,
  ToastAndroid,
  Platform,
  Switch,
  View,
} from 'react-native'
import { assistReady } from './assist'
import { keep } from './keep'
import { isFa, uiLocale } from './locale'
import { phone } from './phone'
import { Icon, T } from './kit'
import { Brand } from './identity'
import { personal } from './identity'
import { useTheme } from './theme'
import { newer } from './releaseRules'

const installed = assistReady ? Constants.expoConfig?.extra?.siteRelease : null
const url = 'https://timifi.ir/downloads/android/'
const label = isFa ? 'به‌روزرسانی' : 'Update'
let checking = false
let downloading = false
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
async function checkWeb(manual: boolean) {
  if (!web || checking || document.hidden || (!manual && !enabled())) return
  if (!manual && Date.now() - Math.max(last, keep.read<number>('last-release') || 0) < 6 * 3600000)
    return
  checking = true
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)
  try {
    const res = await fetch('/personal/', {
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    })
    const next = (await res.text()).match(/index-([a-f0-9]{32})\.js/)?.[1]
    if (!res.ok || !next || !currentWeb()) throw Error()
    last = Date.now()
    keep.write('last-release', last)
    if (next === currentWeb()) return 'current'
    if (manual || keep.read<string>('skip-web') !== next) {
      if (
        window.confirm(
          isFa
            ? 'نسخهٔ تازه آماده است. با بارگیری مجدد، تغییرات ذخیره‌نشده ممکن است از دست برود. به‌روزرسانی شود؟'
            : 'Update available. Reload now? Unsaved changes may be lost.',
        )
      )
        location.reload()
      else keep.write('skip-web', next)
    }
    return 'available'
  } catch {
    return 'error'
  } finally {
    checking = false
    clearTimeout(timer)
  }
}
async function check(manual: boolean) {
  if (web) return checkWeb(manual)
  if (!manual && !enabled()) return
  if (!installed || checking || downloading || AppState.currentState !== 'active') return
  const age = Date.now() - Math.max(last, keep.read<number>('last-release') || 0)
  if (!manual && age >= 0 && age < 6 * 3600000) return
  checking = true
  const control = new AbortController()
  const timer = setTimeout(() => control.abort(), 12000)
  try {
    const res = await fetch(url + 'latest.json', {
      signal: control.signal,
      headers: { 'Cache-Control': 'no-cache' },
    })
    if (!res.ok) throw Error()
    const item = newer(await res.json(), installed.versionCode)
    if (AppState.currentState !== 'active') return
    last = Date.now()
    keep.write('last-release', last)
    if (!item) {
      if (manual)
        Alert.alert(
          'Timifi ' + installed.version,
          isFa ? 'آخرین نسخه نصب است.' : 'You’re up to date.',
        )
      return
    }
    const later = () => keep.write('later-release', item.versionCode)
    if (!manual && keep.read<number>('later-release') === item.versionCode) return
    const install = async () => {
      if (downloading) return
      downloading = true
      const notice = setTimeout(() => {
        if (AppState.currentState === 'active')
          ToastAndroid.show(isFa ? 'در حال دانلود…' : 'Downloading…', ToastAndroid.LONG)
      }, 1800)
      let status = 'error'
      try {
        status = await phone.installUpdate(item.versionCode, item.sha256, item.bytes)
      } catch {
      } finally {
        clearTimeout(notice)
        downloading = false
      }
      if (status === 'permission') {
        const sub = AppState.addEventListener('change', (s) => {
          if (s !== 'active') return
          sub.remove()
          void check(true)
        })
        setTimeout(() => sub.remove(), 120000)
      } else if (
        status !== 'installer' &&
        status !== 'current' &&
        AppState.currentState === 'active'
      ) {
        Alert.alert(
          label,
          isFa
            ? 'نصب انجام نشد. دوباره بررسی کن یا فایل را از سایت بگیر.'
            : 'Couldn’t start installation. Try again or download from the site.',
          [
            { text: isFa ? 'بستن' : 'Close', style: 'cancel' },
            {
              text: isFa ? 'سایت' : 'Website',
              onPress: () => void Linking.openURL(url + 'latest/Timifi.apk').catch(() => {}),
            },
          ],
        )
      }
    }
    Alert.alert(
      'Timifi ' + item.version,
      (isFa ? 'نسخهٔ جدید آماده است' : 'New version available') +
        ' · ' +
        Math.ceil(item.bytes / 1000000) +
        ' MB',
      [
        { text: isFa ? 'بعداً' : 'Later', style: 'cancel', onPress: later },
        { text: isFa ? 'دانلود و نصب' : 'Download & install', onPress: () => void install() },
      ],
    )
  } catch {
    if (manual) Alert.alert(label, isFa ? 'بررسی نسخه ممکن نشد.' : 'Couldn’t check for updates.')
    return 'error'
  } finally {
    clearTimeout(timer)
    checking = false
  }
}
export function UpdateCheck() {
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
  }, [])
  return null
}
export function UpdateRow() {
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
                        : isFa
                          ? 'نسخهٔ جدید آماده است.'
                          : 'Update available.',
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
