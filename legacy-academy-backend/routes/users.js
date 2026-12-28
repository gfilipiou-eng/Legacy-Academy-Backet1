import express from "express";
import mongoose from "mongoose";
import User from "../models/User.js";
import Post from "../models/Post.js";
import { verifyToken } from "../middleware/auth.js";
import upload, { handleImageUpload } from "../middleware/upload.js";
import { deleteCloudinaryFile } from "../utils/cloudinaryCleanup.js";
import { sendWebPushNotification } from "../utils/pushHelper.js";

const router = express.Router();

// Short-lived in-memory cache for global hashtag follower counts (keeps Render aggregation cheap)
let hashtagFollowCountsCache = { at: 0, data: {} };

// UPDATE PROFILE PICTURE
router.post("/profile-pic", verifyToken, handleImageUpload("image"), async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json("Agent not found.");

        // 🗑️ CLOUDINARY CLEANUP: Delete OLD profile pic before setting new one
        const oldPic = user.profilePic;

        let profilePic = user.profilePic;
        if (req.file) {
            // If Cloudinary is used, req.file.path or req.file.secure_url will be the URL
            // If disk storage is used, we need to prefix with /uploads/
            profilePic = req.file.path || `/uploads/${req.file.filename}`;
        }

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { $set: { profilePic } },
            { new: true }
        ).select("-password");

        // Delete old pic AFTER successful update (so if update fails, we don't lose the old pic)
        if (oldPic && oldPic !== profilePic) {
            deleteCloudinaryFile(oldPic).catch(() => { });
        }

        // Broadcast real-time update
        const io = req.app.get('io');
        if (io) io.emit('user.updated', updatedUser);

        res.status(200).json(updatedUser);
    } catch (err) {
        console.error("Profile Pic Update Error:", err);
        res.status(500).json(err);
    }
});

// REMOVE PROFILE PICTURE
router.delete("/profile-pic", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json("Agent not found.");

        const oldPic = user.profilePic;

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { $unset: { profilePic: "" } },
            { new: true }
        ).select("-password");

        const payload = updatedUser ? { ...updatedUser.toObject(), profilePic: "" } : null;

        if (oldPic) {
            deleteCloudinaryFile(oldPic).catch(() => { });
        }

        await Post.updateMany(
            { "comments.authorId": userId },
            { $set: { "comments.$[elem].authorProfilePic": "" } },
            { arrayFilters: [{ "elem.authorId": userId }] }
        ).catch(() => { });

        // Broadcast real-time update
        const io = req.app.get('io');
        if (io && payload) io.emit('user.updated', payload);

        res.status(200).json(payload);
    } catch (err) {
        console.error("Profile Pic Delete Error:", err);
        res.status(500).json(err);
    }
});

// REMOVE COVER PICTURE (Premium Background)
router.delete("/cover-pic", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json("Agent not found.");

        const oldPic = user.coverPic;

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { $unset: { coverPic: "" } },
            { new: true }
        ).select("-password");

        const payload = updatedUser ? { ...updatedUser.toObject(), coverPic: "" } : null;

        if (oldPic) {
            deleteCloudinaryFile(oldPic).catch(() => { });
        }

        // Broadcast real-time update
        const io = req.app.get('io');
        if (io && payload) io.emit('user.updated', payload);

        res.status(200).json(payload);
    } catch (err) {
        console.error("Cover Pic Delete Error:", err);
        res.status(500).json(err);
    }
});

// UPDATE COVER PICTURE (Premium Background)
router.post("/cover-pic", verifyToken, handleImageUpload("image"), async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json("Agent not found.");

        const oldPic = user.coverPic;
        let coverPic = user.coverPic;

        if (req.file) {
            coverPic = req.file.path || `/uploads/${req.file.filename}`;
        }

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { $set: { coverPic } },
            { new: true }
        ).select("-password");

        if (oldPic && oldPic !== coverPic) {
            deleteCloudinaryFile(oldPic).catch(() => { });
        }

        // Broadcast real-time update
        const io = req.app.get('io');
        if (io) io.emit('user.updated', updatedUser);

        res.status(200).json(updatedUser);
    } catch (err) {
        console.error("Cover Pic Update Error:", err);
        res.status(500).json(err);
    }
});

// Helper to clean up array: unique + valid user IDs
const cleanIdArray = (arr) => {
    const seen = new Set();
    return (arr || []).filter(id => {
        const strId = String(id);
        if (seen.has(strId)) return false;
        seen.add(strId);
        return true;
    });
};

// GET ALL USERS (Search)
router.get("/", verifyToken, async (req, res) => {
    try {
        // Exclude heavy businessWebsites payloads from bulk directory polls (hydrated on demand via /users/find/:id)
        const users = await User.find().select('username role profilePic coverPic isPrivate isBot followers following followRequests bio profileDescriptor founderAffiliation settings.showBadge settings.badgeColor settings.showProfileShareButton settings.hideOfficialWebsites settings.is18PlusProfile settings.language settings.website settings.theme settings.background settings.displayMode settings.zoom settings.enableGlow settings.liquidGlassIntensity settings.batterySaver settings.blur18Plus settings.cyberSFX settings.neuralNarrator settings.enableProfileZoom lastSeen missionsStreak lastMissionCompleted');
        
        // Get all valid user IDs and authoritative active foreground sockets
        const validUserIds = new Set(users.map(u => u._id.toString()));
        const getOnlineUserIds = req.app.get('getOnlineUserIds');
        const onlineSet = typeof getOnlineUserIds === 'function' ? getOnlineUserIds() : null;
        
        const mappedUsers = users.map(u => {
            const uid = u._id.toString();
            const cleanedFollowers = cleanIdArray(u.followers).filter(id => validUserIds.has(id));
            const cleanedFollowing = cleanIdArray(u.following).filter(id => validUserIds.has(id));
            const cleanedFollowRequests = cleanIdArray(u.followRequests).filter(id => validUserIds.has(id));
            const isOnline = onlineSet ? onlineSet.has(uid) : false;
            
            return {
                ...u._doc,
                isOnline,
                followers: cleanedFollowers,
                following: cleanedFollowing,
                followRequests: cleanedFollowRequests
            };
        });
        
        res.status(200).json(mappedUsers);
    } catch (err) {
        res.status(500).json([]);
    }
});

