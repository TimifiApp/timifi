import React, { useState, useRef, useEffect, useContext } from 'react'
import {
  View,
  Pressable,
  TextInput,
  Switch,
  Modal,
  KeyboardAvoidingView,
  Image,
  ScrollView,
  Platform,
  ActivityIndicator,
  useWindowDimensions,
  AppState,
  Keyboard,
  StyleSheet,
} from 'react-native'
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { Layout, Pane, ui, muted, ok, red, ltr } from './SettingsUI'
import { T, Btn, Icon, s, ink, edge, dim, paper } from './kit'
import { Accent } from './identity'
import { api, fa } from './net'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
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
type Props = {
  days: string
  requested?: string
  back?: () => void
  token: string
  room: string
  close: () => void
  status: (host: string) => void
}
const domain = (url: string) => url.replace(/^https:\/\//, '')
export function BrowserWindow(props: Props) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const desktop = width >= 740 && height >= 540
  const navigateBack = useRef<undefined | (() => void)>(undefined)
  const [keyboard, set] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const v = window.visualViewport
    const resize = () =>
      set(v && v.scale === 1 ? Math.max(0, window.innerHeight - v.height - v.offsetTop) : 0)
    resize()
    v?.addEventListener('resize', resize)
    return () => v?.removeEventListener('resize', resize)
  }, [])
  return (
    <Modal
      transparent
      animationType={desktop ? 'fade' : 'slide'}
      onRequestClose={() => {
        ;(navigateBack.current || props.close)()
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        style={{
          flex: 1,
          paddingBottom: keyboard,
          direction: 'ltr',
          alignItems: 'center',
          justifyContent: desktop ? 'center' : 'flex-end',
          backgroundColor: '#16162E64',
        }}
      >
        <Pressable
          accessibilityLabel="بازگشت به گفتگو"
          style={StyleSheet.absoluteFill}
          onPress={props.close}
        />
        <Layout.Provider
          value={{
            desktop,
            pad: desktop ? 26 : width < 360 ? 14 : 19,
            close: props.close,
            navigateBack,
            closeLabel: 'بستن مرورگر',
          }}
        >
          <View
            style={{
              width: desktop ? Math.min(734, width - 48) : '100%',
              height: desktop ? Math.min(738, height - 56) : height - insets.top - 14,
              maxHeight: '100%',
              backgroundColor: 'white',
              overflow: 'hidden',
              borderRadius: desktop ? 27 : 0,
              borderTopLeftRadius: 26,
              borderTopRightRadius: 26,
              paddingBottom: desktop ? 0 : insets.bottom,
              paddingHorizontal: desktop ? 0 : Math.max(insets.left, insets.right),
            }}
          >
            <Browser {...props} />
          </View>
        </Layout.Provider>
      </KeyboardAvoidingView>
    </Modal>
  )
}
function Browser({ requested, back, token, room, close, status, days }: Props) {
  const color = useContext(Accent)
  const { width, height } = useWindowDimensions()
  const { desktop: wide, pad } = useContext(Layout)
  const [switching, chooseSite] = useState(false)
  const [focused, focus] = useState(false)
  const [inner, measure] = useState(0)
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
      const meta = ['info', 'open', 'forget', 'navigate'].includes(op)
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
      if (op === 'claim' || op === 'navigate') {
        chooseSite(false)
        type('')
        sync(result)
        manual(true)
        result = await request({ op: 'frame', id: result.id })
      }
      if (!alive.current || controller.signal.aborted) return
      sync(result)
      if (op === 'stop' || op === 'open') {
        chooseSite(false)
        manual(false)
        list.current?.scrollTo({ y: 0, animated: false })
        save(false)
        type('')
      }
      if (op === 'share') {
        finish()
        return
      }
    } catch (e) {
      if (!alive.current || controller.signal.aborted) return
      if (op === 'navigate') manual(false)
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
    if (requested) {
      type(requested)
      chooseSite(true)
      void run('navigate', { url: requested, mobile })
    } else void run('info')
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
      void run(switching ? 'navigate' : 'open', {
        url: /^[a-z]+:\/\//i.test(target) ? target : 'https://' + target,
        mobile,
        restore,
      })
  }
  function conceal() {
    abort.current?.abort()
    manual(false)
    clear()
    if (state) sync({ ...state, image: undefined, keyboard: '' })
    list.current?.scrollTo({ y: 0, animated: false })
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

  const maxW = inner || Math.max(240, (wide ? Math.min(975, width - 72) - 255 : width) - 2 * pad)
  const wideView = view && maxW >= 590 && state.width < state.height
  const available = wideView ? maxW - 262 : maxW
  const scale = state?.width
    ? Math.min(
        (available - 6) / state.width,
        Math.max(310, height - (wide ? 302 : 272)) / state.height,
        1,
      )
    : 1
  useEffect(() => {
    if (!view || wideView || !state?.keyboard) return
    const timer = setTimeout(
      () => list.current?.scrollTo({ y: Math.floor(state.height * scale) + 120, animated: true }),
      230,
    )
    return () => clearTimeout(timer)
  }, [view, wideView, !!state?.keyboard])
  const hint = (text: string) => <T style={styles.hint}>{text}</T>
  const tool = (icon: string, label: string, go: () => void) => (
    <Btn
      round
      icon={icon}
      label={label}
      disabled={busy}
      go={go}
      style={{ height: 40, minHeight: 40, width: 40, borderWidth: 0, backgroundColor: 'transparent' }}
    />
  )
  const screen = view && state && (
    <View style={{ alignItems: 'center', gap: 10, minWidth: 0 }}>
      {state.image ? (
        <View
          accessible
          accessibilityLabel={'صفحهٔ زندهٔ ' + host}
          style={{
            width: Math.floor(state.width * scale),
            height: Math.floor(state.height * scale),
            backgroundColor: 'white',
            borderWidth: 1,
            borderColor: edge,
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
      <View style={[s.row, { backgroundColor: muted, borderRadius: 24, gap: 5, padding: 3 }]}>
        {tool('back', 'بازگشت در سایت', () => void run('back'))}
        {tool('retry', 'تازه‌سازی سایت', () => void run('reload'))}
        {tool('up', 'بالای صفحه', () => scroll(-455))}
        {tool('down', 'پایین صفحه', () => scroll(455))}
        {tool('eye', 'به‌روزرسانی تصویر', () => void run('frame'))}
      </View>
    </View>
  )

  const controls = state?.live && (
    <View style={{ gap: 15, flex: wideView ? 1 : undefined, minWidth: 0 }}>
      {view && !!state.keyboard && (
        <View style={[s.card, { borderColor: color + '4D', padding: 12 }]}>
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

      {!state.locked && (
        <>
          {view && (
            <View style={[s.row, { alignItems: 'flex-start', gap: 8 }]}>
              <Icon name="shield" size={18} color={ok} />
              <T style={[styles.hint, { flex: 1 }]}>
                کنترل با توست. ورودی‌ها از سرور تیمیفی به سایت می‌رسند و وارد چت نمی‌شوند. دامنه را بررسی
                کن.
              </T>
            </View>
          )}
          {!view && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="ورود یا کنترل دستی"
              disabled={busy}
              onPress={() => void run('claim')}
              style={({ pressed }) => [
                s.row,
                styles.tile,
                { backgroundColor: pressed ? muted : 'white' },
              ]}
            >
              <View style={[styles.glyph, { backgroundColor: color + '10' }]}>
                <Icon name="cursor" size={22} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <T bold style={ui.title}>
                  ورود یا کنترل دستی
                </T>
                {hint(
                  state.shared || state.other
                    ? 'کنترل از دستیار به تو منتقل می‌شود.'
                    : 'برای ورود به حساب، خودت صفحه را ببین.',
                )}
              </View>
              <Icon name="next" color={dim} size={18} />
            </Pressable>
          )}
          {!state.shared && !state.other && (
            <>
              <View style={{ gap: 8, paddingHorizontal: 3 }}>
                <View style={s.row}>
                  <Icon name="lock" color={dim} size={18} />
                  <T style={{ flex: 1, fontSize: 14 }}>ذخیرهٔ ورود تا {fa(days)} روز</T>
                  <Switch
                    value={remember}
                    onValueChange={save}
                    accessibilityLabel="ذخیرهٔ ورود"
                    trackColor={{ true: color, false: '#C8CBD8' }}
                  />
                </View>
                {remember &&
                  hint('کوکی‌ها و داده‌های ورود این سایت به‌صورت رمزگذاری‌شده روی سرور ذخیره می‌شوند.')}
              </View>
              <View style={{ gap: 9 }}>
                <Btn
                  label="اتصال به گفتگو"
                  icon="chat"
                  primary
                  disabled={busy || !host || !!input}
                  style={{ minHeight: 51 }}
                  go={() => void run('share', { remember })}
                />
                <T style={[styles.hint, { textAlign: 'center' }]}>
                  با اتصال، دستیار در همین گفتگو متن و گزینه‌های صفحه را می‌بیند.
                </T>
              </View>
            </>
          )}
          {state.shared && <Btn label="بازگشت به گفتگو" icon="chat" primary go={finish} />}
        </>
      )}
      {confirm === 'stop' ? (
        <View style={{ gap: 8 }}>
          <T style={styles.hint}>همهٔ صفحه‌های این نشست بسته شوند؟</T>
          <View style={s.row}>
            <Btn
              label="بستن نشست"
              color={red}
              go={() => void run('stop')}
              disabled={busy}
              style={{ flex: 1 }}
            />
            <Btn label="انصراف" go={() => ask('')} />
          </View>
        </View>
      ) : (
        <View
          style={[
            s.row,
            {
              borderTopWidth: 1,
              borderColor: edge,
              paddingTop: 9,
              justifyContent: 'space-between',
              flexWrap: 'wrap',
            },
          ]}
        >
          {!state.locked && !state.other && (
            <Btn
              icon={view ? 'down' : 'plus'}
              label={view ? 'پنهان کردن' : 'سایت دیگر'}
              go={
                view
                  ? conceal
                  : () => {
                      type('')
                      chooseSite(true)
                      fail('')
                    }
              }
              disabled={busy}
              style={styles.plain}
            />
          )}
          <Btn
            label="پایان نشست"
            icon="off"
            color={red}
            disabled={busy}
            go={() => ask('stop')}
            style={styles.plain}
          />
        </View>
      )}
    </View>
  )
  const cancelSwitch = () => {
    chooseSite(false)
    type('')
    fail('')
  }
  const goBack = view ? conceal : switching && state?.live ? cancelSwitch : back
  const small = maxW < 370
  const opening = switching || !state?.live
  const phase = state?.locked
    ? 'باز در دستگاه دیگر'
    : state?.other
      ? 'متصل به گفتگوی دیگر'
      : state?.shared
        ? 'متصل به همین گفتگو'
        : 'سایت باز است'
  return (
    <Pane title="مرورگر من" back={goBack} busy={busy} error={error} scrollRef={list}>
      <View
        onLayout={(e) => measure(e.nativeEvent.layout.width)}
        style={{ width: '100%', gap: wide ? 21 : 17 }}
      >
        {!state && (
          <View style={{ paddingVertical: 56, gap: 16, alignItems: 'center' }}>
            {busy ? (
              <>
                <ActivityIndicator color={color} />
                <T style={ui.hint}>
                  {requested ? 'در حال باز کردن ' + domain(requested) : 'در حال اتصال به مرورگر'}
                </T>
              </>
            ) : (
              <Btn label="بررسی اتصال" icon="retry" go={() => void run('info')} />
            )}
          </View>
        )}
        {state && opening && (
          <>
            <View
              style={[
                s.row,
                styles.hero,
                { backgroundColor: color + '0D', paddingHorizontal: small ? 15 : 24 },
              ]}
            >
              <View style={{ flex: 1, gap: 7 }}>
                <T bold style={{ fontSize: small ? 18 : 22, lineHeight: 34 }}>
                  {state.live ? 'سایت دیگری باز کن' : 'کدام سایت را باز کنم؟'}
                </T>
                <T style={{ fontSize: small ? 13 : 14, color: dim, lineHeight: 23 }}>
                  {state.live
                    ? 'صفحهٔ قبلی در این نشست می‌ماند.'
                    : 'دستیار صفحه را می‌خواند. هر وقت خواستی خودت کنترل را بگیر.'}
                </T>
              </View>
              <BrowserArt tint={color} size={small ? 92 : maxW < 490 ? 116 : 160} />
            </View>
            <View style={{ gap: 12 }}>
              <T bold style={ui.title}>
                نشانی سایت
              </T>
              <View
                style={[
                  styles.inputRow,
                  { borderColor: focused ? color : edge, backgroundColor: focused ? 'white' : paper },
                ]}
              >
                <Icon name="lock" size={18} color={focused ? color : dim} />
                <TextInput
                  accessibilityLabel="نشانی سایت"
                  keyboardType="url"
                  autoCorrect={false}
                  autoCapitalize="none"
                  autoComplete="off"
                  maxLength={1200}
                  style={[
                    ltr,
                    { flex: 1, color: ink, fontSize: 16, minWidth: 0, height: 53, paddingHorizontal: 0 },
                    Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {},
                  ]}
                  placeholder="example.com"
                  placeholderTextColor="#9095A8"
                  value={url}
                  onFocus={() => focus(true)}
                  onBlur={() => focus(false)}
                  returnKeyType="go"
                  onChangeText={type}
                  onSubmitEditing={() => connect(url)}
                />
                {!!url && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="پاک کردن نشانی"
                    hitSlop={9}
                    onPress={() => type('')}
                  >
                    <Icon name="close" size={17} color={dim} />
                  </Pressable>
                )}
              </View>
              {!state.live && (
                <View style={[s.row, { borderRadius: 16, backgroundColor: muted, padding: 5, gap: 5 }]}>
                  {[true, false].map((phone) => {
                    const active = mobile === phone,
                      txt = phone ? 'نمای موبایل' : 'نمای دسکتاپ'
                    return (
                      <Pressable
                        key={txt}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => compact(phone)}
                        style={[s.row, styles.segment, active && styles.selected]}
                      >
                        <Icon
                          name={phone ? 'phone' : 'monitor'}
                          color={active ? color : dim}
                          size={18}
                        />
                        <T bold style={{ fontSize: 13, color: active ? color : dim }}>
                          {txt}
                        </T>
                      </Pressable>
                    )
                  })}
                </View>
              )}
            </View>
            <View style={{ gap: 10 }}>
              <Btn
                primary
                icon={busy ? 'clock' : 'next'}
                label={busy ? 'در حال اتصال…' : 'باز کردن سایت'}
                go={() => connect(url)}
                disabled={busy || !url.trim()}
                style={{ minHeight: 52, borderRadius: 16 }}
              />
              {state.live && (
                <Btn label="برگشت به صفحهٔ قبلی" go={cancelSwitch} disabled={busy} style={styles.plain} />
              )}
            </View>
            {!state.live && !!state.saved.length && (
              <View style={{ gap: 10 }}>
                <T bold style={ui.title}>
                  ورودهای ذخیره‌شده
                </T>
                {state.saved.map((v) => (
                  <View key={v.origin} style={[s.row, styles.tile, { paddingVertical: 10 }]}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      style={[s.row, { flex: 1 }]}
                      onPress={() => connect(v.origin, true)}
                    >
                      <View style={[styles.glyph, { backgroundColor: color + '0D' }]}>
                        <Icon name="globe" size={19} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <T bold style={styles.ltr} numberOfLines={1}>
                          {domain(v.origin)}
                        </T>
                        <T style={s.sub}>
                          تا {fa(Math.max(1, Math.ceil((v.until - Date.now()) / 86400000)))} روز دیگر
                        </T>
                      </View>
                    </Pressable>
                    {confirm === v.origin ? (
                      <>
                        <Btn
                          label="حذف شود؟"
                          color={red}
                          go={() => void run('forget', { origin: v.origin })}
                          disabled={busy}
                        />
                        {tool('close', 'انصراف', () => ask(''))}
                      </>
                    ) : (
                      tool('trash', 'حذف ورود ' + domain(v.origin), () => ask(v.origin))
                    )}
                  </View>
                ))}
              </View>
            )}
            <View style={[s.row, { gap: 8, alignItems: 'flex-start', paddingHorizontal: 3 }]}>
              <Icon name="shield" color={dim} size={17} />
              <T style={[styles.hint, { flex: 1 }]}>
                فقط سایت‌های عمومی HTTPS روی سرور باز می‌شوند. مرورگر پس از ۱۰ دقیقه بی‌کاری بسته می‌شود.
              </T>
            </View>
          </>
        )}
        {state && !opening && (
          <>
            <View
              style={[
                s.row,
                { borderRadius: 20, padding: 16, gap: 13, backgroundColor: view ? muted : color + '0C' },
              ]}
            >
              <View style={[styles.glyph, { backgroundColor: 'white' }]}>
                <Icon name={view ? 'lock' : 'globe'} size={23} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={[s.row, { gap: 6 }]}>
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: state.locked ? dim : ok,
                    }}
                  />
                  <T style={{ color: state.locked ? dim : ok, fontSize: 13 }}>
                    {view ? 'کنترل دستی' : phase}
                  </T>
                </View>
                <T bold selectable style={[styles.ltr, { fontSize: 17 }]}>
                  {host || 'در حال بارگذاری…'}
                </T>
              </View>
              {view && tool('down', 'پنهان کردن صفحه', conceal)}
            </View>
            {state.locked &&
              hint('کنترل صفحه با دستگاه دیگری است. برای شروع دوباره، نشست را پایان بده.')}
            <View
              style={{
                flexDirection: wideView ? 'row-reverse' : 'column',
                alignItems: wideView ? 'flex-start' : 'stretch',
                gap: 18,
              }}
            >
              {screen}
              {controls}
            </View>
          </>
        )}
      </View>
    </Pane>
  )
}

function BrowserArt({ tint, size }: { tint: string; size: number }) {
  return (
    <Svg width={size} height={size * 0.84} viewBox="0 0 180 150" accessible={false}>
      <Defs>
        <LinearGradient id="ocean" x1="0%" y1="0%" x2="95%" y2="100%">
          <Stop offset="0%" stopColor={tint} stopOpacity={0.57} />
          <Stop offset="100%" stopColor={tint} />
        </LinearGradient>
      </Defs>
      <Circle cx="83" cy="77" r="65" fill={tint} opacity={0.065} />
      <G transform="rotate(-9 90 75)">
        <Rect x="20" y="32" width="131" height="91" rx="15" fill={tint} opacity=".13" />
        <Rect
          x="23"
          y="25"
          width="131"
          height="91"
          rx="14"
          fill="white"
          stroke={tint}
          strokeOpacity=".32"
          strokeWidth="1.4"
        />
        <Path d="M24 46h129" stroke={tint} strokeOpacity=".19" />
        {[36, 44, 52].map((x, i) => (
          <Circle key={x} cx={x} cy="36" r="2.4" fill={tint} opacity={0.9 - i * 0.22} />
        ))}
        <Rect x="72" y="33" width="69" height="6" rx="3" fill={tint} opacity=".11" />
      </G>
      <Circle cx="89" cy="84" r="37" fill="url(#ocean)" />
      <G transform="rotate(-18 89 84)" stroke="white" strokeOpacity=".84" strokeWidth="1.6" fill="none">
        <Ellipse cx="89" cy="84" rx="17" ry="36" />
        <Path d="M52 84h74M59 62Q89 78 119 62M59 106Q89 90 119 106M89 47v74" />
      </G>
      <Path
        d="M107 91l44 15-18 6 12 15-10 8-12-16-9 14z"
        stroke="white"
        strokeWidth="3.8"
        strokeLinejoin="round"
        fill="#282241"
      />
      <Path d="M147 16q0 12 12 12-12 0-12 12 0-12-12-12 12 0 12-12Z" fill={tint} />
      <Path d="M33 110q0 9 9 9-9 0-9 9 0-9-9-9 9 0 9-9Z" fill="#F4A742" />
      <Circle cx="17" cy="60" r="3" fill={tint} opacity=".5" />
    </Svg>
  )
}
const styles = StyleSheet.create({
  ltr: { writingDirection: 'ltr', textAlign: 'right', direction: 'ltr' },
  hero: { borderRadius: 23, gap: 10, paddingVertical: 12, minHeight: 134 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 16,
    borderWidth: 1.3,
    borderRadius: 16,
  },
  segment: { flex: 1, borderRadius: 12, justifyContent: 'center', gap: 6, minHeight: 43 },
  selected: {
    backgroundColor: 'white',
    shadowColor: '#22243B',
    shadowRadius: 5,
    shadowOpacity: 0.09,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  tile: { borderWidth: 1, borderColor: edge, borderRadius: 19, padding: 15, gap: 12 },
  glyph: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  plain: { borderWidth: 0, paddingHorizontal: 7, backgroundColor: 'transparent' },
  hint: { fontSize: 13, lineHeight: 22, color: dim },
})
