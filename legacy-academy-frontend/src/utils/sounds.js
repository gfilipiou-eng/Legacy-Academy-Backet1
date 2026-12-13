// Cross-platform Web Audio API Cyber Platform Sound Engine (Desktop + iOS Safari + Android Chrome + PWA)

let audioCtx = null;
let listenersAttached = false;
let lastSfxAt = 0;
const typeCooldowns = new Map();

if (typeof window !== 'undefined') {
    window.SOUND_ENABLED =
        localStorage.getItem('cyberSFX') !== 'false' &&
        localStorage.getItem('soundEnabled') !== 'false';
}

export const isCyberAudioEnabled = () => {
    if (typeof window === 'undefined') return false;
    if (localStorage.getItem('cyberSFX') === 'false') return false;
    if (localStorage.getItem('soundEnabled') === 'false') return false;
    return window.SOUND_ENABLED !== false;
};

export const setCyberAudioEnabled = (enabled) => {
    const val = Boolean(enabled);
    if (typeof window !== 'undefined') {
        window.SOUND_ENABLED = val;
        try {
            localStorage.setItem('cyberSFX', String(val));
            localStorage.setItem('soundEnabled', String(val));
        } catch {
            // Ignore storage quota errors
        }
    }
};

export const getLastSfxAt = () => lastSfxAt;

function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtx || audioCtx.state === 'closed') {
        audioCtx = new AudioCtx();
    }
    return audioCtx;
}

export const unlockAudio = () => {
    try {
        const ctx = ensureContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
    } catch {
        // Ignore browser audio restrictions
    }
};

if (typeof window !== 'undefined' && !listenersAttached) {
    listenersAttached = true;
    const gestureUnlock = () => unlockAudio();
    window.addEventListener('pointerdown', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('touchstart', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('touchend', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('mousedown', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('keydown', gestureUnlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') unlockAudio();
    });
}

function clampFreq(f) {
    return Math.max(24, Math.min(18000, f));
}

function playTone(ctx, {
    type = 'sine',
    startFreq,
    endFreq,
    delay = 0,
    duration = 0.06,
    peakGain = 0.05,
    filterFreq = null,
}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.015, duration);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    const f0 = clampFreq(startFreq);
    const f1 = clampFreq(endFreq ?? startFreq);
    osc.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
        osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.9);
    }

    const vol = Math.max(0.0005, peakGain);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.008, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    if (filterFreq) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(clampFreq(filterFreq), t0);
        osc.connect(filter);
        filter.connect(gain);
    } else {
        osc.connect(gain);
    }

    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
}

function playFilteredNoise(ctx, {
    duration = 0.08,
    filterType = 'bandpass',
    startFreq = 1800,
    endFreq = 600,
    peakGain = 0.035,
    delay = 0,
}) {
    const dur = Math.max(0.02, duration);
    const len = Math.max(64, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    }

    const t0 = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(clampFreq(startFreq), t0);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(endFreq), t0 + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.01);
}

