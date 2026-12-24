import { matchPrecache, precacheAndRoute } from 'workbox-precaching';

//= openspec/changes/fix-pwa-installation/specs/pwa/spec.md#requirement-offline-launch
//# The service worker SHALL cache versioned public build files, serve the homepage or a retry page offline and leave private responses uncached.
// Only exact build URLs are eligible. Do not map / or query strings to index.html.
precacheAndRoute(self.__WB_MANIFEST, {
  directoryIndex: null,
  cleanURLs: false,
  ignoreURLParametersMatching: [],
});

self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([caches.delete('offersplus-v1'), self.clients.claim()]));
});

async function navigate(request, path) {
  try {
    return await fetch(request);
  } catch {
    if (path === '/') {
      const shell = await matchPrecache('/index.html');
      if (shell) return shell;
    }
    return (await matchPrecache('/offline.html')) ?? Response.error();
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  // Workbox processes explicit precache URLs first and stops propagation on a match.
  event.respondWith(navigate(request, url.pathname));
});
