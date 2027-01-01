import { useTheme } from './theme'
import { tr } from './locale.ts'
import React, { useContext, useState } from 'react'
import { View, Pressable } from 'react-native'
import { Accent } from './identity'
import type { Activity } from './activity'
import { T, Icon, Sheet, shadow } from './kit'
import { fa } from './net'
import { WorkingMark } from './WorkingMark'

const labels = {
  review: tr('منتظر تأیید تو'),
  result: tr('نتیجهٔ جدید'),
  live: tr('در حال انجام'),
  watch: tr('در حال پیگیری'),
}
const icons = { review: 'shield', result: 'bell', live: 'clock', watch: 'clock' }
export function ActivityList({
  items,
  compact,
  open,
}: {
  items: Activity[]
  compact: boolean
  open: (item: Activity) => void
}) {
  const theme = useTheme()
  const { amber, ok, s, edge, dim } = theme
  const color = useContext(Accent)
  const [all, show] = useState(false)
  if (!items.length) return null
  const limit = compact ? 1 : 2
  const row = (a: Activity, index: number) => {
    const tone = a.kind === 'review' ? amber : a.kind === 'result' ? ok : color
    const status = [
      a.service,
      labels[a.kind],
      a.count > 1 ? fa(a.count - 1) + tr(' مورد دیگر') : '',
    ]
      .filter(Boolean)
      .join(' · ')
    const title = a.title.replace(/[#*_`\s]+/g, ' ').trim()
    return (
      <Pressable
        key={a.room}
        accessibilityRole="button"
        accessibilityLabel={title + '، ' + status}
        onPress={() => {
          show(false)
          open(a)
        }}
        style={({ pressed }) => [
          s.row,
          {
            paddingVertical: 10,
            paddingHorizontal: 14,
            gap: 11,
            borderTopWidth: index ? 1 : 0,
            borderColor: edge,
            opacity: pressed ? 0.6 : 1,
          },
        ]}
      >
        <View
          style={{
            backgroundColor: tone + '10',
            width: 36,
            height: 36,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 13,
          }}
        >
          {a.kind === 'live' ? (
            <WorkingMark size={21} />
          ) : (
            <Icon name={icons[a.kind]} size={16} color={tone} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold numberOfLines={1} style={{ fontSize: 14, lineHeight: 23 }}>
            {title}
          </T>
          <T numberOfLines={1} style={{ fontSize: 12, color: tone, lineHeight: 21 }}>
            {status}
          </T>
        </View>
        <Icon name="next" color={dim} size={15} />
      </Pressable>
    )
  }
  return (
    <View style={{ width: '100%', maxWidth: 480, gap: 6, marginTop: compact ? 9 : 21 }}>
      <View style={[s.row, { paddingHorizontal: 5 }]}>
        <T bold style={{ color: dim, fontSize: 13, flex: 1 }}>
          {tr('گفتگوهای در جریان')}
        </T>
        {items.length > limit && (
          <Pressable
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={tr('همهٔ گفتگوهای در جریان')}
            onPress={() => show(true)}
            style={s.row}
          >
            <T bold style={{ fontSize: 13, color }}>
              {tr('همه (')}
              {fa(items.length)})
            </T>
            <Icon name="next" color={color} size={13} />
          </Pressable>
        )}
      </View>
      <View
        style={[
          shadow,
          { borderRadius: 20, borderWidth: 1, borderColor: edge, backgroundColor: theme.surface },
        ]}
      >
        {items.slice(0, limit).map(row)}
      </View>
      {all && (
        <Sheet title={tr('گفتگوهای در جریان')} close={() => show(false)}>
          {items.map(row)}
        </Sheet>
      )}
    </View>
  )
}
