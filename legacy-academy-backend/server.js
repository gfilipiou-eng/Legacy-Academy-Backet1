import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import userRoute from "./routes/users.js";
import authRoute from "./routes/auth.js";
import postRoute from "./routes/posts.js";
import cartelRoute from "./routes/cartels.js";
import messageRoute from "./routes/messages.js";
import bubbleRoute from "./routes/bubbles.js";
import Message from "./models/Message.js";
import User from "./models/User.js";
import { verifyToken } from "./middleware/auth.js";
import { cleanupExpiredMessages, MESSAGE_RETENTION_SWEEP_MS } from "./utils/messageRetention.js";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import compression from 'compression';
import rateLimit from 'express-rate-limit';

import http from 'http';
import { Server } from 'socket.io';

// Load env vars
dotenv.config();

// Fix __dirname for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// --- MANDATORY MANUAL CORS HEADERS FIRST ---
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With,X-Client-Platform');
  res.header('Access-Control-Expose-Headers', 'Date,Retry-After');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// --- SMART & SECURE MIDDLEWARES ---

// 0. Enable CORS first!
app.use(cors({
  origin: (origin, callback) => callback(null, true),
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Client-Platform"],
  credentials: true
}));

// 2. Response Compression (Smart/Fast API)
app.use(compression());

// Middleware
app.use(express.json({ limit: '500mb' })); // Essential for parsing JSON bodies + large file support
app.use(express.urlencoded({ extended: true, limit: '500mb' }));

// --- SOCKET.IO SETUP ---
const server = http.createServer(app);
// Allow reverse proxies / Render to keep persistent HTTP connections alive cleanly (prevents spurious 502 resets)
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

const io = new Server(server, {
  cors: {
    origin: (origin, callback) => callback(null, true),
    methods: ["GET", "POST"],
    credentials: true
  },
  transports: ['websocket', 'polling'],
  allowEIO3: true,
  cookie: false,
  pingTimeout: 18000,
  pingInterval: 15000
});

// Track authoritative foreground sockets & active heartbeats per user
const userSocketMap = new Map(); // socket.id -> userId string
const activeSocketsPerUser = new Map(); // userId string -> Set<socket.id>
const activeHeartbeats = new Map(); // userId string -> last client activity signal ms (join / ping_active / HTTP heartbeat)
const HEARTBEAT_ONLINE_WINDOW_MS = 45000;
let messageRetentionInterval = null;

// Online is derived from fresh client ACTIVITY, not from a socket merely existing on the
// server. A backgrounded/suspended app throttles its timers, so it stops sending signals
// and goes offline here within the window even if its socket is still technically open.
const getOnlineUserIds = () => {
  const now = Date.now();
  const ids = new Set();
  for (const [uid, ts] of activeHeartbeats.entries()) {
    if (now - ts < HEARTBEAT_ONLINE_WINDOW_MS) {
      ids.add(uid);
    } else {
      activeHeartbeats.delete(uid);
    }
  }
  return ids;
};

const markUserHeartbeat = (userIdRaw) => {
  if (!userIdRaw) return false;
  const uid = String(userIdRaw).trim();
  if (!uid) return false;
  const wasOnline = getOnlineUserIds().has(uid);
  activeHeartbeats.set(uid, Date.now());
  return !wasOnline;
};

