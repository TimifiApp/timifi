import React from 'react'
import { StyleSheet, View } from 'react-native'
import { useTheme } from './theme'

// One matte surface inside the touch target, with no shadow or nested outlines.
export function ControlSurface({
  radius,
  focusColor,
  inset = 0,
}: {
  radius: number
  focusColor?: string
  inset?: number
}) {
  const theme = useTheme()
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          margin: inset,
          borderRadius: radius,
          backgroundColor: theme.control,
          borderWidth: 1,
          borderColor: focusColor ? focusColor + '88' : theme.controlEdge,
        },
      ]}
    />
  )
}
