import { io } from "socket.io-client";
import { wakeBackend } from "./api";

const SOCKET_URL = "https://legacy-academy-backet1.onrender.com";

// Connect WebSocket-first to avoid Render HTTP polling 400 ("Session ID unknown") errors
// during restarts, cold starts, or multi-hop proxy routing; gracefully fall back to polling if needed.
const socket = io(SOCKET_URL, {
    transports: ["websocket", "polling"],
    upgrade: true,
    rememberUpgrade: true,
    timeout: 25000,
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    randomizationFactor: 0.4,
    withCredentials: false,
});

let lastWakeTriggerAt = 0;

socket.on("connect", () => {
    lastWakeTriggerAt = 0;
});

socket.on("disconnect", () => {
    // Reconnection handled automatically by Socket.IO
});

socket.on("connect_error", (error) => {
    const msg = String(error?.message || "");
    // Reset transport cleanly on stale polling session ID (400) so it reconnects fresh via WebSocket
    if (msg.includes("400") || msg.toLowerCase().includes("session id")) {
        try {
            socket.io.engine?.close?.();
        } catch {
            // ignore
        }
    }
    // Kick Render wake-up probe (throttled) whenever socket fails during cold start / proxy restart
    if (Date.now() - lastWakeTriggerAt > 12000 && (typeof navigator === "undefined" || navigator.onLine !== false)) {
        lastWakeTriggerAt = Date.now();
        wakeBackend({ force: true }).catch(() => {});
    }
});

// Immediately wake & reconnect after sleep/wake or network changes across PC, Mac, iOS, and Android
if (typeof window !== "undefined") {
    const ensureReconnect = () => {
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        wakeBackend().catch(() => {});
        if (!socket.connected) {
            try { socket.connect(); } catch {}
        }
    };
    window.addEventListener("online", ensureReconnect);
    window.addEventListener("pageshow", ensureReconnect);
}

export default socket;
