const CACHE='nep-static-v22';
const ASSETS=['/offline.html','/assets/css/style.css','/assets/js/offline-store.js','/assets/js/app.js?v=2','/assets/img/favicon.svg','/assets/img/icon-192.png','/manifest.webmanifest'];
const GATEWAY_ERRORS = new Set([502, 503, 504]);
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('nep-static-') && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim())
));
async function navigate(request) {
  const path = new URL(request.url).pathname;
  try {
    const response = await fetch(request);
    if ((path !== '/' && path !== '/index.php') || !GATEWAY_ERRORS.has(response.status)) return response;
  } catch (_) {}
  const cache = await caches.open(CACHE);
  return (await cache.match('/offline.html')) || Response.error();
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') {
    event.respondWith(navigate(event.request));
  } else if (event.request.url.startsWith(self.location.origin + '/assets/')) {
    event.respondWith(caches.match(event.request).then(hit=>hit || fetch(event.request)));
  }
});

