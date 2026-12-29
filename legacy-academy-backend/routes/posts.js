import express from "express";
import Post from "../models/Post.js";
import User from "../models/User.js";
import { verifyToken } from "../middleware/auth.js";
import { sendWebPushNotification, truncatePreview } from "../utils/pushHelper.js";
import upload, { isVideoUploadFile } from "../middleware/upload.js";
import mongoose from "mongoose";
import { deleteCloudinaryFile, deleteCloudinaryFiles } from "../utils/cloudinaryCleanup.js";

import { translateText } from "../utils/translation.js";

const router = express.Router();

// TRANSLATE ANY TEXT (PREMIUM UNIVERSAL UPLINK)
router.post("/translate", verifyToken, async (req, res) => {
    try {
        const { text, lang } = req.body;
        if (!text) return res.status(400).json("No intelligence provided.");
        const targetLang = lang || 'en';
        const translated = await translateText(text, targetLang);
        res.status(200).json({ translatedText: translated });
    } catch (err) {
        res.status(500).json(err);
    }
});

// TRANSLATE POST CONTENT
router.get("/:id/translate", verifyToken, async (req, res) => {
    try {
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Intelligence not found.");
        const targetLang = req.query.lang || 'en';
        console.log(`🌍 [TRANSLATION] Translating post ${req.params.id} to ${targetLang}...`);

        let textToTranslate = post.desc || "";
        if (post.title) textToTranslate = `${post.title}\n\n${textToTranslate}`;

        const translatedContent = await translateText(textToTranslate, targetLang);
        console.log(`🌍 [TRANSLATION] Result: ${translatedContent.substring(0, 50)}...`);
        res.status(200).json({ translatedText: translatedContent });
    } catch (err) {
        console.error("Neural Translation Route Error:", err);
        res.status(500).json(err);
    }
});


// GET ALL POSTS (Feed)
router.get("/", verifyToken, async (req, res) => {
    try {
        const rawLimit = parseInt(req.query.limit, 10) || 20;
        const limit = Math.min(Math.max(rawLimit, 1), 50);
        // Bound DB scan and project only badge-related settings (cuts MongoDB + Render egress dramatically)
        const queryLimit = Math.min(Math.max(limit * 3, 60), 150);
        const posts = await Post.find({ cartelId: null })
            .populate("author", "username profilePic role isPrivate isFollowersOnly followers settings.showBadge settings.badgeColor")
            .populate("repostedBy", "username profilePic role isPrivate isFollowersOnly followers settings.showBadge settings.badgeColor")
            .populate("comments.user", "username profilePic role settings.showBadge settings.badgeColor")
            .sort({ createdAt: -1 })
            .limit(queryLimit)
            .lean();

        const currentUserId = String(req.user?.id || req.user?.userId || '');
        const isFounder = req.user?.role === 'Founder';
        const filtered = posts.filter(p => {
            // Check original author privacy
            const a = p.author || {};
            const isAuthorOwner = String(a?._id || a) === currentUserId;
            const isAuthorFollower = Array.isArray(a?.followers) && a.followers.some(id => String(id) === currentUserId);
            const isAuthorPrivate = !!(a?.isPrivate || a?.isFollowersOnly);
            const authorAllowed = !isAuthorPrivate || isAuthorOwner || isAuthorFollower || isFounder;

            if (!authorAllowed) return false;

            // If it is a repost, check reposter privacy
            if (p.isRepost && p.repostedBy) {
                const r = p.repostedBy || {};
                const isReposterOwner = String(r?._id || r) === currentUserId;
                const isReposterFollower = Array.isArray(r?.followers) && r.followers.some(id => String(id) === currentUserId);
                const isReposterPrivate = !!(r?.isPrivate || r?.isFollowersOnly);
                const reposterAllowed = !isReposterPrivate || isReposterOwner || isReposterFollower || isFounder;
                if (!reposterAllowed) return false;
            }

            return true;
        });
        res.status(200).json(filtered.slice(0, limit));
    } catch (err) {
        console.error("FEED ERROR:", err);
        res.status(500).json(err);
    }
});

