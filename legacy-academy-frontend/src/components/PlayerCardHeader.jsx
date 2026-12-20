import React from 'react';
import { Icons } from './Icons';
import VerifiedBadge from './VerifiedBadge';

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
    accentColor = '#dc2626',
    actions = null,
    onAvatarClick = null,
}) => {
    const isFounder = String(profileUser?.role || '').toLowerCase() === 'founder';
    const roleLabel = isFounder ? t('ROLE_FOUNDER', 'Founder') : t('ROLE_MEMBER', 'Member');
    const cleanHandle = String(profileUser?.username || 'member').toLowerCase().replace(/\s+/g, '');
    const safeAccent = ['#F91880', '#FF4466', '#f472b6', '#fb7185', '#ee2a7b', '#FF416C'].includes(String(accentColor || '').trim())
        ? '#dc2626'
        : (accentColor || '#dc2626');
    const cardAccent = isFounder ? '#d4af37' : safeAccent;

    const tagLabel = descriptor
        ? t(`DESC_${String(profileUser?.profileDescriptor || '').toUpperCase()}`, descriptor.label)
        : null;

    return (
        <div
            className="fm-player-card relative w-full rounded-[20px] border overflow-hidden select-text"
            style={{
                backgroundColor: 'var(--app-card-bg, #0d1015)',
                borderColor: 'var(--app-border, rgba(255,255,255,0.1))',
            }}
        >
            {/* Subtle top accent hairline (matte, zero glow) */}
            <div
                className="h-[3px] w-full"
                style={{
                    background: `linear-gradient(90deg, ${cardAccent} 0%, ${isFounder ? 'rgba(212,175,55,0.15)' : 'rgba(220,38,38,0.15)'} 65%, transparent 100%)`,
                }}
            />

            <div className="p-4 sm:p-5">
                {/* Sleek split profile header with circular avatar */}
                <div className="flex items-center gap-4 sm:gap-5">
                    <div
                        onClick={onAvatarClick || undefined}
                        className={`relative shrink-0 w-[86px] h-[86px] sm:w-[104px] sm:h-[104px] rounded-full p-[2.5px] ${onAvatarClick ? 'cursor-pointer' : ''}`}
                        style={{
                            background: `linear-gradient(145deg, ${cardAccent}, rgba(255,255,255,0.12))`,
                        }}
                    >
                        <div className="w-full h-full rounded-full overflow-hidden bg-[#12161d] border-2 border-[var(--app-card-bg,#0d1015)]">
                            {avatarNode}
                        </div>
                        {showOnlineStatus && (
                            <span
                                className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-[var(--app-card-bg,#0d1015)] ${
                                    isOnline ? 'bg-emerald-400' : 'bg-neutral-500'
                                }`}
                                aria-label={isOnline ? t('ONLINE', 'Online') : t('OFFLINE', 'Offline')}
                            />
                        )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                <h1 className="profile-headline text-[19px] sm:text-[23px] font-bold text-[var(--app-text)] leading-tight tracking-[-0.02em] truncate max-w-full">
                                    {profileUser?.username || 'Member'}
                                </h1>
                                <VerifiedBadge
                                    isFounder={isFounder}
                                    isUser={!isFounder && (profileUser?.settings?.showBadge !== false)}
                                    className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0"
                                    user={profileUser}
                                />
                                {streak > 0 && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-orange-500/12 border border-orange-500/25 text-orange-400 text-[11px] font-bold tabular-nums shrink-0">
                                        <Icons.Streak className="w-3 h-3 shrink-0" />
                                        <span>{streak}</span>
                                    </span>
                                )}
                            </div>
                            <div className="text-[12.5px] sm:text-[13px] font-mono text-[var(--app-secondary)] truncate mt-0.5">
                                @{cleanHandle}
                            </div>
                        </div>

                        {/* Clean Role / Tag / Status pills (real info only) */}
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold"
                                style={{
                                    borderColor: isFounder ? 'rgba(212,175,55,0.4)' : 'var(--app-border)',
                                    color: isFounder ? '#d4af37' : 'var(--app-text)',
                                    backgroundColor: isFounder ? 'rgba(212,175,55,0.1)' : 'var(--app-hover,rgba(255,255,255,0.05))',
                                }}
                            >
                                {roleLabel}
                            </span>

                            {tagLabel && (
                                <span
                                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold text-[var(--app-text)]"
                                    style={{
                                        borderColor: 'var(--app-border)',
                                        backgroundColor: 'var(--app-hover,rgba(255,255,255,0.04))',
                                    }}
                                >
                                    {DescriptorIcon && (
                                        <DescriptorIcon className="w-3 h-3 shrink-0" style={{ color: cardAccent }} />
                                    )}
                                    <span>{tagLabel}</span>
                                </span>
                            )}

                            {showOnlineStatus && (
                                <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${
                                        isOnline
                                            ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
                                            : 'bg-[var(--app-hover,rgba(255,255,255,0.04))] border-[var(--app-border)] text-[var(--app-secondary)]'
                                    }`}
                                >
                                    <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-[var(--app-secondary)]'}`} />
                                    {isOnline ? t('ONLINE', 'Online') : t('OFFLINE', 'Offline')}
                                </span>
                            )}
                        </div>

                        {affiliationNode && (
                            <div className="pt-0.5">
                                {affiliationNode}
                            </div>
                        )}
                    </div>
                </div>

                {/* Clean Bio Block (no cheesy header label) */}
                {bioNode && (
                    <div
                        className="mt-4 rounded-[14px] border border-l-[3px] px-3.5 py-2.5 sm:px-4 sm:py-3"
                        style={{
                            borderColor: 'var(--app-border, rgba(255,255,255,0.08))',
                            borderLeftColor: cardAccent,
                            backgroundColor: 'var(--app-hover, rgba(255,255,255,0.025))',
                        }}
                    >
                        <div className="text-[13.5px] sm:text-[14.5px] text-[var(--app-text)] font-normal leading-[1.48] whitespace-pre-wrap break-words">
                            {bioNode}
                        </div>
                    </div>
                )}

                {actions && (
                    <div className="mt-4">
                        {actions}
                    </div>
                )}
            </div>

            {/* Clean Activity Ledger Footer */}
            {stats.length > 0 && (
                <div
                    className="grid grid-cols-4 border-t divide-x"
                    style={{
                        borderColor: 'var(--app-border, rgba(255,255,255,0.09))',
                        backgroundColor: 'rgba(255,255,255,0.015)',
                    }}
                >
                    {stats.map((item) => {
                        const Comp = item.onClick ? 'button' : 'div';
                        return (
                            <Comp
                                key={item.key}
                                type={item.onClick ? 'button' : undefined}
                                onClick={item.onClick}
                                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 sm:py-3 px-1 min-w-0 select-none ${
                                    item.onClick ? 'cursor-pointer hover:bg-[var(--app-hover)] transition-colors' : ''
                                }`}
                                style={{ borderColor: 'var(--app-border, rgba(255,255,255,0.09))' }}
                            >
                                <span className="font-bold text-[14.5px] sm:text-[15.5px] text-[var(--app-text)] leading-none tabular-nums">
                                    {item.value}
                                </span>
                                <span className="text-[10px] sm:text-[10.5px] font-medium text-[var(--app-secondary)] truncate w-full text-center mt-0.5">
                                    {item.label}
                                </span>
                            </Comp>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default PlayerCardHeader;
