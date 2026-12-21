// Precision Cyberpunk Hardware Audio Engine (Desktop + iOS Safari + Android Chrome + PWA)
// Dry, razor-tight titanium/synth micro-switches — zero watery swoops or chamber wash.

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

// Ultra-tight dark brushed-metal early-reflection plate (zero bath/watery reverb tail)
function createTightPlateIR(ctx, durationSec = 0.068) {
    const length = Math.max(256, Math.floor(ctx.sampleRate * durationSec));
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    const L = ir.getChannelData(0);
    const R = ir.getChannelData(1);

    const taps = [
        { t: 0.004, l: 0.34, r: 0.14 },
        { t: 0.0095, l: 0.12, r: 0.30 },
        { t: 0.017, l: 0.18, r: 0.11 },
        { t: 0.027, l: 0.09, r: 0.14 },
    ];
    taps.forEach(({ t, l, r }) => {
        const idx = Math.min(length - 1, Math.floor(t * ctx.sampleRate));
        L[idx] += l;
        R[idx] += r;
    });

    for (let i = 0; i < length; i++) {
        const progress = i / length;
        const env = Math.pow(1 - progress, 4.2) * 0.075;
        L[i] += (Math.random() * 2 - 1) * env;
        R[i] += (Math.random() * 2 - 1) * env;
    }

    return ir;
}

function getAudioGraph(ctx) {
    if (audioGraph && audioGraph.context === ctx) return audioGraph;

    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.96, ctx.currentTime);

    const wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.08, ctx.currentTime);

    const convolver = ctx.createConvolver();
    convolver.buffer = createTightPlateIR(ctx, 0.068);

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'highpass';
    wetFilter.frequency.setValueAtTime(900, ctx.currentTime);

    const subGuard = ctx.createBiquadFilter();
    subGuard.type = 'highpass';
    subGuard.frequency.setValueAtTime(120, ctx.currentTime);

    const airCeiling = ctx.createBiquadFilter();
    airCeiling.type = 'lowpass';
    airCeiling.frequency.setValueAtTime(12500, ctx.currentTime);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-14, ctx.currentTime);
    comp.knee.setValueAtTime(12, ctx.currentTime);
    comp.ratio.setValueAtTime(3.0, ctx.currentTime);
    comp.attack.setValueAtTime(0.0015, ctx.currentTime);
    comp.release.setValueAtTime(0.07, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.82, ctx.currentTime);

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

function routeToSpatialBus(ctx, sourceNode, { pan = 0, wetSend = 0.05, t0 = ctx.currentTime }) {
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
        sendGain.gain.setValueAtTime(Math.min(0.65, wetSend), t0);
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
    return Math.max(32, Math.min(14000, f));
}

function jitter(val, pct = 0.012) {
    return val * (1 + (Math.random() * 2 - 1) * pct);
}

// Reusable tight white-noise burst for mechanical relay transients & dry air shutters
function playNoiseTransient(ctx, {
    duration = 0.006,
    filterType = 'highpass',
    freq = 4400,
    endFreq = null,
    q = 0.9,
    peakGain = 0.06,
    decayPow = 4.2,
    delay = 0,
    pan = 0,
    wetSend = 0.03,
}) {
    const dur = Math.max(0.003, duration);
    const len = Math.max(32, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decayPow);
        data[i] = (Math.random() * 2 - 1) * env;
    }

    const t0 = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(clampFreq(freq), t0);
    if (endFreq && Math.abs(endFreq - freq) > 1) {
        filter.frequency.exponentialRampToValueAtTime(clampFreq(endFreq), t0 + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0005, peakGain), t0);

    src.connect(filter);
    filter.connect(gain);
    routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    src.start(t0);
    src.stop(t0 + dur + 0.01);
}

// Clean filtered hardware synth pulse (fixed pitch by default = zero watery swoop)
function playCyberTone(ctx, {
    type = 'sawtooth',
    startFreq,
    endFreq = null,
    delay = 0,
    duration = 0.06,
    peakGain = 0.04,
    attack = 0.0012,
    filterFreq = 3600,
    filterEndFreq = null,
    q = 0.85,
    pan = 0,
    wetSend = 0.06,
}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.01, duration);
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    const f0 = clampFreq(startFreq);
    const f1 = clampFreq(endFreq ?? startFreq);
    osc.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
        osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    }

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(clampFreq(filterFreq), t0);
    if (filterEndFreq) {
        filter.frequency.exponentialRampToValueAtTime(clampFreq(filterEndFreq), t0 + dur);
    }

    const atk = Math.min(attack, dur * 0.25);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(filter);
    filter.connect(gain);
    routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });

    osc.start(t0);
    osc.stop(t0 + dur + 0.018);
}

