import React, { memo, useMemo, useRef, useEffect, useState } from 'react';
import { Icons } from './Icons';
import { playCyberSFX } from '../utils/sounds';

const BottomNavbar = memo(({
    activeTab,
    onTabChange,
    alerts,
    user,
    onCreate,
    onProfile,
    ProfileAvatar,
    isProfileActive = false,
    forceVisible = false,
}) => {
    const unreadCount = useMemo(
        () => (alerts || []).filter((n) => !n.read).length,
        [alerts]
    );
    const navRef = useRef(null);
    const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [pressedTab, setPressedTab] = useState(null);
    const pressTimerRef = useRef(null);
    const collapseTimerRef = useRef(null);

    const clearTimers = () => {
        if (pressTimerRef.current) clearTimeout(pressTimerRef.current);
        if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
    };

    const scheduleCollapseAfterTap = () => {
        if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
        collapseTimerRef.current = setTimeout(() => {
            setIsCollapsed(true);
        }, 210);
    };

    // collapseMode: 'collapse' | 'expand' | 'keep'. Switching tabs must NOT
    // resize or move the dock — collapsing it on every tap read as a broken
    // "slide" while navigating — so tabs use 'keep' and the tap only shows a
    // crisp opacity feedback.
    const triggerTabPress = (tabKey, collapseMode = 'collapse') => {
        setPressedTab(tabKey);
        if (pressTimerRef.current) clearTimeout(pressTimerRef.current);
        pressTimerRef.current = setTimeout(() => {
            setPressedTab((curr) => (curr === tabKey ? null : curr));
        }, 180);
        if (collapseMode === 'collapse') {
            scheduleCollapseAfterTap();
        } else if (collapseMode === 'expand') {
            if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
            setIsCollapsed(false);
        }
    };

    const handleExpandFromPill = () => {
        if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
        playCyberSFX('menu');
        setIsCollapsed(false);
    };

    useEffect(() => {
        return () => clearTimers();
    }, []);

    // Collapse on scroll down, smoothly expand on scroll up or at top
    useEffect(() => {
        let lastTop = 0;
        let ticking = false;
        let activeScrollEl = null;

        const getScrollTop = (target) => {
            if (target && target !== document && target !== window && typeof target.scrollTop === 'number') {
                return target.scrollTop;
            }
            const mainEl = document.querySelector('main.app-main-scroll');
            return mainEl ? mainEl.scrollTop : (window.scrollY || document.documentElement.scrollTop || 0);
        };

        const handleScroll = (e) => {
            const target = e.target;
            if (target && target !== document && target !== window && !target.classList?.contains('app-main-scroll')) {
                return;
            }
            if (activeScrollEl !== target) {
                activeScrollEl = target;
                lastTop = getScrollTop(target);
                return;
            }
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(() => {
                ticking = false;
                const currentTop = Math.max(0, getScrollTop(target));
                const delta = currentTop - lastTop;
                if (currentTop < 48) {
                    setIsCollapsed(false);
                } else if (delta > 14) {
                    setIsCollapsed(true);
                } else if (delta < -10) {
                    setIsCollapsed(false);
                }
                lastTop = currentTop;
            });
        };

        document.addEventListener('scroll', handleScroll, { capture: true, passive: true });
        return () => {
            document.removeEventListener('scroll', handleScroll, { capture: true });
        };
    }, []);

    // Swipe navigation when expanded, swipe up/tap to expand when collapsed
    const touchStartX = useRef(0);
    const touchEndX = useRef(0);
    const touchStartY = useRef(0);
    const touchEndY = useRef(0);
    const minSwipeDistance = 45;

    const handleTouchStart = (e) => {
        if (!e.targetTouches || e.targetTouches.length === 0) return;
        touchStartX.current = e.targetTouches[0].clientX;
        touchEndX.current = e.targetTouches[0].clientX;
        touchStartY.current = e.targetTouches[0].clientY;
        touchEndY.current = e.targetTouches[0].clientY;
    };

    const handleTouchMove = (e) => {
        if (!e.targetTouches || e.targetTouches.length === 0) return;
        touchEndX.current = e.targetTouches[0].clientX;
        touchEndY.current = e.targetTouches[0].clientY;
    };

    const handleTouchEnd = () => {
        const distance = touchStartX.current - touchEndX.current;
        const yDistance = touchStartY.current - touchEndY.current;
        if (yDistance > 28 && isCollapsed) {
            handleExpandFromPill();
            return;
        }
        if (yDistance < -28 && !isCollapsed) {
            setIsCollapsed(true);
            return;
        }
        if (Math.abs(yDistance) > 30) return;
        const isLeftSwipe = distance > minSwipeDistance;
        const isRightSwipe = distance < -minSwipeDistance;

        const tabs = ['home', 'search', 'alerts', 'profile'];
        const currentIndex = tabs.indexOf(activeTab);

        if (currentIndex !== -1) {
            if (isLeftSwipe && currentIndex < tabs.length - 1) {
                playCyberSFX('menu');
                onTabChange(tabs[currentIndex + 1]);
            } else if (isRightSwipe && currentIndex > 0) {
                playCyberSFX('menu');
                onTabChange(tabs[currentIndex - 1]);
            }
        }
    };

    // Mobile scroll-lock & keyboard visibility tracking
    useEffect(() => {
        const resetWindowScroll = () => {
            if (window.scrollY !== 0 || document.documentElement.scrollTop !== 0 || document.body.scrollTop !== 0) {
                window.scrollTo(0, 0);
                document.documentElement.scrollTop = 0;
                document.body.scrollTop = 0;
            }
        };

        const baselineHeightRef = { current: Math.max(window.innerHeight || 0, window.visualViewport?.height || 0) };
        const isTouchOrCompact = () =>
            window.innerWidth <= 1024 || 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
        const isTextEl = (el) => Boolean(
            el &&
            ((el.tagName === 'INPUT' && !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'range', 'color', 'hidden'].includes((el.type || 'text').toLowerCase())) ||
                el.tagName === 'TEXTAREA' ||
                el.isContentEditable)
        );

        const checkKeyboard = () => {
            const vp = window.visualViewport;
            const scale = vp?.scale || 1;
            const vpH = vp?.height || window.innerHeight || 0;
            if (scale <= 1.05) {
                resetWindowScroll();
                if (vpH > baselineHeightRef.current) baselineHeightRef.current = vpH;
                if ((window.innerHeight || 0) > baselineHeightRef.current) {
                    baselineHeightRef.current = window.innerHeight || 0;
                }
            }
            const isTextFocused = isTextEl(document.activeElement);
            const heightDelta = baselineHeightRef.current - vpH;
            // On mobile/Android Chrome with interactive-widget=resizes-content, window.innerHeight shrinks WITH
            // the keyboard so (innerHeight - vp.height) === 0. Hiding whenever a text input is focused OR
            // when visualViewport drops below baseline keeps the navbar from ever riding up over the keyboard.
            const isKb = isTouchOrCompact() && (isTextFocused || (scale <= 1.05 && heightDelta > 130));
            setIsKeyboardVisible(isKb);
        };

        let recheckTimers = [];
        const scheduleCheck = () => {
            recheckTimers.forEach(clearTimeout);
            recheckTimers = [0, 80, 200, 420].map((delay) => setTimeout(checkKeyboard, delay));
        };

        const handleFocusIn = (e) => {
            if (isTextEl(e.target)) {
                if (isTouchOrCompact()) setIsKeyboardVisible(true);
                scheduleCheck();
            }
        };

        const handleFocusOut = () => {
            scheduleCheck();
        };

        const handleOrientationReset = () => {
            resetWindowScroll();
            setTimeout(() => {
                baselineHeightRef.current = Math.max(window.innerHeight || 0, window.visualViewport?.height || 0);
                checkKeyboard();
            }, 220);
        };

        window.addEventListener('scroll', resetWindowScroll, { passive: true });
        window.addEventListener('focusin', handleFocusIn, { capture: true, passive: true });
        window.addEventListener('focusout', handleFocusOut, { capture: true, passive: true });
        window.addEventListener('resize', checkKeyboard, { passive: true });
        window.addEventListener('orientationchange', handleOrientationReset, { passive: true });

        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', checkKeyboard);
            window.visualViewport.addEventListener('scroll', resetWindowScroll);
        }

        const el = navRef.current;
        const blockWheel = (e) => e.preventDefault();
        // Only swallow wheel events on real touch devices. On PC (phone-mirror =
        // forceVisible) blocking the wheel makes the page feel frozen whenever the
        // cursor happens to sit over the dock, so leave the wheel alone there.
        if (el && !forceVisible) {
            el.addEventListener('wheel', blockWheel, { passive: false });
        }

        return () => {
            recheckTimers.forEach(clearTimeout);
            if (el) {
                el.removeEventListener('wheel', blockWheel);
            }
            window.removeEventListener('scroll', resetWindowScroll);
            window.removeEventListener('focusin', handleFocusIn, { capture: true });
            window.removeEventListener('focusout', handleFocusOut, { capture: true });
            window.removeEventListener('resize', checkKeyboard);
            window.removeEventListener('orientationchange', handleOrientationReset);
            if (window.visualViewport) {
                window.visualViewport.removeEventListener('resize', checkKeyboard);
                window.visualViewport.removeEventListener('scroll', resetWindowScroll);
            }
        };
    }, []);

    // High-contrast X-style icons — 5 equal flex-1 rounded-full buttons with sliding active pill
    const activeIndex = isProfileActive
        ? 4
        : activeTab === 'alerts'
            ? 3
            : activeTab === 'search'
                ? 1
                : activeTab === 'home'
                    ? 0
                    : -1;

    const navItemBaseClass = 'threads-nav-item relative size-full flex items-center justify-center rounded-full select-none cursor-pointer touch-manipulation bg-transparent';
    const navItemClass = (isActive, tabKey) => `${navItemBaseClass} ${isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-text,#ffffff)]/85 sm:hover:text-[var(--app-text,#ffffff)]'} ${pressedTab === tabKey ? 'is-nav-pressed' : ''}`;
    const iconClass = (isActive) => `threads-nav-icon relative z-10 w-6 h-6 transition-transform duration-150 ${isActive ? 'text-[var(--app-text,#ffffff)] opacity-100' : 'text-[var(--app-text,#ffffff)] opacity-85 group-hover:opacity-100'}`;

    const handleTouchCancel = () => {
        touchStartX.current = 0;
        touchEndX.current = 0;
        touchStartY.current = 0;
        touchEndY.current = 0;
    };

    return (
        <nav
            ref={navRef}
            className={`app-bottom-nav ${forceVisible ? '' : 'lg:hidden'} fixed bottom-0 left-0 right-0 z-[100] pointer-events-none flex justify-center px-3 transition-[transform,opacity] duration-[180ms] ease-out ${
                isKeyboardVisible ? 'translate-y-[150%] opacity-0 invisible' : 'opacity-100 visible'
            }`}
            style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom, 12px))' }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
            aria-label="Primary"
        >
            {/* X-STYLE FLOATING GLASS BOTTOM BAR — shrinks smoothly on tap/scroll */}
            <div
                data-bottom-bar=""
                className={`bottom-nav-glass threads-bottom-bar pointer-events-auto relative flex w-full items-stretch overflow-hidden select-none rounded-full p-1 transition-[width,max-width,height] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isCollapsed ? 'threads-nav-compact' : ''
                } ${pressedTab ? 'is-dock-pressed' : ''}`}
            >
                {/* Sliding 20% active pill indicator (X-style) */}
                {activeIndex >= 0 && (
                    <span aria-hidden="true" className="pointer-events-none absolute inset-1 z-0">
                        <span
                            className="threads-nav-active-lens block h-full rounded-full transition-transform duration-[360ms] ease-[cubic-bezier(0.34,1.32,0.5,1)]"
                            style={{
                                width: '20%',
                                transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
                            }}
                        />
                    </span>
                )}

                {/* Tab: Home */}
                <div className="relative flex min-w-0 flex-1 z-10">
                    <button
                        type="button"
                        tabIndex={0}
                        onClick={() => { triggerTabPress('home', 'keep'); playCyberSFX('menu'); onTabChange('home'); }}
                        aria-label="Home"
                        aria-current={activeTab === 'home' ? 'page' : undefined}
                        className="threads-nav-btn flex size-full items-center justify-center rounded-full group cursor-pointer"
                    >
                        <div className={navItemClass(activeTab === 'home', 'home')}>
                            {activeTab === 'home' ? (
                                <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24" className={iconClass(true)} aria-hidden="true" shapeRendering="geometricPrecision">
                                    <path d="M10.06 2.6a3.5 3.5 0 0 1 3.88 0l6.5 4.33A3.5 3.5 0 0 1 22 9.83v8.67a3.5 3.5 0 0 1-3.5 3.5h-4.25v-5.25a2.25 2.25 0 0 0-4.5 0V22H5.5A3.5 3.5 0 0 1 2 18.5V9.84a3.5 3.5 0 0 1 1.56-2.91z" />
                                </svg>
                            ) : (
                                <Icons.Home className={iconClass(false)} fill="none" stroke="currentColor" strokeWidth="2.0" shapeRendering="geometricPrecision" />
                            )}
                        </div>
                    </button>
                </div>

                {/* Tab: Search / Explore */}
                <div className="relative flex min-w-0 flex-1 z-10">
                    <button
                        type="button"
                        tabIndex={0}
                        onClick={() => { triggerTabPress('search', 'keep'); playCyberSFX('menu'); onTabChange('search'); }}
                        aria-label="Explore"
                        aria-current={activeTab === 'search' ? 'page' : undefined}
                        className="threads-nav-btn flex size-full items-center justify-center rounded-full group cursor-pointer"
                    >
                        <div className={navItemClass(activeTab === 'search', 'search')}>
                            {activeTab === 'search' ? (
                                <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24" className={iconClass(true)} aria-hidden="true" shapeRendering="geometricPrecision">
                                    <path fillRule="evenodd" d="M10.75 1.5a9.25 9.25 0 0 1 7.36 14.85l4.27 4.27-1.76 1.76-4.27-4.27a9.25 9.25 0 1 1-5.6-16.61m0 2.5a6.75 6.75 0 1 0 0 13.5 6.75 6.75 0 0 0 0-13.5" clipRule="evenodd" />
                                </svg>
                            ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24" className={iconClass(false)} aria-hidden="true" shapeRendering="geometricPrecision">
                                    <path fillRule="evenodd" d="M10.75 1.75a9 9 0 0 1 7.03 14.62l4.43 4.42-1.42 1.42-4.42-4.43a9 9 0 1 1-5.62-16.03m0 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14" clipRule="evenodd" />
                                </svg>
                            )}
                        </div>
                    </button>
                </div>

                {/* Tab: Create */}
                <div className="relative flex min-w-0 flex-1 z-10">
                    <button
                        type="button"
                        tabIndex={0}
                        onClick={() => { triggerTabPress('create', 'expand'); playCyberSFX('cyber_open'); onCreate(); }}
                        aria-label="Create post"
                        className="threads-nav-btn flex size-full items-center justify-center rounded-full group cursor-pointer"
                    >
                        <div className={`threads-create-pill flex items-center justify-center rounded-full transition-all duration-150 ${isCollapsed ? 'w-9 h-9' : 'w-11 h-11'} ${pressedTab === 'create' ? 'is-nav-pressed' : ''}`}>
                            <Icons.Plus className="threads-nav-icon w-[22px] h-[22px] stroke-[2.4]" stroke="currentColor" shapeRendering="geometricPrecision" />
                        </div>
                    </button>
                </div>

                {/* Tab: Alerts / Notifications */}
                <div className="relative flex min-w-0 flex-1 z-10">
                    <button
                        type="button"
                        tabIndex={0}
                        onClick={() => { triggerTabPress('alerts', 'keep'); playCyberSFX('menu'); onTabChange('alerts'); }}
                        aria-label="Notifications"
                        aria-current={activeTab === 'alerts' ? 'page' : undefined}
                        className="threads-nav-btn flex size-full items-center justify-center rounded-full group cursor-pointer"
                    >
                        <div className={navItemClass(activeTab === 'alerts', 'alerts')}>
                            <span className="relative z-10 inline-flex items-center justify-center">
                                {activeTab === 'alerts' ? (
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24" className={iconClass(true)} aria-hidden="true" shapeRendering="geometricPrecision">
                                        <path d="M12 2a8.06 8.06 0 0 1 8 7.04L21.13 18H16.9a5 5 0 0 1-9.8 0H2.87L4 9.05A8.06 8.06 0 0 1 12 2M9.17 18a3 3 0 0 0 5.66 0z" />
                                    </svg>
                                ) : (
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24" className={iconClass(false)} aria-hidden="true" shapeRendering="geometricPrecision">
                                        <path d="M12 2a8.06 8.06 0 0 1 8 7.04L21.13 18H16.9a5 5 0 0 1-9.8 0H2.87L4 9.05A8.06 8.06 0 0 1 12 2M9.17 18a3 3 0 0 0 5.66 0zM12 4a6.06 6.06 0 0 0-6.02 5.3L5.13 16h13.73l-.85-6.7A6.06 6.06 0 0 0 12 4" />
                                    </svg>
                                )}
                                {unreadCount > 0 && (
                                    <span className="absolute -top-1.5 -right-2 min-w-[17px] h-[17px] px-1 bg-[#FF3040] rounded-full flex items-center justify-center border-[1.5px] border-black/80 z-20">
                                        <span className="text-[10px] font-bold text-white leading-none tabular-nums">
                                            {unreadCount > 9 ? '9+' : unreadCount}
                                        </span>
                                    </span>
                                )}
                            </span>
                        </div>
                    </button>
                </div>

                {/* Tab: Profile */}
                <div className="relative flex min-w-0 flex-1 z-10">
                    <button
                        type="button"
                        tabIndex={0}
                        onClick={() => { triggerTabPress('profile', 'keep'); playCyberSFX('menu'); onProfile(); }}
                        aria-label="Profile"
                        aria-current={isProfileActive ? 'page' : undefined}
                        className="threads-nav-btn flex size-full items-center justify-center rounded-full group cursor-pointer"
                    >
                        <div className={navItemClass(isProfileActive, 'profile')}>
                            <div className={`threads-nav-icon relative z-10 overflow-hidden bg-black w-[27px] h-[27px] rounded-full ${isProfileActive ? 'ring-[2px] ring-white' : 'ring-1 ring-white/35 opacity-95 group-hover:opacity-100'}`}>
                                {ProfileAvatar ? (
                                    <ProfileAvatar user={user} className="w-full h-full object-cover" priority cacheKey={user?.updatedAt || user?._id} />
                                ) : (
                                    <Icons.User className="w-full h-full p-1 text-white/80" />
                                )}
                            </div>
                        </div>
                    </button>
                </div>
            </div>
        </nav>
    );
});

BottomNavbar.displayName = 'BottomNavbar';

export default BottomNavbar;