// ACCURATE GLOBAL TRENDING HASHTAGS (all accessible non-story, non-repost posts + deduplicated followers)
const normalizeTrendingTagKey = (raw) => {
    const clean = String(raw || '').trim().replace(/^#+/, '').trim();
    return clean ? `#${clean}`.toLowerCase() : '';
};

let trendingPostsCache = { at: 0, rows: [] };
let trendingFollowCache = { at: 0, counts: {} };

const loadTrendingFollowCounts = async () => {
    const now = Date.now();
    if (now - trendingFollowCache.at < 25000) return trendingFollowCache.counts;
    const agg = await User.aggregate([
        { $match: { followedHashtags: { $exists: true, $ne: [] } } },
        { $unwind: "$followedHashtags" },
        {
            $project: {
                uid: "$_id",
                tag: { $toLower: { $trim: { input: { $toString: "$followedHashtags" } } } }
            }
        },
        { $match: { tag: { $ne: "" } } },
        { $group: { _id: { uid: "$uid", tag: "$tag" } } },
        { $group: { _id: "$_id.tag", count: { $sum: 1 } } }
    ]);
    const counts = {};
    agg.forEach((row) => {
        const key = normalizeTrendingTagKey(row._id);
        if (key) counts[key] = (counts[key] || 0) + row.count;
    });
    trendingFollowCache = { at: now, counts };
    return counts;
};

router.get("/hashtags/trending", verifyToken, async (req, res) => {
    try {
        const now = Date.now();
        const currentUserId = String(req.user?.id || req.user?.userId || '');
        const isFounder = req.user?.role === 'Founder';

        const [rows, followCounts] = await Promise.all([
            (async () => {
                if (now - trendingPostsCache.at < 20000) return trendingPostsCache.rows;
                const found = await Post.find({
                    cartelId: null,
                    isStory: { $ne: true },
                    isRepost: { $ne: true },
                    desc: { $regex: "#" }
                })
                    .select("desc likes reposts reactions comments author createdAt originalPost")
                    .populate("author", "username profilePic role isPrivate isFollowersOnly followers settings.showBadge settings.badgeColor")
                    .sort({ createdAt: -1 })
                    .limit(1000)
                    .lean();
                trendingPostsCache = { at: now, rows: found };
                return found;
            })(),
            loadTrendingFollowCounts()
        ]);

        const dayMs = 24 * 60 * 60 * 1000;
        const weekMs = 7 * dayMs;
        const tagMap = new Map();

        const ensureEntry = (lower, fallbackLabel) => {
            let entry = tagMap.get(lower);
            if (!entry) {
                entry = {
                    key: lower,
                    casingCounts: {},
                    postIds: new Set(),
                    authorIds: new Set(),
                    recent24h: 0,
                    recent7d: 0,
                    engagement: 0,
                    contributors: [],
                    contributorIds: new Set(),
                    fallbackLabel: fallbackLabel || lower
                };
                tagMap.set(lower, entry);
            }
            return entry;
        };

        rows.forEach((p) => {
            if (!p?.desc) return;
            const a = p.author || {};
            const isAuthorOwner = String(a?._id || a) === currentUserId;
            const isAuthorFollower = Array.isArray(a?.followers) && a.followers.some(id => String(id) === currentUserId);
            const isAuthorPrivate = !!(a?.isPrivate || a?.isFollowersOnly);
            if (isAuthorPrivate && !isAuthorOwner && !isAuthorFollower && !isFounder) return;

            const tags = String(p.desc).match(/#[\p{L}\p{N}_]+/gu);
            if (!tags || tags.length === 0) return;

            const canonicalPostId = String(p.originalPost || p._id || '');
            const likes = Array.isArray(p.likes) ? p.likes.length : 0;
            const reposts = Array.isArray(p.reposts) ? p.reposts.length : 0;
            const comments = Array.isArray(p.comments) ? p.comments.length : 0;
            const reactions = Object.values(p.reactions || {}).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0);
            const postEng = likes + reactions + reposts * 2 + comments * 2;
            const ageMs = p.createdAt ? (now - new Date(p.createdAt).getTime()) : Infinity;
            const is24h = ageMs <= dayMs;
            const is7d = ageMs <= weekMs;
            const authorId = a?._id ? String(a._id) : (typeof p.author === 'string' ? p.author : '');

            tags.forEach((rawTag) => {
                const lower = normalizeTrendingTagKey(rawTag);
                if (!lower) return;
                const entry = ensureEntry(lower, rawTag);
                if (canonicalPostId && entry.postIds.has(canonicalPostId)) return;
                if (canonicalPostId) entry.postIds.add(canonicalPostId);
                if (is24h) entry.recent24h += 1;
                if (is7d) entry.recent7d += 1;
                entry.engagement += postEng;
                entry.casingCounts[rawTag] = (entry.casingCounts[rawTag] || 0) + 1;
                if (authorId) entry.authorIds.add(authorId);
                if (a?._id && !entry.contributorIds.has(authorId) && entry.contributors.length < 3) {
                    entry.contributorIds.add(authorId);
                    entry.contributors.push({
                        _id: a._id,
                        username: a.username,
                        profilePic: a.profilePic,
                        role: a.role
                    });
                }
            });
        });

        // Include followed hashtags with active followers even if outside the scanned window
        Object.entries(followCounts).forEach(([key, count]) => {
            if (count > 0 && !tagMap.has(key)) {
                ensureEntry(key, key);
            }
        });

        const items = Array.from(tagMap.values())
            .map((entry) => {
                const label = Object.entries(entry.casingCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || entry.fallbackLabel || entry.key;
                const count = entry.postIds.size;
                const authorCount = entry.authorIds.size;
                const followers = Math.max(0, Number(followCounts[entry.key] || 0));
                const score = Number((
                    entry.recent24h * 6 +
                    entry.recent7d * 2.5 +
                    count * 3 +
                    authorCount * 4 +
                    followers * 4.5 +
                    entry.engagement * 0.5
                ).toFixed(2));
                return {
                    key: entry.key,
                    label,
                    count,
                    recent24h: entry.recent24h,
                    recent7d: entry.recent7d,
                    engagement: entry.engagement,
                    authorCount,
                    followers,
                    contributors: entry.contributors,
                    score
                };
            })
            .filter((item) => item.count > 0 || item.followers > 0)
            .sort((a, b) =>
                (b.score - a.score) ||
                (b.followers - a.followers) ||
                (b.count - a.count) ||
                (b.recent24h - a.recent24h) ||
                (b.engagement - a.engagement) ||
                a.label.localeCompare(b.label)
            )
            .slice(0, 50)
            .map((item, idx) => ({ ...item, rank: idx + 1 }));

        res.set('Cache-Control', 'no-store');
        res.status(200).json({ items, followCounts });
    } catch (err) {
        console.error("TRENDING HASHTAGS ERROR:", err);
        res.status(500).json({ error: "Failed to load trending hashtags" });
    }
});

const getPostPushImage = (post) => {
    if (!post) return undefined;
    const candidate = post.thumbnailUrl || (post.image && !/\.(mp4|mov|webm|m4v|mp3|wav|ogg|m4a)$/i.test(post.image) ? post.image : undefined);
    return (candidate && /^https?:\/\//i.test(candidate)) ? candidate : undefined;
};

const notifyMentionsInText = async ({ text, actorId, actor, post, io, isComment = false, commentId = null }) => {
    if (!text || typeof text !== 'string') return;
    const matches = [...text.matchAll(/@([\p{L}\p{N}_.]+)/gu)];
    if (matches.length === 0) return;

    const uniqueNames = [...new Set(matches.map(m => m[1].toLowerCase()).filter(Boolean))].slice(0, 5);
    const allMentionCandidates = await User.find({
        username: { $in: uniqueNames.map(n => new RegExp(`^${n.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}$`, 'i')) }
    }).select('_id username').lean();

    const preview = truncatePreview(text);
    const fromUsername = actor?.username || 'Agent';
    const fromProfilePic = actor?.profilePic || '';
    const fromRole = actor?.role || 'User';
    const fromDescriptor = actor?.profileDescriptor || '';

    for (const target of allMentionCandidates) {
        if (String(target._id) === String(actorId)) continue;
        if (String(target._id) === String(post?.author)) continue;

        await User.findByIdAndUpdate(target._id, {
            $push: {
                notifications: {
                    $each: [{
                        type: 'mention',
                        from: String(actorId),
                        fromUsername,
                        fromProfilePic,
                        fromRole,
                        fromDescriptor,
                        post: post._id,
                        commentId: commentId ? String(commentId) : undefined,
                        text: preview,
                        read: false,
                        createdAt: new Date()
                    }],
                    $position: 0
                }
            }
        }).catch(() => {});

        if (io) {
            io.to(String(target._id)).emit('notification.received', {
                type: 'mention',
                fromUsername,
                fromProfilePic,
                fromRole,
                fromDescriptor,
                postId: post._id,
                commentId: commentId ? String(commentId) : undefined,
                text: preview
            });
        }

        sendWebPushNotification(target._id, (s) => ({
            title: isComment ? s.commentTitle(fromUsername) : fromUsername,
            body: isComment ? s.mentionedComment(preview) : s.mentionedPost(preview),
            url: isComment ? `/?postId=${post._id}&openComments=1${commentId ? `&commentId=${commentId}` : ''}` : `/?postId=${post._id}`,
            icon: fromProfilePic,
            image: getPostPushImage(post),
            type: 'mention',
            postId: post._id,
            commentId: commentId ? String(commentId) : undefined,
            senderId: actorId,
            senderUsername: fromUsername,
            tag: `mention-${post._id}`
        })).catch(() => {});
    }
};

// REPOST POST (Toggle repost status) - PROMOTED FOR MATCHING
router.route("/:id/repost").all(verifyToken, async (req, res) => {
    try {
        const targetId = String(req.params.id).trim();
        const originalPost = await Post.findById(targetId);
        if (!originalPost) return res.status(404).json(`Post not found: ${targetId}`);

        const userId = String(req.user.id);
        const isReposting = !(originalPost.reposts || []).some(id => String(id) === userId);

        let newReposts = (originalPost.reposts || []).map(id => String(id));
        if (isReposting) {
            newReposts.push(userId);
        } else {
            newReposts = newReposts.filter(id => id !== userId);
        }

        const updatedOriginalPost = await Post.findByIdAndUpdate(
            targetId,
            { $set: { reposts: [...new Set(newReposts)] } },
            { new: true }
        );

        if (isReposting) {
            // Create repost post
            const currentUser = await User.findById(userId).select('username profilePic role');
            const newRepost = new Post({
                author: originalPost.author,
                username: originalPost.username,
                profilePic: originalPost.profilePic,
                role: originalPost.role,
                desc: originalPost.desc,
                image: originalPost.image,
                videoUrl: originalPost.videoUrl,
                thumbnailUrl: originalPost.thumbnailUrl,
                audioUrl: originalPost.audioUrl,
                isRepost: true,
                repostedBy: userId,
                originalPost: targetId,
                isStory: originalPost.isStory
            });
            await newRepost.save();
            await newRepost.populate('author repostedBy', 'username profilePic role settings');
        } else {
            // Delete repost post
            await Post.deleteOne({ originalPost: targetId, repostedBy: userId, isRepost: true });
        }

        const io = req.app.get('io');
        if (io) {
            io.emit('post.reposted', { postId: targetId, reposts: updatedOriginalPost.reposts });

            if (isReposting && String(updatedOriginalPost.author) !== userId) {
                // Fetch real actor info (JWT only has id+role)
                const actor = await User.findById(userId).select('username profilePic role profileDescriptor').lean();
                const fromUsername = actor?.username || 'Unknown';
                const fromProfilePic = actor?.profilePic || '';
                const fromRole = actor?.role || 'User';
                const fromDescriptor = actor?.profileDescriptor || '';

                await User.findByIdAndUpdate(updatedOriginalPost.author, {
                    $push: {
                        notifications: {
                            $each: [{ type: 'repost', from: userId, fromUsername, fromProfilePic, fromRole, fromDescriptor, post: updatedOriginalPost._id, text: truncatePreview(updatedOriginalPost.desc || ''), read: false, createdAt: new Date() }],
                            $position: 0
                        }
                    }
                });
                io.to(String(updatedOriginalPost.author)).emit('notification.received', { type: 'repost', fromUsername, fromProfilePic, fromRole, fromDescriptor, postId: updatedOriginalPost._id, text: truncatePreview(updatedOriginalPost.desc || '') });

                const repostSnippet = truncatePreview(updatedOriginalPost.desc || '');
                sendWebPushNotification(updatedOriginalPost.author, (s) => ({
                    title: fromUsername,
                    body: s.reposted(repostSnippet),
                    url: `/?postId=${updatedOriginalPost._id}`,
                    icon: fromProfilePic,
                    image: getPostPushImage(updatedOriginalPost),
                    type: 'repost',
                    postId: updatedOriginalPost._id,
                    senderId: userId,
                    senderUsername: fromUsername,
                    tag: `repost-${updatedOriginalPost._id}`
                })).catch(() => {});
            }
        }

        res.status(200).json({ message: isReposting ? "Reposted" : "Unreposted", reposts: updatedOriginalPost.reposts });
    } catch (err) {
        res.status(500).json(err);
    }
});

// GET USER POSTS (Profile)
// CRITICAL FIX: Respect Privacy Settings
router.get("/user/:userId", verifyToken, async (req, res) => {
    try {
        const targetUserId = req.params.userId;
        const author = await User.findById(targetUserId).select('isPrivate isFollowersOnly followers');
        if (!author) return res.status(404).json("Agent not found.");
        const currentUserId = String(req.user?.id || req.user?.userId || '');
        const isFounder = req.user?.role === 'Founder';
        const isOwner = String(targetUserId) === currentUserId;
        const isFollower = Array.isArray(author?.followers) && author.followers.some(id => String(id) === currentUserId);
        const isPrivate = !!(author?.isPrivate || author?.isFollowersOnly);
        if (isPrivate && !isOwner && !isFollower && !isFounder) {
            return res.status(403).json("Intel is encrypted. Clearance restricted to followers.");
        }
        const posts = await Post.find({
            cartelId: null,
            $or: [
                { author: targetUserId },
                { repostedBy: targetUserId }
            ]
        })
            .populate("author", "username profilePic role isPrivate isFollowersOnly followers settings")
            .populate("repostedBy", "username profilePic role isPrivate isFollowersOnly followers settings")
            .populate("comments.user", "username profilePic role settings")
            .sort({ createdAt: -1 })
            .lean();

        const filtered = posts.filter(p => {
            // Check original author privacy
            const a = p.author || {};
            const isAuthorOwner = String(a?._id || a) === currentUserId;
            const isAuthorFollower = Array.isArray(a?.followers) && a.followers.some(id => String(id) === currentUserId);
            const isAuthorPrivate = !!(a?.isPrivate || a?.isFollowersOnly);
            const authorAllowed = !isAuthorPrivate || isAuthorOwner || isAuthorFollower || isFounder;

            if (!authorAllowed) return false;

            // If it is a repost, check reposter privacy
            if (p.isRepost && p.repostedBy) {
                const r = p.repostedBy || {};
                const isReposterOwner = String(r?._id || r) === currentUserId;
                const isReposterFollower = Array.isArray(r?.followers) && r.followers.some(id => String(id) === currentUserId);
                const isReposterPrivate = !!(r?.isPrivate || r?.isFollowersOnly);
                const reposterAllowed = !isReposterPrivate || isReposterOwner || isReposterFollower || isFounder;
                if (!reposterAllowed) return false;
            }

            return true;
        });

        res.status(200).json(filtered);
    } catch (err) {
        res.status(500).json(err);
    }
});

// Accept either 'image' or 'audio' field
router.post("/", verifyToken, upload.fields([{ name: 'image', maxCount: 1 }, { name: 'audio', maxCount: 1 }]), async (req, res) => {
    try {
        let imageUrl = "";
        let audioUrl = "";
        let videoUrl = "";

        // Handle image file
        if (req.files && req.files.image && req.files.image[0]) {
            imageUrl = req.files.image[0].path;
        }

        // Handle audio file
        if (req.files && req.files.audio && req.files.audio[0]) {
            audioUrl = req.files.audio[0].path;
        }

        // Check if image is actually video
        let mediaType = "text";
        if (imageUrl) {
            const uploadedImgFile = req.files.image[0];
            const isVid = isVideoUploadFile(uploadedImgFile);
            if (isVid && req.body.cartelId) {
                deleteCloudinaryFile(imageUrl).catch(() => { });
                return res.status(400).json({ message: "Videos are not allowed in Sessions. Please upload an image." });
            }
            mediaType = isVid ? "video" : "image";
            if (mediaType === "video") {
                videoUrl = imageUrl;
            }
        }

        const newPost = new Post({
            author: req.user.id,
            cartelId: req.body.cartelId || null,
            desc: req.body.desc,
            image: imageUrl,
            audioUrl: audioUrl,
            videoUrl: videoUrl || (req.body.videoUrl || ""),
            likes: [],
            dislikes: [],
            comments: [],
            isStory: req.body.isStory === 'true' || req.body.isStory === true,
            is18Plus: req.body.is18Plus === 'true' || req.body.is18Plus === true
        });

        const savedPost = await newPost.save();
        await savedPost.populate("author", "username profilePic role isPrivate isFollowersOnly followers settings");

        const io = req.app.get('io');
        if (io) {
            io.emit('post.created', savedPost);
            const authorInfo = savedPost.author && typeof savedPost.author === 'object' ? savedPost.author : null;
            notifyMentionsInText({
                text: req.body.desc || '',
                actorId: req.user.id,
                actor: authorInfo,
                post: savedPost,
                io,
                isComment: false
            }).catch(() => {});
        }

        res.status(200).json(savedPost);
    } catch (err) {
        res.status(500).json(err);
    }
});

const ALLOWED_REACTION_EMOJIS = ['❤️', '🔥', '😂', '😮', '👏', '💯'];

// LIKE POST (PUT + POST)
const handleLikePost = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json("Invalid Post ID");
        const currentPost = await Post.findById(req.params.id);
        if (!currentPost) return res.status(404).json("Post not found");

        const userId = String(req.user.id);
        const isLiking = !(currentPost.likes || []).some(id => String(id) === userId);

        let newLikes = (currentPost.likes || []).map(id => String(id));
        let newDislikes = (currentPost.dislikes || []).map(id => String(id));

        if (isLiking) {
            newLikes.push(userId);
            newDislikes = newDislikes.filter(id => id !== userId);
        } else {
            newLikes = newLikes.filter(id => id !== userId);
            newDislikes = newDislikes.filter(id => id !== userId);
        }

        const updatedPost = await Post.findByIdAndUpdate(
            req.params.id,
            { $set: { likes: [...new Set(newLikes)], dislikes: [...new Set(newDislikes)] } },
            { new: true }
        );

        const io = req.app.get('io');
        if (io) {
            io.emit('post.liked', { postId: req.params.id, likes: updatedPost.likes, dislikes: updatedPost.dislikes });

            if (isLiking && String(updatedPost.author) !== userId) {
                const actor = await User.findById(userId).select('username profilePic role profileDescriptor').lean();
                const fromUsername = actor?.username || 'Unknown';
                const fromProfilePic = actor?.profilePic || '';
                const fromRole = actor?.role || 'User';
                const fromDescriptor = actor?.profileDescriptor || '';

                await User.findByIdAndUpdate(updatedPost.author, {
                    $push: {
                        notifications: {
                            $each: [{ type: 'like', from: userId, fromUsername, fromProfilePic, fromRole, fromDescriptor, post: updatedPost._id, text: truncatePreview(updatedPost.desc || ''), read: false, createdAt: new Date() }],
                            $position: 0
                        }
                    }
                });
                io.to(String(updatedPost.author)).emit('notification.received', { type: 'like', fromUsername, fromProfilePic, fromRole, fromDescriptor, postId: updatedPost._id, text: truncatePreview(updatedPost.desc || '') });

                const likeSnippet = truncatePreview(updatedPost.desc || '');
                sendWebPushNotification(updatedPost.author, (s) => ({
                    title: fromUsername,
                    body: likeSnippet
                        ? s.likedPost(likeSnippet)
                        : (updatedPost.videoUrl ? s.likedVideo : (updatedPost.image ? s.likedPhoto : s.likedPost(''))),
                    url: `/?postId=${updatedPost._id}`,
                    icon: fromProfilePic,
                    image: getPostPushImage(updatedPost),
                    type: 'like',
                    postId: updatedPost._id,
                    senderId: userId,
                    senderUsername: fromUsername,
                    tag: `like-${updatedPost._id}`
                })).catch(() => {});
            }
        }

        res.status(200).json({ message: isLiking ? "Liked" : "Unliked", likes: updatedPost.likes, dislikes: updatedPost.dislikes });
    } catch (err) {
        res.status(500).json(err);
    }
};
router.put("/:id/like", verifyToken, handleLikePost);
router.post("/:id/like", verifyToken, handleLikePost);

// DISLIKE POST (PUT + POST)
const handleDislikePost = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json("Invalid Post ID");
        const currentPost = await Post.findById(req.params.id);
        if (!currentPost) return res.status(404).json("Post not found");

        const userId = String(req.user.id);
        const isDisliking = !(currentPost.dislikes || []).some(id => String(id) === userId);

        let newLikes = (currentPost.likes || []).map(id => String(id));
        let newDislikes = (currentPost.dislikes || []).map(id => String(id));

        if (isDisliking) {
            newDislikes.push(userId);
            newLikes = newLikes.filter(id => id !== userId);
        } else {
            newDislikes = newDislikes.filter(id => id !== userId);
            newLikes = newLikes.filter(id => id !== userId);
        }

        const updatedPost = await Post.findByIdAndUpdate(
            req.params.id,
            { $set: { likes: [...new Set(newLikes)], dislikes: [...new Set(newDislikes)] } },
            { new: true }
        );

        const io = req.app.get('io');
        if (io) {
            io.emit('post.liked', { postId: req.params.id, likes: updatedPost.likes, dislikes: updatedPost.dislikes });

            if (isDisliking && String(updatedPost.author) !== userId) {
                const actor = await User.findById(userId).select('username profilePic role profileDescriptor').lean();
                const fromUsername = actor?.username || 'Unknown';
                const fromProfilePic = actor?.profilePic || '';
                const fromRole = actor?.role || 'User';
                const fromDescriptor = actor?.profileDescriptor || '';

                await User.findByIdAndUpdate(updatedPost.author, {
                    $push: {
                        notifications: {
                            $each: [{ type: 'dislike', from: userId, fromUsername, fromProfilePic, fromRole, fromDescriptor, post: updatedPost._id, text: truncatePreview(updatedPost.desc || ''), read: false, createdAt: new Date() }],
                            $position: 0
                        }
                    }
                });
                io.to(String(updatedPost.author)).emit('notification.received', { type: 'dislike', fromUsername, fromProfilePic, fromRole, fromDescriptor, postId: updatedPost._id, text: truncatePreview(updatedPost.desc || '') });

                const dislikeSnippet = truncatePreview(updatedPost.desc || '');
                sendWebPushNotification(updatedPost.author, (s) => ({
                    title: fromUsername,
                    body: s.dislikedPost(dislikeSnippet),
                    url: `/?postId=${updatedPost._id}`,
                    icon: fromProfilePic,
                    image: getPostPushImage(updatedPost),
                    type: 'dislike',
                    postId: updatedPost._id,
                    senderId: userId,
                    senderUsername: fromUsername,
                    tag: `dislike-${updatedPost._id}`
                })).catch(() => {});
            }
        }

        res.status(200).json({ message: isDisliking ? "Disliked" : "Undisliked", likes: updatedPost.likes, dislikes: updatedPost.dislikes });
    } catch (err) {
        res.status(500).json(err);
    }
};
router.put("/:id/dislike", verifyToken, handleDislikePost);
router.post("/:id/dislike", verifyToken, handleDislikePost);

