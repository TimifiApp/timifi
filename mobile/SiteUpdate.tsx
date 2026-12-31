import Constants from 'expo-constants'
import React, { useEffect, useState } from 'react'
import { Alert, AppState, Linking, Pressable, ToastAndroid } from 'react-native'
import { assistReady } from './assist'
import { keep } from './keep'
import { isFa } from './locale'
import { phone } from './phone'
import { Icon, T } from './kit'
import { useTheme } from './theme'
import { newer } from './releaseRules'

const installed = assistReady ? Constants.expoConfig?.extra?.siteRelease : null
const url = 'https://timifi.ir/downloads/android/'
const label = isFa ? 'به‌روزرسانی' : 'Update'
let checking = false
let downloading = false
let last = 0
async function check(manual: boolean) {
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
  } finally {
    clearTimeout(timer)
    checking = false
  }
}
export function UpdateCheck() {
  useEffect(() => {
    if (!installed) return
    const start = () => setTimeout(() => void check(false), 3500)
    let timer = start()
    const sub = AppState.addEventListener('change', (state) => {
      clearTimeout(timer)
      if (state === 'active') timer = start()
    })
    return () => {
      clearTimeout(timer)
      sub.remove()
    }
  }, [])
  return null
}
export function UpdateRow() {
  const { s, dim } = useTheme()
  const [busy, set] = useState(false)
  if (!installed) return null
  return (
    <Pressable
      accessibilityRole="button"
      style={[s.row, { minHeight: 46 }]}
      disabled={busy}
      onPress={() => {
        set(true)
        void check(true).finally(() => set(false))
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
      <T style={s.sub}>{installed.version}</T>
    </Pressable>
  )
}
