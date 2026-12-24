const CACHE_NAME = 'workout-vault-v107';
const APP_SHELL = [
    '/app/',
    '/app/index.html',
    '/app/style.css',
    '/app/app.js',
    '/app/manifest.json',
    '/app/icon.svg'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(APP_SHELL))
            .catch(() => {})
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    if (
        event.request.method !== 'GET' ||
        url.pathname.startsWith('/workouts') ||
        url.pathname.startsWith('/coach') ||
        url.pathname.startsWith('/nutrition') ||
        url.pathname.startsWith('/exercises') ||
        url.pathname.startsWith('/auth') ||
        url.pathname.startsWith('/api')
    ) {
        return;
    }

    event.respondWith(
        fetch(event.request, { cache: 'no-store' })
            .then((response) => {
                if (response && response.ok) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                }
                return response;
            })
            .catch(() =>
                caches.match(event.request, { ignoreSearch: true }).then((cached) => {
                    if (cached) return cached;
                    if (event.request.mode === 'navigate') {
                        return caches.match('/app/index.html') || caches.match('/app/');
                    }
                    return new Response('Offline', { status: 503 });
                })
            )
    );
});