// Normalize a hashtag key to a single canonical form ("#tag", lowercase)
const normalizeHashtagKey = (raw) => {
    const clean = String(raw || '').trim().replace(/^#+/, '').trim();
    if (!clean) return '';
    return `#${clean}`.toLowerCase();
};

const computeHashtagFollowCounts = async () => {
    // Deduplicate per (user, normalizedTag) so legacy mixed-case duplicates never count a user twice
    const agg = await User.aggregate([
        { $match: { followedHashtags: { $exists: true, $ne: [] } } },
        { $unwind: "$followedHashtags" },
        {
            $project: {
                uid: "$_id",
                tag: { $toLower: { $trim: { input: { $toString: "$followedHashtags" } } } },
            },
        },
        { $match: { tag: { $ne: "" } } },
        { $group: { _id: { uid: "$uid", tag: "$tag" } } },
        { $group: { _id: "$_id.tag", count: { $sum: 1 } } },
    ]);
    const data = {};
    agg.forEach((row) => {
        if (row._id) {
            const key = normalizeHashtagKey(row._id);
            if (key) data[key] = (data[key] || 0) + row.count;
        }
    });
    return data;
};

// GET AUTHORITATIVE FOLLOWED HASHTAGS + GLOBAL COUNTS FOR LOGGED-IN USER
router.get("/hashtags/me", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const [user, counts] = await Promise.all([
            User.findById(userId).select("followedHashtags").lean(),
            (async () => {
                const now = Date.now();
                if (now - hashtagFollowCountsCache.at < 30000) {
                    return hashtagFollowCountsCache.data;
                }
                const data = await computeHashtagFollowCounts();
                hashtagFollowCountsCache = { at: now, data };
                return data;
            })(),
        ]);
        if (!user) return res.status(404).json("Agent not found.");
        const followedHashtags = [...new Set((Array.isArray(user.followedHashtags) ? user.followedHashtags : []).map(normalizeHashtagKey).filter(Boolean))];
        res.status(200).json({ followedHashtags, counts });
    } catch (err) {
        console.error("Hashtag me error:", err);
        res.status(500).json({ error: "Failed to load followed hashtags" });
    }
});

// IDEMPOTENT FOLLOW / UNFOLLOW OF A HASHTAG (accepts explicit follow: boolean to prevent double-count / toggle drift)
router.post("/hashtags/follow", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const normalized = normalizeHashtagKey(req.body?.tag);
        if (!normalized) return res.status(400).json({ error: "Tag required" });

        const user = await User.findById(userId);
        if (!user) return res.status(404).json("Agent not found.");

        const current = [...new Set(
            (Array.isArray(user.followedHashtags) ? user.followedHashtags : [])
                .map(normalizeHashtagKey)
                .filter(Boolean)
        )];
        const exists = current.includes(normalized);
        const targetFollowed = typeof req.body?.follow === 'boolean' ? req.body.follow : !exists;
        const nextFollows = targetFollowed
            ? [...new Set([...current, normalized])]
            : current.filter((t) => t !== normalized);

        user.followedHashtags = nextFollows;
        await user.save();

        hashtagFollowCountsCache = { at: 0, data: {} }; // invalidate cache on change
        const counts = await computeHashtagFollowCounts();
        hashtagFollowCountsCache = { at: Date.now(), data: counts };
        const count = Number(counts[normalized] || 0);
        res.status(200).json({ tag: normalized, followed: targetFollowed, count, followedHashtags: nextFollows });
    } catch (err) {
        console.error("Hashtag follow toggle error:", err);
        res.status(500).json({ error: "Failed to update hashtag follow" });
    }
});

// MERGE A DEVICE'S LOCAL FOLLOWS INTO THE ACCOUNT (kept for backwards compatibility)
router.post("/hashtags/sync", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const incoming = Array.isArray(req.body?.tags) ? req.body.tags : [];
        const normalized = [...new Set(incoming.map(normalizeHashtagKey).filter(Boolean))];
        if (!normalized.length) return res.status(200).json({ followedHashtags: [] });

        const user = await User.findById(userId);
        if (!user) return res.status(404).json("Agent not found.");

        const current = [...new Set(
            (Array.isArray(user.followedHashtags) ? user.followedHashtags : [])
                .map(normalizeHashtagKey)
                .filter(Boolean)
        )];
        const merged = [...new Set([...current, ...normalized])];
        if (merged.length !== current.length) {
            user.followedHashtags = merged;
            await user.save();
            hashtagFollowCountsCache = { at: 0, data: {} }; // invalidate cache on change
        }
        res.status(200).json({ followedHashtags: merged });
    } catch (err) {
        console.error("Hashtag sync error:", err);
        res.status(500).json({ error: "Failed to sync hashtag follows" });
    }
});

// GET GLOBAL FOLLOWER COUNTS FOR ALL HASHTAGS (short-lived cache keeps Render cheap)
router.get("/hashtags/follow-counts", async (req, res) => {
    try {
        const now = Date.now();
        if (now - hashtagFollowCountsCache.at < 30000) {
            return res.status(200).json(hashtagFollowCountsCache.data);
        }
        const data = await computeHashtagFollowCounts();
        hashtagFollowCountsCache = { at: now, data };
        res.status(200).json(data);
    } catch (err) {
        console.error("Hashtag follow counts error:", err);
        res.status(500).json({ error: "Failed to load hashtag counts" });
    }
});

