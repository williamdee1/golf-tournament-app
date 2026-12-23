// Lets the app open with no signal: keeps the page, its script, fonts and icons on the device.
// Tournament data isn't handled here (see src/services/tournamentStore.ts), nor are any requests to the server.

const CACHE = 'caddie-2';
const CORE = [
  '/manifest.json',
  '/fonts/inter-latin.woff2',
  '/fonts/inter-latin-ext.woff2',
  '/fonts/cormorant-latin.woff2',
  '/fonts/cormorant-latin-ext.woff2',
  '/icons/icon-192.png',
];
const NETWORK_WAIT_MS = 3000;

const isAppFile = (url) => url.origin === self.location.origin && /^\/(_expo|assets|fonts|icons)\//.test(url.pathname);

// Stores the page only once the script it needs is stored too, so the saved pair always works together,
// then drops scripts from earlier versions
const storePage = async (response) => {
  if (!response.ok || !(response.headers.get('content-type') || '').includes('text/html')) return;
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const scripts = [...html.matchAll(/(?:src|href)="(\/_expo\/[^"]+)"/g)].map((match) => match[1]);
  await Promise.all(scripts.map(async (path) => (await cache.match(path)) || cache.add(path)));
  await cache.put('/', response);
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/_expo/') && !scripts.includes(pathname)) await cache.delete(request);
  }
};

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    await storePage(await fetch('/', { cache: 'no-cache' }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

// On a first visit the page loads its files before this is running, so it sends the list over to be stored
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'store-files') return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(event.data.urls
      .filter((url) => isAppFile(new URL(url)))
      .map(async (url) => (await cache.match(url)) || cache.add(url).catch(() => {})));
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // The page: the latest from the network, or the saved copy if there's no signal (or it's very slow)
  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    const network = fetch(request);
    event.waitUntil(network.then((response) => storePage(response.clone())).catch(() => {}));
    event.respondWith((async () => {
      const saved = await caches.match('/');
      if (!saved) return network;
      const tooSlow = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS, null));
      const response = await Promise.race([network, tooSlow]).catch(() => null);
      return response && response.ok ? response : saved;
    })());
    return;
  }

  if (isAppFile(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const saved = await cache.match(request);
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok) event.waitUntil(cache.put(request, response.clone()));
      return response;
    })());
  }
});
