'use strict';
/* Service worker de J & B.
   Guarda una còpia de l'app (no de les dades: aquestes les guarda Firebase) perquè obri ràpid i sense connexió.
   Cada versió publicada canvia VERSIO: el mòbil descarrega la nova i l'app es recarrega sola.
   També mostra els avisos (notificacions) que envia GitHub. */
const VERSIO = '__VERSION__';
const CACHE = 'jb-' + VERSIO;
const FITXERS = ['./', 'index.html', 'styles.css', 'app.js', 'cloud.js', 'calculs.js', 'dates.js', 'firebase-config.js', 'vendor/firebase.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FITXERS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('jb-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Firebase: directe a internet
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((r) => {
      if (r) return r;
      if (req.mode === 'navigate') return caches.match('index.html').then((i) => i || fetch(req));
      return fetch(req);
    })
  );
});

// ---------- Avisos ----------
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch (_) {
    d = { titol: 'J & B', cos: e.data ? e.data.text() : '' };
  }
  // Número a la icona de l'app (el calcula GitHub per a cada persona)
  const insignia =
    typeof d.insignia === 'number' && self.navigator && 'setAppBadge' in self.navigator
      ? (d.insignia > 0 ? self.navigator.setAppBadge(d.insignia) : self.navigator.clearAppBadge()).catch(() => {})
      : Promise.resolve();
  e.waitUntil(
    insignia.then(() => self.registration.showNotification(d.titol || 'J & B', {
      body: d.cos || '',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: d.tag || undefined,
      renotify: !!d.tag,
      data: { url: d.url || './' },
    }))
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const desti = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
      for (const c of cs) {
        if (c.url.startsWith(self.registration.scope) && 'focus' in c) {
          if ('navigate' in c) c.navigate(desti).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(desti);
    })
  );
});
