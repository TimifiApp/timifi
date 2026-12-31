import { tr } from './locale.ts'
import Constants, { ExecutionEnvironment } from 'expo-constants'
import { AppState, Platform } from 'react-native'
import { keep } from './keep'
import { api, live, storage, type Job } from './net'
import { body, deliver, type Parcel } from './outbox'

// While the person is somewhere else, the system wakes this task when there is a network.
// It sends what is waiting, looks for answers and shows a notification without their text.
const TASK = 'timifi-deliver'
const native = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
const Tasks = native ? (require('expo-task-manager') as typeof import('expo-task-manager')) : null
const Background = native
  ? (require('expo-background-task') as typeof import('expo-background-task'))
  : null
const Alerts = native
  ? (require('expo-notifications') as typeof import('expo-notifications'))
  : null
const CHANNEL = 'answers'

async function announce(j: Job) {
  await Alerts!.scheduleNotificationAsync({
    identifier: j.id,
    content: {
      title:
        j.status === 'review'
          ? tr('یک درخواست منتظر تأیید توست')
          : j.status === 'done'
            ? tr('جوابت آماده است')
            : tr('درخواستت کامل نشد'),
      body: tr('برای دیدن، گفتگو را باز کن.'),
      data: { room: j.room },
    },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
  })
}
async function work() {
  const token = await storage.get('.token')
  if (!token) return stop()
  // Never send a message of a previous account with the present sign-in.
  const scope = keep.read<{ user: { scope: string } }>('session')?.user.scope
  const parcels = () => (keep.read<Parcel[]>('outbox') || []).filter((p) => p.scope === scope)
  let ids = keep.read<string[]>('away') || []
  const remember = () => keep.write('away', ids)
  const outcome = await deliver(parcels, (p) => api<Job>('jobs', token, body(p)), {
    sent: (p, job) => {
      ids = [...ids.filter((id) => id !== job.id), job.id]
      remember()
      keep.write(
        'outbox',
        parcels().filter((x) => x.id !== p.id),
      )
    },
    refused: (p, fault) =>
      keep.write(
        'outbox',
        parcels().map((x) => (x.id === p.id ? { ...x, fault } : x)),
      ),
  })
  if (outcome === 'storage') throw Error('Outbox persistence failed')
  // The system gives a task little time. What is not ready now is checked at the next wake.
  const end = Date.now() + 18000
  while (ids.length && outcome !== 'signin') {
    for (const id of [...ids]) {
      const j = await api<Job>('jobs/' + id, token).catch((e: { status?: number }) =>
        e.status === 404 ? null : undefined,
      )
      if (j === undefined || (j && live(j))) continue
      ids = ids.filter((x) => x !== id)
      remember()
      if (j && AppState.currentState !== 'active') await announce(j)
    }
    if (!ids.length || Date.now() > end || AppState.currentState === 'active') break
    await new Promise((ok) => setTimeout(ok, 2500))
  }
  if (outcome === 'signin' || (!ids.length && !parcels().some((p) => !p.fault))) await stop()
}
async function stop() {
  keep.drop('away')
  if (Tasks && (await Tasks.isTaskRegisteredAsync(TASK)))
    await Background!.unregisterTaskAsync(TASK)
}
if (Tasks)
  Tasks.defineTask(TASK, async () => {
    try {
      if (AppState.currentState !== 'active') await work()
      return Background!.BackgroundTaskResult.Success
    } catch {
      return Background!.BackgroundTaskResult.Failed
    }
  })

export const away = {
  possible: native,
  async allowed() {
    return !!Alerts && (await Alerts.getPermissionsAsync()).granted
  },
  async ask() {
    if (!Alerts) return false
    // Android asks for permission only when a channel exists.
    if (Platform.OS === 'android')
      await Alerts.setNotificationChannelAsync(CHANNEL, {
        name: tr('جواب‌ها'),
        importance: Alerts.AndroidImportance.DEFAULT,
      })
    return (await Alerts.requestPermissionsAsync()).granted
  },
  // Called when the app leaves the screen with something unfinished.
  async start(ids: string[]) {
    if (!Background) return
    // The panel and the app can both leave something unfinished.
    keep.write('away', [...new Set([...(keep.read<string[]>('away') || []), ...ids])])
    await Background.registerTaskAsync(TASK, { minimumInterval: 15 })
  },
  stop,
  onOpen(open: (room: string) => void) {
    if (!Alerts) return () => {}
    const use = (r: import('expo-notifications').NotificationResponse | null) => {
      const room = r?.notification.request.content.data?.room
      if (typeof room !== 'string') return
      Alerts.clearLastNotificationResponse()
      open(room)
    }
    use(Alerts.getLastNotificationResponse())
    const listener = Alerts.addNotificationResponseReceivedListener(use)
    return () => listener.remove()
  },
}