// Helper: robust safe username/id lookup (handles @prefix, spaces, underscores, dots, URI encoding, and ObjectId)
const escapeRegex = (str) => String(str).replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
const safeDecodeParam = (raw) => {
    try {
        return decodeURIComponent(String(raw || '').replace(/\+/g, ' '));
    } catch {
        return String(raw || '').replace(/\+/g, ' ');
    }
};
const findUserByUsernameOrId = async (rawParam, { lean = true } = {}) => {
    const cleaned = safeDecodeParam(rawParam).trim().replace(/^@+/, '');
    if (!cleaned) return null;

    const orClauses = [];
    if (/^[0-9a-fA-F]{24}$/.test(cleaned)) {
        orClauses.push({ _id: cleaned });
    }
    orClauses.push({ username: { $regex: new RegExp(`^${escapeRegex(cleaned)}$`, 'i') } });

    const compact = cleaned.replace(/[\s_.]+/g, '');
    if (compact.length > 0) {
        const flexPattern = compact.split('').map(escapeRegex).join('[\\s_.]*');
        orClauses.push({ username: { $regex: new RegExp(`^${flexPattern}$`, 'i') } });
    }

    const q = User.findOne({ $or: orClauses }).select('-password');
    return lean ? q.lean() : q;
};

// Get user by username
router.get("/username/:username", async (req, res) => {
    try {
        const user = await findUserByUsernameOrId(req.params.username, { lean: true });
        if (!user) return res.status(404).json("User not found");

        if (req.query.minimal === 'true') {
            return res.status(200).json({
                _id: user._id,
                username: user.username,
                profilePic: user.profilePic,
                founderAffiliation: user.founderAffiliation
            });
        }
        
        // Filter out deleted users from followers and following lists (indexed $in query — fast on cold start)
        const [validFollowers, validFollowing] = await Promise.all([
            user.followers?.length ? User.find({ _id: { $in: user.followers } }).select('_id').lean() : Promise.resolve([]),
            user.following?.length ? User.find({ _id: { $in: user.following } }).select('_id').lean() : Promise.resolve([])
        ]);
        const validFollowerIds = new Set(validFollowers.map(u => u._id.toString()));
        const validFollowingIds = new Set(validFollowing.map(u => u._id.toString()));
        user.followers = cleanIdArray(user.followers).filter(id => validFollowerIds.has(id.toString()));
        user.following = cleanIdArray(user.following).filter(id => validFollowingIds.has(id.toString()));

        res.status(200).json(user);
    } catch (err) {
        console.error("Username profile lookup error:", err);
        res.status(500).json({ error: "Failed to fetch profile" });
    }
});

// Get public posts of a user by username for public view-only Linktree profile view
router.get("/public/posts/:username", async (req, res) => {
    try {
        const user = await findUserByUsernameOrId(req.params.username, { lean: true });
        if (!user) return res.status(404).json("Agent not found.");

        if (user.isPrivate || user.isFollowersOnly) {
            return res.status(403).json("Intel is encrypted. Profile is private.");
        }

        const posts = await Post.find({
            isStory: { $ne: true },
            cartelId: null,
            $or: [
                { author: user._id },
                { repostedBy: user._id }
            ]
        }).populate('author repostedBy', 'username profilePic role isPrivate isFollowersOnly settings').sort({ createdAt: -1 }).lean();
        res.status(200).json(posts);
    } catch (err) {
        console.error("Public posts error:", err);
        res.status(500).json([]);
    }
});

        // GET NOTIFICATIONS (with auto-heal for 'Someone' usernames)
        router.get("/notifications", verifyToken, async (req, res) => {
            try {
                const userId = req.user.id || req.user.userId;
                const user = await User.findById(userId).lean();
                if (!user) return res.status(200).json([]);

                const followers = (user.followers || []).map(id => String(id));

                // Collect IDs that need healing (stored as 'Someone' or blank)
                const needsHeal = (user.notifications || []).filter(n =>
                    n.from && (!n.fromUsername || n.fromUsername === 'Someone' || n.fromUsername === 'Unknown')
                );

                // Heal in background: look up real usernames and patch DB
                if (needsHeal.length > 0) {
                    const uniqueIds = [...new Set(needsHeal.map(n => String(n.from)))];
                    const actors = await User.find({ _id: { $in: uniqueIds } }).select('_id username profilePic role profileDescriptor').lean();
                    const actorMap = {};
                    actors.forEach(a => { actorMap[String(a._id)] = a; });

                    // Patch each broken notification in DB
                    for (const n of needsHeal) {
                        const actor = actorMap[String(n.from)];
                        if (actor) {
                            await User.updateOne(
                                { _id: userId, "notifications._id": n._id },
                                { $set: { 
                                    "notifications.$.fromUsername": actor.username, 
                                    "notifications.$.fromProfilePic": actor.profilePic || '',
                                    "notifications.$.fromRole": actor.role || 'User',
                                    "notifications.$.fromDescriptor": actor.profileDescriptor || ''
                                } }
                            );
                        }
                    }
                }

                // Re-fetch after potential healing
                const freshUser = needsHeal.length > 0 ? await User.findById(userId).lean() : user;

                const filteredNotifications = (freshUser.notifications || []).filter(n => {
            if (n.type === 'follow_request') {
                const fId = String(n.from);
                if (followers.includes(fId)) return false;
            }
            return true;
        }).map(n => ({
            ...n,
            sender: {
                _id: n.from,
                username: n.fromUsername,
                profilePic: n.fromProfilePic
            }
        }));

        res.status(200).json(filteredNotifications.reverse());
    } catch (err) {
        console.error("Get notifications error:", err);
        res.status(500).json(err);
    }
});

