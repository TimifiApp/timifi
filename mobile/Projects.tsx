import React, { useEffect, useState, useRef, useContext } from 'react'
import { View, TextInput, Pressable, Linking, Platform } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { T, Btn, Icon } from './kit'
import { Accent } from './identity'
import { isFa } from './locale'
import { useTheme } from './theme'
import { Pane, Surface } from './SettingsUI'
import { api, digits } from './net'

const t = (fa: string, en: string) => (isFa ? fa : en)
type Device = {
  id: string
  label: string
  platform: string
  online: boolean
  seen: number
  policy: { git: boolean; edit: boolean; suite: string; developer?: boolean }
}
type Run = {
  id: string
  device: string
  created: number
  operation: string
  state: string
  progress?: string
}
type ReviewMode = 'auto' | 'changes' | 'always'
type List = { devices: Device[]; runs: Run[]; selected?: string | null; review?: ReviewMode }
const names: Record<string, string> = {
  project_read: 'خواندن فایل',
  project_search: 'جست‌وجو',
  project_list: 'فهرست فایل‌ها',
  project_git: 'بررسی Git',
  project_status: 'وضعیت سیستم',
  project_patch: 'ویرایش فایل',
  project_create: 'ساخت فایل',
  project_undo: 'برگشت تغییر',
  project_test: 'اجرای تست',
  queued: 'در صف',
  reading: 'در حال بررسی',
  running: 'در حال اجرا',
  review: 'منتظر تأیید روی دستگاه',
  preparing: 'در حال آماده‌سازی',
  applying: 'ذخیرهٔ تغییر',
  testing: 'در حال تست',
  done: 'پایان اجرا',
  refused: 'اجرا نشد',
  cancelled: 'متوقف شد',
}
const display = (s: string) =>
  isFa ? names[s] || s : s === 'review' ? 'Waiting for local approval' : s.replace('project_', '')
