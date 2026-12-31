import { tr, uiLocale, uiDir, uiAlign } from './locale.ts'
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
import { uuid, type Job, type Folder } from './net'

type Props = {
  organize?: (room: string, folder: Folder) => Promise<void>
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
  review: [tr('منتظر تأیید'), '#A55D0A'],
  watch: [tr('در حال پیگیری'), '#087E71'],
  live: [tr('در حال انجام'), '#4659CD'],
  result: [tr('نتیجهٔ جدید'), '#714ED5'],
}
const date = (ts: number, today: boolean) =>
  new Date(ts).toLocaleString(
    uiLocale,
    today
      ? { hour: '2-digit', minute: '2-digit', hour12: false }
      : { day: 'numeric', month: 'short' },
  )
export function Conversations({
  organize,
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
  const [archived, archive] = useState(false)
  const [menu, select] = useState('')
  const [over, hover] = useState('')
  const [changing, change] = useState(false)
  const [error, warn] = useState(false)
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
    if (Platform.OS !== 'web' || (docked && !menu)) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        if (menu) select('')
        else close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [docked, close, menu])
  const [searching, show] = useState(false)
  const [openOnly, filter] = useState(false)
  const rows = list.filter((j) =>
    openOnly && active.size ? active.has(j.room) : (j.folder === 'archive') === archived,
  )
  async function file(id: string, folder: Folder) {
    if (!organize || changing) return
    change(true)
    warn(false)
    try {
      await organize(id, folder)
      select('')
    } catch {
      warn(true)
    } finally {
      change(false)
    }
  }
  function option(id: string, to: Folder, icon: string, label: string) {
    return (
      <Pressable
        key={label}
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={changing}
        onPress={() => void file(id, to)}
        style={(v) => [
          s.row,
          {
            paddingHorizontal: 9,
            borderRadius: 8,
            minHeight: docked ? 32 : 39,
            gap: 7,
            backgroundColor:
              v.pressed || (v as { hovered?: boolean }).hovered ? accent + '0B' : 'transparent',
          },
        ]}
      >
        <Icon name={icon} color={dim} size={15} />
        <T style={{ fontSize: 13, color: ink }}>{label}</T>
      </Pressable>
    )
  }
  function clear() {
    search('')
    select('')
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
          accessibilityLabel={tr('حساب من')}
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
        {organize &&
          control(
            'archive',
            archived ? tr('خروج از آرشیو') : tr('آرشیو گفتگوها'),
            () => {
              clear()
              filter(false)
              archive(!archived)
            },
            archived,
          )}
        {control('search', tr('جست‌وجو'), () => (searching ? clear() : show(true)), searching)}
        {control(
          docked ? 'panel' : 'close',
          docked ? tr('جمع کردن گفتگوها') : tr('بستن گفتگوها'),
          close,
        )}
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
            accessibilityLabel={tr('جست‌وجوی گفتگوها')}
            value={query}
            autoFocus
            onChangeText={search}
            placeholder={tr('جست‌وجو در گفتگوها')}
            placeholderTextColor={dim}
            autoCapitalize="none"
            autoCorrect={false}
            style={{
              flex: 1,
              minWidth: 0,
              height: docked ? 36 : 42,
              fontFamily: 'Regular',
              fontSize: docked ? 13 : 16,
              writingDirection: uiDir,
              direction: uiDir,
              textAlign: uiAlign,
              color: ink,
              ...(Platform.OS === 'web' ? { outlineWidth: 0 } : {}),
            }}
          />
          {control('close', tr('پاک کردن جست‌وجو'), clear)}
        </View>
      )}
      <View style={{ paddingHorizontal: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('گفتگوی تازه')}
          disabled={disabled}
          onPress={() => {
            clear()
            filter(false)
            archive(false)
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
          <T style={{ fontSize: docked ? 14 : 15 }}>{tr('گفتگوی تازه')}</T>
        </Pressable>
        {archived && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('بازگشت به گفتگوها')}
            onPress={() => {
              select('')
              archive(false)
            }}
            style={[s.row, { gap: 6, minHeight: 35, paddingHorizontal: 8 }]}
          >
            <Icon name="back" size={16} />
            <T bold style={{ fontSize: 13, color: accent }}>
              {tr('آرشیو')}
            </T>
          </Pressable>
        )}
        {!archived && !!active.size && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: openOnly }}
            accessibilityLabel={tr('کارهای باز')}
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
            <T style={{ fontSize: 14, flex: 1 }}>{tr('کارهای باز')}</T>
            <T
              style={{
                fontSize: 12,
                color: accent,
                backgroundColor: accent + '17',
                paddingHorizontal: 8,
                borderRadius: 15,
              }}
            >
              {active.size.toLocaleString(uiLocale)}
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
            {query
              ? tr('گفتگویی پیدا نشد')
              : archived
                ? tr('آرشیو خالی است')
                : tr('هنوز گفتگویی نداری')}
          </T>
        )}
        {rows.map((item, i) => {
          const expanded = menu === item.room
          const reveal =
            expanded ||
            !docked ||
            Platform.OS !== 'web' ||
            over === item.room ||
            !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches
          const selected = room === item.room,
            kind = active.get(item.room),
            note = kind ? status[kind] : undefined
          return (
            <View key={item.room}>
              {rows[i - 1]?.group !== item.group && (
                <T
                  style={{
                    fontSize: 12,
                    color: dim,
                    marginRight: 10,
                    marginTop: 15,
                    marginBottom: 4,
                  }}
                >
                  {item.folder === 'pinned' ? tr('پین‌شده') : buckets[item.group]}
                </T>
              )}
              <View
                {...(Platform.OS === 'web'
                  ? { onPointerEnter: () => hover(item.room), onPointerLeave: () => hover('') }
                  : {})}
                style={[
                  s.row,
                  {
                    gap: 0,
                    backgroundColor: selected
                      ? accent + '12'
                      : over === item.room
                        ? '#EBEDF3'
                        : 'transparent',
                    borderRadius: 10,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled }}
                  accessibilityLabel={tr('باز کردن گفتگو ') + item.title.slice(0, 80)}
                  disabled={disabled}
                  onPress={() => {
                    select('')
                    open(item.room)
                  }}
                  onLongPress={
                    organize
                      ? () => {
                          warn(false)
                          select(item.room)
                        }
                      : undefined
                  }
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
                    flex: 1,
                    minWidth: 0,
                    paddingRight: 10,
                    paddingLeft: 2,
                    paddingVertical: docked ? 6 : 10,
                    marginBottom: 1,
                    borderRadius: 10,
                    justifyContent: 'center',
                    minHeight: docked ? 34 : 43,
                    opacity: v.pressed ? 0.65 : 1,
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
                {organize && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('گزینه‌های ') + item.title}
                    accessibilityState={{ expanded }}
                    disabled={changing}
                    onFocus={() => hover(item.room)}
                    onBlur={() => hover('')}
                    onPress={() => {
                      warn(false)
                      select(expanded ? '' : item.room)
                    }}
                    style={({ pressed }) => ({
                      width: docked ? 28 : 38,
                      height: docked ? 33 : 42,
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: reveal || pressed ? 1 : 0,
                    })}
                  >
                    <Icon name="more" size={16} color={expanded ? accent : dim} />
                  </Pressable>
                )}
              </View>
              {expanded && (
                <View
                  style={{
                    marginHorizontal: 5,
                    marginVertical: 3,
                    padding: 4,
                    gap: 1,
                    backgroundColor: 'white',
                    borderWidth: 1,
                    borderColor: '#E7E9F1',
                    borderRadius: 12,
                  }}
                >
                  {item.folder !== 'archive' &&
                    option(
                      item.room,
                      item.folder === 'pinned' ? 'main' : 'pinned',
                      'pin',
                      item.folder === 'pinned' ? tr('برداشتن پین') : tr('پین کردن'),
                    )}
                  {item.folder === 'archive'
                    ? option(item.room, 'main', 'undo', tr('برگرداندن از آرشیو'))
                    : option(item.room, 'archive', 'archive', tr('آرشیو کردن'))}
                  {error && (
                    <T style={{ fontSize: 12, color: '#A9362F' }}>
                      {tr('ذخیره نشد. دوباره امتحان کن.')}
                    </T>
                  )}
                </View>
              )}
            </View>
          )
        })}
        {!!more && (
          <Btn
            label={
              loading ? tr('در حال دریافت…') : failed ? tr('تلاش دوباره') : tr('گفتگوهای قدیمی‌تر')
            }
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
    return (
      <View style={{ width: size, borderLeftWidth: 1, borderLeftColor: '#E8E9F2' }}>{body}</View>
    )
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View
        style={{ flex: 1, direction: 'ltr', alignItems: 'flex-end', backgroundColor: '#191C3655' }}
      >
        <Pressable
          accessibilityLabel={tr('بستن فهرست')}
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