// SAVE / BOOKMARK POST TOGGLE
router.post("/:id/save", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json("Invalid Post ID");
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");

        const userId = String(req.user.id || req.user.userId);
        const saves = Array.isArray(post.saves) ? post.saves.map(id => String(id)) : [];
        const alreadySaved = saves.includes(userId);
        const updatedPost = await Post.findByIdAndUpdate(
            req.params.id,
            alreadySaved ? { $pull: { saves: userId } } : { $addToSet: { saves: userId } },
            { new: true }
        ).lean();

        const io = req.app.get('io');
        if (io) {
            io.emit('post.saved', { postId: req.params.id, saves: updatedPost.saves || [] });
        }
        res.status(200).json({ saved: !alreadySaved, saves: updatedPost.saves || [] });
    } catch (err) {
        console.error("SAVE POST ERROR:", err);
        res.status(500).json(err);
    }
});

// REACT TO POST (Facebook-style multi-emoji reactions)
router.post("/:id/react", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json("Invalid Post ID");
        const { emoji } = req.body || {};
        if (!ALLOWED_REACTION_EMOJIS.includes(emoji)) return res.status(400).json("Unsupported reaction");

        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");
        const userId = String(req.user.id || req.user.userId);

        const reactions = { ...(post.reactions && typeof post.reactions === 'object' ? post.reactions : {}) };
        const currentList = Array.isArray(reactions[emoji]) ? reactions[emoji].map(String) : [];
        const hasReacted = currentList.includes(userId);

        for (const key of Object.keys(reactions)) {
            if (Array.isArray(reactions[key])) {
                reactions[key] = reactions[key].map(String).filter(id => id !== userId);
                if (reactions[key].length === 0) delete reactions[key];
            }
        }
        if (!hasReacted) {
            reactions[emoji] = [...(reactions[emoji] || []), userId];
        }

        const updatedPost = await Post.findByIdAndUpdate(
            req.params.id,
            { $set: { reactions } },
            { new: true }
        ).lean();

        const io = req.app.get('io');
        if (io) {
            io.emit('post.reacted', { postId: req.params.id, reactions: updatedPost?.reactions || {} });

            if (!hasReacted && String(post.author) !== userId) {
                const actor = await User.findById(userId).select('username profilePic role profileDescriptor').lean();
                const fromUsername = actor?.username || 'Agent';
                const fromProfilePic = actor?.profilePic || '';
                const fromRole = actor?.role || 'User';
                const fromDescriptor = actor?.profileDescriptor || '';
                const snippet = truncatePreview(post.desc || '');
                const notifText = snippet ? `${emoji} ${snippet}` : emoji;

                await User.findByIdAndUpdate(post.author, {
                    $push: {
                        notifications: {
                            $each: [{ type: 'reaction', from: userId, fromUsername, fromProfilePic, fromRole, fromDescriptor, post: post._id, text: notifText, read: false, createdAt: new Date() }],
                            $position: 0
                        }
                    }
                }).catch(() => {});
                io.to(String(post.author)).emit('notification.received', { type: 'reaction', fromUsername, fromProfilePic, fromRole, fromDescriptor, postId: post._id, text: notifText });

                sendWebPushNotification(post.author, (s) => ({
                    title: fromUsername,
                    body: s.reactedPost(emoji, snippet),
                    url: `/?postId=${post._id}`,
                    icon: fromProfilePic,
                    image: getPostPushImage(post),
                    type: 'reaction',
                    postId: post._id,
                    senderId: userId,
                    senderUsername: fromUsername,
                    tag: `react-${post._id}`
                })).catch(() => {});
            }
        }
        res.status(200).json({ reactions: updatedPost?.reactions || {} });
    } catch (err) {
        console.error("POST REACT ERROR:", err);
        res.status(500).json(err);
    }
});

