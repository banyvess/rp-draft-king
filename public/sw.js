/* RP DRAFT KING service worker
 * - Makes the app open with no internet (Offline and Vs AI modes keep working).
 * - Never caches Supabase (login, online games, chat, leaderboard are always live).
 * - Leaves the offline music cache ('rpdk-music-v1') alone.
 * Bump VERSION to force every phone to drop the old app files.
 */
const VERSION = 'v1';
const APP_CACHE = `rpdk-app-${VERSION}`;
const FONT_CACHE = 'rpdk-fonts-v1';
const APP_SHELL = ['/', '/index.html', '/manifest.json', '/favicon.svg', '/icon-192x192.png', '/icon-512x512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('rpdk-app-') && k !== APP_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request) {
  const cache = await caches.open(APP_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put('/index.html', response.clone());
    return response;
  } catch {
    return (await cache.match('/index.html')) || (await cache.match('/')) || Response.error();
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(APP_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Google Fonts: keep a copy so the app looks right offline.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request, FONT_CACHE));
    return;
  }

  // Everything else from other sites (Supabase, music files…) goes straight to the network.
  if (url.origin !== self.location.origin) return;

  // Pages: newest version when online, saved copy when offline.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }

  // Built files have a hash in their name, so they never change: cache forever.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request, APP_CACHE));
    return;
  }

  // Never cache the service worker itself or Android's app-link file.
  if (url.pathname === '/sw.js' || url.pathname.startsWith('/.well-known/')) return;

  event.respondWith(staleWhileRevalidate(request));
});
