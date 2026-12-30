import React, { useContext, useEffect, useMemo, useState } from 'react'
import {
  Modal,
  View,
  KeyboardAvoidingView,
  Keyboard,
  TextInput,
  Pressable,
  Platform,
  ScrollView,
  useWindowDimensions,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Accent } from './identity'
import { Btn, T, s, dim, ink, Icon, Hero } from './kit'
import { activity, type WatchItem } from './activity'
import { buckets, conversationIndex } from './conversationIndex'
import { uuid, type Job } from './net'

type Props = {
  assistantName: string
  account: () => void
  docked: boolean
  size: number
  room: string
  jobs: Job[]
  reviews: Job[]
  watches: WatchItem[]
  disabled: boolean
  open: (room: string) => void
  close: () => void
  more?: () => Promise<void>
}
const status = {
  review: ['منتظر تأیید', '#A55D0A'],
  watch: ['در حال پیگیری', '#087E71'],
  live: ['در حال انجام', '#4659CD'],
  result: ['نتیجهٔ جدید', '#714ED5'],
}
const date = (ts: number, today: boolean) =>
  new Date(ts).toLocaleString(
    'fa-IR',
    today ? { hour: '2-digit', minute: '2-digit', hour12: false } : { day: 'numeric', month: 'short' },
  )
