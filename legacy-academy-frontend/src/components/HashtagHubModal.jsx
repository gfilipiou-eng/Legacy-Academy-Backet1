import React, { useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icons } from './Icons';
import { playCyberSFX } from '../utils/sounds';

const extractHashtagsFromText = (text) => {
    if (!text || typeof text !== 'string') return [];
    const matches = text.match(/#[\p{L}\p{N}_]+/gu);
    return matches ? matches : [];
};

const normalizeTagKey = (tag) => {
    if (!tag) return '';
    const clean = String(tag).trim();
    return (clean.startsWith('#') ? clean : `#${clean}`).toLowerCase();
};

const postEngagementScore = (post) => {
    if (!post) return 0;
    const likes = Array.isArray(post.likes) ? post.likes.length : 0;
    const reposts = Array.isArray(post.reposts) ? post.reposts.length : 0;
    const comments = Array.isArray(post.comments) ? post.comments.length : 0;
    const reactions = Object.values(post.reactions || {}).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0
    );
    return likes + reactions + reposts * 2 + comments * 2;
};

const HashtagHubModal = ({
    tag,
    onClose,
    posts = [],
    users = [],
    user,
    trendingStats = [],
    followedHashtags = [],
    followCounts = {},
    onToggleFollowHashtag,
    onComposeWithHashtag,
    onSelectHashtag,
    renderPostCard,
    onOpenMedia,
    onViewProfile,
    ProfileAvatar,
    VerifiedBadge,
    resolveMediaUrl,
    t = (k, d) => d || k,
}) => {
    const [activeSubTab, setActiveSubTab] = useState('top'); // 'top' | 'latest' | 'media' | 'people'

    const tagKey = useMemo(() => normalizeTagKey(tag), [tag]);
    const isFollowed = followedHashtags.includes(tagKey);

    useEffect(() => {
        if (tag) setActiveSubTab('top');
    }, [tagKey]);

    const {
        matchingPosts,
        mediaPosts,
        relatedTags,
        contributors,
        totalEngagement,
        recent24hCount,
        totalPostsCount,
        voicesCount,
        followersCount,
        displayTag,
        trendingRank,
    } = useMemo(() => {
        if (!tagKey) {
            return {
                matchingPosts: [],
                mediaPosts: [],
                relatedTags: [],
                contributors: [],
                totalEngagement: 0,
                recent24hCount: 0,
                totalPostsCount: 0,
                voicesCount: 0,
                followersCount: 0,
                displayTag: '',
                trendingRank: null,
            };
        }

        const casingCounts = {};
        const relatedCounts = {};
        const contribMap = new Map();
        const now = Date.now();
        let engagementSum = 0;
        let last24h = 0;

        const seenPostIds = new Set();
        const filtered = (posts || []).filter((p) => {
            const isStory = p.isStory === true || String(p.isStory) === 'true';
            if (isStory) return false;
            const canonicalId = String(p.originalPost || p._id || '');
            if (canonicalId && seenPostIds.has(canonicalId)) return false;
            const tagsInPost = extractHashtagsFromText(p.desc || '');
            const matched = tagsInPost.some((raw) => raw.toLowerCase() === tagKey);
            if (!matched) return false;
            if (canonicalId) seenPostIds.add(canonicalId);

            // Count original casing frequency
            tagsInPost.forEach((raw) => {
                const lower = raw.toLowerCase();
                if (lower === tagKey) {
                    casingCounts[raw] = (casingCounts[raw] || 0) + 1;
                } else {
                    if (!relatedCounts[lower]) relatedCounts[lower] = { key: lower, label: raw, count: 0 };
                    relatedCounts[lower].count += 1;
                }
            });

            const eng = postEngagementScore(p);
            engagementSum += eng;
            if (p.createdAt && now - new Date(p.createdAt).getTime() <= 24 * 60 * 60 * 1000) {
                last24h += 1;
            }

            const authorObj = (p.author && typeof p.author === 'object') ? p.author
                : (p.user && typeof p.user === 'object') ? p.user : null;
            const authorId = String(authorObj?._id || p.author || p.user || p.authorId || '');
            if (authorId) {
                const fullUser = users?.find((u) => String(u._id) === authorId) || authorObj || { _id: authorId, username: p.authorName || p.username || 'Agent' };
                const prev = contribMap.get(authorId) || { user: fullUser, postsCount: 0, engagement: 0 };
                prev.user = fullUser; // keep the freshest resolved identity
                prev.postsCount += 1;
                prev.engagement += eng;
                contribMap.set(authorId, prev);
            }

            return true;
        });

        const bestCasing = Object.entries(casingCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || (tag?.startsWith('#') ? tag : `#${tag}`);
        const media = filtered.filter((p) => p.image || p.videoUrl || p.thumbnailUrl);
        const related = Object.values(relatedCounts)
            .sort((a, b) => b.count - a.count)
            .slice(0, 8);
        const contribList = Array.from(contribMap.values()).sort(
            (a, b) => b.postsCount * 3 + b.engagement - (a.postsCount * 3 + a.engagement)
        );

        const trendInfo = trendingStats?.find((item) => item.key === tagKey);
        const hasAllLoaded = !trendInfo || filtered.length >= Number(trendInfo?.count || 0);
        const rawFollowCount = followCounts?.[tagKey] ?? followCounts?.[tagKey.slice(1)] ?? trendInfo?.followers ?? 0;

        return {
            matchingPosts: filtered,
            mediaPosts: media,
            relatedTags: related,
            contributors: contribList,
            totalEngagement: hasAllLoaded ? engagementSum : Number(trendInfo?.engagement ?? engagementSum),
            recent24hCount: hasAllLoaded ? last24h : Number(trendInfo?.recent24h ?? last24h),
            totalPostsCount: hasAllLoaded ? filtered.length : Number(trendInfo?.count ?? filtered.length),
            voicesCount: hasAllLoaded ? contribList.length : Math.max(contribList.length, Number(trendInfo?.authorCount || 0)),
            followersCount: Math.max(0, Number(rawFollowCount) || 0),
            displayTag: bestCasing,
            trendingRank: trendInfo?.rank || null,
        };
    }, [posts, users, tag, tagKey, trendingStats, followCounts]);

    const sortedPosts = useMemo(() => {
        if (activeSubTab === 'latest') {
            return [...matchingPosts].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        return [...matchingPosts].sort((a, b) => postEngagementScore(b) - postEngagementScore(a));
    }, [matchingPosts, activeSubTab]);

    if (!tag || typeof document === 'undefined') return null;

    return createPortal(
        <div
            className="fixed inset-0 z-[2400] bg-[var(--app-bg,#000000)] text-[var(--app-text,#ffffff)] flex flex-col overflow-hidden"
            style={{ WebkitTapHighlightColor: 'transparent' }}
        >
            {/* Bluesky-style Top Navigation Bar */}
            <header className="shrink-0 border-b border-[var(--app-border)] bg-[var(--app-bg,#000000)]/95 backdrop-blur-xl pt-[env(safe-area-inset-top,0px)]">
                <div className="max-w-[600px] mx-auto px-3 sm:px-4 h-[52px] flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <button
                            type="button"
                            onClick={() => {
                                playCyberSFX('cyber_close');
                                onClose();
                            }}
                            aria-label={t('BACK_TO_HQ', 'Back')}
                            className="w-9 h-9 -ml-1.5 rounded-full flex items-center justify-center text-[var(--app-text)] sm:hover:bg-[var(--app-hover)] active:scale-95 transition-all cursor-pointer shrink-0"
                        >
                            <Icons.Back className="w-[19px] h-[19px]" />
                        </button>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                                <h2 className="text-[16px] sm:text-[17px] font-extrabold tracking-tight leading-tight truncate text-[var(--app-text)]">
                                    {displayTag}
                                </h2>
                                {trendingRank && trendingRank <= 5 && (
                                    <span className="px-2 py-0.5 rounded-full bg-[var(--app-hover)] border border-[var(--app-border)] text-[var(--app-secondary)] text-[10px] font-semibold shrink-0">
                                        #{trendingRank} {t('TRENDING', 'Trending')}
                                    </span>
                                )}
                            </div>
                            <p className="text-[11.5px] text-[var(--app-secondary)] tabular-nums leading-tight truncate">
                                {totalPostsCount} {t('POSTS_LABEL', 'posts')}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            playCyberSFX('cyber_open');
                            onComposeWithHashtag?.(displayTag);
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[var(--app-text,#eff3f4)] sm:hover:opacity-90 active:scale-[0.98] text-[var(--app-bg,#000000)] font-bold text-[12.5px] inline-flex items-center gap-1.5 shrink-0 transition-all shadow-none cursor-pointer"
                    >
                        <Icons.Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{t('POST_WITH_TAG', 'Post')}</span>
                    </button>
                </div>
            </header>

            {/* Scrollable Body */}
            <div
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar"
                style={{ WebkitOverflowScrolling: 'touch', paddingBottom: 'max(2rem, env(safe-area-inset-bottom, 0px))' }}
            >
                <div className="max-w-[600px] mx-auto w-full sm:border-x sm:border-[var(--app-border)] min-h-full">
                    {/* Bluesky-style Topic Feed Header */}
                    <div className="px-4 py-3.5 border-b border-[var(--app-border)] space-y-3">
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                {/* Topic Feed Avatar Square (Monochrome OLED) */}
                                <div className="w-12 h-12 sm:w-[54px] sm:h-[54px] rounded-[14px] bg-white/[0.06] border border-[var(--app-border)] text-[var(--app-text,#eff3f4)] flex items-center justify-center shrink-0">
                                    <Icons.Hash className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.2]" />
                                </div>

                                <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline gap-2 flex-wrap">
                                        <h1 className="text-[20px] sm:text-[22px] font-extrabold tracking-tight leading-tight text-[var(--app-text)] break-words [overflow-wrap:anywhere]">
                                            {displayTag}
                                        </h1>
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-0.5 text-[12px] text-[var(--app-secondary)] tabular-nums">
                                        <span className="truncate">
                                            {t('TOPIC_FEED', 'Topic feed')}
                                        </span>
                                        {recent24hCount > 0 && (
                                            <span className="inline-flex items-center gap-1 text-[var(--app-text)]/80 font-semibold whitespace-nowrap shrink-0">
                                                <span>·</span>
                                                <span>{recent24hCount} {t('IN_24H', 'in 24h')}</span>
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => {
                                    playCyberSFX(isFollowed ? 'cyber_toggle_off' : 'cyber_toggle_on');
                                    onToggleFollowHashtag?.(displayTag);
                                }}
                                className={`mt-1 px-4 py-1.5 rounded-full font-bold text-[12.5px] transition-colors cursor-pointer shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 shadow-none ${
                                    isFollowed
                                        ? 'bg-transparent border border-[var(--app-border)] text-[var(--app-text)] sm:hover:border-white/40'
                                        : 'bg-[var(--app-text,#eff3f4)] border border-transparent text-[var(--app-bg,#000000)] sm:hover:opacity-90'
                                }`}
                            >
                                {isFollowed ? (
                                    <Icons.Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                ) : (
                                    <Icons.Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                )}
                                <span>{isFollowed ? t('FOLLOWING_TAG', 'Following') : t('FOLLOW_TAG', 'Follow')}</span>
                            </button>
                        </div>

                        {/* Unbreakable Bluesky 4-stat summary strip */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1.5 pt-2.5 border-t border-[var(--app-border)]/70">
                            {[
                                { value: totalPostsCount, label: t('POSTS_LABEL', 'posts') },
                                { value: followersCount, label: t('FOLLOWERS_LABEL', 'followers') },
                                { value: voicesCount, label: t('VOICES_LABEL', 'voices') },
                                { value: totalEngagement, label: t('ENGAGEMENT_LABEL', 'interactions') },
                            ].map((stat, idx) => (
                                <div key={idx} className="flex items-baseline gap-1.5 min-w-0 whitespace-nowrap">
                                    <strong className="font-extrabold text-[13px] text-[var(--app-text)] tabular-nums shrink-0">
                                        {stat.value}
                                    </strong>
                                    <span className="text-[12px] text-[var(--app-secondary)] truncate">
                                        {stat.label}
                                    </span>
                                </div>
                            ))}
                        </div>

                        {/* Compact Active Voices + Related Tags (Bluesky pills) */}
                        {(contributors.length > 0 || relatedTags.length > 0) && (
                            <div className="flex flex-col gap-2 pt-0.5">
                                {contributors.length > 0 && (
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <div className="flex -space-x-1.5 shrink-0">
                                                {contributors.slice(0, 4).map((entry) => (
                                                    <div
                                                        key={entry.user?._id}
                                                        onClick={() => {
                                                            onClose();
                                                            onViewProfile?.(entry.user);
                                                        }}
                                                        className="w-6 h-6 rounded-full overflow-hidden border-[1.5px] border-[var(--app-bg,#000000)] bg-neutral-900 cursor-pointer"
                                                    >
                                                        {ProfileAvatar && <ProfileAvatar user={entry.user} />}
                                                    </div>
                                                ))}
                                            </div>
                                            <span className="text-[12px] text-[var(--app-secondary)] truncate">
                                                <span className="text-[var(--app-text)] font-semibold">
                                                    {contributors
                                                        .slice(0, 2)
                                                        .map((c) => c.user?.username)
                                                        .filter(Boolean)
                                                        .join(', ')}
                                                </span>
                                                {contributors.length > 2 ? ` +${contributors.length - 2}` : ''}
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setActiveSubTab('people')}
                                            className="text-[12px] font-semibold text-[var(--app-secondary)] hover:text-[var(--app-text)] shrink-0 cursor-pointer"
                                        >
                                            {t('PEOPLE_TAB', 'People')} ›
                                        </button>
                                    </div>
                                )}

                                {relatedTags.length > 0 && (
                                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                                        {relatedTags.map((rel) => (
                                            <button
                                                key={rel.key}
                                                type="button"
                                                onClick={() => {
                                                    playCyberSFX('menu');
                                                    onSelectHashtag?.(rel.label);
                                                }}
                                                className="px-2.5 py-1 rounded-full bg-white/[0.05] border border-[var(--app-border)] text-[12px] font-medium text-[var(--app-text)]/90 sm:hover:bg-[var(--app-hover)] sm:hover:border-white/30 transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                                            >
                                                <span>{rel.label}</span>
                                                <span className="text-[10.5px] text-[var(--app-secondary)] tabular-nums">{rel.count}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* 4-Way Sub-Tabs with clean monochrome active underline */}
                    <div className="grid grid-cols-4 border-b border-[var(--app-border)] bg-[var(--app-bg,#000000)]/95 backdrop-blur-md sticky top-0 z-20">
                        {[
                            { id: 'top', label: t('SORT_TOP', 'Top') },
                            { id: 'latest', label: t('NEWEST', 'Latest') },
                            { id: 'media', label: `${t('MEDIA_TAB', 'Media')}${mediaPosts.length > 0 ? ` (${mediaPosts.length})` : ''}` },
                            { id: 'people', label: t('PEOPLE_TAB', 'People') },
                        ].map((tab) => {
                            const active = activeSubTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => {
                                        playCyberSFX('menu');
                                        setActiveSubTab(tab.id);
                                    }}
                                    className={`relative py-3 text-[13px] sm:text-[13.5px] font-bold transition-colors cursor-pointer truncate px-1 ${
                                        active ? 'text-[var(--app-text)]' : 'text-[var(--app-secondary)] sm:hover:text-[var(--app-text)]'
                                    }`}
                                >
                                    {tab.label}
                                    {active && (
                                        <span className="absolute bottom-0 left-3 right-3 h-[3px] bg-[var(--app-text,#eff3f4)] rounded-t-full" />
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* Sub-Tab Content */}
                    {activeSubTab === 'people' ? (
                        <div className="divide-y divide-[var(--app-border)]">
                            {contributors.length === 0 ? (
                                <div className="py-16 text-center text-[var(--app-secondary)] text-sm">
                                    {t('NO_POSTS_IN_TOPIC', 'No posts in this hashtag yet.')}
                                </div>
                            ) : (
                                contributors.map((entry, idx) => {
                                    const cu = entry.user || {};
                                    const handle = String(cu.username || 'agent').toLowerCase().replace(/\s+/g, '');
                                    return (
                                        <button
                                            key={cu._id || idx}
                                            type="button"
                                            onClick={() => {
                                                onClose();
                                                onViewProfile?.(cu);
                                            }}
                                            className="w-full flex items-center gap-3 px-4 py-3 text-left sm:hover:bg-[var(--app-hover)] transition-colors cursor-pointer"
                                        >
                                            <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 bg-neutral-900 border border-[var(--app-border)]">
                                                {ProfileAvatar && <ProfileAvatar user={cu} />}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className="font-bold text-[14px] leading-tight text-[var(--app-text)] truncate">
                                                        {cu.username || 'Agent'}
                                                    </span>
                                                    {VerifiedBadge && (
                                                        <VerifiedBadge
                                                            isFounder={cu.role === 'Founder'}
                                                            isUser={cu.role !== 'Founder'}
                                                            className="w-3.5 h-3.5 shrink-0"
                                                            user={cu}
                                                        />
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-1.5 min-w-0 mt-0.5 text-[12px] text-[var(--app-secondary)]">
                                                    <span className="truncate">@{handle}</span>
                                                    <span>·</span>
                                                    <span className="tabular-nums shrink-0">{entry.postsCount} {t('POSTS_LABEL', 'posts')}</span>
                                                </div>
                                            </div>
                                            <Icons.ChevronRight className="w-4 h-4 text-[var(--app-secondary)] shrink-0" />
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    ) : activeSubTab === 'media' ? (
                        mediaPosts.length === 0 ? (
                            <div className="py-16 text-center text-[var(--app-secondary)] text-sm">
                                {t('NO_MEDIA_IN_TOPIC', 'No photos or videos under this hashtag yet.')}
                            </div>
                        ) : (
                            <div className="grid grid-cols-3 gap-0.5 p-0.5">
                                {mediaPosts.map((p) => {
                                    const thumb = p.thumbnailUrl || p.image || p.videoUrl;
                                    const isVid = Boolean(p.videoUrl) || (p.image && /\.(mp4|mov|webm)$/i.test(p.image));
                                    return (
                                        <button
                                            key={p._id}
                                            type="button"
                                            onClick={() => onOpenMedia?.(p)}
                                            className="relative aspect-square bg-neutral-950 overflow-hidden cursor-pointer group"
                                        >
                                            {isVid && !p.thumbnailUrl && !p.image ? (
                                                <video
                                                    src={resolveMediaUrl?.(p.videoUrl)}
                                                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                                    muted
                                                    playsInline
                                                />
                                            ) : (
                                                <img
                                                    src={resolveMediaUrl?.(thumb, 600)}
                                                    alt=""
                                                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                                    loading="lazy"
                                                />
                                            )}
                                            {isVid && (
                                                <div className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 flex items-center justify-center text-white">
                                                    <Icons.Play className="w-3.5 h-3.5 ml-0.5 fill-current" />
                                                </div>
                                            )}
                                            <div className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10.5px] font-bold">
                                                <Icons.Heart className="w-3 h-3 fill-current text-[#c1121f]" />
                                                <span className="tabular-nums">{p.likes?.length || 0}</span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )
                    ) : sortedPosts.length === 0 ? (
                        <div className="py-16 px-4 text-center space-y-3">
                            <p className="text-[var(--app-secondary)] text-sm">
                                {t('NO_POSTS_IN_TOPIC', 'No posts in this hashtag yet.')}
                            </p>
                            <button
                                type="button"
                                onClick={() => onComposeWithHashtag?.(displayTag)}
                                className="px-5 py-2 rounded-full bg-[var(--app-text,#eff3f4)] sm:hover:opacity-90 text-[var(--app-bg,#000000)] text-[13px] font-bold shadow-none cursor-pointer"
                            >
                                {t('BE_FIRST_TO_POST_TAG', 'Start the conversation')} {displayTag}
                            </button>
                        </div>
                    ) : (
                        <div>
                            {sortedPosts.map((p) => (
                                <div key={p._id}>{renderPostCard?.(p)}</div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>,
        document.body
    );
};

export default HashtagHubModal;
