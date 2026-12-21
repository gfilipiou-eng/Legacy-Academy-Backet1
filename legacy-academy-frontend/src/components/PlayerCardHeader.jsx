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
                hasCover ? 'pt-14 sm:pt-20' : 'pt-2 sm:pt-3'
            }`}
        >
            {/* Row 1: Open floating Avatar + minimal status chips (NEVER covers background) */}
            <div className="flex items-end justify-between gap-3">
                <div
                    onClick={onAvatarClick || undefined}
                    className={`hype-avatar-ring relative shrink-0 w-[86px] h-[86px] sm:w-[100px] sm:h-[100px] rounded-full p-[2.5px] ${
                        onAvatarClick ? 'cursor-pointer active:scale-[0.97] transition-transform duration-150' : ''
                    }`}
                    style={{
                        background: isFounder
                            ? 'linear-gradient(135deg, #ff3b14 0%, #b91c1c 45%, rgba(255,255,255,0.28) 100%)'
                            : `linear-gradient(135deg, ${cardAccent}cc 0%, rgba(255,255,255,0.22) 100%)`,
                        boxShadow: '0 10px 28px rgba(0,0,0,0.48)',
                    }}
                >
                    <div className="w-full h-full rounded-full overflow-hidden bg-[#0e1014] ring-[3px] ring-[var(--app-bg,#000000)]">
                        {avatarNode}
                    </div>
                    {showOnlineStatus && isOnline && (
                        <span
                            className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-emerald-400 ring-[3px] ring-[var(--app-bg,#000000)]"
                            aria-label={t('ONLINE', 'Online')}
                        />
                    )}
                </div>

                {/* Right-side compact status badges (streak + live presence) */}
                <div className="flex flex-wrap items-center justify-end gap-1.5 pb-1">
                    {streak > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/15 border border-orange-400/30 text-orange-300 text-[11px] font-bold tabular-nums backdrop-blur-sm">
                            <Icons.Streak className="w-3 h-3 shrink-0" />
                            <span>{streak}</span>
                        </span>
                    )}
                    {showOnlineStatus && (
                        <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold backdrop-blur-sm ${
                                isOnline
                                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                                    : 'bg-black/35 border-white/12 text-[var(--app-secondary)]'
                            }`}
                        >
                            <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    isOnline ? 'bg-emerald-400' : 'bg-[var(--app-secondary)]/70'
                                }`}
                            />
                            {isOnline ? t('ONLINE', 'Online') : t('OFFLINE', 'Offline')}
                        </span>
                    )}
                </div>
            </div>

            {/* Row 2: Crisp editorial Display Name + @handle + subtle metadata line */}
            <div className="mt-3.5 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <h1
                        className="profile-headline text-[24px] sm:text-[29px] font-bold text-[var(--app-text)] leading-[1.12] tracking-[-0.03em] break-words max-w-full"
                        style={{
                            fontFamily: '"Space Grotesk", "Inter", system-ui, sans-serif',
                            textShadow: hasCover ? '0 2px 16px rgba(0,0,0,0.45)' : 'none',
                        }}
                    >
                        {profileUser?.username || 'Member'}
                    </h1>
                    <VerifiedBadge
                        isFounder={isFounder}
                        isUser={!isFounder && profileUser?.settings?.showBadge !== false}
                        className="w-[20px] h-[20px] sm:w-[22px] sm:h-[22px] shrink-0"
                        user={profileUser}
                    />
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] sm:text-[13.5px]">
                    <span className="font-mono text-[var(--app-secondary)] truncate">
                        @{cleanHandle}
                    </span>
                    <span className="text-[var(--app-secondary)]/45 select-none" aria-hidden="true">·</span>
                    <span
                        className={`font-semibold text-[12px] tracking-[0.01em] ${
                            isFounder ? 'text-[#ff4522]' : 'text-[var(--app-secondary)]'
                        }`}
                    >
                        {roleLabel}
                    </span>
                    {tagLabel && (
                        <>
                            <span className="text-[var(--app-secondary)]/45 select-none" aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--app-text)]/88">
                                {DescriptorIcon && (
                                    <DescriptorIcon className="w-3.5 h-3.5 shrink-0" style={{ color: cardAccent }} />
                                )}
                                <span>{tagLabel}</span>
                            </span>
                        </>
                    )}
                </div>

                {affiliationNode && (
                    <div className="mt-2.5">
                        {affiliationNode}
                    </div>
                )}
            </div>

            {/* Row 3: Open breathable bio (no box covering wallpaper) */}
            {bioNode && (
                <div className="mt-3 text-[14.5px] sm:text-[15px] text-[var(--app-text)]/94 font-normal leading-[1.52] whitespace-pre-wrap break-words max-w-[62ch]">
                    {bioNode}
                </div>
            )}

            {/* Row 4: Clean X / Threads / Bluesky inline stats line */}
            {stats.length > 0 && (
                <div className="mt-3.5 flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1.5">
                    {stats.map((item) => {
                        const Comp = item.onClick ? 'button' : 'div';
                        return (
                            <Comp
                                key={item.key}
                                type={item.onClick ? 'button' : undefined}
                                onClick={item.onClick}
                                className={`inline-flex items-baseline gap-1.5 min-w-0 select-none ${
                                    item.onClick
                                        ? 'cursor-pointer hover:opacity-80 active:opacity-60 transition-opacity'
                                        : ''
                                }`}
                            >
                                <span className="font-bold text-[15px] sm:text-[15.5px] text-[var(--app-text)] leading-none tabular-nums tracking-[-0.01em]">
                                    {formatCompactStat(item.value)}
                                </span>
                                <span className="text-[12.5px] sm:text-[13px] font-normal text-[var(--app-secondary)] leading-none">
                                    {item.label}
                                </span>
                            </Comp>
                        );
                    })}
                </div>
            )}

            {/* Row 5: Sleek pill CTA actions */}
            {actions && (
                <div className="mt-4">
                    {actions}
                </div>
            )}
        </div>
    );
};

export default PlayerCardHeader;