// Dry titanium-digital harmonic blip (locked pitch + crisp fifth partial — pure cyberpunk telemetry)
function playCyberBlip(ctx, {
    freq,
    delay = 0,
    duration = 0.075,
    peakGain = 0.036,
    fifthMix = 0.22,
    pan = 0,
    wetSend = 0.14,
}) {
    const f = clampFreq(freq);
    playCyberTone(ctx, {
        type: 'sawtooth',
        startFreq: f,
        delay,
        duration,
        peakGain,
        attack: 0.0012,
        filterFreq: Math.min(7200, f * 3.8),
        filterEndFreq: Math.min(3400, f * 1.4),
        q: 0.9,
        pan,
        wetSend,
    });
    if (fifthMix > 0.01) {
        playCyberTone(ctx, {
            type: 'triangle',
            startFreq: f * 1.5,
            delay,
            duration: duration * 0.65,
            peakGain: peakGain * fifthMix,
            attack: 0.001,
            filterFreq: 8400,
            pan: pan * 0.6,
            wetSend: Math.min(0.28, wetSend + 0.05),
        });
    }
}

// Signature dry precision cyberpunk hardware tap (strictly ONE crisp transient, zero water/bloop)
function playCyberTick(ctx, { pitch = 1520, accent = false } = {}) {
    const p = jitter(pitch, 0.01);
    const dur = accent ? 0.028 : 0.021;

    // 1. Brushed-titanium micro-switch snap (sharp 5ms high-frequency relay transient)
    playNoiseTransient(ctx, {
        duration: accent ? 0.0065 : 0.0048,
        filterType: 'highpass',
        freq: accent ? 4600 : 4100,
        q: 0.8,
        peakGain: accent ? 0.075 : 0.06,
        decayPow: 4.4,
        pan: 0,
        wetSend: 0.03,
    });

    // 2. Locked-pitch precision sawtooth edge (tight filter snap, zero upward pitch chirp)
    playCyberTone(ctx, {
        type: 'sawtooth',
        startFreq: p,
        duration: dur,
        peakGain: accent ? 0.044 : 0.034,
        attack: 0.0009,
        filterFreq: p * 3.3,
        filterEndFreq: p * 1.35,
        q: 1.0,
        pan: 0,
        wetSend: accent ? 0.06 : 0.03,
    });

    // 3. Glassy digital fifth edge (only slight metallic sheen for futuristic character)
    playCyberTone(ctx, {
        type: 'triangle',
        startFreq: p * 1.5,
        duration: dur * 0.68,
        peakGain: accent ? 0.018 : 0.012,
        attack: 0.0008,
        filterFreq: 7600,
        q: 0.7,
        pan: 0,
        wetSend: 0.04,
    });

    // 4. Solid micro-chassis knock (physical luxury keycap weight on mobile speakers)
    playCyberTone(ctx, {
        type: 'triangle',
        startFreq: accent ? 240 : 210,
        duration: 0.014,
        peakGain: accent ? 0.048 : 0.038,
        attack: 0.0008,
        filterFreq: 680,
        q: 0.7,
        pan: 0,
        wetSend: 0,
    });
}