// SHARE POST
router.post("/:id/share", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json("Invalid Post ID");
        const userId = String(req.user.id || req.user.userId);
        const post = await Post.findByIdAndUpdate(
            req.params.id,
            { $addToSet: { shares: userId } },
            { new: true }
        );
        if (!post) return res.status(404).json("Post not found");
        res.status(200).json({ shares: post.shares || [] });
    } catch (err) {
        res.status(500).json(err);
    }
});


// COMMENT ON POST
router.post("/:id/comment", verifyToken, upload.single("file"), async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json("Invalid Post ID");
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");

        let audioUrl = "";
        if (req.file) { audioUrl = req.file.path; }

        const body = req.body || {};
        const parentCommentId = body.parentCommentId ? String(body.parentCommentId).trim() : null;
        const replyToUsername = body.replyToUsername ? String(body.replyToUsername).trim() : '';
        const text = typeof body.text === 'string' ? body.text.trim() : '';

        if (!text && !audioUrl) {
            return res.status(400).json("Comment cannot be empty");
        }

        const actor = await User.findById(req.user.id).select('username profilePic role profileDescriptor').lean();
        const commentId = new mongoose.Types.ObjectId();
        const comment = {
            _id: commentId,
            user: req.user.id,
            authorId: req.user.id,
            authorName: actor?.username || req.user.username || 'Agent',
            authorProfilePic: actor?.profilePic || '',
            text,
            audioUrl,
            parentCommentId: parentCommentId || null,
            replyToUsername,
            likes: [],
            reactions: {},
            isPinned: false,
            editedAt: null,
            createdAt: new Date()
        };
        await post.updateOne({ $push: { comments: comment } });

        const updatedPost = await Post.findById(req.params.id).populate("comments.user", "username profilePic role settings");

        const io = req.app.get('io');
        if (io) {
            io.emit('comment.added', { postId: req.params.id, comments: updatedPost.comments });

            const fromUsername = actor?.username || 'Unknown';
            const fromProfilePic = actor?.profilePic || '';
            const fromRole = actor?.role || 'User';
            const fromDescriptor = actor?.profileDescriptor || '';

            const commentPreview = truncatePreview(text);
            const notifiedIds = new Set();
            if (String(post.author) !== String(req.user.id)) {
                notifiedIds.add(String(post.author));
                await User.findByIdAndUpdate(post.author, {
                    $push: {
                        notifications: {
                            $each: [{ type: 'comment', from: req.user.id, fromUsername, fromProfilePic, fromRole, fromDescriptor, post: post._id, commentId: String(commentId), text: commentPreview || (audioUrl ? '🎤 Voice comment' : ''), read: false, createdAt: new Date() }],
                            $position: 0
                        }
                    }
                });
                io.to(String(post.author)).emit('notification.received', { type: 'comment', fromUsername, fromProfilePic, fromRole, fromDescriptor, postId: post._id, commentId: String(commentId), text: commentPreview });

                sendWebPushNotification(post.author, (s) => ({
                    title: s.commentTitle(fromUsername),
                    body: audioUrl && !commentPreview ? s.commentedVoice : s.commented(commentPreview),
                    url: `/?postId=${post._id}&openComments=1&commentId=${commentId}`,
                    icon: fromProfilePic,
                    image: getPostPushImage(post),
                    type: 'comment',
                    postId: post._id,
                    commentId: String(commentId),
                    senderId: req.user.id,
                    senderUsername: fromUsername,
                    tag: `comment-${post._id}`
                })).catch(() => {});
            }

            if (parentCommentId) {
                const parentComment = (post.comments || []).find(c => String(c._id) === String(parentCommentId));
                const parentAuthorId = parentComment?.authorId || parentComment?.user;
                if (parentAuthorId && String(parentAuthorId) !== String(req.user.id) && !notifiedIds.has(String(parentAuthorId))) {
                    notifiedIds.add(String(parentAuthorId));
                    await User.findByIdAndUpdate(parentAuthorId, {
                        $push: {
                            notifications: {
                                $each: [{ type: 'reply', from: req.user.id, fromUsername, fromProfilePic, fromRole, fromDescriptor, post: post._id, commentId: String(commentId), text: commentPreview || (audioUrl ? '🎤 Voice reply' : ''), read: false, createdAt: new Date() }],
                                $position: 0
                            }
                        }
                    });
                    io.to(String(parentAuthorId)).emit('notification.received', { type: 'reply', fromUsername, fromProfilePic, fromRole, fromDescriptor, postId: post._id, commentId: String(commentId), text: commentPreview });

                    sendWebPushNotification(parentAuthorId, (s) => ({
                        title: s.replyTitle(fromUsername),
                        body: audioUrl && !commentPreview ? s.repliedVoice : s.replied(commentPreview),
                        url: `/?postId=${post._id}&openComments=1&commentId=${commentId}`,
                        icon: fromProfilePic,
                        image: getPostPushImage(post),
                        type: 'reply',
                        postId: post._id,
                        commentId: String(commentId),
                        senderId: req.user.id,
                        senderUsername: fromUsername,
                        tag: `reply-${post._id}-${parentCommentId}`
                    })).catch(() => {});
                }
            }

            notifyMentionsInText({
                text,
                actorId: req.user.id,
                actor,
                post,
                io,
                isComment: true,
                commentId: String(commentId)
            }).catch(() => {});
        }

        res.status(200).json(updatedPost.comments);
    } catch (err) {
        console.error("Comment Error:", err);
        res.status(500).json(err);
    }
});

