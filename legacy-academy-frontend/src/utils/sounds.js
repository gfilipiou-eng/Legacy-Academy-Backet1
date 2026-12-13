// 3D Realistic Cyber-Acoustics Web Audio Engine (Desktop + iOS Safari + Android Chrome + PWA)

let audioCtx = null;
let audioGraph = null;
let listenersAttached = false;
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

function createSoftClipCurve(drive = 1.55) {
    const samples = 512;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
        const x = (i * 2) / samples - 1;
        curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
    }
    return curve;
}

function createCyberChamberIR(ctx, durationSec = 0.068) {
    const length = Math.max(256, Math.floor(ctx.sampleRate * durationSec));
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    const L = ir.getChannelData(0);
    const R = ir.getChannelData(1);

    // Distinct physical early reflections (titanium/glass micro-chamber)
    const taps = [
        { t: 0.0042, l: 0.55, r: 0.18 },
        { t: 0.0087, l: 0.20, r: 0.52 },
        { t: 0.0145, l: 0.36, r: 0.22 },
        { t: 0.0218, l: 0.16, r: 0.33 },
        { t: 0.0310, l: 0.22, r: 0.14 },
        { t: 0.0445, l: 0.11, r: 0.15 },
    ];
    taps.forEach(({ t, l, r }) => {
        const idx = Math.min(length - 1, Math.floor(t * ctx.sampleRate));
        L[idx] += l;
        R[idx] += r;
    });

    // Smoothly damped stereo diffuse air tail
    let lpL = 0;
    let lpR = 0;
    for (let i = 0; i < length; i++) {
        const progress = i / length;
        const env = Math.pow(1 - progress, 2.8) * 0.18;
        const nL = (Math.random() * 2 - 1) * env;
        const nR = (Math.random() * 2 - 1) * env;
        lpL = lpL * 0.62 + nL * 0.38;
        lpR = lpR * 0.62 + nR * 0.38;
        L[i] += lpL;
        R[i] += lpR;
    }

    return ir;
}

function getAudioGraph(ctx) {
    if (audioGraph && audioGraph.context === ctx) return audioGraph;

    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.88, ctx.currentTime);

    const wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.28, ctx.currentTime);

    const convolver = ctx.createConvolver();
    convolver.buffer = createCyberChamberIR(ctx, 0.072);

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.setValueAtTime(5400, ctx.currentTime);

    const subGuard = ctx.createBiquadFilter();
    subGuard.type = 'highpass';
    subGuard.frequency.setValueAtTime(34, ctx.currentTime);

    const shaper = ctx.createWaveShaper();
    shaper.curve = createSoftClipCurve(1.45);
    shaper.oversample = '2x';

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-15, ctx.currentTime);
    comp.knee.setValueAtTime(16, ctx.currentTime);
    comp.ratio.setValueAtTime(3.6, ctx.currentTime);
    comp.attack.setValueAtTime(0.0018, ctx.currentTime);
    comp.release.setValueAtTime(0.11, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.92, ctx.currentTime);

    dryBus.connect(subGuard);
    wetBus.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(subGuard);

    subGuard.connect(shaper);
    shaper.connect(comp);
    comp.connect(masterGain);
    masterGain.connect(ctx.destination);

    audioGraph = { context: ctx, dryBus, wetBus };
    return audioGraph;
}

function routeToSpatialBus(ctx, sourceNode, { pan = 0, wetSend = 0.25, t0 = ctx.currentTime }) {
    const graph = getAudioGraph(ctx);
    const clampedPan = Math.max(-0.85, Math.min(0.85, pan));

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
        const ctx = ensureContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
        // Silent 1-sample buffer unlocks iOS WebKit audio hardware immediately on first gesture
        if (!iosUnlocked && ctx.state === 'running') {
            const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            src.start(0);
            iosUnlocked = true;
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

function jitter(val, pct = 0.03) {
    return val * (1 + (Math.random() * 2 - 1) * pct);
}

function playTone(ctx, {
    type = 'sine',
    startFreq,
    endFreq,
    delay = 0,
    duration = 0.06,
    peakGain = 0.05,
    attack = 0.002,
    filterType = 'lowpass',
    filterFreq = null,
    filterEndFreq = null,
    filterQ = 1,
    pan = 0,
    wetSend = 0.22,
}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.01, duration);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    const f0 = clampFreq(startFreq);
    const f1 = clampFreq(endFreq ?? startFreq);
    osc.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
        osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.9);
    }

    const atk = Math.min(attack, dur * 0.25);
    const vol = Math.max(0.0005, peakGain);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    if (filterFreq) {
        const filter = ctx.createBiquadFilter();
        filter.type = filterType;
        filter.Q.setValueAtTime(filterQ, t0);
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
    osc.stop(t0 + dur + 0.02);
}

