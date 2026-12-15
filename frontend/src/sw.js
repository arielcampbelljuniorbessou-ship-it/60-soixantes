import { ExpirationPlugin } from 'workbox-expiration'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.clients.claim()
    const windows = await self.clients.matchAll({ type: 'window' })
    await Promise.all(windows.map((client) => client.navigate(client.url)))
  })())
})

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

registerRoute(
  ({ request, url }) => (
    request.destination === 'script'
    && url.origin === self.location.origin
    && /\/assets\/(?:DashboardPage|PlanningPage|proxy)-[^/]+\.js$/.test(url.pathname)
  ),
  new CacheFirst({
    cacheName: 'lazy-page-chunks',
    plugins: [new ExpirationPlugin({ maxEntries: 4, maxAgeSeconds: 30 * 24 * 60 * 60 })],
  }),
)

self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload
  try {
    payload = event.data.json()
  } catch {
    return
  }

  if (
    typeof payload.title !== 'string'
    || typeof payload.body !== 'string'
    || typeof payload.tag !== 'string'
    || typeof payload.url !== 'string'
  ) {
    return
  }

  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: payload.tag,
    data: { url: payload.url },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const requestedUrl = event.notification.data?.url
  if (typeof requestedUrl !== 'string') return

  let targetUrl
  try {
    targetUrl = new URL(requestedUrl, self.location.origin)
  } catch {
    return
  }
  if (targetUrl.origin !== self.location.origin) return

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    })
    const existingWindow = windows.find((client) => {
      try {
        return new URL(client.url).origin === self.location.origin
      } catch {
        return false
      }
    })

    if (existingWindow) {
      await existingWindow.navigate(targetUrl.href)
      await existingWindow.focus()
      return
    }

    await self.clients.openWindow(targetUrl.href)
  })())
})