export function Projects({
  token,
  back,
  room,
}: {
  token: string
  back?: () => void
  room: string
}) {
  const { ink, s, dim, edge, ok, red, surface } = useTheme()
  const accent = useContext(Accent)
  const [data, set] = useState<List>({ devices: [], runs: [] })
  const [code, type] = useState(''),
    [pair, pin] = useState<{ value: string; ids: string[]; until: number }>()
  const [confirm, ask] = useState(''),
    [busy, working] = useState(false),
    [error, fail] = useState('')
  const seq = useRef(0)
  const [linkCopied, setLinkCopied] = useState(false)
  const step = (i: number, title: string) => (
    <View style={[s.row, { gap: 9, marginTop: 4 }]}>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          backgroundColor: accent + '1C',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <T bold style={{ color: accent, fontSize: 13 }}>
          {isFa ? '۰۱۲۳'[i] : i}
        </T>
      </View>
      <T bold style={{ flex: 1, fontSize: 15 }}>
        {title}
      </T>
    </View>
  )
  const [setup, guide] = useState(true),
    [windows, platform] = useState(
      Platform.OS !== 'web' || !/(Linux|X11)/.test(globalThis.navigator?.platform || ''),
    ),
    [copied, mark] = useState(false)
  const command = windows
    ? '.\\timifi-agent.exe --project "C:\\Projects\\Demo" --developer --auto-update'
    : 'chmod +x timifi-agent-linux-amd64\n./timifi-agent-linux-amd64 --project "$HOME/projects/demo" --developer --auto-update'
  const download =
    'https://my.timifi.ir/developer/0.2.0/Timifi-Developer-0.2.0-' +
    (windows ? 'windows-x64.zip' : 'linux-x64.tar.gz')
  const [adding, add] = useState(false),
    [menu, more] = useState('')
  const hasDevices = data.devices.length > 0
  const running = data.runs.some((v) => ['queued', 'running'].includes(v.state))
  async function refresh() {
    const request = ++seq.current
    try {
      const list = await api<List>('agents?room=' + encodeURIComponent(room), token)
      if (seq.current !== request) return
      set(list)
      pin((old) =>
        old && (old.until < Date.now() || list.devices.some((d) => !old.ids.includes(d.id)))
          ? undefined
          : old,
      )
    } catch {
      if (seq.current === request)
        fail(t('وضعیت دستگاه‌ها به‌روز نشد.', 'Could not refresh devices.'))
    }
  }
  useEffect(() => {
    void refresh()
    const timer = setInterval(() => void refresh(), running || pair ? 2000 : 10000)
    return () => {
      clearInterval(timer)
      seq.current++
    }
  }, [token, running, !!pair, room])
  async function send(
    action: 'pair' | 'cancel' | 'revoke' | 'select',
    id?: string,
    review: ReviewMode = data.review ?? 'auto',
  ) {
    working(true)
    fail('')
    try {
      const reply = await api<{ pin?: string; ttl?: number }>(
        'agents',
        token,
        action === 'select'
          ? { action, id: id || null, room, review }
          : id
            ? { action, id }
            : { action, code },
      )
      if (reply.pin) {
        pin({
          value: reply.pin,
          ids: data.devices.map((d) => d.id),
          until: Date.now() + (reply.ttl ?? 180000),
        })
        add(false)
        guide(false)
        type('')
      }
      ask('')
      more('')
      await refresh()
    } catch {
      fail(
        action === 'pair'
          ? t(
              'کد را بررسی کن یا از دستگاه کد تازه بگیر.',
              'Check the code or request a new one on the device.',
            )
          : action === 'cancel'
            ? t(
                'برای توقف دیر شد. نتیجه را بررسی کن.',
                'Could not stop the task. Check its result.',
              )
            : t('ارتباط برقرار نشد.', 'Connection failed.'),
      )
    } finally {
      working(false)
    }
  }
  return (
    <Pane
      title={t('پروژه‌ها و دستگاه‌ها', 'Projects & devices')}
      back={back}
      busy={busy}
      error={error}
    >
      {hasDevices && (
        <View style={[s.row, { gap: 8 }]}>
          <T bold style={{ flex: 1 }}>
            {t('پروژهٔ این گفتگو', 'Project for this chat')}
          </T>
          {!pair && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('اتصال پروژه', 'Pair a project')}
              onPress={() => add(!adding)}
              style={[s.row, { gap: 5, minHeight: 44 }]}
            >
              <Icon name={adding ? 'up' : 'plus'} size={16} color={accent} />
              <T style={{ fontSize: 14, color: accent }}>
                {adding ? t('بستن', 'Close') : t('اتصال جدید', 'Pair new')}
              </T>
            </Pressable>
          )}
        </View>
      )}
      {(!hasDevices || adding || !!pair) && (
        <Surface>
          <View style={{ padding: 16, gap: 12 }}>
            <View style={[s.row, { gap: 8 }]}>
              <Icon name="monitor" size={18} color={accent} />
              <T bold>{t('اتصال پروژه', 'Pair a project')}</T>
            </View>
            {pair ? (
              <>
                <T style={{ color: dim }}>
                  {t(
                    'این کد را فقط در ترمینال همان دستگاه وارد کن.',
                    'Enter this code only in the terminal of the device you are pairing.',
                  )}
                </T>
                <T
                  selectable
                  bold
                  style={{ fontSize: 24, textAlign: 'center', letterSpacing: 5, color: accent }}
                >
                  {pair.value}
                </T>
                <Btn label={t('بستن کد', 'Hide code')} go={() => pin(undefined)} />
              </>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: setup }}
                  onPress={() => guide(!setup)}
                  style={[s.row, { gap: 6, minHeight: 44 }]}
                >
                  <Icon name={setup ? 'up' : 'down'} size={15} color={accent} />
                  <T style={{ fontSize: 14, color: accent }}>
                    {t('دانلود و راه‌اندازی Agent', 'Download & set up Agent')}
                  </T>
                </Pressable>
                {setup && (
                  <>
                    {step(
                      1,
                      t('دانلود روی کامپیوتر یا سرور', 'Download on your computer or server'),
                    )}
                    <T style={{ fontSize: 13, lineHeight: 21, color: dim }}>
                      {t(
                        'سیستم مقصد را انتخاب کن. نسخهٔ ۰٫۲٫۰ برای پردازنده‌های x64 است.',
                        'Choose the target OS. Version 0.2.0 supports x64 processors.',
                      )}
                    </T>
                    <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>
                      {[true, false].map((win) => (
                        <Btn
                          key={String(win)}
                          label={win ? 'Windows' : 'Linux'}
                          icon={windows === win ? 'check' : undefined}
                          go={() => {
                            platform(win)
                            mark(false)
                            setLinkCopied(false)
                          }}
                        />
                      ))}
                      <Btn
                        primary
                        icon="down"
                        label={t('دانلود', 'Download')}
                        go={() =>
                          void Linking.openURL(download).catch(() =>
                            fail(t('لینک باز نشد.', 'Could not open link.')),
                          )
                        }
                      />
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void Clipboard.setStringAsync(download)
                          .then(setLinkCopied)
                          .catch(() => fail(t('کپی نشد', 'Copy failed')))
                      }
                      style={[s.row, { minHeight: 40, gap: 6 }]}
                    >
                      <Icon name={linkCopied ? 'check' : 'copy'} color={accent} size={15} />
                      <T style={{ color: accent, fontSize: 13 }}>
                        {linkCopied
                          ? t('لینک کپی شد', 'Link copied')
                          : t('کپی لینک برای دستگاه دیگر', 'Copy link for another device')}
                      </T>
                    </Pressable>
                    {step(
                      2,
                      windows
                        ? t('اجرا در PowerShell', 'Run in PowerShell')
                        : t('اجرا در ترمینال لینوکس', 'Run in the Linux terminal'),
                    )}
                    <T style={{ color: dim, fontSize: 13, lineHeight: 21 }}>
                      {t(
                        'بسته را خارج از پروژه از حالت فشرده خارج کن. در همان پوشه ترمینال را باز کن و در دستور زیر مسیر پروژه‌ات را جایگزین مسیر نمونه کن.',
                        'Extract outside your project. Open a terminal there, replace the example path with your project folder, then run this command.',
                      )}
                    </T>
                    <View
                      style={{ backgroundColor: surface, padding: 12, borderRadius: 12, gap: 5 }}
                    >
                      <T
                        selectable
                        style={{
                          textAlign: 'left',
                          writingDirection: 'ltr',
                          fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                          fontSize: 12,
                          lineHeight: 19,
                        }}
                      >
                        {command}
                      </T>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          void Clipboard.setStringAsync(command)
                            .then(mark)
                            .catch(() => fail(t('کپی نشد', 'Copy failed')))
                        }
                        style={[s.row, { minHeight: 36, gap: 6 }]}
                      >
                        <Icon name={copied ? 'check' : 'copy'} color={accent} size={15} />
                        <T style={{ color: accent, fontSize: 13 }}>
                          {copied ? t('کپی شد', 'Copied') : t('کپی دستور', 'Copy command')}
                        </T>
                      </Pressable>
                    </View>
                    <T style={{ color: dim, fontSize: 13, lineHeight: 21 }}>
                      {t(
                        'دستور بالا اجازهٔ خواندن و ویرایش کد بدون تأیید مکرر می‌دهد. برای حالت فقط‌خواندنی ‎--developer را حذف کن. آپدیت امضاشده در اجرای بعدی فعال می‌شود. برای توقف Ctrl+C بزن.',
                        'This allows reading and editing code without repeated prompts. Omit --developer for read-only access. Signed updates take effect on the next launch. Press Ctrl+C to stop.',
                      )}
                    </T>
                    {step(3, t('اتصال به همین گفتگو', 'Connect to this chat'))}
                  </>
                )}
                <T style={{ color: dim, lineHeight: 22 }}>
                  {t(
                    'کد ۱۲ کاراکتری ترمینال را اینجا وارد کن. کد ۶ رقمی بعدی را در ترمینال بزن و پروژه را برای این گفتگو انتخاب کن.',
                    'Enter the 12-character terminal code here. Type the next six digits in the terminal, then select the project for this chat.',
                  )}
                </T>
                <View style={[s.row, { gap: 10 }]}>
                  <TextInput
                    autoCorrect={false}
                    autoCapitalize="characters"
                    accessibilityLabel={t('کد دستگاه', 'Device code')}
                    value={code}
                    onSubmitEditing={() => {
                      if (!busy && code.length === 12) void send('pair')
                    }}
                    onChangeText={(v) =>
                      type(
                        digits(v)
                          .toUpperCase()
                          .replace(/[^0-9A-F]/g, '')
                          .slice(0, 12),
                      )
                    }
                    placeholder="XXXX XXXX XXXX"
                    placeholderTextColor={dim}
                    style={{
                      backgroundColor: surface,
                      color: ink,
                      flex: 1,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: edge,
                      paddingHorizontal: 10,
                      minHeight: 44,
                      fontSize: 15,
                      textAlign: 'center',
                      writingDirection: 'ltr',
                    }}
                  />
                  <Btn
                    primary
                    disabled={code.length !== 12 || busy}
                    label={t('اتصال', 'Pair')}
                    go={() => void send('pair')}
                  />
                </View>
              </>
            )}
          </View>
        </Surface>
      )}
      {hasDevices && (
        <T style={{ color: dim, fontSize: 13, lineHeight: 21 }}>
          {t(
            'فقط پروژهٔ انتخابی در دسترس است. کد خوانده‌شده به دستیار می‌رسد. پیش‌فرض اتصال جدید، اجرای خودکار در محدودهٔ مجاز دستگاه است.',
            'Only the selected project shares code with the assistant. New connections default to automatic actions within the permissions granted on the device.',
          )}
        </T>
      )}
      {data.devices.map((d) => (
        <Surface key={d.id}>
          <View style={{ padding: 14, gap: 9 }}>
            <View style={[s.row, { gap: 8 }]}>
              <Icon name="monitor" size={18} color={data.selected === d.id ? accent : dim} />
              <T bold style={{ flex: 1 }}>
                {d.label}
              </T>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: d.online ? ok : dim,
                }}
              />
              <T style={{ fontSize: 12, color: dim }}>
                {d.online ? t('متصل', 'Online') : t('آفلاین', 'Offline')}
              </T>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('مدیریت دسترسی', 'Manage access')}
                accessibilityState={{ expanded: menu === d.id }}
                onPress={() => {
                  more(menu === d.id ? '' : d.id)
                  ask('')
                }}
                hitSlop={6}
                style={{ width: 32, height: 36, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="more" size={18} color={dim} />
              </Pressable>
            </View>
            <T style={{ fontSize: 12, color: dim }}>
              {[
                d.platform,
                d.id.slice(0, 6),
                t('خواندن', 'Read'),
                d.policy.git ? 'Git' : '',
                d.policy.edit ? t('ویرایش', 'Edit') : '',
                d.policy.suite === 'none'
                  ? ''
                  : t('تست ' + d.policy.suite, d.policy.suite + ' tests'),
              ]
                .filter(Boolean)
                .join(' · ')}
            </T>
            <Pressable
              accessibilityRole="checkbox"
              aria-checked={d.id === data.selected}
              accessibilityLabel={t('استفاده در این گفتگو', 'Use in this chat')}
              accessibilityState={{ checked: d.id === data.selected, disabled: busy }}
              disabled={busy}
              onPress={() => void send('select', data.selected === d.id ? undefined : d.id)}
              style={[s.row, { gap: 9, minHeight: 44 }]}
            >
              <View
                style={{
                  width: 19,
                  height: 19,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: d.id === data.selected ? accent : dim,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: d.id === data.selected ? accent : 'transparent',
                }}
              >
                {d.id === data.selected && <Icon name="check" size={14} color={surface} />}
              </View>
              <T style={{ color: d.id === data.selected ? accent : ink, fontSize: 14 }}>
                {t('استفاده در این گفتگو', 'Use in this chat')}
              </T>
            </Pressable>
            {data.selected === d.id && (
              <>
                <View
                  style={[
                    s.row,
                    { backgroundColor: surface, padding: 3, borderRadius: 14, gap: 2 },
                  ]}
                >
                  {(['auto', 'changes', 'always'] as const).map((mode, i) => {
                    const chosen = mode === data.review
                    const label = [
                      t('خودکار', 'Auto'),
                      t('قبل از تغییر', 'Changes'),
                      t('همیشه بپرس', 'Always ask'),
                    ][i]
                    return (
                      <Pressable
                        key={mode}
                        accessibilityRole="radio"
                        accessibilityLabel={label}
                        aria-checked={chosen}
                        accessibilityState={{ checked: chosen }}
                        disabled={busy || chosen}
                        onPress={() => void send('select', d.id, mode)}
                        style={{
                          flex: 1,
                          minHeight: 42,
                          backgroundColor: chosen ? accent + '24' : 'transparent',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: 11,
                        }}
                      >
                        <T
                          bold={chosen}
                          style={{
                            textAlign: 'center',
                            fontSize: 12,
                            color: chosen ? accent : dim,
                          }}
                        >
                          {label}
                        </T>
                      </Pressable>
                    )
                  })}
                </View>
                <T style={{ fontSize: 12, color: dim, lineHeight: 20 }}>
                  {data.review === 'always'
                    ? t('برای هر عملیات تأیید می‌گیری.', 'Approve each operation.')
                    : data.review === 'changes'
                      ? t(
                          'فقط برای تغییر فایل و اجرای تست می‌پرسد.',
                          'Approve edits and test runs.',
                        )
                      : t(
                          'برای کارهای معمول این پروژه، تأیید جدا نمی‌خواهد.',
                          'Routine project work runs without extra prompts.',
                        )}
                  {!d.policy.developer && (d.policy.edit || d.policy.suite !== 'none')
                    ? ' ' +
                      t(
                        'تأیید ترمینال روی این دستگاه روشن است.',
                        'Terminal approval is enabled on this device.',
                      )
                    : ''}
                </T>
              </>
            )}
            {data.runs
              .filter((r) => r.device === d.id)
              .slice(0, 4)
              .map((r) => {
                const active = r.state === 'running' || r.state === 'queued'
                return (
                  <View
                    style={[s.row, { gap: 6, borderTopWidth: 1, borderColor: edge, paddingTop: 8 }]}
                    key={r.id}
                  >
                    <View style={{ flex: 1, gap: 3 }}>
                      <T style={{ fontSize: 14 }}>{display(r.operation)}</T>
                      <T style={{ color: dim, fontSize: 12 }}>
                        {display(active && r.progress ? r.progress : r.state)} ·{' '}
                        {new Date(Number(r.created)).toLocaleTimeString(isFa ? 'fa-IR' : 'en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </T>
                    </View>
                    {active && r.progress !== 'applying' && (
                      <Btn
                        label={t('توقف', 'Stop')}
                        disabled={busy}
                        color={red}
                        go={() => void send('cancel', r.id)}
                      />
                    )}
                  </View>
                )
              })}
            {menu === d.id &&
              (confirm === d.id ? (
                <View style={[s.row, { gap: 6 }]}>
                  <Btn label={t('لغو', 'Cancel')} go={() => ask('')} />
                  <Btn
                    color={red}
                    disabled={busy}
                    label={t('تأیید قطع دسترسی', 'Confirm revocation')}
                    go={() => void send('revoke', d.id)}
                  />
                </View>
              ) : (
                <Btn
                  style={{ alignSelf: 'flex-start' }}
                  label={t('قطع دسترسی', 'Revoke access')}
                  color={red}
                  go={() => ask(d.id)}
                />
              ))}
          </View>
        </Surface>
      ))}
    </Pane>
  )
}
