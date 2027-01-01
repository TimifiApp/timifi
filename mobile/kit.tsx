import { usePull } from './PullMotion'
import { ControlSurface } from './ControlSurface'
import { useTheme } from './theme'
import { tr, uiDir, uiAlign } from './locale.ts'
import React from 'react'
import {
  Pressable,
  Animated,
  StyleSheet,
  Text,
  View,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type TextProps,
} from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Accent, Brand } from './identity'
const paths: Record<string, string> = {
  waveLive: 'M3 10v4M7.5 6v12M12 2v20M16.5 7v10M21 10v4',
  hangUp: 'M2 13q0-5 10-5t10 5v3h-5l-1-3q-4-1.5-8 0l-1 3H2Z',
  micOff: 'M3 3l18 18M9 5a3 3 0 0 1 6 0v6M5 10v1a7 7 0 0 0 11 6M19 10v1l-.4 2M12 18v4',
  archive: 'M3 4h18v4H3z M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4',
  pin: 'M14 3l7 7-2 2-2-1-4 5 1 3-9-9 3 1 5-4-1-2z M9 15l-6 6',
  more: 'M5 12h.2M12 12h.2M19 12h.2M5 11.5v1m7-1v1m7-1v1',
  link: 'M13 6l2-2a5 5 0 0 1 7 7l-4 4a5.1 5.1 0 0 1-7 0M11 18l-2 2a5 5 0 0 1-7-7l4-4a5.1 5.1 0 0 1 7 0M9 15l6-6',
  menu: 'M3.5 8.3h17M3.5 15.7h17',
  reply: 'M10 5l-7 6 7 6v-4c5 0 9 1 11 6 0-8-4-11-11-11z',
  erase: 'M9 5h12v14H9l-7-7zM12 9l6 6m0-6l-6 6',
  tab: 'M4 12h12m-6-6 6 6-6 6M20 5v14',
  pinStar: 'M12 3l2.8 5.9L21 10l-4.6 4.6 1.1 6.4-5.5-3.2L6.5 21l1-6.4L3 10l6.2-1.1Z',
  picture:
    'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 16l6-6 5 5 3-3 4 4M15 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  document: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h5',
  panel: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM14 4v16m3-12h1m-1 4h1',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  sparkle:
    'M10 4c.8 5.6 2.4 7.2 8 8-5.6.8-7.2 2.4-8 8-.8-5.6-2.4-7.2-8-8 5.6-.8 7.2-2.4 8-8ZM19 2v5m-2.5-2.5h5M19 17v4m-2-2h4',
  phone: 'M7 4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM11 19h2',
  snapshot:
    'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M7 8h10v8H7Z',
  monitor: 'M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v11H3zM12 16v4m-4 0h8',
  hide: 'M3 3l18 18M9 5a10 10 0 0 1 13 7l-3 4M6 7l-4 5q7 10 15 6M10 10a3 3 0 0 0 4 4',
  eye: 'M2 12q10-16 20 0-10 16-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  cursor: 'M4 3l16 8-7 2 5 6-3 2-5-6-3 6z',
  enter: 'M20 5v9H4m5-5-5 5 5 5',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c-5 4-5 14 0 18 5-4 5-14 0-18Z',
  up: 'M6 15l6-6 6 6',
  palette:
    'M21 12a9 9 0 1 0-9 9h1.5a2 2 0 0 0 1.6-3.2l-.4-.6a2 2 0 0 1 1.6-3.2H19a2 2 0 0 0 2-2ZM7 12h.2M9 8.5h.2M13 7h.2M16.5 9.5h.2',
  call: 'M5 3h4l2 5-2.6 1.8a13 13 0 0 0 5.8 5.8L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z',
  expand: 'M14 4h6v6M20 4l-8 8M10 20H4v-6M4 20l8-8',
  chat: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-3.4A2 2 0 0 1 3 16V6a2 2 0 0 1 2-2ZM8 9h8m-8 4h5',
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0zM4 21a8 6 0 0 1 16 0',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2',
  usage: 'M4 4v16h17M9 15v-4m5 4V5m5 10V9',
  down: 'M6 9l6 6 6-6',
  bell: 'M6 9a6 6 0 1 1 12 0c0 5 2.5 6 2.5 8H3.5C3.5 15 6 14 6 9ZM10 20a2.4 2.4 0 0 0 4 0',
  fingerprint:
    'M3 11a9 9 0 0 1 18 0v3M6 18c1-2 1-4 1-7a5 5 0 0 1 10 0q0 7 2 8M10 21q2-4 2-10m2 6 1 4',
  checks: 'M3 6l2 2 4-5M3 16l2 2 4-5M12 6h9m-9 10h9',
  prev: 'M9 5l7 7-7 7',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 11v5m0-9v.4',
  flash: 'M13 2 4 14h7l-1 8 10-13h-8Z',
  off: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM6 6l12 12',
  lock: 'M7 10V8a5 5 0 0 1 10 0v2M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM12 14v3',
  sliders:
    'M4 7h8m4 0h4M4 17h4m4 0h8M16 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM12 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  plug: 'M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-14 0V8Zm7 10v3',
  next: 'M15 5l-7 7 7 7',
  shield: 'M12 2l8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5l8-3Zm-3 10 2 2 4-5',
  settings:
    'M10 3.5 10.6 2h2.8l.6 1.5 1.9.8 1.6-.7 2 2-.7 1.6.9 2 1.7.6v3.1l-1.7.7-.9 2 .7 1.7-2 2-1.6-.7-1.9.8-.6 1.8h-2.8L10 19.4l-2-.8-1.6.7-2-2 .7-1.7-.8-2-1.7-.7V9.8l1.7-.6.8-2-.7-1.6 2-2 1.6.7Z M15.4 11.6a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0',
  copy: 'M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1',
  undo: 'M9 5l-6 6 6 6M4 11h10a7 7 0 0 1 7 7',
  history: 'M3 11a9 9 0 1 1 2.2 7M3 5v6h6 M12 7v5l3 2',
  alert: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7.5v5M12 16v.2',
  pencil: 'M15.6 4.2l4.2 4.2M4 15.8 16.6 3.2a2.97 2.97 0 0 1 4.2 4.2L8.2 20 3 21Z',
  edit: 'M20 13.5v4A3.5 3.5 0 0 1 16.5 21h-10A3.5 3.5 0 0 1 3 17.5v-10A3.5 3.5 0 0 1 6.5 4H11m4.5 1.5 3 3M9 15l.7-3.7 8.4-8.4a2.12 2.12 0 0 1 3 3l-8.4 8.4z',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5v4',
  bag: 'M5 8h14l2 12H3L5 8zM8 10V7a4 4 0 0 1 8 0v3M12 12v5M9.5 14.5h5',
  chart: 'M3 21v-7h4v7zM10 21V10h4v11zM17 21V7h4v14zM3 9l6-3 3 1 6-5',
  people: 'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20c0-7 14-7 14 0ZM16 5a3 3 0 0 1 0 6M18 15q4 1 4 5',
  calendar: 'M4 6h16v15H4zM4 11h16M8 3v5m8-5v5',
  tool: 'M14.5 6.5a4.5 4.5 0 0 1 6-3l-3 3 .5 2.5 2.5.5 3-3a4.5 4.5 0 0 1-6 6L8 22l-4.5-4.5 9.5-9.5a4.5 4.5 0 0 1 1.5-1.5Z',
  report: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16',
  mic: 'M4.5 10v1a7.5 7.5 0 0 0 15 0v-1 M12 18.5v3.5',
  send: 'M12 20V4m-7 7 7-7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  memory:
    'M5 4a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2ZM3 7h4M3 12h4M3 17h4M11 8h5M11 12h4',
  plus: 'M4 12h16M12 4v16',
  minus: 'M5 12h14',
  check: 'M4 12l5 5L20 6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  speaker: 'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
  play: 'M7 4v16l13-8Z',
  pause: 'M8 5v14m8-14v14',
  trash:
    'M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7',
  stop: 'M5 5h14v14H5z',
  find: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  cart: 'M3 4h2l2 11h11l3-8H6 M9 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0m10 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  back: 'M19 12H5m6 6-6-6 6-6',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
  system: 'M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M12 18v3m-4 0h8',
  logout: 'M14 4H4v16h10M11 12h11m-4-4 4 4-4 4',
  retry: 'M3 4v6h6m-5.5-.5a9 9 0 1 1 1 7',
}
export function Icon({
  name,
  size = 22,
  color: override,
}: {
  name: string
  size?: number
  color?: string
}) {
  const accent = React.useContext(Accent)
  const color = override || accent
  return (
    <Svg viewBox="0 0 24 24" width={size} height={size}>
      {name === 'mic' && (
        <Path fill={color} d="M8.25 5.5a3.75 3.75 0 0 1 7.5 0V11a3.75 3.75 0 0 1-7.5 0Z" />
      )}
      <Path
        d={paths[name] || paths.report}
        stroke={color}
        fill={
          ['bag', 'box', 'people', 'chart', 'stop', 'play', 'call'].includes(name) ? color : 'none'
        }
        fillOpacity={['stop', 'play', 'call'].includes(name) ? 1 : 0.08}
        strokeWidth={name === 'call' ? 1.15 : size >= 20 ? 2 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}
export function T({ style, bold, ...props }: TextProps & { bold?: boolean }) {
  const { ink } = useTheme()
  return (
    <Text
      {...props}
      {...(Platform.OS === 'web'
        ? { dir: StyleSheet.flatten(style)?.writingDirection || uiDir }
        : {})}
      style={[
        {
          fontFamily: bold ? 'Bold' : 'Regular',
          fontSize: 15,
          color: ink,
          writingDirection: uiDir,
          textAlign: uiAlign,
        },
        style,
        // Android mirrors left/right when the layout itself is RTL. Keep the
        // layout physical and let native bidi shape each paragraph.
        Platform.OS === 'android' && { direction: 'ltr' },
      ]}
    />
  )
}
export function Btn({
  icon,
  label,
  go,
  primary,
  round,
  orb,
  inset,
  disabled,
  color,
  style,
}: {
  icon?: string
  label: string
  go: () => void
  primary?: boolean
  round?: boolean
  orb?: boolean
  inset?: boolean
  disabled?: boolean
  color?: string
  style?: any
}) {
  const theme = useTheme()
  const { s } = theme
  const green = React.useContext(Accent)
  const tint = color || (primary ? theme.onAccent : orb ? theme.ink : green)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      {...(Platform.OS === 'web' && round ? { title: label } : {})}
      onPress={go}
      style={({ pressed }) => [
        s.btn,
        round && s.round,
        orb && {
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: 'transparent',
          borderWidth: 0,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
        primary && { backgroundColor: green, borderWidth: 0 },
        inset && { width: 46, height: 46, backgroundColor: 'transparent', borderWidth: 0 },
        style,
        { opacity: disabled ? 0.45 : pressed ? 0.66 : 1 },
      ]}
    >
      {orb && !primary && <ControlSurface inset={2} radius={20} />}
      {inset && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: primary ? green : theme.controlFill,
          }}
        />
      )}
      {icon && (
        <View pointerEvents="none" style={{ zIndex: 1 }}>
          <Icon name={icon} size={orb ? 22 : inset ? 21 : round ? 19 : 17} color={tint} />
        </View>
      )}
      {!round && (
        <T bold style={{ color: tint, fontSize: 14, textAlign: 'center' }}>
          {label}
        </T>
      )}
    </Pressable>
  )
}
export function Sheet({
  centered,
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
  centered?: boolean
}) {
  const { s, veil } = useTheme()
  const insets = useSafeAreaInsets()
  const drag = usePull(centered ? undefined : close, 'down')
  return (
    <Modal transparent animationType={drag.reduced ? 'none' : 'fade'} onRequestClose={close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{
          flex: 1,
          ...veil,
          justifyContent: centered ? 'center' : 'flex-end',
          direction: 'ltr',
        }}
      >
        <Pressable
          accessibilityLabel={tr('بستن')}
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <Animated.View
          style={[
            s.sheet,
            { transform: drag.transform },
            centered && { borderRadius: 22, maxWidth: 460 },
            { paddingBottom: Math.max(insets.bottom, 18) },
          ]}
        >
          <View {...drag.handlers} style={drag.touch}>
            {!centered && (
              <View
                style={{
                  alignSelf: 'center',
                  width: 34,
                  height: 4,
                  borderRadius: 2,
                  marginTop: -9,
                  marginBottom: 6,
                  backgroundColor: '#88889865',
                }}
              />
            )}
            <View style={[s.row, { justifyContent: 'space-between', marginBottom: 12 }]}>
              <T bold style={{ fontSize: 17 }}>
                {title}
              </T>
              <Btn round icon="close" label={tr('بستن')} go={close} />
            </View>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
// One quiet line for a problem or a finished action, with the next step beside it.
export function Notice({
  tone = 'error',
  text,
  action,
  go,
  close,
  disabled,
}: {
  tone?: 'error' | 'ok' | 'info'
  text: string
  action?: string
  go?: () => void
  close?: () => void
  disabled?: boolean
}) {
  const { tones, s } = useTheme()
  const { icon, color, back } = tones[tone]
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      style={[
        s.row,
        {
          alignSelf: 'center',
          maxWidth: '100%',
          gap: 8,
          backgroundColor: back,
          borderRadius: 12,
          paddingHorizontal: 11,
          paddingVertical: 7,
        },
      ]}
    >
      <Icon name={icon} size={16} color={color} />
      <T selectable style={{ flexShrink: 1, fontSize: 13, lineHeight: 21, color }}>
        {text}
      </T>
      {!!action && !!go && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action}
          disabled={disabled}
          hitSlop={12}
          onPress={go}
          style={({ pressed }) => ({ opacity: pressed || disabled ? 0.5 : 1 })}
        >
          <T bold style={{ fontSize: 13, color }}>
            {action}
          </T>
        </Pressable>
      )}
      {!!close && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('بستن پیام')}
          hitSlop={12}
          onPress={close}
          style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
        >
          <Icon name="close" size={14} color={color} />
        </Pressable>
      )}
    </View>
  )
}
export const Hero = Brand

export function AssistantBadge({ size = 25 }: { size?: number }) {
  const theme = useTheme()
  return (
    <View
      pointerEvents="none"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.dark ? '#FAFAFC' : '#FFFFFF',
      }}
    >
      <Accent.Provider value={theme.dark ? '#19191C' : theme.ink}>
        <Brand size={Math.round(size * 0.74)} />
      </Accent.Provider>
    </View>
  )
}
export function Backdrop() {
  const theme = useTheme()
  const accent = React.useContext(Accent)
  return (
    <LinearGradient
      style={StyleSheet.absoluteFill}
      colors={theme.dark ? ['#000000', '#000000'] : [theme.surface, accent + '0B', theme.paper]}
      start={{ x: 0.2, y: 0 }}
      end={{ x: 0.76, y: 1 }}
    />
  )
}
export const shadow = {
  shadowColor: '#161727',
  shadowOpacity: 0.065,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
}
