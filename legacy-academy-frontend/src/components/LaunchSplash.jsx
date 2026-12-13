import React, { useEffect, useRef, useState } from 'react';
import { playCyberSFX, unlockAudio } from '../utils/sounds';

/**
 * Threads-inspired pure-black PWA / cold-launch splash screen
 * animating the official Legacy logo with a crisp vector sweep (no glow, no pink).
 */
const LaunchSplash = ({ logoSrc = '/logo.png?v=20261213b', enabled = true }) => {
    const [phase, setPhase] = useState(enabled ? 'enter' : 'done');
    const [playCount, setPlayCount] = useState(0);
    const hiddenAtRef = useRef(0);

    useEffect(() => {
        if (!enabled) {
            setPhase('done');
            return undefined;
        }

        setPhase('enter');
        const exitTimer = setTimeout(() => {
            setPhase('exit');
        }, 1250);

        const doneTimer = setTimeout(() => {
            setPhase('done');
        }, 1580);

        return () => {
            clearTimeout(exitTimer);
            clearTimeout(doneTimer);
        };
    }, [enabled, playCount]);

    // Replay cleanly when returning to an installed Home Screen PWA after 10+ seconds away
    useEffect(() => {
        if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') return undefined;

        const isStandalonePWA = () => {
            try {
                return Boolean(
                    window.matchMedia?.('(display-mode: standalone)')?.matches ||
                    window.navigator?.standalone === true
                );
            } catch {
                return false;
            }
        };

        const handleVisibility = () => {
            if (!isStandalonePWA()) return;
            if (document.visibilityState === 'hidden') {
                hiddenAtRef.current = Date.now();
            } else if (document.visibilityState === 'visible' && hiddenAtRef.current > 0) {
                const elapsed = Date.now() - hiddenAtRef.current;
                hiddenAtRef.current = 0;
                if (elapsed > 10000) {
                    setPlayCount((c) => c + 1);
                }
            }
        };

        document.addEventListener('visibilitychange', handleVisibility);
        return () => document.removeEventListener('visibilitychange', handleVisibility);
    }, [enabled]);

    if (phase === 'done') return null;

    const handleDismiss = () => {
        unlockAudio();
        playCyberSFX('logo_intro');
        if (phase === 'enter') {
            setPhase('exit');
            setTimeout(() => setPhase('done'), 260);
        }
    };

    return (
        <div
            key={playCount}
            onClick={handleDismiss}
            aria-hidden="true"
            style={{
                WebkitTapHighlightColor: 'transparent',
                touchAction: 'manipulation',
            }}
            className={`fixed inset-0 z-[999999] bg-[#000000] flex flex-col items-center justify-center select-none overflow-hidden transition-all duration-300 ease-out ${
                phase === 'exit' ? 'opacity-0 scale-[1.04] pointer-events-none' : 'opacity-100 scale-100'
            }`}
        >
            {/* Centerpiece: Threads-style SVG orbit stroke + spring Legacy mark reveal */}
            <div className="relative flex flex-col items-center justify-center">
                <div className="relative flex items-center justify-center w-[236px] h-[160px] sm:w-[264px] sm:h-[176px]">
                    {/* Kinetic Threads-style vector draw ring */}
                    <svg
                        viewBox="0 0 180 180"
                        fill="none"
                        className="absolute w-[156px] h-[156px] sm:w-[172px] sm:h-[172px] legacy-splash-orbit pointer-events-none"
                    >
                        <path
                            d="M 90 16 C 132 16, 164 48, 164 90 C 164 132, 132 164, 90 164 C 48 164, 16 132, 16 90 C 16 55, 40 26, 74 18"
                            stroke="#ff2400"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeDasharray="380"
                            strokeDashoffset="0"
                        />
                        <path
                            d="M 142 46 C 154 62, 160 76, 159 95"
                            stroke="#ffffff"
                            strokeOpacity="0.65"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                        />
                    </svg>

                    {/* Official horizontal Legacy logo wordmark */}
                    <div className="relative z-10 h-[56px] sm:h-[64px] w-[190px] sm:w-[220px] overflow-hidden flex items-center justify-center legacy-splash-logo">
                        <img
                            src={logoSrc}
                            alt="Legacy"
                            className="h-[190px] sm:h-[220px] w-[190px] sm:w-[220px] max-w-none object-contain"
                            decoding="sync"
                            loading="eager"
                            fetchPriority="high"
                        />
                    </div>
                </div>

                {/* Crisp horizontal kinetic sweep hairline */}
                <div className="mt-1 h-[2px] w-20 rounded-full bg-gradient-to-r from-transparent via-red-600 to-transparent legacy-splash-line" />
            </div>

            {/* Bottom signature attribution (Threads-style placement) */}
            <div className="absolute bottom-[max(32px,calc(env(safe-area-inset-bottom,0px)+26px))] inset-x-0 flex flex-col items-center gap-1 legacy-splash-footer pointer-events-none">
                <span className="text-[11px] font-medium tracking-[0.2em] text-white/35">
                    from
                </span>
                <span
                    className="menu-graffiti-text text-[22px] tracking-[0.02em] leading-none text-white/90"
                    style={{ fontFamily: "'Sedgwick Ave Display', 'Caveat', 'Marck Script', cursive" }}
                >
                    Legacy<span className="text-red-600">.</span>
                </span>
            </div>
        </div>
    );
};

export default LaunchSplash;
