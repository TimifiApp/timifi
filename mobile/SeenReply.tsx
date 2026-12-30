import React, { useEffect, useRef } from 'react'
import { AppState, Platform, View } from 'react-native'
import type { ScrollView } from 'react-native'
import { api, type Job } from './net'

type Bounds = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void }
// Only the visible reply counts. History fetches, background polling, a sheet
// over the chat and a scroll position above the reply never consume it.
export function SeenReply({
  job,
  active,
  watch,
  token,
  log,
  seen,
  children,
}: {
  job: Job
  active: boolean
  watch: boolean
  token: string
  log: React.RefObject<React.ComponentRef<typeof ScrollView> | null>
  seen: (job: Job) => void
  children: React.ReactNode
}) {
  const node = useRef<React.ComponentRef<typeof View>>(null)
  const latest = useRef(seen)
  latest.current = seen
  useEffect(() => {
    if (!active || (!job.unreadAt && !watch)) return
    let disposed = false,
      visibleSince = 0,
      writing = false,
      done = false
    const web = Platform.OS === 'web'
    function foreground() {
      return (
        !disposed &&
        AppState.currentState === 'active' &&
        (!web || (document.visibilityState === 'visible' && document.hasFocus()))
      )
    }
    async function submit() {
      if (writing || done || !foreground()) return
      writing = true
      try {
        if (watch) await api('watches', token, { id: job.id, action: 'seen' })
        else await api('jobs/' + job.id + '/seen', token, { unreadAt: job.unreadAt })
        done = true
        if (!disposed) latest.current(job)
      } catch {
        visibleSince = Date.now() + 3500
      } finally {
        writing = false
      }
    }
    function visible(y: number, h: number, top: number, height: number) {
      const pixels = Math.min(y + h, top + height) - Math.max(y, top)
      if (!foreground() || h <= 0 || pixels < Math.min(64, h * 0.65)) {
        visibleSince = 0
        return
      }
      if (!visibleSince) visibleSince = Date.now()
      if (Date.now() - visibleSince >= 540) void submit()
    }
    function check() {
      if (done || writing || !foreground()) {
        visibleSince = 0
        return
      }
      const target = node.current
      const viewport = log.current?.getNativeScrollRef() as unknown as (Bounds & HTMLElement) | null
      if (!target || !viewport) return
      if (web) {
        const a = (target as unknown as HTMLElement).getBoundingClientRect(),
          b = viewport.getBoundingClientRect()
        const top = Math.max(0, b.top)
        visible(a.top, a.height, top, Math.min(window.innerHeight, b.bottom) - top)
      } else
        viewport.measureInWindow((_x, top, _w, height) =>
          target.measureInWindow((_l, y, _r, h) => visible(y, h, top, height)),
        )
    }
    check()
    const timer = setInterval(check, 300)
    return () => {
      disposed = true
      clearInterval(timer)
    }
  }, [job.id, job.unreadAt, active, watch, token, log])
  return (
    <View ref={node} collapsable={false} style={{ gap: 8 }}>
      {children}
    </View>
  )
}