export function Conversations({
  assistantName,
  account,
  docked,
  size,
  room,
  jobs,
  reviews,
  watches,
  disabled,
  open,
  close,
  more,
}: Props) {
  const accent = useContext(Accent)
  const [query, search] = useState('')
  const [loading, wait] = useState(false)
  const [failed, fail] = useState(false)
  const { width } = useWindowDimensions()
  const list = useMemo(() => conversationIndex(jobs, query), [jobs, query])
  const active = useMemo(
    () => new Map(activity(jobs, reviews, watches, '').map((x) => [x.room, x.kind])),
    [jobs, reviews, watches],
  )
  useEffect(() => {
    if (Platform.OS !== 'web' || docked) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [docked, close])
  const [searching, show] = useState(false)
  const [openOnly, filter] = useState(false)
  const rows = openOnly && active.size ? list.filter((j) => active.has(j.room)) : list
  function clear() {
    search('')
    show(false)
    Keyboard.dismiss()
  }
  const control = (icon: string, label: string, fn: () => void, on = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={fn}
      {...(Platform.OS === 'web' ? { title: label } : {})}
      style={(v) => ({
        borderRadius: 10,
        width: docked ? 31 : 42,
        height: docked ? 33 : 42,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor:
          on || v.pressed || (v as { hovered?: boolean }).hovered ? accent + '0E' : 'transparent',
      })}
    >
      <Icon name={icon} color={on ? accent : dim} size={docked ? 17 : 19} />
    </Pressable>
  )
  const body = (
    <View style={{ flex: 1, backgroundColor: '#F7F8FB', paddingTop: docked ? 6 : 8 }}>
      <View style={[s.row, { paddingHorizontal: 11, gap: 2, paddingBottom: 7 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="حساب من"
          disabled={disabled}
          onPress={account}
          style={({ pressed }) => [
            s.row,
            { gap: 8, flex: 1, minWidth: 0, minHeight: 39, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 12,
              backgroundColor: accent + '0D',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Hero size={24} />
          </View>
          <T bold numberOfLines={1} style={{ flexShrink: 1, fontSize: 16, lineHeight: 25 }}>
            {assistantName}
          </T>
        </Pressable>
        {control('search', 'جست‌وجو', () => (searching ? clear() : show(true)), searching)}
        {control(docked ? 'panel' : 'close', docked ? 'جمع کردن گفتگوها' : 'بستن گفتگوها', close)}
      </View>
      {searching && (
        <View
          style={[
            s.row,
            {
              marginHorizontal: 12,
              marginBottom: 7,
              paddingHorizontal: 7,
              gap: 3,
              backgroundColor: 'white',
              borderWidth: 1,
              borderColor: accent + '40',
              borderRadius: 11,
            },
          ]}
        >
          <TextInput
            accessibilityLabel="جست‌وجوی گفتگوها"
            value={query}
            autoFocus
            onChangeText={search}
            placeholder="جست‌وجو در گفتگوها"
            placeholderTextColor={dim}
            autoCapitalize="none"
            autoCorrect={false}
            style={{
              flex: 1,
              minWidth: 0,
              height: docked ? 36 : 42,
              fontFamily: 'Regular',
              fontSize: docked ? 13 : 16,
              writingDirection: 'rtl',
              direction: 'rtl',
              textAlign: 'right',
              color: ink,
              ...(Platform.OS === 'web' ? { outlineWidth: 0 } : {}),
            }}
          />
          {control('close', 'پاک کردن جست‌وجو', clear)}
        </View>
      )}
      <View style={{ paddingHorizontal: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="گفتگوی تازه"
          disabled={disabled}
          onPress={() => {
            clear()
            filter(false)
            open(uuid())
          }}
          style={(v) => [
            s.row,
            {
              paddingHorizontal: 8,
              height: docked ? 34 : 44,
              borderRadius: 10,
              opacity: disabled ? 0.5 : 1,
              backgroundColor:
                v.pressed || (v as { hovered?: boolean }).hovered ? '#EAECF3' : 'transparent',
            },
          ]}
        >
          <Icon name="edit" size={17} color={ink} />
          <T style={{ fontSize: docked ? 14 : 15 }}>گفتگوی تازه</T>
        </Pressable>
        {!!active.size && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: openOnly }}
            accessibilityLabel="کارهای باز"
            onPress={() => filter(!openOnly)}
            style={[
              s.row,
              {
                paddingHorizontal: 8,
                height: docked ? 34 : 44,
                borderRadius: 10,
                backgroundColor: openOnly ? accent + '10' : 'transparent',
              },
            ]}
          >
            <Icon name="clock" color={ink} size={17} />
            <T style={{ fontSize: 14, flex: 1 }}>کارهای باز</T>
            <T
              style={{
                fontSize: 12,
                color: accent,
                backgroundColor: accent + '17',
                paddingHorizontal: 8,
                borderRadius: 15,
              }}
            >
              {active.size.toLocaleString('fa-IR')}
            </T>
          </Pressable>
        )}
      </View>
      <ScrollView
        key={query ? 'search' : 'all'}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        style={{ flex: 1, marginTop: 5 }}
        contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 26 }}
      >
        {!rows.length && (
          <T style={{ padding: 22, fontSize: 13, color: dim, textAlign: 'center' }}>
            {query ? 'گفتگویی پیدا نشد' : 'هنوز گفتگویی نداری'}
          </T>
        )}
        {rows.map((item, i) => {
          const selected = room === item.room,
            kind = active.get(item.room),
            note = kind ? status[kind] : undefined
          return (
            <View key={item.room}>
              {rows[i - 1]?.group !== item.group && (
                <T style={{ fontSize: 12, color: dim, marginRight: 10, marginTop: 15, marginBottom: 4 }}>
                  {buckets[item.group]}
                </T>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected, disabled }}
                accessibilityLabel={'باز کردن گفتگو ' + item.title.slice(0, 80)}
                disabled={disabled}
                onPress={() => open(item.room)}
                {...(Platform.OS === 'web'
                  ? {
                      title:
                        item.title +
                        ' · ' +
                        date(item.created, item.group === 0) +
                        (note ? ' · ' + note[0] : ''),
                    }
                  : {})}
                style={(v) => ({
                  paddingHorizontal: 10,
                  paddingVertical: docked ? 6 : 10,
                  marginBottom: 1,
                  borderRadius: 10,
                  justifyContent: 'center',
                  minHeight: docked ? 34 : 43,
                  backgroundColor: selected
                    ? accent + '12'
                    : v.pressed || (v as { hovered?: boolean }).hovered
                      ? '#EBEDF3'
                      : 'transparent',
                })}
              >
                <View style={[s.row, { gap: 5 }]}>
                  <T
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      fontSize: docked ? 13.5 : 14.5,
                      lineHeight: 22,
                      color: selected ? accent : ink,
                    }}
                  >
                    {item.title}
                  </T>
                  {note && (
                    <View
                      accessibilityLabel={note[0]}
                      style={{ height: 7, width: 7, borderRadius: 4, backgroundColor: note[1] }}
                    />
                  )}
                </View>
                {!!query && !!item.preview && (
                  <T numberOfLines={1} style={{ fontSize: 12, lineHeight: 19, color: dim }}>
                    {item.preview}
                  </T>
                )}
              </Pressable>
            </View>
          )
        })}
        {!!more && (
          <Btn
            label={loading ? 'در حال دریافت…' : failed ? 'تلاش دوباره' : 'گفتگوهای قدیمی‌تر'}
            disabled={loading}
            style={{ margin: 10, backgroundColor: 'transparent', borderWidth: 0 }}
            go={async () => {
              wait(true)
              fail(false)
              try {
                await more()
              } catch {
                fail(true)
              } finally {
                wait(false)
              }
            }}
          />
        )}
      </ScrollView>
    </View>
  )
  if (docked)
    return <View style={{ width: size, borderLeftWidth: 1, borderLeftColor: '#E8E9F2' }}>{body}</View>
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={{ flex: 1, direction: 'ltr', alignItems: 'flex-end', backgroundColor: '#191C3655' }}>
        <Pressable
          accessibilityLabel="بستن فهرست"
          onPress={close}
          style={{ position: 'absolute', inset: 0 }}
        />
        <SafeAreaView
          style={{
            width: Math.min(385, width * 0.91),
            flex: 1,
            backgroundColor: '#FFFFFF',
            borderTopLeftRadius: 26,
            borderBottomLeftRadius: 26,
            overflow: 'hidden',
          }}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            {body}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>
    </Modal>
  )
}
