/**
 * Custom Service Worker event handlers imported by Workbox (`dist/sw.js`).
 * Keeps Background Sync (`sync-gmao-data`), Web Push notifications, and same-origin
 * `SKIP_WAITING` messaging active inside the unified Workbox precaching Service Worker.
 */

// 1. Background Sync — notify authenticated windows to flush their IndexedDB outbox
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-gmao-data') {
    event.waitUntil(
      (async () => {
        try {
          const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          clients.forEach((client) =>
            client.postMessage({ type: 'SYNC_REQUESTED', timestamp: new Date().toISOString() })
          );
        } catch {
          // Retry on next connectivity event
        }
      })()
    );
  }
});

// 2. Web Push Notifications
self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : 'Nouvelle notification GMAO' };
  }

  const title = payload.title || 'NEXUS GMAO';
  const options = {
    body: payload.body || 'Nouvelle notification',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    data: payload.data || {},
    actions: payload.actions || [],
    vibrate: [200, 100, 200],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      if (clientList.length > 0) {
        return clientList[0].focus();
      }
      return self.clients.openWindow('/');
    })
  );
});

// 3. Same-origin lifecycle control
self.addEventListener('message', (event) => {
  if (event.origin && event.origin !== self.location.origin) {
    return;
  }
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