const removeSocketFromUser = async (socketId, userIdRaw, forceAllForUser = false) => {
  const uid = userIdRaw ? String(userIdRaw) : userSocketMap.get(socketId);
  userSocketMap.delete(socketId);
  if (!uid) return;

  let isNowOffline = false;
  if (forceAllForUser) {
    activeSocketsPerUser.delete(uid);
    activeHeartbeats.delete(uid);
    for (const [sid, mappedUid] of userSocketMap.entries()) {
      if (mappedUid === uid) userSocketMap.delete(sid);
    }
    isNowOffline = true;
  } else {
    const sockets = activeSocketsPerUser.get(uid);
    if (sockets) {
      sockets.delete(socketId);
      if (sockets.size === 0) {
        activeSocketsPerUser.delete(uid);
        activeHeartbeats.delete(uid);
        isNowOffline = true;
      }
    } else {
      activeHeartbeats.delete(uid);
      isNowOffline = true;
    }
  }

  if (isNowOffline) {
    const offlineTime = new Date(Date.now() - 600000); // 10 mins ago guaranteed offline
    try {
      if (mongoose.Types.ObjectId.isValid(uid)) {
        await User.findByIdAndUpdate(uid, { lastSeen: offlineTime });
      }
    } catch (err) {
      console.error('Offline status DB update failed:', err?.message);
    }
    io.emit('user.status', { userId: uid, status: 'offline', isOnline: false, lastSeen: offlineTime });
  }
};

// Periodic presence sweep: self-heals ghost "online" users whose app was killed or
// whose network dropped without a clean socket disconnect. Flips anyone without a live
// socket AND without a fresh heartbeat to offline, then broadcasts user.status.
const PRESENCE_SWEEP_INTERVAL_MS = 30000;
let presenceSweepInterval = null;

const sweepPresence = async () => {
  const now = Date.now();
  const candidates = new Set();

  // 1) Expire stale client activity -> user is no longer online
  for (const [uid, ts] of Array.from(activeHeartbeats.entries())) {
    if (now - ts >= HEARTBEAT_ONLINE_WINDOW_MS) {
      activeHeartbeats.delete(uid);
      candidates.add(uid);
    }
  }

  // 2) Prune socket ids that are no longer actually connected (room hygiene only)
  for (const [uid, sockets] of Array.from(activeSocketsPerUser.entries())) {
    for (const sid of Array.from(sockets)) {
      const live = io.sockets.sockets.get(sid);
      if (!live || live.connected !== true || userSocketMap.get(sid) !== uid) {
        sockets.delete(sid);
        userSocketMap.delete(sid);
      }
    }
    if (sockets.size === 0) {
      activeSocketsPerUser.delete(uid);
    }
  }

  if (candidates.size === 0) return;

  const offlineTime = new Date(now - 600000); // 10 mins ago = guaranteed stale
  for (const uid of candidates) {
    // Re-check right before emitting to avoid racing a just-reconnected socket
    if (getOnlineUserIds().has(uid)) continue;
    try {
      if (mongoose.Types.ObjectId.isValid(uid)) {
        await User.findByIdAndUpdate(uid, { lastSeen: offlineTime });
      }
    } catch (err) {
      console.error('Presence sweep DB update failed:', err?.message);
    }
    io.emit('user.status', { userId: uid, status: 'offline', isOnline: false, lastSeen: offlineTime });
  }
};

app.set('io', io);
app.set('getOnlineUserIds', getOnlineUserIds);
app.set('markUserHeartbeat', markUserHeartbeat);

