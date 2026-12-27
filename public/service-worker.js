/**
 * Service Worker Enterprise Optimisé pour PWA - GMAO/EAM Nexus v5.1.3 (GMAO-EAM-nexusV5.1.3)
 * Supporte :
 * - Stratégies multi-niveaux (Cache-First pour assets statiques, Network-Only pour /api/gmao/* & Network-First pour Navigation)
 * - Isolation stricte des endpoints API authentifiés (zéro mise en cache partagée des données métier)
 * - Push Notifications (VAPID / Web Push)
 * - Nettoyage automatique de la taille du cache (LRU / Max Entries)
 * - Isolation des requêtes de développement Vite
 */
const CACHE_NAME = 'gmao-nexus-v5.1.3';
const ASSET_CACHE_NAME = 'gmao-nexus-assets-v5.1.3';

const PRECACHE_ASSETS = [
  '/offline.html',
  '/manifest.json',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
];

const NETWORK_ONLY_API_PREFIXES = ['/api/gmao', '/api/health', '/api/network', '/api/docs'];
const MAX_ASSET_CACHE_SIZE = 100;

// 1. Installation du Service Worker
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[SW] Certains fichiers statiques n’ont pu être pré-mis en cache:', err);
      });
    })
  );
  self.skipWaiting();
});

// 2. Activation et nettoyage des anciens caches (purge aussi tout ancien cache API partagé)
self.addEventListener('activate', (event) => {
  const validCaches = new Set([CACHE_NAME, ASSET_CACHE_NAME]);
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (!validCaches.has(cacheName)) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// 3. Interception Fetch avec stratégies dédiées
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!url.protocol.startsWith('http')) return;

  // Ignorer les requêtes de développement Vite, HMR, scripts d'iframe, SW secondaires et WebSockets
  if (
    url.pathname === '/sw.js' ||
    url.pathname === '/registerSW.js' ||
    url.pathname === '/service-worker.js' ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/_aistudio') ||
    url.pathname.startsWith('/__') ||
    url.pathname.endsWith('.ts') ||
    url.pathname.endsWith('.tsx') ||
    url.pathname.includes('/@vite') ||
    url.pathname.includes('/@id/') ||
    url.pathname.includes('/@fs/') ||
    url.pathname.includes('node_modules') ||
    url.pathname.includes('__vite_ping') ||
    url.protocol === 'ws:' ||
    url.protocol === 'wss:'
  ) {
    return;
  }

  // A. Requêtes API : Network-Only strict (zéro cache partagé entre rôles/utilisateurs sur poste atelier)
  if (NETWORK_ONLY_API_PREFIXES.some((endpoint) => url.pathname.startsWith(endpoint))) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(() => createOfflineResponse())
    );
    return;
  }

  // B. Ressources statiques : Cache-First avec mise à jour réseau en arrière-plan (Stale-While-Revalidate)
  if (isStaticAsset(request)) {
    event.respondWith(cacheFirstWithNetworkUpdate(request, ASSET_CACHE_NAME));
    return;
  }

  // C. Navigation HTML : Network-First avec repli sur /offline.html
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstWithOfflineFallback(request));
    return;
  }

  // D. Par défaut : Network-First
  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(request);
      return cached || createOfflineResponse();
    })
  );
});

function isValidStaticAssetResponse(request, response) {
  if (!response || response.status !== 200) return false;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    return false;
  }
  return true;
}

async function cacheFirstWithNetworkUpdate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cachedResponse = await cache.match(request);

  if (cachedResponse && isValidStaticAssetResponse(request, cachedResponse)) {
    void fetch(request.clone())
      .then((networkResponse) => {
        if (isValidStaticAssetResponse(request, networkResponse)) {
          return cache.put(request, networkResponse.clone());
        }
        return undefined;
      })
      .catch(() => {});
    return cachedResponse;
  }

  try {
    const networkResponse = await fetch(request.clone());
    if (isValidStaticAssetResponse(request, networkResponse)) {
      await cache.put(request, networkResponse.clone());
      await cleanupCache(cacheName, MAX_ASSET_CACHE_SIZE);
    }
    return networkResponse;
  } catch {
    return createOfflineResponse();
  }
}

async function networkFirstWithOfflineFallback(request) {
  try {
    const networkResponse = await fetch(request.clone(), { cache: 'no-store' });
    if (networkResponse && networkResponse.status === 200) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put('/', networkResponse.clone());
    }
    return networkResponse;
  } catch {
    const cache = await caches.open(CACHE_NAME);
    const cachedResponse = (await cache.match('/')) || (await cache.match(request));
    if (cachedResponse) return cachedResponse;

    const offlineResponse = await cache.match('/offline.html');
    if (offlineResponse) return offlineResponse;

    return createOfflineResponse();
  }
}

// 4. Background Sync
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-gmao-data') {
    event.waitUntil(syncGmaoData());
  }
});

async function syncGmaoData() {
  try {
    // Notify active authenticated clients so they trigger their own RBAC-authenticated sync.
    // Never fetch /api/gmao/* anonymously from the Service Worker or cache responses across users.
    const clients = await self.clients.matchAll();
    clients.forEach((client) =>
      client.postMessage({ type: 'SYNC_REQUESTED', timestamp: new Date().toISOString() })
    );
  } catch {
    // Replanifier silencieusement si hors-ligne
  }
}

// 5. Push Notifications
self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : 'Nouvelle notification GMAO' };
  }

  const title = payload.title || 'GMAO/EAM Nexus';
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

// 6. Nettoyage périodique des caches (LRU simple)
async function cleanupCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const toDelete = keys.slice(0, keys.length - maxEntries);
      await Promise.all(toDelete.map((k) => cache.delete(k)));
    }
  } catch {
    // Ignorer les erreurs de nettoyage
  }
}

function isStaticAsset(request) {
  const url = new URL(request.url);
  return /\.(js|css|png|jpg|jpeg|svg|gif|webp|woff|woff2|ico|json)$/.test(url.pathname);
}

function createOfflineResponse() {
  return new Response(
    JSON.stringify({
      error: 'OFFLINE',
      message: 'Mode hors-ligne actif. Vos données locales sont préservées.',
      timestamp: new Date().toISOString(),
      status: 503,
    }),
    {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

self.addEventListener('message', (event) => {
  if (event.origin !== self.location.origin) {
    return;
  }
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