// FOLLOW / UNFOLLOW Logic (FACEBOOK STYLE)
router.post("/:id/follow", verifyToken, async (req, res) => {
    if (req.user.id === req.params.id) {
        return res.status(403).json("You cannot follow yourself");
    }

    try {
        const targetUser = await User.findById(req.params.id);
        const currentUser = await User.findById(req.user.id);

        if (!targetUser || !currentUser) return res.status(404).json("User not found");

        const targetId = req.params.id;
        const currentId = req.user.id;
        const io = req.app.get('io');

        // 1. UNFOLLOW IF ALREADY FOLLOWING
        if (targetUser.followers.map(id => id.toString()).includes(currentId)) {
            await targetUser.updateOne({ $pull: { followers: currentId } });
            await currentUser.updateOne({ $pull: { following: targetId } });

            const updatedTarget = await User.findById(targetId).select('-password');
            const updatedCurrent = await User.findById(currentId).select('-password');

            // 🔥 REAL-TIME SYNC: Emit updates for both users
            if (io) {
                io.emit('user.updated', updatedTarget);
                io.emit('user.updated', updatedCurrent);
            }

            return res.status(200).json({
                message: "Unfollowed",
                followers: updatedTarget.followers,
                following: updatedCurrent.following
            });
        }

        // 2. PRIVATE: send follow request
        const targetIsPrivate = !!(targetUser.isPrivate || targetUser.isFollowersOnly);
        if (targetIsPrivate) {
            const alreadyRequested = targetUser.followRequests?.some(id => String(id) === String(currentId));
            if (!alreadyRequested) {
                await targetUser.updateOne({
                    $addToSet: { followRequests: String(currentId) },
                    $push: {
                        notifications: {
                            $each: [{
                                type: 'follow_request',
                                from: String(currentId),
                                fromUsername: currentUser.username,
                                fromProfilePic: currentUser.profilePic,
                                fromRole: currentUser.role,
                                fromDescriptor: currentUser.profileDescriptor,
                                read: false,
                                createdAt: new Date()
                            }],
                            $position: 0
                        }
                    }
                });

                // 🔥 REAL-TIME NOTIF
                if (io) {
                    io.to(String(targetId)).emit('notification.received', {
                        type: 'follow_request',
                        fromUsername: currentUser.username,
                        fromProfilePic: currentUser.profilePic,
                        fromRole: currentUser.role,
                        fromDescriptor: currentUser.profileDescriptor
                    });
                    
                    sendWebPushNotification(targetId, (s) => ({
                        title: currentUser.username,
                        body: s.followRequest,
                        url: `/?tab=alerts`,
                        icon: currentUser.profilePic,
                        type: 'follow_request',
                        senderId: currentId,
                        senderUsername: currentUser.username,
                        tag: `follow-req-${currentId}`
                    })).catch(() => {});
                }
            }
            return res.status(200).json({ message: "Request sent", requested: true, followers: targetUser.followers });
        }

        // 3. PUBLIC FOLLOW (INSTANT)
        await targetUser.updateOne({
            $addToSet: { followers: String(currentId) },
            $push: {
                notifications: {
                    $each: [{
                        type: 'follow',
                        from: String(currentId),
                        fromUsername: currentUser.username,
                        fromProfilePic: currentUser.profilePic,
                        fromRole: currentUser.role,
                        fromDescriptor: currentUser.profileDescriptor,
                        read: false,
                        createdAt: new Date()
                    }],
                    $position: 0
                }
            }
        });

        // 🔥 REAL-TIME NOTIF
        if (io) {
            io.to(String(targetId)).emit('notification.received', {
                type: 'follow',
                fromUsername: currentUser.username,
                fromProfilePic: currentUser.profilePic,
                fromRole: currentUser.role,
                fromDescriptor: currentUser.profileDescriptor
            });
            
            sendWebPushNotification(targetId, (s) => ({
                title: currentUser.username,
                body: s.followed,
                url: `/@${encodeURIComponent(currentUser.username)}`,
                icon: currentUser.profilePic,
                type: 'follow',
                senderId: currentId,
                senderUsername: currentUser.username,
                tag: `follow-${currentId}`
            })).catch(() => {});
        }
        await currentUser.updateOne({ $addToSet: { following: String(targetId) } });

        const updatedTarget = await User.findById(targetId).select('-password');
        const updatedCurrent = await User.findById(currentId).select('-password');

        // 🔥 REAL-TIME SYNC: Emit updates for both users
        if (io) {
            io.emit('user.updated', updatedTarget);
            io.emit('user.updated', updatedCurrent);
        }

        return res.status(200).json({
            message: "Followed",
            following: updatedCurrent.following,
            followers: updatedTarget.followers
        });
    } catch (err) {
        res.status(500).json(err);
    }
});

