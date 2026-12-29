// Keeps the workshop working without a connection. New files are asked for first; the kept ones answer when nothing else does.
const NAME = 'workshop-__NAME__', FIRST = __FIRST__;
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FIRST)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((n) => n.startsWith('workshop-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const keep = (r) => { if (r.ok) { const copy = r.clone(); void caches.open(NAME).then((c) => c.put(e.request, copy)); } return r; }, had = () => caches.match(e.request, { ignoreSearch: true });
  // Files in assets/ carry their contents in their name, so a kept one is always right.
  e.respondWith(/\/assets\//.test(u.pathname) ? had().then((r) => r || fetch(e.request).then(keep)) : fetch(e.request).then(keep).catch(async () => (await had()) || Response.error()));
});
