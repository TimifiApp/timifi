import React, { useContext, useEffect, useState } from 'react'
import { AppState, View } from 'react-native'
import { chooseAssistant } from './assist'
import { phone } from './phone'
import { Accent, Brand } from './identity'
import { Btn, Icon, Notice, Sheet, T, dim, edge, ink, s } from './kit'
import { fa } from './net'

// The system screen has other words on other phones, so the person sees what to look for first.
function Line({ text, brand, on }: { text: string; brand?: boolean; on?: boolean }) {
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
          backgroundColor: on ? color + '12' : 'white',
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
          borderColor: on ? color : '#C9C9D4',
        }}
      />
    </View>
  )
}
function Step({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) {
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
const frame = { borderWidth: 1, borderColor: edge, borderRadius: 14, padding: 4, gap: 2 }
export function AssistGuide({ close }: { close: () => void }) {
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
    <Sheet title="دستیار گوشی" close={close}>
      {chosen ? (
        <>
          <Notice tone="ok" text="تیمیفی دستیار این گوشی است." />
          <T style={{ fontSize: 14, lineHeight: 26 }}>
            از گوشهٔ پایین صفحه به سمت وسط بکش، یا دکمهٔ پاور یا خانه را نگه دار. تیمیفی روی همان صفحه باز
            می‌شود و گوش می‌دهد.
          </T>
          <T style={[s.sub, { lineHeight: 23 }]}>
            اگر دکمهٔ پاور چیز دیگری باز می‌کند، در تنظیمات گوشی «دکمهٔ پاور» را جست‌وجو کن و آن را روی
            دستیار بگذار.
          </T>
          <Btn
            label="تغییر دستیار گوشی"
            icon="phone"
            style={{ alignSelf: 'flex-end' }}
            go={() => void chooseAssistant().then((ok) => miss(!ok))}
          />
        </>
      ) : (
        <>
          <Step n={1} title="دکمهٔ پایین را بزن. در صفحهٔ گوشی، گزینهٔ دستیار پیش‌فرض را باز کن.">
            <View style={frame}>
              <View style={[s.row, { paddingHorizontal: 11, paddingVertical: 8 }]}>
                <View style={{ flex: 1 }}>
                  <T bold style={{ fontSize: 13 }}>
                    برنامهٔ دستیار دیجیتال پیش‌فرض
                  </T>
                  <T style={{ fontSize: 12, color: dim }}>Default digital assistant app</T>
                </View>
                <Icon name="next" size={16} color={color} />
              </View>
            </View>
          </Step>
          <Step n={2} title="از فهرست، تیمیفی را انتخاب کن.">
            <View style={frame}>
              <Line text="Google" />
              <Line text="تیمیفی" brand on />
            </View>
          </Step>
          <Step n={3} title="پیام گوشی را تأیید کن و با دکمهٔ برگشت به اینجا بیا." />
          <Btn
            primary
            icon="phone"
            label="باز کردن تنظیمات گوشی"
            style={{ alignSelf: 'flex-end' }}
            go={() => void chooseAssistant().then((ok) => miss(!ok))}
          />
        </>
      )}
      {missing && (
        <Notice text="این صفحه خودش باز نشد. در تنظیمات گوشی، «دستیار» یا «assistant» را جست‌وجو کن." />
      )}
    </Sheet>
  )
}