// ACCEPT FOLLOW REQUEST
router.post("/requests/:requesterId/accept", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const requesterId = req.params.requesterId;
        const { notificationId } = req.body || {};
        const io = req.app.get('io');

        console.log(`[ACCEPT REQ] [LEGACY] User ${userId} processing acceptance of ${requesterId}`);

        if (!mongoose.Types.ObjectId.isValid(requesterId)) {
            return res.status(200).json({ status: "invalid_id_ignored" });
        }

        const user = await User.findById(userId);
        if (!user) return res.status(404).json("Agent not found.");

        // Force cleanup regardless of request existence (to fix stuck notifications)
        await User.findByIdAndUpdate(userId, {
            $pull: {
                followRequests: requesterId,
                notifications: {
                    $or: [
                        { _id: notificationId },
                        { from: requesterId, type: 'follow_request' },
                        { from: new mongoose.Types.ObjectId(requesterId), type: 'follow_request' }
                    ]
                }
            }
        });

        // Add follower if not already following
        if (!user.followers?.some(id => String(id) === String(requesterId))) {
            await User.findByIdAndUpdate(userId, { $addToSet: { followers: String(requesterId) } });
        }

        // Update requester
        await User.findByIdAndUpdate(requesterId, {
            $addToSet: { following: String(userId) },
            $push: {
                notifications: {
                    $each: [{
                        type: 'follow_accepted',
                        from: String(userId),
                        fromUsername: user.username,
                        fromProfilePic: user.profilePic || '',
                        fromRole: user.role,
                        fromDescriptor: user.profileDescriptor,
                        text: `Accepted your follow request.`,
                        read: false,
                        createdAt: new Date()
                    }],
                    $position: 0
                }
            }
        });

        // 🔥 REAL-TIME SYNC: Emit updates for both users
        if (io) {
            io.to(String(requesterId)).emit('notification.received', {
                type: 'follow_accepted',
                fromUsername: user.username,
                fromProfilePic: user.profilePic,
                fromRole: user.role,
                fromDescriptor: user.profileDescriptor
            });

            sendWebPushNotification(requesterId, (s) => ({
                title: user.username,
                body: s.followAccepted,
                url: `/@${encodeURIComponent(user.username)}`,
                icon: user.profilePic,
                type: 'follow_accepted',
                senderId: userId,
                senderUsername: user.username,
                tag: `follow-acc-${userId}`
            })).catch(() => {});

            const updatedReq = await User.findById(requesterId).select('-password');
            const updatedMe = await User.findById(userId).select('-password');
            io.emit('user.updated', updatedReq);
            io.emit('user.updated', updatedMe);
        }

        const finalMe = await User.findById(userId).select('-password');
        res.status(200).json({
            message: "Request Accepted",
            notifications: finalMe.notifications,
            followers: finalMe.followers,
            following: finalMe.following,
            followRequests: finalMe.followRequests
        });
    } catch (err) {
        console.error("Accept Error", err);
        // IDEMPOTENCY: If it fails, return 200 anyway to allow UI to update (assuming it was already done)
        res.status(200).json({ message: "Request processed (idempotent)", error: err.message });
    }
});

// DECLINE FOLLOW REQUEST
router.post("/requests/:requesterId/decline", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const requesterId = req.params.requesterId;
        const io = req.app.get('io');

        // Always try to cleanup, even if request missing
        const updatedMe = await User.findByIdAndUpdate(userId, {
            $pull: {
                followRequests: requesterId,
                notifications: { from: requesterId, type: 'follow_request' }
            }
        }, { new: true }).select('-password');

        if (io) io.emit('user.updated', updatedMe);

        res.status(200).json({
            message: "Request Declined",
            notifications: updatedMe.notifications,
            followRequests: updatedMe.followRequests
        });
    } catch (err) { res.status(500).json(err); }
});

// REJECT (Alias for Decline if frontend uses 'reject')
router.post("/requests/:requesterId/reject", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const requesterId = req.params.requesterId ? String(req.params.requesterId).trim() : null;
        const io = req.app.get('io');

        // Always try to cleanup
        const updatedMe = await User.findByIdAndUpdate(userId, {
            $pull: {
                followRequests: requesterId,
                notifications: { from: requesterId, type: 'follow_request' }
            }
        }, { new: true }).select('-password');

        if (io) io.emit('user.updated', updatedMe);

        res.status(200).json({
            message: "Request Rejected",
            notifications: updatedMe.notifications,
            followRequests: updatedMe.followRequests
        });
    } catch (err) {
        res.status(200).json({ status: "ignored_error" });
    }
});

// Route moved below to fix conflict

// UPDATE USER SETTINGS (Privacy, Theme, Language)
router.put("/settings", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        if (!userId) return res.status(401).json("Unauthorized - Neural Interface missing");

        console.log('Settings update request:', req.body);

        const oldUser = await User.findById(userId);
        if (!oldUser) return res.status(404).json("Agent not found in mission database");

        const updateData = {};
        Object.keys(req.body).forEach(key => {
            if (typeof req.body[key] === 'object' && req.body[key] !== null && !Array.isArray(req.body[key])) {
                Object.keys(req.body[key]).forEach(subKey => {
                    updateData[`${key}.${subKey}`] = req.body[key][subKey];
                });
            } else {
                updateData[key] = req.body[key];
            }
        });

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { $set: updateData },
            { new: true }
        ).select("-password");

        // SYNC ACROSS POSTS & COMMENTS
        const { username, profilePic } = updateData;
        if (username || profilePic) {
            const postUpdate = {};
            if (username) postUpdate["comments.$[elem].authorName"] = username;
            if (profilePic) postUpdate["comments.$[elem].authorProfilePic"] = profilePic;

            await Post.updateMany(
                { "comments.authorId": userId },
                { $set: postUpdate },
                { arrayFilters: [{ "elem.authorId": userId }] }
            );
        }

        console.log('Updated user:', updatedUser);

        // Sync to posts
        if (updateData.isPrivate !== undefined || updateData.isFollowersOnly !== undefined) {
            const pUpdate = {};
            if (updateData.isPrivate !== undefined) pUpdate.isPrivate = updateData.isPrivate;
            if (updateData.isFollowersOnly !== undefined) pUpdate.isFollowersOnly = updateData.isFollowersOnly;
            await Post.updateMany({ author: req.user.id }, { $set: pUpdate });
        }

        // Broadcast real-time update
        const io = req.app.get('io');
        if (io) io.emit('user.updated', updatedUser);

        res.status(200).json(updatedUser);
    } catch (err) {
        console.error("Settings Update Error:", err);
        res.status(500).json(err);
    }
});

// HEARTBEAT (Online Status Update)
router.put("/heartbeat", verifyToken, async (req, res) => {
    try {
        const userId = String(req.user.id || req.user.userId);
        const now = new Date();
        await User.findByIdAndUpdate(userId, { lastSeen: now });
        const markUserHeartbeat = req.app.get('markUserHeartbeat');
        const cameOnline = typeof markUserHeartbeat === 'function' ? markUserHeartbeat(userId) : false;
        if (cameOnline) {
            const io = req.app.get('io');
            if (io) io.emit('user.status', { userId, status: 'online', isOnline: true, lastSeen: now });
        }
        res.status(200).json("Heartbeat ACK");
    } catch (err) {
        res.status(500).json(err);
    }
});

