// Spatial Silk-Acoustic Web Audio Engine (Desktop + iOS Safari + Android Chrome + PWA)

let audioCtx = null;
let audioGraph = null;
let listenersAttached = false;
let globalTapInstalled = false;
let lastSfxAt = 0;
let iosUnlocked = false;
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

function createWarmChamberIR(ctx, durationSec = 0.145) {
    const length = Math.max(512, Math.floor(ctx.sampleRate * durationSec));
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    const L = ir.getChannelData(0);
    const R = ir.getChannelData(1);

    const taps = [
        { t: 0.0065, l: 0.42, r: 0.16 },
        { t: 0.014, l: 0.18, r: 0.40 },
        { t: 0.024, l: 0.28, r: 0.18 },
        { t: 0.038, l: 0.14, r: 0.26 },
        { t: 0.056, l: 0.12, r: 0.10 },
    ];
    taps.forEach(({ t, l, r }) => {
        const idx = Math.min(length - 1, Math.floor(t * ctx.sampleRate));
        L[idx] += l;
        R[idx] += r;
    });

    let lpL = 0;
    let lpR = 0;
    for (let i = 0; i < length; i++) {
        const progress = i / length;
        const env = Math.pow(1 - progress, 3.2) * 0.13;
        const nL = (Math.random() * 2 - 1) * env;
        const nR = (Math.random() * 2 - 1) * env;
        lpL = lpL * 0.78 + nL * 0.22;
        lpR = lpR * 0.78 + nR * 0.22;
        L[i] += lpL;
        R[i] += lpR;
    }

    return ir;
}

function getAudioGraph(ctx) {
    if (audioGraph && audioGraph.context === ctx) return audioGraph;

    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.95, ctx.currentTime);

    const wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.24, ctx.currentTime);

    const convolver = ctx.createConvolver();
    convolver.buffer = createWarmChamberIR(ctx, 0.125);

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.setValueAtTime(4800, ctx.currentTime);

    const airCeiling = ctx.createBiquadFilter();
    airCeiling.type = 'lowpass';
    airCeiling.frequency.setValueAtTime(11500, ctx.currentTime);

    const subGuard = ctx.createBiquadFilter();
    subGuard.type = 'highpass';
    subGuard.frequency.setValueAtTime(55, ctx.currentTime);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-12, ctx.currentTime);
    comp.knee.setValueAtTime(18, ctx.currentTime);
    comp.ratio.setValueAtTime(2.4, ctx.currentTime);
    comp.attack.setValueAtTime(0.002, ctx.currentTime);
    comp.release.setValueAtTime(0.11, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(1.18, ctx.currentTime);

    dryBus.connect(subGuard);
    wetBus.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(subGuard);

    subGuard.connect(airCeiling);
    airCeiling.connect(comp);
    comp.connect(masterGain);
    masterGain.connect(ctx.destination);

    audioGraph = { context: ctx, dryBus, wetBus };
    return audioGraph;
}

function routeToSpatialBus(ctx, sourceNode, { pan = 0, wetSend = 0.28, t0 = ctx.currentTime }) {
    const graph = getAudioGraph(ctx);
    const clampedPan = Math.max(-0.75, Math.min(0.75, pan));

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
        sendGain.gain.setValueAtTime(Math.min(1, wetSend), t0);
        outNode.connect(sendGain);
        sendGain.connect(graph.wetBus);
    }
}

export const unlockAudio = () => {
    try {
        if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'ambient') {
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
        // Always prime synchronously inside user gesture for iOS Safari / standalone PWA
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
    return Math.max(32, Math.min(14000, f));
}

function jitter(val, pct = 0.022) {
    return val * (1 + (Math.random() * 2 - 1) * pct);
}

function playTone(ctx, {
    type = 'sine',
    startFreq,
    endFreq,
    delay = 0,
    duration = 0.08,
    peakGain = 0.045,
    attack = 0.003,
    filterFreq = null,
    filterEndFreq = null,
    pan = 0,
    wetSend = 0.28,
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
        osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.85);
    }

    const atk = Math.min(attack, dur * 0.3);
    const vol = Math.max(0.0005, peakGain);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    if (filterFreq) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.setValueAtTime(0.7, t0);
        filter.frequency.setValueAtTime(clampFreq(filterFreq), t0);
        if (filterEndFreq) {
            filter.frequency.exponentialRampToValueAtTime(clampFreq(filterEndFreq), t0 + dur);
        }
        osc.connect(filter);
        filter.connect(gain);
    } else {
        osc.connect(gain);
    }

    routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
}

