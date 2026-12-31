// Barf Yapı service worker: uygulama kabuğunu önbellekte tutar, her zaman önce internetten günceli dener.
// Bildirimler: uygulama kapalıyken gelen bildirimi Firebase gösterir
importScripts('config.js');
try {
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
  firebase.initializeApp(self.BARF_CONFIG.firebase);
  firebase.messaging();
} catch (e) {}
const C = 'barf-v3';
const SHELL = ['/', '/index.html', '/config.js', '/shim.js', '/manifest.webmanifest', '/icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/__/')) return;
  // Önbelleği atla: her açılışta sunucudaki en yeni sürümü al
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('/index.html'))));
});
