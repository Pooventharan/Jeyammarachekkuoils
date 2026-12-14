/* Jeyam Marachekku Oils service worker.
 *
 * Privacy rule: customer, order and admin traffic is NETWORK-ONLY. Nothing under /api, /checkout, /order or /admin
 * is ever read from or written to any cache. The only thing shown for those pages when offline is the generic
 * /offline page. Only public, non-sensitive things are cached: the shop shell, product pages, and static files.
 * Bump VERSION to retire old caches.
 */
const VERSION = 'v2';
const STATIC = `jm-static-${VERSION}`;
const RUNTIME = `jm-runtime-${VERSION}`;
const OFFLINE = '/offline';
const PRECACHE = [OFFLINE, '/favicon.svg', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

// Keep in sync with src/middleware.ts.
const PRIVATE = [/^\/api(\/|$)/, /^\/checkout(\/|$)/, /^\/order(\/|$)/, /^\/admin(\/|$)/];
const isPrivate = (path) => PRIVATE.some((re) => re.test(path.replace(/\/{2,}/g, '/')));
const PUBLIC_PAGES = /^\/($|products\/[a-z0-9-]+$|credits$)/;
const STATIC_FILES = /^\/(_astro|images|icons|uploads\/products)\//;
const MAX_PAGES = 30, MAX_FILES = 80;

const cacheable = (res) =>
  res && res.status === 200 && (res.type === 'basic' || res.type === 'default') && !/no-store|private/i.test(res.headers.get('cache-control') || '');

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC);
    await cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })));
    // Also keep the stylesheet the offline page needs.
    const html = await (await cache.match(OFFLINE)).clone().text();
    const assets = [...new Set(html.match(/\/_astro\/[^"')\s>]+/g) || [])];
    await Promise.all(assets.map((a) => cache.add(new Request(a, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== STATIC && name !== RUNTIME) await caches.delete(name);
    await self.clients.claim();
  })());
});

const offlineResponse = async () =>
  (await caches.match(OFFLINE)) || new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } });

async function networkFirstPage(request, path) {
  try {
    const res = await fetch(request);
    if (PUBLIC_PAGES.test(path) && cacheable(res)) {
      const cache = await caches.open(RUNTIME);
      await cache.put(request, res.clone());
      await trim(RUNTIME, MAX_PAGES);
    }
    return res;
  } catch {
    if (PUBLIC_PAGES.test(path)) { const hit = await (await caches.open(RUNTIME)).match(request); if (hit) return hit; }
    return offlineResponse();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (cacheable(res)) { await cache.put(request, res.clone()); await trim(RUNTIME, MAX_FILES + MAX_PAGES); }
  return res;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(request);
  const refresh = fetch(request).then((res) => { if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone()); return res; });
  return hit || refresh;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return; // never touch POST/PATCH: orders, logins, uploads go straight to the network
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    // Web fonts only; every other third-party request is left alone.
    if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') event.respondWith(staleWhileRevalidate(request));
    return;
  }

  if (isPrivate(url.pathname)) {
    // Network only. If the device is offline, show the generic page; never a stored copy.
    if (request.mode === 'navigate') event.respondWith(fetch(request).catch(offlineResponse));
    return;
  }

  if (request.mode === 'navigate') { event.respondWith(networkFirstPage(request, url.pathname)); return; }
  if (STATIC_FILES.test(url.pathname) || url.pathname === '/favicon.svg') event.respondWith(cacheFirst(request));
});
