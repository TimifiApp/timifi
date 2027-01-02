import { Memory } from './Memory'
import { Projects } from './Projects'
import { NameForm } from './Welcome'
import { UpdateRow } from './SiteUpdate'
import { isFa } from './locale'
import { useMode, useTheme } from './theme'
import { AppearanceChoice, Language, SourceLink } from './Language'
import { tr, uiRow, uiEnd } from './locale.ts'
import React, { useRef, useState, useContext, useEffect } from 'react'
import {
  View,
  Pressable,
  TextInput,
  Keyboard,
  Switch,
  Modal,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Accent, colors, Brand, heading } from './identity'
import { companions, avatarIds, type CompanionId } from './Companions'
import { T, Btn, Icon } from './kit'
import { Pane, Layout, Glyph, Choice, Surface, Notice } from './SettingsUI'
import { Connections } from './Connections'
import { Sessions } from './Sessions'
import { Usage } from './Usage'
import { Access } from './Access'
import { Review } from './Review'
import { settingsLayout } from './permissionRules'
import { assistReady } from './assist'
import { AssistGuide } from './AssistGuide'
import type { AssistMode } from './phoneRules'
import { phone } from './phone'
import { FarPhone } from './FarPhone'
import { fa, type Job, type McpPage, type Options, type Shared, type User } from './net'

