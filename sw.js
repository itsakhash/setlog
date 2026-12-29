// Offline support. Network first, so your code changes show up; cache when there is no signal.
const CACHE = 'setlog-v13';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'src/app.js', 'src/core.js', 'src/presets.js', 'src/sync.js', 'src/features.js', 'src/swipe.js', 'src/timer.js', 'src/schedule.js', 'src/config.js', 'src/storage.js', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/bricolage-400.woff2', 'fonts/bricolage-600.woff2', 'fonts/bricolage-700.woff2', 'fonts/bricolage-800.woff2'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  // Only this app's own files. Account data must never be cached here.
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
