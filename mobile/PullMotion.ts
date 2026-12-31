import { useRef, useEffect, useState, useMemo } from 'react'
import { PanResponder, Animated, AccessibilityInfo, Platform } from 'react-native'
import { completes, horizontal } from './motion'
const web = Platform.OS === 'web'
export function useReduced() {
  const [reduced, change] = useState(false)
  useEffect(() => {
    if (web) {
      const pref = window.matchMedia('(prefers-reduced-motion: reduce)')
      const sync = () => change(pref.matches)
      sync()
      pref.addEventListener?.('change', sync)
      return () => pref.removeEventListener?.('change', sync)
    }
    void AccessibilityInfo.isReduceMotionEnabled().then(change)
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', change)
    return () => sub.remove()
  }, [])
  return reduced
}

// Attach to the header only. The scroll view, graphs and native text selection
// retain the rest of the surface. A cancelled gesture always springs home.
export function usePull(action: (() => void) | undefined, direction: 'down' | 'left' | 'right') {
  const reduced = useReduced()
  const distance = useRef(new Animated.Value(0)).current
  const latest = useRef({ action, reduced })
  latest.current = { action, reduced }
  const vertical = direction === 'down'
  const sign = direction === 'left' ? -1 : 1
  const pan = useMemo(() => {
    const reset = () => {
      if (latest.current.reduced) distance.setValue(0)
      else
        Animated.spring(distance, {
          toValue: 0,
          mass: 0.75,
          stiffness: 360,
          damping: 30,
          useNativeDriver: !web,
        }).start()
    }
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        !!latest.current.action &&
        g.numberActiveTouches === 1 &&
        (vertical ? g.dy > 0 && horizontal(g.dy, g.dx) : g.dx * sign > 0 && horizontal(g.dx, g.dy)),
      onPanResponderGrant: () => distance.stopAnimation(),
      onPanResponderMove: (_, g) => {
        const pull = Math.max(0, vertical ? g.dy : g.dx * sign)
        if (!latest.current.reduced)
          distance.setValue(sign * (pull <= 84 ? pull : 84 + Math.sqrt(pull - 84) * 3))
      },
      onPanResponderRelease: (_, g) => {
        if (
          g.numberActiveTouches === 0 &&
          completes(vertical ? g.dy : g.dx * sign, vertical ? g.vy : g.vx * sign, 72)
        ) {
          distance.setValue(0)
          latest.current.action?.()
        } else reset()
      },
      onPanResponderTerminate: reset,
    })
  }, [distance, vertical, sign])
  return {
    reduced,
    handlers: action ? pan.panHandlers : {},
    touch: (web && action
      ? { touchAction: vertical ? 'none' : 'pan-y' }
      : {}) as import('react-native').ViewStyle,
    transform: vertical ? [{ translateY: distance }] : [{ translateX: distance }],
  }
}
