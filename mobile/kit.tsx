import React, { useRef } from 'react'
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  type TextProps,
} from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
export const green = '#0a5a4b',
  ink = '#143632',
  dim = '#62766d',
  edge = '#e2ebe5',
  paper = '#fafbf8',
  red = '#a4432f',
  amber = '#94631d'
export const logo = require('./mark.png')
const paths: Record<string, string> = {
  gem: 'M7 4h10l5 6-10 11L2 10z M2 10h20 M7 4l2 6 3 11 3-11 2-6 M9 10l3-6 3 6',
  history: 'M3 11a9 9 0 1 1 2.2 7M3 5v6h6 M12 7v5l3 2',
  edit: 'M20 13.5v4A3.5 3.5 0 0 1 16.5 21h-10A3.5 3.5 0 0 1 3 17.5v-10A3.5 3.5 0 0 1 6.5 4H11m4.5 1.5 3 3M9 15l.7-3.7 8.4-8.4a2.12 2.12 0 0 1 3 3l-8.4 8.4z',
  stock: 'M3 7l9-5 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5v4',
  bag: 'M5 8h14l2 12H3L5 8zM8 10V7a4 4 0 0 1 8 0v3M12 12v5M9.5 14.5h5',
  sales: 'M3 21v-7h4v7zM10 21V10h4v11zM17 21V7h4v14zM3 9l6-3 3 1 6-5',
  clients: 'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20c0-7 14-7 14 0ZM16 5a3 3 0 0 1 0 6M18 15q4 1 4 5',
  alert: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.5v5.5M12 16.4v.1',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5.5M12 7.6v.1',
  done: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.3l2.8 2.8L16 9.6',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3.5 12h17M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18',
  report: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16',
  mic: 'M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1 M12 18v4M9 22h6',
  send: 'M12 20V4m-7 7 7-7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  check: 'M4 12l5 5L20 6',
  play: 'M7 4v16l13-8Z',
  pause: 'M8 5v14m8-14v14',
  trash:
    'M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7',
  stop: 'M5 5h14v14H5z',
  find: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  cart: 'M3 4h2l2 11h11l3-8H6 M9 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0m10 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  back: 'M19 12H5m6 6-6-6 6-6',
  logout: 'M14 4H4v16h10M11 12h11m-4-4 4 4-4 4',
  retry: 'M3 4v6h6m-5.5-.5a9 9 0 1 1 1 7',
}
export function Icon({
  name,
  size = 22,
  color = green,
}: {
  name: string
  size?: number
  color?: string
}) {
  return (
    <Svg viewBox="0 0 24 24" width={size} height={size}>
      <Path
        d={paths[name] || paths.report}
        stroke={color}
        fill={['bag', 'stock', 'clients', 'sales', 'stop', 'play'].includes(name) ? color : 'none'}
        fillOpacity={['stop', 'play'].includes(name) ? 1 : 0.08}
        strokeWidth={size > 24 ? 1.45 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}
export const T = ({ style, bold, ...props }: TextProps & { bold?: boolean }) => (
  <Text
    {...props}
    style={[
      {
        fontFamily: bold ? 'Bold' : 'Regular',
        fontSize: 15,
        color: ink,
        writingDirection: 'rtl',
        textAlign: 'right',
      },
      style,
    ]}
  />
)
export function Btn({
  icon,
  label,
  go,
  primary,
  round,
  disabled,
  color,
  style,
}: {
  icon?: string
  label: string
  go: () => void
  primary?: boolean
  round?: boolean
  disabled?: boolean
  color?: string
  style?: any
}) {
  const tint = color || (primary ? 'white' : green)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={round ? 5 : 3}
      onPress={go}
      style={({ pressed }) => [
        s.btn,
        round && s.round,
        primary && { backgroundColor: green, borderWidth: 0 },
        style,
        { opacity: disabled ? 0.45 : pressed ? 0.66 : 1 },
      ]}
    >
      {icon && <Icon name={icon} size={round ? 20 : 17} color={tint} />}
      {!round && (
        <T bold style={{ color: tint, fontSize: 13.5, textAlign: 'center' }}>
          {label}
        </T>
      )}
    </Pressable>
  )
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
}) {
  const insets = useSafeAreaInsets()
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, backgroundColor: '#102f2a56', justifyContent: 'flex-end', direction: 'ltr' }}
      >
        <Pressable accessibilityLabel="بستن" style={StyleSheet.absoluteFill} onPress={close} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]}>
          <View style={[s.row, { justifyContent: 'space-between', marginBottom: 8 }]}>
            <T bold style={{ fontSize: 16, flex: 1 }} numberOfLines={1}>
              {title}
            </T>
            <Btn round icon="close" label="بستن" go={close} style={s.ghost} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
