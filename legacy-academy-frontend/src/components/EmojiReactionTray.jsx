import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const DEFAULT_REACTIONS = ['❤️', '🔥', '😂', '😮', '👏', '💯'];

/**
 * Viewport-safe portal emoji reaction tray.
 * Always clamps cleanly inside mobile & desktop viewport bounds so emojis never clip or cut off.
 */
const EmojiReactionTray = ({
    isOpen,
    anchorEl,
    onClose,
    emojis = DEFAULT_REACTIONS,
    activeEmoji = null,
    onSelect,
}) => {
    const trayRef = useRef(null);
    const [pos, setPos] = useState({ top: -9999, left: 10, ready: false });

    const computePosition = () => {
        if (typeof window === 'undefined' || !anchorEl || !anchorEl.isConnected) return;
        const rect = anchorEl.getBoundingClientRect();
        const vw = window.innerWidth || document.documentElement.clientWidth || 360;
        const vh = window.innerHeight || document.documentElement.clientHeight || 640;

        const trayWidth = trayRef.current?.offsetWidth || Math.min(vw - 20, emojis.length * 40 + 20);
        const trayHeight = trayRef.current?.offsetHeight || 48;
        const margin = 10;

        let left = rect.left + rect.width / 2 - trayWidth / 2;
        left = Math.max(margin, Math.min(left, vw - trayWidth - margin));

        let top = rect.top - trayHeight - 8;
        if (top < margin + 8) {
            top = Math.min(vh - trayHeight - margin, rect.bottom + 8);
        }

        setPos({ top, left, ready: true });
    };

    useLayoutEffect(() => {
        if (!isOpen || !anchorEl) {
            setPos((prev) => (prev.ready ? { top: -9999, left: 10, ready: false } : prev));
            return undefined;
        }
        computePosition();
        const raf = requestAnimationFrame(computePosition);
        return () => cancelAnimationFrame(raf);
    }, [isOpen, anchorEl, emojis.length]);

    useEffect(() => {
        if (!isOpen) return undefined;
        const handleReposition = () => computePosition();
        const handleKey = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('resize', handleReposition, { passive: true });
        window.addEventListener('scroll', onClose, { capture: true, passive: true });
        window.addEventListener('keydown', handleKey);
        return () => {
            window.removeEventListener('resize', handleReposition);
            window.removeEventListener('scroll', onClose, { capture: true });
            window.removeEventListener('keydown', handleKey);
        };
    }, [isOpen, anchorEl, onClose]);

    if (!isOpen || typeof document === 'undefined') return null;

    return createPortal(
        <>
            <div
                className="fixed inset-0 z-[99990] bg-transparent"
                onClick={(e) => {
                    e.stopPropagation();
                    onClose?.();
                }}
                onTouchStart={(e) => e.stopPropagation()}
            />
            <div
                ref={trayRef}
                role="menu"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                style={{
                    position: 'fixed',
                    top: `${pos.top}px`,
                    left: `${pos.left}px`,
                    maxWidth: 'calc(100vw - 20px)',
                    zIndex: 99991,
                    opacity: pos.ready ? 1 : 0,
                }}
                className="reaction-tray-glass flex items-center justify-center gap-1.5 sm:gap-2 px-3 py-2 rounded-full select-none"
            >
                {emojis.map((emoji) => {
                    const isSelected = activeEmoji === emoji;
                    return (
                        <button
                            key={emoji}
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onSelect?.(emoji);
                                onClose?.();
                            }}
                            style={{
                                WebkitTapHighlightColor: 'transparent',
                                touchAction: 'manipulation',
                            }}
                            className={`reaction-emoji-btn relative w-11 h-11 rounded-full flex items-center justify-center text-[24px] leading-none cursor-pointer shrink-0 border ${
                                isSelected
                                    ? 'reaction-emoji-btn--active'
                                    : 'border-transparent'
                            }`}
                        >
                            <span>{emoji}</span>
                            {isSelected && (
                                <span
                                    aria-hidden="true"
                                    className="absolute bottom-[3px] left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-white"
                                />
                            )}
                        </button>
                    );
                })}
            </div>
        </>,
        document.body
    );
};

/**
 * Crisp vector reaction trigger button matching the neutral obsidian UI.
 */
export const ReactionTriggerButton = ({
    activeEmoji = null,
    isOpen = false,
    onClick,
    disabled = false,
    title = 'React',
    ariaLabel = 'React',
    className = '',
}) => (
    <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        title={title}
        aria-label={ariaLabel}
        style={{
            WebkitTapHighlightColor: 'transparent',
            touchAction: 'manipulation',
        }}
        className={`reaction-pill inline-flex items-center justify-center gap-1 rounded-full border transition-colors ${
            disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
        } ${
            activeEmoji
                ? 'h-8 px-2.5 text-[16px] leading-none bg-[var(--app-text)]/12 border-[var(--app-text)]/30 text-[var(--app-text)]'
                : isOpen
                    ? 'h-8 w-8 bg-[var(--app-hover)] border-[var(--app-text)]/25 text-[var(--app-text)]'
                    : 'h-8 w-8 border-transparent text-[var(--app-secondary)] sm:hover:text-[var(--app-text)] sm:hover:bg-[var(--app-hover)]'
        } ${className}`}
    >
        {activeEmoji ? (
            <span className="leading-none">{activeEmoji}</span>
        ) : (
            <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.85"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
            >
                <path d="M22 11v1a10 10 0 1 1-9-10" />
                <path d="M8 14s1.5 2 4 2 4-2 4-2" />
                <line x1="9" y1="9" x2="9.01" y2="9" />
                <line x1="15" y1="9" x2="15.01" y2="9" />
                <path d="M16 5h6" />
                <path d="M19 2v6" />
            </svg>
        )}
    </button>
);

/**
 * Sorted reaction summary pills with clean neutral glass styling.
 */
export const ReactionSummaryPills = ({
    entries = [],
    myReaction = null,
    onToggle,
    disabled = false,
    compact = false,
    className = '',
}) => {
    const validEntries = entries
        .filter(([, usersArr]) => Array.isArray(usersArr) && usersArr.length > 0)
        .sort((a, b) => b[1].length - a[1].length);

    if (validEntries.length === 0) return null;

    return (
        <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
            {validEntries.map(([emoji, usersArr]) => {
                const isMine = myReaction === emoji;
                return (
                    <button
                        key={emoji}
                        type="button"
                        disabled={disabled}
                        onClick={(e) => {
                            e.stopPropagation();
                            onToggle?.(emoji);
                        }}
                        style={{
                            WebkitTapHighlightColor: 'transparent',
                            touchAction: 'manipulation',
                        }}
                        className={`reaction-pill inline-flex items-center gap-1.5 rounded-full font-semibold border ${
                            compact ? 'px-2.5 py-0.5 text-[12.5px]' : 'px-3 py-1 text-[13px]'
                        } ${
                            disabled ? 'opacity-60 cursor-default' : 'cursor-pointer'
                        } ${
                            isMine
                                ? 'reaction-pill--active'
                                : 'bg-[var(--app-hover)] border-[var(--app-border)] text-[var(--app-secondary)] sm:hover:text-[var(--app-text)] sm:hover:border-[var(--app-text)]/25'
                        }`}
                    >
                        <span className="leading-none text-[15px]">{emoji}</span>
                        <span className="tabular-nums text-[12px] font-semibold tracking-tight">{usersArr.length}</span>
                    </button>
                );
            })}
        </div>
    );
};

export default EmojiReactionTray;
