// Calm Zen Water-Droplet Web Audio Engine (Desktop + iOS Safari + Android Chrome + PWA)
// Pure silky sine droplets with gentle pool ambience — relaxing, soft, zero harsh clicks or double-hits.

let audioCtx = null;
let audioGraph = null;
let listenersAttached = false;
let globalTapInstalled = false;
let lastSfxAt = 0;
let iosUnlocked = false;
let isRecordingSession = false;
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
        audioGraph = null;
        iosUnlocked = false;
    }
    return audioCtx;
}

// Soft warm pool impulse response for smooth calming water reflections
function createWaterPoolIR(ctx, durationSec = 0.22) {
    const length = Math.max(512, Math.floor(ctx.sampleRate * durationSec));
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    const L = ir.getChannelData(0);
    const R = ir.getChannelData(1);

    const ripples = [
        { t: 0.011, l: 0.34, r: 0.14 },
        { t: 0.025, l: 0.16, r: 0.30 },
        { t: 0.046, l: 0.20, r: 0.14 },
        { t: 0.075, l: 0.10, r: 0.17 },
        { t: 0.115, l: 0.08, r: 0.07 },
    ];
    ripples.forEach(({ t, l, r }) => {
        const idx = Math.min(length - 1, Math.floor(t * ctx.sampleRate));
        L[idx] += l;
        R[idx] += r;
    });

    let lpL = 0;
    let lpR = 0;
    for (let i = 0; i < length; i++) {
        const progress = i / length;
        const env = Math.pow(1 - progress, 3.0) * 0.10;
        const nL = (Math.random() * 2 - 1) * env;
        const nR = (Math.random() * 2 - 1) * env;
        lpL = lpL * 0.88 + nL * 0.12;
        lpR = lpR * 0.88 + nR * 0.12;
        L[i] += lpL;
        R[i] += lpR;
    }

    return ir;
}

function getAudioGraph(ctx) {
    if (audioGraph && audioGraph.context === ctx) return audioGraph;

    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.76, ctx.currentTime);

    const wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.32, ctx.currentTime);

    const convolver = ctx.createConvolver();
    convolver.buffer = createWaterPoolIR(ctx, 0.22);

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.setValueAtTime(2800, ctx.currentTime);

    const subGuard = ctx.createBiquadFilter();
    subGuard.type = 'highpass';
    subGuard.frequency.setValueAtTime(90, ctx.currentTime);

    const warmthCeiling = ctx.createBiquadFilter();
    warmthCeiling.type = 'lowpass';
    warmthCeiling.frequency.setValueAtTime(4200, ctx.currentTime);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-16, ctx.currentTime);
    comp.knee.setValueAtTime(24, ctx.currentTime);
    comp.ratio.setValueAtTime(2.0, ctx.currentTime);
    comp.attack.setValueAtTime(0.005, ctx.currentTime);
    comp.release.setValueAtTime(0.14, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.84, ctx.currentTime);

    dryBus.connect(subGuard);
    wetBus.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(subGuard);

    subGuard.connect(warmthCeiling);
    warmthCeiling.connect(comp);
    comp.connect(masterGain);
    masterGain.connect(ctx.destination);

    audioGraph = { context: ctx, dryBus, wetBus };
    return audioGraph;
}

function routeToSpatialBus(ctx, sourceNode, { pan = 0, wetSend = 0.34, t0 = ctx.currentTime }) {
    const graph = getAudioGraph(ctx);
    const clampedPan = Math.max(-0.65, Math.min(0.65, pan));

    let outNode = sourceNode;
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(clampedPan) > 0.005) {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(clampedPan, t0);
        sourceNode.connect(panner);
        outNode = panner;
    }

    outNode.connect(graph.dryBus);

    if (wetSend > 0.005) {
        const sendGain = ctx.createGain();
        sendGain.gain.setValueAtTime(Math.min(0.85, wetSend), t0);
        outNode.connect(sendGain);
        sendGain.connect(graph.wetBus);
    }
}

export const setAudioSessionForRecording = (active) => {
    isRecordingSession = Boolean(active);
    try {
        if (typeof navigator !== 'undefined' && navigator.audioSession) {
            navigator.audioSession.type = isRecordingSession ? 'play-and-record' : 'ambient';
        }
    } catch {
        // Ignore unsupported audioSession overrides
    }
};

