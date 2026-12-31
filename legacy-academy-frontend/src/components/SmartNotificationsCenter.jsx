import React, { useMemo, useState, memo } from 'react';
import { Icons } from './Icons';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const isSameId = (a, b) => {
    if (!a || !b) return false;
    const idA = typeof a === 'object' ? (a._id || a.id) : a;
    const idB = typeof b === 'object' ? (b._id || b.id) : b;
    return String(idA) === String(idB);
};

const getPostId = (n) => {
    const raw = n?.post || n?.postId;
    if (!raw) return '';
    return String(typeof raw === 'object' ? (raw._id || raw.id || '') : raw);
};

const getCommentId = (n) => {
    const raw = n?.commentId || n?.commentID;
    return raw ? String(raw) : '';
};

const getSenderId = (n) => {
    const raw = n?.sender?._id || n?.from?._id || n?.from;
    return raw ? String(raw) : '';
};

const getSenderName = (n, t) => {
    const candidate = n?.sender?.username || n?.fromUsername;
    if (candidate && candidate !== 'Unknown' && candidate !== 'Someone') return candidate;
    return t('ROLE_MEMBER', 'Member');
};

const getCategoryForType = (type) => {
    if (type === 'message') return 'messages';
    if (type === 'comment' || type === 'reply' || type === 'mention' || type === 'comment_pin' || type === 'security_alert') {
        return 'replies';
    }
    if (type === 'follow' || type === 'follow_request' || type === 'follow_accepted') {
        return 'follows';
    }
    return 'reactions';
};

const getPriorityScore = (n) => {
    let score = 30;
    switch (n?.type) {
        case 'follow_request': score = 100; break;
        case 'security_alert': score = 96; break;
        case 'message': score = 92; break;
        case 'mention':
        case 'reply': score = 88; break;
        case 'comment': score = 82; break;
        case 'comment_pin': score = 78; break;
        case 'follow':
        case 'follow_accepted': score = 62; break;
        case 'repost': score = 52; break;
        case 'comment_like':
        case 'comment_reaction':
        case 'reaction':
        case 'like': score = 36; break;
        case 'dislike': score = 30; break;
        default: score = 32;
    }
    if (!n?.read) score += 16;
    const isFounder = String(n?.sender?.role || n?.fromRole || '').toLowerCase() === 'founder';
    if (isFounder) score += 14;
    const ageMs = n?.createdAt ? (Date.now() - new Date(n.createdAt).getTime()) : DAY_MS * 7;
    if (ageMs < HOUR_MS) score += 10;
    else if (ageMs < DAY_MS) score += 4;
    return score;
};

const BUNDLABLE_TYPES = new Set(['like', 'reaction', 'comment_like', 'comment_reaction', 'repost', 'dislike']);

