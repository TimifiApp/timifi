import { tr, uiDir, uiAlign, uiEnd } from './locale.ts'
import React, { useContext, useState } from 'react'
import { Keyboard, Platform, Pressable, TextInput, View, useWindowDimensions } from 'react-native'
import { T, Btn, Icon, dim, ink, s, Sheet } from './kit'
import { Accent } from './identity'

export function ConversationTitle({
  title,
  editable,
  rename,
}: {
  title: string
  editable: boolean
  rename: (title: string) => Promise<void>
}) {
  const { width } = useWindowDimensions()
  const narrow = width < 590
  const accent = useContext(Accent)
  const [draft, edit] = useState<string | null>(null)
  const [busy, save] = useState(false)
  const [error, fail] = useState(false)
  const close = () => {
    if (!busy) edit(null)
  }
  async function submit() {
    const next = draft?.trim()
    if (!next || busy) return
    save(true)
    try {
      await rename(next)
      edit(null)
    } catch {
      fail(true)
    } finally {
      save(false)
    }
  }
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('ویرایش عنوان گفتگو')}
        disabled={!editable}
        onPress={() => {
          Keyboard.dismiss()
          fail(false)
          edit(title.slice(0, 72))
        }}
        {...(Platform.OS === 'web' ? { title } : {})}
        style={(v) => [
          s.row,
          {
            minHeight: 39,
            alignSelf: uiEnd,
            maxWidth: '100%',
            gap: 7,
            borderRadius: 11,
            paddingHorizontal: 6,
            backgroundColor:
              v.pressed || (v as { hovered?: boolean }).hovered ? accent + '0C' : 'transparent',
          },
        ]}
      >
        <T
          bold
          numberOfLines={narrow ? 2 : 1}
          style={{ flexShrink: 1, fontSize: narrow ? 15 : 16, lineHeight: narrow ? 21 : 26 }}
        >
          {title}
        </T>
        {editable && <Icon name="pencil" size={15} color={dim} />}
      </Pressable>
      {draft !== null && (
        <Sheet centered={!narrow} title={tr('عنوان گفتگو')} close={close}>
          <View style={[s.row, { gap: 8 }]}>
            <TextInput
              autoFocus
              selectTextOnFocus
              maxLength={72}
              value={draft}
              editable={!busy}
              accessibilityLabel={tr('عنوان جدید گفتگو')}
              onChangeText={(text) => {
                edit(text)
                fail(false)
              }}
              placeholder={tr('عنوان گفتگو')}
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
              onKeyPress={(e) => {
                if (e.nativeEvent.key === 'Escape') close()
              }}
              style={{
                flex: 1,
                minWidth: 0,
                ...(Platform.OS === 'web' ? { outlineColor: accent } : {}),
                color: ink,
                fontSize: 16,
                writingDirection: uiDir,
                textAlign: uiAlign,
                paddingHorizontal: 13,
                borderRadius: 14,
                height: 46,
                backgroundColor: '#F6F7FB',
                borderWidth: 1,
                borderColor: accent + '40',
              }}
            />
            <Btn
              round
              primary
              icon="check"
              label={tr('ذخیره عنوان')}
              disabled={!draft.trim() || busy}
              go={() => void submit()}
            />
          </View>
          <T style={[s.sub, error && { color: '#AA3535' }]}>
            {error
              ? tr('ذخیره نشد. دوباره امتحان کن.')
              : tr('بعد از ذخیره، فقط خودت می‌تونی عنوان رو عوض کنی.')}
          </T>
        </Sheet>
      )}
    </View>
  )
}
