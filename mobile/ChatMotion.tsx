import { useReduced } from './PullMotion'
import React, { useContext, useEffect, useRef, useState } from 'react'
import {
  Animated,
  BackHandler,
  Keyboard,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native'
import { isFa, tr, uiRow } from './locale.ts'
import { Icon, T } from './kit'
import { useTheme } from './theme'
import { Accent } from './identity'
import type { Quote } from './net'
import { messageAlign } from './chatRules'
import { completes, gutter, horizontal, positionAt } from './motion.ts'

const web = Platform.OS === 'web'
// A fixed left rail also keeps the navigation handle in the same place across languages.
const edge = -1
const ease = { stiffness: 310, damping: 32, mass: 0.92, useNativeDriver: !web }
const Motion = React.createContext(false)
type DrawerProps = {
  open: boolean
  enabled: boolean
  toggle: (open: boolean) => void
  children: React.ReactNode
  panel: React.ReactNode
}
export function ThreadDrawer({ open, enabled, toggle, children, panel }: DrawerProps) {
  const { width } = useWindowDimensions()
  const theme = useTheme()
  const span = Math.min(398, Math.round(width * 0.815))
  const reduced = useReduced()
  const slide = useRef(new Animated.Value(0)).current
  const [mounted, mount] = useState(false)
  useEffect(() => {
    if (!web || width >= 980) return
    // The browser's horizontal history gesture would otherwise leave the app.
    const nodes = [document.documentElement, document.body]
    const previous = nodes.map((n) => n.style.overscrollBehaviorX)
    nodes.forEach((n) => (n.style.overscrollBehaviorX = 'none'))
    return () => nodes.forEach((n, i) => (n.style.overscrollBehaviorX = previous[i]))
  }, [width])
  const config = useRef({ open, enabled, toggle, reduced, span, width })
  config.current = { open, enabled, toggle, reduced, span, width }
  function settle(expanded: boolean) {
    const end = expanded ? 1 : 0
    if (expanded) mount(true)
    if (config.current.reduced) {
      slide.setValue(end)
      mount(expanded)
    } else
      Animated.spring(slide, { ...ease, toValue: end, overshootClamping: true }).start(
        ({ finished }) => {
          if (finished && !expanded) mount(false)
        },
      )
  }
  useEffect(() => {
    if (open || mounted) settle(open)
    if (!open) return
    if (web) return // Conversations handles Escape, including its nested menu.
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      config.current.toggle(false)
      return true
    })
    return () => listener.remove()
  }, [open, reduced])
  const origin = useRef(0)
  const pan = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: (e) => {
          origin.current = e.nativeEvent.pageX
          return false
        },
        onMoveShouldSetPanResponderCapture: (_, g) => {
          const c = config.current
          if (!c.enabled || g.numberActiveTouches !== 1 || !horizontal(g.dx, g.dy)) return false
          const fromEdge = origin.current
          return c.open ? g.dx * edge > 0 : fromEdge <= gutter && g.dx * edge < 0
        },
        onPanResponderGrant: () => {
          Keyboard.dismiss()
          mount(true)
          slide.stopAnimation()
        },
        onPanResponderMove: (_, g) => {
          const c = config.current
          if (!c.reduced) slide.setValue(positionAt((c.open ? c.span : 0) - g.dx * edge, c.span))
        },
        onPanResponderRelease: (_, g) => {
          const c = config.current
          const sign = c.open ? edge : -edge
          if (c.enabled && completes(g.dx * sign, g.vx * sign, c.span * 0.32)) c.toggle(!c.open)
          else settle(c.open)
        },
        onPanResponderTerminate: () => {
          settle(config.current.open)
        },
      }),
    [slide],
  )
  const visible = mounted || open
  const translation = slide.interpolate({ inputRange: [0, 1], outputRange: [0, span] })
  return (
    <Motion.Provider value={reduced}>
      <View
        style={{ flex: 1, overflow: 'hidden', backgroundColor: theme.rail }}
        {...pan.panHandlers}
      >
        {visible && (
          <Animated.View
            testID="conversation-rail"
            aria-hidden={!open}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
            accessibilityViewIsModal
            pointerEvents={open ? 'auto' : 'none'}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: span,
              transform: [
                { translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [-span, 0] }) },
              ],
            }}
          >
            {panel}
          </Animated.View>
        )}
        <Animated.View
          testID="conversation-page"
          style={{
            flex: 1,
            overflow: 'hidden',
            backgroundColor: visible && theme.dark ? '#171717' : theme.paper,
            borderTopLeftRadius: visible ? 32 : 0,
            borderBottomLeftRadius: visible ? 32 : 0,
            transform: [{ translateX: translation }],
          }}
        >
          <View
            style={{ flex: 1 }}
            aria-hidden={open}
            accessibilityElementsHidden={open}
            importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
            pointerEvents={open ? 'none' : 'auto'}
            {...(web && open ? { inert: true } : {})}
          >
            {children}
          </View>
          {visible && (
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                { opacity: slide, backgroundColor: theme.dark ? '#00000063' : '#15172926' },
              ]}
              pointerEvents={open ? 'auto' : 'none'}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('بستن فهرست')}
                onPress={() => toggle(false)}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          )}
        </Animated.View>
      </View>
    </Motion.Provider>
  )
}

