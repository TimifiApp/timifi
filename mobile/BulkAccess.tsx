import { useTheme } from './theme'
import { tr } from './locale.ts'
import React, { useState, useContext } from 'react'
import { View, Pressable } from 'react-native'
import { Accent } from './identity'
import { T, Btn, Icon } from './kit'
import { Pane, Choice, Surface, ltr } from './SettingsUI'
import { fa, type McpLink } from './net'
import { filterTools, planAccess, permissions, type Mode, type Scope } from './permissionRules'

function Box({ checked }: { checked: boolean }) {
  const theme = useTheme()
  const { edge } = theme
  const accent = useContext(Accent)
  return (
    <View
      style={{
        height: 22,
        width: 22,
        borderRadius: 7,
        borderWidth: 1.5,
        borderColor: checked ? accent : edge,
        backgroundColor: checked ? accent : theme.surface,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked && <Icon name="check" size={16} color={theme.onAccent} />}
    </View>
  )
}
type Props = {
  link: McpLink
  query: string
  filter: Mode | 'all'
  busy: boolean
  error: string
  back: () => void
  save: (body: object) => void
}
export function BulkAccess({ link, query, filter, busy, error, back, save }: Props) {
  const { edge, s, ui, amber, muted } = useTheme()
  const accent = useContext(Accent)
  const tools = filterTools(link.tools, query, filter)
  const read = tools.filter((t) => t.readOnly).length
  const [scope, group] = useState<Scope>(read ? 'readOnly' : 'all')
  const [mode, choose] = useState<Mode>(filter === 'auto' ? 'ask' : 'auto')
  const [includeOff, include] = useState(false)
  const [excluded, exclude] = useState<Set<string>>(new Set())
  const { candidates, selected, hidden, other, reenabled } = planAccess(
    tools,
    scope,
    mode,
    includeOff,
    excluded,
  )
  const count = selected.length
  const active = mode === 'auto'
  function toggle(name: string) {
    const next = new Set(excluded)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    exclude(next)
  }
  const action = active
    ? tr('فعال‌سازی خودکار')
    : mode === 'off'
      ? tr('خاموش کردن')
      : tr('هر بار بپرس')
  const saveChange = () =>
    save({
      action: 'bulk',
      id: link.id,
      scope,
      mode,
      tools: selected.map((t) => t.name),
      includeOff: reenabled > 0,
    })
  return (
    <Pane
      title={tr('تغییر گروهی')}
      back={back}
      busy={busy}
      error={error}
      footer={
        <>
          {active && other > 0 && (
            <View style={s.row}>
              <Icon name="info" size={18} color={amber} />
              <T
                accessibilityLiveRegion="polite"
                style={[ui.hint, { color: amber, flex: 1, fontSize: 13, lineHeight: 21 }]}
              >
                {fa(other)} {tr('ابزار ممکن است بدون تأیید تو اطلاعات را تغییر دهد یا حذف کند.')}
              </T>
            </View>
          )}
          <Btn
            primary
            icon="check"
            disabled={busy || count === 0}
            label={
              busy
                ? tr('در حال ذخیره…')
                : !count
                  ? tr('تغییری انتخاب نشده')
                  : action + ' · ' + fa(count) + tr(' ابزار')
            }
            go={saveChange}
          />
        </>
      }
    >
      <View style={{ gap: 5 }}>
        <View style={s.row}>
          <Icon name="plug" color={accent} size={19} />
          <T bold style={[ui.title, { flex: 1 }]}>
            {link.name}
          </T>
          <T style={s.sub}>
            {fa(tools.length)} {tr('ابزار')}
          </T>
        </View>
        {query.trim() || filter !== 'all' ? (
          <T style={ui.hint}>
            {tr('محدودهٔ انتخاب ·')}{' '}
            {[
              query.trim() && tr('جست‌وجوی «') + query.trim() + '»',
              filter !== 'all' && permissions[filter].label,
            ]
              .filter(Boolean)
              .join('، ')}
          </T>
        ) : null}
      </View>
      {read > 0 && read < tools.length && (
        <View style={ui.section}>
          <T bold style={ui.title}>
            {tr('کدام ابزارها؟')}
          </T>
          <Choice
            label={tr('گروه ابزارها')}
            labels={{ readOnly: tr('فقط‌خواندنی'), other: tr('سایر ابزارها'), all: tr('همه') }}
            disabled={busy}
            value={scope}
            change={(v) => {
              group(v)
              include(false)
              exclude(new Set())
            }}
          />
        </View>
      )}
      <View style={ui.section}>
        <T bold style={ui.title}>
          {tr('دسترسی جدید')}
        </T>
        <Choice
          label={tr('دسترسی جدید')}
          labels={{ auto: tr('اجرای خودکار'), ask: tr('هر بار بپرس'), off: tr('خاموش') }}
          disabled={busy}
          value={mode}
          change={(v) => {
            choose(v)
            include(false)
            exclude(new Set())
          }}
        />
        <T style={ui.hint}>
          {active
            ? tr('ابزارهای انتخاب‌شده بدون پرسیدن اجرا می‌شوند.')
            : mode === 'ask'
              ? tr('دستیار قبل از هر اجرا در گفتگو اجازه می‌گیرد.')
              : tr('دستیار دیگر به ابزارهای انتخاب‌شده دسترسی ندارد.')}
        </T>
        {hidden > 0 && mode !== 'off' && (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: includeOff }}
            accessibilityLabel={tr('ابزارهای خاموش هم فعال شوند')}
            disabled={busy}
            style={[
              s.row,
              { padding: 12, backgroundColor: muted, borderRadius: 14, minHeight: 48 },
            ]}
            onPress={() => include(!includeOff)}
          >
            <Box checked={includeOff} />
            <T style={{ flex: 1, fontSize: 14, lineHeight: 23 }}>
              {tr('ابزارهای خاموش هم فعال شوند (')}
              {fa(hidden)})
            </T>
          </Pressable>
        )}
      </View>
      {candidates.length ? (
        <View style={{ gap: 9 }}>
          <View style={s.row}>
            <T bold style={[ui.title, { flex: 1 }]}>
              {tr('پیش‌نمایش · ')}
              {fa(count)} {tr('از ')}
              {fa(candidates.length)}
            </T>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                exclude(new Set(count === candidates.length ? candidates.map((t) => t.name) : []))
              }
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <T style={{ fontSize: 14, color: accent }}>
                {count === candidates.length ? tr('لغو انتخاب همه') : tr('انتخاب همه')}
              </T>
            </Pressable>
          </View>
          <Surface>
            {candidates.map((t, i) => {
              const checked = !excluded.has(t.name)
              const current = permissions[t.mode].label
              return (
                <Pressable
                  key={t.name}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  accessibilityLabel={t.name + '، ' + current}
                  disabled={busy}
                  onPress={() => toggle(t.name)}
                  style={({ pressed }) => [
                    s.row,
                    {
                      paddingHorizontal: 14,
                      paddingVertical: 11,
                      borderTopWidth: i ? 1 : 0,
                      borderColor: edge,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Box checked={checked} />
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <T bold style={[ltr, { fontSize: 14, lineHeight: 22 }]}>
                      {t.name}
                    </T>
                    <T style={[s.sub, { lineHeight: 21 }]}>
                      {current} · {t.readOnly ? tr('فقط‌خواندنی') : tr('احتمال تغییر اطلاعات')}
                    </T>
                  </View>
                </Pressable>
              )
            })}
          </Surface>
        </View>
      ) : (
        <T style={[ui.hint, { textAlign: 'center' }]}>
          {hidden && !includeOff && mode !== 'off'
            ? tr('در این گروه فقط ابزارهای خاموش قابل تغییرند.')
            : tr('همهٔ ابزارهای این گروه از قبل همین دسترسی را دارند.')}
        </T>
      )}
    </Pane>
  )
}
