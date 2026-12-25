import { useState, useEffect, useRef, useCallback } from 'react';

const FOCUSABLE_SELECTOR = 'input, textarea, [contenteditable="true"]';
const IGNORED_INPUT_TYPES = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'range', 'color', 'hidden']);

const isTextEntryElement = (el) => {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return !el.disabled && !el.readOnly;
    if (tag === 'INPUT') {
        const type = (el.type || 'text').toLowerCase();
        return !IGNORED_INPUT_TYPES.has(type) && !el.disabled && !el.readOnly;
    }
    return el.isContentEditable;
};

const isScrollableY = (el) => {
    if (!el || el === document.body || el === document.documentElement) return false;
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    return (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') && el.scrollHeight > el.clientHeight + 2;
};

/**
 * Scrolls the nearest scrollable ancestor(s) so a focused input sits comfortably
 * inside the visible visualViewport (above the software keyboard).
 */
export const scrollFocusedInputIntoView = (el) => {
    if (!el || !document.contains(el)) return;
    const vp = window.visualViewport;
    const vpTop = vp ? vp.offsetTop : 0;
    const vpHeight = vp ? vp.height : window.innerHeight;
    const vpBottom = vpTop + vpHeight;

    // Reset document scroll drift that iOS Safari introduces when focusing inside fixed overlays
    if (el.closest('.fixed') && (window.scrollY !== 0 || window.scrollX !== 0)) {
        window.scrollTo(0, 0);
    }

    const rect = el.getBoundingClientRect();
    const desiredCenterOffset = vpTop + Math.min(vpHeight * 0.42, Math.max(90, vpHeight - 90));

    // Walk up scrollable ancestors and bring the focused field into the visible band
    let parent = el.parentElement;
    let scrolledAny = false;
    while (parent && parent !== document.body && parent !== document.documentElement) {
        if (isScrollableY(parent)) {
            const pRect = parent.getBoundingClientRect();
            const visibleTop = Math.max(pRect.top + 14, vpTop + 14);
            const visibleBottom = Math.min(pRect.bottom - 14, vpBottom - 16);

            if (rect.bottom > visibleBottom || rect.top < visibleTop) {
                const targetY = Math.min(
                    Math.max(desiredCenterOffset, visibleTop + 12),
                    Math.max(visibleTop + 12, visibleBottom - rect.height - 12)
                );
                const delta = rect.top - targetY;
                if (Math.abs(delta) > 4) {
                    parent.scrollBy({ top: delta, behavior: 'smooth' });
                    scrolledAny = true;
                    break;
                }
            }
        }
        parent = parent.parentElement;
    }

    if (!scrolledAny && (rect.bottom > vpBottom - 18 || rect.top < vpTop + 14)) {
        try {
            el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
        } catch (_) {
            el.scrollIntoView(false);
        }
    }
};

/**
 * Shared React hook tracking window.visualViewport so fixed overlays/sheets resize
 * strictly above the iOS / Android software keyboard.
 */
export const useVisualViewportBounds = (isActive = true) => {
    const [viewportBounds, setViewportBounds] = useState(null);
    const frameRef = useRef(null);
    const timersRef = useRef([]);
    const baselineHeightRef = useRef(typeof window !== 'undefined' ? window.innerHeight : 0);

    const syncViewport = useCallback(() => {
        if (typeof window === 'undefined') return;
        const vp = window.visualViewport;
        if (!vp) return;
        const scale = vp.scale || 1;

        // Track largest observed viewport height (keyboard-closed baseline)
        if (scale <= 1.05 && vp.height > baselineHeightRef.current) {
            baselineHeightRef.current = vp.height;
        }
        const referenceHeight = Math.max(window.innerHeight, baselineHeightRef.current || 0);

        if (frameRef.current) cancelAnimationFrame(frameRef.current);
        frameRef.current = requestAnimationFrame(() => {
            setViewportBounds({
                top: vp.offsetTop,
                height: vp.height,
                isKeyboardOpen: scale <= 1.05 && (referenceHeight - vp.height) > 110
            });
        });
    }, []);

    const resyncViewportSoon = useCallback((focusedEl = null) => {
        timersRef.current.forEach(clearTimeout);
        timersRef.current = [];
        syncViewport();
        [60, 160, 300, 480].forEach((delay) => {
            const id = setTimeout(() => {
                syncViewport();
                if (focusedEl && document.activeElement === focusedEl) {
                    scrollFocusedInputIntoView(focusedEl);
                }
            }, delay);
            timersRef.current.push(id);
        });
    }, [syncViewport]);

    useEffect(() => {
        if (!isActive) {
            setViewportBounds(null);
            return undefined;
        }
        const vp = window.visualViewport;
        const handleFocusIn = (e) => {
            if (isTextEntryElement(e.target)) {
                resyncViewportSoon(e.target);
            }
        };
        const handleFocusOut = () => {
            resyncViewportSoon(null);
        };

        if (vp) {
            syncViewport();
            vp.addEventListener('resize', syncViewport);
            vp.addEventListener('scroll', syncViewport);
        }
        window.addEventListener('resize', syncViewport);
        window.addEventListener('orientationchange', handleFocusOut);
        window.addEventListener('focusin', handleFocusIn, true);
        window.addEventListener('focusout', handleFocusOut, true);

        return () => {
            if (frameRef.current) cancelAnimationFrame(frameRef.current);
            timersRef.current.forEach(clearTimeout);
            timersRef.current = [];
            if (vp) {
                vp.removeEventListener('resize', syncViewport);
                vp.removeEventListener('scroll', syncViewport);
            }
            window.removeEventListener('resize', syncViewport);
            window.removeEventListener('orientationchange', handleFocusOut);
            window.removeEventListener('focusin', handleFocusIn, true);
            window.removeEventListener('focusout', handleFocusOut, true);
        };
    }, [isActive, syncViewport, resyncViewportSoon]);

    return { viewportBounds, resyncViewportSoon };
};

export const getViewportOverlayStyle = (viewportBounds, extraStyle) => {
    if (!viewportBounds) return extraStyle;
    return {
        ...extraStyle,
        top: `${viewportBounds.top}px`,
        height: `${viewportBounds.height}px`,
        bottom: 'auto'
    };
};

let globalInstalled = false;

/**
 * Installs a single global mobile keyboard listener across the entire app:
 * - Syncs CSS `--vvh` and `--vv-top` variables with visualViewport
 * - Auto-scrolls any focused input/textarea cleanly above the software keyboard
 */
export const installGlobalMobileKeyboardFix = () => {
    if (globalInstalled || typeof window === 'undefined') return () => {};
    globalInstalled = true;

    const root = document.documentElement;
    let baselineHeight = Math.max(window.innerHeight || 0, window.visualViewport?.height || 0);
    let wasKeyboardOpen = false;
    const isTouchOrCompact = () =>
        window.innerWidth <= 1024 || 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;

    const updateCssVars = () => {
        const vp = window.visualViewport;
        if (!root) return;
        const innerH = window.innerHeight || 0;
        const scale = vp ? (vp.scale || 1) : 1;

        // Ignore pinch-zoom / transient Safari zoom frames so fixed UI never collapses
        if (scale > 1.05) return;

        const vpHeight = vp ? vp.height : innerH;
        const activeIsText = isTextEntryElement(document.activeElement);

        if (vpHeight > baselineHeight) {
            baselineHeight = vpHeight;
        }
        const referenceHeight = Math.max(innerH, baselineHeight || 0);
        const heightDelta = referenceHeight - vpHeight;
        const isKeyboardOpen =
            isTouchOrCompact() &&
            heightDelta > 110 &&
            (activeIsText || wasKeyboardOpen);

        wasKeyboardOpen = isKeyboardOpen;
        const nextTop = isKeyboardOpen && vp ? Math.max(0, Math.round(vp.offsetTop || 0)) : 0;
        const nextHeight = Math.round(vpHeight);

        root.style.setProperty('--vvh', `${nextHeight}px`);
        root.style.setProperty('--vv-top', `${nextTop}px`);

        const nextAttr = isKeyboardOpen ? 'true' : 'false';
        if (root.dataset.keyboardOpen !== nextAttr) {
            root.dataset.keyboardOpen = nextAttr;
        }

        // Recover from iOS Safari document scroll drift once keyboard closes
        if (!isKeyboardOpen && !activeIsText && (window.scrollY !== 0 || window.scrollX !== 0)) {
            window.scrollTo(0, 0);
        }
    };

    const timers = [];
    const scheduleAdjust = (target) => {
        while (timers.length) clearTimeout(timers.pop());
        updateCssVars();
        [70, 180, 320, 480].forEach((ms) => {
            timers.push(setTimeout(() => {
                updateCssVars();
                if (target && document.activeElement === target) {
                    scrollFocusedInputIntoView(target);
                }
            }, ms));
        });
    };

    const onFocusIn = (e) => {
        const target = e.target?.closest?.(FOCUSABLE_SELECTOR) || e.target;
        if (!isTextEntryElement(target)) return;
        if (!isTouchOrCompact()) return;
        scheduleAdjust(target);
    };

    const onFocusOut = () => {
        if (!isTouchOrCompact()) return;
        while (timers.length) clearTimeout(timers.pop());
        [80, 220, 420].forEach((ms) => {
            timers.push(setTimeout(() => {
                updateCssVars();
                if (!isTextEntryElement(document.activeElement) && (window.scrollY !== 0 || window.scrollX !== 0)) {
                    window.scrollTo(0, 0);
                }
            }, ms));
        });
    };

    const onViewportChange = () => {
        updateCssVars();
        const vp = window.visualViewport;
        if (vp && (vp.scale || 1) > 1.05) return;
        const active = document.activeElement;
        if (isTextEntryElement(active) && isTouchOrCompact()) {
            requestAnimationFrame(() => scrollFocusedInputIntoView(active));
        }
    };

    const onOrientationChange = () => {
        while (timers.length) clearTimeout(timers.pop());
        [100, 280, 500].forEach((ms) => {
            timers.push(setTimeout(() => {
                baselineHeight = Math.max(window.innerHeight || 0, window.visualViewport?.height || 0);
                wasKeyboardOpen = false;
                updateCssVars();
            }, ms));
        });
    };

    updateCssVars();
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    window.addEventListener('resize', updateCssVars, { passive: true });
    window.addEventListener('orientationchange', onOrientationChange, { passive: true });
    window.visualViewport?.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('scroll', updateCssVars);

    return () => {
        globalInstalled = false;
        while (timers.length) clearTimeout(timers.pop());
        document.removeEventListener('focusin', onFocusIn, true);
        document.removeEventListener('focusout', onFocusOut, true);
        window.removeEventListener('resize', updateCssVars);
        window.removeEventListener('orientationchange', onOrientationChange);
        window.visualViewport?.removeEventListener('resize', onViewportChange);
        window.visualViewport?.removeEventListener('scroll', updateCssVars);
    };
};
