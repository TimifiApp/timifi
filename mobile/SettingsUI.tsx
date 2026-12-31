import { tr, uiAlign } from './locale.ts'
import React, { useContext, useEffect, useRef } from 'react'
import { View, Pressable, ScrollView, StyleSheet, Platform, ActivityIndicator } from 'react-native'
import { T, Icon, dim, edge, ink, s } from './kit'
import { Accent } from './identity'

export const Layout = React.createContext({
  desktop: false,
  closeLabel: tr('بستن تنظیمات'),
  pad: 19,
  close: () => {},
  navigateBack: { current: undefined as undefined | (() => void) },
})
export const muted = '#F6F7FB'
export const ok = '#10735F'
export const red = '#B33650'
export const amber = '#99600B'
export const ltr = { textAlign: 'left', direction: 'ltr', writingDirection: 'ltr' } as const

export function Glyph({ name, color, size = 40 }: { name: string; color?: string; size?: number }) {
  const accent = useContext(Accent)
  const tint = color || accent
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.34),
        backgroundColor: tint + '12',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={name} color={tint} size={size > 40 ? 23 : 20} />
    </View>
  )
}
export function SmallButton({
  name,
  label,
  go,
  disabled,
}: {
  name: string
  label: string
  go: () => void
  disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      disabled={disabled}
      onPress={go}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        width: 44,
        height: 44,
        borderRadius: 16,
        backgroundColor: pressed || hovered ? '#EBECF4' : muted,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Icon name={name} color={ink} size={21} />
    </Pressable>
  )
}
export function Notice({
  title,
  body,
  icon = 'info',
  color,
  action,
}: {
  title?: string
  body?: string
  icon?: string
  color?: string
  action?: React.ReactNode
}) {
  const accent = useContext(Accent)
  const tint = color || accent
  return (
    <View style={{ backgroundColor: tint + '0D', borderRadius: 17, padding: 14, gap: 9 }}>
      <View style={[s.row, { alignItems: 'flex-start', gap: 10 }]}>
        <View style={{ paddingTop: 2 }}>
          <Icon name={icon} color={tint} size={20} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          {!!title && (
            <T bold style={{ color: tint, fontSize: 15, lineHeight: 24 }}>
              {title}
            </T>
          )}
          {!!body && <T style={{ color: '#515367', fontSize: 14, lineHeight: 24 }}>{body}</T>}
        </View>
      </View>
      {action}
    </View>
  )
}
export function Surface({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: 'white', borderWidth: 1, borderColor: edge, borderRadius: 20 }}>
      {children}
    </View>
  )
}
export function Choice<K extends string>({
  labels,
  value,
  change,
  disabled,
  label,
}: {
  labels: Record<K, string>
  value: K
  change: (next: K) => void
  disabled: boolean
  label: string
}) {
  const accent = useContext(Accent)
  return (
    <View style={[s.row, { gap: 4, padding: 4, borderRadius: 16, backgroundColor: '#F2F3F8' }]}>
      {(Object.keys(labels) as K[]).map((key) => {
        const on = key === value
        return (
          <Pressable
            key={key}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityLabel={label + '، ' + labels[key]}
            accessibilityState={{ checked: on, disabled }}
            onPress={() => !on && change(key)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
              flex: 1,
              paddingHorizontal: 3,
              paddingVertical: 8,
              minHeight: 43,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? 'white' : hovered ? '#FAFAFD' : 'transparent',
              borderWidth: 1,
              borderColor: on ? accent + '31' : 'transparent',
              borderRadius: 13,
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <T bold={on} style={{ color: on ? accent : dim, fontSize: 14, textAlign: 'center' }}>
              {labels[key]}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}
type PaneProps = {
  scrollRef?: React.RefObject<React.ComponentRef<typeof ScrollView> | null>
  title: string
  back?: () => void
  busy?: boolean
  error?: string
  notice?: string
  footer?: React.ReactNode
  children: React.ReactNode
  scroll?: React.MutableRefObject<number>
}
export function Pane({
  title,
  back,
  busy,
  error,
  notice,
  footer,
  children,
  scroll,
  scrollRef,
}: PaneProps) {
  const { desktop, pad, close, navigateBack, closeLabel } = useContext(Layout)
  const color = useContext(Accent)
  const own = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const ref = scrollRef || own
  useEffect(() => {
    navigateBack.current = back
    return () => {
      navigateBack.current = undefined
    }
  }, [back, navigateBack])
  useEffect(() => {
    if (!scroll?.current) return
    const y = scroll.current
    const frame = requestAnimationFrame(() => ref.current?.scrollTo({ y, animated: false }))
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <View style={{ flex: 1, minWidth: 0, backgroundColor: 'white' }}>
      <View
        style={[
          s.row,
          {
            paddingHorizontal: pad,
            paddingVertical: desktop ? 19 : 11,
            borderBottomWidth: 1,
            borderColor: '#EFF0F6',
          },
        ]}
      >
        {!!back && <SmallButton name="prev" label={tr('برگشت')} go={back} />}
        <T accessibilityRole="header" bold style={{ fontSize: desktop ? 21 : 18, flex: 1 }}>
          {title}
        </T>
        {busy && <ActivityIndicator color={color} />}
        <SmallButton name="close" label={closeLabel} go={close} />
      </View>
      {error || notice ? (
        <View
          style={{
            marginHorizontal: pad,
            marginTop: 12,
            backgroundColor: (error ? red : ok) + '0C',
            paddingHorizontal: 13,
            paddingVertical: 9,
            borderRadius: 13,
          }}
        >
          <T
            accessibilityLiveRegion="polite"
            style={{ color: error ? red : ok, fontSize: 14, lineHeight: 23 }}
          >
            {error || notice}
          </T>
        </View>
      ) : null}
      <ScrollView
        ref={ref}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        onScroll={
          scroll
            ? (e) => {
                scroll.current = e.nativeEvent.contentOffset.y
              }
            : undefined
        }
        scrollEventThrottle={32}
        contentContainerStyle={{
          gap: desktop ? 20 : 16,
          paddingHorizontal: pad,
          paddingTop: desktop ? 23 : 18,
          paddingBottom: 28,
        }}
      >
        {children}
      </ScrollView>
      {!!footer && (
        <View
          style={{
            borderTopWidth: 1,
            borderColor: edge,
            paddingHorizontal: pad,
            paddingVertical: 13,
            gap: 8,
          }}
        >
          {footer}
        </View>
      )}
    </View>
  )
}
export const ui = StyleSheet.create({
  title: { fontSize: 16, lineHeight: 26 },
  hint: { fontSize: 14, lineHeight: 23, color: dim },
  section: { gap: 11 },
  panel: { padding: 16, gap: 13 },
  sep: { height: 1, backgroundColor: edge },
  field: {
    fontFamily: 'Regular',
    fontSize: 16,
    color: ink,
    textAlign: uiAlign,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: edge,
    minHeight: 51,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: '#FCFCFE',
  },
})
