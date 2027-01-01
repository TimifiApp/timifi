import { useTheme } from './theme'
import { Accent } from './identity'
import { tr, isFa, uiEnd } from './locale.ts'
import React, { useEffect, useState } from 'react'
import { AppState, Platform, Pressable, View } from 'react-native'
import { away } from './background'
import { Icon, Notice, T } from './kit'
import { api, live, serverNow, storageKey, type Job } from './net'
import { keep } from './keep'

const tipTimes = new Map<string, number>()
async function claimTip(scope: string, token: string) {
  const key = 'delivery-tip.' + scope
  let until = tipTimes.get(key) ?? 0
  try {
    const stored =
      Platform.OS === 'web'
        ? Number(localStorage.getItem(storageKey + '.' + key))
        : keep.read<number>(key)
    if (stored && Number.isFinite(stored)) until = Math.max(until, stored)
  } catch {}
  if (until > serverNow()) return false
  const claim = await api<{ show?: boolean; next?: number }>('delivery-tip', token, {})
  const next = claim.next ?? serverNow() + 86400000
  tipTimes.set(key, next)
  try {
    if (Platform.OS === 'web') localStorage.setItem(storageKey + '.' + key, String(next))
    else keep.write(key, next)
  } catch {}
  return claim.show === true
}

function Small({ label, go }: { label: string; go: () => void }) {
  const { dim } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={12}
      onPress={go}
      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
    >
      <T bold style={{ fontSize: 13, color: dim }}>
        {label}
      </T>
    </Pressable>
  )
}
// Says plainly where a message is: still on this device, refused, or with the assistant.
export function Delivery({
  job,
  token,
  scope,
  current,
  alerts,
  edit,
  remove,
}: {
  job: Job
  token: string
  scope: string
  current: boolean
  // Opens the browser alerts where the server can send them.
  alerts?: () => void
  edit: () => void
  remove: () => void
}) {
  const { s, ink, dark, onAccent } = useTheme()
  const accent = React.useContext(Accent)
  const [asking, setAsking] = useState(false)
  const [denied, setDenied] = useState(false)
  const working = live(job)
  const [tip, showTip] = useState(''),
    [granted, know] = useState<boolean>()
  useEffect(() => {
    if (!working || !current) {
      showTip('')
      return
    }
    let cancelled = false
    const show = () => {
      if (AppState.currentState !== 'active' || serverNow() < job.created + 12000) return
      void claimTip(scope, token)
        .then((ok) => {
          if (ok && !cancelled) showTip(job.id)
        })
        .catch(() => {})
    }
    const timer = setTimeout(show, Math.max(0, job.created + 12000 - serverNow()) + 10)
    const sub = AppState.addEventListener('change', show)
    return () => {
      cancelled = true
      clearTimeout(timer)
      sub.remove()
    }
  }, [working, current, scope, token, job.id, job.created])
  const long = current && tip === job.id
  const waiting = job.status === 'waiting'
  const ask = away.possible && (waiting || (working && long))
  useEffect(() => {
    if (ask)
      void away
        .allowed()
        .then(know)
        .catch(() => know(false))
  }, [ask])
  if (job.status === 'refused')
    return (
      <View style={{ gap: 8, alignItems: 'flex-end' }}>
        <Notice text={tr('فرستاده نشد. ') + job.fault} action={tr('ویرایش')} go={edit} />
        <Small label={tr('حذف پیام')} go={remove} />
      </View>
    )
  if (!waiting && !(working && long)) return null
  const notify = ask && granted === false
  async function request() {
    if (asking) return
    if (!notify) {
      alerts?.()
      return
    }
    setAsking(true)
    try {
      const allowed = await away.ask()
      know(allowed)
      setDenied(!allowed)
    } catch {
      setDenied(true)
    } finally {
      setAsking(false)
    }
  }
  const cta = !denied && (notify || (!waiting && !!alerts))
  const message = waiting
    ? Platform.OS === 'web'
      ? tr('هنوز نرفته. وصل که شد خودش فرستاده می‌شود. این صفحه را نبند.')
      : tr('هنوز نرفته. وصل که شد خودش فرستاده می‌شود و می‌توانی بروی.')
    : denied
      ? isFa
        ? 'اعلان خاموشه. پاسخ توی همین گفتگو می‌مونه.'
        : 'Notifications are off. Your reply will be here.'
      : isFa
        ? 'می‌تونی بری. جواب همین‌جا می‌مونه.'
        : 'Feel free to leave. Your reply will be here.'
  return (
    <View
      testID="delivery"
      accessibilityLiveRegion="polite"
      style={[
        s.row,
        {
          alignSelf: uiEnd,
          maxWidth: '100%',
          gap: 10,
          padding: 9,
          paddingHorizontal: 11,
          borderRadius: 18,
          borderWidth: 1,
          backgroundColor: accent + (dark ? '12' : '0B'),
          borderColor: accent + (dark ? '38' : '28'),
          flexWrap: 'wrap',
        },
      ]}
    >
      <View
        style={[
          s.row,
          { flexGrow: 1, flexShrink: 1, flexBasis: 144, gap: 8, alignItems: 'flex-start' },
        ]}
      >
        <View style={{ paddingTop: 2 }}>
          <Icon name={waiting ? 'clock' : 'info'} size={16} color={accent} />
        </View>
        <View style={{ flexShrink: 1, gap: 2 }}>
          <T bold style={{ fontSize: 12, color: accent }}>
            {waiting ? (isFa ? 'در انتظار ارسال' : 'Waiting to send') : isFa ? 'نکته' : 'Tip'}
          </T>
          <T style={{ fontSize: 13, color: ink, lineHeight: 21 }}>{message}</T>
        </View>
      </View>
      {cta && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('خبرم کن')}
          disabled={asking}
          hitSlop={4}
          onPress={() => void request()}
          style={({ pressed }) => [
            s.row,
            {
              gap: 5,
              paddingHorizontal: 13,
              minHeight: 36,
              borderRadius: 20,
              backgroundColor: accent,
              opacity: pressed || asking ? 0.72 : 1,
            },
          ]}
        >
          <Icon name="bell" size={16} color={onAccent} />
          <T bold style={{ fontSize: 13, color: onAccent }}>
            {tr('خبرم کن')}
          </T>
        </Pressable>
      )}
      {waiting && <Small label={tr('لغو ارسال')} go={edit} />}
    </View>
  )
}
