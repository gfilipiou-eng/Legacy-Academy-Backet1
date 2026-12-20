self.addEventListener('install', function() {
    self.skipWaiting();
});

self.addEventListener('activate', function(event) {
    event.waitUntil(self.clients.claim());
});

// Satisfies PWA install criteria on Chrome/Android without locking stale bundles
self.addEventListener('fetch', function(event) {
    if (event.request.method === 'GET' && event.request.url.startsWith(self.location.origin)) {
        event.respondWith(
            fetch(event.request).catch(() => caches.match(event.request))
        );
    }
});

self.addEventListener('push', function(event) {
    let data = {};
    if (event.data) {
        try {
            data = event.data.json();
        } catch {
            try {
                data = { title: 'Legacy', body: event.data.text() };
            } catch {
                data = { title: 'Legacy', body: 'New activity' };
            }
        }
    }

    const title = data.title || 'Legacy';
    const targetUrl = (data.data && data.data.url) || data.url || '/';

    const options = {
        body: data.body || '',
        icon: data.icon || '/Applogo.png?v=20261213b',
        badge: data.badge || '/favicon.png?v=20261213b',
        vibrate: [180, 70, 180],
        timestamp: data.timestamp || Date.now(),
        renotify: Boolean(data.tag ? (data.renotify !== false) : false),
        ...(data.tag ? { tag: String(data.tag) } : {}),
        ...(data.image ? { image: String(data.image) } : {}),
        data: {
            ...(data.data || {}),
            url: targetUrl,
        },
    };

    event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function(event) {
    event.notification.close();

    const rawUrl = (event.notification.data && event.notification.data.url) || '/';
    const absoluteUrl = new URL(rawUrl, self.location.origin).href;
    const notifData = event.notification.data || {};

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
            for (let i = 0; i < clientList.length; i++) {
                const client = clientList[i];
                if (client.url && client.url.startsWith(self.location.origin)) {
                    try {
                        client.postMessage({
                            type: 'LEGACY_PUSH_OPEN',
                            url: rawUrl,
                            data: notifData,
                        });
                    } catch {
                        // Fallback to navigate
                    }
                    if ('focus' in client) {
                        await client.focus();
                    }
                    if ('navigate' in client && client.url !== absoluteUrl) {
                        try {
                            await client.navigate(absoluteUrl);
                        } catch {
                            // Ignore navigate error if already handled via postMessage
                        }
                    }
                    return;
                }
            }
            if (clients.openWindow) {
                return clients.openWindow(absoluteUrl);
            }
        })
    );
});