const tones = {
  error: { icon: 'alert', color: red, back: '#fbf1ee' },
  ok: { icon: 'done', color: green, back: '#eaf4ef' },
  info: { icon: 'info', color: dim, back: '#f0f4f1' },
}
// One quiet line for every result: what happened and, when it helps, what to do next.
export function Notice({
  tone,
  text,
  action,
  go,
  close,
  disabled,
}: {
  tone: keyof typeof tones
  text: string
  action?: string
  go?: () => void
  close?: () => void
  disabled?: boolean
}) {
  const { icon, color, back } = tones[tone]
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[s.row, s.notice, { backgroundColor: back }]}
    >
      <Icon name={icon} size={17} color={color} />
      <T selectable style={{ color, fontSize: 13, lineHeight: 21, flexShrink: 1, flexGrow: 1 }}>
        {text}
      </T>
      {action && go && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action}
          hitSlop={12}
          disabled={disabled}
          onPress={go}
          style={({ pressed }) => ({ opacity: pressed || disabled ? 0.5 : 1 })}
        >
          <T bold style={{ color, fontSize: 13 }}>
            {action}
          </T>
        </Pressable>
      )}
      {close && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="بستن پیام"
          hitSlop={12}
          onPress={close}
        >
          <Icon name="close" size={15} color={color} />
        </Pressable>
      )}
    </View>
  )
}
export const Busy = ({ size = 16 }: { size?: number }) => (
  <ActivityIndicator
    size="small"
    color={green}
    style={{ width: size, height: size, transform: [{ scale: size / 20 }] }}
  />
)
// Rows run from right to left, so a wide one has to open at its right end.
export function Wide({ children }: { children: React.ReactNode }) {
  const view = useRef<React.ComponentRef<typeof ScrollView>>(null),
    placed = useRef(false)
  return (
    <ScrollView
      ref={view}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
      onContentSizeChange={() => {
        if (!placed.current) view.current?.scrollToEnd({ animated: false })
        placed.current = true
      }}
    >
      {children}
    </ScrollView>
  )
}
export const Hero = ({ size }: { size: number }) => (
  <Image source={logo} style={{ height: size, width: size }} resizeMode="contain" />
)
export function Backdrop() {
  return (
    <LinearGradient
      style={StyleSheet.absoluteFill}
      colors={['#fcfbf8', '#f1f6eb', '#f1f8f3', '#fafaf6']}
      start={{ x: 0.2, y: 0 }}
      end={{ x: 0.76, y: 1 }}
    />
  )
}
export const shadow = {
  shadowColor: '#143729',
  shadowOpacity: 0.065,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
}
export const s = StyleSheet.create({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  btn: {
    flexDirection: 'row-reverse',
    gap: 7,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: edge,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 13,
    backgroundColor: '#fff',
  },
  round: {
    borderRadius: 20,
    width: 40,
    height: 40,
    minHeight: 40,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  ghost: { borderWidth: 0, backgroundColor: 'transparent' },
  notice: { gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 13 },
  search: {
    borderWidth: 1,
    borderColor: edge,
    backgroundColor: '#f7faf7',
    borderRadius: 13,
    paddingHorizontal: 12,
    marginBottom: 4,
  },
  field: {
    borderWidth: 1,
    borderColor: edge,
    backgroundColor: '#f7faf7',
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
    textAlign: 'right',
    writingDirection: 'rtl',
    fontFamily: 'Regular',
    fontSize: 15,
    color: ink,
    minHeight: 44,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#edf2ee',
    padding: 14,
    gap: 12,
  },
  sub: { color: dim, fontSize: 13 },
  sep: { borderBottomWidth: 1, borderColor: '#edf1ed', paddingVertical: 9 },
  sheet: {
    maxWidth: 590,
    alignSelf: 'center',
    width: '100%',
    maxHeight: '87%',
    backgroundColor: 'white',
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopRightRadius: 22,
    borderTopLeftRadius: 22,
  },
})
