self.addEventListener('push', event => {
  let payload = {}
  try {
    payload = event.data?.json() || {}
  } catch {
    // A visible notification is still required if a push payload is malformed.
  }
  event.waitUntil(self.registration.showNotification(payload.title || 'Workout check-in', {
    body: payload.body || 'Open CalorieComp to capture your workout.',
    icon: '/pwa-192.svg',
    badge: '/pwa-192.svg',
    tag: payload.tag || 'workout-checkin',
    data: { url: payload.url || '/' },
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const requested = new URL(event.notification.data?.url || '/', self.location.origin)
  const target = requested.origin === self.location.origin ? requested.href : self.location.origin
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clients => {
    const existing = clients.find(client => new URL(client.url).origin === self.location.origin)
    if (existing) {
      await existing.navigate(target)
      return existing.focus()
    }
    return self.clients.openWindow(target)
  }))
})
