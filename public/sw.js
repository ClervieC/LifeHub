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
const CACHE = 'lifehub-v4';
const APP_SHELL = ['/', '/manifest.webmanifest', '/apple-touch-icon.png', '/logo.svg'];
// /data/ : liste des villes (nom versionné, cities-v1.txt), pour l'autocomplétion hors ligne.
const STATIC = /^\/(_expo\/static|assets|data)\/|\.(?:js|wasm|ttf|otf|woff2?|png|svg|ico)$/;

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

/* ---------------------------------------------------------------------------
 * Notifications (Web Push). Le serveur n'envoie qu'un blob chiffré ; on le
 * déchiffre ici avec la clé de l'appareil (même base IndexedDB que
 * src/core/notifications/deviceKey.ts). Si ça échoue : message générique.
 */
const KEY_DB = 'lifehub-push';
const KEY_STORE = 'keys';
const KEY_ID = 'notification-key';
const FALLBACK = { title: 'Life Hub', body: 'Tu as un rappel.', url: '/', tag: 'lifehub' };

function readDeviceKey() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(KEY_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(KEY_STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const get = db.transaction(KEY_STORE, 'readonly').objectStore(KEY_STORE).get(KEY_ID);
      get.onsuccess = () => {
        db.close();
        resolve(get.result);
      };
      get.onerror = () => {
        db.close();
        reject(get.error);
      };
    };
  });
}

async function decryptMessage(blob) {
  const key = await readDeviceKey();
  if (!key || typeof blob !== 'string') return FALLBACK;
  const bytes = Uint8Array.from(atob(blob), (c) => c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12) },
    key,
    bytes.slice(12),
  );
  return { ...FALLBACK, ...JSON.parse(new TextDecoder().decode(plain)) };
}

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let message = FALLBACK;
      try {
        const data = event.data ? event.data.json() : {};
        message = await decryptMessage(data.payload);
      } catch {
        message = FALLBACK;
      }
      await self.registration.showNotification(message.title, {
        body: message.body,
        tag: message.tag,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        data: { url: message.url },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client && client.url !== target) await client.navigate(target);
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
