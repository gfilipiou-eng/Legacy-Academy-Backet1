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

    const triggerTabPress = (tabKey, shouldCollapse = true) => {
        setPressedTab(tabKey);
        if (pressTimerRef.current) clearTimeout(pressTimerRef.current);
        pressTimerRef.current = setTimeout(() => {
            setPressedTab((curr) => (curr === tabKey ? null : curr));
        }, 180);
        if (shouldCollapse) {
            scheduleCollapseAfterTap();
        } else {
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
        if (el) {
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

    // High-contrast icons — clearly readable on mobile over any photo, text, or theme
    const navItemBaseClass = 'threads-nav-item relative h-[44px] w-full max-w-[72px] sm:max-w-[68px] flex items-center justify-center rounded-2xl select-none cursor-pointer touch-manipulation bg-transparent';
    const navItemClass = (isActive, tabKey) => `${navItemBaseClass} ${isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-text,#ffffff)] sm:hover:text-[var(--app-text,#ffffff)]'} ${pressedTab === tabKey ? 'is-nav-pressed' : ''}`;
    const iconClass = (isActive) => `threads-nav-icon relative z-10 w-[26px] h-[26px] sm:w-[23px] sm:h-[23px] text-[var(--app-text,#ffffff)] ${isActive ? 'opacity-100' : 'opacity-90 sm:opacity-80 sm:group-hover:opacity-100'}`;

    const handleTouchCancel = () => {
        touchStartX.current = 0;
        touchEndX.current = 0;
        touchStartY.current = 0;
        touchEndY.current = 0;
    };

    return (
        <nav
            ref={navRef}
            className={`lg:hidden fixed bottom-0 left-0 right-0 z-[100] pointer-events-none flex justify-center transition-[transform,opacity] duration-[180ms] ease-out ${
                isKeyboardVisible ? 'translate-y-[150%] opacity-0 invisible' : 'opacity-100 visible'
            }`}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
            aria-label="Bottom Navigation"
        >
            {/* LIQUID-GLASS DOCK — gathers horizontally into a floating capsule on scroll */}
            <div
                className={`bottom-nav-glass threads-bottom-bar w-full max-w-[2000px] sm:max-w-[500px] sm:mx-auto rounded-[24px] px-2 sm:px-3 pt-0 pb-[max(16px,calc(env(safe-area-inset-bottom,0px)*1))] sm:py-1.5 sm:mb-4 grid grid-cols-5 items-center relative origin-bottom pointer-events-auto transition-[max-width,padding,margin,border-radius,border-color,box-shadow,transform] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isCollapsed ? 'threads-nav-compact' : ''
                }`}
            >
                {/* Tab: Home */}
                <button
                    type="button"
                    tabIndex={0}
                    onClick={() => { triggerTabPress('home', true); playCyberSFX('menu'); onTabChange('home'); }}
                    aria-label="Home"
                    aria-current={activeTab === 'home' ? 'page' : undefined}
                    className="threads-nav-btn flex items-center justify-center w-full min-w-0 group"
                >
                    <div className={navItemClass(activeTab === 'home', 'home')}>
                        {activeTab === 'home' && <span className="threads-nav-active-lens" aria-hidden="true" />}
                        <Icons.Home className={iconClass(activeTab === 'home')} fill={activeTab === 'home' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={activeTab === 'home' ? '2.2' : '2.0'} shapeRendering="geometricPrecision" />
                    </div>
                </button>

                {/* Tab: Search */}
                <button
                    type="button"
                    tabIndex={0}
                    onClick={() => { triggerTabPress('search', true); playCyberSFX('menu'); onTabChange('search'); }}
                    aria-label="Search"
                    aria-current={activeTab === 'search' ? 'page' : undefined}
                    className="threads-nav-btn flex items-center justify-center w-full min-w-0 group"
                >
                    <div className={navItemClass(activeTab === 'search', 'search')}>
                        {activeTab === 'search' && <span className="threads-nav-active-lens" aria-hidden="true" />}
                        <Icons.Search className={iconClass(activeTab === 'search')} fill="none" stroke="currentColor" strokeWidth={activeTab === 'search' ? '2.6' : '2.1'} shapeRendering="geometricPrecision" />
                    </div>
                </button>

                {/* Tab: Create — Threads rounded squircle pill */}
                <button
                    type="button"
                    tabIndex={0}
                    onClick={() => { triggerTabPress('create', false); playCyberSFX('cyber_open'); onCreate(); }}
                    aria-label="Create post"
                    className="threads-nav-btn flex items-center justify-center relative z-20 w-full min-w-0 group cursor-pointer"
                >
                    <div className={`threads-create-pill w-[48px] h-[36px] sm:w-[48px] sm:h-[34px] flex items-center justify-center rounded-[13px] ${pressedTab === 'create' ? 'is-nav-pressed' : ''}`}>
                        <Icons.Plus className="threads-nav-icon w-[22px] h-[22px] sm:w-[20px] sm:h-[20px] stroke-[2.5]" stroke="currentColor" shapeRendering="geometricPrecision" />
                    </div>
                </button>

                {/* Tab: Alerts */}
                <button
                    type="button"
                    tabIndex={0}
                    onClick={() => { triggerTabPress('alerts', true); playCyberSFX('menu'); onTabChange('alerts'); }}
                    aria-label="Alerts"
                    aria-current={activeTab === 'alerts' ? 'page' : undefined}
                    className="threads-nav-btn flex items-center justify-center relative w-full min-w-0 group"
                >
                    <div className={navItemClass(activeTab === 'alerts', 'alerts')}>
                        {activeTab === 'alerts' && <span className="threads-nav-active-lens" aria-hidden="true" />}
                        <span className="relative z-10 inline-flex items-center justify-center">
                            <Icons.Bell className={iconClass(activeTab === 'alerts')} fill={activeTab === 'alerts' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={activeTab === 'alerts' ? '2.2' : '2.0'} shapeRendering="geometricPrecision" />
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

                {/* Tab: Profile */}
                <button
                    type="button"
                    tabIndex={0}
                    onClick={() => { triggerTabPress('profile', true); playCyberSFX('menu'); onProfile(); }}
                    aria-label="Profile"
                    aria-current={isProfileActive ? 'page' : undefined}
                    className="threads-nav-btn flex items-center justify-center w-full min-w-0 group"
                >
                    <div className={navItemClass(isProfileActive, 'profile')}>
                        {isProfileActive && <span className="threads-nav-active-lens" aria-hidden="true" />}
                        <div className={`threads-nav-icon relative z-10 overflow-hidden bg-neutral-900 w-[28px] h-[28px] sm:w-[27px] sm:h-[27px] rounded-full ${isProfileActive ? 'ring-[2px] ring-[var(--app-text,#ffffff)] ring-offset-2 ring-offset-black/70' : 'ring-1 ring-white/40 opacity-95 group-hover:opacity-100'}`}>
                            {ProfileAvatar ? (
                                <ProfileAvatar user={user} className="w-full h-full object-cover" priority cacheKey={user?.updatedAt || user?._id} />
                            ) : (
                                <Icons.User className="w-full h-full p-1 text-white/80" />
                            )}
                        </div>
                    </div>
                </button>
            </div>
        </nav>
    );
});

BottomNavbar.displayName = 'BottomNavbar';

export default BottomNavbar;
