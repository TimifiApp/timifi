import { useTheme } from './theme'
import { tr, uiLocale } from './locale.ts'
import React, { useState, useContext, useEffect } from 'react'
import { View, Image, TextInput, Pressable, ActivityIndicator } from 'react-native'
import { Accent } from './identity'
import { Pane, Surface, Glyph, Notice, ltr } from './SettingsUI'
import { api, NetworkError, digits, fa } from './net'
import { T, Btn } from './kit'
import { canUseKey, registerKey } from './loginKey'
import { GoogleButton } from './GoogleButton'
type Info = {
  otp: boolean
  keys: { id: string; created: number }[]
  recent: boolean
  member?: boolean
  google?: { enabled: boolean; email: string | null }
}
type Setup = { image: string; secret: string }
type Props = { token: string; back: () => void; logout: () => void }
export function Access({ token, back, logout }: Props) {
  const { ui, ok, red, s, dim } = useTheme()
  const color = useContext(Accent)
  const [info, set] = useState<Info>()
  const [setup, show] = useState<Setup>()
  const [backups, store] = useState<string[]>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [code, type] = useState('')
  const [notice, note] = useState('')
  const [remove, choose] = useState('')
  const [manual, expand] = useState(false)
  const web = canUseKey()
  const load = async () => set(await api<Info>('access', token))
  async function run(action: () => Promise<void>) {
    if (busy) return
    wait(true)
    fail('')
    note('')
    try {
      await action()
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) {
        logout()
        return
      }
      if (e instanceof NetworkError && e.status === 409) {
        show(undefined)
        type('')
        await load().catch(() => {})
      }
      if (e instanceof NetworkError && e.status === 403) set((v) => v && { ...v, recent: false })
      fail(e instanceof NetworkError ? e.message : tr('عملیات کامل نشد. دوباره تلاش کن.'))
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void run(load)
  }, [])
  function cancel() {
    show(undefined)
    type('')
    fail('')
    expand(false)
    choose('')
  }
  const pin = (
    <TextInput
      accessibilityLabel={tr('کد ۶ رقمی Authenticator')}
      value={fa(code)}
      autoComplete="one-time-code"
      editable={!busy}
      keyboardType="number-pad"
      onChangeText={(v) => type(digits(v).replace(/\D/g, '').slice(0, 6))}
      style={[ui.field, { textAlign: 'center', letterSpacing: 5, fontSize: 22, direction: 'ltr' }]}
      placeholder="— — — — — —"
      placeholderTextColor={dim}
    />
  )
  const begin = () =>
    run(async () => {
      type('')
      expand(false)
      show(await api<Setup>('access/setup', token, {}))
    })
  const confirm = () =>
    run(async () => {
      const result = await api<{ backups: string[] }>('access/confirm', token, { code })
      show(undefined)
      type('')
      store(result.backups)
      set((v) => v && { ...v, otp: true, recent: true })
    })
  if (backups) {
    const done = () => {
      store(undefined)
      note(tr('Authenticator فعال شد. حالا می‌توانی کلید ورود بسازی.'))
    }
    return (
      <Pane
        key="backups"
        title={tr('کدهای بازیابی')}
        back={done}
        footer={<Btn primary label={tr('ذخیره کردم')} icon="check" go={done} />}
      >
        <Notice
          icon="shield"
          title={tr('Authenticator فعال شد')}
          color={ok}
          body={tr(
            'اگر به گوشی دسترسی نداشتی، با هر کد یک‌بار وارد شو. این فهرست فقط همین‌بار نمایش داده می‌شود. آن را در جای امن و جدا از گوشی نگه دار.',
          )}
        />
        <Surface>
          <T
            selectable
            style={[
              ltr,
              {
                padding: 18,
                fontSize: 16,
                lineHeight: 36,
                letterSpacing: 1.1,
                textAlign: 'center',
              },
            ]}
          >
            {backups.join('\n')}
          </T>
        </Surface>
      </Pane>
    )
  }
  if (setup)
    return (
      <Pane
        key="setup"
        title={tr('اتصال Authenticator')}
        back={cancel}
        busy={busy}
        error={error}
        footer={
          <Btn
            primary
            icon="check"
            disabled={busy || code.length !== 6}
            label={tr('تأیید و فعال‌سازی')}
            go={confirm}
          />
        }
      >
        <View style={{ alignItems: 'center', gap: 8 }}>
          <T style={ui.hint}>
            {tr('در برنامهٔ Authenticator افزودن حساب را بزن و این تصویر را اسکن کن.')}
          </T>
          <Image
            source={{ uri: setup.image }}
            style={{ width: 196, height: 196 }}
            accessibilityLabel={tr('کد QR خصوصی اتصال')}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => expand(!manual)}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <T style={{ fontSize: 14, color }}>
              {manual ? tr('بستن کلید') : tr('روی همین گوشی هستی؟ نمایش کلید دستی')}
            </T>
          </Pressable>
          {manual && (
            <>
              <T selectable style={[ltr, { fontSize: 15, textAlign: 'center' }]}>
                {setup.secret}
              </T>
              <T style={ui.hint}>
                {tr(
                  'این کلید را با گزینهٔ ورود دستی و حالت زمان‌محور ثبت کن. آن را برای کسی نفرست.',
                )}
              </T>
            </>
          )}
        </View>
        <View style={ui.section}>
          <T bold style={ui.title}>
            {tr('کد ۶ رقمی برنامه را وارد کن')}
          </T>
          {pin}
          <T style={ui.hint}>{tr('برای اتصال ۵ دقیقه فرصت داری.')}</T>
        </View>
      </Pane>
    )
  const protectedAction = busy || (!info?.recent && info?.otp && code.length !== 6)
  return (
    <Pane
      key="access"
      title={tr('ورود و امنیت')}
      back={back}
      error={error}
      notice={notice}
      busy={busy}
    >
      {!info ? (
        busy ? (
          <ActivityIndicator color={color} />
        ) : (
          <Btn label={tr('تلاش دوباره')} icon="retry" go={() => run(load)} />
        )
      ) : (
        <>
          {(info.google?.enabled || info.google?.email) && (
            <Surface>
              <View style={ui.panel}>
                <T bold style={ui.title}>
                  {tr('ورود با گوگل')}
                </T>
                {info.google.email ? (
                  <T style={[ui.hint, ltr]}>{info.google.email}</T>
                ) : (
                  <T style={ui.hint}>
                    {tr(
                      'حساب گوگل خودت را همین‌جا متصل کن تا موقع ورود دوباره به همین دستیار برگردی.',
                    )}
                  </T>
                )}
                {!info.member && (
                  <>
                    {!info.recent &&
                      (info.otp ? (
                        <>
                          <T style={ui.hint}>
                            {tr('برای تغییر اتصال، کد Authenticator را وارد کن.')}
                          </T>
                          {pin}
                        </>
                      ) : (
                        <T style={ui.hint}>{tr('برای تغییر اتصال، یک‌بار دیگر وارد شو.')}</T>
                      ))}
                    {info.google.email ? (
                      remove === 'google' ? (
                        <Notice
                          title={tr('اتصال گوگل قطع شود؟')}
                          body={tr('برای ورود بعدی به کلید ورود یا کد نیاز داری.')}
                          color={red}
                          action={
                            <View style={s.row}>
                              <Btn
                                color={red}
                                label={tr('قطع اتصال')}
                                disabled={protectedAction || (!info.recent && !info.otp)}
                                go={() =>
                                  run(async () => {
                                    await api('access/google/remove', token, { code })
                                    cancel()
                                    await load()
                                    note(tr('اتصال گوگل قطع شد.'))
                                  })
                                }
                              />
                              <Btn label={tr('لغو')} go={cancel} />
                            </View>
                          }
                        />
                      ) : (
                        <Btn label={tr('قطع اتصال')} disabled={busy} go={() => choose('google')} />
                      )
                    ) : (
                      !protectedAction &&
                      (info.recent || info.otp) && (
                        <GoogleButton
                          token={token}
                          complete={(proof) =>
                            run(async () => {
                              await api('access/google', token, { ...proof, code })
                              cancel()
                              await load()
                              note(tr('حساب گوگل متصل شد.'))
                            })
                          }
                        />
                      )
                    )}
                  </>
                )}
              </View>
            </Surface>
          )}
          {!info.member && (
            <Surface>
              <View style={ui.panel}>
                <View style={s.row}>
                  <Glyph name="shield" color={info.otp ? ok : color} />
                  <T bold style={[ui.title, { flex: 1 }]}>
                    Authenticator
                  </T>
                  <T style={{ color: info.otp ? ok : dim, fontSize: 14 }}>
                    {info.otp ? tr('فعال') : tr('تنظیم نشده')}
                  </T>
                </View>
                <T style={ui.hint}>
                  {info.otp
                    ? tr('برای ورود با کد، عدد ۶ رقمی تازهٔ برنامه را وارد کن.')
                    : tr('با Google Authenticator یا برنامه‌های مشابه، بدون پیامک کد ورود بگیر.')}
                </T>
                {!info.otp && (
                  <Btn
                    primary
                    icon="plus"
                    label={tr('اتصال Authenticator')}
                    disabled={busy}
                    go={begin}
                  />
                )}
              </View>
            </Surface>
          )}
          <Surface>
            <View style={ui.panel}>
              <View style={s.row}>
                <Glyph name="fingerprint" />
                <T bold style={[ui.title, { flex: 1 }]}>
                  {tr('کلید ورود · Passkey')}
                </T>
              </View>
              <T style={ui.hint}>
                {web
                  ? tr('با اثر انگشت، چهره یا قفل دستگاه وارد شو.')
                  : tr(
                      'ثبت و استفاده از کلید ورود در مرورگر سازگار روی گوشی یا کامپیوتر در دسترس است.',
                    )}
              </T>
              {!info.recent &&
                (web || info.keys.length > 0) &&
                (info.otp ? (
                  <>
                    <T style={ui.hint}>
                      {tr('برای تغییر کلیدها، کد تازهٔ Authenticator را وارد کن.')}
                    </T>
                    {pin}
                  </>
                ) : (
                  <T style={ui.hint}>
                    {info.member
                      ? tr('برای تغییر کلیدها دوباره وارد حساب شو.')
                      : tr('برای تغییر کلیدها، ابتدا Authenticator را فعال کن یا دوباره وارد شو.')}
                  </T>
                ))}
              {info.keys.map((k, i) => (
                <View key={k.id} style={{ gap: 9 }}>
                  <View style={s.row}>
                    <View style={{ flex: 1 }}>
                      <T bold>
                        {tr('کلید ')}
                        {fa(i + 1)}
                      </T>
                      <T style={s.sub}>{new Date(k.created).toLocaleDateString(uiLocale)}</T>
                    </View>
                    <Btn
                      round
                      label={tr('حذف کلید')}
                      icon="trash"
                      color={red}
                      disabled={busy}
                      go={() => choose(k.id)}
                    />
                  </View>
                  {remove === k.id && (
                    <Notice
                      title={tr('این کلید از تیمیفی حذف شود؟')}
                      body={tr('پیش از حذف، مطمئن شو راه دیگری برای ورود داری.')}
                      color={red}
                      action={
                        <View style={s.row}>
                          <Btn
                            label={tr('حذف کلید')}
                            color={red}
                            disabled={protectedAction}
                            go={() =>
                              run(async () => {
                                await api('access/remove', token, { id: k.id, code })
                                cancel()
                                await load()
                                note(tr('کلید حذف شد.'))
                              })
                            }
                          />
                          <Btn label={tr('لغو')} go={cancel} />
                        </View>
                      }
                    />
                  )}
                </View>
              ))}
              {web && (
                <Btn
                  label={tr('افزودن کلید ورود')}
                  icon="plus"
                  disabled={protectedAction || (!info.recent && !info.otp)}
                  go={() =>
                    run(async () => {
                      await registerKey(token, code)
                      cancel()
                      await load()
                      note(tr('کلید ورود ثبت شد.'))
                    })
                  }
                />
              )}
            </View>
          </Surface>
        </>
      )}
    </Pane>
  )
}
