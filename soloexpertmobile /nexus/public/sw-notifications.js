/* eslint-disable no-restricted-globals */
/**
 * GMAO Field Ledger — Native OS Push & Notification Click Handler
 * Imported into Workbox generateSW via workbox.importScripts.
 * Handles Web Push payloads and deep-link navigation when tapping a notification.
 */

self.addEventListener('push', (event) => {
  const scopeUrl = new URL(self.registration.scope || '/', self.location.origin);
  const scopeBasePath = scopeUrl.pathname.endsWith('/') ? scopeUrl.pathname : `${scopeUrl.pathname}/`;
  let payload = {
    title: 'GMAO Field Ledger — Maintenance',
    body: 'Nouvelle alerte préventive ou ordre de travail à consulter.',
    tag: 'gmao-alert',
    url: `${scopeBasePath}?tab=preventive`,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      const candidateUrl = typeof parsed.url === 'string' ? parsed.url.trim() : '';
      const isSafeRelative = candidateUrl.startsWith('/') && !candidateUrl.startsWith('//');
      payload = {
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : payload.title,
        body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body : payload.body,
        tag: typeof parsed.tag === 'string' && parsed.tag.trim() ? parsed.tag : payload.tag,
        url: isSafeRelative ? candidateUrl : payload.url,
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: `${scopeBasePath}pwa-192x192.png`,
      badge: `${scopeBasePath}pwa-192x192.png`,
      tag: payload.tag,
      vibrate: [120, 60, 120],
      renotify: true,
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const scopeUrl = new URL(self.registration.scope || '/', self.location.origin);
  const scopeBasePath = scopeUrl.pathname.endsWith('/') ? scopeUrl.pathname : `${scopeUrl.pathname}/`;
  const rawUrl =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.url === 'string'
      ? event.notification.data.url.trim()
      : `${scopeBasePath}?tab=preventive`;

  // Enforce strict same-origin single-slash relative path (reject protocol-relative "//evil.tld")
  const safePath =
    rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : scopeBasePath;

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
