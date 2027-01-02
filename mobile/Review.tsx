import { useTheme } from './theme'
import { isFa, tr, uiAlign, uiEnd } from './locale.ts'
import React, { useState, useEffect, useContext } from 'react'
import { View, Pressable, Platform } from 'react-native'
import { T, Btn, Icon } from './kit'
import { fa, serverNow, type Job } from './net'
import { reviewBlock, outstanding } from './permissionRules'
import { Glyph, ltr } from './SettingsUI'
import { Accent } from './identity'

const projectTitles:Record<string,string>={
 project_create:'ساخت فایل',project_patch:'ویرایش فایل',project_undo:'برگشت تغییر',
 project_read:'خواندن فایل',project_list:'فهرست فایل‌ها',project_search:'جست‌وجو',project_git:'بررسی Git',
 project_status:'وضعیت سیستم',project_test:'اجرای تست'
}

export function useOutstanding(jobs: Job[]) {
  const [now, set] = useState(serverNow)
  const pending = outstanding(jobs, serverNow())
  const next = pending.reduce((nearest, job) => Math.min(nearest, job.until!), Infinity)
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => set(serverNow()), Math.max(50, next - serverNow() + 25))
    return () => clearTimeout(timer)
  }, [next, now])
  return pending
}
export function PendingButton({ count, go }: { count: number; go: () => void }) {
  const theme = useTheme()
  const { s, amber } = theme
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={fa(count) + tr(' درخواست در انتظار تأیید')}
      onPress={go}
      style={({ pressed }) => [
        s.row,
        {
          backgroundColor: theme.warning,
          alignSelf: uiEnd,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 12,
          gap: 6,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Icon name="clock" color={amber} size={16} />
      <T bold style={{ flexShrink: 1, color: amber, fontSize: 13 }}>
        {fa(count)} {tr('درخواست در انتظار تأیید')}
      </T>
      <Icon name="next" size={16} color={amber} />
    </Pressable>
  )
}
type Props = {
  job: Job
  disabled: boolean
  decide: (j: Job, yes: boolean) => void
  context?: boolean
}
export function Review({ job, disabled, decide, context }: Props) {
  const theme = useTheme()
  const { s, edge, dim, ink, amber, ui } = theme
  const [time, tick] = useState(serverNow)
  const color = useContext(Accent)
  const block = reviewBlock(job)
  const [raw, toggle] = useState(false)
  useEffect(() => {
    toggle(false)
    tick(serverNow())
  }, [job.id, job.version])
  const [width, measure] = useState(0)
  const remaining = Math.max(0, Math.ceil(((job.until || 0) - time) / 1000))
  useEffect(() => {
    if (job.status !== 'review' || !remaining) return
    const id = setInterval(() => tick(serverNow()), 1000)
    return () => clearInterval(id)
  }, [job.status, !!remaining])
  if (!block) return null
  const expired = remaining === 0 || job.status !== 'review'
  const call =
    !block.browser &&
    !block.watch &&
    !block.access &&
    (block.operation || (block.params != null && /^[a-zA-Z0-9_:.\-]+$/.test(block.title)))
  const params = Object.entries(block.params || {})
  const lines = JSON.stringify(block.params, null, 2)
  const batch: string[] | undefined =
    block.access && Array.isArray(block.params?.tools) ? block.params.tools : undefined
  const clock = fa(Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0'))
  const address =
    block.browser && typeof block.params?.نشانی === 'string' ? block.params.نشانی : undefined
  // Only elide the duplicate origin. Keep the full destination and any text,
  // write arguments or permission changes visible before granting access.
  const same = address && (address === block.url || address.startsWith(block.url + '/'))
  const values = same ? params.filter(([key]) => key !== tr('نشانی')) : params
  if (call) {
    const read = block.operation?.readOnly === true
    const purpose = block.operation?.purpose
    const domain = block.url?.split('/')[2] || block.url
    // The model's user-facing line is explanatory only. Keep the actual target and
    // consequential arguments in view, with the complete payload available for inspection.
    const project = domain === 'agent.invalid'
    const preview = values
      .flatMap(([key, value]) => {
        if (value == null || (project && key==='revision')) return []
        if (read && typeof value === 'string' && value.trim()) return [value]
        return [key + ' = ' + JSON.stringify(value)]
      })
      .join('  ·  ')
    const details = raw === true
    return (
      <View
        testID="approval-card"
        style={{
          width: '100%',
          maxWidth: 420,
          alignSelf: uiEnd,
          gap: 6,
          padding: 10,
          paddingHorizontal: 13,
          borderRadius: 20,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: edge,
        }}
      >
        {context && (
          <T style={ui.hint} numberOfLines={2}>
            {job.input}
          </T>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={details ? tr('بستن جزئیات') : tr('نمایش جزئیات')}
          accessibilityState={{ expanded: details }}
          hitSlop={4}
          onPress={() => toggle(!details)}
          style={({ pressed }) => [s.row, { gap: 7, minHeight: 30, opacity: pressed ? 0.65 : 1 }]}
        >
          <Icon name={project?"monitor":"shield"} color={read ? color : amber} size={17} />
          <T bold style={{ fontSize: 14, lineHeight: 21, flexShrink: 1 }}>
            {block.service}
          </T>
          <T style={{ ...ltr, flex: 1, fontSize: 12, color: dim }} numberOfLines={1}>
            {project ? (isFa && projectTitles[block.title]) || block.title.replace('project_', '') : domain}
          </T>
          <Icon name={details ? 'up' : 'down'} color={dim} size={16} />
        </Pressable>
        <T style={{ fontSize: 14, lineHeight: 22, color: ink }}>
          {purpose ||
            (read
              ? isFa
                ? 'اجازه می‌دی اطلاعات رو بگیرم؟'
                : 'May I look this up?'
              : isFa
                ? 'اجازه می‌دی این کار رو انجام بدم؟'
                : 'Allow this action?')}
        </T>
        {!read && (
          <T selectable style={{ fontSize: 13, lineHeight: 20, color: amber }}>
            {project ? (isFa ? 'فقط در محدودهٔ مجوزهای این پروژه اجرا می‌شود.' : 'Limited to permissions granted on the device.') : (isFa ? 'ممکنه اطلاعات تغییر کنه' : 'May change data') + ' · ' + block.title}
          </T>
        )}
        {project && !read && !details && values.map(([key,value])=> key==='revision' || typeof value!=='string'?null:
          <View key={key} style={{padding:8,backgroundColor:theme.muted,borderRadius:9}}>
            <T style={{fontSize:12,color:dim}}>{isFa?({before:'قبل',after:'بعد',path:'فایل'} as Record<string,string>)[key]||key:key}</T>
            <T selectable style={{...ltr,fontSize:13,lineHeight:20,color:ink}}>{value|| (isFa?'(خالی)':'(empty)')}</T>
          </View>)}
        {!!preview && (!project||read) && (!read || !details) && (
          <T
            selectable
            numberOfLines={project ? 5 : read ? 2 : undefined}
            style={{ color: read ? dim : ink, fontSize: 13, lineHeight: 20 }}
          >
            {preview}
          </T>
        )}
        {details && (
          <View style={{ backgroundColor: theme.muted, padding: 9, borderRadius: 12, gap: 4 }}>
            <T selectable style={[ltr, { fontSize: 12, color: dim }]}>
              {block.url}
            </T>
            {read && (
              <T selectable style={[ltr, { fontSize: 13 }]}>
                {block.title}
              </T>
            )}
            <T testID="approval-details" selectable style={[ltr, { fontSize: 12, lineHeight: 18 }]}>
              {lines}
            </T>
          </View>
        )}
        <View style={[s.row, { gap: 7, flexWrap: 'wrap', marginTop: 2 }]}>
          {!expired && (
            <>
              <Btn
                label={isFa ? 'اجازه بده' : 'Allow once'}
                primary
                disabled={disabled}
                style={{
                  minHeight: 44,
                  paddingVertical: 4,
                  paddingHorizontal: 16,
                  borderRadius: 20,
                }}
                go={() => {
                  if (job.until! > serverNow()) decide(job, true)
                }}
              />
              <Btn
                label={tr('رد کن')}
                color={ink}
                disabled={disabled}
                style={{
                  minHeight: 44,
                  paddingVertical: 4,
                  paddingHorizontal: 14,
                  borderRadius: 20,
                  borderWidth: 0,
                  backgroundColor: theme.muted,
                }}
                go={() => decide(job, false)}
              />
            </>
          )}
          <View style={{ flex: 1 }} />
          <Icon name="clock" size={13} color={dim} />
          <T style={[ltr, { color: dim, fontSize: 12, fontVariant: ['tabular-nums'] }]}>
            {expired ? tr('منقضی شد') : clock}
          </T>
        </View>
      </View>
    )
  }
  const simple = block.browser && !values.length && !context
  const inline = simple && width >= 528 && !expired
  const approve = block.watch
    ? tr('شروع پیگیری')
    : block.browser
      ? tr('تأیید و ادامه')
      : tr('تأیید تغییر')
  const actionStyle = {
    minHeight: inline ? 34 : 38,
    paddingVertical: 4,
    paddingHorizontal: 11,
    borderRadius: 11,
    gap: 5,
  }
  const buttons = !expired && (
    <View style={[s.row, { gap: 5, flexShrink: 0 }]}>
      <Btn
        label={approve}
        primary
        icon="check"
        style={actionStyle}
        disabled={disabled}
        go={() => {
          if ((job.until || 0) > serverNow()) decide(job, true)
        }}
      />
      <Btn
        label={tr('رد کن')}
        color={dim}
        style={{ ...actionStyle, borderWidth: 0, backgroundColor: theme.muted }}
        disabled={disabled}
        go={() => decide(job, false)}
      />
    </View>
  )
  const extra = !!params.length
  const meta = (
    <View style={[s.row, { gap: 4 }]}>
      <View
        accessible
        accessibilityLabel={expired ? tr('مهلت تأیید تمام شد') : tr('مهلت تأیید ') + clock}
        style={[
          s.row,
          {
            gap: 4,
            paddingHorizontal: 6,
            paddingVertical: 3,
            borderRadius: 8,
            backgroundColor: expired ? theme.muted : theme.warning,
          },
        ]}
      >
        <Icon name="clock" color={expired ? dim : amber} size={14} />
        <T
          style={{
            ...ltr,
            color: expired ? dim : amber,
            fontSize: 12,
            lineHeight: 17,
            fontVariant: ['tabular-nums'],
          }}
        >
          {expired ? tr('منقضی شد') : clock}
        </T>
      </View>
      {extra && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={raw ? tr('بستن جزئیات') : tr('نمایش جزئیات')}
          accessibilityState={{ expanded: raw }}
          hitSlop={5}
          {...(Platform.OS === 'web'
            ? { title: raw ? tr('بستن جزئیات') : tr('نمایش جزئیات') }
            : {})}
          onPress={() => toggle(!raw)}
          style={({ pressed }) => [
            s.row,
            {
              justifyContent: 'center',
              gap: 3,
              minWidth: 30,
              minHeight: 32,
              borderRadius: 9,
              backgroundColor: raw || pressed ? color + '0C' : 'transparent',
            },
          ]}
        >
          {batch && (
            <T style={{ fontSize: 12, color }}>
              {fa(batch.length)} {tr('ابزار')}
            </T>
          )}
          <Icon name={raw ? 'up' : 'down'} size={16} color={raw ? color : dim} />
        </Pressable>
      )}
    </View>
  )
  const heading = (
    <View style={[s.row, { gap: 9, minWidth: 0, flex: inline ? 1 : undefined }]}>
      <Glyph name={block.browser ? 'globe' : block.watch ? 'clock' : 'plug'} size={33} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T selectable bold style={{ fontSize: 14, lineHeight: 22, textAlign: uiAlign }}>
          {tr(block.title)}
        </T>
        {!block.browser && (
          <T style={{ fontSize: 13, lineHeight: 19, color: ink }}>{block.service}</T>
        )}
        <T
          selectable
          style={[ltr, { textAlign: uiAlign, fontSize: 12.5, lineHeight: 19, color: dim }]}
        >
          {same ? address : block.url}
        </T>
      </View>
    </View>
  )
  return (
    <View
      testID="approval-card"
      onLayout={(e) => measure(e.nativeEvent.layout.width)}
      style={{
        width: '100%',
        maxWidth: 576,
        alignSelf: uiEnd,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: expired ? edge : color + '28',
        borderRadius: 16,
        paddingHorizontal: 12,
        paddingVertical: 11,
        gap: 9,
        overflow: 'hidden',
      }}
    >
      {context && (
        <T style={ui.hint} numberOfLines={2}>
          {job.input}
        </T>
      )}
      {inline ? (
        <View style={[s.row, { gap: 10 }]}>
          {heading}
          {meta}
          {buttons}
        </View>
      ) : (
        heading
      )}
      {!!block.access?.auto && (
        <T style={[ui.hint, { color: amber }]}>
          {block.access.other > 0
            ? fa(block.access.other) +
              tr(' ابزار ممکن است بدون تأیید دوبارهٔ تو اطلاعات را تغییر دهد یا حذف کند.')
            : tr('دفعات بعد اجرا بدون پرسیدن انجام می‌شود.')}
        </T>
      )}
      {batch && block.access.hidden > 0 && (
        <T style={s.sub}>{tr('ابزارهای خاموش تغییری نمی‌کنند.')}</T>
      )}
      {!batch && values.length > 0 && (
        <View style={{ padding: 9, borderRadius: 10, gap: 5, backgroundColor: theme.soft }}>
          {values.map(([key, value]) => {
            const text =
              typeof value === 'string' && value.trim() === value && value.length
                ? value
                : JSON.stringify(value)
            return (
              <View
                key={key}
                style={[s.row, { alignItems: 'flex-start', flexWrap: 'wrap', gap: 5 }]}
              >
                <T selectable style={{ fontSize: 12, color: dim, lineHeight: 21 }}>
                  {key}
                </T>
                <T
                  selectable
                  style={[
                    { flexGrow: 1, flexShrink: 1, fontSize: 13, lineHeight: 21, color: ink },
                    !/[آ-ی]/.test(text) && ltr,
                  ]}
                >
                  {text}
                </T>
              </View>
            )
          })}
        </View>
      )}
      {!!block.watch && (
        <View style={{ gap: 3 }}>
          {!!block.unverified && (
            <T style={{ color: amber, fontSize: 13, lineHeight: 21 }}>
              {tr(
                'سرویس فقط‌خواندنی بودن ابزار را اعلام نکرده. فقط اگر مطمئنی تکرارش تغییری ایجاد نمی‌کند،\n              تأیید کن.',
              )}
            </T>
          )}
          <T style={s.sub}>{tr('فقط همین ورودی، هر دقیقه تا ۲۴ ساعت. توقف از بخش اعلان‌ها.')}</T>
        </View>
      )}
      {expired && (
        <T style={s.sub}>{tr('مهلت تأیید تمام شد. برای ادامه، درخواست را دوباره بفرست.')}</T>
      )}
      {raw && extra && (
        <View style={{ backgroundColor: theme.muted, padding: 10, borderRadius: 11, gap: 4 }}>
          {block.browser && (
            <T style={s.sub}>{tr('دستیار بعد از این مرحله بررسی سایت را ادامه می‌دهد.')}</T>
          )}
          <T
            testID="approval-details"
            selectable
            style={[
              ltr,
              {
                fontSize: 12,
                lineHeight: 19,
                fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
              },
            ]}
          >
            {batch ? batch.join('\n') : lines}
          </T>
        </View>
      )}
      {!inline && (
        <View style={[s.row, { gap: 5, justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          {buttons}
          {meta}
        </View>
      )}
    </View>
  )
}