const getTypeMeta = (type) => {
    switch (type) {
        case 'like': return { badgeBg: 'bg-[#FF3040]', accent: 'bg-[#FF3040]', icon: Icons.Heart, text: 'text-[#FF3040]', labelKey: 'NOTIF_LIKE', labelDef: 'Liked your post', groupKey: 'NOTIF_GROUP_LIKED', groupDef: 'liked your post' };
        case 'dislike': return { badgeBg: 'bg-[#1877F2]', accent: 'bg-[#1877F2]', icon: Icons.ThumbsDown, text: 'text-[#1877F2]', labelKey: 'NOTIF_DISLIKE', labelDef: 'Disliked your post', groupKey: 'NOTIF_GROUP_DISLIKED', groupDef: 'disliked your post' };
        case 'repost': return { badgeBg: 'bg-emerald-600', accent: 'bg-emerald-500', icon: Icons.Repost, text: 'text-emerald-400', labelKey: 'NOTIF_REPOST', labelDef: 'Reposted your post', groupKey: 'NOTIF_GROUP_REPOSTED', groupDef: 'reposted your post' };
        case 'reaction': return { badgeBg: 'bg-red-600', accent: 'bg-red-500', icon: Icons.Sparkles, text: 'text-red-400', labelKey: 'NOTIF_REACTION', labelDef: 'Reacted to your post', groupKey: 'NOTIF_GROUP_REACTED', groupDef: 'reacted to your post' };
        case 'comment_reaction': return { badgeBg: 'bg-red-600', accent: 'bg-red-500', icon: Icons.Sparkles, text: 'text-red-400', labelKey: 'NOTIF_COMMENT_REACTION', labelDef: 'Reacted to your comment', groupKey: 'NOTIF_GROUP_COMMENT_REACTED', groupDef: 'reacted to your comment' };
        case 'comment': return { badgeBg: 'bg-blue-500', accent: 'bg-blue-500', icon: Icons.MessageSquare, text: 'text-blue-400', labelKey: 'NOTIF_COMMENT', labelDef: 'Commented' };
        case 'reply': return { badgeBg: 'bg-blue-500', accent: 'bg-blue-500', icon: Icons.MessageSquare, text: 'text-blue-400', labelKey: 'NOTIF_REPLY', labelDef: 'Replied' };
        case 'comment_like': return { badgeBg: 'bg-[#FF3040]', accent: 'bg-[#FF3040]', icon: Icons.Heart, text: 'text-[#FF3040]', labelKey: 'NOTIF_COMMENT_LIKE', labelDef: 'Liked your comment', groupKey: 'NOTIF_GROUP_COMMENT_LIKED', groupDef: 'liked your comment' };
        case 'comment_pin': return { badgeBg: 'bg-amber-500', accent: 'bg-amber-500', icon: Icons.Sparkles, text: 'text-amber-300', labelKey: 'NOTIF_COMMENT_PIN', labelDef: 'Pinned your comment' };
        case 'message': return { badgeBg: 'bg-emerald-600', accent: 'bg-emerald-500', icon: Icons.Mail, text: 'text-emerald-400', labelKey: 'NOTIF_MESSAGE', labelDef: 'Sent a message' };
        case 'follow': return { badgeBg: 'bg-white', accent: 'bg-white', icon: Icons.UserPlus, text: 'text-white/90', light: true, labelKey: 'NOTIF_FOLLOW', labelDef: 'New follower' };
        case 'follow_accepted': return { badgeBg: 'bg-white', accent: 'bg-white', icon: Icons.UserPlus, text: 'text-white/90', light: true, labelKey: 'NOTIF_FOLLOW_ACCEPTED', labelDef: 'Follow accepted' };
        case 'follow_request': return { badgeBg: 'bg-purple-500', accent: 'bg-purple-500', icon: Icons.Shield, text: 'text-purple-300', labelKey: 'NOTIF_REQUEST', labelDef: 'Follow request' };
        case 'security_alert': return { badgeBg: 'bg-orange-500', accent: 'bg-orange-500', icon: Icons.ShieldCheck, text: 'text-orange-400', labelKey: 'NOTIF_SECURITY', labelDef: 'Security alert' };
        case 'mention': return { badgeBg: 'bg-[#1D9BF0]', accent: 'bg-[#1D9BF0]', icon: Icons.AtSign, text: 'text-[#1D9BF0]', labelKey: 'NOTIF_MENTION', labelDef: 'Mentioned you' };
        default: return { badgeBg: 'bg-neutral-600', accent: 'bg-neutral-500', icon: Icons.Bell, text: 'text-white/75', labelKey: 'NOTIF_DEFAULT', labelDef: 'New activity' };
    }
};

const getTimeBucket = (createdAt) => {
    const ts = createdAt ? new Date(createdAt).getTime() : 0;
    if (!Number.isFinite(ts) || ts <= 0) return 'earlier';
    const now = new Date();
    const diff = now.getTime() - ts;
    if (diff < HOUR_MS) return 'recent';
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (ts >= startOfToday) return 'today';
    if (ts >= startOfToday - DAY_MS) return 'yesterday';
    return 'earlier';
};

const buildSmartItems = (list, { bundle = true, sortByPriority = false } = {}) => {
    const items = [];
    const bundleMap = new Map();

    for (const n of list) {
        const postId = getPostId(n);
        const canBundle = bundle && postId && BUNDLABLE_TYPES.has(n.type);
        if (canBundle) {
            const key = `${n.type}:${postId}`;
            const existing = bundleMap.get(key);
            if (existing) {
                existing.notes.push(n);
                if (!n.read) existing.hasUnread = true;
                const sid = getSenderId(n) || n.fromUsername || '';
                if (sid && !existing.senderKeys.has(sid)) {
                    existing.senderKeys.add(sid);
                    existing.uniqueSenders.push(n);
                }
                const ts = n.createdAt ? new Date(n.createdAt).getTime() : 0;
                if (ts > existing.latestAt) existing.latestAt = ts;
                existing.priority = Math.max(existing.priority, getPriorityScore(n));
                continue;
            }
            const senderKeys = new Set();
            const sid = getSenderId(n) || n.fromUsername || '';
            if (sid) senderKeys.add(sid);
            const entry = {
                kind: 'bundle',
                key,
                type: n.type,
                postId,
                notes: [n],
                uniqueSenders: [n],
                senderKeys,
                hasUnread: !n.read,
                latestAt: n.createdAt ? new Date(n.createdAt).getTime() : 0,
                priority: getPriorityScore(n),
            };
            bundleMap.set(key, entry);
            items.push(entry);
        } else {
            items.push({
                kind: 'single',
                key: n._id || `${n.type}:${n.createdAt}:${Math.random()}`,
                note: n,
                hasUnread: !n.read,
                latestAt: n.createdAt ? new Date(n.createdAt).getTime() : 0,
                priority: getPriorityScore(n),
            });
        }
    }

    // Demote single-note bundles back to plain single items for cleaner actions
    const normalized = items.map((it) => {
        if (it.kind === 'bundle' && it.notes.length === 1) {
            const only = it.notes[0];
            return {
                kind: 'single',
                key: only._id || it.key,
                note: only,
                hasUnread: !only.read,
                latestAt: it.latestAt,
                priority: it.priority,
            };
        }
        return it;
    });

    if (sortByPriority) {
        normalized.sort((a, b) => (b.priority - a.priority) || (b.latestAt - a.latestAt));
    } else {
        normalized.sort((a, b) => b.latestAt - a.latestAt);
    }
    return normalized;
};

