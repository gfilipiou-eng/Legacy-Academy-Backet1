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
    onOpenBubbles,
}) => {
    const unreadCount = useMemo(
        () => (alerts || []).filter((n) => !n.read).length,
        [alerts]
    );
    const navRef = useRef(null);
    const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
    const [isScrollHidden, setIsScrollHidden] = useState(false);
    const [pressedTab, setPressedTab] = useState(null);
    const pressTimerRef = useRef(null);

    const triggerTabPress = (tabKey) => {
        setPressedTab(tabKey);
        if (pressTimerRef.current) clearTimeout(pressTimerRef.current);
        pressTimerRef.current = setTimeout(() => {
            setPressedTab((curr) => (curr === tabKey ? null : curr));
        }, 160);
    };

    useEffect(() => {
        return () => {
            if (pressTimerRef.current) clearTimeout(pressTimerRef.current);
        };
    }, []);

    // Always bring navbar smoothly back when switching tabs
    useEffect(() => {
        setIsScrollHidden(false);
    }, [activeTab]);

    // Smooth 60fps auto-hide on scroll down, reveal on scroll up (Threads / IG behavior)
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
                    setIsScrollHidden(false);
                } else if (delta > 12) {
                    setIsScrollHidden(true);
                } else if (delta < -8) {
                    setIsScrollHidden(false);
                }
                lastTop = currentTop;
            });
        };

        document.addEventListener('scroll', handleScroll, { capture: true, passive: true });
        return () => {
            document.removeEventListener('scroll', handleScroll, { capture: true });
        };
    }, []);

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
        const yDistance = Math.abs(touchStartY.current - touchEndY.current);
        if (yDistance > 30) return;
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

    // Mobile scroll-lock & keyboard visibility tracking to prevent navbar from floating or leaving black gaps
    useEffect(() => {
        const resetWindowScroll = () => {
            if (window.scrollY !== 0 || document.documentElement.scrollTop !== 0 || document.body.scrollTop !== 0) {
                window.scrollTo(0, 0);
                document.documentElement.scrollTop = 0;
                document.body.scrollTop = 0;
            }
        };

        // Only hide the bar when the visual viewport has actually shrunk (a real
        // software keyboard). Hiding it speculatively on focus was fragile: an input
        // that is unmounted while focused (closing the comments sheet, search, etc.)
        // never fires focusout, so the bar stayed hidden forever and left a black
        // band + "cut" feed under it on mobile.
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
        if (el) {
            const blockWheel = (e) => e.preventDefault();
            el.addEventListener('wheel', blockWheel, { passive: false });
        }

        return () => {
            recheckTimers.forEach(clearTimeout);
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

    const navItemBaseClass = 'threads-nav-item relative h-[44px] sm:h-[44px] w-full max-w-[74px] sm:max-w-[68px] flex items-center justify-center rounded-2xl select-none cursor-pointer touch-manipulation bg-transparent';
    const navItemClass = (isActive, tabKey) => `${navItemBaseClass} ${isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-secondary,#777777)] sm:hover:text-[var(--app-text,#ffffff)]'} ${pressedTab === tabKey ? 'is-nav-pressed' : ''}`;
    const iconClass = (isActive) => `threads-nav-icon relative z-10 w-[27px] h-[27px] sm:w-[24px] sm:h-[24px] ${isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-secondary,#777777)] sm:group-hover:text-[var(--app-text,#ffffff)]'}`;
    const isHidden = isKeyboardVisible || isScrollHidden;

    return (
        <nav 
            ref={navRef}
            className={`lg:hidden fixed bottom-0 left-0 right-0 z-[100] pointer-events-none px-0 sm:px-4 pb-0 sm:pb-0.5 transition-[transform,opacity] duration-[240ms] ease-out will-change-transform ${
                isHidden ? 'translate-y-[115%] scale-[0.95] opacity-0' : 'translate-y-0 scale-100 opacity-100'
            }`}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            aria-label="Bottom Navigation"
        >
            <div className="bottom-nav-glass threads-bottom-bar w-full sm:max-w-[500px] sm:mx-auto rounded-none sm:rounded-[20px] pointer-events-auto px-3 sm:px-4 pt-0 pb-[max(2px,calc(env(safe-area-inset-bottom,0px)*0.35))] sm:py-1 flex items-center justify-between relative gap-1">
                
                {/* Tab: Home */}
                <button
                    type="button"
                    onClick={() => { triggerTabPress('home'); playCyberSFX('menu'); onTabChange('home'); }}
                    aria-label="Home"
                    className="threads-nav-btn flex items-center justify-center flex-1 min-w-0 group"
                >
                    <div className={navItemClass(activeTab === 'home', 'home')}>
                        <Icons.Home className={iconClass(activeTab === 'home')} fill={activeTab === 'home' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={activeTab === 'home' ? '2.1' : '1.9'} shapeRendering="geometricPrecision" />
                    </div>
                </button>

                {/* Tab: Search */}
                <button
                    type="button"
                    onClick={() => { triggerTabPress('search'); playCyberSFX('menu'); onTabChange('search'); }}
                    aria-label="Search"
                    className="threads-nav-btn flex items-center justify-center flex-1 min-w-0 group"
                >
                    <div className={navItemClass(activeTab === 'search', 'search')}>
                        <Icons.Search className={iconClass(activeTab === 'search')} fill="none" stroke="currentColor" strokeWidth={activeTab === 'search' ? '2.6' : '1.9'} shapeRendering="geometricPrecision" />
                    </div>
                </button>

                {/* Tab: Create — Threads rounded squircle pill */}
                <button
                    type="button"
                    onClick={() => { triggerTabPress('create'); playCyberSFX('cyber_open'); onCreate(); }}
                    aria-label="Create post"
                    className="threads-nav-btn flex items-center justify-center relative z-20 flex-1 min-w-0 group cursor-pointer"
                >
                    <div className={`threads-create-pill w-[54px] h-[38px] sm:w-[50px] sm:h-[34px] flex items-center justify-center rounded-[12px] sm:rounded-[11px] ${pressedTab === 'create' ? 'is-nav-pressed' : ''}`}>
                        <Icons.Plus className="threads-nav-icon w-[24px] h-[24px] sm:w-[21px] sm:h-[21px] stroke-[2.4]" stroke="currentColor" shapeRendering="geometricPrecision" />
                    </div>
                </button>

                {/* Tab: Alerts */}
                <button
                    type="button"
                    onClick={() => { triggerTabPress('alerts'); playCyberSFX('menu'); onTabChange('alerts'); }}
                    aria-label="Alerts"
                    className="threads-nav-btn flex items-center justify-center relative flex-1 min-w-0 group"
                >
                    <div className={navItemClass(activeTab === 'alerts', 'alerts')}>
                        <Icons.Bell className={iconClass(activeTab === 'alerts')} fill={activeTab === 'alerts' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={activeTab === 'alerts' ? '2.1' : '1.9'} shapeRendering="geometricPrecision" />
                        {unreadCount > 0 && (
                            <div className="absolute top-[4px] right-[18%] sm:right-[22%] min-w-[16px] h-[16px] px-1 bg-[#FF3040] rounded-full flex items-center justify-center border-[1.5px] border-[var(--app-bg,#000000)] z-20">
                                <span className="text-[9px] font-bold text-white leading-none tabular-nums">
                                    {unreadCount > 9 ? '9+' : unreadCount}
                                </span>
                            </div>
                        )}
                    </div>
                </button>

                {/* Tab: Profile */}
                <button
                    type="button"
                    onClick={() => { triggerTabPress('profile'); playCyberSFX('menu'); onProfile(); }}
                    aria-label="Profile"
                    className="threads-nav-btn flex items-center justify-center flex-1 min-w-0 group"
                >
                    <div className={navItemClass(isProfileActive, 'profile')}>
                        <div className={`threads-nav-icon relative z-10 overflow-hidden bg-neutral-900 w-[31px] h-[31px] sm:w-[28px] sm:h-[28px] rounded-full ${isProfileActive ? 'ring-[2px] ring-[var(--app-text,#ffffff)] ring-offset-2 ring-offset-[var(--app-bg,#000000)]' : 'border border-white/15 opacity-85 group-hover:opacity-100'}`}>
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