// Silky marimba-celesta note: pure fundamental + octave harmonic bloom (zero harsh fizz)
function playBellNote(ctx, {
    freq,
    endFreq = null,
    delay = 0,
    duration = 0.14,
    peakGain = 0.042,
    overtoneRatio = 2.0,
    overtoneMix = 0.24,
    pan = 0,
    wetSend = 0.42,
}) {
    const f0 = clampFreq(freq);
    const f1 = clampFreq(endFreq ?? freq);

    playTone(ctx, {
        type: 'sine',
        startFreq: f0,
        endFreq: f1,
        delay,
        duration,
        peakGain,
        attack: 0.0025,
        filterFreq: Math.min(8200, f0 * 5),
        pan,
        wetSend,
    });

    if (overtoneMix > 0.01) {
        playTone(ctx, {
            type: 'sine',
            startFreq: f0 * overtoneRatio,
            endFreq: f1 * overtoneRatio,
            delay: delay + 0.001,
            duration: duration * 0.52,
            peakGain: peakGain * overtoneMix,
            attack: 0.002,
            filterFreq: 7600,
            pan: pan * 0.7,
            wetSend: Math.min(0.65, wetSend + 0.14),
        });
    }
}

// Soft airy breath (ultra-smooth low-Q bandpass velvet air without grit)
function playSilkAir(ctx, {
    duration = 0.095,
    startFreq = 700,
    endFreq = 1900,
    peakGain = 0.016,
    delay = 0,
    pan = 0,
    wetSend = 0.48,
}) {
    const dur = Math.max(0.015, duration);
    const len = Math.max(128, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
        const p = i / len;
        const win = Math.sin(p * Math.PI);
        data[i] = (Math.random() * 2 - 1) * win * win;
    }

    const t0 = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(0.85, t0);
    filter.frequency.setValueAtTime(clampFreq(startFreq), t0);
    if (Math.abs(endFreq - startFreq) > 1) {
        filter.frequency.exponentialRampToValueAtTime(clampFreq(endFreq), t0 + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + dur * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    src.start(t0);
    src.stop(t0 + dur + 0.02);
}

// Ultra-clean luxury ceramic/glass haptic tap (audible & silky on iPhone/Android speakers + headphones)
function playVelvetDrop(ctx, { pitch = 720, accent = false } = {}) {
    const p = jitter(pitch, 0.02);
    const t0 = ctx.currentTime;
    const pan = (Math.random() * 2 - 1) * 0.06;

    // 1. Crisp 2.5ms satin micro-transient (gives luxury tactile "click" feel like Taptic Engine)
    const tickLen = Math.max(64, Math.floor(ctx.sampleRate * 0.008));
    const tickBuf = ctx.createBuffer(1, tickLen, ctx.sampleRate);
    const tickData = tickBuf.getChannelData(0);
    for (let i = 0; i < tickLen; i++) {
        const env = Math.pow(1 - i / tickLen, 3.8);
        tickData[i] = (Math.random() * 2 - 1) * env;
    }
    const tickSrc = ctx.createBufferSource();
    tickSrc.buffer = tickBuf;
    const tickFilter = ctx.createBiquadFilter();
    tickFilter.type = 'bandpass';
    tickFilter.frequency.setValueAtTime(accent ? 2850 : 2400, t0);
    tickFilter.Q.setValueAtTime(1.4, t0);
    const tickGain = ctx.createGain();
    tickGain.gain.setValueAtTime(accent ? 0.095 : 0.072, t0);
    tickSrc.connect(tickFilter);
    tickFilter.connect(tickGain);
    routeToSpatialBus(ctx, tickGain, { pan: 0, wetSend: 0.12, t0 });
    tickSrc.start(t0);
    tickSrc.stop(t0 + 0.014);

    // 2. Warm tight acoustic body (clear on phone speakers, zero mud)
    playTone(ctx, {
        type: 'sine',
        startFreq: p * 0.42,
        endFreq: p * 0.19,
        duration: accent ? 0.038 : 0.030,
        peakGain: accent ? 0.145 : 0.115,
        attack: 0.0014,
        pan: 0,
        wetSend: 0.14,
    });

    // 3. Delicate glass-harmonic bloom
    playBellNote(ctx, {
        freq: p * 1.45,
        endFreq: p * 1.62,
        duration: accent ? 0.056 : 0.044,
        peakGain: accent ? 0.058 : 0.042,
        overtoneRatio: 2,
        overtoneMix: 0.16,
        pan,
        wetSend: 0.30,
    });
}

function dispatchCyberPreset(ctx, type) {
    switch (type) {
        case 'click':
        case 'tap':
        case 'pop':
        case 'cyber_click':
        case 'premium_tap':
        case 'soft_tap': {
            playVelvetDrop(ctx, {
                pitch: type === 'premium_tap' ? 760 : 660,
                accent: type === 'premium_tap',
            });
            break;
        }

        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            // Subtle warm satin glass tap
            const root = jitter(740, 0.018);
            playVelvetDrop(ctx, { pitch: root, accent: false });
            playBellNote(ctx, {
                freq: root * 1.5,
                delay: 0.006,
                duration: 0.065,
                peakGain: 0.016,
                overtoneMix: 0.15,
                pan: 0.12,
                wetSend: 0.44,
            });
            break;
        }

        case 'cyber_toggle_on': {
            playVelvetDrop(ctx, { pitch: 740, accent: false });
            playBellNote(ctx, { freq: 880, delay: 0.018, duration: 0.085, peakGain: 0.028, pan: -0.14, wetSend: 0.42 });
            playBellNote(ctx, { freq: 1318.51, delay: 0.05, duration: 0.12, peakGain: 0.03, pan: 0.14, wetSend: 0.52 });
            break;
        }

        case 'cyber_toggle_off': {
            playBellNote(ctx, { freq: 880, endFreq: 740, duration: 0.075, peakGain: 0.026, pan: 0.12, wetSend: 0.38 });
            playBellNote(ctx, { freq: 587.33, endFreq: 493.88, delay: 0.032, duration: 0.095, peakGain: 0.024, pan: -0.12, wetSend: 0.42 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            // Lush warm harp-celesta major-ninth heart bloom (D5 -> A5 -> E6)
            playTone(ctx, { type: 'sine', startFreq: 196, endFreq: 293.66, duration: 0.08, peakGain: 0.036, attack: 0.003, pan: 0, wetSend: 0.22 });
            playBellNote(ctx, { freq: 587.33, endFreq: 622, duration: 0.12, peakGain: 0.038, overtoneMix: 0.25, pan: -0.2, wetSend: 0.48 });
            playBellNote(ctx, { freq: 880, delay: 0.028, duration: 0.15, peakGain: 0.036, overtoneMix: 0.24, pan: 0.16, wetSend: 0.56 });
            playBellNote(ctx, { freq: 1318.51, delay: 0.058, duration: 0.19, peakGain: 0.024, overtoneMix: 0.18, pan: 0.26, wetSend: 0.62 });
            break;
        }

        case 'cyber_unlike': {
            playBellNote(ctx, { freq: 659.25, endFreq: 440, duration: 0.09, peakGain: 0.028, overtoneMix: 0.12, pan: -0.1, wetSend: 0.36 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            playTone(ctx, { type: 'sine', startFreq: 220, endFreq: 130, duration: 0.09, peakGain: 0.044, attack: 0.003, pan: 0, wetSend: 0.26 });
            playBellNote(ctx, { freq: 329.63, endFreq: 246.94, delay: 0.016, duration: 0.095, peakGain: 0.024, overtoneMix: 0.1, pan: 0.1, wetSend: 0.32 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            // Smooth L -> R stereo harmonic relay (G5 -> D6)
            playVelvetDrop(ctx, { pitch: 640, accent: false });
            playBellNote(ctx, { freq: 783.99, delay: 0.01, duration: 0.11, peakGain: 0.034, overtoneMix: 0.22, pan: -0.28, wetSend: 0.48 });
            playBellNote(ctx, { freq: 1174.66, delay: 0.068, duration: 0.15, peakGain: 0.036, overtoneMix: 0.22, pan: 0.28, wetSend: 0.58 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            // Silky upward two-note marimba send swoosh (E5 -> B5)
            playSilkAir(ctx, { duration: 0.075, startFreq: 750, endFreq: 2200, peakGain: 0.014, pan: 0 });
            playBellNote(ctx, { freq: 659.25, duration: 0.1, peakGain: 0.034, overtoneMix: 0.22, pan: -0.16, wetSend: 0.44 });
            playBellNote(ctx, { freq: 987.77, delay: 0.038, duration: 0.145, peakGain: 0.036, overtoneMix: 0.24, pan: 0.18, wetSend: 0.56 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            playSilkAir(ctx, { duration: 0.105, startFreq: 520, endFreq: 1850, peakGain: 0.016, pan: -0.18, wetSend: 0.5 });
            playBellNote(ctx, { freq: 523.25, endFreq: 783.99, duration: 0.11, peakGain: 0.026, overtoneMix: 0.16, pan: 0.16, wetSend: 0.52 });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            playSilkAir(ctx, { duration: 0.085, startFreq: 1650, endFreq: 480, peakGain: 0.013, pan: 0.16, wetSend: 0.44 });
            playBellNote(ctx, { freq: 659.25, endFreq: 440, duration: 0.095, peakGain: 0.024, overtoneMix: 0.14, pan: -0.14, wetSend: 0.42 });
            break;
        }

        case 'logo_intro':
        case 'splash': {
            // Signature Legacy launch shimmer chord
            playTone(ctx, { type: 'sine', startFreq: 146.83, endFreq: 146.83, duration: 0.34, peakGain: 0.034, attack: 0.02, pan: 0, wetSend: 0.36 });
            [587.33, 880, 1174.66, 1318.51].forEach((freq, i) => {
                playBellNote(ctx, {
                    freq,
                    delay: 0.04 + i * 0.065,
                    duration: 0.32,
                    peakGain: 0.028,
                    overtoneMix: 0.22,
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
            // Warm euphoric Dmaj9 celesta cascade (D5 - F#5 - A5 - E6)
            playTone(ctx, { type: 'sine', startFreq: 146.83, endFreq: 110, duration: 0.2, peakGain: 0.038, attack: 0.008, pan: 0, wetSend: 0.24 });
            [587.33, 739.99, 880, 1318.51].forEach((freq, i) => {
                playBellNote(ctx, {
                    freq,
                    delay: i * 0.048,
                    duration: 0.24,
                    peakGain: 0.036,
                    overtoneMix: 0.24,
                    pan: (i - 1.5) * 0.22,
                    wetSend: 0.58,
                });
            });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            // Warm crystalline B5 -> F#6 dual chime
            playBellNote(ctx, { freq: 987.77, duration: 0.24, peakGain: 0.04, overtoneMix: 0.22, pan: -0.22, wetSend: 0.58 });
            playBellNote(ctx, { freq: 1479.98, delay: 0.085, duration: 0.32, peakGain: 0.038, overtoneMix: 0.20, pan: 0.22, wetSend: 0.64 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            playTone(ctx, { type: 'sine', startFreq: 260, endFreq: 98, duration: 0.12, peakGain: 0.042, attack: 0.003, pan: 0, wetSend: 0.28 });
            playBellNote(ctx, { freq: 440, endFreq: 220, duration: 0.13, peakGain: 0.028, overtoneMix: 0.12, pan: -0.14, wetSend: 0.42 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            // Gentle muted dual low marimba bump
            playTone(ctx, { type: 'sine', startFreq: 196, endFreq: 155, duration: 0.095, peakGain: 0.046, attack: 0.003, filterFreq: 700, pan: -0.12, wetSend: 0.24 });
            playTone(ctx, { type: 'sine', startFreq: 164, endFreq: 120, delay: 0.095, duration: 0.13, peakGain: 0.046, attack: 0.003, filterFreq: 600, pan: 0.12, wetSend: 0.28 });
            break;
        }

        case 'mic_start': {
            playBellNote(ctx, { freq: 880, duration: 0.09, peakGain: 0.032, overtoneMix: 0.2, pan: -0.12, wetSend: 0.46 });
            playBellNote(ctx, { freq: 1318.51, delay: 0.045, duration: 0.13, peakGain: 0.034, overtoneMix: 0.2, pan: 0.14, wetSend: 0.54 });
            break;
        }

        case 'mic_stop': {
            playBellNote(ctx, { freq: 1046.5, duration: 0.085, peakGain: 0.03, overtoneMix: 0.18, pan: 0.12, wetSend: 0.44 });
            playBellNote(ctx, { freq: 659.25, delay: 0.045, duration: 0.12, peakGain: 0.028, overtoneMix: 0.16, pan: -0.12, wetSend: 0.48 });
            break;
        }

        case 'cyber_scroll': {
            playBellNote(ctx, { freq: 1240, duration: 0.022, peakGain: 0.01, overtoneMix: 0, pan: (Math.random() * 2 - 1) * 0.16, wetSend: 0.25 });
            break;
        }

        case 'premium_logout': {
            playBellNote(ctx, { freq: 523.25, endFreq: 261.63, duration: 0.26, peakGain: 0.034, overtoneMix: 0.18, pan: -0.14, wetSend: 0.56 });
            playSilkAir(ctx, { duration: 0.18, startFreq: 950, endFreq: 320, peakGain: 0.014, pan: 0.16, wetSend: 0.5 });
            break;
        }

        default: {
            playVelvetDrop(ctx, { pitch: 660, accent: false });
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
        if (now - prev < 28) return;
        typeCooldowns.set(key, now);
        lastSfxAt = Date.now();

        const ctx = ensureContext();
        if (!ctx) return;

        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            unlockAudio();
            ctx.resume()
                .then(() => {
                    iosUnlocked = true;
                    dispatchCyberPreset(ctx, key);
                })
                .catch(() => {});
            return;
        }

        dispatchCyberPreset(ctx, key);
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

    let lastPointerTapAt = 0;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchMoved = false;

    document.addEventListener(
        'touchstart',
        (e) => {
            if (!e.touches || e.touches.length === 0) return;
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            touchMoved = false;
        },
        { passive: true }
    );

    document.addEventListener(
        'touchmove',
        (e) => {
            if (touchMoved || !e.touches || e.touches.length === 0) return;
            const dx = e.touches[0].clientX - touchStartX;
            const dy = e.touches[0].clientY - touchStartY;
            if (dx * dx + dy * dy > 100) touchMoved = true;
        },
        { passive: true }
    );

    const triggerForTarget = (target, fromPointer = false) => {
        if (!target || target.nodeType !== 1) return;
        if (!isCyberAudioEnabled()) return;
        if (target.closest('input, textarea, select, [contenteditable="true"]')) return;

        const el = target.closest(INTERACTIVE_SELECTOR);
        if (!el) return;
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;

        const now = Date.now();
        // Skip if a component handler already played a specific sound (like/toggle/close/send)
        if (now - lastSfxAt < 110) return;
        if (!fromPointer && now - lastPointerTapAt < 380) return;
        if (fromPointer) lastPointerTapAt = now;

        const isCardOrLink =
            el.tagName === 'A' ||
            el.classList.contains('cyber-link-card') ||
            el.classList.contains('founder-affiliation-badge') ||
            el.getAttribute('role') === 'tab';

        playSound(isCardOrLink ? 'premium_tap' : 'soft_tap');
    };

    // Instant tactile click on touch/mouse release for zero-lag feel (also guarantees standalone PWA & LinkProfile!)
    document.addEventListener(
        'click',
        (e) => {
            if (!e.isTrusted) return;
            triggerForTarget(e.target, false);
        },
        false
    );

    // On iOS Safari / Android PWA, touchend ensures instant audio even on fast taps over cards/links
    document.addEventListener(
        'touchend',
        (e) => {
            if (!e.isTrusted || touchMoved) return;
            unlockAudio();
            // Let React onClick run first; only synthesize fallback if no sound fired
            const t = e.target;
            setTimeout(() => {
                triggerForTarget(t, true);
            }, 32);
        },
        { passive: true }
    );
};

export const playCyberSFX = playSound;

export const explodeEffect = () => playSound('cyber_success');
export const cyberDeleteEffect = () => playSound('cyber_delete');