export function ReplySwipe({
  onReply,
  children,
  skipDrag = false,
  footer = false,
}: {
  onReply?: () => void
  children: React.ReactNode
  skipDrag?: boolean
  footer?: boolean
}) {
  const { width } = useWindowDimensions()
  const accent = useContext(Accent)
  const theme = useTheme()
  const reduced = useContext(Motion)
  const offset = useRef(new Animated.Value(0)).current
  const [hover, over] = useState(false)
  const [focus, focused] = useState(false)
  const [armed, arm] = useState(false)
  const current = useRef({ onReply, width, skipDrag, reduced })
  current.current = { onReply, width, skipDrag, reduced }
  const reset = () => {
    arm(false)
    Animated.spring(offset, { ...ease, toValue: 0 }).start()
  }
  const origin = useRef(0)
  const pan = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: (e) => {
          origin.current = e.nativeEvent.pageX
          return false
        },
        onMoveShouldSetPanResponder: (_, g) => {
          const c = current.current
          return (
            !!c.onReply &&
            !c.skipDrag &&
            (!web || !window.matchMedia('(pointer: fine)').matches) &&
            g.numberActiveTouches === 1 &&
            horizontal(g.dx, g.dy) &&
            origin.current > gutter &&
            origin.current < c.width - gutter
          )
        },
        onPanResponderMove: (_, g) => {
          const d = Math.abs(g.dx)
          arm(d >= 58)
          if (!current.current.reduced)
            offset.setValue(Math.sign(g.dx) * Math.min(76, d < 58 ? d : 58 + Math.sqrt(d - 58)))
        },
        onPanResponderRelease: (_, g) => {
          reset()
          if (completes(Math.abs(g.dx), Math.sign(g.dx) * g.vx, 58)) current.current.onReply?.()
        },
        onPanResponderTerminate: reset,
      }),
    [offset],
  )
  if (!onReply) return <>{children}</>
  const label = tr('پاسخ به پیام')
  const show = hover || focus || (reduced && armed) || skipDrag
  return (
    <View
      {...pan.panHandlers}
      {...(web ? { onPointerEnter: () => over(true), onPointerLeave: () => over(false) } : {})}
      style={
        web && !skipDrag
          ? ({ touchAction: 'pan-y' } as import('react-native').ViewStyle)
          : undefined
      }
    >
      <Animated.View style={{ transform: [{ translateX: offset }] }}>{children}</Animated.View>
      {([-1, 1] as const).map((sign) => (
        <Animated.View
          key={sign}
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: '50%',
            marginTop: -15,
            ...(sign === 1 ? { left: 7 } : { right: 7 }),
            opacity: offset.interpolate({
              inputRange: [-45, 0, 45],
              outputRange: sign === 1 ? [0, 0, 1] : [1, 0, 0],
              extrapolate: 'clamp',
            }),
            width: 30,
            height: 30,
            borderRadius: 15,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: accent + '18',
          }}
        >
          <Icon name="reply" size={17} color={armed ? accent : theme.dim} />
        </Animated.View>
      ))}
      {!footer && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={onReply}
          {...(web ? { title: label } : {})}
          onFocus={() => focused(true)}
          onBlur={() => focused(false)}
          pointerEvents={show ? 'auto' : 'box-none'}
          style={{
            position: 'absolute',
            bottom: 2,
            ...(isFa ? { left: 0 } : { right: 0 }),
            width: 36,
            height: 36,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: show ? 1 : 0,
          }}
        >
          <View
            pointerEvents="none"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.edge,
              borderWidth: 1,
              borderRadius: 15,
              padding: 6,
            }}
          >
            <Icon name="reply" size={15} color={accent} />
          </View>
        </Pressable>
      )}
    </View>
  )
}

export const complexText = (body: string) => /^(?:`{3}|~~~)|[|].+[|]/m.test(body)
export function AnswerBubble({ body, children }: { body: string; children: React.ReactNode }) {
  const theme = useTheme()
  if (complexText(body)) return <>{children}</>
  return (
    <View
      style={{
        alignSelf: isFa ? 'flex-start' : 'flex-end',
        maxWidth: '88%',
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: 19,
        ...(isFa ? { borderBottomLeftRadius: 7 } : { borderBottomRightRadius: 7 }),
        borderCurve: 'continuous',
        backgroundColor: theme.dark ? '#222222' : '#F0F1F6',
      }}
    >
      {children}
    </View>
  )
}

export function QuoteLine({ quote, clear }: { quote: Quote; clear?: () => void }) {
  const theme = useTheme()
  const accent = useContext(Accent)
  const reduced = useContext(Motion)
  const scale = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (!clear || reduced) {
      scale.setValue(1)
      return
    }
    scale.setValue(0)
    const enter = Animated.timing(scale, { toValue: 1, duration: 155, useNativeDriver: !web })
    enter.start()
    return () => enter.stop()
  }, [quote.id, quote.role, reduced, !!clear])
  return (
    <Animated.View
      style={{
        opacity: scale,
        transform: [{ translateY: scale.interpolate({ inputRange: [0, 1], outputRange: [5, 0] }) }],
        flexDirection: uiRow,
        alignItems: 'center',
        gap: 8,
        maxWidth: 730,
        width: clear ? '100%' : undefined,
        paddingHorizontal: 8,
        paddingVertical: clear ? 0 : 4,
        backgroundColor: accent + '0B',
        borderRadius: 13,
      }}
    >
      <Icon name="reply" size={15} />
      <T
        numberOfLines={1}
        style={[
          { flexShrink: 1, flexGrow: clear ? 1 : 0, color: theme.dim, fontSize: 13 },
          messageAlign(quote.text),
        ]}
      >
        {quote.text.replace(/\s+/g, ' ').slice(0, 180)}
      </T>
      {clear && (
        <Pressable
          accessibilityLabel={tr('لغو پاسخ')}
          accessibilityRole="button"
          onPress={clear}
          style={{ height: 38, width: 38, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="close" size={16} color={theme.dim} />
        </Pressable>
      )}
    </Animated.View>
  )
}
