import { messageAlign } from './chatRules'
import { useTheme } from './theme'
import React, { useContext } from 'react'
import { View, ScrollView, Platform, type TextStyle } from 'react-native'
import { T } from './kit'
import { Accent } from './identity'

// The scroll content fills the viewport and can still grow wider on small screens.
// Give every row the same column basis, including cells with very long content.
export function DataTable({
  rows,
  labels,
  rtl = true,
  size = 14,
  compact = false,
}: {
  rows: React.ReactNode[][]
  labels?: string[][]
  rtl?: boolean
  size?: number
  compact?: boolean
}) {
  const theme = useTheme()
  const { edge } = theme
  const color = useContext(Accent)
  const columns = rows[0]?.length || 0
  if (!columns) return null
  const widths = rows[0].map((_, x) => {
    let units = 5.5
    for (let i = 0; i < rows.length; i++) {
      const label = labels?.[i]?.[x] ?? String(rows[i][x] ?? '')
      const longest = label.split(/\s+/).reduce((n, v) => Math.max(n, v.length), 0)
      units = Math.max(units, longest, Math.min(9, label.length * 0.67))
    }
    return Math.ceil(14 + size * 0.57 * Math.min(units, 17))
  })
  const minWidth = widths.reduce((a, b) => a + b, 0)
  const text: TextStyle = {
    flexGrow: 1,
    minWidth: 0,
    paddingHorizontal: columns >= 4 ? 4 : 7,
    paddingVertical: compact ? 8 : 10,
    textAlign: rtl ? 'right' : 'left',
    writingDirection: rtl ? 'rtl' : 'ltr',
    direction: rtl ? 'rtl' : 'ltr',
    fontSize: size,
    lineHeight: Math.round(size * 1.75),
    ...(Platform.OS === 'web' ? { overflowWrap: 'anywhere' as const } : {}),
  }
  return (
    <ScrollView
      testID={compact ? 'card-table' : 'message-table'}
      horizontal
      nestedScrollEnabled
      style={{
        width: '100%',
        flexGrow: 0,
        borderWidth: 1,
        borderRadius: 12,
        borderColor: edge,
        direction: rtl ? 'rtl' : 'ltr',
      }}
      contentContainerStyle={{ flexGrow: 1 }}
    >
      <View style={{ direction: 'ltr', minWidth, flexGrow: 1, flexBasis: 0 }}>
        {rows.map((row, y) => (
          <View
            key={y}
            testID="table-row"
            style={{
              alignSelf: 'stretch',
              flexDirection: rtl ? 'row-reverse' : 'row',
              backgroundColor: y === 0 ? color + '0F' : y % 2 ? theme.surface : theme.soft,
            }}
          >
            {rows[0].map((_, x) => (
              <T
                key={x}
                selectable
                bold={!y}
                style={[
                  text,
                  messageAlign(labels?.[y]?.[x] ?? String(row[x] ?? ''), rtl),
                  { flexBasis: widths[x] },
                ]}
              >
                {row[x] ?? ''}
              </T>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  )
}
