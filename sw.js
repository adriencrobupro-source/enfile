// Hors connexion : l'appli est mise en cache à l'installation, le modèle de découpage à sa première utilisation.
const V = 'enfile-v3', LOURD = 'enfile-modele-v1';
const APPLI = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css', ...['app', 'db', 'outfit', 'colors', 'cutout', 'weather', 'samples', 'samples-svg', 'config', 'officielle', 'ressemblance'].map((f) => `js/${f}.js`), 'fonts/grandstander-latin-600-normal.woff2', 'fonts/outfit-latin-400-normal.woff2', 'fonts/outfit-latin-600-normal.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(APPLI.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('enfile-') && k !== V && k !== LOURD).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const lourd = /\/(vendor|models)\//.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(lourd ? LOURD : V);
    const deja = await c.match(e.request, { ignoreSearch: true });
    if (deja) return deja;
    const r = await fetch(e.request);
    if (r.ok && r.status === 200) e.waitUntil(c.put(e.request, r.clone()).catch(() => {}));
    return r;
  })());
});