// Dry pneumatic air shutter for sheets/drawers (no watery sine whistle)
function playShutterAir(ctx, {
    duration = 0.068,
    startFreq = 1600,
    endFreq = 5200,
    peakGain = 0.022,
    delay = 0,
    pan = 0,
}) {
    playNoiseTransient(ctx, {
        duration,
        filterType: 'bandpass',
        freq: startFreq,
        endFreq,
        q: 0.7,
        peakGain,
        decayPow: 1.6,
        delay,
        pan,
        wetSend: 0.08,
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
            playCyberTick(ctx, {
                pitch: type === 'premium_tap' ? 1820 : 1480,
                accent: type === 'premium_tap',
            });
            break;
        }

        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            // Strictly ONE dry precision console lock (no double hit)
            playCyberTick(ctx, { pitch: 1320, accent: true });
            break;
        }

        case 'cyber_toggle_on': {
            playCyberTick(ctx, { pitch: 1180, accent: false });
            playCyberBlip(ctx, { freq: 1174.66, delay: 0.024, duration: 0.055, peakGain: 0.028, pan: -0.1, wetSend: 0.08 });
            playCyberBlip(ctx, { freq: 1760, delay: 0.056, duration: 0.075, peakGain: 0.032, pan: 0.1, wetSend: 0.1 });
            break;
        }

        case 'cyber_toggle_off': {
            playCyberBlip(ctx, { freq: 1318.51, duration: 0.05, peakGain: 0.026, pan: 0.08, wetSend: 0.07 });
            playCyberBlip(ctx, { freq: 880, delay: 0.032, duration: 0.06, peakGain: 0.024, pan: -0.08, wetSend: 0.07 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            // Crisp neon synth confirmation (low punch + tight E5 -> B5 -> F#6 power triad)
            playCyberTone(ctx, { type: 'triangle', startFreq: 220, duration: 0.055, peakGain: 0.05, filterFreq: 750, wetSend: 0.03 });
            playCyberBlip(ctx, { freq: 659.25, duration: 0.07, peakGain: 0.034, fifthMix: 0.25, pan: -0.18, wetSend: 0.14 });
            playCyberBlip(ctx, { freq: 987.77, delay: 0.028, duration: 0.09, peakGain: 0.034, fifthMix: 0.22, pan: 0.14, wetSend: 0.18 });
            playCyberBlip(ctx, { freq: 1479.98, delay: 0.058, duration: 0.12, peakGain: 0.024, fifthMix: 0.18, pan: 0.22, wetSend: 0.22 });
            break;
        }

        case 'cyber_unlike': {
            playCyberTone(ctx, { type: 'sawtooth', startFreq: 659.25, endFreq: 440, duration: 0.048, peakGain: 0.026, filterFreq: 1800, pan: -0.08, wetSend: 0.05 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            playNoiseTransient(ctx, { duration: 0.006, freq: 2600, peakGain: 0.045, wetSend: 0.02 });
            playCyberTone(ctx, { type: 'sawtooth', startFreq: 210, endFreq: 132, duration: 0.085, peakGain: 0.052, filterFreq: 620, q: 1.2, pan: 0, wetSend: 0.05 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            // Stereo data-relay lock (L -> R)
            playCyberTick(ctx, { pitch: 1120, accent: false });
            playCyberBlip(ctx, { freq: 880, delay: 0.012, duration: 0.06, peakGain: 0.03, pan: -0.24, wetSend: 0.12 });
            playCyberBlip(ctx, { freq: 1318.51, delay: 0.06, duration: 0.09, peakGain: 0.034, pan: 0.24, wetSend: 0.16 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            // Fast digital uplink pulse
            playShutterAir(ctx, { duration: 0.05, startFreq: 1900, endFreq: 6400, peakGain: 0.02, pan: 0 });
            playCyberBlip(ctx, { freq: 783.99, duration: 0.055, peakGain: 0.03, pan: -0.14, wetSend: 0.1 });
            playCyberBlip(ctx, { freq: 1174.66, delay: 0.036, duration: 0.085, peakGain: 0.034, pan: 0.16, wetSend: 0.16 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            // Crisp hydraulic air-shutter + high-tech glint
            playShutterAir(ctx, { duration: 0.065, startFreq: 1400, endFreq: 5600, peakGain: 0.024, pan: -0.14 });
            playCyberBlip(ctx, { freq: 987.77, delay: 0.008, duration: 0.065, peakGain: 0.022, fifthMix: 0.26, pan: 0.12, wetSend: 0.12 });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            playShutterAir(ctx, { duration: 0.055, startFreq: 4800, endFreq: 1100, peakGain: 0.02, pan: 0.12 });
            playCyberBlip(ctx, { freq: 659.25, duration: 0.052, peakGain: 0.022, fifthMix: 0.12, pan: -0.1, wetSend: 0.08 });
            break;
        }

        case 'logo_intro':
        case 'splash': {
            // Iconic dark cyberpunk D-sus2 launch chord (warm saw brass + sub lock)
            playCyberTone(ctx, { type: 'triangle', startFreq: 146.83, duration: 0.42, peakGain: 0.048, attack: 0.015, filterFreq: 480, wetSend: 0.18 });
            [293.66, 440, 587.33, 659.25].forEach((freq, i) => {
                playCyberTone(ctx, {
                    type: 'sawtooth',
                    startFreq: freq,
                    delay: 0.03 + i * 0.045,
                    duration: 0.34,
                    peakGain: 0.022,
                    attack: 0.012,
                    filterFreq: 1800,
                    filterEndFreq: 680,
                    q: 1.0,
                    pan: (i - 1.5) * 0.22,
                    wetSend: 0.28,
                });
            });
            break;
        }

        case 'success':
        case 'cyber_success':
        case 'magic':
        case 'post': {
            // Crisp ascending synth telemetry arpeggio (D5 -> A5 -> D6 -> E6)
            playCyberTone(ctx, { type: 'triangle', startFreq: 146.83, duration: 0.16, peakGain: 0.044, filterFreq: 560, wetSend: 0.08 });
            [587.33, 880, 1174.66, 1318.51].forEach((freq, i) => {
                playCyberBlip(ctx, {
                    freq,
                    delay: i * 0.044,
                    duration: 0.14,
                    peakGain: 0.032,
                    fifthMix: 0.2,
                    pan: (i - 1.5) * 0.2,
                    wetSend: 0.2,
                });
            });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            // Razor-sharp dual telemetry ping (E6 -> B6)
            playCyberBlip(ctx, { freq: 1318.51, duration: 0.12, peakGain: 0.038, fifthMix: 0.22, pan: -0.18, wetSend: 0.22 });
            playCyberBlip(ctx, { freq: 1975.53, delay: 0.075, duration: 0.18, peakGain: 0.034, fifthMix: 0.18, pan: 0.18, wetSend: 0.26 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            playNoiseTransient(ctx, { duration: 0.018, filterType: 'bandpass', freq: 2200, endFreq: 700, peakGain: 0.045, decayPow: 2.5, wetSend: 0.05 });
            playCyberTone(ctx, { type: 'sawtooth', startFreq: 310, endFreq: 110, duration: 0.105, peakGain: 0.046, filterFreq: 1100, filterEndFreq: 280, q: 1.1, pan: 0, wetSend: 0.07 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            // Dry dual low-sawtooth cyber-denied pulse
            playCyberTone(ctx, { type: 'sawtooth', startFreq: 155, duration: 0.072, peakGain: 0.05, filterFreq: 680, pan: -0.1, wetSend: 0.05 });
            playCyberTone(ctx, { type: 'sawtooth', startFreq: 128, delay: 0.088, duration: 0.11, peakGain: 0.052, filterFreq: 560, pan: 0.1, wetSend: 0.06 });
            break;
        }

        case 'mic_start': {
            playCyberBlip(ctx, { freq: 987.77, duration: 0.06, peakGain: 0.03, pan: -0.1, wetSend: 0.12 });
            playCyberBlip(ctx, { freq: 1479.98, delay: 0.042, duration: 0.09, peakGain: 0.032, pan: 0.1, wetSend: 0.14 });
            break;
        }

        case 'mic_stop': {
            playCyberBlip(ctx, { freq: 1174.66, duration: 0.06, peakGain: 0.028, pan: 0.1, wetSend: 0.1 });
            playCyberBlip(ctx, { freq: 783.99, delay: 0.042, duration: 0.085, peakGain: 0.026, pan: -0.1, wetSend: 0.1 });
            break;
        }

        case 'cyber_scroll': {
            playNoiseTransient(ctx, { duration: 0.0035, freq: 5200, peakGain: 0.014, decayPow: 5, pan: (Math.random() * 2 - 1) * 0.12, wetSend: 0 });
            break;
        }

        case 'premium_logout': {
            playCyberTone(ctx, { type: 'sawtooth', startFreq: 440, endFreq: 146.83, duration: 0.24, peakGain: 0.032, filterFreq: 1400, filterEndFreq: 260, q: 1.0, pan: -0.12, wetSend: 0.16 });
            playShutterAir(ctx, { duration: 0.15, startFreq: 2400, endFreq: 420, peakGain: 0.016, pan: 0.12 });
            break;
        }

        default: {
            playCyberTick(ctx, { pitch: 1380, accent: false });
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

    // Strictly ONE listener on bubble-phase `click`:
    // React's own onClick fires FIRST on #root and sets lastSfxAt.
    // If React already played a sound (like, toggle, menu, open, close), we skip.
    // Otherwise, we play strictly ONE dry cyberpunk hardware click (iOS Safari, Android, PWA & PC).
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
