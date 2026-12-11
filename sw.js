// Network-first for the app's own files, so every open gets the latest version; the cache is the offline fallback.
const VERSION = 'uh-v10';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/store.js', 'js/sync.js', 'js/nutrition.js', 'js/foods.js', 'js/ui.js',
  'data/foods.json', 'data/indb.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(async c => {
  await c.addAll(SHELL);
  await c.add('config.js').catch(() => {}); // optional file
}).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// APIs (USDA, OFF, Supabase) are other origins and always go straight to the network.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});

// Message notifications (sent by api/notify.js).
self.addEventListener('push', e => {
  const m = e.data ? e.data.json() : { title: 'Us, Healthified', body: 'New message' };
  e.waitUntil(self.registration.showNotification(m.title, { body: m.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'msg', renotify: true, data: { url: './#today' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(c => 'focus' in c);
    return c ? c.focus() : self.clients.openWindow(e.notification.data?.url || './');
  }));
});
