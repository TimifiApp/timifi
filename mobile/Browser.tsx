import { useTheme } from './theme'
import { tr, uiRow, uiAlign, isFa } from './locale.ts'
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
import {} from './SettingsUI'
import { T, Btn, Icon } from './kit'
import { Accent } from './identity'
import { api, fa, type Job } from './net'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
type State = {
  resumed?: Job
  live: boolean
  shared: boolean
  other: boolean
  locked: boolean
  id: string
  rev: string
  origin: string
  width: number
  height: number
  mobile?: boolean
  image?: string
  stamp?: string
  keyboard?: string
  field?: { id: string; label: string; secret: boolean; kind: string }
  saved: { origin: string; until: number }[]
}
type Props = {
  autoSave: boolean
  waiting?: Job
  resumed: (j: Job) => void
  days: string
  requested?: string

  token: string
  room: string
  close: () => void
  status: (host: string) => void
}
const domain = (url: string) => url.replace(/^https:\/\//, '')
export function BrowserWindow({
  autoSave,
  waiting,
  resumed,
  requested,
  token,
  room,
  close,
  status,
  days,
}: Props) {
  const theme = useTheme()
  const { muted, red, s, ink, edge, dim } = theme
  const { width, height } = useWindowDimensions(),
    insets = useSafeAreaInsets()
  const wide =
    width >= 800 &&
    (Platform.OS === 'web'
      ? !/Android.+Mobile|iPhone|iPod/i.test(navigator.userAgent)
      : Math.min(width, height) >= 600)
  const mobile = !wide,
    color = useContext(Accent)
  const [typing, setTyping] = useState(false)
  const [keyboard, keyboardHeight] = useState(0)
  const [state, set] = useState<State>(),
    [url, type] = useState(''),
    [error, fail] = useState('')
  const [show, manual] = useState(false),
    [input, write] = useState(''),
    [visibility, see] = useState<boolean>()
  const [saveOrigin, setSaveOrigin] = useState('')
  const [active, foreground] = useState(true),
    [busy, load] = useState(false),
    [switching, chooseSite] = useState(false)
  const [menu, setMenu] = useState<'' | 'share' | 'more' | 'stop'>('')
  const [tip, suggest] = useState(false)
  const frame = useRef<React.ComponentRef<typeof View>>(null)
  const shellW = wide ? Math.min(1600, width - 36) : width - insets.left - insets.right
  const shellH = wide ? Math.min(1160, height - 36) : height - insets.top - insets.bottom
  const viewport = {
    width: Math.max(300, Math.floor(shellW)),
    height: Math.min(1100, Math.max(240, Math.floor(shellH - (wide ? 58 : 54)))),
  }
  const view =
    show && active && state?.live && !state.shared && !state.other && !state.locked && !switching
  const host = domain(state?.origin || '')
  const screenW = state?.width || viewport.width,
    screenH = state?.height || viewport.height
  const scale = Math.min(shellW / screenW, (shellH - (wide ? 58 : 54)) / screenH)
  const task =
    waiting?.room === room &&
    waiting.status === 'done' &&
    waiting.output?.browserWait &&
    state?.origin &&
    (!waiting.output.browserTarget || waiting.output.browserTarget.startsWith(state.origin + '/'))
      ? waiting
      : undefined
  const focused = view && !!state?.keyboard
  const field = state?.field
  const visible = visibility ?? (!!field && !field.secret)
  const title =
    field?.label ||
    (field?.kind === 'password'
      ? isFa
        ? 'رمز عبور'
        : 'Password'
      : field?.kind === 'email'
        ? isFa
          ? 'ایمیل'
          : 'Email'
        : field?.kind === 'search'
          ? isFa
            ? 'جست‌وجو'
            : 'Search'
          : tr('نوشتن در سایت'))
  // The Android modal may already be resized by the IME. Compensate only
  // for the remaining overlap, measured in the modal's own window.
  const hostView = useRef<React.ComponentRef<typeof View>>(null)
  const imeY = useRef<number | undefined>(undefined)
  const [imeOpen, showIme] = useState(false)
  const measureIme = () => {
    if (Platform.OS !== 'android') return
    hostView.current?.measureInWindow((_x, y, _w, h) => {
      const top = imeY.current
      keyboardHeight(top === undefined ? 0 : Math.max(0, Math.min(h - 120, y + h - top)))
    })
  }
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const shown = Keyboard.addListener('keyboardDidShow', (e) => {
      imeY.current = e.endCoordinates.screenY
      showIme(true)
      measureIme()
    })
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      imeY.current = undefined
      showIme(false)
      keyboardHeight(0)
    })
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [])
  const latest = useRef<State | undefined>(undefined),
    abort = useRef<AbortController | null>(null),
    alive = useRef(true)
  const down = useRef({ x: 0, y: 0 })
  const clear = () => {
    write('')
    see(undefined)
  }
  function finish() {
    abort.current?.abort()
    clear()
    close()
  }
  function sync(v: State) {
    if (v.origin !== latest.current?.origin || v.shared) setSaveOrigin('')
    if (
      v.origin !== latest.current?.origin ||
      v.field?.id !== latest.current?.field?.id ||
      (v.rev !== latest.current?.rev && !v.field)
    ) {
      clear()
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
      setMenu('')
    }
    const request = (body: { op: string } & Record<string, unknown>) => {
      const policy =
        autoSave && ['open', 'navigate', 'claim', 'share'].includes(body.op)
          ? { remember: 'auto' }
          : {}
      return api<State>(
        'browser',
        token,
        { room, ...body, ...policy },
        undefined,
        controller.signal,
      )
    }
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
        ...(['open', 'navigate', 'frame'].includes(op) ? { viewport, mobile } : {}),
        ...(quiet && prev?.image ? { seen: prev.stamp } : {}),
      })
      if (controller.signal.aborted) return
      if (quiet && result.stamp && result.stamp === prev?.stamp) result.image = prev.image
      if (op === 'info' && result.live && !result.shared && !result.other && !result.locked) {
        result = await request({ op: 'claim', id: result.id })
      }
      if (
        op === 'claim' ||
        op === 'navigate' ||
        op === 'open' ||
        (op === 'info' && result.live && !result.shared && !result.other && !result.locked)
      ) {
        chooseSite(false)
        type('')
        sync(result)
        manual(true)
        result = await request({ op: 'frame', id: result.id, viewport, mobile })
        suggest(true)
      }
      if (!alive.current || controller.signal.aborted) return
      sync(result)
      if (op === 'stop') {
        chooseSite(false)
        manual(false)
        setMenu('')
        type('')
      }
      if (op === 'share') {
        if (result.resumed) resumed(result.resumed)
        finish()
        return
      }
    } catch (e) {
      if (!alive.current || controller.signal.aborted) return
      if (op === 'navigate') chooseSite(true)
      fail(e instanceof Error ? e.message : tr('دوباره امتحان کن.'))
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
    if (!show || !active || busy || !state?.live || switching || !!menu) return
    const timer = setTimeout(
      () => void run('frame', {}, true),
      state.image &&
        (state.width !== viewport.width ||
          state.height !== viewport.height ||
          (state.mobile != null && state.mobile !== mobile))
        ? 180
        : state.image
          ? 3200
          : 900,
    )
    return () => clearTimeout(timer)
  }, [show, active, busy, state, switching, menu, viewport.width, viewport.height, mobile])
  const start = (address: string, restore = false) => {
    Keyboard.dismiss()
    const target = address.trim()
    if (target)
      void run(state?.live ? 'navigate' : 'open', {
        url: /^[a-z]+:\/\//i.test(target) ? target : 'https://' + target,
        mobile,
        restore,
      })
  }
  const goBack = () => {
    if (menu) setMenu('')
    else if (switching && state?.live) {
      chooseSite(false)
      type('')
      fail('')
    } else finish()
  }
  const backRef = useRef(goBack)
  backRef.current = goBack
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const v = window.visualViewport
    const resize = () =>
      keyboardHeight(
        v && v.scale === 1 ? Math.max(0, window.innerHeight - v.height - v.offsetTop) : 0,
      )
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') backRef.current()
    }
    v?.addEventListener('resize', resize)
    document.addEventListener('keydown', escape)
    resize()
    return () => {
      v?.removeEventListener('resize', resize)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  useEffect(() => {
    if (!tip || !view) return
    const id = setTimeout(() => suggest(false), 6000)
    return () => clearTimeout(id)
  }, [tip, view])
  const drag = (dy: number) => {
    if (Math.abs(dy) > 0)
      void run('scroll', { dy: Math.min(1500, Math.max(-1500, Math.round(dy))) })
  }
  const pending = useRef(0)
  const scrollAction = useRef(drag)
  scrollAction.current = drag
  const inFlight = useRef(busy)
  inFlight.current = busy
  useEffect(() => {
    if (!view || !state?.image || Platform.OS !== 'web') return
    const node = frame.current as unknown as HTMLElement
    let timer: ReturnType<typeof setTimeout> | undefined
    function flush() {
      timer = undefined
      if (inFlight.current) {
        timer = setTimeout(flush, 85)
        return
      }
      const dy = pending.current
      pending.current = 0
      scrollAction.current(dy)
    }
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY) return
      e.preventDefault()
      suggest(false)
      pending.current += (e.deltaY * (e.deltaMode === 1 ? 28 : 1)) / scale
      if (!timer) timer = setTimeout(flush, 60)
    }
    node?.addEventListener('wheel', wheel, { passive: false })
    return () => {
      node?.removeEventListener('wheel', wheel)
      clearTimeout(timer)
      pending.current = 0
    }
  }, [view, !!state?.image, scale])
  const tool = (icon: string, label: string, go: () => void, disabled = false, tint = ink) => (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      disabled={disabled}
      onPress={go}
      {...(Platform.OS === 'web' ? { title: label } : {})}
      style={(v) => ({
        width: wide ? 38 : 40,
        height: 40,
        opacity: disabled ? 0.38 : 1,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor:
          v.pressed || (v as { hovered?: boolean }).hovered ? color + '10' : 'transparent',
      })}
    >
      <Icon name={icon} color={tint} size={20} />
    </Pressable>
  )
  const row = (icon: string, label: string, go: () => void, tint = ink) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={go}
      disabled={busy}
      style={(v) => [
        s.row,
        {
          paddingHorizontal: 12,
          minHeight: 44,
          borderRadius: 12,
          backgroundColor:
            v.pressed || (v as { hovered?: boolean }).hovered ? muted : 'transparent',
        },
      ]}
    >
      <Icon name={icon} size={18} color={tint} />
      <T style={{ fontSize: 14, color: tint, flex: 1 }}>{label}</T>
    </Pressable>
  )
  const enter = () => {
    if (!busy && input) {
      void run('text', { value: input })
      clear()
    }
  }
  const openInput = () => {
    clear()
    setMenu('')
    chooseSite(true)
    type('')
    fail('')
  }
  const card = {
    borderColor: edge,
    borderWidth: 1,
    borderRadius: 18,
    backgroundColor: theme.surface,
    padding: 10,
    ...(Platform.OS === 'web' ? { boxShadow: '0 12px 40px #19163118' } : { elevation: 7 }),
  }
  const editing = switching || !state?.live
  const command = (
    <View style={{ ...card, width: '100%', maxWidth: 500, padding: 6, borderRadius: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 10 }}>
        <Icon name="globe" size={20} color={dim} />
        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          keyboardType="url"
          accessibilityLabel={tr('نشانی سایت')}
          editable={!busy}
          value={url}
          onChangeText={type}
          onSubmitEditing={() => start(url)}
          returnKeyType="go"
          placeholder="example.com"
          placeholderTextColor={dim}
          maxLength={1200}
          style={{
            direction: 'ltr',
            writingDirection: 'ltr',
            textAlign: 'left',
            fontSize: 16,
            flex: 1,
            height: 42,
            paddingHorizontal: 4,
            color: ink,
            ...(Platform.OS === 'web' ? { outlineWidth: 0 } : {}),
          }}
        />
        <Pressable
          accessibilityLabel={tr('باز کردن سایت')}
          accessibilityRole="button"
          disabled={busy || !url.trim()}
          onPress={() => start(url)}
          style={{
            height: 40,
            width: 40,
            borderRadius: 15,
            backgroundColor: url.trim() ? color : muted,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {busy ? (
            <ActivityIndicator color={color} />
          ) : (
            <View style={{ transform: [{ rotate: '180deg' }] }}>
              <Icon name="back" color={url.trim() ? theme.onAccent : dim} size={20} />
            </View>
          )}
        </Pressable>
      </View>
    </View>
  )
  return (
    <Modal transparent visible animationType={wide ? 'fade' : 'slide'} onRequestClose={goBack}>
      <View ref={hostView} collapsable={false} onLayout={measureIme} style={{ flex: 1 }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{
            flex: 1,
            direction: 'ltr',
            alignItems: 'center',
            justifyContent: 'center',
            paddingTop: wide ? 0 : insets.top,
            paddingBottom: keyboard + (wide || imeOpen || keyboard > 0 ? 0 : insets.bottom),
            ...(wide ? theme.veil : { backgroundColor: theme.surface }),
          }}
        >
          <Pressable
            accessibilityLabel={tr('بازگشت به گفتگو')}
            style={StyleSheet.absoluteFill}
            onPress={finish}
          />
          <View
            style={{
              width: shellW,
              ...(wide ? { height: shellH } : { flex: 1 }),
              maxHeight: '100%',
              backgroundColor: theme.surface,
              ...(wide && theme.floating),
              borderRadius: wide ? 20 : 0,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                gap: wide ? 5 : 0,
                alignItems: 'center',
                height: wide ? 58 : 54,
                paddingHorizontal: wide ? 12 : 5,
                borderBottomColor: edge,
                borderBottomWidth: 1,
              }}
            >
              {tool('close', tr('بستن مرورگر'), finish)}
              {view && (
                <>
                  {tool('back', tr('بازگشت در سایت'), () => void run('back'), busy)}
                  {wide && tool('retry', tr('تازه‌سازی سایت'), () => void run('reload'), busy)}
                </>
              )}
              {view ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('تغییر نشانی سایت')}
                  onPress={openInput}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 36,
                    borderRadius: 13,
                    paddingHorizontal: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 7,
                    backgroundColor: theme.muted,
                  }}
                >
                  <Icon name="lock" size={15} color={dim} />
                  <T
                    numberOfLines={1}
                    style={{ fontSize: 13, color: ink, writingDirection: 'ltr', flexShrink: 1 }}
                  >
                    {host}
                  </T>
                </Pressable>
              ) : (
                <T bold style={{ flex: 1, textAlign: 'center', fontSize: 15 }}>
                  {switching && state?.live ? tr('نشانی جدید') : tr('مرورگر من')}
                </T>
              )}
              {view && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('ادامه در چت')}
                  disabled={busy || !!input}
                  onPress={() => {
                    Keyboard.dismiss()
                    setMenu('share')
                  }}
                  style={{
                    flexDirection: uiRow,
                    alignItems: 'center',
                    gap: 7,
                    paddingHorizontal: wide ? 11 : 8,
                    opacity: busy || !!input ? 0.5 : 1,
                    marginHorizontal: wide ? 5 : 3,
                    height: 36,
                    borderRadius: 12,
                    backgroundColor: color + '10',
                  }}
                >
                  {wide && <Icon name="chat" size={17} color={color} />}
                  <T bold style={{ color, fontSize: wide ? 13 : 12 }}>
                    {tr('ادامه در چت')}
                  </T>
                </Pressable>
              )}
              {state?.live ? (
                switching ? (
                  tool('undo', tr('انصراف'), goBack)
                ) : (
                  tool('more', tr('گزینه‌های مرورگر'), () => {
                    Keyboard.dismiss()
                    setMenu('more')
                  })
                )
              ) : (
                <View style={{ width: 40 }} />
              )}
            </View>
            {busy && (
              <View
                style={{
                  position: 'absolute',
                  top: wide ? 55 : 51,
                  height: 2,
                  left: 8,
                  right: 8,
                  backgroundColor: color,
                  zIndex: 2,
                }}
              />
            )}
            {view && state ? (
              <View
                style={{
                  flex: 1,
                  alignItems: 'center',
                  backgroundColor: theme.muted,
                  overflow: 'hidden',
                }}
              >
                {state.image ? (
                  <View
                    key={state.id}
                    ref={frame}
                    accessible
                    accessibilityLabel={tr('صفحهٔ زندهٔ ') + host}
                    style={{
                      width: Math.floor(screenW * scale),
                      height: Math.floor(screenH * scale),
                      flexShrink: 0,
                      backgroundColor: theme.surface,
                      overflow: 'hidden',
                      ...(Platform.OS === 'web'
                        ? ({ cursor: 'pointer', touchAction: 'none', userSelect: 'none' } as any)
                        : {}),
                    }}
                    onStartShouldSetResponder={() => true}
                    onResponderTerminationRequest={() => false}
                    onResponderGrant={(e) => {
                      suggest(false)
                      down.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }
                    }}
                    onResponderRelease={(e) => {
                      if (busy) return
                      const { x, y } = down.current,
                        dy = y - e.nativeEvent.locationY
                      if (Math.abs(dy) > 9) drag(dy / scale)
                      else if (
                        Math.abs(x - e.nativeEvent.locationX) < 12 &&
                        Number.isFinite(x + y)
                      ) {
                        clear()
                        void run('tap', {
                          x: Math.max(0, Math.min(screenW - 1, Math.floor(x / scale))),
                          y: Math.max(0, Math.min(screenH - 1, Math.floor(y / scale))),
                        })
                      }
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
                  <ActivityIndicator color={color} style={{ marginTop: 48 }} />
                )}
                {tip && !focused && !!state.image && (
                  <View
                    style={[
                      s.row,
                      {
                        pointerEvents: 'none',
                        position: 'absolute',
                        bottom: 18,
                        backgroundColor: '#171A31E8',
                        paddingHorizontal: 14,
                        paddingVertical: 9,
                        borderRadius: 20,
                      },
                    ]}
                  >
                    <Icon name="cursor" color="white" size={17} />
                    <T style={{ fontSize: 12, color: 'white' }}>
                      {wide
                        ? tr('روی صفحه کلیک کن یا اسکرول کن')
                        : tr('مستقیم روی صفحه بزن یا بکش')}
                    </T>
                  </View>
                )}
              </View>
            ) : editing ? (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  flexGrow: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 16,
                  padding: wide ? 34 : 18,
                  paddingBottom: wide ? 86 : 48,
                }}
              >
                <View
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 22,
                    backgroundColor: color + '10',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="globe" size={34} />
                </View>
                <T bold style={{ fontSize: 21 }}>
                  {tr('کدام سایت را باز کنم؟')}
                </T>
                {command}
                <T style={{ fontSize: 12, color: dim, textAlign: 'center', lineHeight: 21 }}>
                  {tr('صفحه روی سرور باز می‌شود. رمز را فقط در خود سایت وارد کن.')}
                </T>
                {!!state?.saved?.length && (
                  <View style={{ width: '100%', maxWidth: 486, gap: 3, marginTop: 10 }}>
                    <T style={s.sub}>{tr('ورودهای ذخیره‌شده')}</T>
                    {state.saved.map((v) => (
                      <View key={v.origin}>
                        {row('lock', domain(v.origin), () => start(v.origin, true))}
                      </View>
                    ))}
                  </View>
                )}
              </ScrollView>
            ) : (
              <View
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 24,
                  gap: 15,
                }}
              >
                {busy || !active ? (
                  <ActivityIndicator color={color} />
                ) : (
                  <>
                    <Icon name="globe" size={32} />
                    <T bold>{host}</T>
                    <T style={s.sub}>
                      {state?.locked
                        ? tr('کنترل با دستگاه دیگری است')
                        : state?.other
                          ? tr('این صفحه در گفتگوی دیگری در دسترس است')
                          : tr('دستیار به صفحه دسترسی دارد')}
                    </T>
                    {!state?.locked && (
                      <View style={[s.row, { gap: 8 }]}>
                        <Btn label={tr('کنترل صفحه')} icon="cursor" go={() => void run('claim')} />
                        {state?.other && (
                          <Btn
                            label={isFa ? 'سایت دیگر' : 'Another site'}
                            icon="globe"
                            go={openInput}
                            style={{ borderWidth: 0 }}
                          />
                        )}
                      </View>
                    )}
                  </>
                )}
              </View>
            )}
            {focused && (
              <View
                style={{
                  paddingHorizontal: wide ? 18 : 8,
                  paddingVertical: wide ? 10 : 6,
                  backgroundColor: theme.soft,
                  borderTopWidth: 1,
                  borderColor: edge,
                }}
              >
                <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', gap: 5 }}>
                  <View style={[s.row, { gap: 5, paddingHorizontal: 5 }]}>
                    <T numberOfLines={1} style={{ fontSize: 12, color: ink, flex: 1 }}>
                      {title}
                    </T>
                    <Icon name="lock" size={12} color={dim} />
                    <T numberOfLines={1} style={{ fontSize: 11, color: dim }}>
                      {isFa ? 'از سرور می‌گذرد · خارج از چت' : 'Via server · outside chat'}
                    </T>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: wide ? 7 : 3 }}>
                    <View
                      style={{
                        flex: 1,
                        minWidth: 0,
                        flexDirection: 'row',
                        alignItems: 'center',
                        borderWidth: 1,
                        borderColor: typing ? color + 'A0' : edge,
                        ...(typing && Platform.OS === 'web'
                          ? { boxShadow: '0 0 0 3px ' + color + '0C' }
                          : {}),
                        borderRadius: 16,
                        backgroundColor: theme.surface,
                        paddingHorizontal: 4,
                        height: 48,
                      }}
                    >
                      {tool(
                        visible ? 'hide' : 'eye',
                        visible ? tr('پنهان کردن') : tr('نمایش ورودی'),
                        () => see(!visible),
                        false,
                        dim,
                      )}
                      <TextInput
                        autoFocus
                        value={input}
                        onChangeText={write}
                        onFocus={() => setTyping(true)}
                        onBlur={() => setTyping(false)}
                        secureTextEntry={!visible}
                        textContentType="none"
                        autoComplete="off"
                        importantForAutofill="no"
                        maxLength={1200}
                        autoCorrect={false}
                        autoCapitalize="none"
                        accessibilityLabel={tr('ورودی مستقیم سایت')}
                        placeholder={title}
                        accessibilityHint={title}
                        placeholderTextColor={dim}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 16,
                          color: ink,
                          height: 44,
                          paddingHorizontal: 5,
                          textAlign: uiAlign,
                          fontFamily: 'Regular',
                          ...(Platform.OS === 'web'
                            ? {
                                outlineStyle: 'solid' as const,
                                outlineColor: 'transparent',
                                outlineWidth: 0,
                              }
                            : {}),
                        }}
                        returnKeyType="done"
                        submitBehavior="submit"
                        onSubmitEditing={enter}
                      />
                      {input ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={tr('درج در سایت')}
                          disabled={busy}
                          onPress={enter}
                          style={({ pressed }) => ({
                            flexDirection: uiRow,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: color,
                            borderRadius: 12,
                            gap: 4,
                            height: 36,
                            minWidth: 36,
                            paddingHorizontal: 9,
                            opacity: pressed || busy ? 0.64 : 1,
                          })}
                        >
                          <Icon name="check" size={18} color={theme.onAccent} />
                          {width >= 360 && (
                            <T bold style={{ fontSize: 12, color: theme.onAccent }}>
                              {tr('درج')}
                            </T>
                          )}
                        </Pressable>
                      ) : (
                        tool(
                          'erase',
                          tr('پاک کردن یک حرف'),
                          () => void run('key', { key: 'Backspace' }),
                          busy,
                          dim,
                        )
                      )}
                    </View>
                    {!input && (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          backgroundColor: theme.edge,
                          borderRadius: 14,
                          padding: 2,
                        }}
                      >
                        {tool('tab', tr('کادر بعدی'), () => void run('key', { key: 'Tab' }), busy)}
                        <View style={{ width: 1, height: 18, backgroundColor: theme.edge }} />
                        {tool('enter', tr('اینتر'), () => void run('key', { key: 'Enter' }), busy)}
                      </View>
                    )}
                  </View>
                </View>
              </View>
            )}
            {!!error && (
              <View style={[s.row, { paddingHorizontal: 12, backgroundColor: theme.danger }]}>
                <T style={{ fontSize: 13, color: red, flex: 1 }}>{error}</T>
                {tool('close', tr('بستن پیام'), () => fail(''))}
              </View>
            )}
            {!!menu && (
              <>
                <Pressable
                  accessibilityLabel={tr('بستن گزینه‌ها')}
                  onPress={() => setMenu('')}
                  style={[StyleSheet.absoluteFill, { backgroundColor: '#2529441C' }]}
                />
                <View
                  style={{
                    ...card,
                    position: 'absolute',
                    top: wide ? 54 : 51,
                    right: 9,
                    width: Math.min(305, shellW - 18),
                    maxHeight: '84%',
                  }}
                >
                  <ScrollView keyboardShouldPersistTaps="always">
                    {menu === 'share' ? (
                      <View style={{ padding: 5, gap: 12 }}>
                        <T bold style={{ fontSize: 15 }}>
                          {tr('ادامه با دستیار')}
                        </T>
                        <T style={{ fontSize: 13, color: dim, lineHeight: 22 }}>
                          {tr('دستیار می‌تواند متن صفحهٔ ')}
                          {host} {tr('را بخواند و بخش‌های نمایشی را باز کند.')}
                        </T>
                        {task && (
                          <T numberOfLines={2} style={{ fontSize: 13, lineHeight: 21, color }}>
                            {tr('ادامهٔ بررسی «')}
                            {task.input}»
                          </T>
                        )}
                        {autoSave ? (
                          <T style={s.sub}>
                            {isFa
                              ? 'ورودت رمزگذاری‌شده تا ' +
                                fa(days) +
                                ' روز می‌ماند و در همهٔ گفتگوها استفاده می‌شود. از «تنظیمات ← مدیریت نشست‌ها» حذفش کن.'
                              : 'Your encrypted sign-in stays for ' +
                                days +
                                ' days and works in every chat. Remove it in Settings, Sessions.'}
                          </T>
                        ) : (
                          <View style={s.row}>
                            <T style={{ flex: 1 }}>
                              {isFa
                                ? 'ذخیرهٔ ورود تا ' + fa(days) + ' روز'
                                : 'Save sign-in for ' + days + ' days'}
                            </T>
                            <Switch
                              value={!!host && saveOrigin === host}
                              accessibilityLabel={isFa ? 'ذخیرهٔ ورود' : 'Save sign-in'}
                              onValueChange={(on) => setSaveOrigin(on ? host : '')}
                            />
                          </View>
                        )}
                        <View style={s.row}>
                          <Btn
                            primary
                            label={tr('اشتراک صفحه و ادامه')}
                            icon="chat"
                            disabled={busy || !!input}
                            go={() =>
                              void run('share', {
                                remember: !!host && saveOrigin === host,
                                resumeJob: task?.id,
                              })
                            }
                            style={{ minHeight: 39, paddingHorizontal: 13 }}
                          />
                          <Btn label={tr('انصراف')} go={goBack} style={{ borderWidth: 0 }} />
                        </View>
                      </View>
                    ) : menu === 'stop' ? (
                      <View style={{ gap: 9, padding: 6 }}>
                        <T bold>{tr('همهٔ صفحه‌های این نشست بسته شوند؟')}</T>
                        <View style={s.row}>
                          <Btn
                            label={tr('پایان نشست')}
                            icon="off"
                            color={red}
                            go={() => void run('stop')}
                          />
                          <Btn label={tr('انصراف')} go={goBack} style={{ borderWidth: 0 }} />
                        </View>
                      </View>
                    ) : (
                      <>
                        {view && (
                          <>
                            {row('plus', tr('سایت جدید'), openInput)}
                            {row('retry', tr('تازه‌سازی سایت'), () => void run('reload'))}
                            {row('up', tr('بالای صفحه'), () => drag(-Math.round(screenH * 0.78)))}
                            {row('down', tr('پایین صفحه'), () => drag(Math.round(screenH * 0.78)))}
                          </>
                        )}
                        {row('chat', tr('بازگشت به گفتگو'), finish)}
                        <View
                          style={{
                            height: 1,
                            backgroundColor: edge,
                            marginHorizontal: 10,
                            marginVertical: 4,
                          }}
                        />
                        {row('off', tr('پایان نشست'), () => setMenu('stop'), red)}
                      </>
                    )}
                  </ScrollView>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  )
}
