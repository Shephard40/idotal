/* Always asks the network first, so figures are never older than they need to be. The saved copy is only for no signal. */
const CACHE = 'idotal-1';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', 'app.js', 'd3-lite.js', 'site.js', 'site.css', 'data/calls.csv', 'data/events.csv', 'data/positions.csv', 'data/sentiment.csv', 'data/updated.json', 'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-600-normal.woff2', 'fonts/montserrat-latin-800-normal.woff2', 'fonts/ibm-plex-mono-latin-400-normal.woff2']))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.indexOf('idotal-') === 0 && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || Response.error())));
});