// LIKE / UNLIKE COMMENT
router.post("/:id/comment/:commentId/like", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json("Invalid Post ID");
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");

        const comment = post.comments.find(c => String(c._id) === String(req.params.commentId));
        if (!comment) return res.status(404).json("Comment not found");

        const userId = String(req.user.id || req.user.userId);
        const likes = Array.isArray(comment.likes) ? comment.likes.map(String) : [];
        const hasLiked = likes.includes(userId);
        comment.likes = hasLiked ? likes.filter(id => id !== userId) : [...likes, userId];

        await post.save();
        const updated = await Post.findById(req.params.id).populate("comments.user", "username profilePic role settings");

        const io = req.app.get('io');
        if (io) {
            io.emit('comment.updated', { postId: req.params.id, comments: updated?.comments || [] });

            const targetAuthorId = comment.authorId || comment.user;
            if (!hasLiked && targetAuthorId && String(targetAuthorId) !== userId) {
                const actor = await User.findById(userId).select('username profilePic role profileDescriptor').lean();
                const fromUsername = actor?.username || 'Agent';
                const fromProfilePic = actor?.profilePic || '';
                const snippet = truncatePreview(comment.text || '');

                await User.findByIdAndUpdate(targetAuthorId, {
                    $push: {
                        notifications: {
                            $each: [{ type: 'comment_like', from: userId, fromUsername, fromProfilePic, fromRole: actor?.role || 'User', fromDescriptor: actor?.profileDescriptor || '', post: post._id, commentId: String(comment._id), text: snippet, read: false, createdAt: new Date() }],
                            $position: 0
                        }
                    }
                }).catch(() => {});
                io.to(String(targetAuthorId)).emit('notification.received', { type: 'comment_like', fromUsername, fromProfilePic, postId: post._id, commentId: String(comment._id), text: snippet });

                sendWebPushNotification(targetAuthorId, (s) => ({
                    title: s.commentTitle(fromUsername),
                    body: s.commentLiked(snippet),
                    url: `/?postId=${post._id}&openComments=1&commentId=${comment._id}`,
                    icon: fromProfilePic,
                    type: 'comment_like',
                    postId: post._id,
                    commentId: String(comment._id),
                    senderId: userId,
                    senderUsername: fromUsername,
                    tag: `clike-${comment._id}`
                })).catch(() => {});
            }
        }
        res.status(200).json(updated?.comments || []);
    } catch (err) {
        console.error("Comment Like Error:", err);
        res.status(500).json(err);
    }
});

