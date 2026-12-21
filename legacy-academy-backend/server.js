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
  res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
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
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true
}));

// 2. Response Compression (Smart/Fast API)
app.use(compression());

// Middleware
app.use(express.json({ limit: '500mb' })); // Essential for parsing JSON bodies + large file support
app.use(express.urlencoded({ extended: true, limit: '500mb' }));

// --- SOCKET.IO SETUP ---
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
    credentials: true
  },
  transports: ['polling', 'websocket'],
  allowEIO3: true,
  pingTimeout: 60000,
  pingInterval: 25000
});

// Map to track user status by socket ID
const userSocketMap = new Map(); // socket.id -> userId
const activeSocketsPerUser = new Map(); // Track multiple tabs/devices per user
let messageRetentionInterval = null;

app.set('io', io);

io.on('connection', (socket) => {
  console.log(`🔌 [SOCKET] New client connected: ${socket.id}`);

  socket.on('join', async (userId) => {
    socket.join(userId);
    userSocketMap.set(socket.id, userId);
    
    // Count active connections for this user
    const currentCount = activeSocketsPerUser.get(userId) || 0;
    activeSocketsPerUser.set(userId, currentCount + 1);

    console.log(`📡 [SOCKET] User ${userId} joined room: ${userId} (Active connections: ${currentCount + 1})`);

    // Update DB to current time
    await User.findByIdAndUpdate(userId, { lastSeen: new Date() });
    
    // Broadcast they are online
    io.emit('user.status', { userId, status: 'online', lastSeen: new Date() });
  });

  socket.on('ping_active', async (userId) => {
    if (userId) {
       await User.findByIdAndUpdate(userId, { lastSeen: new Date() });
    }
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

  socket.on('logout', async (userId) => {
    if (userId) {
      activeSocketsPerUser.set(userId, 0);
      const offlineTime = new Date(Date.now() - 600000); // 10 mins ago
      await User.findByIdAndUpdate(userId, { lastSeen: offlineTime }); 
      io.emit('user.status', { userId, status: 'offline', lastSeen: offlineTime });
    }
  });

  socket.on('disconnect', async (reason) => {
    const userId = userSocketMap.get(socket.id);
    if (userId) {
      // Decrease active connections count
      const currentCount = activeSocketsPerUser.get(userId) || 1;
      const newCount = currentCount - 1;
      activeSocketsPerUser.set(userId, newCount);

      userSocketMap.delete(socket.id);

      // Only mark as offline if this was their LAST active connection (e.g. no other tabs open)
      if (newCount <= 0) {
        activeSocketsPerUser.delete(userId);
        const offlineTime = new Date(Date.now() - 600000); // 10 mins ago guaranteed offline
        await User.findByIdAndUpdate(userId, { lastSeen: offlineTime });
        io.emit('user.status', { userId, status: 'offline', lastSeen: offlineTime });
      }
    }
    console.log(`🔌 [SOCKET] Client disconnected: ${socket.id} Reason: ${reason}`);
  });
});

// DB Connection with auto-retry and readiness guard (prevents cold-start profile 404/500 on Render)
let activeConnectPromise = null;
const connectMongo = async () => {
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
  res.status(200).json({
    status: "alive",
    dbReady: mongoose.connection.readyState === 1,
    timestamp: new Date().toISOString()
  });
});

app.get("/api/health", (req, res) => {
  res.status(200).json({
    status: "healthy",
    deployed: "V23 (Exact Real-App Localized Push Notifications & Deep Links)",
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
server.listen(PORT, () => {
  console.log("🟢 Server initialization started...");
  console.log(`🚀 DEPLOYMENT VERSION: V23 (Exact Real-App Localized Push Notifications & Deep Links)`);
  console.log(`Backend server is running on port ${PORT}!`);

  // Self keep-alive pulse on Render so the instance stays warm longer
  if (process.env.RENDER || process.env.NODE_ENV === 'production') {
    const keepAliveUrl = process.env.RENDER_EXTERNAL_URL
      ? `${process.env.RENDER_EXTERNAL_URL.replace(/\/$/, '')}/api/health`
      : 'https://legacy-academy-backet1.onrender.com/api/health';
    const keepAliveInterval = setInterval(() => {
      fetch(keepAliveUrl).catch(() => {});
    }, 10 * 60 * 1000);
    keepAliveInterval.unref?.();
  }
});
