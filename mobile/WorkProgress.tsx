import { messageAlign } from './chatRules'
import { useTheme } from './theme'
import { tr, uiLocale, uiEnd } from './locale.ts'
import React, { useContext, useState } from 'react'
import { ActivityIndicator, Pressable, View } from 'react-native'
import { T, Icon } from './kit'
import { Accent } from './identity'
import type { Job } from './net'

export function WorkProgress({ job, live, stop }: { job: Job; live: boolean; stop: () => void }) {
  const { dim, ink, s } = useTheme()
  const color = useContext(Accent)
  const [open, setOpen] = useState(false)
  const steps = job.progress || []
  const last = steps.at(-1)
  if (!last && !live) return null
  const count = last?.n || 0
  const visible = open ? steps : live ? steps.slice(-2) : []
  const canStop = live && (job.browsing || job.usingTools || job.answering)
  const active = live && last && !last.result
  const pending =
    job.status === 'sending'
      ? tr('در حال ارسال…')
      : last
        ? tr('در حال بررسی نتیجه…')
        : job.browsing
          ? tr('در حال بررسی سایت…')
          : job.usingTools
            ? tr('در حال بررسی ابزارها…')
            : tr('در حال پاسخ…')
  const toggle = !!last && (!live || steps.length > 2)
  const summary =
    live && !open
      ? (count - visible.length).toLocaleString(uiLocale) + tr(' مرحلهٔ قبل')
      : count.toLocaleString(uiLocale) + tr(' مرحله')
  const spinner = (
    <View style={{ width: 17, alignItems: 'center' }}>
      <ActivityIndicator size="small" color={color} style={{ transform: [{ scale: 0.75 }] }} />
    </View>
  )
  const cancel = canStop && (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        job.browsing
          ? tr('توقف بررسی سایت')
          : job.usingTools
            ? tr('توقف بررسی ابزارها')
            : tr('توقف پاسخ')
      }
      hitSlop={7}
      onPress={stop}
      style={({ pressed }) => ({
        padding: 8,
        borderRadius: 17,
        backgroundColor: color + (pressed ? '25' : '0F'),
      })}
    >
      <Icon name="stop" size={14} color={color} />
    </Pressable>
  )
  return (
    <View style={{ gap: 8 }}>
      {toggle && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={open ? tr('بستن مراحل کار') : tr('نمایش مراحل کار')}
          hitSlop={5}
          onPress={() => setOpen((v) => !v)}
          style={({ pressed }) => [
            s.row,
            { alignSelf: uiEnd, gap: 6, minHeight: 27, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Icon name="history" size={15} color={dim} />
          <T style={{ fontSize: 13, color: dim }}>{summary}</T>
          <Icon name={open ? 'up' : 'down'} size={14} color={dim} />
        </Pressable>
      )}
      {open && count > steps.length && (
        <T style={s.sub}>
          {tr('آخرین ')}
          {steps.length.toLocaleString(uiLocale)} {tr('مرحله')}
        </T>
      )}
      {visible.map((step) => {
        const busy = active && step.n === count
        return (
          <View key={step.n} style={{ gap: 2 }}>
            <View style={[s.row, { gap: 7 }]}>
              {busy ? (
                spinner
              ) : (
                <Icon
                  name={
                    step.kind === 'search'
                      ? 'search'
                      : step.kind === 'browser'
                        ? 'globe'
                        : step.kind === 'watch'
                          ? 'clock'
                          : 'plug'
                  }
                  color={dim}
                  size={16}
                />
              )}
              <T
                accessibilityLiveRegion={busy ? 'polite' : 'none'}
                style={{
                  ...messageAlign(tr(step.label)),
                  color: busy ? color : dim,
                  fontSize: 13,
                  lineHeight: 22,
                  flexShrink: 1,
                }}
              >
                {tr(step.label)}
              </T>
              {busy && cancel}
            </View>
            {!!step.result && (
              <T
                selectable
                style={{
                  fontSize: 14,
                  lineHeight: 24,
                  paddingHorizontal: 23,
                  color: ink,
                  ...messageAlign(tr(step.result)),
                }}
              >
                {tr(step.result)}
              </T>
            )}
          </View>
        )
      })}
      {live && !active && (
        <View style={[s.row, { gap: 7 }]}>
          {spinner}
          <T style={s.sub} accessibilityLiveRegion="polite">
            {pending}
          </T>
          {cancel}
        </View>
      )}
    </View>
  )
}