// REACT TO COMMENT
router.post("/:id/comment/:commentId/react", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json("Invalid Post ID");
        const { emoji } = req.body || {};
        if (!ALLOWED_REACTION_EMOJIS.includes(emoji)) return res.status(400).json("Unsupported reaction");

        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");

        const comment = post.comments.find(c => String(c._id) === String(req.params.commentId));
        if (!comment) return res.status(404).json("Comment not found");

        const userId = String(req.user.id || req.user.userId);
        const reactions = { ...(comment.reactions && typeof comment.reactions === 'object' ? comment.reactions : {}) };
        const currentList = Array.isArray(reactions[emoji]) ? reactions[emoji].map(String) : [];
        const hasReacted = currentList.includes(userId);

        for (const key of Object.keys(reactions)) {
            if (Array.isArray(reactions[key])) {
                reactions[key] = reactions[key].map(String).filter(id => id !== userId);
                if (reactions[key].length === 0) delete reactions[key];
            }
        }
        if (!hasReacted) {
            reactions[emoji] = [...(reactions[emoji] || []), userId];
        }

        await Post.updateOne(
            { _id: req.params.id, "comments._id": req.params.commentId },
            { $set: { "comments.$.reactions": reactions } }
        );

        const updated = await Post.findById(req.params.id).populate("comments.user", "username profilePic role settings");

        const io = req.app.get('io');
        if (io) {
            io.emit('comment.updated', { postId: req.params.id, comments: updated?.comments || [] });

            const targetAuthorId = comment.authorId || comment.user;
            if (!hasReacted && targetAuthorId && String(targetAuthorId) !== userId) {
                const actor = await User.findById(userId).select('username profilePic role profileDescriptor').lean();
                const fromUsername = actor?.username || 'Agent';
                const fromProfilePic = actor?.profilePic || '';
                const snippet = truncatePreview(comment.text || '');
                const notifText = snippet ? `${emoji} ${snippet}` : emoji;

                await User.findByIdAndUpdate(targetAuthorId, {
                    $push: {
                        notifications: {
                            $each: [{ type: 'comment_reaction', from: userId, fromUsername, fromProfilePic, fromRole: actor?.role || 'User', fromDescriptor: actor?.profileDescriptor || '', post: post._id, commentId: String(comment._id), text: notifText, read: false, createdAt: new Date() }],
                            $position: 0
                        }
                    }
                }).catch(() => {});
                io.to(String(targetAuthorId)).emit('notification.received', { type: 'comment_reaction', fromUsername, fromProfilePic, postId: post._id, commentId: String(comment._id), text: notifText });

                sendWebPushNotification(targetAuthorId, (s) => ({
                    title: s.commentTitle(fromUsername),
                    body: s.commentReacted(emoji, snippet),
                    url: `/?postId=${post._id}&openComments=1&commentId=${comment._id}`,
                    icon: fromProfilePic,
                    type: 'comment_reaction',
                    postId: post._id,
                    commentId: String(comment._id),
                    senderId: userId,
                    senderUsername: fromUsername,
                    tag: `creact-${comment._id}`
                })).catch(() => {});
            }
        }
        res.status(200).json(updated?.comments || []);
    } catch (err) {
        console.error("Comment React Error:", err);
        res.status(500).json(err);
    }
});

