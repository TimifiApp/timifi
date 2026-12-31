import { useTheme } from './theme'
import { isFa, tr, uiEnd } from './locale.ts'
import React, { useContext, useEffect, useState } from 'react'
import { AppState, View } from 'react-native'
import { chooseAssistant } from './assist'
import { phone } from './phone'
import { Accent, Brand } from './identity'
import { Btn, Icon, Notice, Sheet, T } from './kit'
import { fa } from './net'

// The system screen has other words on other phones, so the person sees what to look for first.
function Line({ text, brand, on }: { text: string; brand?: boolean; on?: boolean }) {
  const theme = useTheme()
  const { dim, edge, ink, s } = theme
  const color = useContext(Accent)
  return (
    <View
      style={[
        s.row,
        {
          gap: 8,
          paddingHorizontal: 11,
          paddingVertical: 8,
          borderRadius: 11,
          backgroundColor: on ? color + '12' : theme.surface,
        },
      ]}
    >
      {brand ? (
        <Brand size={18} />
      ) : (
        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: edge }} />
      )}
      <T bold={on} style={{ flex: 1, fontSize: 13, color: on ? ink : dim }}>
        {text}
      </T>
      <View
        style={{
          width: 16,
          height: 16,
          borderRadius: 8,
          borderWidth: on ? 5 : 1.5,
          borderColor: on ? color : theme.hint,
        }}
      />
    </View>
  )
}
function Step({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) {
  const { s } = useTheme()
  const color = useContext(Accent)
  return (
    <View style={[s.row, { alignItems: 'flex-start', gap: 10 }]}>
      <View
        style={{
          width: 25,
          height: 25,
          borderRadius: 13,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: color + '14',
        }}
      >
        <T bold style={{ fontSize: 13, color }}>
          {fa(n)}
        </T>
      </View>
      <View style={{ flex: 1, gap: 7 }}>
        <T style={{ fontSize: 14, lineHeight: 25 }}>{title}</T>
        {children}
      </View>
    </View>
  )
}

export function AssistGuide({ close }: { close: () => void }) {
  const { dim, edge, s } = useTheme()
  const frame = { borderWidth: 1, borderColor: edge, borderRadius: 14, padding: 4, gap: 2 }
  const [chosen, know] = useState(phone.isAssistant),
    [missing, miss] = useState(false)
  useEffect(() => {
    // Comes back from the system screen with or without a choice.
    const app = AppState.addEventListener('change', (a) => {
      if (a === 'active') know(phone.isAssistant())
    })
    return () => app.remove()
  }, [])
  const color = useContext(Accent)
  return (
    <Sheet title={tr('دستیار گوشی')} close={close}>
      {chosen ? (
        <>
          <Notice tone="ok" text={tr('تیمیفی دستیار این گوشی است.')} />
          <T style={{ fontSize: 14, lineHeight: 26 }}>
            {isFa
              ? 'برای باز کردن تیمیفی، از گوشهٔ پایین صفحه به وسط بکش یا دکمهٔ پاور یا خانه را نگه دار. ضبط خودکار را از بخش دستیار اندروید می‌توانی تغییر بدهی.'
              : 'Swipe from a bottom corner or hold Power or Home. You can change automatic recording in Android assistant settings.'}
          </T>
          <T style={[s.sub, { lineHeight: 23 }]}>
            {tr(
              'اگر دکمهٔ پاور چیز دیگری باز می‌کند، در تنظیمات گوشی «دکمهٔ پاور» را جست‌وجو کن و آن را روی\r\n            دستیار بگذار.',
            )}
          </T>
          <Btn
            label={tr('تغییر دستیار گوشی')}
            icon="phone"
            style={{ alignSelf: uiEnd }}
            go={() => void chooseAssistant().then((ok) => miss(!ok))}
          />
        </>
      ) : (
        <>
          <T style={{ fontSize: 15, lineHeight: 25 }}>
            {isFa
              ? 'انتخاب دستیار در تنظیمات اندروید انجام می‌شود.'
              : 'Choose your default assistant in Android settings.'}
          </T>
          <Btn
            primary
            icon="expand"
            label={isFa ? 'باز کردن تنظیمات اندروید' : 'Open Android settings'}
            style={{ alignSelf: 'center', minHeight: 48, paddingHorizontal: 20 }}
            go={() => void chooseAssistant().then((ok) => miss(!ok))}
          />
          <View
            pointerEvents="none"
            style={{
              gap: 11,
              borderWidth: 1,
              borderColor: edge,
              borderStyle: 'dashed',
              borderRadius: 19,
              padding: 13,
            }}
          >
            <View style={s.row}>
              <Icon name="info" size={16} color={dim} />
              <T bold style={s.sub}>
                {isFa ? 'نمونهٔ صفحه‌های اندروید · فقط راهنما' : 'Example screens · preview only'}
              </T>
            </View>
            <Step
              n={1}
              title={
                isFa
                  ? 'در تنظیمات، دستیار پیش‌فرض را باز کن.'
                  : 'In Settings, open Default assistant.'
              }
            >
              <View style={frame}>
                <View style={[s.row, { paddingHorizontal: 11, paddingVertical: 8 }]}>
                  <View style={{ flex: 1 }}>
                    <T bold style={{ fontSize: 13 }}>
                      {tr('برنامهٔ دستیار دیجیتال پیش‌فرض')}
                    </T>
                    <T style={{ fontSize: 12, color: dim }}>Default digital assistant app</T>
                  </View>
                  <Icon name="next" size={16} color={color} />
                </View>
              </View>
            </Step>
            <Step n={2} title={tr('از فهرست، تیمیفی را انتخاب کن.')}>
              <View style={frame}>
                <Line text="Google" />
                <Line text={tr('تیمیفی')} brand on />
              </View>
            </Step>
            <Step n={3} title={tr('پیام گوشی را تأیید کن و با دکمهٔ برگشت به اینجا بیا.')} />
          </View>
        </>
      )}
      {missing && (
        <Notice
          text={tr(
            'این صفحه خودش باز نشد. در تنظیمات گوشی، «دستیار» یا «assistant» را جست‌وجو کن.',
          )}
        />
      )}
    </Sheet>
  )
}
