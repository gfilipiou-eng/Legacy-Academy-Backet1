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
        : roleLabel;

    return (
        <div
            className="fm-player-card relative w-full rounded-[20px] border overflow-hidden select-text"
            style={{
                backgroundColor: 'var(--app-card-bg, #0d1015)',
                borderColor: 'var(--app-border, rgba(255,255,255,0.1))',
            }}
        >
            {/* Top tactical dossier header strip (zero glow, crisp FM angle lines) */}
            <div
                className="relative flex items-center justify-between gap-2 px-3.5 sm:px-5 py-2.5 border-b overflow-hidden"
                style={{
                    borderColor: 'var(--app-border, rgba(255,255,255,0.09))',
                    background: `linear-gradient(135deg, ${isFounder ? 'rgba(212,175,55,0.14)' : 'rgba(220,38,38,0.14)'} 0%, transparent 46%)`,
                }}
            >
                <div className="flex items-center gap-2 min-w-0">
                    <span
                        className="w-1 h-3.5 rounded-[2px] shrink-0"
                        style={{ backgroundColor: cardAccent }}
                    />
                    <span className="text-[10px] sm:text-[10.5px] font-bold uppercase tracking-[0.18em] text-[var(--app-text)] truncate">
                        {t('PLAYER_CARD', 'Player Card')}
                    </span>
                    <div className="hidden xs:flex items-center gap-[3px] opacity-35" aria-hidden="true">
                        <span className="w-[2px] h-2.5 skew-x-[-18deg] bg-current" />
                        <span className="w-[2px] h-2.5 skew-x-[-18deg] bg-current" />
                        <span className="w-[2px] h-2.5 skew-x-[-18deg] bg-current" />
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {streak > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500/12 border border-orange-500/25 text-orange-400 text-[10.5px] font-bold tabular-nums">
                            <Icons.Streak className="w-3 h-3 shrink-0" />
                            <span>{streak}</span>
                        </span>
                    )}
                    {showOnlineStatus ? (
                        <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-[0.1em] ${
                                isOnline
                                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
                                    : 'bg-[var(--app-hover,rgba(255,255,255,0.05))] border-[var(--app-border)] text-[var(--app-secondary)]'
                            }`}
                        >
                            <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-[var(--app-secondary)]'}`} />
                            {isOnline ? t('ONLINE', 'Online') : t('OFFLINE', 'Offline')}
                        </span>
                    ) : (
                        <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-[0.1em]"
                            style={{
                                borderColor: isFounder ? 'rgba(212,175,55,0.35)' : 'var(--app-border)',
                                color: isFounder ? '#d4af37' : 'var(--app-secondary)',
                                backgroundColor: isFounder ? 'rgba(212,175,55,0.1)' : 'var(--app-hover,rgba(255,255,255,0.04))',
                            }}
                        >
                            {roleLabel}
                        </span>
                    )}
                </div>
            </div>

            {/* Hero Split: Portrait Frame + Dossier Info Grid */}
            <div className="p-3.5 sm:p-5">
                <div className="flex items-start gap-3.5 sm:gap-5">
                    {/* Football Manager Cutout Portrait Frame */}
                    <div
                        onClick={onAvatarClick || undefined}
                        className={`relative shrink-0 w-[92px] h-[116px] sm:w-[118px] sm:h-[144px] rounded-[14px] overflow-hidden border bg-[#12161d] ${onAvatarClick ? 'cursor-pointer' : ''}`}
                        style={{
                            borderColor: isFounder ? 'rgba(212,175,55,0.45)' : 'rgba(255,255,255,0.14)',
                        }}
                    >
                        <div className="w-full h-full">
                            {avatarNode}
                        </div>
                        {/* Bottom dark fade for crisp framing */}
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/70 to-transparent" />
                        {/* Corner Tactical Stripe Bar */}
                        <div
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]"
                            style={{ backgroundColor: cardAccent }}
                        />
                        {/* Role badge emblem pinned cleanly inside bottom-left */}
                        <div className="pointer-events-none absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1">
                            <span className="px-1.5 py-0.5 rounded-[4px] bg-black/75 text-[9px] font-bold uppercase tracking-[0.08em] text-white/95 truncate max-w-full">
                                {isFounder ? 'FDR' : 'MBR'}
                            </span>
                        </div>
                    </div>

                    {/* Right Dossier Column */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5 sm:gap-3">
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                <h1 className="profile-headline text-[19px] sm:text-[24px] font-bold text-[var(--app-text)] leading-tight tracking-[-0.02em] truncate max-w-full">
                                    {profileUser?.username || 'Member'}
                                </h1>
                                <VerifiedBadge
                                    isFounder={isFounder}
                                    isUser={!isFounder && (profileUser?.settings?.showBadge !== false)}
                                    className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0"
                                    user={profileUser}
                                />
                            </div>
                            <div className="text-[12px] sm:text-[13px] font-mono text-[var(--app-secondary)] truncate mt-0.5">
                                @{cleanHandle}
                            </div>
                        </div>

                        {/* FM-style Identity Metadata Matrix (zero fake stats) */}
                        <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
                            <div
                                className="rounded-[10px] border px-2.5 py-1.5 sm:py-2 min-w-0"
                                style={{
                                    borderColor: 'var(--app-border, rgba(255,255,255,0.08))',
                                    backgroundColor: 'var(--app-hover, rgba(255,255,255,0.03))',
                                }}
                            >
                                <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--app-secondary)] truncate">
                                    {t('POSITION_ROLE', 'Role')}
                                </div>
                                <div className="text-[11.5px] sm:text-[12.5px] font-semibold text-[var(--app-text)] truncate mt-0.5">
                                    {roleLabel}
                                </div>
                            </div>

                            <div
                                className="rounded-[10px] border px-2.5 py-1.5 sm:py-2 min-w-0"
                                style={{
                                    borderColor: 'var(--app-border, rgba(255,255,255,0.08))',
                                    backgroundColor: 'var(--app-hover, rgba(255,255,255,0.03))',
                                }}
                            >
                                <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--app-secondary)] truncate">
                                    {t('IDENTITY_TAG', 'Profile')}
                                </div>
                                <div className="flex items-center gap-1 min-w-0 mt-0.5">
                                    {DescriptorIcon && (
                                        <DescriptorIcon className="w-3 h-3 shrink-0" style={{ color: cardAccent }} />
                                    )}
                                    <span className="text-[11.5px] sm:text-[12.5px] font-semibold text-[var(--app-text)] truncate">
                                        {tagLabel}
                                    </span>
                                </div>
                            </div>

                            <div
                                className="rounded-[10px] border px-2.5 py-1.5 sm:py-2 min-w-0 col-span-2 flex items-center justify-between gap-2"
                                style={{
                                    borderColor: 'var(--app-border, rgba(255,255,255,0.08))',
                                    backgroundColor: 'var(--app-hover, rgba(255,255,255,0.03))',
                                }}
                            >
                                <div className="min-w-0">
                                    <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--app-secondary)] truncate">
                                        {t('CLUB_AFFILIATION', 'Club')}
                                    </div>
                                    <div className="text-[11.5px] sm:text-[12.5px] font-semibold text-[var(--app-text)] truncate mt-0.5">
                                        {affiliationNode || 'Legacy'}
                                    </div>
                                </div>
                                <div className="text-right shrink-0">
                                    <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--app-secondary)]">
                                        {t('STATUS_LABEL', 'Status')}
                                    </div>
                                    <div className="text-[11.5px] sm:text-[12px] font-semibold mt-0.5" style={{ color: showOnlineStatus && isOnline ? '#34d399' : 'var(--app-text)' }}>
                                        {showOnlineStatus
                                            ? (isOnline ? t('ONLINE', 'Online') : t('OFFLINE', 'Offline'))
                                            : t('VERIFIED_LABEL', 'Verified')}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Scouting Report / Bio Block */}
                {bioNode && (
                    <div
                        className="mt-3.5 sm:mt-4 rounded-[12px] border border-l-[3px] px-3.5 py-2.5 sm:px-4 sm:py-3"
                        style={{
                            borderColor: 'var(--app-border, rgba(255,255,255,0.08))',
                            borderLeftColor: cardAccent,
                            backgroundColor: 'var(--app-hover, rgba(255,255,255,0.025))',
                        }}
                    >
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.15em] text-[var(--app-secondary)] mb-1">
                            {t('SCOUT_REPORT', 'Bio')}
                        </div>
                        <div className="text-[13.5px] sm:text-[14.5px] text-[var(--app-text)] font-normal leading-[1.48] whitespace-pre-wrap break-words">
                            {bioNode}
                        </div>
                    </div>
                )}

                {/* Action buttons slot inside card for tight FM dossier look */}
                {actions && (
                    <div className="mt-3.5 sm:mt-4">
                        {actions}
                    </div>
                )}
            </div>

            {/* Clean Activity Ledger Footer (existing real counts only) */}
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