export const unlockAudio = () => {
    try {
        if (!isRecordingSession && typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'ambient') {
            try {
                navigator.audioSession.type = 'ambient';
            } catch {
                // Ignore unsupported audioSession overrides
            }
        }
        const ctx = ensureContext();
        if (!ctx) return;
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            ctx.resume().catch(() => {});
        }
        if (!iosUnlocked) {
            const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            src.start(0);
            if (ctx.state === 'running') {
                iosUnlocked = true;
            }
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
    const resetAndResume = () => {
        if (document.visibilityState === 'visible') {
            iosUnlocked = false;
            unlockAudio();
        }
    };
    document.addEventListener('visibilitychange', resetAndResume);
    window.addEventListener('pageshow', () => {
        iosUnlocked = false;
        unlockAudio();
    });
    window.addEventListener('focus', () => {
        iosUnlocked = false;
        unlockAudio();
    });
}

function clampFreq(f) {
    return Math.max(40, Math.min(8000, f));
}

function jitter(val, pct = 0.025) {
    return val * (1 + (Math.random() * 2 - 1) * pct);
}

// Pure calming water droplet (single smooth sine bubble-rise glide, soft rounded attack, zero noise snap)
function playWaterDrop(ctx, {
    startFreq = 420,
    endFreq = 720,
    delay = 0,
    duration = 0.072,
    peakGain = 0.088,
    attack = 0.005,
    pan = 0,
    wetSend = 0.34,
} = {}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.025, duration);
    const f0 = clampFreq(jitter(startFreq, 0.024));
    const f1 = clampFreq(jitter(endFreq, 0.024));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.78);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(0.6, t0);
    filter.frequency.setValueAtTime(Math.min(3400, Math.max(f0, f1) * 2.4), t0);

    const atk = Math.min(attack, dur * 0.25);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(filter);
    filter.connect(gain);
    routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });

    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
}

// Warm mellow water-bell tone (pure sine + faint airy harmonic, super gentle)
function playCalmTone(ctx, {
    freq,
    endFreq = null,
    delay = 0,
    duration = 0.19,
    peakGain = 0.056,
    attack = 0.008,
    harmonicMix = 0.14,
    pan = 0,
    wetSend = 0.48,
}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.04, duration);
    const f0 = clampFreq(freq);
    const f1 = clampFreq(endFreq ?? freq);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
        osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.9);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + Math.min(attack, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);

    if (harmonicMix > 0.01) {
        const hOsc = ctx.createOscillator();
        const hGain = ctx.createGain();
        hOsc.type = 'sine';
        hOsc.frequency.setValueAtTime(clampFreq(f0 * 2), t0);
        hGain.gain.setValueAtTime(0.0001, t0);
        hGain.gain.linearRampToValueAtTime(peakGain * harmonicMix, t0 + Math.min(attack, dur * 0.25));
        hGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.55);
        hOsc.connect(hGain);
        routeToSpatialBus(ctx, hGain, { pan: pan * 0.7, wetSend: Math.min(0.7, wetSend + 0.12), t0 });
        hOsc.start(t0);
        hOsc.stop(t0 + dur * 0.6 + 0.03);
    }
}

