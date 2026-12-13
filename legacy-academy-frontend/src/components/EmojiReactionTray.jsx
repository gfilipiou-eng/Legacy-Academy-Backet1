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
                className="flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 py-1.5 rounded-full bg-neutral-900 border border-[var(--app-border,rgba(255,255,255,0.16))] shadow-2xl select-none"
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
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-[20px] leading-none transition-colors cursor-pointer shrink-0 ${
                                isSelected
                                    ? 'bg-red-600/30 ring-1 ring-red-500/60'
                                    : 'sm:hover:bg-white/10'
                            }`}
                        >
                            {emoji}
                        </button>
                    );
                })}
            </div>
        </>,
        document.body
    );
};

export default EmojiReactionTray;
