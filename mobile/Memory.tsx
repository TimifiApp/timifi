import React, { useContext, useEffect, useState, useRef } from 'react'
import { View, TextInput, Switch, Pressable, ScrollView } from 'react-native'
import { Accent } from './identity'
import { isFa, uiAlign, uiRow } from './locale.ts'
import { api, NetworkError } from './net'
import { Pane, Surface } from './SettingsUI'
import { Btn, T, Icon } from './kit'
import { useTheme } from './theme'

const t = (fa: string, en: string) => (isFa ? fa : en)
const groups = {
  about: t('دربارهٔ من', 'About me'),
  preference: t('ترجیحات', 'Preferences'),
  tool: t('ابزارها', 'Tools'),
  person: t('آدم‌ها', 'People'),
  interest: t('علاقه‌ها', 'Interests'),
}
type Group = keyof typeof groups
type Fact = { id: string; category: Group; text: string; manual: boolean }
type Book = { items: Fact[]; enabled: boolean; revision: number }
export function Memory({
  token,
  back,
  logout,
}: {
  token: string
  back?: () => void
  logout: () => void
}) {
  const { ink, dim, muted, edge, red } = useTheme()
  const accent = useContext(Accent)
  const [book, setBook] = useState<Book>()
  const [busy, load] = useState(false)
  const [error, fail] = useState('')
  const [draft, edit] = useState<Fact>()
  const [removing, remove] = useState('')
  const [query, search] = useState('')
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const pending = useRef(false)
  async function request(change?: object) {
    if (pending.current) return
    pending.current = true
    load(true)
    fail('')
    try {
      const next = await api<Book>(
        'memory',
        token,
        change ? { ...change, revision: book?.revision } : undefined,
      )
      setBook(next)
      edit(undefined)
      remove('')
      if (change) search('')
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) logout()
      else if (e instanceof NetworkError && e.status === 409) {
        fail(
          t(
            'فهرست رو بررسی کن. ممکنه تغییر کرده باشه، پر باشه یا این مورد تکراری باشه.',
            'Check for changes, duplicate entries or a full list.',
          ),
        )
        try {
          setBook(await api<Book>('memory', token))
          edit(undefined)
          remove('')
        } catch {}
      } else
        fail(
          e instanceof NetworkError && e.status === 400
            ? t(
                'یک نکتهٔ کوتاه بنویس. رمز و کد ورود ذخیره نمی‌شن.',
                'Use a short fact without passwords or codes.',
              )
            : t('حافظه در دسترس نیست. دوباره امتحان کن.', 'Memory unavailable. Try again.'),
        )
    } finally {
      pending.current = false
      load(false)
    }
  }
  useEffect(() => {
    void request()
  }, [token])
  function start(fact: Fact) {
    edit(fact)
    fail('')
    remove('')
    scrollRef.current?.scrollTo({ y: 0, animated: false })
  }
  const items =
    book?.items.filter((x) =>
      (x.text + ' ' + groups[x.category]).toLowerCase().includes(query.trim().toLowerCase()),
    ) || []
  const row = { flexDirection: uiRow as typeof uiRow, alignItems: 'center' as const, gap: 6 }
  const field = {
    borderRadius: 15,
    backgroundColor: muted,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 15,
    color: ink,
    textAlign: uiAlign as typeof uiAlign,
  }
  const hint = { color: dim, fontSize: 12, lineHeight: 20 }
  const title = t('حافظه', 'Memory')
  const add = t('افزودن یادداشت', 'Add a memory')
  const del = t('حذف یادداشت', 'Delete memory')
  const change = t('ویرایش یادداشت', 'Edit memory')
  const save = t('ذخیره یادداشت', 'Save memory')
  const cancel = t('لغو', 'Cancel')
  return (
    <Pane title={title} back={back} scrollRef={scrollRef} error={error} busy={busy}>
      {!book ? (
        <View>
          {!!error && (
            <Btn icon="retry" label={t('تلاش دوباره', 'Retry')} go={() => void request()} />
          )}
        </View>
      ) : (
        <>
          <View style={row}>
            <View style={{ flex: 1, gap: 3 }}>
              <T bold>{t('به خاطر سپردن', 'Remember across chats')}</T>
              <T style={hint}>
                {book.enabled
                  ? t(
                      'نکته‌های ماندگار رو از حرف‌هات یاد می‌گیرم و در گفتگوهای بعدی استفاده می‌کنم.',
                      'I’ll remember useful facts you share and use them in future chats.',
                    )
                  : t(
                      'یادداشت‌ها می‌مونن. تا وقتی خاموشه چیزی یاد نمی‌گیرم یا استفاده نمی‌کنم.',
                      'Saved facts stay here. Learning and recall are paused.',
                    )}
              </T>
            </View>
            <Switch
              value={book.enabled}
              accessibilityLabel={t('به خاطر سپردن', 'Remember across chats')}
              disabled={busy || !!draft}
              trackColor={{ true: accent, false: edge }}
              onValueChange={(enabled) => void request({ op: 'toggle', enabled })}
            />
          </View>
          {draft ? (
            <Surface>
              <View style={{ padding: 13, gap: 10 }}>
                <View style={row}>
                  <T bold style={{ flex: 1 }}>
                    {draft.id ? change : add}
                  </T>
                  <Btn round label={cancel} icon="close" go={() => edit(undefined)} />
                </View>
                <TextInput
                  autoFocus
                  placeholderTextColor={dim}
                  accessibilityLabel={t('متن یادداشت', 'Memory text')}
                  placeholder={t('یک نکته دربارهٔ خودت بنویس…', 'One thing to remember…')}
                  value={draft.text}
                  maxLength={200}
                  onChangeText={(text) => edit({ ...draft, text })}
                  style={field}
                />
                <View style={{ ...row, flexWrap: 'wrap' }}>
                  {(Object.keys(groups) as Group[]).map((k) => (
                    <Pressable
                      key={k}
                      accessibilityRole="button"
                      accessibilityState={{ selected: k === draft.category }}
                      onPress={() => edit({ ...draft, category: k })}
                      style={{
                        paddingVertical: 8,
                        paddingHorizontal: 10,
                        borderRadius: 15,
                        backgroundColor: k === draft.category ? accent + '25' : muted,
                      }}
                    >
                      <T style={{ fontSize: 12, color: k === draft.category ? accent : dim }}>
                        {groups[k]}
                      </T>
                    </Pressable>
                  ))}
                </View>
                <View style={row}>
                  <T style={{ ...hint, flex: 1 }}>
                    {t(
                      'رمز، کد و اطلاعات محرمانه وارد نکن.',
                      'Leave out passwords, codes and secrets.',
                    )}
                  </T>
                  <Btn
                    round
                    primary
                    icon="check"
                    label={save}
                    disabled={busy || !draft.text.trim()}
                    go={() =>
                      void request({
                        op: 'save',
                        id: draft.id || undefined,
                        item: { category: draft.category, text: draft.text },
                      })
                    }
                  />
                </View>
              </View>
            </Surface>
          ) : (
            <View style={row}>
              <T bold style={{ flex: 1 }}>
                {t('یادداشت‌ها', 'Saved facts')}{' '}
                <T style={hint}>
                  {book.items.length.toLocaleString(isFa ? 'fa' : 'en')} / {isFa ? '۶۰' : '60'}
                </T>
              </T>
              <Btn
                round
                primary
                label={add}
                icon="plus"
                disabled={busy || book.items.length >= 60}
                go={() => start({ id: '', text: '', category: 'about', manual: true })}
              />
            </View>
          )}
          {book.items.length > 5 && !draft && (
            <TextInput
              value={query}
              onChangeText={search}
              placeholderTextColor={dim}
              placeholder={t('جست‌وجو در حافظه', 'Search memories')}
              style={field}
            />
          )}
          {!items.length && !draft && (
            <View style={{ padding: 22, gap: 9, alignItems: 'center' }}>
              <Icon name="memory" size={24} color={accent} />
              <T style={{ ...hint, textAlign: 'center' }}>
                {query
                  ? t('چیزی پیدا نشد.', 'No results.')
                  : t(
                      'هنوز یادداشتی نداری. می‌تونی توی گفتگو بگی چی یادم بمونه.',
                      'Nothing saved yet. Tell me what to remember in chat.',
                    )}
              </T>
            </View>
          )}
          {items
            .filter((x) => x.id !== draft?.id)
            .map((x) => (
              <Surface key={x.id}>
                <View style={{ padding: 13, gap: 7 }}>
                  <View style={row}>
                    <T style={{ fontSize: 12, color: accent }}>{groups[x.category]}</T>
                    <T style={{ ...hint, flex: 1 }}>
                      {x.manual ? t('· خودت', '· You') : t('· از گفتگو', '· From chat')}
                    </T>
                    {removing === x.id ? (
                      <>
                        <Btn label={cancel} disabled={busy} go={() => remove('')} />
                        <Btn
                          label={t('حذف', 'Delete')}
                          color={red}
                          disabled={busy}
                          go={() => void request({ op: 'delete', id: x.id })}
                        />
                      </>
                    ) : (
                      <>
                        <Btn
                          round
                          icon="pencil"
                          label={change}
                          disabled={busy || !!draft}
                          go={() => start(x)}
                        />
                        <Btn
                          round
                          icon="trash"
                          label={del}
                          color={dim}
                          disabled={busy || !!draft}
                          go={() => remove(x.id)}
                        />
                      </>
                    )}
                  </View>
                  <T style={{ lineHeight: 24 }} selectable>
                    {x.text}
                  </T>
                </View>
              </Surface>
            ))}
        </>
      )}
    </Pane>
  )
}