const SingleNotifRow = memo(({
    note,
    onViewProfile,
    onOpenPost,
    onOpenChat,
    onAcceptRequest,
    onRejectRequest,
    isSelected,
    selectionMode,
    onToggleSelect,
    ProfileAvatar,
    VerifiedBadge,
    CyberDate,
    resolveMediaUrl,
    getActiveStreak,
    t,
    lang,
    nested = false,
}) => {
    const meta = getTypeMeta(note.type);
    const IconComp = meta.icon;
    const isFounder = String(note?.sender?.role || note?.fromRole || '').toLowerCase() === 'founder';
    const senderName = getSenderName(note, t);
    const postId = getPostId(note);
    const streak = getActiveStreak ? getActiveStreak(note?.sender) : 0;

    const handleClick = () => {
        if (selectionMode && onToggleSelect && note._id) {
            onToggleSelect(note._id);
            return;
        }
        if (note.type === 'message') onOpenChat?.(note.sender || { _id: note.from, username: note.fromUsername, profilePic: note.fromProfilePic });
        else if (note.type === 'follow_request') onViewProfile?.(note.sender || { _id: note.from, username: note.fromUsername });
        else if (postId) onOpenPost?.(postId, getCommentId(note) || undefined);
        else onViewProfile?.(note.sender || { _id: note.from, username: note.fromUsername });
    };

    return (
        <div
            onClick={handleClick}
            className={`relative flex items-start gap-3 cursor-pointer border transition-colors duration-150 overflow-hidden ${
                nested ? 'p-2.5 sm:p-3 rounded-xl border-white/[0.06] bg-black/50' : 'p-3.5 sm:p-4 rounded-2xl'
            } ${
                isSelected
                    ? 'bg-red-600/[0.08] border-red-500/55'
                    : note.read
                        ? (nested ? 'sm:hover:bg-white/[0.04]' : 'bg-[#070709] border-white/[0.08] sm:hover:border-white/[0.18]')
                        : 'bg-[#0d0d10] border-white/[0.16] sm:hover:border-white/[0.28]'
            }`}
        >
            {!note.read && !isSelected && !nested && (
                <span className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full ${meta.accent}`} />
            )}

            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    onViewProfile?.(note.sender || { _id: note.from, username: note.fromUsername, profilePic: note.fromProfilePic });
                }}
                className="relative shrink-0 mt-0.5 bg-transparent border-0 p-0 cursor-pointer"
                aria-label={senderName}
            >
                <div className={`${nested ? 'w-9 h-9' : 'w-10 h-10 sm:w-11 sm:h-11'} rounded-full overflow-hidden border border-white/[0.12] bg-neutral-900`}>
                    <ProfileAvatar user={{ username: note.fromUsername, profilePic: note.fromProfilePic, ...(note.sender || {}) }} />
                </div>
                <span className={`absolute -bottom-0.5 -right-0.5 ${meta.badgeBg} rounded-full p-1 border-2 border-black z-10`}>
                    <IconComp className={`w-2.5 h-2.5 ${meta.light ? 'text-black' : 'text-white'} fill-current`} />
                </span>
            </button>

            <div className="flex-1 min-w-0 text-left">
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="font-bold text-white text-[13.5px] sm:text-[14px] leading-[1.3] pb-[1px] truncate">
                        {senderName}
                    </span>
                    <VerifiedBadge isFounder={isFounder} isUser={!isFounder} className="w-3.5 h-3.5 shrink-0" user={note.sender} />
                    {isFounder && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#120606] border border-red-500/35 text-[10px] font-semibold text-[#ff5a3c] leading-none shrink-0">
                            {t('ROLE_FOUNDER', 'Founder')}
                        </span>
                    )}
                    {streak > 0 && (
                        <span className="text-orange-400 font-bold text-[11px] shrink-0 inline-flex items-center gap-0.5 tabular-nums">
                            <Icons.Streak className="w-[1.1em] h-[1.1em]" />{streak}
                        </span>
                    )}
                    {!note.read && (
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                    )}
                </div>

                <div className={`text-[12.5px] mt-0.5 font-medium leading-snug ${meta.text}`}>
                    {t(meta.labelKey, meta.labelDef)}
                </div>

                {note.text && !nested && (
                    <div className="text-[12.5px] text-white/75 mt-1.5 px-2.5 py-1.5 bg-black/60 border border-white/[0.07] rounded-xl line-clamp-2 leading-relaxed break-words">
                        {note.text}
                    </div>
                )}

                <div className="flex items-center justify-between gap-2 mt-1.5 flex-wrap">
                    <div className="text-[11px] text-white/45">
                        <CyberDate date={note.createdAt} t={t} lang={lang} />
                    </div>
                    {!nested && note.type === 'message' && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onOpenChat?.(note.sender || { _id: note.from, username: note.fromUsername, profilePic: note.fromProfilePic });
                            }}
                            className="px-3 py-1 rounded-full bg-white text-black text-[11px] font-bold hover:opacity-90 active:scale-95 transition cursor-pointer"
                        >
                            {t('NOTIF_REPLY_CTA', 'Reply')}
                        </button>
                    )}
                    {!nested && (note.type === 'comment' || note.type === 'reply' || note.type === 'mention') && postId && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onOpenPost?.(postId, getCommentId(note) || undefined);
                            }}
                            className="px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/[0.12] text-white/90 text-[11px] font-semibold hover:bg-white/[0.14] active:scale-95 transition cursor-pointer"
                        >
                            {t('VIEW', 'View')}
                        </button>
                    )}
                </div>

                {note.type === 'follow_request' && (
                    <div className="flex gap-2 mt-2.5" onClick={(e) => e.stopPropagation()}>
                        <button
                            type="button"
                            onClick={() => onAcceptRequest?.(note.sender?._id || note.from, note._id)}
                            className="flex-1 py-2 bg-white text-black text-[12px] font-bold rounded-full hover:opacity-90 active:scale-[0.98] transition cursor-pointer"
                        >
                            {t('ACCEPT', 'Accept')}
                        </button>
                        <button
                            type="button"
                            onClick={() => onRejectRequest?.(note.sender?._id || note.from, note._id)}
                            className="flex-1 py-2 bg-white/[0.07] border border-white/[0.12] text-white text-[12px] font-bold rounded-full hover:bg-white/[0.14] active:scale-[0.98] transition cursor-pointer"
                        >
                            {t('REJECT', 'Decline')}
                        </button>
                    </div>
                )}
            </div>

            {note.postImage && !nested && (
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl border border-white/[0.1] overflow-hidden shrink-0 self-center bg-neutral-950">
                    <img
                        src={resolveMediaUrl(note.postImage, 144)}
                        className="w-full h-full object-cover"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => { e.target.style.display = 'none'; }}
                        alt=""
                    />
                </div>
            )}

            <button
                type="button"
                aria-label={isSelected ? t('DESELECT_ALL', 'Deselect') : t('SELECT_ALL', 'Select')}
                aria-pressed={isSelected}
                className="w-8 h-8 -mr-1 shrink-0 self-center rounded-full flex items-center justify-center cursor-pointer bg-transparent border-0"
                onClick={(e) => {
                    e.stopPropagation();
                    if (onToggleSelect && note._id) onToggleSelect(note._id);
                }}
            >
                <span className={`w-5 h-5 rounded-full border-[1.75px] flex items-center justify-center transition-colors ${
                    isSelected
                        ? 'bg-red-600 border-red-600 text-white'
                        : 'border-white/25 bg-black/40 sm:hover:border-white/55'
                }`}>
                    {isSelected && <Icons.Check className="w-3 h-3 text-white" strokeWidth={3} />}
                </span>
            </button>
        </div>
    );
});

const SmartNotificationsCenter = ({
    alerts = [],
    users = [],
    selectedNotifs = [],
    setSelectedNotifs,
    onMarkAllRead,
    onDeleteSelected,
    onDeleteAll,
    onEnablePush,
    onViewProfile,
    onOpenPost,
    onOpenChat,
    onAcceptRequest,
    onRejectRequest,
    ProfileAvatar,
    VerifiedBadge,
    CyberDate,
    resolveMediaUrl,
    getActiveStreak,
    t,
    lang,
}) => {
    const [activeFilter, setActiveFilter] = useState('priority'); // 'all' | 'priority' | 'replies' | 'follows' | 'messages' | 'reactions'
    const [unreadOnly, setUnreadOnly] = useState(false);
    const [expandedBundles, setExpandedBundles] = useState({});

    const enrichedAlerts = useMemo(() => {
        return (alerts || []).map((n) => {
            const resolvedSender = users?.find((u) => isSameId(u._id, n.from)) || n.sender;
            return { ...n, sender: resolvedSender };
        });
    }, [alerts, users]);

    const stats = useMemo(() => {
        const s = {
            total: enrichedAlerts.length,
            unread: 0,
            replies: 0,
            repliesUnread: 0,
            follows: 0,
            followsUnread: 0,
            messages: 0,
            messagesUnread: 0,
            reactions: 0,
            reactionsUnread: 0,
            requests: 0,
        };
        enrichedAlerts.forEach((n) => {
            const cat = getCategoryForType(n.type);
            s[cat] += 1;
            if (!n.read) {
                s.unread += 1;
                s[`${cat}Unread`] += 1;
            }
            if (n.type === 'follow_request') s.requests += 1;
        });
        return s;
    }, [enrichedAlerts]);

    const digestParts = useMemo(() => {
        const parts = [];
        if (stats.unread > 0) parts.push(`${stats.unread} ${t('NOTIF_UNREAD_LABEL', 'unread')}`);
        if (stats.requests > 0) parts.push(`${stats.requests} ${t('NOTIF_FILTER_FOLLOWS', 'follows').toLowerCase()}`);
        if (stats.messagesUnread > 0) parts.push(`${stats.messagesUnread} ${t('NOTIF_FILTER_MESSAGES', 'messages').toLowerCase()}`);
        if (stats.repliesUnread > 0) parts.push(`${stats.repliesUnread} ${t('NOTIF_FILTER_REPLIES', 'replies').toLowerCase()}`);
        if (stats.reactionsUnread > 0) parts.push(`${stats.reactionsUnread} ${t('NOTIF_FILTER_REACTIONS', 'reactions').toLowerCase()}`);
        if (parts.length === 0) {
            return stats.total > 0 ? t('NOTIF_ALL_CAUGHT_UP', 'All caught up') : t('NO_NOTIFS', 'No notifications');
        }
        return parts.slice(0, 4).join(' · ');
    }, [stats, t]);

    const filteredAlerts = useMemo(() => {
        let base = enrichedAlerts;
        if (unreadOnly) base = base.filter((n) => !n.read);
        if (activeFilter !== 'all' && activeFilter !== 'priority') {
            base = base.filter((n) => getCategoryForType(n.type) === activeFilter);
        }
        return base;
    }, [enrichedAlerts, activeFilter, unreadOnly]);

    const smartItems = useMemo(() => {
        return buildSmartItems(filteredAlerts, {
            bundle: true,
            sortByPriority: activeFilter === 'priority',
        });
    }, [filteredAlerts, activeFilter]);

    const timeBuckets = useMemo(() => {
        if (activeFilter === 'priority') return null;
        const order = [
            { id: 'recent', label: t('NOTIF_BUCKET_RECENT', 'Last hour') },
            { id: 'today', label: t('NOTIF_BUCKET_TODAY', 'Today') },
            { id: 'yesterday', label: t('NOTIF_BUCKET_YESTERDAY', 'Yesterday') },
            { id: 'earlier', label: t('NOTIF_BUCKET_EARLIER', 'Earlier') },
        ];
        const map = { recent: [], today: [], yesterday: [], earlier: [] };
        smartItems.forEach((it) => {
            const refDate = it.kind === 'bundle' ? it.notes[0]?.createdAt : it.note?.createdAt;
            map[getTimeBucket(refDate)].push(it);
        });
        return order.map((b) => ({ ...b, items: map[b.id] })).filter((b) => b.items.length > 0);
    }, [smartItems, activeFilter, t]);

    const filters = [
        { id: 'priority', label: t('NOTIF_FILTER_PRIORITY', 'Smart'), count: stats.unread, isSmart: true },
        { id: 'all', label: t('NOTIF_FILTER_ALL', 'All'), count: stats.total },
        { id: 'replies', label: t('NOTIF_FILTER_REPLIES', 'Replies'), count: stats.repliesUnread },
        { id: 'messages', label: t('NOTIF_FILTER_MESSAGES', 'Messages'), count: stats.messagesUnread },
        { id: 'follows', label: t('NOTIF_FILTER_FOLLOWS', 'Follows'), count: stats.followsUnread },
        { id: 'reactions', label: t('NOTIF_FILTER_REACTIONS', 'Reactions'), count: stats.reactionsUnread },
    ];

    const toggleId = (id) => {
        if (!id) return;
        setSelectedNotifs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const toggleBundleIds = (ids) => {
        const clean = ids.filter(Boolean);
        if (clean.length === 0) return;
        setSelectedNotifs((prev) => {
            const allSelected = clean.every((id) => prev.includes(id));
            if (allSelected) return prev.filter((id) => !clean.includes(id));
            return [...new Set([...prev, ...clean])];
        });
    };

    const renderSmartItem = (item) => {
        if (item.kind === 'single') {
            const n = item.note;
            return (
                <SingleNotifRow
                    key={item.key}
                    note={n}
                    onViewProfile={onViewProfile}
                    onOpenPost={onOpenPost}
                    onOpenChat={onOpenChat}
                    onAcceptRequest={onAcceptRequest}
                    onRejectRequest={onRejectRequest}
                    isSelected={selectedNotifs.includes(n._id)}
                    selectionMode={selectedNotifs.length > 0}
                    onToggleSelect={toggleId}
                    ProfileAvatar={ProfileAvatar}
                    VerifiedBadge={VerifiedBadge}
                    CyberDate={CyberDate}
                    resolveMediaUrl={resolveMediaUrl}
                    getActiveStreak={getActiveStreak}
                    t={t}
                    lang={lang}
                />
            );
        }

        // Bundled multi-user card (unique Smart Grouping — zero spam!)
        const meta = getTypeMeta(item.type);
        const IconComp = meta.icon;
        const primary = item.uniqueSenders[0] || item.notes[0];
        const second = item.uniqueSenders[1] || null;
        const remainingCount = Math.max(0, item.uniqueSenders.length - 2);
        const ids = item.notes.map((n) => n._id).filter(Boolean);
        const allSelected = ids.length > 0 && ids.every((id) => selectedNotifs.includes(id));
        const isExpanded = Boolean(expandedBundles[item.key]);
        const previewNote = item.notes.find((n) => n.text) || primary;
        const thumbNote = item.notes.find((n) => n.postImage) || null;
        const headlineNames = second
            ? `${getSenderName(primary, t)}, ${getSenderName(second, t)}${remainingCount > 0 ? ` +${remainingCount}` : ''}`
            : `${getSenderName(primary, t)} (${item.notes.length}×)`;

        return (
            <div
                key={item.key}
                className={`relative rounded-2xl border overflow-hidden transition-colors ${
                    allSelected
                        ? 'bg-red-600/[0.08] border-red-500/55'
                        : item.hasUnread
                            ? 'bg-[#0d0d10] border-white/[0.16]'
                            : 'bg-[#070709] border-white/[0.08]'
                }`}
            >
                {item.hasUnread && !allSelected && (
                    <span className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full ${meta.accent}`} />
                )}
                <div
                    onClick={() => {
                        if (selectedNotifs.length > 0) {
                            toggleBundleIds(ids);
                        } else if (item.postId) {
                            onOpenPost?.(item.postId);
                        }
                    }}
                    className="flex items-start gap-3 p-3.5 sm:p-4 cursor-pointer"
                >
                    {/* Crisp overlapping avatar stack */}
                    <div className="relative flex -space-x-2.5 shrink-0 mt-0.5 pr-1">
                        {item.uniqueSenders.slice(0, 3).map((sn, idx) => (
                            <div
                                key={`${getSenderId(sn) || idx}-${idx}`}
                                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border-2 border-black bg-neutral-900"
                            >
                                <ProfileAvatar user={{ username: sn.fromUsername, profilePic: sn.fromProfilePic, ...(sn.sender || {}) }} />
                            </div>
                        ))}
                        <span className={`absolute -bottom-0.5 right-0 ${meta.badgeBg} rounded-full p-1 border-2 border-black z-10`}>
                            <IconComp className={`w-2.5 h-2.5 ${meta.light ? 'text-black' : 'text-white'} fill-current`} />
                        </span>
                    </div>

                    <div className="flex-1 min-w-0 text-left">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-white text-[13.5px] sm:text-[14px] leading-snug">
                                {headlineNames}
                            </span>
                            {item.hasUnread && (
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                            )}
                        </div>
                        <div className={`text-[12.5px] font-medium mt-0.5 ${meta.text}`}>
                            {t(meta.groupKey || meta.labelKey, meta.groupDef || meta.labelDef)}
                        </div>
                        {previewNote?.text && (
                            <div className="text-[12px] text-white/70 mt-1.5 px-2.5 py-1.5 bg-black/55 border border-white/[0.06] rounded-xl line-clamp-2 break-words">
                                {previewNote.text}
                            </div>
                        )}
                        <div className="flex items-center gap-2.5 mt-2 flex-wrap">
                            <span className="text-[11px] text-white/45">
                                <CyberDate date={primary?.createdAt} t={t} lang={lang} />
                            </span>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedBundles((prev) => ({ ...prev, [item.key]: !prev[item.key] }));
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.07] border border-white/[0.12] text-white/80 hover:text-white text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                                <span>
                                    {isExpanded
                                        ? t('NOTIF_HIDE_GROUP', 'Hide')
                                        : `${t('NOTIF_SHOW_ALL', 'Show all')} (${item.notes.length})`}
                                </span>
                                <Icons.ChevronDown className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                            </button>
                        </div>
                    </div>

                    {thumbNote?.postImage && (
                        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl border border-white/[0.1] overflow-hidden shrink-0 self-center bg-neutral-950">
                            <img
                                src={resolveMediaUrl(thumbNote.postImage, 144)}
                                className="w-full h-full object-cover"
                                loading="lazy"
                                decoding="async"
                                onError={(e) => { e.target.style.display = 'none'; }}
                                alt=""
                            />
                        </div>
                    )}

                    <button
                        type="button"
                        aria-label={allSelected ? t('DESELECT_ALL', 'Deselect') : t('SELECT_ALL', 'Select')}
                        aria-pressed={allSelected}
                        className="w-8 h-8 -mr-1 shrink-0 self-center rounded-full flex items-center justify-center cursor-pointer bg-transparent border-0"
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleBundleIds(ids);
                        }}
                    >
                        <span className={`w-5 h-5 rounded-full border-[1.75px] flex items-center justify-center transition-colors ${
                            allSelected
                                ? 'bg-red-600 border-red-600 text-white'
                                : 'border-white/25 bg-black/40 sm:hover:border-white/55'
                        }`}>
                            {allSelected && <Icons.Check className="w-3 h-3 text-white" strokeWidth={3} />}
                        </span>
                    </button>
                </div>

                {isExpanded && (
                    <div className="px-3 pb-3 pt-1 border-t border-white/[0.08] space-y-2 bg-black/35">
                        {item.notes.map((sn, idx) => (
                            <SingleNotifRow
                                key={sn._id || `${item.key}-sub-${idx}`}
                                note={sn}
                                nested={true}
                                onViewProfile={onViewProfile}
                                onOpenPost={onOpenPost}
                                onOpenChat={onOpenChat}
                                onAcceptRequest={onAcceptRequest}
                                onRejectRequest={onRejectRequest}
                                isSelected={selectedNotifs.includes(sn._id)}
                                selectionMode={selectedNotifs.length > 0}
                                onToggleSelect={toggleId}
                                ProfileAvatar={ProfileAvatar}
                                VerifiedBadge={VerifiedBadge}
                                CyberDate={CyberDate}
                                resolveMediaUrl={resolveMediaUrl}
                                getActiveStreak={getActiveStreak}
                                t={t}
                                lang={lang}
                            />
                        ))}
                    </div>
                )}
            </div>
        );
    };

    const showPushPrompt = typeof Notification !== 'undefined'
        && Notification.permission !== 'granted'
        && Notification.permission !== 'denied';

    return (
        <div className="animate-fade-in px-3.5 sm:px-6 pt-4 pb-24 space-y-4">
            {/* Header + Smart Digest */}
            <div className="space-y-3">
                <div className="flex items-start justify-between gap-3 px-0.5">
                    <div className="min-w-0">
                        <h2 className="text-[19px] sm:text-[21px] font-bold text-white tracking-[-0.02em] leading-tight truncate">
                            {t('NOTIFICATIONS_TITLE', 'Notifications')}
                        </h2>
                        <div className="flex items-center gap-2 mt-1 min-w-0">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${stats.unread > 0 ? 'bg-red-500' : 'bg-emerald-400'}`} />
                            <p className="text-[12px] text-white/55 font-medium truncate">
                                {digestParts}
                            </p>
                        </div>
                    </div>

                    {alerts.length > 0 && (
                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={onMarkAllRead}
                                title={t('MARK_ALL_READ', 'Mark all as read')}
                                aria-label={t('MARK_ALL_READ', 'Mark all as read')}
                                className="h-9 min-w-[36px] px-2.5 sm:px-3.5 rounded-full bg-white/[0.07] border border-white/[0.12] text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 sm:hover:bg-white/[0.14] active:scale-95 transition-colors cursor-pointer"
                            >
                                <Icons.Check className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={2.4} />
                                <span className="hidden sm:inline whitespace-nowrap">{t('MARK_ALL_READ', 'Mark all as read')}</span>
                            </button>
                            <button
                                type="button"
                                onClick={selectedNotifs.length > 0 ? onDeleteSelected : onDeleteAll}
                                title={selectedNotifs.length > 0 ? `${t('DELETE_SELECTED', 'Delete Selected')} (${selectedNotifs.length})` : t('CLEAR_ALL', 'Clear all')}
                                aria-label={selectedNotifs.length > 0 ? `${t('DELETE_SELECTED', 'Delete Selected')} (${selectedNotifs.length})` : t('CLEAR_ALL', 'Clear all')}
                                className={`h-9 min-w-[36px] px-2.5 sm:px-3.5 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-colors cursor-pointer ${
                                    selectedNotifs.length > 0
                                        ? 'bg-red-600 border border-red-600 text-white sm:hover:bg-red-500'
                                        : 'bg-red-500/10 border border-red-500/25 text-red-400 sm:hover:bg-red-500/20'
                                }`}
                            >
                                <Icons.Trash className="w-4 h-4 shrink-0" />
                                {selectedNotifs.length > 0 ? (
                                    <span className="tabular-nums font-bold">{selectedNotifs.length}</span>
                                ) : (
                                    <span className="hidden sm:inline whitespace-nowrap">{t('CLEAR_ALL', 'Clear all')}</span>
                                )}
                            </button>
                        </div>
                    )}
                </div>

                {/* Smart Filter Chips + Unread-only toggle */}
                {alerts.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {filters.map((f) => {
                            const active = activeFilter === f.id;
                            return (
                                <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => setActiveFilter(f.id)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[12px] font-semibold shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
                                        active
                                            ? 'bg-white text-black border-transparent'
                                            : 'bg-[#08080a] text-white/70 border-white/[0.12] hover:border-white/30 hover:text-white'
                                    }`}
                                >
                                    {f.isSmart && <Icons.Sparkles className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-black' : 'text-white/70'}`} />}
                                    <span>{f.label}</span>
                                    {f.count > 0 && (
                                        <span className={`px-1.5 py-[1px] rounded-full text-[10.5px] font-bold tabular-nums leading-[1.35] ${
                                            active
                                                ? 'bg-black/15 text-black'
                                                : (f.id === 'all' ? 'bg-white/[0.08] text-white/60' : 'bg-red-500/20 text-red-300')
                                        }`}>
                                            {f.count}
                                        </span>
                                    )}
                                </button>
                            );
                        })}

                        <button
                            type="button"
                            onClick={() => setUnreadOnly((v) => !v)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[12px] font-semibold shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
                                unreadOnly
                                    ? 'bg-red-600/20 border-red-500/50 text-red-300'
                                    : 'bg-transparent border-white/[0.1] text-white/55 hover:text-white'
                            }`}
                        >
                            <span className={`w-1.5 h-1.5 rounded-full ${unreadOnly ? 'bg-red-400' : 'bg-white/35'}`} />
                            <span>{t('NOTIF_UNREAD_ONLY', 'Unread')}</span>
                        </button>
                    </div>
                )}

                {/* Selection Bar */}
                {alerts.length > 0 && selectedNotifs.length > 0 && (
                    <div className="px-3 py-2 rounded-2xl bg-[#0d0d10] border border-white/[0.12] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <button
                                type="button"
                                onClick={() => {
                                    const allIds = alerts.map((a) => a._id).filter(Boolean);
                                    setSelectedNotifs((prev) => (prev.length === allIds.length ? [] : allIds));
                                }}
                                className="px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-white text-[12px] font-semibold hover:bg-white/[0.14] active:scale-95 transition cursor-pointer whitespace-nowrap"
                            >
                                {selectedNotifs.length === alerts.filter((a) => a._id).length
                                    ? t('DESELECT_ALL', 'Clear selection')
                                    : t('SELECT_ALL', 'Select all')}
                            </button>
                            <span className="text-[12px] text-white/75 font-medium tabular-nums truncate">
                                {selectedNotifs.length} {t('SELECTED_COUNT', 'selected')}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setSelectedNotifs([])}
                            aria-label={t('CANCEL', 'Cancel')}
                            className="w-8 h-8 rounded-full bg-white/[0.06] text-white/75 flex items-center justify-center sm:hover:bg-white/[0.14] sm:hover:text-white cursor-pointer shrink-0"
                        >
                            <Icons.X className="w-4 h-4" />
                        </button>
                    </div>
                )}

                {/* Web Push Prompt */}
                {showPushPrompt && (
                    <button
                        type="button"
                        onClick={onEnablePush}
                        className="w-full sm:w-auto px-4 py-2.5 rounded-full bg-white text-black hover:opacity-90 active:scale-[0.98] font-bold text-[12.5px] flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                        <Icons.Bell className="w-3.5 h-3.5 text-black" strokeWidth={2.4} />
                        <span>{t('ENABLE_PUSH', 'Enable Push')}</span>
                    </button>
                )}
            </div>

            {/* Smart List / Time-Bucketed Timeline */}
            {smartItems.length === 0 ? (
                <div className="rounded-[20px] border border-white/[0.08] bg-[#060608] py-14 px-6 text-center space-y-2">
                    <Icons.Bell className="w-7 h-7 text-white/30 mx-auto" />
                    <p className="text-[14px] font-semibold text-white/85">
                        {unreadOnly
                            ? t('NOTIF_ALL_CAUGHT_UP', 'All caught up')
                            : t('NO_NOTIFS', 'No notifications yet')}
                    </p>
                    {unreadOnly && (
                        <button
                            type="button"
                            onClick={() => setUnreadOnly(false)}
                            className="mt-2 px-4 py-1.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-white text-[12px] font-semibold cursor-pointer hover:bg-white/[0.14]"
                        >
                            {t('NOTIF_SHOW_ALL', 'Show all')}
                        </button>
                    )}
                </div>
            ) : activeFilter === 'priority' ? (
                <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-1">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/45 inline-flex items-center gap-1.5">
                            <Icons.Sparkles className="w-3 h-3" />
                            <span>{t('NOTIF_SMART_ORDER', 'Smart priority')}</span>
                        </span>
                        <span className="text-[11px] font-mono text-white/40 tabular-nums">{smartItems.length}</span>
                    </div>
                    <div className="space-y-2.5">
                        {smartItems.map(renderSmartItem)}
                    </div>
                </div>
            ) : (
                <div className="space-y-5">
                    {timeBuckets.map((bucket) => (
                        <div key={bucket.id} className="space-y-2.5">
                            <div className="flex items-center justify-between px-1">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/45">
                                    {bucket.label}
                                </span>
                                <span className="text-[11px] font-mono text-white/35 tabular-nums">
                                    {bucket.items.length}
                                </span>
                            </div>
                            <div className="space-y-2.5">
                                {bucket.items.map(renderSmartItem)}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default SmartNotificationsCenter;