const colorsFa: Record<Shared['accent'], string> = {
  brand: tr('سازمان'),
  iris: tr('بنفش'),
  blue: tr('آبی'),
  jade: tr('یشمی'),
  rose: tr('صورتی'),
  graphite: tr('ذغالی'),
}
const nav = {
  projects: { label: isFa ? 'پروژه‌ها و دستگاه‌ها' : 'Projects & devices', hint: isFa ? 'اتصال کامپیوتر و سرور' : 'Pair a computer or server', icon: 'monitor' },
  identity: { label: tr('دستیار من'), hint: tr('چهره، نام و عنوان دستیار'), icon: 'sparkle' },
  memory: {
    label: isFa ? 'حافظه' : 'Memory',
    hint: isFa ? 'یادداشت‌های دستیار دربارهٔ تو' : 'What your assistant remembers',
    icon: 'memory',
  },
  sessions: {
    label: tr('مدیریت نشست‌ها'),
    hint: tr('دستگاه‌ها و ورودهای مرورگر'),
    icon: 'monitor',
  },
  usage: { label: tr('مصرف · Usage'), hint: tr('توکن‌های ورودی و خروجی'), icon: 'usage' },
  connections: { label: tr('اتصال‌های MCP'), hint: tr('سرویس‌ها و دسترسی ابزارها'), icon: 'plug' },
  pending: {
    label: tr('درخواست‌های تأیید'),
    hint: tr('بررسی و تأیید یا رد درخواست‌ها'),
    icon: 'shield',
  },
  appearance: {
    label: tr('ظاهر برنامه'),
    hint: tr('رنگ دستیار و اندازهٔ نوشته‌ها'),
    icon: 'palette',
  },
  conversation: {
    label: tr('گفتگو و پاسخ‌ها'),
    hint: tr('لحن، زبان، سابقه و ارسال پیام'),
    icon: 'chat',
  },
  android: {
    label: isFa ? 'دستیار اندروید' : 'Android assistant',
    hint: isFa ? 'فعال‌سازی، ضبط و خواندن پاسخ' : 'Setup, microphone and speech',
    icon: 'phone',
  },
  about: {
    label: isFa ? 'درباره' : 'About',
    hint: isFa ? 'نسخه و به‌روزرسانی' : 'Version and updates',
    icon: 'info',
  },
  account: { label: tr('حساب من'), hint: tr('وضعیت حساب و خروج'), icon: 'account' },
}
type Section = keyof typeof nav
const groups: { label: string; keys: Section[] }[] = [
  { label: '', keys: ['account', 'usage'] },
  {
    label: isFa ? 'دستیار' : 'Assistant',
    keys: ['identity', 'conversation', 'memory', ...(assistReady ? ['android' as const] : [])],
  },
  {
    label: isFa ? 'ابزارها و دسترسی‌ها' : 'Tools & access',
    keys: ['connections', 'projects', 'pending', 'sessions'],
  },
  { label: isFa ? 'برنامه' : 'App', keys: ['appearance', 'about'] },
]
type Props = {
  room: string
  status: (host: string) => void
  revision: number
  token: string
  initial?: McpPage
  start?: Section
  values: Options
  close: () => void
  // Ends an expired session. signOut is the person's own choice and also drops unsent messages.
  logout: () => void
  signOut: () => void
  save: (patch: Partial<Options>, revision?: number) => Promise<boolean>
  saving: boolean
  error: string
  reviews: Job[]
  busy: boolean
  decide: (j: Job, yes: boolean) => void
  name: string
  assistant: string
  voice: boolean
  realtime?: boolean
  // The server can use this phone.
  models?: NonNullable<Options['modelChoice']>[]
  handset: boolean
  me: User
  refresh: () => void
}
function Navigation({
  agents,
  values,
  current,
  open,
  count,
  desktop,
  name,
  mode,
}: {
  current: Section
  agents?: boolean
  values: Options
  open: (k: Section) => void
  count: number
  desktop: boolean
  name: string
  mode: AssistMode
}) {
  const theme = useTheme()
  const { s, dim, ink } = theme
  const accent = useContext(Accent)
  const appearance = useMode().mode
  const profile = values.userProfile
  const display = [profile?.given, profile?.family].filter(Boolean).join(' ') || name
  const initials = display
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
  const modes = isFa
    ? { live: 'زنده', voice: 'ضبط صدا', manual: 'دستی' }
    : { live: 'Live', voice: 'Voice', manual: 'Manual' }
  const details: Partial<Record<Section, string>> = {
    identity: values.assistantName === 'تیمیفی' ? tr('تیمیفی') : values.assistantName,
    conversation: (values.modelChoice || 'gpt-6.2-sol').split('-').at(-1)?.toUpperCase(),
    android: modes[mode],
    appearance: (isFa
      ? { system: 'سیستم', light: 'روشن', dark: 'تیره' }
      : { system: 'System', light: 'Light', dark: 'Dark' })[appearance],
  }
  return (
    <View style={{ gap: desktop ? 12 : 20 }}>
      {groups.map(({ label, keys }) => (
        <View key={keys[0]} style={{ gap: 6 }}>
          {!!label && (
            <T style={{ color: dim, paddingHorizontal: 12, fontSize: desktop ? 12 : 13 }}>
              {label}
            </T>
          )}
          <View
            style={
              desktop
                ? { gap: 2 }
                : {
                    borderRadius: 18,
                    overflow: 'hidden',
                    borderWidth: 1,
                    borderColor: theme.edge,
                    backgroundColor: theme.dark ? '#28282B' : theme.surface,
                  }
            }
          >
            {keys.filter(key => key !== 'projects' || agents).map((key, i) => {
              const item = nav[key],
                selected = desktop && current === key
              const account = key === 'account'
              const title =
                key === 'usage' && isFa
                  ? 'مصرف'
                  : key === 'appearance'
                    ? isFa
                      ? 'ظاهر و زبان'
                      : 'Appearance & language'
                    : item.label
              return (
                <Pressable
                  key={key}
                  onPress={() => open(key)}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  accessibilityHint={item.hint}
                  accessibilityState={{ selected }}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                    s.row,
                    {
                      paddingHorizontal: desktop ? 10 : 15,
                      gap: desktop ? 9 : 12,
                      minHeight: account ? (desktop ? 56 : 70) : desktop ? 39 : 52,
                      borderRadius: desktop ? 12 : 0,
                      backgroundColor: selected
                        ? accent + '19'
                        : pressed || hovered
                          ? theme.edge
                          : 'transparent',
                    },
                  ]}
                >
                  {!desktop && i > 0 && (
                    <View
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: isFa ? 0 : 48,
                        right: isFa ? 48 : 0,
                        height: StyleSheet.hairlineWidth,
                        backgroundColor: theme.dark ? '#FFFFFF19' : theme.edge,
                      }}
                    />
                  )}
                  {account ? (
                    <View
                      style={{
                        width: desktop ? 34 : 40,
                        aspectRatio: 1,
                        borderRadius: 22,
                        backgroundColor: theme.dark ? '#404045' : accent + '17',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {initials ? (
                        <T bold style={{ fontSize: 15, color: ink }}>
                          {initials}
                        </T>
                      ) : (
                        <Icon name="account" size={18} />
                      )}
                    </View>
                  ) : key === 'identity' ? (
                    <Brand size={desktop ? 18 : 21} />
                  ) : (
                    <Icon
                      name={item.icon}
                      size={desktop ? 17 : 19}
                      color={selected ? accent : ink}
                    />
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T
                      numberOfLines={1}
                      bold={selected || account}
                      style={{ fontSize: desktop ? 14 : 16, color: selected ? accent : ink }}
                    >
                      {account && display ? display : title}
                    </T>
                    {account && !!display && (
                      <T numberOfLines={1} style={{ fontSize: 12, color: dim }}>
                        {isFa ? 'حساب و امنیت' : 'Account & security'}
                      </T>
                    )}
                  </View>
                  {!desktop && !!details[key] && (
                    <T numberOfLines={1} style={{ maxWidth: '33%', fontSize: 13, color: dim }}>
                      {details[key]}
                    </T>
                  )}
                  {key === 'pending' && count > 0 && (
                    <T bold style={{ color: theme.amber, fontSize: 14 }}>
                      {fa(count)}
                    </T>
                  )}
                  {!desktop && <Icon name="next" color={dim} size={16} />}
                </Pressable>
              )
            })}
          </View>
        </View>
      ))}
    </View>
  )
}
// Without allowed, the person owns every choice. An organization passes the ones it opened.
export function Preferences({
  values,
  save,
  saving,
  appearance,
  allowed,
  brand,
}: {
  values: Shared
  save: (patch: Partial<Omit<Shared, 'accent'>> & { accent?: any }) => Promise<boolean>
  saving: boolean
  appearance?: boolean
  allowed?: (keyof Shared)[]
  brand?: string
}) {
  const theme = useTheme()
  const { ui, s, muted, dim } = theme
  const accent = useContext(Accent)
  const [editing, expand] = useState<keyof Shared>()
  const open = (key: keyof Shared) => !allowed || allowed.includes(key)
  const swatches: Partial<Record<Shared['accent'], string>> = brand ? { brand, ...colors } : colors
  function group<K extends 'language' | 'replyStyle' | 'tone' | 'fontSize'>(
    key: K,
    title: string,
    choices: Record<Shared[K], string>,
  ) {
    if (!open(key)) return null
    return (
      <View style={{ backgroundColor: theme.surface, borderRadius: 18, overflow: 'hidden' }}>
        <Pressable
          accessibilityLabel={title}
          accessibilityRole="button"
          accessibilityValue={{ text: choices[values[key]] }}
          accessibilityState={{ expanded: editing === key }}
          style={[s.row, { minHeight: 54, paddingHorizontal: 16 }]}
          disabled={saving}
          onPress={() => expand(editing === key ? undefined : key)}
        >
          <T style={[ui.title, { flex: 1 }]}>{title}</T>
          <T style={{ color: dim, fontSize: 15 }}>{choices[values[key]]}</T>
          <Icon color={dim} name={editing === key ? 'up' : 'down'} size={16} />
        </Pressable>
        {editing === key && (
          <View style={{ padding: 8, paddingTop: 0 }}>
            <Choice
              label={title}
              labels={choices}
              value={values[key]}
              change={(v) => {
                expand(undefined)
                save({ [key]: v })
              }}
              disabled={saving}
            />
          </View>
        )}
      </View>
    )
  }
  function toggle(key: 'enterToSend' | 'context', title: string, body: string) {
    if (!open(key)) return null
    return (
      <View style={s.row}>
        <View style={{ flex: 1, gap: 4 }}>
          <T bold style={ui.title}>
            {title}
          </T>
          <T style={ui.hint}>{body}</T>
        </View>
        <Switch
          accessibilityLabel={title}
          value={values[key]}
          disabled={saving}
          onValueChange={(v) => void save({ [key]: v })}
          trackColor={{ true: accent, false: theme.edge }}
          thumbColor="white"
          {...(Platform.OS === 'web' ? { activeThumbColor: 'white' } : {})}
        />
      </View>
    )
  }
  const size = heading[values.fontSize]
  return (
    <>
      {(appearance || allowed) && (
        <View style={{ gap: 23 }}>
          <AppearanceChoice />
          {!allowed && (
            <View style={{ padding: 19, borderRadius: 21, gap: 13, backgroundColor: muted }}>
              <View
                style={{
                  paddingHorizontal: 15,
                  paddingVertical: 9,
                  borderRadius: 17,
                  borderBottomRightRadius: 5,
                  alignSelf: uiEnd,
                  backgroundColor: accent + '17',
                }}
              >
                <T style={{ fontSize: size }}>{tr('امروز چه برنامه‌ای داریم؟')}</T>
              </View>
              <View style={[s.row, { alignItems: 'flex-start' }]}>
                <Brand size={25} />
                <T style={{ flex: 1, fontSize: size, lineHeight: size * 1.85 }}>
                  {tr('ساعت ۱۰ جلسه داری. بعدش برای پیاده‌روی وقت داری.')}
                </T>
              </View>
            </View>
          )}
          {open('accent') && (
            <View style={ui.section}>
              <View style={s.row}>
                <T bold style={[ui.title, { flex: 1 }]}>
                  {allowed ? tr('رنگ برنامه') : tr('رنگ دستیار')}
                </T>
                <T style={{ color: accent }}>{colorsFa[values.accent]}</T>
              </View>
              <View
                style={[
                  s.row,
                  {
                    justifyContent: 'space-between',
                    maxWidth: 340,
                    width: '100%',
                    alignSelf: uiEnd,
                    gap: 2,
                  },
                ]}
              >
                {(Object.keys(swatches) as Shared['accent'][]).map((k) => {
                  const selected = k === values.accent
                  return (
                    <Pressable
                      key={k}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={colorsFa[k]}
                      disabled={saving}
                      onPress={() => !selected && save({ accent: k })}
                      style={{
                        height: 48,
                        width: 48,
                        borderRadius: 24,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderColor: selected ? accent : 'transparent',
                        borderWidth: 2,
                      }}
                    >
                      <View
                        style={{
                          height: 36,
                          width: 36,
                          borderRadius: 20,
                          backgroundColor: swatches[k],
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                      >
                        {selected && <Icon name="check" color="white" />}
                      </View>
                    </Pressable>
                  )
                })}
              </View>
            </View>
          )}
          {group('fontSize', tr('اندازهٔ نوشته‌ها'), {
            small: tr('کوچک'),
            medium: tr('معمولی'),
            large: tr('بزرگ'),
          })}
        </View>
      )}
      {!appearance && (
        <>
          {group('replyStyle', tr('طول پاسخ'), {
            concise: tr('کوتاه'),
            balanced: tr('متعادل'),
            detailed: tr('مفصل'),
          })}
          {group('tone', tr('لحن دستیار'), { friendly: tr('صمیمی'), formal: tr('رسمی') })}
          {group('language', tr('زبان پاسخ'), {
            auto: tr('خودکار'),
            fa: tr('فارسی'),
            en: tr('انگلیسی'),
          })}
          {!allowed && <View style={ui.sep} />}
          {toggle(
            'context',
            tr('استفاده از سابقهٔ گفتگو'),
            tr('دستیار تا ۶ پرسش و پاسخ قبلی همین گفتگو را می‌خواند.'),
          )}
          {!allowed && <View style={ui.sep} />}
          {toggle(
            'enterToSend',
            tr('ارسال با Enter'),
            values.enterToSend
              ? tr('برای رفتن به خط بعد، Shift + Enter را بزن.')
              : tr('با Enter به خط بعد برو و با دکمهٔ ارسال پیام بده.'),
          )}
        </>
      )}
      <View style={s.row}>
        <Icon name="check" size={16} color={dim} />
        <T style={s.sub}>{saving ? tr('در حال ذخیره…') : tr('تغییرات خودکار ذخیره می‌شوند.')}</T>
      </View>
    </>
  )
}
function AssistantProfile({
  values,
  revision,
  save,
  saving,
  back,
  error,
}: Pick<Props, 'values' | 'revision' | 'save' | 'saving' | 'error'> & { back?: () => void }) {
  const theme = useTheme()
  const { s, dim, edge, muted, ui } = theme
  const accent = useContext(Accent)
  const titleRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const [draft, edit] = useState<{
    name: string
    title: string
    avatar: CompanionId
    revision: number
  }>()
  const [saved, mark] = useState(false)
  const [replay, animate] = useState(0)
  const play = () => animate((n) => n + 1)
  const [focus, selectField] = useState('')
  const original = {
    name:
      values.assistantName && values.assistantName !== 'تیمیفی'
        ? values.assistantName
        : tr('تیمیفی'),
    title:
      values.assistantTitle && values.assistantTitle !== 'دستیار شخصی'
        ? values.assistantTitle
        : tr('دستیار شخصی'),
    avatar: values.assistantIcon || 'timifi',
    revision,
  }
  const current = draft || original
  const name = current.name.trim() || tr('تیمیفی'),
    title = current.title.trim() || tr('دستیار شخصی')
  const dirty =
    original.name !== name || original.title !== title || original.avatar !== current.avatar
  const conflict = dirty && draft && draft.revision !== revision
  const update = (next: typeof original) => {
    edit(next)
    mark(false)
  }
  async function commit() {
    if (!dirty || saving || conflict) return
    Keyboard.dismiss()
    if (
      await save(
        { assistantName: name, assistantTitle: title, assistantIcon: current.avatar },
        current.revision,
      )
    ) {
      edit(undefined)
      mark(true)
    }
  }
  const field = (key: 'name' | 'title', label: string, max: number, placeholder: string) => (
    <View style={{ gap: 7 }}>
      <View style={s.row}>
        <T bold style={{ flex: 1, fontSize: 14 }}>
          {label}
        </T>
        <T style={[s.sub, { writingDirection: 'ltr' }]}>{fa(current[key].length + ' / ' + max)}</T>
      </View>
      <TextInput
        ref={key === 'title' ? titleRef : undefined}
        value={current[key]}
        placeholder={placeholder}
        placeholderTextColor={dim}
        accessibilityLabel={label}
        onChangeText={(value) => update({ ...current, [key]: value })}
        maxLength={max}
        editable={!saving}
        autoCorrect={false}
        autoCapitalize="none"
        onFocus={() => selectField(key)}
        onBlur={() => selectField('')}
        style={[
          ui.field,
          {
            borderColor: focus === key ? accent + '88' : 'transparent',
          },
        ]}
        returnKeyType={key === 'name' ? 'next' : 'done'}
        onSubmitEditing={() => (key === 'name' ? titleRef.current?.focus() : void commit())}
      />
    </View>
  )
  return (
    <Pane
      title={tr('دستیار من')}
      back={back}
      busy={saving}
      error={
        conflict
          ? tr('تنظیمات در دستگاه دیگری تغییر کرد. برای دیدن نسخهٔ تازه، «بارگذاری دوباره» را بزن.')
          : error
      }
      footer={
        conflict ? (
          <Btn label={tr('بارگذاری دوباره')} icon="retry" go={() => edit(undefined)} />
        ) : (
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Btn
              label={tr('ذخیره تغییرات')}
              icon="check"
              primary
              style={{ minHeight: 40 }}
              disabled={saving || !dirty}
              go={() => void commit()}
            />
            <Btn
              label={tr('پیش‌فرض')}
              icon="undo"
              style={{ borderWidth: 0, backgroundColor: 'transparent', minHeight: 40 }}
              disabled={
                saving ||
                (name === tr('تیمیفی') &&
                  title === tr('دستیار شخصی') &&
                  current.avatar === 'timifi')
              }
              go={() =>
                update({ name: tr('تیمیفی'), title: tr('دستیار شخصی'), avatar: 'timifi', revision })
              }
            />
          </View>
        )
      }
      notice={saved && !dirty ? tr('تغییرات دستیار ذخیره شد.') : undefined}
    >
      <View
        style={[
          s.row,
          {
            padding: 21,
            borderRadius: 23,
            backgroundColor: accent + '0C',
            gap: 15,
            overflow: 'hidden',
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('تکرار حرکت ') + companions[current.avatar]}
          onPress={play}
          style={{
            width: 70,
            height: 70,
            borderRadius: 24,
            backgroundColor: theme.surface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Brand size={56} avatar={current.avatar} replay={replay} />
        </Pressable>
        <View style={{ flex: 1, gap: 3 }}>
          <T bold style={{ fontSize: 21 }} numberOfLines={2}>
            {name}
          </T>
          <T style={{ color: dim, fontSize: 14, lineHeight: 23 }} numberOfLines={3}>
            {title}
          </T>
        </View>
      </View>
      <View style={{ gap: 9 }}>
        <View style={s.row}>
          <T bold style={{ flex: 1, fontSize: 14 }}>
            {tr('آیکن دستیار')}
          </T>
          <T style={{ color: accent, fontSize: 13 }}>{companions[current.avatar]}</T>
        </View>
        <View style={{ gap: 6, width: '100%', maxWidth: 350, alignSelf: 'center' }}>
          {[avatarIds.slice(0, 4), avatarIds.slice(4)].map((group) => (
            <View key={group[0]} style={{ flexDirection: uiRow, justifyContent: 'space-between' }}>
              {group.map((id) => {
                const label = companions[id],
                  color = accent + '0B',
                  selected = current.avatar === id
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityLabel={tr('آیکن ') + label}
                    accessibilityState={{ selected, disabled: saving }}
                    disabled={saving}
                    onPress={() => {
                      Keyboard.dismiss()
                      update({ ...current, avatar: id })
                      play()
                    }}
                    style={({ pressed }) => ({
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '23%',
                      aspectRatio: 1,
                      maxWidth: 70,
                      minHeight: 44,
                      borderRadius: 22,
                      backgroundColor: pressed ? color : theme.surface,
                      borderWidth: 2,
                      borderColor: selected ? accent : 'transparent',
                    })}
                  >
                    <View
                      style={{
                        width: '91%',
                        aspectRatio: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 18,
                        backgroundColor: selected ? accent + '14' : color,
                        pointerEvents: 'none',
                      }}
                    >
                      <Brand size={id === 'timifi' ? 33 : 39} avatar={id} />
                    </View>
                    {selected && (
                      <View
                        style={{
                          position: 'absolute',
                          bottom: -2,
                          right: -2,
                          borderRadius: 10,
                          height: 19,
                          width: 19,
                          borderColor: theme.surface,
                          borderWidth: 2,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: accent,
                        }}
                      >
                        <Icon name="check" color={theme.onAccent} size={11} />
                      </View>
                    )}
                  </Pressable>
                )
              })}
            </View>
          ))}
        </View>
      </View>
      {field('name', tr('نام دستیار'), 32, tr('تیمیفی'))}
      {field('title', tr('عنوان دستیار'), 64, tr('دستیار شخصی'))}
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <Icon name="chat" color={accent} size={18} />
        <T style={[ui.hint, { flex: 1 }]}>
          {tr('در چت هم می‌توانی بگویی «اسمت نوا باشه و عنوانت همیار روزانه».')}
        </T>
      </View>
    </Pane>
  )
}
function LiveModelPicker({ me, values, saving, save }: Props) {
  const { s, ui, edge, green, dim } = useTheme()
  const color = useContext(Accent)
  const [open, expand] = useState(false)
  const menu = me.liveModels
  if (!me.realtime || !menu?.choices.length) return null
  const title = isFa ? 'مدل گفت‌وگوی زنده' : 'Live voice model'
  const fallback = menu.choices.find((m) => m.id === menu.defaultId)?.name ?? menu.defaultId
  const selected = menu.choices.find((m) => m.id === values.liveModel)
  const automatic = isFa ? 'پیش‌فرض تیمیفی' : 'Timifi default'
  return (
    <View style={{ gap: 6 }}>
      <Surface>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityValue={{ text: selected?.name ?? automatic + ' · ' + fallback }}
          accessibilityState={{ expanded: open }}
          onPress={() => expand(!open)}
          style={({ pressed }) => [
            s.row,
            {
              minHeight: 66,
              gap: 10,
              paddingHorizontal: 14,
              paddingVertical: 9,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Icon name="mic" color={color} size={19} />
          <View style={{ flex: 1, gap: 2 }}>
            <T bold>{title}</T>
            {!open && <T style={ui.hint}>{selected?.name ?? fallback}</T>}
          </View>
          <Icon name={open ? 'up' : 'down'} size={16} color={dim} />
        </Pressable>
        {open &&
          [{ id: null, name: automatic, provider: fallback }, ...menu.choices].map((item) => {
            const active = (selected?.id ?? null) === item.id
            return (
              <Pressable
                key={item.id ?? 'default'}
                accessibilityRole="radio"
                accessibilityLabel={item.name}
                aria-checked={active}
                accessibilityState={{ checked: active, disabled: saving }}
                disabled={saving}
                onPress={async () => {
                  if (active || (await save({ liveModel: item.id }))) expand(false)
                }}
                style={({ pressed }) => [
                  s.row,
                  {
                    borderTopColor: edge,
                    borderTopWidth: StyleSheet.hairlineWidth,
                    minHeight: 54,
                    paddingVertical: 6,
                    paddingHorizontal: 15,
                    gap: 8,
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <T bold={active} style={{ fontSize: 15 }}>
                    {item.name}
                  </T>
                  <T style={[ui.hint, { fontSize: 12 }]}>{item.provider}</T>
                </View>
                {active && <Icon name="check" size={18} color={green} />}
              </Pressable>
            )
          })}
      </Surface>
      <T style={ui.hint}>
        {isFa
          ? 'از تماس بعدی در همهٔ دستگاه‌ها اعمال می‌شود.'
          : 'Applies to your next call on all devices.'}
      </T>
    </View>
  )
}

export function Settings(props: Props) {
  const theme = useTheme()
  const { s, edge, ui, red } = theme
  const { initial, close, logout, signOut, reviews, busy, decide, name, assistant, refresh } = props
  const { width, height } = useWindowDimensions()
  const { desktop, pad } = settingsLayout(width, height)
  const insets = useSafeAreaInsets()
  const [section, select] = useState<Section | 'home'>(
    props.start || (initial ? 'connections' : 'home'),
  )
  const [entry, setEntry] = useState(initial)
  const [connectionVisit, reopen] = useState(0)
  const [confirm, leave] = useState(false)
  const [access, secure] = useState(false)
  const [guide, showGuide] = useState(false),
    [launch, setLaunch] = useState<AssistMode>(() =>
      phone.possible ? phone.launchMode : 'manual',
    ),
    [aloud, setAloud] = useState(() => phone.possible && phone.readAloud),
    [handset, setHandset] = useState(() => phone.on)
  const backRef = useRef<undefined | (() => void)>(undefined)
  const [keyboard, setKeyboard] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const viewport = window.visualViewport
    function resize() {
      setKeyboard(
        viewport && viewport.scale === 1
          ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
          : 0,
      )
    }
    resize()
    viewport?.addEventListener('resize', resize)
    viewport?.addEventListener('scroll', resize)
    return () => {
      viewport?.removeEventListener('resize', resize)
      viewport?.removeEventListener('scroll', resize)
    }
  }, [])
  const page = section === 'home' && desktop ? 'identity' : section
  const [fromAccount, from] = useState(false)
  function go(k: Section | 'home') {
    Keyboard.dismiss()
    if (k === 'sessions') from(page === 'account' && !desktop)
    secure(false)
    if (page === 'connections' && k === 'connections') reopen((v) => v + 1)
    setEntry(undefined)
    select(k)
    leave(false)
  }
  const back = desktop ? undefined : () => go('home')
  const pending = () => go('pending')
  const navigation = (
    <Navigation
      agents={props.me.agents}
      name={name}
      mode={launch}
      values={props.values}
      current={page === 'home' ? 'identity' : page}
      count={reviews.length}
      open={go}
      desktop={desktop}
    />
  )
  function content() {
    if (page === 'home') return <Pane title={tr('تنظیمات')}>{navigation}</Pane>
    if (page === 'identity') return <AssistantProfile {...props} back={back} />
    if (page === 'projects') return <Projects key={props.room} room={props.room} token={props.token} back={back} />
    if (page === 'android' && assistReady)
      return (
        <Pane title={nav.android.label} back={back} busy={props.saving} error={props.error}>
          {assistReady && (
            <Btn
              primary
              label={isFa ? 'تنظیم دستیار پیش‌فرض' : 'Set default assistant'}
              icon="phone"
              go={() => showGuide(true)}
            />
          )}
          {guide && <AssistGuide close={() => showGuide(false)} />}
          {phone.possible && (
            <View style={{ gap: 9 }}>
              <T bold style={ui.title}>
                {isFa ? 'هنگام باز شدن دستیار' : 'On assistant launch'}
              </T>
              <Choice<AssistMode>
                label={isFa ? 'حالت شروع' : 'Start mode'}
                labels={
                  isFa
                    ? { live: 'زنده', voice: 'ضبط صدا', manual: 'دستی' }
                    : { live: 'Live', voice: 'Voice note', manual: 'Manual' }
                }
                value={launch}
                disabled={false}
                change={(v) => {
                  phone.launchMode = v
                  setLaunch(phone.launchMode)
                }}
              />
              <T style={ui.hint}>
                {launch === 'live'
                  ? props.realtime
                    ? isFa
                      ? 'مستقیم وارد گفتگوی زنده می‌شوی.'
                      : 'Start a live conversation immediately.'
                    : isFa
                      ? 'گفتگوی زنده فعلاً در دسترس نیست.'
                      : 'Live conversation is currently unavailable.'
                  : launch === 'voice' && props.voice
                    ? isFa
                      ? 'یک پیام صوتی ضبط و ارسال می‌شود.'
                      : 'Record and send one voice message.'
                    : isFa
                      ? 'میکروفون را خودت روشن می‌کنی.'
                      : 'Start the microphone yourself.'}
              </T>
            </View>
          )}
          {launch === 'live' && <LiveModelPicker {...props} />}
          {phone.possible && props.voice && launch !== 'live' && (
            <View style={[s.row, { gap: 10 }]}>
              <View style={{ flex: 1 }}>
                <T style={ui.title}>{isFa ? 'خواندن پاسخ پیام صوتی' : 'Read voice note replies'}</T>
                <T style={ui.hint}>
                  {isFa ? 'با صدای آفلاین گوشی' : 'Using the offline voice on this phone'}
                </T>
              </View>
              <Switch
                accessibilityLabel={isFa ? 'خواندن پاسخ' : 'Read aloud'}
                value={aloud}
                onValueChange={(v) => {
                  phone.readAloud = v
                  setAloud(phone.readAloud)
                }}
              />
            </View>
          )}
          {phone.possible && props.handset && (
            <View style={{ gap: 6 }}>
              <T style={ui.title}>{tr('کارهای گوشی')}</T>
              <Choice
                label={tr('کارهای گوشی')}
                labels={{ on: tr('روشن'), off: tr('خاموش') }}
                value={handset ? 'on' : 'off'}
                disabled={false}
                change={(v) => {
                  // Switched off, it takes no request from elsewhere either.
                  if (v === 'off' && phone.far(props.me))
                    void phone.unlink(props.token).catch(() => {})
                  phone.on = v === 'on'
                  setHandset(phone.on)
                }}
              />
              <T style={ui.hint}>
                {tr(
                  'دستیار می‌تواند مخاطب پیدا کند، برنامه باز کند، زنگ بگذارد و با تأیید تو تماس بگیرد یا\r\n                پیامک بفرستد. برای این کارها نام مخاطب و دو رقم آخر شماره به دستیار می‌رسد.',
                )}
              </T>
            </View>
          )}
          {props.handset && handset && phone.farPossible(props.me) && (
            <FarPhone me={props.me} token={props.token} />
          )}
          <T style={ui.hint}>
            {isFa
              ? 'با «تصویر صفحه» یک عکس به پیام پیوست کن. عکس فقط پس از زدن ارسال فرستاده می‌شود.'
              : 'Use Share screen to attach a snapshot. It stays on your device until you tap Send.'}
          </T>
        </Pane>
      )
    if (page === 'about')
      return (
        <Pane title={nav.about.label} back={back}>
          <UpdateRow />
          <SourceLink />
        </Pane>
      )
    if (page === 'memory') return <Memory token={props.token} logout={logout} back={back} />
    if (page === 'usage') return <Usage token={props.token} logout={logout} back={back} />
    if (page === 'sessions')
      return <Sessions {...props} back={fromAccount ? () => go('account') : back} />
    if (page === 'connections')
      return (
        <Connections
          key={connectionVisit}
          token={props.token}
          initial={entry || { page: 'list' }}
          close={close}
          logout={logout}
          back={back}
          pending={reviews.length}
          review={pending}
        />
      )
    if (page === 'pending')
      return (
        <Pane title={nav.pending.label} back={back}>
          {!reviews.length ? (
            <View style={{ paddingVertical: 40, alignItems: 'center', gap: 13 }}>
              <Glyph name="shield" size={60} />
              <T bold style={{ fontSize: 18 }}>
                {tr('درخواستی منتظر تأیید نیست')}
              </T>
              <T style={[ui.hint, { textAlign: 'center', maxWidth: 325 }]}>
                {tr(
                  'وقتی دستیار برای اجرای ابزاری اجازه بخواهد، درخواستش هم اینجا و هم در گفتگو ظاهر می‌شود.',
                )}
              </T>
              <Btn label={tr('بازگشت به گفتگو')} icon="chat" go={close} />
            </View>
          ) : (
            reviews.map((j) => (
              <Review key={j.id} job={j} context disabled={busy} decide={decide} />
            ))
          )}
        </Pane>
      )
    if (page === 'account' && access)
      return <Access token={props.token} back={() => secure(false)} logout={logout} />
    if (page === 'account')
      return (
        <Pane title={nav.account.label} back={back}>
          <NameForm
            key={JSON.stringify(props.values.userProfile)}
            initial={props.values.userProfile}
            save={props.save}
            saving={props.saving}
            error={props.error}
          />
          <Surface>
            <View style={[s.row, ui.panel]}>
              <Glyph name="account" size={38} />
              <View style={{ flex: 1 }}>
                <T bold style={ui.title}>
                  {name}
                </T>
                <T style={ui.hint}>{assistant}</T>
              </View>
            </View>
          </Surface>
          <View style={s.row}>
            <Icon name="mic" />
            <T style={[ui.title, { flex: 1 }]}>{tr('پیام صوتی')}</T>
            <T style={ui.hint}>{props.voice ? tr('فعال') : tr('غیرفعال')}</T>
          </View>
          <Btn label={tr('ورود و امنیت')} primary icon="fingerprint" go={() => secure(true)} />
          <Btn label={tr('مدیریت نشست‌ها')} icon="monitor" go={() => go('sessions')} />
          <Btn label={tr('به‌روزرسانی دسترسی‌ها')} icon="retry" go={refresh} />
          {confirm ? (
            <Notice
              color={red}
              icon="logout"
              title={tr('از این دستگاه خارج می‌شی؟')}
              body={tr('برای ورود دوباره از کلید ورود یا کد یک‌بارمصرف استفاده کن.')}
              action={
                <View style={s.row}>
                  <Btn label={tr('خروج از حساب')} color={red} go={signOut} />
                  <Btn label={tr('لغو')} go={() => leave(false)} />
                </View>
              }
            />
          ) : (
            <Btn label={tr('خروج از حساب')} icon="logout" color={red} go={() => leave(true)} />
          )}
        </Pane>
      )
    return (
      <Pane key={page} title={nav[page].label} back={back} busy={props.saving} error={props.error}>
        {page === 'conversation' && <LiveModelPicker {...props} />}
        {page === 'conversation' && !!props.models?.length && (
          <View style={{ gap: 12 }}>
            <T style={ui.title}>{isFa ? 'مدل گفتگوی متنی' : 'Chat model'}</T>
            <Surface>
              {props.models.map((id) => {
                const active = (props.values.modelChoice ?? 'gpt-6.2-sol') === id
                const [name, hint] = {
                  'gpt-6.1-terra': ['Terra 6.1', isFa ? 'اقتصادی' : 'Economy'],
                  'gpt-6.2-sol': ['Sol 6.2', isFa ? 'روزمره' : 'Everyday'],
                  'gpt-6.3-astra': [
                    'Astra 6.3',
                    isFa ? 'پیشرفته · مصرف بیشتر' : 'Advanced · higher usage',
                  ],
                }[id]
                return (
                  <Pressable
                    key={id}
                    disabled={props.saving || active}
                    accessibilityRole="radio"
                    aria-checked={active}
                    accessibilityState={{ checked: active }}
                    onPress={() => void props.save({ modelChoice: id })}
                    style={[s.row, { minHeight: 52, paddingHorizontal: 14, gap: 9 }]}
                  >
                    <T bold>{name}</T>
                    <T style={[ui.hint, { flex: 1 }]}>{hint}</T>
                    {active && <Icon name="check" size={18} color={theme.green} />}
                  </Pressable>
                )
              })}
            </Surface>
            <T style={ui.title}>{isFa ? 'میزان تلاش مدل' : 'Reasoning effort'}</T>
            <Choice
              label={isFa ? 'میزان تلاش مدل' : 'Reasoning effort'}
              labels={
                isFa
                  ? { low: 'کم', medium: 'متوسط', high: 'زیاد' }
                  : { low: 'Low', medium: 'Medium', high: 'High' }
              }
              value={props.values.effort ?? 'medium'}
              disabled={props.saving}
              change={(effort) => void props.save({ effort })}
            />
            <T style={ui.hint}>
              {isFa
                ? 'تلاش بیشتر ممکن است زمان و سهمیهٔ بیشتری مصرف کند.'
                : 'Higher effort may take longer and use more of your allowance.'}
            </T>
          </View>
        )}
        {page === 'appearance' && <Language />}
        <Preferences {...props} appearance={page === 'appearance'} />
      </Pane>
    )
  }
  return (
    <Modal
      transparent
      animationType={desktop ? 'fade' : 'slide'}
      onRequestClose={() => {
        ;(backRef.current || close)()
      }}
    >
      <KeyboardAvoidingView
        behavior={
          Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined
        }
        style={{
          flex: 1,
          direction: 'ltr',
          alignItems: 'center',
          justifyContent: 'center',
          ...theme.veil,
          paddingBottom: keyboard,
        }}
      >
        {desktop && (
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel={tr('بستن')}
            onPress={close}
          />
        )}
        <Layout.Provider
          value={{ desktop, pad, close, navigateBack: backRef, closeLabel: tr('بستن تنظیمات') }}
        >
          <View
            style={{
              width: desktop ? Math.min(975, width - (width < 940 ? 32 : 72)) : '100%',
              height: desktop ? Math.min(736, height - (height < 620 ? 32 : 74)) : '100%',
              maxHeight: '100%',
              flexDirection: uiRow,
              backgroundColor: theme.surface,
              ...(desktop && theme.floating),
              borderRadius: desktop ? 27 : 0,
              overflow: 'hidden',
              paddingTop: desktop ? 0 : insets.top,
              paddingBottom: desktop ? 0 : insets.bottom,
              paddingLeft: desktop ? 0 : insets.left,
              paddingRight: desktop ? 0 : insets.right,
            }}
          >
            {desktop && (
              <View
                style={{
                  width: 255,
                  paddingHorizontal: 15,
                  paddingTop: 12,
                  paddingBottom: 20,
                  borderLeftWidth: 1,
                  borderColor: edge,
                  backgroundColor: theme.soft,
                }}
              >
                <ScrollView contentContainerStyle={{ paddingBottom: 15 }}>{navigation}</ScrollView>
              </View>
            )}
            {content()}
          </View>
        </Layout.Provider>
      </KeyboardAvoidingView>
    </Modal>
  )
}
