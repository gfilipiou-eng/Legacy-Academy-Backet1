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

        const checkKeyboard = () => {
            resetWindowScroll();
            if (!window.visualViewport) {
                setIsKeyboardVisible(false);
                return;
            }
            const isKb = (window.innerHeight - window.visualViewport.height) > 130;
            setIsKeyboardVisible(isKb);
        };

        let recheckTimers = [];
        const scheduleCheck = () => {
            recheckTimers.forEach(clearTimeout);
            recheckTimers = [0, 120, 320, 640].map((delay) => setTimeout(checkKeyboard, delay));
        };

        const handleFocusIn = (e) => {
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) {
                scheduleCheck();
            }
        };

        const handleFocusOut = () => {
            scheduleCheck();
        };

        window.addEventListener('scroll', resetWindowScroll, { passive: true });
        window.addEventListener('focusin', handleFocusIn, { passive: true });
        window.addEventListener('focusout', handleFocusOut, { passive: true });
        window.addEventListener('resize', checkKeyboard, { passive: true });
        window.addEventListener('orientationchange', resetWindowScroll, { passive: true });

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
            window.removeEventListener('focusin', handleFocusIn);
            window.removeEventListener('focusout', handleFocusOut);
            window.removeEventListener('resize', checkKeyboard);
            window.removeEventListener('orientationchange', resetWindowScroll);
            if (window.visualViewport) {
                window.visualViewport.removeEventListener('resize', checkKeyboard);
                window.visualViewport.removeEventListener('scroll', resetWindowScroll);
            }
        };
    }, []);

    const navItemBaseClass = 'threads-nav-item relative h-[44px] w-full max-w-[72px] sm:max-w-[68px] flex items-center justify-center rounded-2xl select-none cursor-pointer touch-manipulation bg-transparent';
    const navItemClass = (isActive, tabKey) => `${navItemBaseClass} ${isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-secondary,#777777)] sm:hover:text-[var(--app-text,#ffffff)]'} ${pressedTab === tabKey ? 'is-nav-pressed' : ''}`;
    const iconClass = (isActive) => `threads-nav-icon relative z-10 w-[25px] h-[25px] sm:w-[23px] sm:h-[23px] ${isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-secondary,#777777)] sm:group-hover:text-[var(--app-text,#ffffff)]'}`;

    const renderActivePillIcon = () => {
        if (isProfileActive) {
            return (
                <div className="w-[26px] h-[26px] rounded-full overflow-hidden border border-white/25 bg-neutral-900 shrink-0">
                    {ProfileAvatar ? (
                        <ProfileAvatar user={user} className="w-full h-full object-cover" priority cacheKey={user?.updatedAt || user?._id} />
                    ) : (
                        <Icons.User className="w-full h-full p-0.5 text-[var(--app-text,#ffffff)]" />
                    )}
                </div>
            );
        }
        if (activeTab === 'search') return <Icons.Search className="w-[21px] h-[21px] text-[var(--app-text,#ffffff)] shrink-0" strokeWidth={2.2} />;
        if (activeTab === 'alerts') return <Icons.Bell className="w-[21px] h-[21px] text-[var(--app-text,#ffffff)] shrink-0" fill="currentColor" stroke="currentColor" strokeWidth={1.9} />;
        return <Icons.Home className="w-[21px] h-[21px] text-[var(--app-text,#ffffff)] shrink-0" fill="currentColor" stroke="currentColor" strokeWidth={1.9} />;
    };

    return (
        <nav
            ref={navRef}
            className={`lg:hidden fixed bottom-0 left-0 right-0 z-[100] pointer-events-none flex justify-center transition-[transform,opacity] duration-[220ms] ease-out ${
                isKeyboardVisible ? 'translate-y-full opacity-0' : 'translate-y-0 opacity-100'
            }`}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            aria-label="Bottom Navigation"
        >
            {/* FULL EXPANDED BAR — uniform scale (zero icon distortion) */}
            <div
                aria-hidden={isCollapsed}
                className={`bottom-nav-glass threads-bottom-bar w-full sm:max-w-[500px] sm:mx-auto rounded-none sm:rounded-[20px] px-2 sm:px-4 pt-0 pb-[max(2px,calc(env(safe-area-inset-bottom,0px)*0.35))] sm:py-1 grid grid-cols-5 items-center relative origin-bottom transition-[transform,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                    isCollapsed
                        ? 'pointer-events-none opacity-0 scale-[0.92] translate-y-[12px]'
                        : 'pointer-events-auto opacity-100 scale-100 translate-y-0'
                }`}
            >
                {/* Tab: Home */}
                <button
                    type="button"
                    tabIndex={isCollapsed ? -1 : 0}
                    onClick={() => { triggerTabPress('home', true); playCyberSFX('menu'); onTabChange('home'); }}
                    aria-label="Home"
                    className="threads-nav-btn flex items-center justify-center w-full min-w-0 group"
                >
                    <div className={navItemClass(activeTab === 'home', 'home')}>
                        <Icons.Home className={iconClass(activeTab === 'home')} fill={activeTab === 'home' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={activeTab === 'home' ? '2.1' : '1.9'} shapeRendering="geometricPrecision" />
                    </div>
                </button>

                {/* Tab: Search */}
                <button
                    type="button"
                    tabIndex={isCollapsed ? -1 : 0}
                    onClick={() => { triggerTabPress('search', true); playCyberSFX('menu'); onTabChange('search'); }}
                    aria-label="Search"
                    className="threads-nav-btn flex items-center justify-center w-full min-w-0 group"
                >
                    <div className={navItemClass(activeTab === 'search', 'search')}>
                        <Icons.Search className={iconClass(activeTab === 'search')} fill="none" stroke="currentColor" strokeWidth={activeTab === 'search' ? '2.5' : '1.9'} shapeRendering="geometricPrecision" />
                    </div>
                </button>

                {/* Tab: Create — Threads rounded squircle pill */}
                <button
                    type="button"
                    tabIndex={isCollapsed ? -1 : 0}
                    onClick={() => { triggerTabPress('create', false); playCyberSFX('cyber_open'); onCreate(); }}
                    aria-label="Create post"
                    className="threads-nav-btn flex items-center justify-center relative z-20 w-full min-w-0 group cursor-pointer"
                >
                    <div className={`threads-create-pill w-[48px] h-[36px] sm:w-[48px] sm:h-[34px] flex items-center justify-center rounded-[12px] ${pressedTab === 'create' ? 'is-nav-pressed' : ''}`}>
                        <Icons.Plus className="threads-nav-icon w-[22px] h-[22px] sm:w-[20px] sm:h-[20px] stroke-[2.3]" stroke="currentColor" shapeRendering="geometricPrecision" />
                    </div>
                </button>

                {/* Tab: Alerts */}
                <button
                    type="button"
                    tabIndex={isCollapsed ? -1 : 0}
                    onClick={() => { triggerTabPress('alerts', true); playCyberSFX('menu'); onTabChange('alerts'); }}
                    aria-label="Alerts"
                    className="threads-nav-btn flex items-center justify-center relative w-full min-w-0 group"
                >
                    <div className={navItemClass(activeTab === 'alerts', 'alerts')}>
                        <span className="relative inline-flex items-center justify-center">
                            <Icons.Bell className={iconClass(activeTab === 'alerts')} fill={activeTab === 'alerts' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={activeTab === 'alerts' ? '2.1' : '1.9'} shapeRendering="geometricPrecision" />
                            {unreadCount > 0 && (
                                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 bg-[#FF3040] rounded-full flex items-center justify-center border-[1.5px] border-[var(--app-bg,#000000)] z-20">
                                    <span className="text-[9px] font-bold text-white leading-none tabular-nums">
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
                    tabIndex={isCollapsed ? -1 : 0}
                    onClick={() => { triggerTabPress('profile', true); playCyberSFX('menu'); onProfile(); }}
                    aria-label="Profile"
                    className="threads-nav-btn flex items-center justify-center w-full min-w-0 group"
                >
                    <div className={navItemClass(isProfileActive, 'profile')}>
                        <div className={`threads-nav-icon relative z-10 overflow-hidden bg-neutral-900 w-[28px] h-[28px] sm:w-[27px] sm:h-[27px] rounded-full ${isProfileActive ? 'ring-[2px] ring-[var(--app-text,#ffffff)] ring-offset-2 ring-offset-[var(--app-bg,#000000)]' : 'border border-white/15 opacity-85 group-hover:opacity-100'}`}>
                            {ProfileAvatar ? (
                                <ProfileAvatar user={user} className="w-full h-full object-cover" priority cacheKey={user?.updatedAt || user?._id} />
                            ) : (
                                <Icons.User className="w-full h-full p-1 text-white/80" />
                            )}
                        </div>
                    </div>
                </button>
            </div>

            {/* COLLAPSED BALANCED CIRCULAR FLOATING PILL — perfectly centered icon */}
            <button
                type="button"
                aria-label="Expand Navigation"
                aria-hidden={!isCollapsed}
                tabIndex={isCollapsed ? 0 : -1}
                onClick={handleExpandFromPill}
                style={{ bottom: 'max(8px, calc(env(safe-area-inset-bottom, 0px) * 0.45))' }}
                className={`threads-collapsed-pill absolute left-1/2 -translate-x-1/2 w-[48px] h-[48px] rounded-full flex items-center justify-center cursor-pointer touch-manipulation select-none will-change-transform transition-[transform,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isCollapsed
                        ? 'pointer-events-auto opacity-100 scale-100 translate-y-0'
                        : 'pointer-events-none opacity-0 scale-[0.78] translate-y-[10px]'
                }`}
            >
                {renderActivePillIcon()}
                {unreadCount > 0 && (
                    <span className="absolute top-[1px] right-[1px] min-w-[16px] h-[16px] px-1 rounded-full bg-[#FF3040] border-[1.5px] border-[#0e0e11] flex items-center justify-center">
                        <span className="text-[8.5px] font-bold text-white leading-none tabular-nums">
                            {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                    </span>
                )}
            </button>
        </nav>
    );
});

BottomNavbar.displayName = 'BottomNavbar';

export default BottomNavbar;