// PIN / UNPIN COMMENT (Post author or Founder only)
router.post("/:id/comment/:commentId/pin", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json("Invalid Post ID");
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");

        const userId = String(req.user.id || req.user.userId);
        const isOwner = String(post.author) === userId;
        const isFounder = req.user.role === 'Founder';
        if (!isOwner && !isFounder) {
            return res.status(403).json("Only the post author can pin comments");
        }

        const target = post.comments.find(c => String(c._id) === String(req.params.commentId));
        if (!target) return res.status(404).json("Comment not found");

        const nextPinned = !target.isPinned;
        post.comments.forEach(c => {
            c.isPinned = String(c._id) === String(req.params.commentId) ? nextPinned : false;
        });
        await post.save();

        const updated = await Post.findById(req.params.id).populate("comments.user", "username profilePic role settings");
        const io = req.app.get('io');
        if (io) {
            io.emit('comment.updated', { postId: req.params.id, comments: updated?.comments || [] });

            const targetAuthorId = target.authorId || target.user;
            if (nextPinned && targetAuthorId && String(targetAuthorId) !== userId) {
                const actor = await User.findById(userId).select('username profilePic role profileDescriptor').lean();
                const fromUsername = actor?.username || 'Agent';
                const fromProfilePic = actor?.profilePic || '';
                const snippet = truncatePreview(target.text || '');

                await User.findByIdAndUpdate(targetAuthorId, {
                    $push: {
                        notifications: {
                            $each: [{ type: 'comment_pin', from: userId, fromUsername, fromProfilePic, fromRole: actor?.role || 'User', fromDescriptor: actor?.profileDescriptor || '', post: post._id, commentId: String(target._id), text: snippet, read: false, createdAt: new Date() }],
                            $position: 0
                        }
                    }
                }).catch(() => {});
                io.to(String(targetAuthorId)).emit('notification.received', { type: 'comment_pin', fromUsername, fromProfilePic, postId: post._id, commentId: String(target._id), text: snippet });

                sendWebPushNotification(targetAuthorId, (s) => ({
                    title: s.commentTitle(fromUsername),
                    body: s.commentPinned(snippet),
                    url: `/?postId=${post._id}&openComments=1&commentId=${target._id}`,
                    icon: fromProfilePic,
                    type: 'comment_pin',
                    postId: post._id,
                    commentId: String(target._id),
                    senderId: userId,
                    senderUsername: fromUsername,
                    tag: `cpin-${target._id}`
                })).catch(() => {});
            }
        }
        res.status(200).json(updated?.comments || []);
    } catch (err) {
        console.error("Comment Pin Error:", err);
        res.status(500).json(err);
    }
});

// DELETE COMMENT
router.delete("/:id/comment/:commentId", verifyToken, async (req, res) => {
    try {
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");

        const comment = post.comments.find(c => c._id.toString() === req.params.commentId);
        if (!comment) return res.status(404).json("Comment not found");

        if (comment.user.toString() === req.user.id || req.user.role === "Admin" || req.user.role === "Founder") {
            // 🗑️ CLOUDINARY CLEANUP: Delete comment audio if exists
            if (comment.audioUrl) {
                deleteCloudinaryFile(comment.audioUrl).catch(() => { });
            }

            await post.updateOne({ $pull: { comments: { _id: req.params.commentId } } });

            // 🔥 REAL-TIME EMIT
            const io = req.app.get('io');
            if (io) {
                const updated = await Post.findById(req.params.id).populate("comments.user", "username profilePic role settings");
                io.emit('comment.deleted', { postId: req.params.id, comments: updated?.comments || [] });
            }

            res.status(200).json("Comment deleted");
        } else {
            res.status(403).json("You can delete only your comment");
        }
    } catch (err) {
        res.status(500).json(err);
    }
});

