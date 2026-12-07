const CACHE_VERSION = 'offersplus-v1';
const APP_SHELL = ['/', '/offline.html', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-maskable.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)));
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))),
    ),
  );
  event.waitUntil(self.clients.claim());
});

async function fetchAndCache(request, key) {
  const response = await fetch(request);
  if (response.ok) {
    try {
      const cache = await caches.open(CACHE_VERSION);
      await cache.put(key, response.clone());
    } catch {
      // A full or unavailable cache must still allow the network response through.
    }
  }
  return response;
}

async function navigate(request) {
  try {
    return await fetchAndCache(request, '/');
  } catch {
    return (await caches.match('/')) ?? (await caches.match('/offline.html')) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigate(request));
  } else if (['style', 'script', 'image', 'font'].includes(request.destination)) {
    const refresh = fetchAndCache(request, request);
    // Refresh even on cache hits. Offline readers can still use the cached asset.
    event.waitUntil(refresh.catch(() => undefined));
    event.respondWith(caches.match(request).then(cached => cached ?? refresh));
  }
});
