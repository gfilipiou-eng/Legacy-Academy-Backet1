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
}) => {
    const isFounder = String(profileUser?.role || '').toLowerCase() === 'founder';
    const roleLabel = isFounder ? t('ROLE_FOUNDER', 'Founder') : t('ROLE_MEMBER', 'Member');
    const cleanHandle = String(profileUser?.username || 'member').toLowerCase().replace(/\s+/g, '');
    const cardAccent = accentColor || '#ff2a00';

    const tagLabel = descriptor
        ? t(`DESC_${String(profileUser?.profileDescriptor || '').toUpperCase()}`, descriptor.label)
        : null;

    return (
        <div
            className={`fm-player-card hype-profile-hero relative w-full bg-transparent select-text ${
                hasCover ? 'pt-12 sm:pt-20' : 'pt-1 sm:pt-2'
            }`}
        >
            {/* Row 1: Floating ring avatar + compact single-line status pills (never covers wallpaper) */}
            <div className="flex items-end justify-between gap-2.5">
                <div
                    onClick={onAvatarClick || undefined}
                    className={`hype-avatar-ring relative shrink-0 w-[82px] h-[82px] sm:w-[98px] sm:h-[98px] rounded-full p-[2.5px] ${
                        onAvatarClick ? 'cursor-pointer active:scale-[0.97] transition-transform duration-150' : ''
                    }`}
                    style={{
                        background: isFounder
                            ? 'linear-gradient(135deg, #ff3b14 0%, #b91c1c 48%, rgba(255,255,255,0.28) 100%)'
                            : 'linear-gradient(135deg, rgba(255,255,255,0.38) 0%, rgba(255,255,255,0.12) 100%)',
                        boxShadow: '0 12px 30px rgba(0,0,0,0.55)',
                    }}
                >
                    <div className="w-full h-full rounded-full overflow-hidden bg-[#0e1014] ring-[3px] ring-[var(--app-bg,#000000)]">
                        {avatarNode}
                    </div>
                    {showOnlineStatus && isOnline && (
                        <span
                            className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full bg-emerald-400 ring-[3px] ring-[var(--app-bg,#000000)]"
                            aria-label={t('ONLINE', 'Online')}
                        />
                    )}
                </div>

                {/* Compact status chips pinned cleanly to the right */}
                <div className="flex items-center justify-end gap-1.5 pb-1 shrink-0">
                    {streak > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/15 border border-orange-400/30 text-orange-300 text-[11px] font-bold tabular-nums whitespace-nowrap backdrop-blur-sm">
                            <Icons.Streak className="w-3 h-3 shrink-0" />
                            <span>{streak}</span>
                        </span>
                    )}
                    {showOnlineStatus && (
                        <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap backdrop-blur-sm ${
                                isOnline
                                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                                    : 'bg-black/45 border-white/[0.14] text-[var(--app-secondary)]'
                            }`}
                        >
                            <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    isOnline ? 'bg-emerald-400' : 'bg-[var(--app-secondary)]/70'
                                }`}
                            />
                            <span>{isOnline ? t('ONLINE', 'Online') : t('OFFLINE', 'Offline')}</span>
                        </span>
                    )}
                </div>
            </div>

            {/* Row 2: Clean Display Name + @handle on its own line */}
            <div className="mt-3 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                    <h1
                        className="profile-headline text-[22px] sm:text-[27px] font-bold text-[var(--app-text)] leading-[1.15] tracking-[-0.03em] truncate"
                        style={{
                            fontFamily: '"Space Grotesk", "Inter", system-ui, sans-serif',
                            textShadow: hasCover ? '0 2px 14px rgba(0,0,0,0.45)' : 'none',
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
                <div className="mt-0.5 text-[13px] font-mono text-[var(--app-secondary)] truncate">
                    @{cleanHandle}
                </div>
            </div>

            {/* Row 3: Self-contained icon pills — zero dangling dots, zero cut-off text */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap shrink-0 backdrop-blur-sm ${
                        isFounder
                            ? 'bg-red-600/15 border-red-500/35 text-[#ff5a3c]'
                            : 'bg-white/[0.06] border-white/[0.12] text-[var(--app-text)]/85'
                    }`}
                >
                    {isFounder ? (
                        <Icons.Crown className="w-3 h-3 text-[#ff5a3c] shrink-0" />
                    ) : (
                        <Icons.User className="w-3 h-3 text-[var(--app-secondary)] shrink-0" />
                    )}
                    <span>{roleLabel}</span>
                </span>

                {tagLabel && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/[0.12] bg-white/[0.06] text-[var(--app-text)]/90 text-[11px] font-semibold whitespace-nowrap shrink-0 backdrop-blur-sm">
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

            {/* Bio — open breathable text directly over background (zero box covering wallpaper) */}
            {bioNode && (
                <div className="mt-3 text-[14px] sm:text-[15px] text-[var(--app-text)]/[0.92] font-normal leading-[1.52] whitespace-pre-wrap break-words max-w-[62ch]">
                    {bioNode}
                </div>
            )}

            {/* Symmetrical 4-column hairline stats strip — tidy on every mobile width */}
            {stats.length > 0 && (
                <div
                    className="mt-4 grid grid-cols-4 gap-1 py-2.5 border-y"
                    style={{ borderColor: 'var(--app-border, rgba(255,255,255,0.1))' }}
                >
                    {stats.map((item) => {
                        const Comp = item.onClick ? 'button' : 'div';
                        return (
                            <Comp
                                key={item.key}
                                type={item.onClick ? 'button' : undefined}
                                onClick={item.onClick}
                                className={`flex flex-col items-center justify-center gap-1 min-w-0 px-0.5 py-0.5 rounded-xl select-none ${
                                    item.onClick
                                        ? 'cursor-pointer hover:bg-white/[0.05] active:scale-[0.96] transition-all'
                                        : ''
                                }`}
                            >
                                <span className="font-bold text-[15.5px] sm:text-[16.5px] text-[var(--app-text)] leading-none tabular-nums tracking-[-0.02em]">
                                    {formatCompactStat(item.value)}
                                </span>
                                <span className="text-[10px] sm:text-[11px] font-medium text-[var(--app-secondary)] leading-tight truncate max-w-full">
                                    {item.label}
                                </span>
                            </Comp>
                        );
                    })}
                </div>
            )}

            {/* Clean pill CTA buttons */}
            {actions && (
                <div className="mt-3.5">
                    {actions}
                </div>
            )}
        </div>
    );
};

export default PlayerCardHeader;
