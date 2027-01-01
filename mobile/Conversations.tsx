import { useTheme } from './theme'
import { WorkingMark } from './WorkingMark'
import { tr, uiLocale, uiDir, uiAlign } from './locale.ts'
import React, { useContext, useEffect, useMemo, useState } from 'react'
import {
  View,
  KeyboardAvoidingView,
  Keyboard,
  TextInput,
  Pressable,
  Platform,
  ScrollView,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Accent } from './identity'
import { Btn, T, Icon, Hero, AssistantBadge } from './kit'
import { activity, type WatchItem } from './activity'
import { buckets, conversationIndex } from './conversationIndex'
import { uuid, type Job, type Folder } from './net'

type Props = {
  organize?: (room: string, folder: Folder) => Promise<void>
  profile: string
  settings?: () => void
  tracking?: () => void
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
  profile,
  settings,
  tracking,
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
  const theme = useTheme()
  const { s, dim, ink } = theme
  const accent = useContext(Accent)
  const [archived, archive] = useState(false)
  const [menu, select] = useState('')
  const [over, hover] = useState('')
  const [changing, change] = useState(false)
  const [error, warn] = useState(false)
  const [query, search] = useState('')
  const [loading, wait] = useState(false)
  const [failed, fail] = useState(false)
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
  const control = (icon: string, label: string, fn: () => void, on = false) =>
    !docked ? (
      <Btn round orb icon={icon} label={label} go={fn} color={on ? accent : ink} />
    ) : (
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
  const initials = profile
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
  const accountButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('حساب من')}
      disabled={disabled}
      onPress={account}
      style={({ pressed }) => [
        s.row,
        {
          flexDirection: docked ? s.row.flexDirection : 'row',
          gap: 9,
          flex: 1,
          minWidth: 0,
          minHeight: 39,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          backgroundColor: docked ? accent + '13' : theme.muted,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {docked || !initials ? (
          <Hero size={24} />
        ) : (
          <T bold style={{ fontSize: 13, color: dim }}>
            {initials}
          </T>
        )}
      </View>
      <T
        bold={docked}
        numberOfLines={1}
        style={{ flexShrink: 1, fontSize: docked ? 16 : 17, lineHeight: 26 }}
      >
        {docked ? assistantName : profile || assistantName}
      </T>
    </Pressable>
  )
  const body = (
    <View
      style={{
        flex: 1,
        backgroundColor: docked ? theme.soft : theme.rail,
        paddingTop: docked ? 6 : 13,
      }}
    >
      <View
        style={[
          s.row,
          {
            paddingHorizontal: docked ? 11 : 16,
            flexDirection: docked ? s.row.flexDirection : 'row',
            gap: docked ? 2 : 8,
            paddingBottom: docked ? 7 : 15,
          },
        ]}
      >
        {docked ? (
          accountButton
        ) : (
          <>
            {control('search', tr('جست‌وجو'), () => (searching ? clear() : show(true)), searching)}
            <View style={{ flex: 1 }} />
          </>
        )}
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
        {docked ? (
          <>
            {control('search', tr('جست‌وجو'), () => (searching ? clear() : show(true)), searching)}
            {control('panel', tr('جمع کردن گفتگوها'), close)}
          </>
        ) : (
          <Btn
            round
            orb
            label={tr('گفتگوی تازه')}
            icon="plus"
            disabled={disabled}
            go={() => open(uuid())}
          />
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
              backgroundColor: theme.surface,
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
        {docked && (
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
                  v.pressed || (v as { hovered?: boolean }).hovered ? theme.edge : 'transparent',
              },
            ]}
          >
            <Icon name="edit" size={17} color={ink} />
            <T style={{ fontSize: docked ? 14 : 15 }}>{tr('گفتگوی تازه')}</T>
          </Pressable>
        )}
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
        contentContainerStyle={{ paddingHorizontal: docked ? 8 : 11, paddingBottom: 26 }}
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
            note = kind ? [status[kind][0], theme.accent(status[kind][1])] : undefined
          return (
            <View key={item.room}>
              {!docked && rows[i - 1]?.group === item.group && (
                <View
                  style={{
                    height: 1,
                    backgroundColor: theme.fine,
                    marginHorizontal: 9,
                    marginVertical: 3,
                  }}
                />
              )}
              {rows[i - 1]?.group !== item.group && (
                <T
                  style={{
                    fontSize: docked ? 12 : 15,
                    color: dim,
                    marginHorizontal: 10,
                    marginTop: docked ? 15 : 22,
                    marginBottom: docked ? 4 : 7,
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
                      ? docked
                        ? accent + '12'
                        : theme.dark
                          ? '#303033'
                          : '#E4E7F0'
                      : over === item.room
                        ? theme.edge
                        : 'transparent',
                    borderRadius: docked ? 10 : 14,
                    marginVertical: docked ? 1 : 3,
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
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    marginBottom: 1,
                    borderRadius: 10,
                    justifyContent: 'center',
                    minHeight: docked ? 34 : 46,
                    opacity: v.pressed ? 0.65 : 1,
                  })}
                >
                  <View style={[s.row, { gap: docked ? 5 : 10 }]}>
                    {!docked && (
                      <View
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 15,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor:
                            selected || item.folder === 'pinned' ? 'transparent' : theme.muted,
                        }}
                      >
                        {kind === 'live' ? (
                          <WorkingMark size={20} />
                        ) : item.folder === 'pinned' || selected ? (
                          <AssistantBadge size={28} />
                        ) : (
                          <Icon
                            name={item.folder === 'archive' ? 'archive' : 'chat'}
                            size={16}
                            color={dim}
                          />
                        )}
                        {item.folder === 'pinned' && (
                          <View
                            style={{
                              position: 'absolute',
                              right: -3,
                              bottom: -2,
                              backgroundColor: theme.control,
                              borderRadius: 7,
                              padding: 1,
                            }}
                          >
                            <Icon name="pin" size={11} color={theme.amber} />
                          </View>
                        )}
                      </View>
                    )}
                    <T
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        fontSize: docked ? 14 : 17,
                        lineHeight: docked ? 22 : 27,
                        color: selected && docked ? accent : ink,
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
                    backgroundColor: theme.surface,
                    borderWidth: 1,
                    borderColor: theme.edge,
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
                    <T style={{ fontSize: 12, color: theme.red }}>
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
      {!docked && (
        <View
          style={[
            s.row,
            {
              marginHorizontal: 16,
              borderTopWidth: 0,
              flexDirection: 'row',
              paddingTop: 12,
              paddingBottom: 14,
            },
          ]}
        >
          {accountButton}
          {tracking &&
            control('bell', tr('پیگیری‌ها'), tracking, !!watches.some((w) => w.active || !w.seen))}
          {settings ? (
            control('settings', tr('تنظیمات'), settings)
          ) : (
            <Btn round orb icon="next" label={tr('بستن گفتگوها')} go={close} />
          )}
        </View>
      )}
    </View>
  )
  if (docked)
    return (
      <View style={{ width: size, borderLeftWidth: 1, borderLeftColor: theme.edge }}>{body}</View>
    )
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.rail }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {body}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