function playFM(ctx, {
    carrierStart,
    carrierEnd,
    modFreq,
    modDepth = 220,
    delay = 0,
    duration = 0.045,
    peakGain = 0.04,
    attack = 0.0018,
    filterFreq = 5200,
    pan = 0,
    wetSend = 0.42,
}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.014, duration);

    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const outGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    carrier.type = 'sine';
    const c0 = clampFreq(carrierStart);
    const c1 = clampFreq(carrierEnd ?? carrierStart);
    carrier.frequency.setValueAtTime(c0, t0);
    if (Math.abs(c1 - c0) > 1) {
        carrier.frequency.exponentialRampToValueAtTime(c1, t0 + dur * 0.9);
    }

    mod.type = 'sine';
    mod.frequency.setValueAtTime(clampFreq(modFreq), t0);
    modGain.gain.setValueAtTime(Math.max(1, modDepth), t0);
    modGain.gain.exponentialRampToValueAtTime(1, t0 + dur * 0.72);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(clampFreq(filterFreq), t0);

    const atk = Math.min(attack, dur * 0.25);
    outGain.gain.setValueAtTime(0.0001, t0);
    outGain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + atk);
    outGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(outGain);
    routeToSpatialBus(ctx, outGain, { pan, wetSend, t0 });

    mod.start(t0);
    carrier.start(t0);
    mod.stop(t0 + dur + 0.02);
    carrier.stop(t0 + dur + 0.02);
}

