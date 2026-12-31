import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from './Icons';
import { playSound } from '../utils/sounds';

const toCount = (value) => {
    if (Array.isArray(value)) return value.length;
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
};

const TIERS = [
    { key: 'SPARK', min: 0, label: 'Spark', color: '#60a5fa', glow: 'rgba(96,165,250,0.45)' },
    { key: 'WARMING', min: 25, label: 'Warming', color: '#f59e0b', glow: 'rgba(245,158,11,0.45)' },
    { key: 'ON_FIRE', min: 50, label: 'On Fire', color: '#f97316', glow: 'rgba(249,115,22,0.5)' },
    { key: 'LEGENDARY', min: 75, label: 'Legendary', color: '#d4af37', glow: 'rgba(212,175,55,0.55)' },
];

// Founder posts are always maxed out on their own exclusive top tier.
const FOUNDER_TIER = { key: 'FOUNDER', min: 100, label: 'Founder', color: '#d4af37', glow: 'rgba(212,175,55,0.65)' };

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
    if (tier.key === 'FOUNDER' || tier.key === 'LEGENDARY') return <Icons.Crown className={className} />;
    if (tier.key === 'ON_FIRE') return <Icons.Flame className={className} />;
    if (tier.key === 'WARMING') return <Icons.Zap className={className} />;
    return <Icons.Sparkles className={className} />;
};

const EMBERS = [
    { dx: '-10px', delay: '0ms' },
    { dx: '7px', delay: '40ms' },
    { dx: '-2px', delay: '85ms' },
    { dx: '13px', delay: '20ms' },
    { dx: '3px', delay: '120ms' },
];

/**
 * HypeMeter — a compact, animated engagement meter rendered under a post.
 * Fills up live as likes / reactions / comments / reposts / saves grow, switches
 * tier (Spark → Warming → On Fire → Legendary) and fires a small ember burst +
 * sound when it levels up. Posts authored by the Founder always sit on their own
 * exclusive top tier. Purely presentational; no data fetching.
 */
const HypeMeter = memo(({ post, t, className = '', isFounder = false }) => {
    const founder = isFounder || String(post?.author?.role || post?.authorRole || '').toLowerCase() === 'founder';
    const { level, tier } = useMemo(() => computeHype(post, founder), [post, founder]);
    const prevLevelRef = useRef(level);
    const prevTierRef = useRef(tier.key);
    const [pulse, setPulse] = useState(false);
    const [burst, setBurst] = useState(0);

    useEffect(() => {
        const prevLevel = prevLevelRef.current;
        const prevTier = prevTierRef.current;
        prevLevelRef.current = level;
        prevTierRef.current = tier.key;

        if (level <= prevLevel) return undefined;

        setPulse(true);
        const timer = setTimeout(() => setPulse(false), 760);
        if (tier.key !== prevTier && tier.min >= 50) {
            setBurst((b) => b + 1);
            try {
                playSound('cyber_success');
            } catch (_) {
                // Audio may be locked until the first user gesture — ignore.
            }
        }
        return () => clearTimeout(timer);
    }, [level, tier.key, tier.min]);

    const label = t ? t(`HYPE_${tier.key}`, tier.label) : tier.label;

    return (
        <div className={`relative flex items-center gap-2 mt-2 ${className}`} aria-label={founder ? label : `${label} · ${level}%`}>
            <span
                className={`shrink-0 inline-flex ${pulse ? 'hype-meter-pulse' : ''}`}
                style={{ color: tier.color, filter: `drop-shadow(0 0 6px ${tier.glow})` }}
            >
                <TierIcon tier={tier} className="w-3.5 h-3.5" />
            </span>

            <div className="relative flex-1 h-[6px] rounded-full bg-[var(--app-hover)] overflow-hidden">
                <div
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{
                        width: `${Math.max(level, 3)}%`,
                        background: founder
                            ? 'linear-gradient(90deg, #a67c1e, #d4af37, #fae08c, #d4af37)'
                            : `linear-gradient(90deg, ${tier.color}aa, ${tier.color})`,
                        boxShadow: `0 0 10px ${tier.glow}`,
                        transition: 'width 520ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                />
                {(founder || level >= 50) && <div className="hype-meter-shimmer absolute inset-y-0 w-1/3 pointer-events-none" />}
            </div>

            <span className="shrink-0 text-[10.5px] font-semibold tabular-nums" style={{ color: tier.color }}>
                {founder ? label : `${label} · ${level}%`}
            </span>

            {burst > 0 && pulse && (
                <div key={burst} className="pointer-events-none absolute left-0 top-0 z-10">
                    {EMBERS.map((e, i) => (
                        <span
                            key={i}
                            className="hype-meter-ember absolute text-[11px]"
                            style={{ '--dx': e.dx, animationDelay: e.delay }}
                        >
                            🔥
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
});

HypeMeter.displayName = 'HypeMeter';

export default HypeMeter;
