import React, { useEffect, useState, useRef, useContext } from 'react'
import { ActivityIndicator, Pressable, Switch, TextInput, View, Keyboard } from 'react-native'
import { Accent } from './identity'
import { T, Btn, Sheet, s, Icon, dim, edge, ink } from './kit'
import { api, fa, NetworkError, type McpLink, type McpPage, type McpRegistry, type McpTool } from './net'

type Props = {
  token: string
  initial: McpPage
  close: () => void
  logout: () => void
  back?: () => void
}
const ltr = { textAlign: 'left', direction: 'ltr', writingDirection: 'ltr' } as const
const names = { none: 'بدون کلید', bearer: 'Bearer', apiKey: 'X-API-Key' }
const modes = { off: 'خاموش', ask: 'با تأیید', auto: 'خودکار' }
type PickProps<K extends string> = {
  labels: Record<K, string>
  value: K
  change: (next: K) => void
  disabled: boolean
}
function Choice<K extends string>({ labels, value, change, disabled }: PickProps<K>) {
  const color = useContext(Accent)
  return (
    <View style={[s.row, { padding: 4, borderRadius: 14, backgroundColor: '#F4F4F8', gap: 3 }]}>
      {(Object.keys(labels) as K[]).map((key) => (
        <Pressable
          key={key}
          disabled={disabled}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === key }}
          onPress={() => key !== value && change(key)}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 40,
            padding: 3,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 11,
            backgroundColor: value === key ? 'white' : 'transparent',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <T style={{ fontSize: 13, color: value === key ? color : dim }} bold={value === key}>
            {labels[key]}
          </T>
        </Pressable>
      ))}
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
  const color = useContext(Accent)
  const [focused, focus] = useState(false)
  return (
    <View style={{ gap: 6 }}>
      <T bold style={{ fontSize: 14 }}>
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
          s.field,
          { backgroundColor: '#FCFCFE', borderColor: focused ? color : edge },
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
}: {
  original?: McpLink
  initial: McpPage
  busy: boolean
  save: (data: object) => void
}) {
  const [name, setName] = useState(initial.name || original?.name || '')
  const [url, setUrl] = useState(initial.url || original?.url || '')
  const [auth, select] = useState<McpLink['auth']>(original?.auth || 'none')
  const [secret, write] = useState('')
  const reusable = original && original.url === url.trim() && original.auth === auth
  const key = secret.trim().replace(/^Bearer\s+/i, '')
  const valid = name.trim() && url.trim() && (auth === 'none' || reusable || key)
  return (
    <View style={{ gap: 15 }}>
      <Field
        label="نام اتصال"
        value={name}
        change={setName}
        placeholder="مثلاً تقویم من"
        limit={55}
        disabled={busy}
      />
      <Field
        label="نشانی MCP"
        value={url}
        change={(v) => {
          if (secret) write('')
          setUrl(v)
        }}
        placeholder="https://example.com/mcp"
        limit={600}
        url
        disabled={busy}
      />
      <View style={{ gap: 7 }}>
        <T bold style={{ fontSize: 14 }}>
          روش اتصال
        </T>
        <Choice
          labels={names}
          value={auth}
          change={(v) => {
            select(v)
            write('')
          }}
          disabled={busy}
        />
      </View>
      {auth !== 'none' && (
        <Field
          label={reusable ? 'کلید جدید (اختیاری)' : 'کلید دسترسی'}
          secret
          value={secret}
          change={write}
          placeholder={reusable ? '••••••••' : 'Token'}
          limit={4096}
          disabled={busy}
        />
      )}
      <View style={s.row}>
        <Icon name="shield" color={dim} size={18} />
        <T style={[s.sub, { flex: 1, lineHeight: 23 }]}>
          فقط سرویس مورداعتماد خودت رو وصل کن. کلید روی سرور رمزگذاری می‌شه. ابزارهای جدید برای اجرا
          تأیید می‌خوان.
        </T>
      </View>
      <Btn
        label={busy ? 'در حال شناسایی ابزارها…' : original ? 'بررسی و ذخیره' : 'اتصال و شناسایی ابزارها'}
        icon="plug"
        primary
        disabled={busy || !valid}
        go={() =>
          save({
            action: 'save',
            id: original?.id,
            name: name.trim(),
            url: url.trim(),
            auth,
            secret: auth !== 'none' && key ? key : undefined,
          })
        }
      />
    </View>
  )
}
function ToolRow({
  tool,
  busy,
  save,
}: {
  tool: McpTool
  busy: boolean
  save: (mode: McpTool['mode']) => void
}) {
  const color = useContext(Accent)
  const [expanded, toggle] = useState(false)
  const [trust, ask] = useState(false)
  return (
    <View style={{ borderWidth: 1, borderColor: edge, borderRadius: 16, padding: 12, gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={s.row}
        onPress={() => {
          toggle(!expanded)
          ask(false)
        }}
      >
        <Icon name={expanded ? 'minus' : 'plus'} size={18} />
        <T style={{ fontSize: 12, color: tool.mode === 'off' ? dim : color }}>{modes[tool.mode]}</T>
        <T
          selectable={false}
          bold
          numberOfLines={expanded ? undefined : 1}
          style={[ltr, { fontSize: 14, flex: 1 }]}
        >
          {tool.name}
        </T>
      </Pressable>
      {expanded && (
        <>
          {!!tool.description && (
            <T selectable style={[s.sub, { lineHeight: 22 }, !/[آ-ی]/.test(tool.description) && ltr]}>
              {tool.description}
            </T>
          )}
          <Choice<McpTool['mode']>
            value={tool.mode}
            labels={tool.readOnly ? modes : ({ ask: modes.ask, off: modes.off } as typeof modes)}
            disabled={busy}
            change={(mode) => {
              ask(mode === 'auto')
              if (mode !== 'auto') save(mode)
            }}
          />
          {trust && (
            <View style={{ gap: 9 }}>
              <T style={[s.sub, { lineHeight: 22 }]}>
                سرویس این ابزار رو فقط‌خواندنی معرفی کرده. با اجرای خودکار، دستیار می‌تونه ورودی رو بدون
                تأیید به همین ابزار بفرسته و نتیجه رو برای پاسخ‌گویی بخونه.
              </T>
              <View style={s.row}>
                <Btn
                  label="اعتماد و فعال‌سازی"
                  primary
                  disabled={busy}
                  style={{ flex: 1 }}
                  go={() => {
                    ask(false)
                    save('auto')
                  }}
                />
                <Btn label="لغو" disabled={busy} go={() => ask(false)} />
              </View>
            </View>
          )}
        </>
      )}
    </View>
  )
}

export function Connections({ token, initial, close, logout, back }: Props) {
  const color = useContext(Accent)
  const [page, go] = useState(initial)
  const [data, set] = useState<McpRegistry>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [notice, note] = useState('')
  const [query, filter] = useState('')
  const [remove, confirm] = useState(false)
  const lock = useRef(false)
  const active = useRef(true)
  const link = data?.links.find((l) => l.id === page.id)
  function move(dest: McpPage) {
    go(dest)
    fail('')
    note('')
    filter('')
    confirm(false)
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
        note('اتصال ذخیره شد.')
      } else if (action === 'remove') {
        move({ page: 'list' })
        note('اتصال حذف شد.')
      } else if (action === 'refresh') note('فهرست ابزارها به‌روز شد.')
      else if (action === 'mode') note('مجوز ابزار ذخیره شد.')
      else if (action) confirm(false)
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
      fail(e instanceof NetworkError ? e.message : 'اتصال برقرار نشد.')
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
  const list = page.page === 'list'
  const editing = page.page === 'edit' || page.page === 'new'
  const title = list
    ? 'اتصال‌های MCP'
    : page.page === 'new'
      ? 'افزودن اتصال'
      : editing
        ? 'ویرایش اتصال'
        : 'مدیریت اتصال'
  const tools =
    link?.tools.filter((t) =>
      (t.name + ' ' + t.description).toLowerCase().includes(query.trim().toLowerCase()),
    ) || []
  const edit = (action: string) => void load({ action, id: link?.id })
  return (
    <Sheet title={title} close={close}>
      {(!list || back) && (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={[s.row, { minHeight: 36, alignSelf: 'flex-end' }]}
          onPress={() =>
            list
              ? back?.()
              : move({
                  page: page.page === 'edit' ? 'detail' : 'list',
                  id: page.page === 'edit' ? page.id : undefined,
                })
          }
        >
          <Icon name="back" size={17} />
          <T style={{ fontSize: 13, color }}>
            {list ? 'تنظیمات' : page.page === 'edit' ? 'جزئیات' : 'همهٔ اتصال‌ها'}
          </T>
        </Pressable>
      )}
      {busy && <ActivityIndicator color={color} />}
      {!!notice && (
        <T accessibilityLiveRegion="polite" style={[s.sub, { color }]}>
          {notice}
        </T>
      )}
      {!!error && (
        <T accessibilityLiveRegion="polite" style={{ fontSize: 14, lineHeight: 24, color: '#A72C4A' }}>
          {error}
        </T>
      )}
      {!data && !busy && <Btn icon="retry" label="تلاش دوباره" go={() => void load()} />}
      {data && list && (
        <>
          {!data.links.length && (
            <View style={{ alignItems: 'center', paddingVertical: 24, gap: 12 }}>
              <View style={{ padding: 16, borderRadius: 25, backgroundColor: color + '10' }}>
                <Icon name="plug" size={34} />
              </View>
              <T bold style={{ fontSize: 18 }}>
                ابزارهای خودت رو وصل کن
              </T>
              <T style={[s.sub, { textAlign: 'center', lineHeight: 23 }]}>
                دستیار ابزارهای هر سرویس رو می‌شناسه و روی سرور اجرا می‌کنه.
              </T>
            </View>
          )}
          {data.links.map((l) => (
            <Pressable
              key={l.id}
              accessibilityRole="button"
              disabled={busy}
              onPress={() => move({ page: 'detail', id: l.id })}
              style={({ pressed }) => [
                s.row,
                {
                  padding: 12,
                  borderWidth: 1,
                  borderColor: edge,
                  borderRadius: 17,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <View
                style={{
                  padding: 11,
                  borderRadius: 15,
                  backgroundColor: (l.enabled ? color : dim) + '10',
                }}
              >
                <Icon name="plug" color={l.enabled ? color : dim} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <T bold numberOfLines={1}>
                  {l.name}
                </T>
                <T numberOfLines={1} style={s.sub}>
                  {l.enabled ? 'فعال' : 'غیرفعال'} · {fa(l.tools.length)} ابزار
                </T>
              </View>
              <Icon name="next" size={19} color={dim} />
            </Pressable>
          ))}
          <Btn
            label="افزودن اتصال"
            icon="plus"
            primary
            disabled={busy}
            go={() => move({ page: 'new' })}
          />
        </>
      )}
      {data && page.id && !link && <T>این اتصال دیگر موجود نیست.</T>}
      {data && editing && (!page.id || link) && (
        <Editor
          key={page.id || 'new'}
          original={link}
          initial={page}
          save={(b) => void load(b)}
          busy={busy}
        />
      )}
      {data && !list && !editing && link && (
        <>
          <View style={[s.row, { gap: 10 }]}>
            <Icon name="plug" />
            <T bold style={{ flex: 1, fontSize: 18 }}>
              {link.name}
            </T>
            <T style={s.sub}>{link.enabled ? 'فعال' : 'غیرفعال'}</T>
            <Switch
              accessibilityLabel="فعال بودن اتصال"
              disabled={busy}
              value={link.enabled}
              onValueChange={(v) => edit(v ? 'enable' : 'disable')}
              trackColor={{ true: color, false: edge }}
              thumbColor="white"
            />
          </View>
          <T selectable style={[ltr, { fontSize: 14, color: dim }]}>
            {link.url}
          </T>
          <View style={s.row}>
            <Btn
              label="به‌روزرسانی"
              icon="retry"
              style={{ flex: 1 }}
              disabled={busy}
              go={() => edit('refresh')}
            />
            <Btn
              label="ویرایش"
              icon="edit"
              disabled={busy}
              go={() => move({ page: 'edit', id: link.id })}
            />
            <Btn
              round
              label="حذف اتصال"
              color="#B12B47"
              icon="trash"
              disabled={busy}
              go={() => confirm(!remove)}
            />
          </View>
          {remove && (
            <View style={{ gap: 12, backgroundColor: '#FFF1F3', padding: 12, borderRadius: 15 }}>
              <T>اتصال «{link.name}» و کلید ذخیره‌شده‌اش حذف بشه؟</T>
              <View style={s.row}>
                <Btn
                  label="حذف اتصال"
                  icon="trash"
                  color="#B12B47"
                  go={() => edit('remove')}
                  disabled={busy}
                />
                <Btn label="لغو" go={() => confirm(false)} />
              </View>
            </View>
          )}
          <View style={[s.row, { marginTop: 10 }]}>
            <T bold style={{ flex: 1 }}>
              ابزارها · {fa(link.tools.length)}
            </T>
            <T style={s.sub}>{names[link.auth]}</T>
          </View>
          {link.tools.length > 6 && (
            <TextInput
              style={[s.field, { backgroundColor: '#FAFAFC' }]}
              value={query}
              onChangeText={filter}
              placeholder="جست‌وجوی ابزار"
              accessibilityLabel="جست‌وجوی ابزار"
              placeholderTextColor={dim}
            />
          )}
          {!tools.length && (
            <T style={s.sub}>{query ? 'ابزاری پیدا نشد.' : 'سرویس فعلاً ابزاری معرفی نکرده.'}</T>
          )}
          {tools.map((tool) => (
            <ToolRow
              key={tool.name}
              tool={tool}
              busy={busy}
              save={(mode) => void load({ action: 'mode', id: link.id, tool: tool.name, mode })}
            />
          ))}
        </>
      )}
    </Sheet>
  )
}
