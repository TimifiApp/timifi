import React, { useEffect, useRef, useState } from 'react'
import { AppState, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { Icon, T, Btn } from './kit'
import { useTheme } from './theme'
import { isFa, uiLocale } from './locale'
import { phone } from './phone'
import { keep } from './keep'
import type { Release } from './releaseRules'

export type Target = { apk: Release } | { web: string }
type Phase =
  | 'available'
  | 'permission'
  | 'downloading'
  | 'installer'
  | 'retry'
  | 'storage'
  | 'network'
  | 'invalid'
  | 'unavailable'
  | 'expired'
  | 'checking'
  | 'checkFailed'
  | 'current'
  | 'busy'
const messages = isFa
  ? {
      available: 'نسخهٔ جدید آماده است',
      permission: 'برای ادامه، نصب از تیمیفی را در تنظیمات اندروید مجاز کن.',
      downloading: 'در حال دانلود',
      installer: 'اگر نصب را لغو کردی، فایل برای نصب دوباره آماده است.',
      retry: 'فایل آماده است. برای نصب دوباره بزن.',
      current: 'آخرین نسخه را داری.',
      storage: 'فضای کافی برای دانلود نیست. کمی جا خالی کن و دوباره بزن.',
      network: 'دانلود کامل نشد. اتصالت را بررسی کن و دوباره بزن.',
      invalid: 'فایل با نسخهٔ منتشرشده مطابقت نداشت. نصب متوقف شد.',
      expired: 'نسخهٔ تازه‌تری منتشر شده. دوباره بررسی کن.',
      checking: 'در حال بررسی نسخه…',
      checkFailed: 'بررسی نسخه ممکن نشد. دوباره تلاش کن.',
      unavailable: 'نصب‌کننده باز نشد. دوباره تلاش کن یا از سایت بگیر.',
      busy: 'دانلود قبلی هنوز در حال پایان است. کمی بعد دوباره بزن.',
    }
  : {
      available: 'Update available',
      permission: 'Allow installs from Timifi in Android settings to continue.',
      downloading: 'Downloading',
      installer: 'If you cancelled the installation, the download is ready to reopen.',
      retry: 'Your download is ready. Tap to install.',
      current: 'You’re up to date.',
      storage: 'Not enough space. Free some storage and try again.',
      network: 'Download interrupted. Check your connection and try again.',
      invalid: 'The file didn’t match the published release. Installation stopped.',
      expired: 'This release was replaced. Check for updates again.',
      checking: 'Checking for updates…',
      checkFailed: 'Couldn’t check for updates. Please retry.',
      unavailable: 'Couldn’t open the installer. Retry or get the app from the website.',
      busy: 'The previous download is finishing. Try again in a moment.',
    }

export function UpdatePrompt({
  target,
  close,
  recheck,
}: {
  target: Target
  close: (later: boolean) => void
  recheck: () => Promise<string | undefined>
}) {
  const theme = useTheme()
  const { s, green, dim } = theme
  const apk = 'apk' in target ? target.apk : null
  const [phase, show] = useState<Phase>('available')
  const [{ attempt, percent }, progress] = useState({ attempt: 0, percent: 0 })
  const running = useRef(false)
  const dismissed = useRef(false)
  const awaitingPermission = useRef(false)
  const active = phase === 'downloading'
  const ready = phase === 'retry' || phase === 'installer'
  const failed = ['storage', 'network', 'invalid', 'unavailable', 'busy', 'checkFailed'].includes(
    phase,
  )
  const needsCheck = phase === 'expired' || phase === 'checkFailed'
  const permission = phase === 'permission'
  const done = phase === 'current'
  const title = done
    ? messages.current
    : ready
      ? isFa
        ? 'آمادهٔ نصب'
        : 'Ready to install'
      : permission
        ? isFa
          ? 'اجازهٔ نصب'
          : 'Installation permission'
        : failed
          ? isFa
            ? 'به‌روزرسانی متوقف شد'
            : 'Update paused'
          : active || needsCheck || phase === 'checking'
            ? isFa
              ? 'به‌روزرسانی تیمیفی'
              : 'Updating Timifi'
            : messages.available
  const number = (value: number) => value.toLocaleString(uiLocale, { maximumFractionDigits: 1 })
  const verifying = active && percent === 100
  const description = !apk
    ? isFa
      ? 'با بارگیری مجدد، تغییرات ذخیره‌نشده ممکن است از دست بروند.'
      : 'Reloading may discard unsaved changes.'
    : verifying
      ? isFa
        ? 'در حال بررسی فایل…'
        : 'Verifying download…'
      : active && attempt
        ? isFa
          ? 'دانلود دوباره از سایت'
          : 'Retrying from the website'
        : phase === 'available'
          ? isFa
            ? 'نصب با تأیید تو در اندروید انجام می‌شود.'
            : 'Android will ask you to confirm installation.'
          : messages[phase]
  const action = !apk
    ? isFa
      ? 'بارگیری مجدد'
      : 'Reload'
    : done
      ? isFa
        ? 'باشه'
        : 'Done'
      : needsCheck
        ? isFa
          ? 'بررسی دوباره'
          : 'Check again'
        : permission
          ? isFa
            ? 'تنظیمات'
            : 'Settings'
          : ready
            ? isFa
              ? 'نصب'
              : 'Install'
            : failed
              ? isFa
                ? 'تلاش دوباره'
                : 'Retry'
              : isFa
                ? 'دانلود و نصب'
                : 'Download & install'

  function dismiss(later: boolean) {
    dismissed.current = true
    awaitingPermission.current = false
    if (running.current) phone.cancelUpdate()
    close(later)
  }
  async function install(ask: boolean) {
    if (!apk || running.current || dismissed.current) return
    try {
      if (!phone.canInstallUpdate()) {
        show('permission')
        if (ask && !awaitingPermission.current) {
          awaitingPermission.current = true
          // Android can restart the process when this permission changes.
          keep.write('last-release', 0)
          if (!(await phone.updatePermission())) {
            awaitingPermission.current = false
            show('unavailable')
          }
        }
        return
      }
      running.current = true
      progress({ attempt: 0, percent: 0 })
      show('downloading')
      const result = await phone.installUpdate(
        apk.versionCode,
        apk.sha256,
        apk.bytes,
        (attempt, percent) => {
          if (!dismissed.current) progress({ attempt, percent })
        },
      )
      if (!dismissed.current)
        show(
          Object.prototype.hasOwnProperty.call(messages, result)
            ? (result as Phase)
            : 'unavailable',
        )
    } catch {
      awaitingPermission.current = false
      if (!dismissed.current) show('unavailable')
    } finally {
      running.current = false
    }
  }
  useEffect(() => {
    dismissed.current = false
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active' && awaitingPermission.current && !dismissed.current) {
        awaitingPermission.current = false
        void install(false)
      }
    })
    return () => {
      listener.remove()
      if (!dismissed.current && running.current) phone.cancelUpdate()
      dismissed.current = true
    }
  }, [target])
  async function proceed() {
    if (!apk) return location.reload()
    if (done) return dismiss(false)
    if (needsCheck) {
      show('checking')
      const result = await recheck()
      show(result === 'available' ? 'available' : result === 'current' ? 'current' : 'checkFailed')
      return
    }
    void install(true)
  }

  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={() => dismiss(false)}
      statusBarTranslucent
    >
      <View
        style={{
          flex: 1,
          ...theme.veil,
          justifyContent: 'center',
          alignItems: 'center',
          padding: 20,
          direction: 'ltr',
        }}
      >
        <Pressable
          accessibilityLabel={isFa ? 'بستن' : 'Close'}
          style={StyleSheet.absoluteFill}
          onPress={() => dismiss(false)}
        />
        <View
          testID="update-prompt"
          style={{
            width: '100%',
            maxWidth: 376,
            maxHeight: '92%',
            borderRadius: 26,
            backgroundColor: theme.dark ? '#202022' : theme.surface,
            borderWidth: 1,
            borderColor: theme.fine,
            overflow: 'hidden',
          }}
        >
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} bounces={false}>
            <View style={[s.row, { gap: 12 }]}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: (failed ? theme.red : green) + '18',
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <Icon
                  name={
                    failed
                      ? 'alert'
                      : ready || done
                        ? 'check'
                        : permission
                          ? 'settings'
                          : verifying
                            ? 'shield'
                            : apk
                              ? 'download'
                              : 'retry'
                  }
                  color={failed ? theme.red : green}
                  size={22}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T bold style={{ fontSize: 17, lineHeight: 26 }}>
                  {title}
                </T>
                <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
                  <T style={{ fontSize: 13, color: dim, writingDirection: 'ltr' }}>
                    {apk ? 'Timifi ' + apk.version : 'Timifi Web'}
                  </T>
                  {apk && (
                    <T style={{ fontSize: 13, color: dim }}>
                      · {number(apk.bytes / 1000000)} {isFa ? 'مگابایت' : 'MB'}
                    </T>
                  )}
                </View>
              </View>
            </View>
            {!done && (
              <View style={{ gap: 10 }}>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <T
                    accessibilityLiveRegion="polite"
                    style={{
                      flex: 1,
                      color: failed ? theme.red : dim,
                      fontSize: 14,
                      lineHeight: 23,
                    }}
                  >
                    {description}
                  </T>
                  {active && (
                    <T bold style={{ fontSize: 13, color: green }}>
                      {number(percent)}
                      {isFa ? '٪' : '%'}
                    </T>
                  )}
                </View>
                {active && (
                  <View
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 0, max: 100, now: percent }}
                    style={{
                      backgroundColor: theme.controlFill,
                      height: 5,
                      borderRadius: 5,
                      alignItems: isFa ? 'flex-end' : 'flex-start',
                    }}
                  >
                    <View
                      style={{
                        height: 5,
                        width: `${percent}%`,
                        backgroundColor: green,
                        borderRadius: 5,
                      }}
                    />
                  </View>
                )}
              </View>
            )}
            <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>
              {!active && phase !== 'checking' && (
                <Btn
                  primary
                  label={action}
                  go={proceed}
                  icon={
                    done
                      ? 'check'
                      : permission
                        ? 'settings'
                        : failed || !apk || phase === 'expired'
                          ? 'retry'
                          : 'download'
                  }
                  style={{ borderRadius: 22, paddingHorizontal: 16 }}
                />
              )}
              {!done && (
                <Btn
                  label={
                    active
                      ? isFa
                        ? 'لغو'
                        : 'Cancel'
                      : phase === 'available'
                        ? isFa
                          ? 'بعداً'
                          : 'Later'
                        : isFa
                          ? 'بستن'
                          : 'Close'
                  }
                  go={() => dismiss(phase === 'available')}
                  color={dim}
                  style={{ backgroundColor: 'transparent', borderWidth: 0 }}
                />
              )}
              {(failed || permission) && (
                <View style={{ marginLeft: isFa ? 0 : 'auto', marginRight: isFa ? 'auto' : 0 }}>
                  <Btn
                    round
                    icon="globe"
                    label={isFa ? 'صفحهٔ دانلود' : 'Download page'}
                    color={dim}
                    go={() =>
                      void Linking.openURL(
                        'https://timifi.ir/' + (isFa ? '' : 'en/') + 'download/',
                      ).catch(() => show('unavailable'))
                    }
                  />
                </View>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}
