import { useTheme } from './theme'
import { tr } from './locale.ts'
import React, { useContext, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  Switch,
  TextInput,
  View,
} from 'react-native'
import { Accent } from './identity'
import { T, Icon, Btn } from './kit'
import { Layout, Pane, Notice, Glyph, Choice, ltr } from './SettingsUI'
import { BulkAccess } from './BulkAccess'
import { PendingButton } from './Review'
import { permissions, offeredModes, filterTools, countTools, type Mode } from './permissionRules'
import {
  api,
  fa,
  NetworkError,
  type McpLink,
  type McpPage,
  type McpRegistry,
  type McpTool,
} from './net'
type Props = {
  token: string
  initial: McpPage
  close: () => void
  logout: () => void
  back?: () => void
  pending: number
  review: () => void
}
type FormProps = { busy: boolean; save: (data: object) => void; back: () => void; error: string }
const names = { none: tr('بدون کلید'), bearer: 'Bearer', apiKey: 'X-API-Key' }
function Steps({ second = false }: { second?: boolean }) {
  const theme = useTheme()
  const { s, dim, edge, muted, ok } = theme
  const color = useContext(Accent)
  return (
    <View style={[s.row, { gap: 10 }]}>
      {[tr('اتصال به سرویس'), tr('دسترسی ابزارها')].map((label, i) => {
        const active = second === !!i,
          done = second && !i
        return (
          <React.Fragment key={label}>
            {i === 1 && <View style={{ flex: 1, height: 1, backgroundColor: edge }} />}
            <View style={[s.row, { gap: 6 }]}>
              <View
                style={{
                  borderRadius: 16,
                  backgroundColor: active ? color : done ? ok + '13' : muted,
                  height: 27,
                  width: 27,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {done ? (
                  <Icon name="check" color={ok} size={17} />
                ) : (
                  <T bold style={{ color: active ? theme.onAccent : dim, fontSize: 13 }}>
                    {fa(i + 1)}
                  </T>
                )}
              </View>
              <T bold={active} style={{ color: active ? color : dim, fontSize: 13 }}>
                {label}
              </T>
            </View>
          </React.Fragment>
        )
      })}
    </View>
  )
}
function Field({
  label,
  value,
  change,
  placeholder,
  secret = false,
  url = false,
  limit,
  disabled,
}: {
  label: string
  value: string
  change: (v: string) => void
  placeholder: string
  secret?: boolean
  url?: boolean
  limit: number
  disabled: boolean
}) {
  const theme = useTheme()
  const { dim, ui, edge } = theme
  const color = useContext(Accent)
  const [focused, focus] = useState(false)
  return (
    <View style={{ gap: 6 }}>
      <T bold style={{ fontSize: 15 }}>
        {label}
      </T>
      <TextInput
        value={value}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        keyboardType={url ? 'url' : 'default'}
        secureTextEntry={secret}
        importantForAutofill="no"
        editable={!disabled}
        onChangeText={change}
        onFocus={() => focus(true)}
        onBlur={() => focus(false)}
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={dim}
        maxLength={limit}
        style={[
          ui.field,
          { backgroundColor: theme.paper, borderColor: focused ? color : edge },
          (secret || url) && ltr,
        ]}
      />
    </View>
  )
}

function Editor({
  original,
  initial,
  busy,
  save,
  back,
  error,
}: FormProps & { original?: McpLink; initial: McpPage }) {
  const { s, ui, red } = useTheme()
  const [name, setName] = useState(initial.name || original?.name || '')
  const [url, setUrl] = useState(initial.url || original?.url || '')
  const [auth, select] = useState<McpLink['auth']>(original?.auth || 'none')
  const [secret, write] = useState('')
  const [remove, confirm] = useState(false)
  const reusable = original && original.url === url.trim() && original.auth === auth
  const key = secret.trim().replace(/^Bearer\s+/i, '')
  const valid = !!(name.trim() && url.trim() && (auth === 'none' || reusable || key))
  const submit = () =>
    save({
      action: 'save',
      id: original?.id,
      name: name.trim(),
      url: url.trim(),
      auth,
      secret: auth !== 'none' && key ? key : undefined,
    })
  if (remove && original)
    return (
      <Pane
        key="remove"
        title={tr('حذف اتصال')}
        back={() => confirm(false)}
        error={error}
        busy={busy}
        footer={
          <View style={s.row}>
            <Btn
              label={tr('حذف اتصال')}
              icon="trash"
              color={red}
              style={{ flex: 1 }}
              disabled={busy}
              go={() => save({ action: 'remove', id: original.id })}
            />
            <Btn label={tr('انصراف')} go={() => confirm(false)} disabled={busy} />
          </View>
        }
      >
        <Notice
          icon="trash"
          color={red}
          title={tr('اتصال «') + original.name + tr('» حذف شود؟')}
          body={tr(
            'کلید ذخیره‌شده هم حذف می‌شود. برای اتصال دوباره باید اطلاعات سرویس را وارد کنی.',
          )}
        />
        <T selectable style={[ltr, ui.hint]}>
          {original.url}
        </T>
      </Pane>
    )
  return (
    <Pane
      title={original ? tr('ویرایش اتصال') : tr('افزودن اتصال')}
      busy={busy}
      error={error}
      back={back}
      footer={
        <Btn
          primary
          disabled={busy || !valid}
          icon="plug"
          label={
            busy
              ? tr('در حال شناسایی ابزارها…')
              : original
                ? tr('ذخیره و بررسی اتصال')
                : tr('اتصال و دیدن ابزارها')
          }
          go={submit}
        />
      }
    >
      {!original && <Steps />}
      <Field
        label={tr('نام سرویس')}
        placeholder={tr('مثلاً تقویم من')}
        value={name}
        change={setName}
        limit={55}
        disabled={busy}
      />
      <Field
        label={tr('نشانی MCP')}
        placeholder="https://example.com/mcp"
        value={url}
        change={(v) => {
          if (secret) write('')
          setUrl(v)
        }}
        limit={600}
        url
        disabled={busy}
      />
      <View style={ui.section}>
        <T bold style={ui.title}>
          {tr('روش اتصال')}
        </T>
        <Choice
          label={tr('روش اتصال')}
          labels={names}
          value={auth}
          disabled={busy}
          change={(v) => {
            select(v)
            write('')
          }}
        />
        <T style={ui.hint}>
          {auth === 'none'
            ? tr('برای سرویس عمومی از «بدون کلید» استفاده کن.')
            : auth === 'bearer'
              ? tr('توکن پس از کلمهٔ Bearer را وارد کن.')
              : tr('کلید مربوط به X-API-Key را وارد کن.')}
        </T>
      </View>
      {auth !== 'none' && (
        <Field
          label={reusable ? tr('کلید جدید (اختیاری)') : tr('کلید دسترسی')}
          secret
          value={secret}
          change={write}
          placeholder={reusable ? '••••••••' : 'Token'}
          limit={4096}
          disabled={busy}
        />
      )}
      <Notice
        icon="lock"
        body={tr(
          'فقط به سرویس مورداعتماد وصل شو. کلید روی سرور رمزگذاری می‌شود. ابزارهای جدید قبل از هر اجرا در چت اجازه می‌گیرند.',
        )}
      />
      {original && (
        <Btn
          icon="trash"
          label={tr('حذف اتصال')}
          color={red}
          disabled={busy}
          go={() => confirm(true)}
          style={{ borderWidth: 0 }}
        />
      )}
    </Pane>
  )
}
function ToolAccess({
  tool,
  link,
  busy,
  save,
  back,
  error,
}: FormProps & { tool: McpTool; link: McpLink }) {
  const theme = useTheme()
  const { s, dim, edge, ink, ui, ok, amber } = theme
  const color = useContext(Accent)
  const [chosen, choose] = useState(tool.mode)
  const [expand, more] = useState(false)
  const changed = chosen !== tool.mode
  return (
    <Pane
      title={tr('دسترسی ابزار')}
      back={back}
      error={error}
      busy={busy}
      footer={
        <Btn
          primary
          label={
            !changed
              ? tr('برگشت به ابزارها')
              : chosen === 'auto'
                ? tr('اعتماد و فعال‌سازی خودکار')
                : tr('ذخیرهٔ دسترسی')
          }
          icon={changed ? 'check' : 'prev'}
          disabled={busy}
          go={() =>
            changed ? save({ action: 'mode', id: link.id, tool: tool.name, mode: chosen }) : back()
          }
        />
      }
    >
      <View style={{ gap: 7 }}>
        <View style={s.row}>
          <Icon name="plug" size={18} />
          <T style={{ color }}>{link.name}</T>
        </View>
        <T bold selectable style={[ltr, { fontSize: 17, lineHeight: 26 }]}>
          {tool.name}
        </T>
        {tool.description !== '' && (
          <Pressable
            onPress={() => more(!expand)}
            accessibilityRole="button"
            accessibilityLabel={tr('توضیحات ابزار')}
          >
            <T
              style={[ui.hint, !/[آ-ی]/.test(tool.description) && ltr]}
              numberOfLines={expand ? undefined : 3}
            >
              {tool.description}
            </T>
            {tool.description.length > 115 && (
              <T style={{ color, fontSize: 13 }}>{expand ? tr('کمتر') : tr('توضیحات بیشتر')}</T>
            )}
          </Pressable>
        )}
      </View>
      <View style={ui.section}>
        <T bold style={ui.title}>
          {tr('دستیار چطور از این ابزار استفاده کند؟')}
        </T>
        {offeredModes.map((mode) => {
          const selected = chosen === mode,
            p = permissions[mode]
          return (
            <Pressable
              accessibilityRole="radio"
              key={mode}
              disabled={busy}
              accessibilityState={{ checked: selected }}
              accessibilityLabel={p.label + '، ' + p.hint}
              onPress={() => choose(mode)}
              style={({ pressed }) => [
                s.row,
                {
                  borderWidth: 1,
                  borderColor: selected ? color : edge,
                  borderRadius: 17,
                  padding: 14,
                  backgroundColor: selected ? color + '09' : theme.surface,
                  gap: 12,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Icon name={p.icon} size={22} color={selected ? color : dim} />
              <View style={{ flex: 1, gap: 4 }}>
                <T bold style={{ color: selected ? color : ink, fontSize: 15 }}>
                  {p.label}
                </T>
                <T style={ui.hint}>{p.hint}</T>
              </View>
              <View
                style={{
                  width: 21,
                  height: 21,
                  borderRadius: 11,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: selected ? 6 : 1.5,
                  borderColor: selected ? color : theme.hint,
                  backgroundColor: theme.surface,
                }}
              />
            </Pressable>
          )
        })}
      </View>
      {chosen === 'auto' && (
        <Notice
          icon="flash"
          color={tool.readOnly ? ok : amber}
          body={
            tool.readOnly
              ? tr('سرویس این ابزار را فقط‌خواندنی معرفی کرده است.')
              : tr('این ابزار ممکن است بدون تأیید دوبارهٔ تو اطلاعات را تغییر دهد یا حذف کند.')
          }
        />
      )}
    </Pane>
  )
}
function ToolRow({ tool, open, disabled }: { tool: McpTool; open: () => void; disabled: boolean }) {
  const theme = useTheme()
  const { s, dim, edge, muted, ok } = theme
  const accent = useContext(Accent)
  const mode = permissions[tool.mode]
  const color = tool.mode === 'auto' ? ok : tool.mode === 'off' ? dim : accent
  const { desktop } = useContext(Layout)
  return (
    <Pressable
      disabled={disabled}
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={tool.name + '، ' + mode.label + tr('، تغییر دسترسی')}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        gap: 9,
        paddingVertical: 14,
        paddingHorizontal: 15,
        flexDirection: desktop ? 'row' : 'column',
        borderColor: edge,
        borderWidth: 1,
        borderRadius: 17,
        backgroundColor: pressed || hovered ? muted : theme.surface,
        alignItems: desktop ? 'center' : 'stretch',
      })}
    >
      <View style={{ gap: 5, flex: desktop ? 1 : undefined, minWidth: 0 }}>
        <T bold style={[ltr, { fontSize: 15, lineHeight: 23 }]}>
          {tool.name}
        </T>
        {!!tool.description && (
          <T
            style={[s.sub, { lineHeight: 21 }, !/[آ-ی]/.test(tool.description) && ltr]}
            numberOfLines={2}
          >
            {tool.description}
          </T>
        )}
      </View>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <View
          style={[
            s.row,
            {
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 12,
              backgroundColor: color + '10',
              gap: 6,
            },
          ]}
        >
          <Icon name={mode.icon} size={17} color={color} />
          <T bold style={{ color, fontSize: 13 }}>
            {mode.label}
          </T>
          {desktop && <Icon name="next" size={16} color={color} />}
        </View>
        {!desktop && (
          <View style={[s.row, { gap: 4 }]}>
            <T style={{ fontSize: 13, color: accent }}>{tr('تغییر دسترسی')}</T>
            <Icon name="next" size={16} />
          </View>
        )}
      </View>
    </Pressable>
  )
}
export function Connections({ token, initial, logout, back, close, pending, review }: Props) {
  const theme = useTheme()
  const { s, dim, edge, ui, muted, ok } = theme
  const color = useContext(Accent)
  const { desktop } = useContext(Layout)
  const [page, go] = useState(initial)
  const [data, set] = useState<McpRegistry>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [notice, note] = useState('')
  const [query, filter] = useState('')
  const [mode, selectMode] = useState<Mode | 'all'>('all')
  const [toolName, pick] = useState('')
  const [bulk, setBulk] = useState(false)
  const [connected, showSteps] = useState(false)
  const lock = useRef(false)
  const active = useRef(true)
  const scroll = useRef(0)
  const link = data?.links.find((l) => l.id === page.id)
  const tool = link?.tools.find((t) => t.name === toolName)
  function move(dest: McpPage) {
    go(dest)
    fail('')
    note('')
    filter('')
    selectMode('all')
    pick('')
    setBulk(false)
    showSteps(false)
    scroll.current = 0
  }
  async function load(body?: object) {
    if (lock.current) return
    lock.current = true
    wait(true)
    fail('')
    note('')
    Keyboard.dismiss()
    try {
      const next = await api<McpRegistry>(
        'mcp',
        token,
        body ? { ...body, revision: data?.revision } : undefined,
      )
      if (!active.current) return
      set(next)
      const action = (body as { action?: string } | undefined)?.action
      if (action === 'save') {
        const id = page.id || next.links.at(-1)?.id
        move({ page: 'detail', id })
        showSteps(!page.id)
        if (page.id) note(tr('تغییرات اتصال ذخیره شد.'))
      } else if (action === 'remove') {
        move({ page: 'list' })
        note(tr('اتصال حذف شد.'))
      } else if (action === 'refresh' || action === 'enable') {
        filter('')
        selectMode('all')
        note(action === 'enable' ? tr('اتصال فعال شد.') : tr('فهرست ابزارها به‌روز شد.'))
      } else if (action === 'bulk') {
        const count = (body as { tools: string[] }).tools.length
        move({ page: 'detail', id: page.id })
        note(tr('دسترسی ') + fa(count) + tr(' ابزار ذخیره شد.'))
      } else if (action === 'mode') {
        pick('')
        selectMode('all')
        note(tr('دسترسی ابزار ذخیره شد.'))
      }
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) {
        logout()
        return
      }
      if (e instanceof NetworkError && e.status === 409) {
        move({ page: 'list' })
        set(undefined)
        try {
          set(await api<McpRegistry>('mcp', token))
        } catch {}
      }
      fail(e instanceof NetworkError ? e.message : tr('اتصال برقرار نشد.'))
    } finally {
      lock.current = false
      wait(false)
    }
  }
  useEffect(() => {
    active.current = true
    void load()
    return () => {
      active.current = false
    }
  }, [])
  useEffect(() => {
    if (!notice) return
    const n = setTimeout(() => note(''), 3500)
    return () => clearTimeout(n)
  }, [notice])
  const list = () => move({ page: 'list' })
  const details = () => move({ page: 'detail', id: page.id })
  const edit = (action: string) => void load({ action, id: link?.id })
  const status = { busy, error, notice }
  const pendingLink = pending > 0 ? <PendingButton count={pending} go={review} /> : null
  if (!data)
    return (
      <Pane title={tr('اتصال‌های MCP')} back={back} error={error}>
        {busy ? (
          <ActivityIndicator color={color} />
        ) : (
          <Btn icon="retry" label={tr('تلاش دوباره')} go={() => void load()} />
        )}
      </Pane>
    )
  if (page.id && !link)
    return (
      <Pane title={tr('اتصال‌های MCP')} back={list}>
        <Notice body={tr('این اتصال دیگر وجود ندارد.')} />
      </Pane>
    )
  if (page.page === 'new' || page.page === 'edit')
    return (
      <Editor
        {...status}
        original={link}
        initial={page}
        back={page.id ? details : list}
        save={load}
      />
    )
  if (link && bulk)
    return (
      <BulkAccess
        link={link}
        query={query}
        filter={mode}
        busy={busy}
        error={error}
        save={load}
        back={() => {
          setBulk(false)
          fail('')
        }}
      />
    )
  if (link && tool)
    return (
      <ToolAccess
        {...status}
        link={link}
        tool={tool}
        save={load}
        back={() => {
          pick('')
          fail('')
        }}
      />
    )
  if (!link || page.page === 'list')
    return (
      <Pane
        key="list"
        title={tr('اتصال‌های MCP')}
        back={back}
        {...status}
        footer={
          <Btn
            primary
            label={tr('افزودن اتصال')}
            icon="plus"
            go={() => move({ page: 'new' })}
            disabled={busy}
          />
        }
      >
        {pendingLink}
        {data.links.length === 0 ? (
          <View style={{ gap: 15, paddingVertical: desktop ? 33 : 17, alignItems: 'center' }}>
            <Glyph name="plug" size={64} />
            <T bold style={{ fontSize: 19 }}>
              {tr('ابزارهایت را به دستیار وصل کن')}
            </T>
            <T style={[ui.hint, { textAlign: 'center', maxWidth: 360 }]}>
              {tr('با نشانی MCP یک سرویس، دستیار می‌تواند از ابزارهایش در گفتگو استفاده کند.')}
            </T>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <T bold style={ui.title}>
              {tr('سرویس‌های من · ')}
              {fa(data.links.length)}
            </T>
            {data.links.map((l) => {
              const counts = countTools(l.tools)
              const n = counts.ask + counts.auto
              const enabled = l.enabled && n > 0
              return (
                <Pressable
                  key={l.id}
                  accessibilityRole="button"
                  accessibilityLabel={tr('مدیریت دسترسی‌های ') + l.name}
                  onPress={() => move({ page: 'detail', id: l.id })}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                    s.row,
                    {
                      padding: desktop ? 17 : 13,
                      borderRadius: 19,
                      borderColor: edge,
                      borderWidth: 1,
                      backgroundColor: pressed || hovered ? muted : theme.surface,
                    },
                  ]}
                >
                  <Glyph name="plug" size={43} color={enabled ? color : dim} />
                  <View style={{ flex: 1, gap: 5 }}>
                    <View style={s.row}>
                      <T numberOfLines={1} bold style={{ fontSize: 16, flexShrink: 1 }}>
                        {l.name}
                      </T>
                      <View
                        style={{
                          height: 7,
                          width: 7,
                          borderRadius: 4,
                          backgroundColor: enabled ? ok : theme.hint,
                        }}
                      />
                      <T style={{ color: enabled ? ok : dim, fontSize: 13 }}>
                        {l.enabled ? tr('متصل') : tr('غیرفعال')}
                      </T>
                    </View>
                    <T style={s.sub}>
                      {l.enabled ? fa(n) + tr(' ابزار فعال') : tr('اتصال متوقف است')}{' '}
                      {tr('· مدیریت دسترسی‌ها')}
                    </T>
                  </View>
                  <Icon name="next" size={19} color={dim} />
                </Pressable>
              )
            })}
          </View>
        )}
        <Notice
          icon="shield"
          title={tr('تأیید دسترسی کجاست؟')}
          body={tr(
            'تأیید اولیه لازم نیست. ابزارهای جدید قبل از هر اجرا در گفتگو اجازه می‌گیرند. برای اجازه دادن، «تأیید همین اجرا» را بزن.',
          )}
        />
      </Pane>
    )
  const counts = countTools(link.tools)
  const tools = filterTools(link.tools, query, mode)
  const n = counts.ask + counts.auto
  const summary = !link.enabled
    ? tr('اتصال غیرفعال است')
    : !link.tools.length
      ? tr('ابزاری پیدا نشد')
      : !n
        ? tr('همهٔ ابزارها خاموش‌اند')
        : connected
          ? tr('اتصال آماده است')
          : fa(n) + tr(' ابزار فعال')
  const guidance = !link.enabled
    ? tr('برای استفاده، کلید بالای صفحه را روشن کن.')
    : !link.tools.length
      ? tr('اتصال برقرار شد، اما سرویس هنوز ابزاری معرفی نکرده است.')
      : !n
        ? tr('یک ابزار را انتخاب کن و دسترسی‌اش را تغییر بده.')
        : counts.ask === n
          ? tr('تأیید اولیه لازم نیست. موقع استفاده، در چت روی «تأیید همین اجرا» بزن.')
          : counts.ask === 0
            ? tr('همهٔ ابزارهای فعال بدون پرسیدن اجرا می‌شوند.')
            : fa(counts.ask) +
              (counts.ask === 1
                ? tr(' ابزار در گفتگو اجازه می‌گیرد. ')
                : tr(' ابزار در گفتگو اجازه می‌گیرند. ')) +
              fa(counts.auto) +
              tr(' ابزار بدون پرسیدن اجرا ') +
              (counts.auto === 1 ? tr('می‌شود.') : tr('می‌شوند.'))
  return (
    <Pane
      key={'detail' + link.id}
      title={tr('دسترسی ابزارها')}
      back={list}
      scroll={scroll}
      {...status}
      footer={
        link.enabled && n > 0 ? (
          <Btn
            icon="chat"
            label={connected ? tr('رفتن به گفتگو') : tr('بازگشت به گفتگو')}
            primary
            go={close}
          />
        ) : undefined
      }
    >
      {connected && <Steps second />}
      <View style={{ gap: 12 }}>
        <View style={s.row}>
          <Glyph name="plug" color={link.enabled ? color : dim} size={45} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T bold style={{ fontSize: 18 }}>
              {link.name}
            </T>
            <T style={s.sub}>
              {link.enabled ? tr('متصل') : tr('غیرفعال')} · {names[link.auth]}
            </T>
          </View>
          <Switch
            accessibilityLabel={tr('فعال بودن اتصال')}
            disabled={busy}
            value={link.enabled}
            onValueChange={(v) => edit(v ? 'enable' : 'disable')}
            trackColor={{ true: color, false: edge }}
            thumbColor="white"
            {...(Platform.OS === 'web' ? { activeThumbColor: 'white' } : {})}
          />
        </View>
        <T selectable style={[ltr, { color: dim, fontSize: 13, lineHeight: 21 }]}>
          {link.url}
        </T>
        <View style={s.row}>
          <Btn
            style={{ flex: 1, minHeight: 44 }}
            disabled={busy}
            icon="retry"
            label={tr('به‌روزرسانی')}
            go={() => edit('refresh')}
          />
          <Btn
            style={{ minHeight: 44 }}
            label={tr('ویرایش')}
            icon="edit"
            disabled={busy}
            go={() => move({ page: 'edit', id: link.id })}
          />
        </View>
      </View>
      <Notice
        icon={link.enabled && n ? 'shield' : 'info'}
        color={link.enabled && n ? ok : dim}
        title={summary}
        body={guidance}
      />
      {link.tools.length > 0 && (
        <View style={{ gap: 12 }}>
          <View style={s.row}>
            <T bold style={[ui.title, { flex: 1 }]}>
              {tr('ابزارها · ')}
              {fa(link.tools.length)}
            </T>
            {link.tools.length > 1 ? (
              <Btn
                icon="checks"
                label={tr('تغییر گروهی')}
                style={{ minHeight: 44, backgroundColor: color + '0E', borderWidth: 0 }}
                disabled={busy || tools.length === 0}
                go={() => {
                  Keyboard.dismiss()
                  note('')
                  fail('')
                  setBulk(true)
                }}
              />
            ) : (
              <T style={s.sub}>{tr('برای تغییر، ابزار را انتخاب کن')}</T>
            )}
          </View>
          {link.tools.length > 5 && (
            <>
              <View
                style={[s.row, { backgroundColor: muted, borderRadius: 15, paddingHorizontal: 12 }]}
              >
                <Icon name="find" color={dim} size={20} />
                <TextInput
                  style={[
                    ui.field,
                    {
                      flex: 1,
                      minWidth: 0,
                      borderWidth: 0,
                      paddingHorizontal: 2,
                      backgroundColor: 'transparent',
                    },
                  ]}
                  placeholderTextColor={dim}
                  placeholder={tr('جست‌وجوی ابزار')}
                  accessibilityLabel={tr('جست‌وجوی ابزار')}
                  value={query}
                  onChangeText={filter}
                />
                {!!query && (
                  <Pressable
                    accessibilityLabel={tr('پاک کردن جست‌وجو')}
                    accessibilityRole="button"
                    hitSlop={9}
                    onPress={() => filter('')}
                  >
                    <Icon name="close" color={dim} size={18} />
                  </Pressable>
                )}
              </View>
              <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>
                {(['all', 'ask', 'auto', 'off'] as const).map((key) => {
                  if (key !== 'all' && !counts[key] && mode !== key) return null
                  const selected = key === mode
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => selectMode(key)}
                      style={{
                        backgroundColor: selected ? color + '12' : muted,
                        paddingHorizontal: 11,
                        minHeight: 39,
                        borderRadius: 16,
                        justifyContent: 'center',
                      }}
                    >
                      <T bold={selected} style={{ color: selected ? color : dim, fontSize: 13 }}>
                        {key === 'all' ? tr('همه') : permissions[key].label + ' ' + fa(counts[key])}
                      </T>
                    </Pressable>
                  )
                })}
              </View>
            </>
          )}
          {tools.map((t) => (
            <ToolRow
              tool={t}
              key={t.name}
              disabled={busy}
              open={() => {
                note('')
                fail('')
                pick(t.name)
              }}
            />
          ))}
          {!tools.length && <T style={ui.hint}>{tr('ابزاری با این مشخصات پیدا نشد.')}</T>}
        </View>
      )}
    </Pane>
  )
}
