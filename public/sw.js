const CACHE_NAME = 'hanvika-public-v1';
const CORE_ASSETS = [
    '/',
    '/manifest.webmanifest',
    '/images/icon-192.png',
    '/images/icon-512.png',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(CORE_ASSETS))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key.startsWith('hanvika-public-') && key !== CACHE_NAME)
                    .map((key) => caches.delete(key)),
            ))
            .then(() => self.clients.claim()),
    );
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    const url = new URL(request.url);

    if (request.method !== 'GET' || url.origin !== self.location.origin
        || url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) {
        return;
    }

    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request).then(async (response) => {
                if (url.pathname === '/' && response.ok) {
                    await caches.open(CACHE_NAME).then((cache) => cache.put('/', response.clone()));
                }
                return response;
            }).catch(async () => (await caches.match('/')) || Response.error()),
        );
        return;
    }

    if (/\.(?:css|js|png|gif|svg|ico|webmanifest)$/i.test(url.pathname)) {
        event.respondWith(fetch(request).then(async (response) => {
            if (response.ok) {
                await caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, response.clone()));
            }
            return response;
        }).catch(async () => {
            const cached = await caches.match(url.pathname);
            return cached || Response.error();
        }));
    }
});