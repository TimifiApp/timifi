// Only receive alerts. The worker never caches account or API responses.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const { id, room } = event.data.json()
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: false })
      if (room) {
        // The person is looking at the app and sees the answer there.
        if (tabs.some((tab) => tab.visibilityState === 'visible' && tab.focused)) return
        await self.registration.showNotification('تیمیفی', {
          body: 'جوابت آماده است. برای دیدن، گفتگو را باز کن.',
          dir: 'rtl',
          lang: 'fa',
          tag: 'answer-' + room,
          icon: self.registration.scope + 'timifi.png',
          data: { room },
        })
        return
      }
      for (const tab of tabs) tab.postMessage({ topic: 'watch-updated', id })
      await self.registration.showNotification('تیمیفی', {
        body: 'نتیجهٔ پیگیری جدید داری. برای مشاهده، گفتگو را باز کن.',
        dir: 'rtl',
        lang: 'fa',
        tag: 'watch-' + id,
        icon: self.registration.scope + 'timifi.png',
        data: { id },
      })
    })(),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { id, room } = event.notification.data
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window' })
      const tab = tabs.find((t) => t.url.startsWith(self.registration.scope))
      if (tab) {
        await tab.focus()
        tab.postMessage(room ? { topic: 'answer-open', room } : { topic: 'watch-open', id })
        return
      }
      await self.clients.openWindow(
        self.registration.scope +
          '#' +
          (room ? 'room=' + encodeURIComponent(room) : 'watch=' + encodeURIComponent(id)),
      )
    })(),
  )
})