// COMPLETE A DAILY MISSION - PUT BEFORE :id ROUTES!
router.post("/mission/complete", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json("User not found");

        const now = new Date();
        
        // Check if they already completed a mission today
        const todayStr = now.toISOString().split('T')[0];
        const lastCompletedStr = user.lastMissionCompleted ? new Date(user.lastMissionCompleted).toISOString().split('T')[0] : null;

        if (todayStr === lastCompletedStr) {
            return res.status(400).json({ message: "Daily limit reached. You have already completed a mission today." });
        }

        // Calculate streak
        if (user.lastMissionCompleted) {
            const lastDate = new Date(user.lastMissionCompleted);
            const diffTime = Math.abs(now - lastDate);
            const diffHours = diffTime / (1000 * 60 * 60);

            if (diffHours <= 48) {
                user.missionsStreak = (user.missionsStreak || 0) + 1;
            } else {
                user.missionsStreak = 1;
            }
        } else {
            user.missionsStreak = 1;
        }

        user.lastMissionCompleted = now;
        user.missionsCompletedCount = (user.missionsCompletedCount || 0) + 1;

        await user.save();

        const updatedUser = await User.findById(userId).select('-password');
        const io = req.app.get('io');
        if (io) {
            io.emit('user.updated', updatedUser);
        }

        res.status(200).json(updatedUser);
    } catch (err) {
        console.error("Mission Complete Error:", err);
        res.status(500).json({ error: "System failure during mission completion.", detail: err.message });
    }
});

// SIMULATED STOCK/CRYPTO SHARES SYSTEM
const getCurrentSharePrice = () => {
    const time = Date.now();
    const basePrice = 150.0;
    
    // Growth over time since June 1, 2026
    const baseTime = 1779926400000;
    const elapsedSeconds = Math.max(0, (time - baseTime) / 1000);
    // Linear growth trend (+$0.0005 per second, meaning ~$43.20 growth per day)
    const growth = elapsedSeconds * 0.0005;
    
    // Volatility fluctuations
    const wave1 = Math.sin(time / (1000 * 60 * 60 * 6)) * 8.5; // 6-hour cycle
    const wave2 = Math.cos(time / (1000 * 60 * 60 * 24)) * 15.0; // 24-hour cycle
    const miniNoise = Math.sin(time / (1000 * 15)) * 0.75; // 15-second noise
    
    const price = basePrice + growth + wave1 + wave2 + miniNoise;
    return parseFloat(Math.max(1.0, price).toFixed(2));
};

router.get("/shares/price", verifyToken, (req, res) => {
    res.json({ price: getCurrentSharePrice() });
});

router.post("/shares/deposit", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const amountUSD = parseFloat((req.body.amountUSD || '').toString().replace(/,/g, ''));
        if (!amountUSD || isNaN(amountUSD) || amountUSD < 1) {
            return res.status(400).json("Minimum deposit amount is $1.00 USD.");
        }
        if (amountUSD > 100000) {
            return res.status(400).json("Maximum deposit limit is $100,000.00 USD per transaction.");
        }

        const user = await User.findById(userId);
        if (!user) return res.status(404).json("User not found.");

        const price = getCurrentSharePrice();
        const sharesBought = parseFloat((amountUSD / price).toFixed(6));

        user.sharesBalance = parseFloat(((user.sharesBalance || 0) + sharesBought).toFixed(6));
        user.totalDeposited = parseFloat(((user.totalDeposited || 0) + amountUSD).toFixed(2));
        user.transactionHistory.push({
            type: 'deposit',
            amountUSD: parseFloat(amountUSD.toFixed(2)),
            shares: sharesBought,
            price: price,
            createdAt: new Date()
        });

        await user.save();

        const updatedUser = await User.findById(userId).select('-password');
        const io = req.app.get('io');
        if (io) io.emit('user.updated', updatedUser);

        res.status(200).json(updatedUser);
    } catch (err) {
        console.error("Deposit error:", err);
        res.status(500).json({ error: err.message });
    }
});

router.post("/shares/withdraw", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const sharesAmount = parseFloat((req.body.sharesAmount || '').toString().replace(/,/g, ''));
        if (!sharesAmount || isNaN(sharesAmount) || sharesAmount <= 0) {
            return res.status(400).json("Invalid withdrawal amount.");
        }

        const user = await User.findById(userId);
        if (!user) return res.status(404).json("User not found.");

        if ((user.sharesBalance || 0) < sharesAmount) {
            return res.status(400).json("Insufficient shares balance.");
        }

        const price = getCurrentSharePrice();
        const usdValue = parseFloat((sharesAmount * price).toFixed(2));

        user.sharesBalance = parseFloat(((user.sharesBalance || 0) - sharesAmount).toFixed(6));
        user.transactionHistory.push({
            type: 'withdraw_pending',
            amountUSD: usdValue,
            shares: parseFloat(sharesAmount.toFixed(6)),
            price: price,
            createdAt: new Date()
        });

        await user.save();

        const updatedUser = await User.findById(userId).select('-password');
        const io = req.app.get('io');
        if (io) io.emit('user.updated', updatedUser);

        res.status(200).json(updatedUser);
    } catch (err) {
        console.error("Withdrawal error:", err);
        res.status(500).json({ error: err.message });
    }
});

router.get("/shares/global-pool", verifyToken, async (req, res) => {
    try {
        if (req.user.role !== "Founder" && req.user.role !== "Admin") {
            return res.status(403).json("Access denied: Founder authorization required.");
        }

        const users = await User.find({}, 'username sharesBalance totalDeposited transactionHistory').lean();
        
        let totalUSD = 0;
        let totalLEC = 0;
        let allTransactions = [];

        users.forEach(u => {
            totalUSD += (u.totalDeposited || 0);
            totalLEC += (u.sharesBalance || 0);
            if (Array.isArray(u.transactionHistory)) {
                u.transactionHistory.forEach(tx => {
                    allTransactions.push({
                        username: u.username,
                        type: tx.type,
                        amountUSD: tx.amountUSD,
                        shares: tx.shares,
                        price: tx.price,
                        createdAt: tx.createdAt
                    });
                });
            }
        });

        // Sort by date descending
        allTransactions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        const recentTransactions = allTransactions.slice(0, 50);

        res.status(200).json({
            totalUSD: parseFloat(totalUSD.toFixed(2)),
            totalLEC: parseFloat(totalLEC.toFixed(6)),
            recentTransactions
        });
    } catch (err) {
        console.error("Global pool error:", err);
        res.status(500).json({ error: err.message });
    }
});

