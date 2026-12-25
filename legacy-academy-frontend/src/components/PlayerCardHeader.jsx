import React from 'react';
import { Icons } from './Icons';
import VerifiedBadge from './VerifiedBadge';

const formatCompactStat = (val) => {
    const num = Number(val);
    if (!Number.isFinite(num)) return val;
    if (num >= 1000000) return `${(num / 1000000).toFixed(num >= 10000000 ? 0 : 1).replace(/\.0$/, '')}M`;
    if (num >= 10000) return `${(num / 1000).toFixed(num >= 100000 ? 0 : 1).replace(/\.0$/, '')}K`;
    return String(num);
};

const getDossierId = (profileUser) => {
    const raw = String(profileUser?._id || profileUser?.username || 'LEGACY')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase();
    const tail = raw.slice(-6).padStart(6, '0');
    return `LG-${tail.slice(0, 3)}-${tail.slice(3)}`;
};

const PlayerCardHeader = ({
    profileUser,
    avatarNode,
    bioNode = null,
    affiliationNode = null,
    descriptor = null,
    descriptorIcon: DescriptorIcon = null,
    isOnline = false,
    showOnlineStatus = false,
    streak = 0,
    stats = [],
    t = (k, d) => d || k,
    accentColor = '#ff2a00',
    actions = null,
    onAvatarClick = null,
    hasCover = false,
    dossierMode = 'profile',
}) => {
    const isFounder = String(profileUser?.role || '').toLowerCase() === 'founder';
    const roleLabel = isFounder ? t('ROLE_FOUNDER', 'Founder') : t('ROLE_MEMBER', 'Member');
    const cleanHandle = String(profileUser?.username || 'member').toLowerCase().replace(/\s+/g, '');
    const cardAccent = accentColor || '#ff2a00';
    const dossierId = getDossierId(profileUser);
    const clearanceLabel = isFounder
        ? 'CLEARANCE // L-05'
        : (dossierMode === 'linkprofile' ? 'PUBLIC DOSSIER' : 'CLEARANCE // L-02');

    const tagLabel = descriptor
        ? t(`DESC_${String(profileUser?.profileDescriptor || '').toUpperCase()}`, descriptor.label)
        : null;

    return (
        <div
            className={`fm-player-card hype-profile-hero cia-dossier-hero relative w-full bg-transparent select-text ${
                hasCover ? 'pt-10 sm:pt-16' : 'pt-1 sm:pt-2'
            }`}
        >
            {/* Classified Intelligence Dossier Telemetry Bar */}
            <div className="cia-dossier-strip mb-3.5 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg">
                <div className="flex items-center gap-2 min-w-0">
                    <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            isFounder ? 'bg-[#ff3b14] shadow-[0_0_8px_rgba(255,59,20,0.85)]' : (isOnline || !showOnlineStatus ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]' : 'bg-[var(--app-secondary)]/70')
                        }`}
                    />
                    <span className="text-[9.5px] sm:text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-[var(--app-text)]/80 truncate">
                        {clearanceLabel}
                    </span>
                </div>
                <span className="text-[9.5px] sm:text-[10px] font-mono font-semibold uppercase tracking-[0.16em] text-[var(--app-secondary)] tabular-nums shrink-0">
                    {dossierId}
                </span>
            </div>

            {/* Row 1: Precision Circular Avatar with Tactical Reticle Ticks + Status Chips */}
            <div className="flex items-end justify-between gap-3">
                <div className="relative shrink-0 p-[5px]">
                    {/* Subtle optical crosshair ticks around the circle */}
                    <span className="cia-reticle-corner cia-reticle-tl" aria-hidden="true" />
                    <span className="cia-reticle-corner cia-reticle-tr" aria-hidden="true" />
                    <span className="cia-reticle-corner cia-reticle-bl" aria-hidden="true" />
                    <span className="cia-reticle-corner cia-reticle-br" aria-hidden="true" />

                    <div
                        onClick={onAvatarClick || undefined}
                        className={`cia-avatar-reticle hype-avatar-ring relative shrink-0 w-[84px] h-[84px] sm:w-[100px] sm:h-[100px] rounded-full p-[2.5px] ${
                            onAvatarClick ? 'cursor-pointer active:scale-[0.97] transition-transform duration-150' : ''
                        }`}
                        style={{
                            background: isFounder
                                ? 'linear-gradient(145deg, #ff3b14 0%, #991b1b 42%, rgba(255,255,255,0.45) 100%)'
                                : 'linear-gradient(145deg, rgba(255,255,255,0.52) 0%, rgba(255,255,255,0.12) 55%, rgba(255,255,255,0.28) 100%)',
                        }}
                    >
                        <div className="w-full h-full rounded-full overflow-hidden bg-[#0c0e12] ring-[3px] ring-[var(--app-bg,#000000)]">
                            {avatarNode}
                        </div>
                        {showOnlineStatus && isOnline && (
                            <span
                                className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-emerald-400 ring-[3px] ring-[var(--app-bg,#000000)] shadow-[0_0_10px_rgba(52,211,153,0.75)]"
                                aria-label={t('ONLINE', 'Online')}
                            />
                        )}
                    </div>
                </div>

                {/* Compact tactical status chips */}
                <div className="flex items-center justify-end gap-1.5 pb-2 shrink-0 flex-wrap">
                    {streak > 0 && (
                        <span className="cia-meta-chip inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-500/12 border border-orange-400/30 text-orange-300 text-[10.5px] font-mono font-bold tabular-nums whitespace-nowrap">
                            <Icons.Streak className="w-3 h-3 shrink-0" />
                            <span>{streak}D</span>
                        </span>
                    )}
                    {showOnlineStatus && (
                        <span
                            className={`cia-meta-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[10px] font-mono font-bold uppercase tracking-[0.14em] whitespace-nowrap ${
                                isOnline
                                    ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-300'
                                    : 'bg-white/[0.04] border-white/[0.12] text-[var(--app-secondary)]'
                            }`}
                        >
                            <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    isOnline ? 'bg-emerald-400' : 'bg-[var(--app-secondary)]/70'
                                }`}
                            />
                            <span>{isOnline ? t('ONLINE', 'Online') : t('OFFLINE', 'Standby')}</span>
                        </span>
                    )}
                </div>
            </div>

            {/* Row 2: Subject Identity (Bold Display Name + Monospace Callsign) */}
            <div className="mt-3 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                    <h1
                        className="profile-headline text-[23px] sm:text-[28px] font-bold text-[var(--app-text)] leading-[1.12] tracking-[-0.03em] truncate"
                        style={{
                            fontFamily: '"Space Grotesk", "Inter", system-ui, sans-serif',
                            textShadow: hasCover ? '0 2px 16px rgba(0,0,0,0.5)' : 'none',
                        }}
                    >
                        {profileUser?.username || 'Member'}
                    </h1>
                    <VerifiedBadge
                        isFounder={isFounder}
                        isUser={!isFounder && profileUser?.settings?.showBadge !== false}
                        className="w-[19px] h-[19px] sm:w-[21px] sm:h-[21px] shrink-0"
                        user={profileUser}
                    />
                </div>
                <div className="mt-1 flex items-center gap-2 text-[12px] font-mono text-[var(--app-secondary)] truncate">
                    <span>@{cleanHandle}</span>
                    <span className="opacity-35">/</span>
                    <span className="uppercase tracking-[0.14em] text-[10px] opacity-80">
                        {isFounder ? 'VERIFIED COMMAND' : 'FIELD FILE'}
                    </span>
                </div>
            </div>

            {/* Row 3: Tactical Classification Pills */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span
                    className={`cia-meta-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[10px] font-mono font-bold uppercase tracking-[0.14em] whitespace-nowrap shrink-0 ${
                        isFounder
                            ? 'bg-red-600/14 border-red-500/38 text-[#ff5a3c]'
                            : 'bg-white/[0.05] border-white/[0.12] text-[var(--app-text)]/88'
                    }`}
                >
                    {isFounder ? (
                        <Icons.Gem className="w-3 h-3 text-[#ff5a3c] shrink-0" />
                    ) : (
                        <Icons.User className="w-3 h-3 text-[var(--app-secondary)] shrink-0" />
                    )}
                    <span>{roleLabel}</span>
                </span>

                {tagLabel && (
                    <span className="cia-meta-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.12] bg-white/[0.05] text-[var(--app-text)]/90 text-[10px] font-mono font-bold uppercase tracking-[0.12em] whitespace-nowrap shrink-0">
                        {DescriptorIcon && (
                            <DescriptorIcon className="w-3 h-3 shrink-0" style={{ color: cardAccent }} />
                        )}
                        <span>{tagLabel}</span>
                    </span>
                )}
            </div>

            {/* Affiliation row */}
            {affiliationNode && (
                <div className="mt-2.5 min-w-0">
                    {affiliationNode}
                </div>
            )}

            {/* Bio — open breathable dossier brief directly over background */}
            {bioNode && (
                <div className="mt-3 text-[14px] sm:text-[15px] text-[var(--app-text)]/[0.92] font-normal leading-[1.54] whitespace-pre-wrap break-words max-w-[62ch]">
                    {bioNode}
                </div>
            )}

            {/* Precision 4-Column Intelligence Metrics Matrix */}
            {stats.length > 0 && (
                <div className="cia-stats-matrix mt-4 grid grid-cols-4 relative">
                    {stats.map((item, idx) => {
                        const Comp = item.onClick ? 'button' : 'div';
                        return (
                            <Comp
                                key={item.key}
                                type={item.onClick ? 'button' : undefined}
                                onClick={item.onClick}
                                className={`cia-stat-cell flex flex-col items-center justify-center gap-1 min-w-0 px-1 py-3 select-none ${
                                    idx > 0 ? 'cia-stat-cell--divider' : ''
                                } ${
                                    item.onClick
                                        ? 'cursor-pointer hover:bg-white/[0.05] active:scale-[0.97] transition-all'
                                        : ''
                                }`}
                            >
                                <span className="font-bold text-[16px] sm:text-[18px] text-[var(--app-text)] leading-none tabular-nums tracking-[-0.02em]" style={{ fontFamily: '"Space Grotesk", "Inter", sans-serif' }}>
                                    {formatCompactStat(item.value)}
                                </span>
                                <span className="text-[9px] sm:text-[9.5px] font-mono font-semibold uppercase tracking-[0.14em] text-[var(--app-secondary)] leading-tight truncate max-w-full">
                                    {item.label}
                                </span>
                            </Comp>
                        );
                    })}
                </div>
            )}

            {/* Action bar */}
            {actions && (
                <div className="mt-3.5">
                    {actions}
                </div>
            )}
        </div>
    );
};

export default PlayerCardHeader;
