// Red primero y copia guardada sin conexión.
const CACHE = "ascua-movil-1", BASE = ["./", "manifest.webmanifest", "icono-192.png", "icono-512.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith("ascua-") && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(k => k.put(e.request, c))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
