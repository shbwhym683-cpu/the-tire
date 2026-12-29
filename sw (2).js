// Service Worker — تشغيل بدون إنترنت
const CACHE = 'tire-inventory-v1.4.1';
const ASSETS = [
  './',
  'index.html',
  'app.css?v=1.4.1',
  'manifest.webmanifest',
  'js/main.js?v=1.4.1',
  'js/store.js?v=1.4.1',
  'js/views.js?v=1.4.1',
  'js/db.js?v=1.4.1',
  'js/util.js?v=1.4.1',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'reload' }).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('index.html', copy));
        return res;
      }).catch(() => caches.match('index.html'))
    );
    return;
  }

  // الشبكة الأول (عشان أي تحديث يوصل فورًا)، والكاش لو مفيش نت
  e.respondWith(
    fetch(req, { cache: 'reload' }).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req))
  );
});
