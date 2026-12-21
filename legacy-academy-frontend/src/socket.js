import { io } from "socket.io-client";

const SOCKET_URL = "https://legacy-academy-backet1.onrender.com";

// Connect WebSocket-first to avoid Render HTTP polling 400 ("Session ID unknown") errors
// during restarts, cold starts, or multi-hop proxy routing; gracefully fall back to polling if needed.
const socket = io(SOCKET_URL, {
    transports: ["websocket", "polling"],
    upgrade: true,
    rememberUpgrade: true,
    timeout: 20000,
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1200,
    reconnectionDelayMax: 6000,
    randomizationFactor: 0.5,
    withCredentials: false,
});

socket.on("connect", () => {
    console.log("🔌 [SOCKET] Connected:", socket.id, socket.io?.engine?.transport?.name);
});

socket.on("disconnect", (reason) => {
    console.log("🔌 [SOCKET] Disconnected:", reason);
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
});

export default socket;
