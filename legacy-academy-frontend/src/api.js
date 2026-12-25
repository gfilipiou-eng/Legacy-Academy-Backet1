import axios from "axios";

export const getSafeToken = () => {
    let t = window.__AUTH_TOKEN__;
    if (!t || t === "undefined" || t === "null") {
        try { t = localStorage.getItem("token"); } catch(e) {}
    }
    if (!t || t === "undefined" || t === "null") {
        const match = document.cookie.match(/(^| )legacy_token=([^;]+)/);
        if (match) t = match[2];
    }
    if (t === "undefined" || t === "null") t = null;
    window.__AUTH_TOKEN__ = t;
    return t;
};

export const setSafeToken = (token) => {
    window.__AUTH_TOKEN__ = token;
    try { document.cookie = `legacy_token=${token}; path=/; max-age=31536000`; } catch(e) {}
    try { localStorage.setItem("token", token); } catch(e) {
            try {
                localStorage.removeItem('cached_posts');
                localStorage.removeItem('cached_messages');
                localStorage.removeItem('cached_users');
                localStorage.setItem("token", token);
            } catch(err) {}
    }
};

export const removeSafeToken = () => {
    window.__AUTH_TOKEN__ = null;
    try { document.cookie = `legacy_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`; } catch(e) {}
    try { localStorage.removeItem("token"); } catch(e) {}
};

const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
const API_BASE_URL = isLocal ? "http://localhost:5000/api" : "https://legacy-academy-backet1.onrender.com/api";

const API = axios.create({
    baseURL: API_BASE_URL,
    timeout: 45000,
});

// Single deduplicated Render wake-up engine with status subscribers & MongoDB readiness polling
let wakePromise = null;
let lastWakeSuccessAt = 0;
let backendStatus = "idle"; // 'idle' | 'waking' | 'ready' | 'offline'
const statusListeners = new Set();

const setBackendStatus = (next) => {
    if (backendStatus === next) return;
    backendStatus = next;
    statusListeners.forEach((cb) => {
        try { cb(next); } catch {}
    });
};

export const getBackendStatus = () => backendStatus;

export const subscribeBackendStatus = (cb) => {
    if (typeof cb !== "function") return () => {};
    statusListeners.add(cb);
    return () => statusListeners.delete(cb);
};

const probeHealthOnce = async (timeoutMs = 20000) => {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
        const res = await fetch(`${API_BASE_URL}/health?t=${Date.now()}`, {
            method: "GET",
            mode: "cors",
            cache: "no-store",
            keepalive: true,
            signal: controller?.signal,
        });
        if (!res.ok) return { reachable: true, ready: false };
        try {
            const data = await res.json();
            return { reachable: true, ready: data?.dbReady !== false };
        } catch {
            return { reachable: true, ready: true };
        }
    } catch {
        return { reachable: false, ready: false };
    } finally {
        if (timer) clearTimeout(timer);
    }
};

export const wakeBackend = ({ force = false, maxWaitMs = 55000 } = {}) => {
    if (typeof window === "undefined") return Promise.resolve(false);
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setBackendStatus("offline");
        return Promise.resolve(false);
    }
    if (!force && Date.now() - lastWakeSuccessAt < 45000) return Promise.resolve(true);
    if (wakePromise) return wakePromise;

    if (backendStatus !== "ready") {
        setBackendStatus("waking");
    }

    const startedAt = Date.now();
    wakePromise = (async () => {
        // Reuse the ultra-early inline HTML <head> wake probe on initial boot if fresh
        const earlyPromise = window.__EARLY_WAKE_PROMISE__;
        const earlyStarted = window.__EARLY_WAKE_STARTED_AT__ || 0;
        if (earlyPromise && Date.now() - earlyStarted < 30000) {
            window.__EARLY_WAKE_PROMISE__ = null;
            try {
                const earlyData = await Promise.race([
                    earlyPromise,
                    new Promise((resolve) => setTimeout(() => resolve(null), 12000)),
                ]);
                if (earlyData && earlyData.dbReady !== false) {
                    lastWakeSuccessAt = Date.now();
                    setBackendStatus("ready");
                    return true;
                }
            } catch {}
        }

        let attempt = 0;
        while (Date.now() - startedAt < maxWaitMs) {
            if (typeof navigator !== "undefined" && navigator.onLine === false) {
                setBackendStatus("offline");
                return false;
            }
            const remaining = Math.max(4000, maxWaitMs - (Date.now() - startedAt));
            const result = await probeHealthOnce(Math.min(18000, remaining));
            if (result.ready) {
                lastWakeSuccessAt = Date.now();
                setBackendStatus("ready");
                return true;
            }
            setBackendStatus("waking");
            attempt += 1;
            const waitMs = result.reachable ? 1200 : Math.min(1200 + attempt * 600, 3500);
            if (Date.now() - startedAt + waitMs >= maxWaitMs) break;
            await new Promise((resolve) => setTimeout(resolve, waitMs));
        }

        setBackendStatus(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "waking");
        return false;
    })().finally(() => {
        wakePromise = null;
    });

    return wakePromise;
};