function dispatchCyberPreset(ctx, type) {
    switch (type) {
        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            // Crisp futuristic HUD tab switch
            playTone(ctx, { type: 'sine', startFreq: 680, endFreq: 1020, duration: 0.042, peakGain: 0.055 });
            playTone(ctx, { type: 'triangle', startFreq: 1360, endFreq: 1780, duration: 0.028, peakGain: 0.018, delay: 0.006 });
            break;
        }

        case 'click':
        case 'tap':
        case 'pop':
        case 'cyber_click':
        case 'premium_tap':
        case 'soft_tap':
        case 'sweep': {
            // Sleek titanium glass micro-click
            playTone(ctx, { type: 'sine', startFreq: 960, endFreq: 420, duration: 0.028, peakGain: 0.042 });
            playTone(ctx, { type: 'sine', startFreq: 165, endFreq: 75, duration: 0.032, peakGain: 0.04 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            // Kinetic upward energy pulse + crystal shimmer
            playTone(ctx, { type: 'sine', startFreq: 480, endFreq: 980, duration: 0.095, peakGain: 0.07 });
            playTone(ctx, { type: 'sine', startFreq: 980, endFreq: 1460, duration: 0.11, peakGain: 0.04, delay: 0.035 });
            break;
        }

        case 'cyber_unlike': {
            // Smooth power-down release
            playTone(ctx, { type: 'sine', startFreq: 660, endFreq: 290, duration: 0.085, peakGain: 0.05 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            // Tactical muted down-pulse
            playTone(ctx, { type: 'triangle', startFreq: 290, endFreq: 115, duration: 0.085, peakGain: 0.06, filterFreq: 900 });
            playFilteredNoise(ctx, { duration: 0.04, filterType: 'bandpass', startFreq: 900, endFreq: 350, peakGain: 0.02 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            // Telemetry double relay chirp
            playTone(ctx, { type: 'sine', startFreq: 660, endFreq: 990, duration: 0.065, peakGain: 0.06 });
            playTone(ctx, { type: 'sine', startFreq: 880, endFreq: 1320, duration: 0.085, peakGain: 0.055, delay: 0.065 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            // Encrypted packet transmit ping
            playTone(ctx, { type: 'sine', startFreq: 760, endFreq: 1320, duration: 0.065, peakGain: 0.065 });
            playTone(ctx, { type: 'sine', startFreq: 1520, endFreq: 1960, duration: 0.075, peakGain: 0.025, delay: 0.03 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            // Smooth futuristic holographic slide in
            playFilteredNoise(ctx, { duration: 0.11, filterType: 'bandpass', startFreq: 650, endFreq: 2200, peakGain: 0.03 });
            playTone(ctx, { type: 'sine', startFreq: 380, endFreq: 740, duration: 0.11, peakGain: 0.045 });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            // Subtle close slide out
            playTone(ctx, { type: 'sine', startFreq: 560, endFreq: 260, duration: 0.085, peakGain: 0.042 });
            break;
        }

        case 'success':
        case 'cyber_success':
        case 'magic':
        case 'post': {
            // Clean futuristic 3-note cyber triad lock-in
            [587.33, 880, 1174.66].forEach((freq, i) => {
                playTone(ctx, {
                    type: 'sine',
                    startFreq: freq,
                    endFreq: freq * 1.03,
                    delay: i * 0.052,
                    duration: 0.14,
                    peakGain: 0.055,
                });
            });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            // Crystalline radar ping
            playTone(ctx, { type: 'sine', startFreq: 1174.66, endFreq: 1174.66, duration: 0.22, peakGain: 0.07 });
            playTone(ctx, { type: 'sine', startFreq: 1567.98, endFreq: 1567.98, delay: 0.08, duration: 0.28, peakGain: 0.065 });
            playTone(ctx, { type: 'sine', startFreq: 392, endFreq: 587.33, duration: 0.32, peakGain: 0.03, filterFreq: 1000 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            // Holographic vaporize sweep
            playTone(ctx, { type: 'sine', startFreq: 420, endFreq: 95, duration: 0.14, peakGain: 0.06 });
            playFilteredNoise(ctx, { duration: 0.09, filterType: 'highpass', startFreq: 1400, endFreq: 450, peakGain: 0.025 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            // Clean dual warning tone
            playTone(ctx, { type: 'triangle', startFreq: 240, endFreq: 180, duration: 0.09, peakGain: 0.06, filterFreq: 900 });
            playTone(ctx, { type: 'triangle', startFreq: 195, endFreq: 130, delay: 0.095, duration: 0.12, peakGain: 0.06, filterFreq: 800 });
            break;
        }

        case 'mic_start': {
            playTone(ctx, { type: 'sine', startFreq: 660, endFreq: 1180, duration: 0.08, peakGain: 0.055 });
            break;
        }

        case 'mic_stop': {
            playTone(ctx, { type: 'sine', startFreq: 980, endFreq: 480, duration: 0.08, peakGain: 0.055 });
            break;
        }

        case 'cyber_scroll': {
            playTone(ctx, { type: 'sine', startFreq: 1400, endFreq: 1900, duration: 0.02, peakGain: 0.015 });
            break;
        }

        case 'premium_logout': {
            playTone(ctx, { type: 'sine', startFreq: 520, endFreq: 120, duration: 0.24, peakGain: 0.065 });
            break;
        }

        default: {
            playTone(ctx, { type: 'sine', startFreq: 880, endFreq: 440, duration: 0.028, peakGain: 0.04 });
            break;
        }
    }
}

export const playSound = (type = 'click') => {
    try {
        if (!isCyberAudioEnabled()) return;

        const now = performance.now();
        const key = String(type || 'click');
        const prev = typeCooldowns.get(key) || 0;
        if (now - prev < 32) return;
        typeCooldowns.set(key, now);
        lastSfxAt = Date.now();

        const ctx = ensureContext();
        if (!ctx) return;

        if (ctx.state === 'suspended') {
            ctx.resume()
                .then(() => dispatchCyberPreset(ctx, key))
                .catch(() => {});
            return;
        }

        dispatchCyberPreset(ctx, key);
    } catch {
        // Never break UI interactions on audio errors
    }
};

export const playCyberSFX = playSound;

export const explodeEffect = () => {};
export const cyberDeleteEffect = () => {};
