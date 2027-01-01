import React, { useContext, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native'
import { Accent, Brand } from './identity'

// The companion leans forward and two little effort marks appear, then it rests.
export function WorkingMark({ size = 23 }: { size?: number }) {
  const progress = useRef(new Animated.Value(0)).current
  const color = useContext(Accent)
  const [still, reduce] = useState(true)
  useEffect(() => {
    let mounted = true
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => mounted && reduce(on))
      .catch(() => {})
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce)
    return () => {
      mounted = false
      listener.remove()
    }
  }, [])
  useEffect(() => {
    progress.setValue(0)
    if (still) return
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1800,
        easing: Easing.linear,
        isInteraction: false,
        useNativeDriver: Platform.OS !== 'web',
      }),
    )
    loop.start()
    return () => loop.stop()
  }, [still, progress])
  const inputRange = [0, 0.15, 0.29, 0.43, 0.58, 0.78, 1]
  return (
    <View
      pointerEvents="none"
      testID="assistant-working"
      style={{
        width: size * 1.28,
        height: size * 1.35,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Animated.View
        style={{
          transform: [
            {
              translateY: progress.interpolate({
                inputRange,
                outputRange: [0, 0.06, -0.07, 0.05, -0.04, 0, 0].map((n) => n * size),
              }),
            },
            {
              rotate: progress.interpolate({
                inputRange,
                outputRange: ['0deg', '-9deg', '4deg', '-7deg', '3deg', '0deg', '0deg'],
              }),
            },
          ],
        }}
      >
        <Brand size={size} paused />
      </Animated.View>
      {[0, 1].map((i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            right: i ? 0 : size * 0.15,
            top: i ? size * 0.28 : size * 0.06,
            backgroundColor: color,
            width: size * 0.09,
            height: size * 0.18,
            borderRadius: 6,
            opacity: still
              ? 0.85
              : progress.interpolate({
                  inputRange: [
                    0,
                    0.1 + i * 0.12,
                    0.22 + i * 0.12,
                    0.49 + i * 0.12,
                    0.72 + i * 0.12,
                    1,
                  ],
                  outputRange: [0, 0, 1, 1, 0, 0],
                }),
            transform: [{ rotate: i ? '62deg' : '24deg' }],
          }}
        />
      ))}
    </View>
  )
}
