/* Service worker de Life Hub : rend l'appli utilisable hors ligne.
 *
 * - Pages (navigations) : réseau d'abord, puis la page en cache si hors ligne.
 *   On récupère donc toujours la dernière version quand on est en ligne.
 * - Fichiers statiques (JS, wasm SQLite, polices, images) : cache d'abord.
 *   Leurs noms contiennent un hash, donc une nouvelle version = un nouveau nom.
 *
 * Aucune donnée perso ne passe ici : la base SQLite vit dans le stockage du
 * navigateur (OPFS), pas dans le cache HTTP.
 */
const CACHE = 'lifehub-v2';
const APP_SHELL = ['/', '/manifest.webmanifest', '/apple-touch-icon.png', '/logo.svg'];
const STATIC = /^\/(_expo\/static|assets)\/|\.(?:js|wasm|ttf|otf|woff2?|png|svg|ico)$/;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('/', copy));
          return response;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  if (STATIC.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
