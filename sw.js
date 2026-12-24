// Service worker: permite instalar la app y abrirla sin cobertura (muestra la última versión guardada).
// Los datos siempre se piden en vivo a Supabase; aquí solo se guardan los archivos de la app.
const CACHE = 'monzon-v455';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/viajes.js', 'js/api.js', 'js/logic.js', 'js/config.js', 'js/seguros.js', 'js/enlaces.js', 'js/version.js', 'js/ropa.js', 'js/xlsx.js', 'js/core.js', 'js/pantallas/ropa.js', 'js/pantallas/medios.js', 'js/pantallas/accidente.js', 'js/piezas.js', 'js/consultas.js', 'js/pantallas/actividad.js', 'js/pantallas/calidad.js', 'js/pantallas/mensajes.js',
  'js/vendor/supabase-2.117.3.js', 'manifest.webmanifest', 'icons/logo.png', 'icons/icon-192.png', 'css/fuente.css', 'css/fonts/inter-latin-wght-normal.woff2'];

// Los documentos son públicos. Una descarga fallida no debe impedir el arranque.
const DOCUMENTS = [
  'img/accidente-fcc.png', 'img/accidente-fac.png',
  'data/poliza-accidentes-fcc-2026.pdf', 'data/poliza-accidentes-fac-2026.pdf',
  'data/poliza-rc-fcc-2026.pdf', 'data/poliza-rc-fac-2026.pdf',
  'data/declaracio-sinistres-rc-2026.pdf', 'data/protocol-rc-llicencies-2026.pdf',
];
const files = new Set([...SHELL, ...DOCUMENTS, 'data/calendarios.json', 'data/ligas.json']
  .map((file) => new URL(file, self.registration.scope).pathname));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((file) => new Request(new URL(file, self.registration.scope), { cache: 'reload' })));
    await Promise.allSettled(DOCUMENTS.map((file) => cache.add(file)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => /^monzon-v[0-9]+$/.test(key) && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});
// Solo recursos estáticos del club. No guardar datos personales ni devolver HTML por un módulo o un PDF.
self.addEventListener('fetch', (event) => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || !files.has(url.pathname)) return;
  const key = url.origin + url.pathname;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE).catch(() => null);
    let response;
    try {
      response = await fetch(request);
      if (response.ok && response.status === 200 && cache && !url.search) {
        const copy = response.clone();
        event.waitUntil(cache.put(key, copy).catch(() => {}));
      }
      if (response.status < 500) return response;
    } catch { /* sin cobertura */ }
    const saved = cache && await cache.match(key);
    return saved || response || Response.error();
  })());
});