// EDIT COMMENT
router.put("/:id/comment/:commentId", verifyToken, async (req, res) => {
    try {
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");

        const comment = post.comments.find(c => c._id.toString() === req.params.commentId);
        if (!comment) return res.status(404).json("Comment not found");

        if (comment.user.toString() === req.user.id || req.user.role === "Founder") {
            // We need to update a specific item in the array. 
            await Post.updateOne(
                { _id: req.params.id, "comments._id": req.params.commentId },
                { $set: { "comments.$.text": req.body.text, "comments.$.editedAt": new Date() } }
            );

            // Fetch the updated post to return correct comments array
            const updated = await Post.findById(req.params.id).populate("comments.user", "username profilePic role settings");

            // 🔥 REAL-TIME EMIT
            const io = req.app.get('io');
            if (io) {
                io.emit('comment.updated', { postId: req.params.id, comments: updated?.comments || [] });
            }

            // Return the updated comments array to the frontend
            res.status(200).json(updated.comments);
        } else {
            res.status(403).json("You can update only your comment");
        }
    } catch (err) {
        res.status(500).json(err);
    }
});

// EDIT POST
router.put("/:id", verifyToken, upload.fields([{ name: 'image', maxCount: 1 }, { name: 'audio', maxCount: 1 }]), async (req, res) => {
    try {
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");

        if (post.author.toString() === req.user.id || req.user.role === "Founder" || req.user.role === "Admin") {
            let updateData = { desc: req.body.desc };

            // Handle is18Plus
            if (req.body.is18Plus !== undefined) {
                updateData.is18Plus = req.body.is18Plus === 'true' || req.body.is18Plus === true;
            }

            // Handle Media Update if provided
            if (req.files && req.files.image && req.files.image[0]) {
                const uploadedImgFile = req.files.image[0];
                const mediaUrl = uploadedImgFile.path;
                const isVid = isVideoUploadFile(uploadedImgFile);
                if (isVid && post.cartelId) {
                    deleteCloudinaryFile(mediaUrl).catch(() => { });
                    return res.status(400).json({ message: "Videos are not allowed in Sessions. Please upload an image." });
                }
                const mediaType = isVid ? "video" : "image";
                updateData.image = mediaUrl;
                updateData.videoUrl = mediaType === "video" ? mediaUrl : "";
                updateData.audioUrl = ""; // Clear audio if uploading image/video
            } else if (req.files && req.files.audio && req.files.audio[0]) {
                updateData.audioUrl = req.files.audio[0].path;
                updateData.image = ""; // Clear image if uploading audio
                updateData.videoUrl = ""; // Clear video if uploading audio
            } else if (req.body.videoUrl) {
                // For YouTube URLs
                updateData.videoUrl = req.body.videoUrl;
                updateData.image = ""; // Clear existing image
                updateData.audioUrl = ""; // Clear audio
            }

            const updatedPost = await Post.findByIdAndUpdate(
                req.params.id,
                { $set: updateData },
                { new: true }
            ).populate("author", "username profilePic role isPrivate isFollowersOnly followers settings");

            res.status(200).json(updatedPost);
        } else {
            res.status(403).json("You can update only your post");
        }
    } catch (err) {
        res.status(500).json(err);
    }
});


// DELETE POST
router.delete("/:id", verifyToken, async (req, res) => {
    try {
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json("Post not found");
        if (post.author.toString() === req.user.id || req.user.role === "Admin" || req.user.role === "Founder") {
            // 🗑️ CLOUDINARY CLEANUP: Delete post media + all comment audio
            const mediaToDelete = [];
            if (post.image) mediaToDelete.push(post.image);
            if (post.videoUrl && post.videoUrl !== post.image) mediaToDelete.push(post.videoUrl);
            if (post.audioUrl) mediaToDelete.push(post.audioUrl);
            if (post.thumbnailUrl) mediaToDelete.push(post.thumbnailUrl);
            // Collect all comment audio files
            (post.comments || []).forEach(c => {
                if (c.audioUrl) mediaToDelete.push(c.audioUrl);
            });

            console.log(`🗑️ [POST DELETE] Post ${req.params.id} has ${mediaToDelete.length} media files to clean:`, mediaToDelete);

            // AWAIT cleanup before deleting post
            try { await deleteCloudinaryFiles(mediaToDelete); } catch (e) { console.warn("Cloudinary cleanup partial fail:", e.message); }

            await post.deleteOne();

            // 🔥 REAL-TIME EMIT
            const io = req.app.get('io');
            if (io) {
                io.emit('post.deleted', { postId: req.params.id });
            }

            res.status(200).json("Post deleted");
        } else {
            res.status(403).json("You can delete only your post");
        }
    } catch (err) {
        res.status(500).json(err);
    }
});

// GET POST BY ID
router.get("/find/:id", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json("Post not found");
        const post = await Post.findById(req.params.id)
            .populate("author", "username profilePic role isPrivate isFollowersOnly followers settings")
            .populate("repostedBy", "username profilePic role isPrivate isFollowersOnly followers settings")
            .populate("comments.user", "username profilePic role settings");

        if (!post) return res.status(404).json("Post not found");

        const currentUserId = String(req.user?.id || req.user?.userId || '');
        const isFounder = req.user?.role === 'Founder';

        // Check author privacy
        const a = post.author || {};
        const isAuthorOwner = String(a?._id || a) === currentUserId;
        const isAuthorFollower = Array.isArray(a?.followers) && a.followers.some(id => String(id) === currentUserId);
        const isAuthorPrivate = !!(a?.isPrivate || a?.isFollowersOnly);
        const authorAllowed = !isAuthorPrivate || isAuthorOwner || isAuthorFollower || isFounder;

        if (!authorAllowed) {
            return res.status(403).json("Intel is encrypted. Clearance restricted.");
        }

        // Check reposter privacy (if it's a repost)
        if (post.isRepost && post.repostedBy) {
            const r = post.repostedBy || {};
            const isReposterOwner = String(r?._id || r) === currentUserId;
            const isReposterFollower = Array.isArray(r?.followers) && r.followers.some(id => String(id) === currentUserId);
            const isReposterPrivate = !!(r?.isPrivate || r?.isFollowersOnly);
            const reposterAllowed = !isReposterPrivate || isReposterOwner || isReposterFollower || isFounder;
            if (!reposterAllowed) {
                return res.status(403).json("Intel is encrypted. Clearance restricted.");
            }
        }

        res.status(200).json(post);
    } catch (err) {
        res.status(500).json(err);
    }
});

export default router;
