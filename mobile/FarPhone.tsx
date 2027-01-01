import React, { useState } from 'react'
import { Linking, View } from 'react-native'
import { away } from './background'
import { Btn, T } from './kit'
import { isFa, tr } from './locale.ts'
import type { User } from './net'
import { phone } from './phone'
import { Choice } from './SettingsUI'
import { useTheme } from './theme'

// The user chooses whether messages from the web and other devices may reach this phone.
export function FarPhone({
  me,
  token,
  reminder = false,
}: {
  me: User
  token: string
  reminder?: boolean
}) {
  const { ui, red, s } = useTheme()
  const [hidden, hide] = useState(false)
  const [on, set] = useState(phone.far(me)),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [blocked, block] = useState(false)
  async function change(value: boolean) {
    const attempt = phone.linkAttempt()
    wait(true)
    fail('')
    block(false)
    try {
      if (!value) await phone.unlink(token).catch(() => {})
      else if (!(await away.ask())) {
        block(true)
        fail(isFa ? 'اول اعلان‌های تیمیفی را روشن کن.' : 'Turn on Timifi notifications first.')
      } else {
        // With contacts allowed, a name is found without opening the app.
        await phone.allowContacts()
        await phone.link(token, me, attempt)
      }
    } catch {
      fail(
        isFa
          ? 'اتصال به سرویس اعلان گوگل برقرار نشد. اینترنت را بررسی و دوباره امتحان کن.'
          : 'Could not reach Google notifications. Check the connection and try again.',
      )
    } finally {
      set(phone.far(me))
      wait(false)
    }
  }
  if (reminder) {
    if (hidden || on || !phone.remind(me)) return null
    return (
      <View
        style={{
          alignSelf: 'center',
          width: '100%',
          maxWidth: 780,
          paddingHorizontal: 14,
          paddingBottom: 8,
        }}
      >
        <View style={[s.row, { gap: 6 }]}>
          <T style={[ui.hint, { flex: 1 }]}>
            {isFa
              ? 'با خروج از حساب، درخواست از وب روی این گوشی خاموش شد.'
              : 'Signing out turned off web requests on this phone.'}
          </T>
          <Btn
            primary
            disabled={busy}
            label={blocked ? (isFa ? 'اعلان‌ها' : 'Notifications') : isFa ? 'روشن کن' : 'Enable'}
            go={() => {
              if (blocked) {
                block(false)
                void Linking.openSettings()
              } else void change(true)
            }}
          />
          <Btn
            round
            icon="close"
            disabled={busy}
            label={isFa ? 'بستن' : 'Dismiss'}
            go={() => {
              phone.dismissReminder(me)
              hide(true)
            }}
          />
        </View>
        {!!error && <T style={[ui.hint, { color: red }]}>{error}</T>}
      </View>
    )
  }
  return (
    <View style={{ gap: 6 }}>
      <T style={ui.title}>{isFa ? 'درخواست از وب و دستگاه‌های دیگر' : 'Requests from elsewhere'}</T>
      <Choice
        label={isFa ? 'درخواست از وب و دستگاه‌های دیگر' : 'Requests from elsewhere'}
        labels={{ on: tr('روشن'), off: tr('خاموش') }}
        value={on ? 'on' : 'off'}
        disabled={busy}
        change={(v) => void change(v === 'on')}
      />
      {!!error && <T style={[ui.hint, { color: red }]}>{error}</T>}
      {blocked && (
        <Btn
          label={isFa ? 'تنظیمات اعلان' : 'Notification settings'}
          go={() => void Linking.openSettings()}
        />
      )}
      <T style={ui.hint}>
        {isFa
          ? 'مثلاً در وب بنویس «از گوشیم به علی زنگ بزن». روی این گوشی اعلان می‌آید و با یک لمس انجام می‌شود. پیدا کردن مخاطب و برنامه و وضعیت گوشی بدون لمس است. در شیائومی «شروع خودکار» را هم برای تیمیفی روشن کن.'
          : 'For example, write “call Ali from my phone” on the web. A notification appears here and one tap does it. Finding a contact or an app, and the phone status, need no tap. On Xiaomi, also turn on Autostart for Timifi.'}
      </T>
    </View>
  )
}