// Hushed velvety ocean-mist breath for opening/closing sheets
function playWaterMist(ctx, {
    duration = 0.13,
    startFreq = 420,
    endFreq = 1050,
    peakGain = 0.015,
    delay = 0,
    pan = 0,
}) {
    const dur = Math.max(0.03, duration);
    const len = Math.max(128, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
        const win = Math.sin((i / len) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * win * win;
    }

    const t0 = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(0.65, t0);
    filter.frequency.setValueAtTime(clampFreq(startFreq), t0);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(endFreq), t0 + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + dur * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    routeToSpatialBus(ctx, gain, { pan, wetSend: 0.45, t0 });
    src.start(t0);
    src.stop(t0 + dur + 0.03);
}

function dispatchWaterPreset(ctx, type) {
    switch (type) {
        case 'click':
        case 'tap':
        case 'pop':
        case 'cyber_click':
        case 'soft_tap': {
            // Single gentle raindrop tap (pure sine rise, soft attack, zero double-hit)
            playWaterDrop(ctx, {
                startFreq: 420,
                endFreq: 700,
                duration: 0.068,
                peakGain: 0.088,
                attack: 0.005,
                wetSend: 0.32,
            });
            break;
        }

        case 'premium_tap': {
            playWaterDrop(ctx, {
                startFreq: 490,
                endFreq: 840,
                duration: 0.078,
                peakGain: 0.092,
                attack: 0.005,
                wetSend: 0.38,
            });
            break;
        }

        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            // Single serene water-ripple touch (zero second hit)
            playWaterDrop(ctx, {
                startFreq: 390,
                endFreq: 660,
                duration: 0.074,
                peakGain: 0.085,
                attack: 0.006,
                wetSend: 0.36,
            });
            break;
        }

        case 'cyber_toggle_on': {
            playWaterDrop(ctx, { startFreq: 360, endFreq: 560, duration: 0.07, peakGain: 0.07, pan: -0.1 });
            playWaterDrop(ctx, { startFreq: 520, endFreq: 820, delay: 0.048, duration: 0.09, peakGain: 0.076, pan: 0.1, wetSend: 0.44 });
            break;
        }

        case 'cyber_toggle_off': {
            playWaterDrop(ctx, { startFreq: 620, endFreq: 410, duration: 0.075, peakGain: 0.064, pan: 0.08 });
            playWaterDrop(ctx, { startFreq: 420, endFreq: 280, delay: 0.046, duration: 0.088, peakGain: 0.058, pan: -0.08, wetSend: 0.36 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            // Peaceful warm C-major water-chime ripple
            playWaterDrop(ctx, { startFreq: 392, endFreq: 620, duration: 0.085, peakGain: 0.072, pan: -0.14, wetSend: 0.42 });
            playCalmTone(ctx, { freq: 523.25, delay: 0.015, duration: 0.22, peakGain: 0.048, pan: -0.12, wetSend: 0.52 });
            playCalmTone(ctx, { freq: 783.99, delay: 0.058, duration: 0.28, peakGain: 0.044, pan: 0.16, wetSend: 0.58 });
            break;
        }

        case 'cyber_unlike': {
            playWaterDrop(ctx, { startFreq: 540, endFreq: 340, duration: 0.082, peakGain: 0.06, wetSend: 0.34 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            playWaterDrop(ctx, { startFreq: 340, endFreq: 195, duration: 0.105, peakGain: 0.072, wetSend: 0.32 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            // Soft twin pebble splash across stereo field
            playWaterDrop(ctx, { startFreq: 440, endFreq: 690, duration: 0.075, peakGain: 0.068, pan: -0.22, wetSend: 0.42 });
            playWaterDrop(ctx, { startFreq: 587.33, endFreq: 920, delay: 0.068, duration: 0.1, peakGain: 0.07, pan: 0.22, wetSend: 0.50 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            playWaterMist(ctx, { duration: 0.085, startFreq: 420, endFreq: 1200, peakGain: 0.012 });
            playWaterDrop(ctx, { startFreq: 460, endFreq: 760, duration: 0.08, peakGain: 0.074, pan: -0.1, wetSend: 0.44 });
            playCalmTone(ctx, { freq: 783.99, delay: 0.045, duration: 0.18, peakGain: 0.04, pan: 0.12, wetSend: 0.5 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            playWaterMist(ctx, { duration: 0.115, startFreq: 380, endFreq: 1120, peakGain: 0.014, pan: -0.12 });
            playWaterDrop(ctx, { startFreq: 400, endFreq: 650, delay: 0.012, duration: 0.085, peakGain: 0.062, pan: 0.1, wetSend: 0.44 });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            playWaterMist(ctx, { duration: 0.095, startFreq: 980, endFreq: 360, peakGain: 0.012, pan: 0.1 });
            playWaterDrop(ctx, { startFreq: 560, endFreq: 350, delay: 0.01, duration: 0.082, peakGain: 0.056, pan: -0.08, wetSend: 0.36 });
            break;
        }

        case 'logo_intro':
        case 'splash': {
            // Peaceful floating water-harp launch chord (C4 - G4 - D5 - E5)
            [261.63, 392.0, 587.33, 659.25].forEach((freq, i) => {
                playCalmTone(ctx, {
                    freq,
                    delay: 0.04 + i * 0.075,
                    duration: 0.46,
                    peakGain: 0.042,
                    attack: 0.022,
                    harmonicMix: 0.16,
                    pan: (i - 1.5) * 0.2,
                    wetSend: 0.62,
                });
            });
            break;
        }

        case 'success':
        case 'cyber_success':
        case 'magic':
        case 'post': {
            [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
                playWaterDrop(ctx, {
                    startFreq: freq * 0.82,
                    endFreq: freq,
                    delay: i * 0.058,
                    duration: 0.125,
                    peakGain: 0.058,
                    attack: 0.008,
                    pan: (i - 1.5) * 0.18,
                    wetSend: 0.54,
                });
            });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            // Soothing crystal raindrop duo (A5 -> E6)
            playCalmTone(ctx, { freq: 880, duration: 0.28, peakGain: 0.05, attack: 0.008, pan: -0.16, wetSend: 0.58 });
            playCalmTone(ctx, { freq: 1318.51, delay: 0.1, duration: 0.36, peakGain: 0.046, attack: 0.008, pan: 0.16, wetSend: 0.64 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            playWaterDrop(ctx, { startFreq: 380, endFreq: 175, duration: 0.12, peakGain: 0.072, wetSend: 0.42 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            // Gentle muted soft double drop (calming, never jarring)
            playWaterDrop(ctx, { startFreq: 260, endFreq: 195, duration: 0.11, peakGain: 0.068, pan: -0.08, wetSend: 0.30 });
            playWaterDrop(ctx, { startFreq: 220, endFreq: 165, delay: 0.11, duration: 0.13, peakGain: 0.062, pan: 0.08, wetSend: 0.32 });
            break;
        }

        case 'mic_start': {
            playWaterDrop(ctx, { startFreq: 420, endFreq: 660, duration: 0.08, peakGain: 0.066, pan: -0.1 });
            playWaterDrop(ctx, { startFreq: 560, endFreq: 860, delay: 0.055, duration: 0.1, peakGain: 0.068, pan: 0.1, wetSend: 0.44 });
            break;
        }

        case 'mic_stop': {
            playWaterDrop(ctx, { startFreq: 660, endFreq: 430, duration: 0.08, peakGain: 0.062, pan: 0.1 });
            playWaterDrop(ctx, { startFreq: 480, endFreq: 310, delay: 0.055, duration: 0.095, peakGain: 0.058, pan: -0.1, wetSend: 0.40 });
            break;
        }

        case 'cyber_scroll': {
            playWaterDrop(ctx, { startFreq: 620, endFreq: 840, duration: 0.032, peakGain: 0.018, attack: 0.004, wetSend: 0.25 });
            break;
        }

        case 'premium_logout': {
            playCalmTone(ctx, { freq: 523.25, endFreq: 261.63, duration: 0.32, peakGain: 0.044, attack: 0.012, pan: -0.1, wetSend: 0.56 });
            playWaterMist(ctx, { duration: 0.2, startFreq: 760, endFreq: 280, peakGain: 0.012, pan: 0.1 });
            break;
        }

        default: {
            playWaterDrop(ctx, { startFreq: 420, endFreq: 700, duration: 0.068, peakGain: 0.082 });
            break;
        }
    }
}

const NON_INTERACTIVE_SFX = new Set([
    'notification',
    'notification_arrive',
    'cyber_notification',
    'logo_intro',
    'splash',
    'error',
    'cyber_error',
    'success',
    'cyber_success',
    'premium_logout',
]);

export const playSound = (type = 'click') => {
    try {
        if (!isCyberAudioEnabled()) return;

        const nowMs = Date.now();
        const now = performance.now();
        const key = String(type || 'click');
        const prev = typeCooldowns.get(key) || 0;
        if (now - prev < 55) return;
        // Global single-sound gate so overlapping React handlers never play TWO tap sounds on one click
        if (!NON_INTERACTIVE_SFX.has(key) && nowMs - lastSfxAt < 110) return;
        typeCooldowns.set(key, now);
        lastSfxAt = nowMs;

        const ctx = ensureContext();
        if (!ctx) return;

        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            unlockAudio();
            ctx.resume()
                .then(() => {
                    iosUnlocked = true;
                    dispatchWaterPreset(ctx, key);
                })
                .catch(() => {});
            return;
        }

        dispatchWaterPreset(ctx, key);
    } catch {
        // Never break UI interactions on audio errors
    }
};

export const installGlobalTouchSound = () => {
    if (globalTapInstalled || typeof window === 'undefined') return;
    globalTapInstalled = true;

    const INTERACTIVE_SELECTOR = [
        'button',
        'a[href]',
        '[role="button"]',
        '[role="tab"]',
        '.cyber-link-card',
        '.founder-affiliation-badge',
        '.profile-tab-btn',
        '.settings-tab-btn',
        '.nav-drawer-item',
    ].join(',');

    // Strictly ONE listener on bubble-phase `click`:
    // React's own onClick fires FIRST on #root and sets lastSfxAt.
    // If React already played a sound, we skip. Otherwise play strictly ONE calm water droplet.
    document.addEventListener(
        'click',
        (e) => {
            if (!e.isTrusted) return;
            const target = e.target;
            if (!target || target.nodeType !== 1) return;
            if (!isCyberAudioEnabled()) return;
            if (target.closest('input, textarea, select, [contenteditable="true"]')) return;

            const el = target.closest(INTERACTIVE_SELECTOR);
            if (!el) return;
            if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;

            if (Date.now() - lastSfxAt < 220) return;

            const isCardOrLink =
                el.tagName === 'A' ||
                el.classList.contains('cyber-link-card') ||
                el.classList.contains('founder-affiliation-badge') ||
                el.getAttribute('role') === 'tab';

            playSound(isCardOrLink ? 'premium_tap' : 'soft_tap');
        },
        false
    );
};

export const playCyberSFX = playSound;

export const explodeEffect = () => playSound('cyber_success');
export const cyberDeleteEffect = () => playSound('cyber_delete');
