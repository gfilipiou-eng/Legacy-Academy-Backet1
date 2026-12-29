self.addEventListener('install', function() {
    self.skipWaiting();
});

self.addEventListener('activate', function(event) {
    event.waitUntil(self.clients.claim());
});

// Satisfies PWA install criteria on Chrome/Android without locking stale bundles
self.addEventListener('fetch', function(event) {
    const req = event.request;
    if (req.method !== 'GET') return;
    if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;

    let url;
    try {
        url = new URL(req.url);
    } catch {
        return;
    }

    if (url.origin !== self.location.origin) return;
    // Never intercept Vercel platform scripts, SW itself, or internal SW state keys
    if (
        url.pathname.startsWith('/_vercel/') ||
        url.pathname === '/sw.js' ||
        url.pathname.startsWith('/__legacy_')
    ) {
        return;
    }

    event.respondWith(
        fetch(req).catch(async () => {
            try {
                const cached = await caches.match(req);
                if (cached) return cached;
            } catch {
                // Ignore Cache API errors in restricted private browsing
            }
            if (req.mode === 'navigate') {
                return new Response(
                    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Legacy</title><style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#000;color:#fff;font-family:system-ui,sans-serif;text-align:center;padding:24px}button{margin-top:16px;padding:10px 20px;border-radius:999px;border:1px solid rgba(255,255,255,.25);background:#fff;color:#000;font-weight:700;cursor:pointer}</style></head><body><h2>Connection unavailable</h2><p style="opacity:.65;max-width:300px">Check your internet connection and try again.</p><button onclick="location.reload()">Retry</button></body></html>',
                    {
                        status: 503,
                        statusText: 'Service Unavailable',
                        headers: { 'Content-Type': 'text/html; charset=utf-8' },
                    }
                );
            }
            return Response.error();
        })
    );
});

const SW_STATE_CACHE = 'legacy-sw-state-v1';
const ACTIVE_USER_KEY = '/__legacy_active_user__';
const PENDING_LINK_KEY = '/__legacy_pending_link__';

// iOS relaunches an installed PWA at its start_url and can drop the notification URL,
// so the target deep link is persisted here and pulled by the app once it boots.
const setPendingLink = async (url) => {
    try {
        const cache = await caches.open(SW_STATE_CACHE);
        await cache.put(PENDING_LINK_KEY, new Response(String(url || ''), { headers: { 'Content-Type': 'text/plain' } }));
    } catch {
        // Ignore Cache API errors in restricted private browsing
    }
};

const consumePendingLink = async () => {
    try {
        const cache = await caches.open(SW_STATE_CACHE);
        const res = await cache.match(PENDING_LINK_KEY);
        if (!res) return '';
        const value = (await res.text()).trim();
        await cache.delete(PENDING_LINK_KEY);
        return value === '/' ? '' : value;
    } catch {
        return '';
    }
};

const setStoredActiveUser = async (userId) => {
    try {
        const cache = await caches.open(SW_STATE_CACHE);
        const value = userId ? String(userId) : '__LOGGED_OUT__';
        await cache.put(ACTIVE_USER_KEY, new Response(value, { headers: { 'Content-Type': 'text/plain' } }));
    } catch {
        // Ignore Cache API errors in restricted private browsing
    }
};

const getStoredActiveUser = async () => {
    try {
        const cache = await caches.open(SW_STATE_CACHE);
        const res = await cache.match(ACTIVE_USER_KEY);
        if (!res) return null; // Not initialized yet
        return (await res.text()).trim();
    } catch {
        return null;
    }
};

self.addEventListener('message', function(event) {
    const data = event.data || {};
    if (data.type === 'LEGACY_SET_ACTIVE_USER') {
        event.waitUntil(setStoredActiveUser(data.userId || null));
        return;
    }
    if (data.type === 'LEGACY_GET_PENDING_LINK') {
        const port = event.ports && event.ports[0];
        event.waitUntil((async () => {
            const url = await consumePendingLink();
            if (port) {
                try { port.postMessage({ type: 'LEGACY_PENDING_LINK', url }); } catch {}
            }
        })());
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
    const recipientUserId = data.data && data.data.recipientUserId ? String(data.data.recipientUserId) : null;

    const options = {
        body: data.body || '',
        icon: data.icon || '/Applogo.png?v=20261228a',
        badge: data.badge || '/favicon.png?v=20261228b',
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

    event.waitUntil(
        getStoredActiveUser().then((activeUserId) => {
            // Drop pushes intended for logged-out or different accounts on this device
            if (activeUserId === '__LOGGED_OUT__') return undefined;
            if (activeUserId && recipientUserId && activeUserId !== recipientUserId) return undefined;
            return self.registration.showNotification(title, options);
        })
    );
});

self.addEventListener('notificationclick', function(event) {
    event.notification.close();

    const rawUrl = (event.notification.data && event.notification.data.url) || '/';
    const absoluteUrl = new URL(rawUrl, self.location.origin).href;
    const notifData = event.notification.data || {};

    event.waitUntil((async () => {
        let clientList = [];
        try {
            clientList = await clients.matchAll({ type: 'window', includeUncontrolled: true });
        } catch {
            clientList = [];
        }

        const sameOriginClients = clientList.filter((c) => c.url && c.url.startsWith(self.location.origin));

        if (sameOriginClients.length) {
            const client = sameOriginClients[0];
            // Bring the running app to the foreground and route the deep link in-app (no reload = no cold-start failure)
            try { await client.focus(); } catch {}
            try {
                client.postMessage({
                    type: 'LEGACY_PUSH_OPEN',
                    url: rawUrl,
                    data: notifData,
                });
                return;
            } catch {
                // If messaging the live client fails, fall back to navigation below
            }
            try {
                await client.navigate(absoluteUrl);
            } catch {
                // Ignore navigate error
            }
            return;
        }

        // Cold start: iOS relaunches the installed app at its start_url and can drop the
        // notification URL, so persist the target link for the app to pull on boot.
        await setPendingLink(rawUrl);

        if (clients.openWindow) {
            return clients.openWindow(absoluteUrl);
        }
    })());
});
