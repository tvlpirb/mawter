/* Push handlers imported by the generated Workbox service worker. */

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'OdoJournal', body: event.data ? event.data.text() : '' }
  }
  const title = typeof data.title === 'string' ? data.title : 'OdoJournal'
  const options = {
    body: typeof data.body === 'string' ? data.body : '',
    icon: '/icons/pwa-192x192.png',
    badge: '/icons/pwa-192x192.png',
    tag: typeof data.tag === 'string' ? data.tag : 'odojournal',
    data: { url: typeof data.url === 'string' ? data.url : '/' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(
    event.notification.data?.url || '/',
    self.location.origin,
  ).href
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })
      for (const client of clients) {
        if (client.url === target) {
          await client.focus()
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})
