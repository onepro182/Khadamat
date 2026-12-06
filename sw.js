// Khadamat Service Worker - offline cache + in-app updates
const VERSION = '1.3.1';
const CACHE = 'khadamat-' + VERSION;
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'assets/logo.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/data/siha/villes.json'
];

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (u) { return cache.add(u).catch(function () { return null; }); }));
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf('khadamat-') === 0 && k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Live APIs: never cache in SW (the app caches last results in localStorage)
  if (/open-meteo|er-api|gold-api|overpass|nominatim/.test(url.href)) return;

  // version.json: always fresh, never cached
  if (url.origin === location.origin && /version\.json/.test(url.pathname)) {
    event.respondWith(fetch(req));
    return;
  }

  // Navigations + index.html: network-first so updates arrive immediately
  if (req.mode === 'navigate' || (url.origin === location.origin && /(^|\/)index\.html$/.test(url.pathname))) {
    event.respondWith(
      fetch(req).then(function (res) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (m) { return m || caches.match('index.html'); });
      })
    );
    return;
  }

  // App data JSON: network-first, fall back to cache
  if (url.origin === location.origin && /assets\/data\/.*\.json/.test(url.pathname)) {
    event.respondWith(
      fetch(req).then(function (res) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () { return caches.match(req); })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && (res.status === 200 || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        if (req.mode === 'navigate') return caches.match('index.html');
      });
    })
  );
});
