// Network first, so a new version shows up at once; the cache keeps the app working offline.
const CACHE = 'aura-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/geometry.js', 'js/tracker.js', 'js/renderer.js',
  'js/recorder.js', 'js/scenes.js', 'js/demoroom.js', 'js/i18n.js', 'js/util.js', 'js/vendor/jsfeat.min.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
});
