// Copie locale d'abord (l'appli s'ouvre sans réseau), mise à jour en arrière-plan. publier.sh change V à chaque version.
const V = 'bl-20261227172934';
const F = ['./','index.html','styles.css','app.js','data.js','conj.js','qr.js','manifest.webmanifest','img/icone-180.png','img/icone-512.png','fonts/barlow-400.woff2','fonts/barlow-600.woff2','fonts/barlow-condensed-600.woff2','fonts/barlow-condensed-800.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(F.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('bl-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
});
