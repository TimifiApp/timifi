// Only receive alerts. The worker never caches account or API responses.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const { id } = event.data.json()
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: false })
      for (const tab of tabs) tab.postMessage({ topic: 'watch-updated', id })
      await self.registration.showNotification('تیمیفی شخصی', {
        body: 'نتیجهٔ پیگیری جدید داری. برای مشاهده، گفتگو را باز کن.',
        dir: 'rtl',
        lang: 'fa',
        tag: 'watch-' + id,
        icon: '/personal/timifi.png',
        data: { id },
      })
    })(),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const id = event.notification.data.id
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window' })
      const tab = tabs.find((t) => new URL(t.url).pathname.startsWith('/personal/'))
      if (tab) {
        await tab.focus()
        tab.postMessage({ topic: 'watch-open', id })
        return
      }
      await self.clients.openWindow('/personal/#watch=' + encodeURIComponent(id))
    })(),
  )
})