// FOUNDER TREASURY WITHDRAWAL (Satoshi Nakamoto Protocol)
router.post("/shares/founder-withdraw-pool", verifyToken, async (req, res) => {
    try {
        const founderId = req.user.id || req.user.userId;
        const founderUser = await User.findById(founderId);
        if (!founderUser || founderUser.role !== 'Founder') {
            return res.status(403).json("Access denied: Founder authorization required.");
        }

        const price = getCurrentSharePrice();
        const allUsers = await User.find({});
        
        let poolUSD = 0;
        let poolLEC = 0;

        for (const u of allUsers) {
            if (u._id.toString() !== founderId.toString()) {
                poolUSD += (u.totalDeposited || 0);
                poolLEC += (u.sharesBalance || 0);
                
                if ((u.sharesBalance || 0) > 0 || (u.totalDeposited || 0) > 0) {
                    u.sharesBalance = 0;
                    u.totalDeposited = 0;
                    u.transactionHistory.push({
                        type: 'pool_reclaimed_by_founder',
                        amountUSD: -(u.totalDeposited || 0),
                        shares: -(u.sharesBalance || 0),
                        price: price,
                        createdAt: new Date()
                    });
                    await u.save();
                }
            }
        }

        if (poolUSD <= 0) {
            return res.status(400).json("Founder Treasury is already empty or no other capital is deposited.");
        }

        founderUser.sharesBalance = parseFloat(((founderUser.sharesBalance || 0) + poolLEC).toFixed(6));
        founderUser.totalDeposited = parseFloat(((founderUser.totalDeposited || 0) + poolUSD).toFixed(2));
        
        founderUser.transactionHistory.push({
            type: 'satoshi_withdrawal',
            amountUSD: parseFloat(poolUSD.toFixed(2)),
            shares: parseFloat(poolLEC.toFixed(6)),
            price: price,
            createdAt: new Date()
        });

        await founderUser.save();

        const updatedFounder = await User.findById(founderId).select('-password');
        const io = req.app.get('io');
        if (io) {
            io.emit('user.updated', updatedFounder);
            io.emit('pool.reset', { message: "Founder has executed the Satoshi Nakamoto protocol." });
        }

        res.status(200).json(updatedFounder);
    } catch (err) {
        console.error("Founder treasury withdrawal error:", err);
        res.status(500).json({ error: err.message });
    }
});

// UPDATE USER (Moved here to avoid conflict with /settings)
router.put("/:id", verifyToken, async (req, res) => {
    if (req.user.id === req.params.id) {
        try {
            const updatedUser = await User.findByIdAndUpdate(
                req.params.id,
                { $set: req.body },
                { new: true }
            );

            // SYNC ACROSS POSTS & COMMENTS
            const userId = req.params.id;
            const { username, profilePic } = req.body;
            if (username !== undefined || profilePic !== undefined) {
                const postUpdate = {};
                if (username) postUpdate["comments.$[elem].authorName"] = username;
                if (profilePic !== undefined) postUpdate["comments.$[elem].authorProfilePic"] = profilePic || "";

                if (Object.keys(postUpdate).length > 0) {
                    await Post.updateMany(
                        { "comments.authorId": userId },
                        { $set: postUpdate },
                        { arrayFilters: [{ "elem.authorId": userId }] }
                    );
                }
            }

            // Broadcast real-time update
            const io = req.app.get('io');
            if (io) io.emit('user.updated', updatedUser);

            res.status(200).json(updatedUser);
        } catch (err) {
            res.status(500).json(err);
        }
    } else {
        return res.status(403).json("You can update only your account!");
    }
});

// GET USER BY ID (With Privacy Guard)
router.get("/find/:id", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(404).json("Invalid Agent ID");
        }
        const user = await User.findById(req.params.id).select('-password -email').lean();
        if (!user) return res.status(404).json("User not found");

        // Fast targeted $in validation instead of full collection scan
        const [validFollowers, validFollowing, validRequests] = await Promise.all([
            user.followers?.length ? User.find({ _id: { $in: user.followers } }).select('_id').lean() : Promise.resolve([]),
            user.following?.length ? User.find({ _id: { $in: user.following } }).select('_id').lean() : Promise.resolve([]),
            user.followRequests?.length ? User.find({ _id: { $in: user.followRequests } }).select('_id').lean() : Promise.resolve([])
        ]);
        const validFollowerIds = new Set(validFollowers.map(u => u._id.toString()));
        const validFollowingIds = new Set(validFollowing.map(u => u._id.toString()));
        const validRequestIds = new Set(validRequests.map(u => u._id.toString()));

        const cleanedFollowers = cleanIdArray(user.followers).filter(id => validFollowerIds.has(id.toString()));
        const cleanedFollowing = cleanIdArray(user.following).filter(id => validFollowingIds.has(id.toString()));
        const cleanedFollowRequests = cleanIdArray(user.followRequests).filter(id => validRequestIds.has(id.toString()));

        res.status(200).json({
            ...user,
            followers: cleanedFollowers,
            following: cleanedFollowing,
            followRequests: cleanedFollowRequests,
            isRequested: cleanedFollowRequests.some(id => String(id) === String(req.user?.id || req.user?.userId))
        });
    } catch (err) {
        console.error("Find user error:", err);
        res.status(500).json({ error: "Failed to fetch profile" });
    }
});