function playFilteredNoise(ctx, {
    duration = 0.05,
    filterType = 'bandpass',
    startFreq = 2600,
    endFreq = 1200,
    q = 1.8,
    peakGain = 0.04,
    delay = 0,
    decayPower = 2.6,
    pan = 0,
    wetSend = 0.25,
}) {
    const dur = Math.max(0.006, duration);
    const len = Math.max(64, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decayPower);
    }

    const t0 = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(clampFreq(startFreq), t0);
    if (Math.abs(endFreq - startFreq) > 1) {
        filter.frequency.exponentialRampToValueAtTime(clampFreq(endFreq), t0 + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + Math.min(0.0014, dur * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    src.start(t0);
    src.stop(t0 + dur + 0.015);
}

function playCyberTap3D(ctx, { accent = false } = {}) {
    // 3-layer realistic anodized-titanium & sapphire-glass cyber tap in 3D stereo space
    const microPan = (Math.random() * 2 - 1) * 0.14;
    const fBody = jitter(accent ? 176 : 162, 0.035);
    const fCrystal = jitter(accent ? 2040 : 1860, 0.035);

    // 1. Crisp micro-switch mechanical contact transient (tight center)
    playFilteredNoise(ctx, {
        duration: 0.0085,
        filterType: 'bandpass',
        startFreq: jitter(4350, 0.045),
        endFreq: 2150,
        q: 2.35,
        peakGain: accent ? 0.082 : 0.072,
        decayPower: 3.6,
        pan: microPan * 0.35,
        wetSend: 0.18,
    });
    playTone(ctx, {
        type: 'triangle',
        startFreq: jitter(390, 0.04),
        endFreq: 112,
        duration: 0.011,
        peakGain: 0.038,
        attack: 0.0008,
        filterFreq: 2400,
        pan: 0,
        wetSend: 0.1,
    });

    // 2. Physical damped chassis "thock" body (weight & realism)
    playTone(ctx, {
        type: 'sine',
        startFreq: fBody,
        endFreq: 56,
        duration: 0.025,
        peakGain: accent ? 0.064 : 0.056,
        attack: 0.001,
        pan: 0,
        wetSend: 0.16,
    });

    // 3. Binaural sapphire-glass cyber overtone bloom (3D spatial width)
    playFM(ctx, {
        carrierStart: fCrystal,
        carrierEnd: fCrystal * 0.72,
        modFreq: fCrystal * 2.41, // Inharmonic glass-crystal ratio
        modDepth: 260,
        delay: 0.0015,
        duration: 0.028,
        peakGain: accent ? 0.024 : 0.019,
        attack: 0.0012,
        filterFreq: 5600,
        pan: microPan,
        wetSend: 0.62,
    });
    playFM(ctx, {
        carrierStart: fCrystal * 1.008,
        carrierEnd: fCrystal * 0.73,
        modFreq: fCrystal * 2.41,
        modDepth: 210,
        delay: 0.0025,
        duration: 0.026,
        peakGain: 0.012,
        attack: 0.0012,
        filterFreq: 5200,
        pan: -microPan - 0.12,
        wetSend: 0.68,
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
            playCyberTap3D(ctx, { accent: type === 'premium_tap' });
            break;
        }

        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            // 3D magnetic rail detent + stereo harmonic lock shimmer
            const root = jitter(740, 0.02);
            playCyberTap3D(ctx, { accent: true });
            playFM(ctx, {
                carrierStart: root,
                carrierEnd: root * 1.12,
                modFreq: root * 1.5,
                modDepth: 150,
                delay: 0.004,
                duration: 0.052,
                peakGain: 0.032,
                attack: 0.002,
                filterFreq: 4200,
                pan: -0.18,
                wetSend: 0.52,
            });
            playTone(ctx, {
                type: 'sine',
                startFreq: root * 1.5,
                endFreq: root * 1.5,
                delay: 0.011,
                duration: 0.058,
                peakGain: 0.021,
                filterFreq: 3800,
                pan: 0.22,
                wetSend: 0.6,
            });
            break;
        }

        case 'cyber_toggle_on': {
            // Physical detent + ascending 3D pneumatic servo lock
            playCyberTap3D(ctx, { accent: true });
            playFM(ctx, { carrierStart: 620, carrierEnd: 880, modFreq: 1240, modDepth: 150, delay: 0.006, duration: 0.048, peakGain: 0.036, pan: -0.22, wetSend: 0.5 });
            playFM(ctx, { carrierStart: 930, carrierEnd: 1318, modFreq: 1860, modDepth: 130, delay: 0.038, duration: 0.072, peakGain: 0.04, pan: 0.24, wetSend: 0.6 });
            break;
        }

        case 'cyber_toggle_off': {
            // Tactile unlatch + descending magnetic disarm
            playFilteredNoise(ctx, { duration: 0.01, startFreq: 2500, endFreq: 1100, q: 2.0, peakGain: 0.046, pan: 0.14, wetSend: 0.25 });
            playTone(ctx, { type: 'sine', startFreq: 145, endFreq: 54, duration: 0.026, peakGain: 0.048, pan: 0, wetSend: 0.16 });
            playFM(ctx, { carrierStart: 860, carrierEnd: 460, modFreq: 1020, modDepth: 115, delay: 0.004, duration: 0.06, peakGain: 0.034, filterFreq: 2600, pan: -0.2, wetSend: 0.48 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            // Tactile haptic sub-pulse + 3D stereo crystalline fifth bloom
            playCyberTap3D(ctx, { accent: true });
            playTone(ctx, { type: 'sine', startFreq: 175, endFreq: 310, duration: 0.075, peakGain: 0.052, pan: 0, wetSend: 0.2 });
            playFM(ctx, { carrierStart: 587.33, carrierEnd: 880, modFreq: 1174.66, modDepth: 200, duration: 0.092, peakGain: 0.046, filterFreq: 5000, pan: -0.26, wetSend: 0.56 });
            playFM(ctx, { carrierStart: 1174.66, carrierEnd: 1480, modFreq: 2349.32, modDepth: 150, delay: 0.028, duration: 0.125, peakGain: 0.034, filterFreq: 6200, pan: 0.28, wetSend: 0.65 });
            break;
        }

        case 'cyber_unlike': {
            playTone(ctx, { type: 'sine', startFreq: 140, endFreq: 58, duration: 0.024, peakGain: 0.04, pan: 0, wetSend: 0.18 });
            playFM(ctx, { carrierStart: 720, carrierEnd: 340, modFreq: 960, modDepth: 95, duration: 0.078, peakGain: 0.036, filterFreq: 2300, pan: -0.15, wetSend: 0.45 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            playTone(ctx, { type: 'triangle', startFreq: 220, endFreq: 78, duration: 0.09, peakGain: 0.064, filterFreq: 780, filterEndFreq: 250, pan: 0, wetSend: 0.22 });
            playFilteredNoise(ctx, { duration: 0.026, filterType: 'bandpass', startFreq: 1150, endFreq: 400, q: 1.9, peakGain: 0.04, pan: 0.12, wetSend: 0.28 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            // Stereo L -> R telemetry relay bounce
            playCyberTap3D(ctx, { accent: false });
            playFM(ctx, { carrierStart: 698.46, carrierEnd: 1046.5, modFreq: 1396.9, modDepth: 175, duration: 0.06, peakGain: 0.044, pan: -0.34, wetSend: 0.52 });
            playFM(ctx, { carrierStart: 932.33, carrierEnd: 1396.9, modFreq: 1864.6, modDepth: 175, delay: 0.056, duration: 0.084, peakGain: 0.046, pan: 0.34, wetSend: 0.6 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            // Physical keycap snap + encrypted 3D packet uplink
            playCyberTap3D(ctx, { accent: true });
            playFM(ctx, { carrierStart: 820, carrierEnd: 1640, modFreq: 1640, modDepth: 210, delay: 0.006, duration: 0.072, peakGain: 0.044, filterFreq: 5600, pan: -0.2, wetSend: 0.54 });
            playTone(ctx, { type: 'sine', startFreq: 1960, endFreq: 2460, delay: 0.026, duration: 0.082, peakGain: 0.022, pan: 0.24, wetSend: 0.64 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            // 3D binaural holographic air-lock panel slide in
            playFilteredNoise(ctx, {
                duration: 0.115,
                filterType: 'bandpass',
                startFreq: 480,
                endFreq: 2900,
                q: 1.35,
                peakGain: 0.044,
                decayPower: 1.65,
                pan: -0.28,
                wetSend: 0.55,
            });
            playFM(ctx, {
                carrierStart: 310,
                carrierEnd: 760,
                modFreq: 620,
                modDepth: 115,
                duration: 0.1,
                peakGain: 0.034,
                filterFreq: 3000,
                pan: 0.24,
                wetSend: 0.52,
            });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            // Smooth 3D reverse panel retract
            playFilteredNoise(ctx, {
                duration: 0.088,
                filterType: 'bandpass',
                startFreq: 2200,
                endFreq: 440,
                q: 1.45,
                peakGain: 0.034,
                decayPower: 2.0,
                pan: 0.24,
                wetSend: 0.48,
            });
            playTone(ctx, {
                type: 'sine',
                startFreq: 520,
                endFreq: 215,
                duration: 0.082,
                peakGain: 0.036,
                filterFreq: 1800,
                filterEndFreq: 560,
                pan: -0.2,
                wetSend: 0.44,
            });
            break;
        }

        case 'success':
        case 'cyber_success':
        case 'magic':
        case 'post': {
            // Warm sub-anchor + 4-note stereo 3D neural vault lock-in chord
            playTone(ctx, { type: 'sine', startFreq: 146.83, endFreq: 110, duration: 0.14, peakGain: 0.048, pan: 0, wetSend: 0.2 });
            [587.33, 880, 1174.66, 1479.98].forEach((freq, i) => {
                const pan = (i - 1.5) * 0.22;
                playFM(ctx, {
                    carrierStart: freq,
                    carrierEnd: freq * 1.014,
                    modFreq: freq * 2,
                    modDepth: 140 - i * 18,
                    delay: i * 0.042,
                    duration: 0.15,
                    peakGain: 0.042,
                    filterFreq: 5600,
                    pan,
                    wetSend: 0.58,
                });
            });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            // Spatial 3D HUD sonar ping
            playFM(ctx, { carrierStart: 1174.66, carrierEnd: 1174.66, modFreq: 2349.32, modDepth: 120, duration: 0.21, peakGain: 0.052, filterFreq: 5400, pan: -0.28, wetSend: 0.62 });
            playFM(ctx, { carrierStart: 1567.98, carrierEnd: 1567.98, modFreq: 3135.96, modDepth: 95, delay: 0.072, duration: 0.29, peakGain: 0.05, filterFreq: 6200, pan: 0.28, wetSend: 0.68 });
            playTone(ctx, { type: 'sine', startFreq: 392, endFreq: 587.33, duration: 0.26, peakGain: 0.025, filterFreq: 1100, pan: 0, wetSend: 0.3 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            // 3D holographic de-rez shutter drop
            playTone(ctx, { type: 'sine', startFreq: 180, endFreq: 52, duration: 0.07, peakGain: 0.055, pan: 0, wetSend: 0.22 });
            playFM(ctx, { carrierStart: 520, carrierEnd: 88, modFreq: 310, modDepth: 260, duration: 0.145, peakGain: 0.048, filterFreq: 2600, pan: -0.22, wetSend: 0.5 });
            playFilteredNoise(ctx, { duration: 0.095, filterType: 'highpass', startFreq: 2200, endFreq: 420, q: 1.5, peakGain: 0.036, pan: 0.24, wetSend: 0.48 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            // Clean dual low-end tactile cyber reject pulse
            playTone(ctx, { type: 'triangle', startFreq: 210, endFreq: 150, duration: 0.085, peakGain: 0.054, filterFreq: 760, filterEndFreq: 360, pan: -0.14, wetSend: 0.28 });
            playTone(ctx, { type: 'triangle', startFreq: 170, endFreq: 108, delay: 0.088, duration: 0.12, peakGain: 0.054, filterFreq: 660, filterEndFreq: 260, pan: 0.14, wetSend: 0.3 });
            break;
        }

        case 'mic_start': {
            playCyberTap3D(ctx, { accent: true });
            playFM(ctx, { carrierStart: 660, carrierEnd: 1240, modFreq: 1320, modDepth: 160, delay: 0.005, duration: 0.08, peakGain: 0.045, pan: 0.18, wetSend: 0.52 });
            break;
        }

        case 'mic_stop': {
            playFM(ctx, { carrierStart: 1020, carrierEnd: 460, modFreq: 900, modDepth: 120, duration: 0.078, peakGain: 0.044, pan: -0.18, wetSend: 0.48 });
            playTone(ctx, { type: 'sine', startFreq: 140, endFreq: 56, delay: 0.01, duration: 0.025, peakGain: 0.038, pan: 0, wetSend: 0.16 });
            break;
        }

        case 'cyber_scroll': {
            playFilteredNoise(ctx, { duration: 0.007, startFreq: 3400, endFreq: 2100, q: 2.3, peakGain: 0.017, decayPower: 3.6, pan: (Math.random() * 2 - 1) * 0.2, wetSend: 0.32 });
            break;
        }

        case 'premium_logout': {
            playFM(ctx, { carrierStart: 540, carrierEnd: 110, modFreq: 270, modDepth: 150, duration: 0.25, peakGain: 0.05, filterFreq: 2200, pan: -0.2, wetSend: 0.56 });
            playFilteredNoise(ctx, { duration: 0.16, filterType: 'bandpass', startFreq: 1400, endFreq: 280, q: 1.2, peakGain: 0.025, pan: 0.2, wetSend: 0.5 });
            break;
        }

        default: {
            playCyberTap3D(ctx, { accent: false });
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
        if (now - prev < 26) return;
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

export const explodeEffect = () => playSound('cyber_success');
export const cyberDeleteEffect = () => playSound('cyber_delete');
