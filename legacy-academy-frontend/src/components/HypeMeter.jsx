import React, { memo, useEffect, useMemo, useRef } from 'react';
import { Icons } from './Icons';
import { playSound } from '../utils/sounds';

const toCount = (value) => {
    if (Array.isArray(value)) return value.length;
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
};

const TIERS = [
    { key: 'SPARK', min: 0, label: 'Spark', color: '#60a5fa' },
    { key: 'WARMING', min: 25, label: 'Warming', color: '#f59e0b' },
    { key: 'ON_FIRE', min: 50, label: 'On Fire', color: '#f97316' },
    { key: 'LEGENDARY', min: 75, label: 'Legendary', color: '#d4af37' },
];

// Founder posts sit on their own exclusive top tier with the diamond icon.
const FOUNDER_TIER = { key: 'FOUNDER', min: 100, label: 'Founder', color: '#d4af37' };

const tierForLevel = (level) => {
    let tier = TIERS[0];
    for (const candidate of TIERS) {
        if (level >= candidate.min) tier = candidate;
    }
    return tier;
};

/**
 * Client-side "hype" score for a post. Blends every reaction channel into a single
 * 0-100 level using a saturating curve so the meter keeps moving without ever
 * pinning to 100. Pure function — safe to reuse for sorting/analytics.
 */
export const computeHype = (post, isFounder = false) => {
    const likes = toCount(post?.likes);
    const dislikes = toCount(post?.dislikes);
    const reposts = toCount(post?.reposts);
    const saves = toCount(post?.saves);
    const comments = toCount(post?.comments ?? post?.commentsCount);
    const reactions = Object.values(post?.reactions || {}).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0
    );
    const score =
        (likes * 1) +
        (reactions * 1.5) +
        (comments * 2) +
        (reposts * 3) +
        (saves * 2.5) +
        (dislikes * 0.4);
    const level = Math.max(0, Math.min(100, Math.round((score / (score + 140)) * 100)));
    if (isFounder) return { score, level: 100, tier: FOUNDER_TIER, founder: true };
    return { score, level, tier: tierForLevel(level), founder: false };
};

const TierIcon = ({ tier, className }) => {
    if (tier.key === 'FOUNDER') return <Icons.Gem className={className} />;
    if (tier.key === 'LEGENDARY') return <Icons.Crown className={className} />;
    if (tier.key === 'ON_FIRE') return <Icons.Flame className={className} />;
    if (tier.key === 'WARMING') return <Icons.Zap className={className} />;
    return <Icons.Sparkles className={className} />;
};

/**
 * HypeMeter — a compact engagement meter rendered under a post.
 * Fills up as likes / reactions / comments / reposts / saves grow, switches
 * tier (Spark → Warming → On Fire → Legendary) and plays a subtle sound on
 * tier-up. Founder posts use the exclusive diamond Founder tier.
 */
const HypeMeter = memo(({ post, t, className = '', isFounder = false }) => {
    const founder = isFounder || String(post?.author?.role || post?.authorRole || '').toLowerCase() === 'founder';
    const { level, tier } = useMemo(() => computeHype(post, founder), [post, founder]);
    const prevLevelRef = useRef(level);
    const prevTierRef = useRef(tier.key);

    useEffect(() => {
        if (founder) return undefined;
        const prevLevel = prevLevelRef.current;
        const prevTier = prevTierRef.current;
        prevLevelRef.current = level;
        prevTierRef.current = tier.key;

        if (level <= prevLevel) return undefined;

        if (tier.key !== prevTier && tier.min >= 50) {
            try {
                playSound('cyber_success');
            } catch (_) {
                // Audio may be locked until the first user gesture — ignore.
            }
        }
        return undefined;
    }, [founder, level, tier.key, tier.min]);

    if (founder) return null;

    const label = t ? t(`HYPE_${tier.key}`, tier.label) : tier.label;

    return (
        <div className={`relative flex items-center gap-2 mt-2 ${className}`} aria-label={founder ? label : `${label} · ${level}%`}>
            <span className="shrink-0 inline-flex" style={{ color: tier.color }}>
                <TierIcon tier={tier} className="w-3.5 h-3.5" />
            </span>

            <div className="relative flex-1 h-[6px] rounded-full bg-[var(--app-hover)] overflow-hidden">
                <div
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{
                        width: `${Math.max(level, 3)}%`,
                        background: founder
                            ? 'linear-gradient(90deg, #b8891f, #d4af37)'
                            : `linear-gradient(90deg, ${tier.color}aa, ${tier.color})`,
                        transition: 'width 520ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                />
            </div>

            <span className="shrink-0 text-[10.5px] font-semibold tabular-nums" style={{ color: tier.color }}>
                {founder ? label : `${label} · ${level}%`}
            </span>
        </div>
    );
});

HypeMeter.displayName = 'HypeMeter';

export default HypeMeter;