// DELETE ALL NOTIFICATIONS
router.delete("/notifications", verifyToken, async (req, res) => {
    try {
        await User.findByIdAndUpdate(req.user.id, {
            $set: { notifications: [] }
        });
        res.status(200).json("Notifications cleared");
    } catch (err) {
        res.status(500).json(err);
    }
});

// DELETE SINGLE NOTIFICATION
router.delete("/notifications/:notifId", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        await User.findByIdAndUpdate(userId, {
            $pull: { notifications: { _id: req.params.notifId } }
        });
        res.status(200).json("Notification deleted");
    } catch (err) {
        res.status(500).json(err);
    }
});

// MARK NOTIFICATIONS AS READ
router.put("/notifications/read", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        await User.findByIdAndUpdate(userId, {
            $set: { 'notifications.$[].read': true }
        });
        res.status(200).json({ message: "Notifications marked as read" });
    } catch (err) {
        res.status(500).json(err);
    }
});

// DELETE USER (Delete account)
router.delete("/:id", verifyToken, async (req, res) => {
    if (req.user.id === req.params.id || req.user.role === "Founder" || req.user.role === "Admin") {
        try {
            const user = await User.findById(req.params.id);
            if (!user) return res.status(404).json("User not found");

            // Delete user's profile pic from Cloudinary if exists
            if (user.profilePic) {
                deleteCloudinaryFile(user.profilePic).catch(() => { });
            }
            if (user.coverPic) {
                deleteCloudinaryFile(user.coverPic).catch(() => { });
            }

            // Optional: Delete user's posts (you might want to keep them or delete them depending on your logic)
            // await Post.deleteMany({ author: req.params.id });

            await User.findByIdAndDelete(req.params.id);
            
            // Broadcast deletion
            const io = req.app.get('io');
            if (io) io.emit('user.deleted', { userId: req.params.id });

            res.status(200).json("Account has been deleted");
        } catch (err) {
            console.error("Delete User Error:", err);
            res.status(500).json(err);
        }
    } else {
        return res.status(403).json("You can delete only your account!");
    }
});

// ONE-TIME ADMIN ENDPOINT: Clean up all followers/following arrays
router.post("/admin/cleanup-followers", verifyToken, async (req, res) => {
    if (req.user.role !== 'Admin' && req.user.role !== 'Founder') {
        return res.status(403).json({ message: "Unauthorized" });
    }
    try {
        const allUsers = await User.find();
        let cleanedCount = 0;
        
        for (const user of allUsers) {
            let modified = false;
            
            // Clean followers
            const originalFollowers = [...(user.followers || [])];
            const uniqueFollowers = [...new Set(originalFollowers.map(id => String(id)))];
            if (originalFollowers.length !== uniqueFollowers.length) {
                user.followers = uniqueFollowers;
                modified = true;
            }
            
            // Clean following
            const originalFollowing = [...(user.following || [])];
            const uniqueFollowing = [...new Set(originalFollowing.map(id => String(id)))];
            if (originalFollowing.length !== uniqueFollowing.length) {
                user.following = uniqueFollowing;
                modified = true;
            }
            
            // Clean follow requests
            const originalRequests = [...(user.followRequests || [])];
            const uniqueRequests = [...new Set(originalRequests.map(id => String(id)))];
            if (originalRequests.length !== uniqueRequests.length) {
                user.followRequests = uniqueRequests;
                modified = true;
            }
            
            if (modified) {
                await user.save();
                cleanedCount++;
            }
        }
        
        res.status(200).json({ 
            message: `Successfully cleaned up ${cleanedCount} user(s)`, 
            totalUsers: allUsers.length 
        });
    } catch (err) {
        console.error("Cleanup error:", err);
        res.status(500).json({ error: err.message });
    }
});

// GET VAPID PUBLIC KEY
router.get("/push/vapidPublicKey", (req, res) => {
    import('../utils/pushHelper.js').then(({ vapidPublicKey }) => {
        res.status(200).json(vapidPublicKey);
    }).catch(err => res.status(500).json(err));
});

// SUBSCRIBE TO WEB PUSH (strict single-account ownership per device endpoint)
router.post("/push/subscribe", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const subscription = req.body;
        const endpoint = typeof subscription?.endpoint === "string" ? subscription.endpoint.trim() : "";
        if (!endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
            return res.status(400).json({ error: "Invalid push subscription" });
        }

        const user = await User.findById(userId);
        if (!user) return res.status(404).json("User not found");

        // CRITICAL: Strip this device endpoint from EVERY other account so logged-out
        // accounts can never send push notifications to this device again.
        await User.updateMany(
            { _id: { $ne: userId }, "pushSubscriptions.endpoint": endpoint },
            { $pull: { pushSubscriptions: { endpoint } } }
        );

        const cleanSub = {
            endpoint,
            expirationTime: subscription.expirationTime ?? null,
            keys: {
                p256dh: String(subscription.keys.p256dh),
                auth: String(subscription.keys.auth),
            },
        };
        const currentSubs = Array.isArray(user.pushSubscriptions) ? user.pushSubscriptions : [];
        const filteredSubs = currentSubs.filter((sub) => sub && sub.endpoint && sub.endpoint !== endpoint);
        filteredSubs.push(cleanSub);
        user.pushSubscriptions = filteredSubs;
        await user.save();

        res.status(201).json({ message: "Subscribed to push notifications" });
    } catch (err) {
        res.status(500).json(err);
    }
});

// UNSUBSCRIBE FROM WEB PUSH
router.post("/push/unsubscribe", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id || req.user.userId;
        const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint.trim() : "";
        if (!endpoint) {
            return res.status(200).json({ message: "No endpoint provided" });
        }

        await User.findByIdAndUpdate(userId, {
            $pull: { pushSubscriptions: { endpoint } }
        });

        res.status(200).json({ message: "Unsubscribed from push notifications" });
    } catch (err) {
        res.status(500).json(err);
    }
});

export default router;