export const isTransientRenderError = (error) => {
    if (!error) return false;
    if (error.code === "ERR_CANCELED") return false;
    // Network error / CORS during Render 502 waking page / timeout
    if (!error.response) return true;
    const status = error.response.status;
    return status === 502 || status === 503 || status === 504 || status === 429;
};

const isPublicRouteLocation = () => {
    try {
        const path = window.location.pathname || "";
        const params = new URLSearchParams(window.location.search || "");
        return path.startsWith("/@") || params.has("profile") || params.has("site") || params.has("postId");
    } catch {
        return false;
    }
};

export const isDesktopClient = () => {
    if (typeof window === "undefined") return false;
    const ua = typeof navigator !== "undefined" ? String(navigator.userAgent || "") : "";
    const isMobileUA = /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    if (isMobileUA) return false;
    return window.innerWidth >= 1024;
};

API.interceptors.request.use((config) => {
    const token = getSafeToken();
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    // Tag uploads with client platform so PC preserves up to 4K while mobile stays data-saving
    const method = String(config.method || "get").toLowerCase();
    const isFormData = typeof FormData !== "undefined" && config.data instanceof FormData;
    if (isFormData || (method !== "get" && method !== "head" && method !== "options")) {
        config.headers["X-Client-Platform"] = isDesktopClient() ? "desktop" : "mobile";
    }
    return config;
});

// Track approximate clock offset between client device and API server
// so online/offline checks never produce false "Online" badges on skewed phone clocks.
let serverClockOffsetMs = 0;

export const getServerNow = () => Date.now() + serverClockOffsetMs;

const updateServerClockOffset = (response) => {
    try {
        const dateHeader = response?.headers?.date || response?.headers?.['date'];
        if (!dateHeader) return;
        const parsed = Date.parse(dateHeader);
        if (!Number.isNaN(parsed)) {
            serverClockOffsetMs = parsed - Date.now();
        }
    } catch {
        // ignore header parsing errors
    }
};

API.interceptors.response.use(
    (response) => {
        lastWakeSuccessAt = Date.now();
        setBackendStatus("ready");
        updateServerClockOffset(response);
        return response;
    },
    async (error) => {
        const config = error?.config;

        // Auto-retry safe GET requests (and explicit _retryOnWake calls) when Render is waking up or MongoDB is connecting
        if (config && isTransientRenderError(error)) {
            const isOnline = typeof navigator === "undefined" || navigator.onLine !== false;
            const method = String(config.method || "get").toLowerCase();
            const isRetryable = isOnline && (method === "get" || config._retryOnWake === true) && config._disableAutoRetry !== true;
            const maxRetries = typeof config._maxRetries === "number" ? config._maxRetries : 3;
            const attempt = config._retryCount || 0;

            if (isRetryable && attempt < maxRetries) {
                config._retryCount = attempt + 1;
                const delayMs = [1200, 2500, 4500][attempt] || 4500;
                // Wait briefly or wake backend before retrying so cold starts succeed cleanly
                await Promise.race([
                    wakeBackend({ force: true, maxWaitMs: 25000 }).catch(() => false),
                    new Promise((resolve) => setTimeout(resolve, Math.max(delayMs, 18000))),
                ]);
                await new Promise((resolve) => setTimeout(resolve, Math.min(delayMs, 800)));
                return API.request(config);
            }
        }

        if (error.response && error.response.status === 401) {
            const url = error.config?.url || '';
            const hadToken = Boolean(getSafeToken());
            if (hadToken && !url.includes('/auth/login') && !url.includes('/auth/register') && !url.includes('/auth/google') && !isPublicRouteLocation()) {
                removeSafeToken();
                try { localStorage.removeItem('user'); } catch(e) {}
                window.location.href = '/';
            }
        }
        return Promise.reject(error);
    }
);

export const fetchBubbles = async () => {
    const response = await API.get("/bubbles");
    return response.data;
};

export const createBubble = async (text, imageFile) => {
    if (imageFile) {
        const formData = new FormData();
        formData.append("text", text);
        formData.append("image", imageFile);
        const response = await API.post("/bubbles", formData, {
            headers: { "Content-Type": "multipart/form-data" }
        });
        return response.data;
    } else {
        const response = await API.post("/bubbles", { text });
        return response.data;
    }
};

export const deleteBubble = async (id) => {
    const response = await API.delete(`/bubbles/${id}`);
    return response.data;
};

export default API;
