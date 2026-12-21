import React, { memo } from 'react';

export const WHISPER_DEFAULT_BURN_MS = 8000;

const EMBER_SPECS = [
    { angle: '18deg', dist: '48px', size: '5px' },
    { angle: '72deg', dist: '38px', size: '4px' },
    { angle: '132deg', dist: '52px', size: '6px' },
    { angle: '198deg', dist: '44px', size: '4px' },
    { angle: '254deg', dist: '54px', size: '5px' },
    { angle: '316deg', dist: '42px', size: '4px' },
];

export const WhisperBurnRing = memo(({ remainingMs, totalMs = WHISPER_DEFAULT_BURN_MS }) => {
    const clampedTotal = Math.max(1000, totalMs);
    const clampedRem = Math.max(0, Math.min(clampedTotal, remainingMs));
    const progress = clampedRem / clampedTotal;
    const isUrgent = clampedRem <= 3000;
    const secondsLabel = `${(clampedRem / 1000).toFixed(clampedRem < 10000 ? 1 : 0)}s`;

    const r = 6;
    const circumference = 2 * Math.PI * r;
    const dashOffset = circumference * (1 - progress);

    return (
        <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none border ${
                isUrgent
                    ? 'bg-red-600/20 border-red-500/60 text-red-400 whisper-burn-ring-urgent'
                    : 'bg-white/[0.08] border-white/[0.18] text-white/90'
            }`}
        >
            <svg viewBox="0 0 16 16" className="w-3 h-3 shrink-0 -rotate-90" aria-hidden="true">
                <circle
                    cx="8"
                    cy="8"
                    r={r}
                    fill="none"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="2"
                />
                <circle
                    cx="8"
                    cy="8"
                    r={r}
                    fill="none"
                    stroke={isUrgent ? '#fb923c' : '#ffffff'}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                />
            </svg>
            <span>{secondsLabel}</span>
        </span>
    );
});

WhisperBurnRing.displayName = 'WhisperBurnRing';

export const WhisperBurnBar = memo(({ remainingMs, totalMs = WHISPER_DEFAULT_BURN_MS }) => {
    const clampedTotal = Math.max(1000, totalMs);
    const progress = Math.max(0, Math.min(1, remainingMs / clampedTotal));
    const isUrgent = remainingMs <= 3000;
    return (
        <div className="whisper-burn-bar-track" aria-hidden="true">
            <div
                className={`whisper-burn-bar-fill ${isUrgent ? 'is-urgent' : ''}`}
                style={{ transform: `scaleX(${progress})` }}
            />
        </div>
    );
});

WhisperBurnBar.displayName = 'WhisperBurnBar';

export const WhisperEmberBurst = memo(() => (
    <span className="whisper-ember-layer" aria-hidden="true">
        {EMBER_SPECS.map((spec, idx) => (
            <span
                key={idx}
                className="whisper-ember"
                style={{
                    '--ember-angle': spec.angle,
                    '--ember-dist': spec.dist,
                    '--ember-size': spec.size,
                }}
            />
        ))}
    </span>
));

WhisperEmberBurst.displayName = 'WhisperEmberBurst';

export const WhisperTypingIndicator = memo(({ username, label }) => (
    <div className="flex justify-start items-end gap-2 whisper-enter-other">
        <div className="px-3.5 py-2.5 rounded-[20px] rounded-bl-[6px] bg-[#17171a] border border-white/[0.08] flex items-center gap-2">
            <div className="whisper-typing-dots" aria-hidden="true">
                <span className="whisper-typing-dot" />
                <span className="whisper-typing-dot" />
                <span className="whisper-typing-dot" />
            </div>
            <span className="text-[11.5px] font-medium text-white/50 truncate max-w-[140px]">
                {label || username}
            </span>
        </div>
    </div>
));

WhisperTypingIndicator.displayName = 'WhisperTypingIndicator';
