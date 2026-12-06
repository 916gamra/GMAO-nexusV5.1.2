/* eslint-disable no-restricted-globals */
/**
 * GMAO Field Ledger — Native OS Push & Notification Click Handler
 * Imported into Workbox generateSW via workbox.importScripts.
 * Handles Web Push payloads and deep-link navigation when tapping a notification.
 */

self.addEventListener('push', (event) => {
  let payload = {
    title: 'GMAO Field Ledger — Maintenance',
    body: 'Nouvelle alerte préventive ou ordre de travail à consulter.',
    tag: 'gmao-alert',
    url: '/?tab=preventive',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : payload.title,
        body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body : payload.body,
        tag: typeof parsed.tag === 'string' && parsed.tag.trim() ? parsed.tag : payload.tag,
        url: typeof parsed.url === 'string' && parsed.url.startsWith('/') ? parsed.url : payload.url,
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      vibrate: [120, 60, 120],
      renotify: true,
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/?tab=preventive';

  // Enforce same-origin relative path to prevent open redirects
  const safePath = rawUrl.startsWith('/') ? rawUrl : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(safePath);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(safePath);
      }
      return undefined;
    })
  );
});
