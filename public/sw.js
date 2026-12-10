/* UrbanPlan AI — service worker: қосымша интернетсіз де ашылады.
   Сайтты жаңартқанда VERSION-ды өзгертіңіз, сонда пайдаланушыларда жаңа нұсқа жүктеледі. */
const VERSION = 'up-v12';
const SHELL = ['./', './index.html', './kb.json', './three.js', './review.js', './auth.js', './vendor/dxf-parser.js', './vendor/pdf.min.js', './manifest.webmanifest', './favicon.ico',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;                       // /api/chat (POST) және пікір формасы — тек желі арқылы
  if (url.pathname.includes('/api/') || url.pathname.startsWith('/.netlify/')) return;
  if (url.pathname.endsWith('/reviews.json')) {                 // пікірлер: алдымен желі
    e.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }
  if (req.mode === 'navigate') {                          // бет: алдымен желі, интернет жоқ болса — кэш
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put('./index.html', c)); return r; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  // қалғаны (суреттер, скрипттер, қаріптер, CDN кітапханалар): алдымен кэш, сосын желі
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); }
    return r;
  })));
});
