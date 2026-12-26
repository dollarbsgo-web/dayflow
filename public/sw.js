// Keeps the whole app on the device so it opens without a connection.
const CACHE = 'dayflow-v1';
async function precache() {
  const cache = await caches.open(CACHE), page = await fetch('./', { cache: 'reload' }), html = await page.clone().text();
  if (!page.ok) throw new Error('App page unavailable');
  await cache.put('./', page);
  const urls = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => new URL(m[1], registration.scope).href);
  for (const css of urls.filter((u) => u.endsWith('.css')))
    for (const m of (await (await fetch(css)).text()).matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)) urls.push(new URL(m[1], css).href);
  await cache.addAll([...new Set(urls)]);
}
self.addEventListener('install', (e) => e.waitUntil(precache().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('dayflow-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(registration.scope)) return;
  const save = (r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request.mode === 'navigate' ? './' : e.request, c)); } return r; };
  // The page comes from the network when there is one, so updates arrive; hashed files never change.
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).then(save).catch(() => caches.match('./')));
  else e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then(save)));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then((w) => (w[0] ? w[0].focus() : clients.openWindow('./'))));
});
