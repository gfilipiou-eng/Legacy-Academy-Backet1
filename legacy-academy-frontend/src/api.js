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
    timeout: 35000,
});

// Single deduplicated Render wake-up ping so cold-start bursts share one probe
let wakePromise = null;
let lastWakeSuccessAt = 0;

export const wakeBackend = ({ force = false } = {}) => {
    if (typeof window === "undefined") return Promise.resolve(false);
    if (!force && Date.now() - lastWakeSuccessAt < 60000) return Promise.resolve(true);
    if (wakePromise) return wakePromise;

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 30000) : null;

    wakePromise = fetch(`${API_BASE_URL}/health?t=${Date.now()}`, {
        method: "GET",
        cache: "no-store",
        signal: controller?.signal,
    })
        .then(async (res) => {
            if (!res.ok) return false;
            try {
                const data = await res.json();
                if (data?.dbReady !== false) {
                    lastWakeSuccessAt = Date.now();
                    return true;
                }
                return false;
            } catch {
                lastWakeSuccessAt = Date.now();
                return true;
            }
        })
        .catch(() => false)
        .finally(() => {
            if (timer) clearTimeout(timer);
            wakePromise = null;
        });

    return wakePromise;
};

const isTransientRenderError = (error) => {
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

API.interceptors.request.use((config) => {
    const token = getSafeToken();
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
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
        updateServerClockOffset(response);
        return response;
    },
    async (error) => {
        const config = error?.config;

        // Auto-retry safe idempotent GET requests when Render is waking up or MongoDB is connecting
        if (config && isTransientRenderError(error)) {
            const method = String(config.method || "get").toLowerCase();
            const isRetryable = method === "get" && config._disableAutoRetry !== true;
            const maxRetries = typeof config._maxRetries === "number" ? config._maxRetries : 3;
            const attempt = config._retryCount || 0;

            if (isRetryable && attempt < maxRetries) {
                config._retryCount = attempt + 1;
                const delayMs = [1500, 3000, 5000][attempt] || 5000;
                // Trigger wake-up probe in parallel with backoff wait
                wakeBackend({ force: true }).catch(() => {});
                await new Promise((resolve) => setTimeout(resolve, delayMs));
                return API.request(config);
            }
        }

        if (error.response && error.response.status === 401) {
            const url = error.config?.url || '';
            if (!url.includes('/auth/login') && !url.includes('/auth/register') && !isPublicRouteLocation()) {
                console.warn('[AUTH] Session expired or invalid token. Logging out...');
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