io.on('connection', (socket) => {
  console.log(`🔌 [SOCKET] New client connected: ${socket.id}`);

  socket.on('join', async (rawUserId) => {
    if (!rawUserId) return;
    const uid = String(rawUserId).trim();
    if (!uid) return;

    const prevUid = userSocketMap.get(socket.id);
    if (prevUid && prevUid !== uid) {
      await removeSocketFromUser(socket.id, prevUid, false);
      socket.leave(prevUid);
    }

    socket.join(uid);
    userSocketMap.set(socket.id, uid);

    let sockets = activeSocketsPerUser.get(uid);
    if (!sockets) {
      sockets = new Set();
      activeSocketsPerUser.set(uid, sockets);
    }
    const wasOffline = !getOnlineUserIds().has(uid);
    sockets.add(socket.id);
    activeHeartbeats.set(uid, Date.now());

    console.log(`📡 [SOCKET] User ${uid} joined room: ${uid} (Active sockets: ${sockets.size})`);

    const now = new Date();
    try {
      if (mongoose.Types.ObjectId.isValid(uid)) {
        await User.findByIdAndUpdate(uid, { lastSeen: now });
      }
    } catch (err) {
      console.error('Join status DB update failed:', err?.message);
    }

    if (wasOffline) {
      io.emit('user.status', { userId: uid, status: 'online', isOnline: true, lastSeen: now });
    }
  });

  socket.on('ping_active', async (rawUserId) => {
    const uid = rawUserId ? String(rawUserId).trim() : userSocketMap.get(socket.id);
    if (!uid || !mongoose.Types.ObjectId.isValid(uid)) return;
    let sockets = activeSocketsPerUser.get(uid);
    if (!sockets) {
      sockets = new Set();
      activeSocketsPerUser.set(uid, sockets);
    }
    const wasOffline = !getOnlineUserIds().has(uid);
    userSocketMap.set(socket.id, uid);
    sockets.add(socket.id);
    activeHeartbeats.set(uid, Date.now());

    const now = new Date();
    try {
      await User.findByIdAndUpdate(uid, { lastSeen: now });
    } catch {
      // ignore transient DB hiccups
    }
    if (wasOffline) {
      io.emit('user.status', { userId: uid, status: 'online', isOnline: true, lastSeen: now });
    }
  });

  socket.on('presence_away', async (rawUserId) => {
    const uid = rawUserId ? String(rawUserId).trim() : userSocketMap.get(socket.id);
    if (!uid) return;
    await removeSocketFromUser(socket.id, uid, false);
  });

  socket.on('whisper.typing', ({ to, isTyping }) => {
    const fromId = userSocketMap.get(socket.id);
    if (fromId && to) {
      io.to(String(to)).emit('whisper.typing', {
        from: String(fromId),
        isTyping: Boolean(isTyping),
      });
    }
  });

  socket.on('logout', async (rawUserId) => {
    const uid = rawUserId ? String(rawUserId).trim() : userSocketMap.get(socket.id);
    if (!uid) return;
    socket.leave(uid);
    const prevUid = userSocketMap.get(socket.id);
    if (prevUid && prevUid !== uid) {
      socket.leave(prevUid);
    }
    await removeSocketFromUser(socket.id, uid, true);
  });

  socket.on('disconnect', async (reason) => {
    const uid = userSocketMap.get(socket.id);
    if (uid) {
      await removeSocketFromUser(socket.id, uid, false);
    }
    console.log(`🔌 [SOCKET] Client disconnected: ${socket.id} Reason: ${reason}`);
  });
});

let mongoListenersBound = false;
const bindMongoListeners = () => {
  if (mongoListenersBound) return;
  mongoListenersBound = true;
  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected — scheduling reconnect...');
    setTimeout(() => {
      connectMongo().catch(() => {});
    }, 2500);
  });
  mongoose.connection.on('error', (err) => {
    console.error('MongoDB runtime error:', err?.message || err);
  });
};

// DB Connection with auto-retry and readiness guard (prevents cold-start profile 404/500 on Render)
let activeConnectPromise = null;
const connectMongo = async () => {
  bindMongoListeners();
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (activeConnectPromise) return activeConnectPromise;
  if (!process.env.MONGO_URL) {
    console.warn("⚠️ MONGO_URL is not set.");
    return null;
  }

  activeConnectPromise = mongoose.connect(process.env.MONGO_URL, {
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 15000,
    socketTimeoutMS: 45000,
  })
    .then(async (conn) => {
      console.log("Connected to MongoDB");

      await cleanupExpiredMessages({ io }).catch((err) => {
        console.error("Initial message retention cleanup failed:", err);
      });

      if (!messageRetentionInterval) {
        messageRetentionInterval = setInterval(async () => {
          try {
            await cleanupExpiredMessages({ io });
          } catch (err) {
            console.error("Scheduled message retention cleanup failed:", err);
          }
        }, MESSAGE_RETENTION_SWEEP_MS);

        messageRetentionInterval.unref?.();
      }

      if (!presenceSweepInterval) {
        presenceSweepInterval = setInterval(() => {
          sweepPresence().catch((err) => {
            console.error("Presence sweep failed:", err?.message);
          });
        }, PRESENCE_SWEEP_INTERVAL_MS);

        presenceSweepInterval.unref?.();
      }
      return conn;
    })
    .catch((err) => {
      console.error("MongoDB connection error:", err?.message || err);
      setTimeout(() => {
        connectMongo().catch(() => {});
      }, 3000);
      throw err;
    })
    .finally(() => {
      activeConnectPromise = null;
    });

  return activeConnectPromise;
};

