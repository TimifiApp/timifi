import React, { useState, useRef, useEffect, useContext } from 'react'
import {
  Modal,
  View,
  Pressable,
  TextInput,
  Switch,
  Image,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
  useWindowDimensions,
  AppState,
  Keyboard,
  StyleSheet,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { T, Btn, Icon, s, ink, edge, dim, paper } from './kit'
import { Accent } from './identity'
import { api, fa } from './net'
type State = {
  live: boolean
  shared: boolean
  other: boolean
  locked: boolean
  id: string
  rev: string
  origin: string
  width: number
  height: number
  image?: string
  stamp?: string
  keyboard?: string
  saved: { origin: string; until: number }[]
}
type Props = { token: string; room: string; close: () => void; status: (host: string) => void }
const domain = (url: string) => url.replace(/^https:\/\//, '')
export function Browser({ token, room, close, status }: Props) {
  const color = useContext(Accent)
  const { width, height } = useWindowDimensions(),
    insets = useSafeAreaInsets()
  const wide = width >= 800
  const [state, set] = useState<State>(),
    [url, type] = useState(''),
    [error, fail] = useState('')
  const [remember, save] = useState(false),
    [confirm, ask] = useState('')
  const [show, manual] = useState(false),
    [input, write] = useState(''),
    [visible, see] = useState(false)
  const [active, foreground] = useState(true),
    [busy, load] = useState(false)
  const [mobile, compact] = useState(!wide)
  const latest = useRef<State | undefined>(undefined),
    abort = useRef<AbortController | null>(null),
    alive = useRef(true)
  const down = useRef({ x: 0, y: 0 })
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const clear = () => {
    write('')
    see(false)
  }
  function finish() {
    abort.current?.abort()
    clear()
    close()
  }
  function sync(v: State) {
    if (v.rev !== latest.current?.rev) {
      clear()
      save(false)
    }
    latest.current = v
    set(v)
    status(v.shared ? domain(v.origin) : '')
  }
  async function run(op: string, data: Record<string, unknown> = {}, quiet = false) {
    if (abort.current) {
      if (quiet || busy) return
      abort.current.abort()
    }
    const controller = new AbortController()
    abort.current = controller
    if (!quiet) {
      fail('')
      load(true)
      ask('')
    }
    const request = (body: object) =>
      api<State>('browser', token, { room, ...body }, undefined, controller.signal)
    try {
      const prev = latest.current
      const meta = ['info', 'open', 'forget'].includes(op)
        ? {}
        : ['frame', 'stop', 'claim'].includes(op)
          ? { id: prev?.id }
          : { id: prev?.id, rev: prev?.rev }
      let result = await request({
        op,
        ...meta,
        ...data,
        ...(quiet && prev?.image ? { seen: prev.stamp } : {}),
      })
      if (controller.signal.aborted) return
      if (quiet && result.stamp && result.stamp === prev?.stamp) result.image = prev.image
      if (op === 'claim') {
        sync(result)
        manual(true)
        result = await request({ op: 'frame', id: result.id })
      }
      if (!alive.current || controller.signal.aborted) return
      sync(result)
      if (op === 'stop' || op === 'open') {
        manual(false)
        save(false)
        type('')
      }
      if (op === 'share') {
        finish()
        return
      }
    } catch (e) {
      if (!alive.current || controller.signal.aborted) return
      fail(e instanceof Error ? e.message : 'دوباره امتحان کن.')
      if (op !== 'info') {
        try {
          const v = await request({ op: 'info' })
          if (alive.current && !controller.signal.aborted) {
            if (!v.live || v.shared || v.other || v.locked || op === 'share') manual(false)
            sync(v)
          }
        } catch {
          manual(false)
          clear()
        }
      }
    } finally {
      if (abort.current === controller) {
        abort.current = null
        load(false)
      }
    }
  }
  useEffect(() => {
    alive.current = true
    void run('info')
    const update = () => {
      const showing =
        AppState.currentState !== 'background' &&
        AppState.currentState !== 'inactive' &&
        (Platform.OS !== 'web' || !document.hidden)
      foreground(showing)
      if (!showing) {
        clear()
        abort.current?.abort()
        if (latest.current) {
          latest.current = { ...latest.current, image: undefined, keyboard: '' }
          set(latest.current)
        }
      }
    }
    const sub = AppState.addEventListener('change', update)
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', update)
    return () => {
      alive.current = false
      abort.current?.abort()
      abort.current = null
      sub.remove()
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', update)
    }
  }, [])
  // Frames are requested only after an explicit takeover, while visible. No streaming in chat.
  useEffect(() => {
    if (!show || !active || busy || !state?.live) return
    const timer = setTimeout(() => void run('frame', {}, true), state.image ? 3200 : 900)
    return () => clearTimeout(timer)
  }, [show, active, busy, state])
  const connect = (address: string, restore = false) => {
    Keyboard.dismiss()
    const target = address.trim()
    if (target)
      void run('open', {
        url: /^[a-z]+:\/\//i.test(target) ? target : 'https://' + target,
        mobile,
        restore,
      })
  }
  const enter = () => {
    if (!input || busy) return
    void run('text', { value: input })
    clear()
  }
  const scroll = (dy: number) =>
    void run('scroll', { dy: Math.max(-1500, Math.min(1500, Math.round(dy))) })
  const host = domain(state?.origin || '')
  const view = show && active && !!state?.live
  const wideView = view && wide
  useEffect(() => {
    if (!view || wideView || !state?.keyboard) return
    const timer = setTimeout(
      () => list.current?.scrollTo({ y: Math.floor(state.height * scale) + 55, animated: true }),
      220,
    )
    return () => clearTimeout(timer)
  }, [view, wideView, !!state?.keyboard])
  const maxW = wideView ? Math.min(width - 385, 1080) : Math.min(width - 32, 510)
  const scale = state?.width
    ? Math.min(maxW / state.width, Math.max(280, height - (wideView ? 150 : 270)) / state.height, 1)
    : 1
  const pad = wide ? 22 : 14
  const hint = (text: string) => <T style={styles.hint}>{text}</T>
  const tool = (icon: string, label: string, go: () => void) => (
    <Btn
      round
      icon={icon}
      label={label}
      disabled={busy}
      go={go}
      style={{ width: 41, minHeight: 41, height: 41 }}
    />
  )
  const action = (label: string, icon: string, go: () => void, primary = true, disabled = false) => (
    <Btn primary={primary} label={label} icon={icon} disabled={busy || disabled} go={go} />
  )
  const screen = view && state && (
    <View style={{ alignItems: 'center', gap: 8 }}>
      {state.image ? (
        <View
          accessible
          accessibilityLabel={'صفحهٔ زندهٔ ' + host}
          style={{
            width: Math.floor(state.width * scale),
            height: Math.floor(state.height * scale),
            backgroundColor: 'white',
            overflow: 'hidden',
            borderRadius: 12,
            ...(Platform.OS === 'web' ? ({ touchAction: 'none' } as any) : {}),
          }}
          onStartShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => {
            down.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }
          }}
          onResponderRelease={(e) => {
            const { x, y } = down.current,
              delta = y - e.nativeEvent.locationY
            if (Math.abs(delta) > 10) scroll(delta / scale)
            else if (Math.abs(x - e.nativeEvent.locationX) < 12)
              void run('tap', { x: Math.floor(x / scale), y: Math.floor(y / scale) })
          }}
        >
          <Image
            pointerEvents="none"
            resizeMode="stretch"
            style={StyleSheet.absoluteFill}
            source={{ uri: 'data:image/jpeg;base64,' + state.image }}
          />
        </View>
      ) : (
        <View style={{ padding: 24 }}>
          <ActivityIndicator color={color} />
        </View>
      )}
      <View style={s.row}>
        {tool('back', 'بازگشت در سایت', () => void run('back'))}
        {tool('retry', 'تازه‌سازی سایت', () => void run('reload'))}
        {tool('up', 'بالای صفحه', () => scroll(-455))}
        {tool('down', 'پایین صفحه', () => scroll(455))}
        {tool('find', 'به‌روزرسانی تصویر', () => void run('frame'))}
      </View>
    </View>
  )

  const controls = state?.live && (
    <View style={{ gap: 12, width: wideView ? 300 : '100%', maxWidth: 500, alignSelf: 'center' }}>
      {view && !!state.keyboard && (
        <View style={[s.card, { borderColor: color + '4D' }]}>
          <View style={s.row}>
            <Icon name="lock" size={17} />
            <T bold style={{ flex: 1, fontSize: 14 }}>
              نوشتن در کادر انتخاب‌شده
            </T>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => see((v) => !v)}>
              <T style={{ color, fontSize: 13 }}>{visible ? 'پنهان کن' : 'نمایش'}</T>
            </Pressable>
          </View>
          <TextInput
            autoFocus
            value={input}
            onChangeText={write}
            secureTextEntry={!visible}
            textContentType="none"
            autoComplete="off"
            importantForAutofill="no"
            maxLength={1200}
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="ورودی مستقیم سایت"
            placeholder="فقط برای این سایت"
            placeholderTextColor={dim}
            style={[s.field, { textAlign: 'right', backgroundColor: paper }]}
            onSubmitEditing={enter}
          />
          <View style={s.row}>
            <Btn label="درج در سایت" primary disabled={busy || !input} go={enter} style={{ flex: 1 }} />
            {tool('back', 'پاک کردن یک حرف', () => void run('key', { key: 'Backspace' }))}
          </View>
          <View style={s.row}>
            <Btn
              label="کادر بعدی"
              go={() => void run('key', { key: 'Tab' })}
              disabled={busy || !!input}
              style={{ flex: 1 }}
            />
            <Btn
              label="اینتر"
              go={() => void run('key', { key: 'Enter' })}
              disabled={busy || !!input}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      )}
      {!view && (
        <View style={[s.card, { alignItems: 'center', gap: 8, padding: 22 }]}>
          <View style={[styles.orb, { backgroundColor: color + '12' }]}>
            <Icon name={state.shared ? 'check' : 'globe'} size={32} />
          </View>
          <T bold style={styles.title}>
            {state.locked
              ? 'باز در دستگاه دیگر'
              : state.other
                ? 'متصل به گفتگوی دیگر'
                : state.shared
                  ? 'متصل به همین گفتگو'
                  : 'سایت باز است'}
          </T>
          {hint(
            state.locked
              ? 'برای باز کردن صفحهٔ دیگری، ابتدا این نشست را پایان بده.'
              : state.shared
                ? 'در گفتگو بگو چه می‌خواهی. برای دیدن سایت و انجام کارهای شخصی، کنترل را بگیر.'
                : state.other
                  ? 'گرفتن کنترل، دسترسی گفتگوی قبلی را قطع می‌کند.'
                  : 'برای خواندن صفحه نیازی به نمایش تصویر نیست. اگر باید وارد حساب شوی، کنترل صفحه را بگیر.',
          )}
        </View>
      )}
      {!state.locked && (
        <>
          {view ? (
            <>
              {hint(
                'فقط خودت صفحه را کنترل می‌کنی. ورودی از سرور تیمیفی به سایت می‌رسد و به چت نمی‌رود. قبل از ورود، دامنه را بررسی کن.',
              )}
              {action(
                'پنهان کردن صفحه',
                'down',
                () => {
                  abort.current?.abort()
                  manual(false)
                  clear()
                  sync({ ...state, image: undefined, keyboard: '' })
                },
                false,
              )}
            </>
          ) : (
            action('ورود یا کنترل دستی', 'globe', () => void run('claim'), !state.shared)
          )}
          {!state.other && !state.shared ? (
            <View style={[s.card, { gap: 10 }]}>
              <View style={s.row}>
                <T bold style={{ fontSize: 14, flex: 1 }}>
                  ذخیرهٔ ورود تا ۷ روز
                </T>
                <Switch
                  value={remember}
                  onValueChange={save}
                  accessibilityLabel="ذخیرهٔ ورود"
                  trackColor={{ true: color }}
                />
              </View>
              {remember &&
                hint('کوکی‌ها و داده‌های ورود این سایت به‌صورت رمزگذاری‌شده روی سرور نگهداری می‌شوند.')}
              {hint('با اتصال، متن و گزینه‌های این سایت در اختیار دستیار همین گفتگو قرار می‌گیرد.')}
              {action(
                'اتصال به گفتگو',
                'chat',
                () => void run('share', { remember }),
                true,
                !host || !!input,
              )}
            </View>
          ) : (
            state.shared && action('بازگشت به گفتگو', 'chat', finish)
          )}
        </>
      )}
      {confirm === 'stop' ? (
        <View style={s.row}>
          <Btn
            label="بستن نشست"
            color="#B23945"
            go={() => void run('stop')}
            disabled={busy}
            style={{ flex: 1 }}
          />
          <Btn label="انصراف" go={() => ask('')} />
        </View>
      ) : (
        <Btn
          label="پایان نشست"
          icon="off"
          disabled={busy}
          color="#A43D4A"
          go={() => ask('stop')}
          style={{ backgroundColor: 'transparent', borderWidth: 0 }}
        />
      )}
    </View>
  )
  return (
    <Modal transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={finish}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        style={{
          flex: 1,
          backgroundColor: '#15172955',
          justifyContent: 'center',
          alignItems: 'center',
          padding: wide ? 18 : 0,
        }}
      >
        <View
          style={{
            backgroundColor: paper,
            width: '100%',
            maxWidth: wideView ? 1450 : 558,
            borderRadius: wide ? 26 : 0,
            maxHeight: '100%',
            flex: wide ? undefined : 1,
            paddingTop: wide ? 12 : insets.top + 6,
            paddingBottom: wide ? 0 : insets.bottom,
          }}
        >
          <View style={[s.row, { paddingHorizontal: pad, paddingBottom: 9 }]}>
            <View style={{ backgroundColor: color + '11', borderRadius: 14, padding: 10 }}>
              <Icon name={host ? 'lock' : 'globe'} size={22} />
            </View>
            <View style={{ flex: 1 }}>
              <T bold style={{ fontSize: 17 }}>
                مرورگر من
              </T>
              {host ? (
                <T selectable style={[s.sub, styles.ltr]}>
                  {host}
                </T>
              ) : (
                <T style={s.sub}>بسته شدن خودکار پس از ۱۰ دقیقه بی‌کاری</T>
              )}
            </View>
            {busy && <ActivityIndicator color={color} />}
            <Btn round label="بازگشت به گفتگو" icon="close" go={finish} />
          </View>
          <ScrollView
            ref={list}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: pad, gap: 15 }}
            style={{ flexShrink: 1 }}
          >
            {!!error && (
              <Pressable
                style={[s.row, { backgroundColor: '#FCEFEA', padding: 12, borderRadius: 14 }]}
                onPress={() => void run(view ? 'frame' : 'info')}
              >
                <Icon name="retry" size={19} color="#A23F26" />
                <T style={{ flex: 1, fontSize: 14, color: '#8F3824' }}>{error}</T>
              </Pressable>
            )}
            {!state && !busy && action('بررسی اتصال', 'retry', () => void run('info'))}
            {state && !state.live && (
              <>
                <View style={[s.card, { padding: 19, gap: 15 }]}>
                  <T bold style={{ fontSize: 18 }}>
                    کدام سایت را باز کنم؟
                  </T>
                  <TextInput
                    style={[s.field, styles.ltr, { textAlign: 'left', backgroundColor: paper }]}
                    placeholder="example.com"
                    placeholderTextColor={dim}
                    autoCorrect={false}
                    autoCapitalize="none"
                    autoComplete="off"
                    keyboardType="url"
                    value={url}
                    onChangeText={type}
                    maxLength={1200}
                    accessibilityLabel="نشانی سایت"
                    returnKeyType="go"
                    onSubmitEditing={() => connect(url)}
                  />
                  <View
                    style={{
                      ...s.row,
                      gap: 4,
                      backgroundColor: '#F1F2F7',
                      padding: 4,
                      borderRadius: 13,
                    }}
                  >
                    {['نمای موبایل', 'نمای دسکتاپ'].map((label, i) => (
                      <Pressable
                        key={label}
                        accessibilityRole="button"
                        accessibilityState={{ selected: mobile === (i === 0) }}
                        onPress={() => compact(i === 0)}
                        style={{
                          flex: 1,
                          paddingVertical: 8,
                          borderRadius: 10,
                          backgroundColor: mobile === (i === 0) ? 'white' : 'transparent',
                        }}
                      >
                        <T
                          bold
                          style={{
                            fontSize: 13,
                            color: mobile === (i === 0) ? color : dim,
                            textAlign: 'center',
                          }}
                        >
                          {label}
                        </T>
                      </Pressable>
                    ))}
                  </View>
                  {action('باز کردن سایت', 'globe', () => connect(url), true, !url.trim())}
                  {hint(
                    'سایت در مرورگر حساب تو روی سرور باز می‌شود. تصویر فقط با انتخاب کنترل دستی نمایش داده می‌شود.',
                  )}
                </View>
                {!!state.saved.length && (
                  <View style={s.card}>
                    <T bold>ورودهای ذخیره‌شده</T>
                    {state.saved.map((v) => (
                      <View
                        key={v.origin}
                        style={[s.row, { borderTopWidth: 1, borderColor: edge, paddingTop: 10 }]}
                      >
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          style={[s.row, { flex: 1 }]}
                          onPress={() => connect(v.origin, true)}
                        >
                          <Icon name="lock" size={18} />
                          <View style={{ flex: 1 }}>
                            <T bold style={styles.ltr}>
                              {domain(v.origin)}
                            </T>
                            <T style={s.sub}>
                              تا {fa(Math.max(1, Math.ceil((v.until - Date.now()) / 86400000)))} روز دیگر
                            </T>
                          </View>
                        </Pressable>
                        <Btn
                          label={confirm === v.origin ? 'حذف شود؟' : 'حذف'}
                          color="#AA3C49"
                          go={() =>
                            confirm === v.origin
                              ? void run('forget', { origin: v.origin })
                              : ask(v.origin)
                          }
                          disabled={busy}
                          style={{ minHeight: 39 }}
                        />
                      </View>
                    ))}
                  </View>
                )}
                <View style={[s.row, { paddingHorizontal: 6, alignItems: 'flex-start' }]}>
                  <Icon name="shield" size={18} color={dim} />
                  <T style={[styles.hint, { flex: 1 }]}>
                    فقط سایت‌های عمومی HTTPS را باز کن. رمز و کد تأیید را فقط داخل خود سایت وارد کن. بعضی
                    سایت‌ها ورود از مرورگر سرور را نمی‌پذیرند.
                  </T>
                </View>
              </>
            )}
            {state?.live && (
              <View
                style={{
                  flexDirection: wideView ? 'row-reverse' : 'column',
                  justifyContent: 'center',
                  gap: wideView ? 22 : 12,
                }}
              >
                {screen}
                {controls}
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
const styles = StyleSheet.create({
  ltr: { writingDirection: 'ltr', textAlign: 'right' },
  title: { fontSize: 19, color: ink, textAlign: 'center' },
  orb: { width: 66, height: 66, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 13, lineHeight: 22, color: dim },
})
