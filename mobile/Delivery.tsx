import { useTheme } from './theme'
import { tr } from './locale.ts'
import React, { useEffect, useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import { away } from './background'
import { Icon, Notice, T } from './kit'
import { live, serverNow, type Job } from './net'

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
  alerts,
  edit,
  remove,
}: {
  job: Job
  // Opens the browser alerts where the server can send them.
  alerts?: () => void
  edit: () => void
  remove: () => void
}) {
  const { s, dim } = useTheme()
  const working = live(job)
  const [long, wait] = useState(false),
    [granted, know] = useState<boolean>()
  useEffect(() => {
    if (!working) return
    const timer = setTimeout(() => wait(true), Math.max(0, job.created + 12000 - serverNow()))
    return () => clearTimeout(timer)
  }, [working, job.created])
  const waiting = job.status === 'waiting'
  const ask = away.possible && (waiting || (working && long))
  useEffect(() => {
    if (ask) void away.allowed().then(know)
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
  return (
    <View
      testID="delivery"
      accessibilityLiveRegion="polite"
      style={[s.row, { gap: 7, flexWrap: 'wrap', rowGap: 4 }]}
    >
      <Icon name={waiting ? 'clock' : 'check'} size={15} color={dim} />
      <T style={[s.sub, { flexShrink: 1, lineHeight: 22 }]}>
        {!waiting
          ? tr('پیامت رسید. لازم نیست منتظر بمانی، جواب همین‌جا می‌ماند.')
          : Platform.OS === 'web'
            ? tr('هنوز نرفته. وصل که شد خودش فرستاده می‌شود. این صفحه را نبند.')
            : tr('هنوز نرفته. وصل که شد خودش فرستاده می‌شود و می‌توانی بروی.')}
      </T>
      {notify && <Small label={tr('خبرم کن')} go={() => void away.ask().then(know)} />}
      {!waiting && !!alerts && <Small label={tr('خبرم کن')} go={alerts} />}
      {waiting && <Small label={tr('لغو ارسال')} go={edit} />}
    </View>
  )
}