connectMongo().catch(() => {});

app.get("/", (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.status(200).json({
    status: "alive",
    dbReady: mongoose.connection.readyState === 1,
    timestamp: new Date().toISOString()
  });
});

app.get("/api/health", (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.status(200).json({
    status: "healthy",
    deployed: "V25 (Accurate Global Trending Hashtags)",
    trendingHashtags: true,
    dbReady: mongoose.connection.readyState === 1,
    timestamp: new Date(),
    uptime: process.uptime()
  });
});

// Wait briefly for MongoDB on cold-start API requests so profile/post routes don't fail right as Render wakes up
const ensureDbReady = async (req, res, next) => {
  if (mongoose.connection.readyState === 1) return next();
  try {
    await Promise.race([
      connectMongo(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB_CONNECT_TIMEOUT')), 15000))
    ]);
    if (mongoose.connection.readyState === 1) return next();
  } catch (err) {
    console.warn("DB still warming up for", req.originalUrl, err?.message || err);
  }
  res.set('Retry-After', '2');
  return res.status(503).json({
    error: "Server is waking up. Please retry in a moment.",
    code: "SERVER_WAKING"
  });
};

app.get("/api/users/me/active-connections", verifyToken, (req, res) => {
  const count = activeSocketsPerUser.get(req.user.id) || 1;
  res.json({ activeDevices: count });
});

// Routes (all protected by cold-start DB readiness guard)
app.use("/api/users", ensureDbReady, userRoute);
app.use("/api/auth", ensureDbReady, authRoute);
app.use("/api/posts", ensureDbReady, postRoute);
app.use("/api/cartels", ensureDbReady, cartelRoute);
app.use("/api/messages", ensureDbReady, messageRoute);
app.use("/api/bubbles", ensureDbReady, bubbleRoute);

const PORT = process.env.PORT || 8800;
server.listen(PORT, '0.0.0.0', () => {
  console.log("🟢 Server initialization started...");
  console.log(`🚀 DEPLOYMENT VERSION: V24 (Fast Wake & Cross-Platform Stability)`);
  console.log(`Backend server is running on port ${PORT}!`);

  // Self keep-alive pulse on Render so the instance stays warm while active.
  if (process.env.RENDER || process.env.NODE_ENV === 'production') {
    const keepAliveUrl = process.env.RENDER_EXTERNAL_URL
      ? `${process.env.RENDER_EXTERNAL_URL.replace(/\/$/, '')}/api/health`
      : 'https://legacy-academy-backet1.onrender.com/api/health';
    const pingSelf = () => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;
      fetch(keepAliveUrl, { signal: controller?.signal, cache: 'no-store' })
        .catch(() => {})
        .finally(() => { if (timer) clearTimeout(timer); });
    };
    // Wait briefly after bind so Render's router is ready before the first self-ping
    const initialPingTimer = setTimeout(pingSelf, 30000);
    initialPingTimer.unref?.();
    const keepAliveInterval = setInterval(pingSelf, 8 * 60 * 1000);
    keepAliveInterval.unref?.();
  }
});

// Prevent transient promise rejections from crashing the server into a cold start
process.on('unhandledRejection', (reason) => {
  console.error('UNHANDLED REJECTION:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('UNCAUGHT EXCEPTION:', err);
});
process.on('SIGTERM', () => {
  console.log('SIGTERM received — closing server gracefully');
  try { server.close(() => process.exit(0)); } catch { process.exit(0); }
  setTimeout(() => process.exit(0), 5000).unref?.();
});
