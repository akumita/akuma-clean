// Service worker: la tienda abre aunque no haya señal (muestra la última versión vista).
const VERSION = 'akuma-v10';
const BASE = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'datos/catalogo.json', 'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Red primero (precios siempre al día) y, si falla, lo guardado.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const propio = url.origin === location.origin;
  const conector = url.hostname.endsWith('script.google.com') || url.hostname.endsWith('googleusercontent.com');
  if (!propio && !conector) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok && (propio || conector)) { const copia = res.clone(); caches.open(VERSION).then(c => c.put(req, copia)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('index.html')))
  );
});
