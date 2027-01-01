/**
 * Keeps the app itself in the browser, so it opens without a connection. What it
 * shows is kept elsewhere: the Bibles in behind/packs.ts and your study in
 * behind/study.ts. The build puts the list of files in.
 */
const FILES = [/* files */];
const CACHE = 'bible-cli app';

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // a file's name changes when what's in it does, so one that's here already is the right one
      const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
      await cache.addAll(FILES.filter((f) => !f.startsWith('/assets/') || !have.has(f)).map((f) => new Request(f, { cache: f.startsWith('/assets/') ? 'default' : 'reload' })));
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const now = new Set(FILES);
      for (const r of await cache.keys()) if (!now.has(new URL(r.url).pathname)) await cache.delete(r);
      await self.clients.claim();
    })(),
  );
});

/** The newest page when there's a connection, and the one that's kept when there isn't, or it's slow. */
async function page(request) {
  const kept = await caches.match('/', { cacheName: CACHE });
  const fresh = fetch(request).then((r) => (r.ok || !kept ? r : kept));
  if (!kept) return fresh;
  const slow = new Promise((done) => setTimeout(() => done(kept), 3000));
  return Promise.race([fresh.catch(() => kept), slow]);
}
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') return e.respondWith(page(request));
  if (FILES.includes(url.pathname)) e.respondWith(caches.match(url.pathname, { cacheName: CACHE }).then((r) => r ?? fetch(request)));
});
