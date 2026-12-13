import React, { useEffect, useRef, useState } from 'react';
import { playCyberSFX, unlockAudio } from '../utils/sounds';

/**
 * Threads-style pure-black Home Screen / launch splash showing ONLY the official Legacy logo
 * with a clean spring reveal (zero spinners, zero loading bars, zero glow).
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
        }, 820);

        const doneTimer = setTimeout(() => {
            setPhase('done');
        }, 1100);

        return () => {
            clearTimeout(exitTimer);
            clearTimeout(doneTimer);
        };
    }, [enabled, playCount]);

    // Replay cleanly when returning to an installed Home Screen PWA after backgrounding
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
            setTimeout(() => setPhase('done'), 220);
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
            className={`fixed inset-0 z-[999999] bg-[#000000] flex items-center justify-center select-none overflow-hidden transition-all duration-300 ease-out ${
                phase === 'exit' ? 'opacity-0 scale-[1.05] pointer-events-none' : 'opacity-100 scale-100'
            }`}
        >
            {/* Official Legacy Logo only — clean Threads-style native scale & reveal */}
            <div className="relative h-[68px] sm:h-[78px] w-[224px] sm:w-[258px] overflow-hidden flex items-center justify-center legacy-splash-logo pointer-events-none">
                <img
                    src={logoSrc}
                    alt="Legacy"
                    className="h-[224px] sm:h-[258px] w-[224px] sm:w-[258px] max-w-none object-contain"
                    decoding="sync"
                    loading="eager"
                    fetchPriority="high"
                />
            </div>
        </div>
    );
};

export default LaunchSplash;
