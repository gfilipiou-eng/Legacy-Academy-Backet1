// Cyber SFX Web Audio Engine (Desktop + iOS Safari + Android Chrome + PWA)
// Crystalline metallic synth blips/tones/noise sweeps — identical behaviour on PC & mobile.
// Hardened for iOS backgrounding/lock recovery: handles 'interrupted', hung resume(), frozen currentTime,
// single shared AudioContext, and full AudioNode disconnect cleanup to prevent WebKit audio-thread leaks.

let audioCtx = null;
let audioGraph = null;
let listenersAttached = false;
let globalTapInstalled = false;
let lastSfxAt = 0;
let iosUnlocked = false;
let isRecordingSession = false;

// iOS WebKit recovery / frozen-clock watchdog state
let lastKnownCtxTime = 0;
let lastClockCheckMs = 0;
let stalledClockCount = 0;
let lastBackgroundAt = 0;
let resumeAttempts = 0;
let activeResumePromise = null;
let needsHealthCheck = false;
let pendingBgRebuild = false;

const typeCooldowns = new Map();

const LONG_BG_REBUILD_MS = 2 * 60 * 1000; // 2 min in background on iOS often wedges AVAudioSession
const RESUME_HANG_MS = 450;

// The WebKit "state=running but frozen clock / silent output" bug only affects iOS/iPadOS.
// Tearing down a perfectly healthy context on desktop causes audible glitches, so we
// gate all context rebuilds behind this flag.
const IS_IOS =
    typeof navigator !== 'undefined' &&
    (/iP(hone|od|ad)/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1));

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

function safeDisconnect(...nodes) {
    for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!n) continue;
        try {
            n.disconnect();
        } catch {
            // Ignore already-disconnected nodes
        }
    }
}

function resetAudioSessionIfNeeded() {
    if (isRecordingSession) return;
    try {
        if (typeof navigator !== 'undefined' && navigator.audioSession) {
            if (navigator.audioSession.type !== 'ambient') {
                navigator.audioSession.type = 'ambient';
            }
        }
    } catch {
        // Ignore unsupported audioSession overrides
    }
}

function destroyContext() {
    const old = audioCtx;
    audioCtx = null;
    audioGraph = null;
    iosUnlocked = false;
    activeResumePromise = null;
    lastKnownCtxTime = 0;
    lastClockCheckMs = 0;
    stalledClockCount = 0;
    resumeAttempts = 0;
    needsHealthCheck = false;
    pendingBgRebuild = false;

    if (old) {
        try {
            old.onstatechange = null;
        } catch {
            // ignore
        }
        try {
            if (old.state !== 'closed' && typeof old.close === 'function') {
                old.close().catch(() => {});
            }
        } catch {
            // ignore
        }
    }
}

function createFreshContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    audioCtx = ctx;
    audioGraph = null;
    iosUnlocked = false;
    lastKnownCtxTime = ctx.currentTime || 0;
    lastClockCheckMs = performance.now();
    stalledClockCount = 0;
    resumeAttempts = 0;
    needsHealthCheck = false;
    pendingBgRebuild = false;

    try {
        ctx.onstatechange = () => {
            if (audioCtx !== ctx) return;
            const st = ctx.state;
            if (st === 'running') {
                resumeAttempts = 0;
                stalledClockCount = 0;
                lastKnownCtxTime = ctx.currentTime || 0;
                lastClockCheckMs = performance.now();
            } else if (st === 'suspended' || st === 'interrupted' || st === 'closed') {
                iosUnlocked = false;
            }
        };
    } catch {
        // Ignore older browsers without onstatechange
    }

    return ctx;
}

// Detects the notorious iOS Safari/PWA bug where AudioContext.state falsely claims 'running'
// after backgrounding/locking while currentTime stays frozen and outputs pure silence.
function checkContextHealth(ctx, fromGesture) {
    if (!ctx || ctx.state === 'closed') return true;

    // Only iOS/iPadOS suffers the frozen-clock / silent-output WebKit bug.
    // On desktop we never rebuild a live context (it would clip the currently playing SFX).
    if (!IS_IOS) return false;
    if (!fromGesture) return false;

    const nowPerf = performance.now();

    if (fromGesture && pendingBgRebuild && ctx.state !== 'running') {
        return true;
    }

    if (ctx.state === 'running') {
        const cur = ctx.currentTime || 0;
        const elapsedMs = nowPerf - lastClockCheckMs;
        if (elapsedMs >= 380) {
            if (Math.abs(cur - lastKnownCtxTime) < 0.002) {
                stalledClockCount += 1;
            } else {
                stalledClockCount = 0;
            }
            lastKnownCtxTime = cur;
            lastClockCheckMs = nowPerf;
        }
        if (fromGesture && (stalledClockCount >= 2 || (needsHealthCheck && stalledClockCount >= 1))) {
            return true;
        }
    } else if (fromGesture && resumeAttempts >= 2) {
        // Wedged in 'interrupted' or 'suspended' despite repeated user gestures — rebuild fresh context
        return true;
    }

    return false;
}

function ensureContext(fromGesture = false) {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!audioCtx || audioCtx.state === 'closed') {
        return createFreshContext();
    }

    if (checkContextHealth(audioCtx, fromGesture)) {
        destroyContext();
        return createFreshContext();
    }

    return audioCtx;
}

function resumeContextOnce(ctx) {
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') {
        return Promise.resolve(ctx?.state === 'running');
    }
    if (activeResumePromise) return activeResumePromise;

    resumeAttempts += 1;
    let settled = false;

    const p = new Promise((resolve) => {
        const timeoutId = setTimeout(() => {
            if (settled) return;
            settled = true;
            activeResumePromise = null;
            resolve(ctx.state === 'running');
        }, RESUME_HANG_MS);

        try {
            const res = ctx.resume();
            if (res && typeof res.then === 'function') {
                res.then(() => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timeoutId);
                    activeResumePromise = null;
                    const ok = ctx.state === 'running';
                    if (ok) {
                        iosUnlocked = true;
                        resumeAttempts = 0;
                        stalledClockCount = 0;
                        needsHealthCheck = false;
                        pendingBgRebuild = false;
                        lastKnownCtxTime = ctx.currentTime || 0;
                        lastClockCheckMs = performance.now();
                    }
                    resolve(ok);
                }).catch(() => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timeoutId);
                    activeResumePromise = null;
                    resolve(false);
                });
            } else {
                settled = true;
                clearTimeout(timeoutId);
                activeResumePromise = null;
                resolve(ctx.state === 'running');
            }
        } catch {
            if (!settled) {
                settled = true;
                clearTimeout(timeoutId);
                activeResumePromise = null;
                resolve(false);
            }
        }
    });

    activeResumePromise = p;
    return p;
}

function primeSilentOutput(ctx) {
    try {
        const buf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        src.connect(g);
        g.connect(ctx.destination);
        src.onended = () => safeDisconnect(src, g);
        src.start(0);
        if (ctx.state === 'running') {
            iosUnlocked = true;
        }
    } catch {
        // Ignore browser priming restrictions
    }
}

export const getSharedAudioContext = () => {
    const ctx = ensureContext(false);
    if (!ctx) return null;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        resumeContextOnce(ctx);
    }
    return ctx;
};

// Soft warm room impulse response — adds subtle natural air without metallic hiss/buzz on PC headphones
function createWarmRoomIR(ctx, durationSec = 0.14) {
    const length = Math.max(256, Math.floor(ctx.sampleRate * durationSec));
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        let smooth = 0;
        for (let i = 0; i < length; i++) {
            const env = Math.pow(1 - i / length, 3.4);
            const n = Math.random() * 2 - 1;
            // Low-pass smoothed noise = warm velvet room tail (no harsh high-frequency ring)
            smooth = smooth * 0.82 + n * 0.18;
            data[i] = smooth * env * 0.42;
        }
        [0.008, 0.021, 0.038].forEach((t, k) => {
            const idx = Math.min(length - 1, Math.floor(t * ctx.sampleRate));
            data[idx] += (k % 2 === 0 ? 0.16 : -0.11) * (ch === 0 ? 1 : 0.88);
        });
    }
    return ir;
}

// Transparent safety soft-clipper — strictly linear below ±0.65 so pure UI tones
// stay studio-clean on desktop headphones with zero harmonic distortion.
function makeSoftClipCurve() {
    const n = 1024;
    const knee = 0.65;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        const ax = Math.abs(x);
        if (ax <= knee) {
            curve[i] = x;
        } else {
            const excess = (ax - knee) / (1 - knee);
            curve[i] = Math.sign(x) * (knee + (1 - knee) * Math.tanh(excess * 1.15));
        }
    }
    return curve;
}

function getAudioGraph(ctx) {
    if (audioGraph && audioGraph.context === ctx) return audioGraph;

    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.96, ctx.currentTime);

    const wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.14, ctx.currentTime);

    const convolver = ctx.createConvolver();
    convolver.buffer = createWarmRoomIR(ctx, 0.14);

    const wetHighpass = ctx.createBiquadFilter();
    wetHighpass.type = 'highpass';
    wetHighpass.frequency.setValueAtTime(280, ctx.currentTime);

    const wetLowpass = ctx.createBiquadFilter();
    wetLowpass.type = 'lowpass';
    wetLowpass.frequency.setValueAtTime(2600, ctx.currentTime);

    const subGuard = ctx.createBiquadFilter();
    subGuard.type = 'highpass';
    subGuard.frequency.setValueAtTime(80, ctx.currentTime);

    const warmthCeiling = ctx.createBiquadFilter();
    warmthCeiling.type = 'lowpass';
    warmthCeiling.frequency.setValueAtTime(5200, ctx.currentTime);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-12, ctx.currentTime);
    comp.knee.setValueAtTime(24, ctx.currentTime);
    comp.ratio.setValueAtTime(1.8, ctx.currentTime);
    comp.attack.setValueAtTime(0.008, ctx.currentTime);
    comp.release.setValueAtTime(0.14, ctx.currentTime);

    // Safety limiter — prevents clipping when notifications/taps overlap
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-2.0, ctx.currentTime);
    limiter.knee.setValueAtTime(0, ctx.currentTime);
    limiter.ratio.setValueAtTime(18, ctx.currentTime);
    limiter.attack.setValueAtTime(0.003, ctx.currentTime);
    limiter.release.setValueAtTime(0.1, ctx.currentTime);

    const softClip = ctx.createWaveShaper();
    softClip.curve = makeSoftClipCurve();
    softClip.oversample = '2x';

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.95, ctx.currentTime);

    dryBus.connect(subGuard);
    wetBus.connect(convolver);
    convolver.connect(wetHighpass);
    wetHighpass.connect(wetLowpass);
    wetLowpass.connect(subGuard);

    subGuard.connect(warmthCeiling);
    warmthCeiling.connect(comp);
    comp.connect(limiter);
    limiter.connect(softClip);
    softClip.connect(masterGain);
    masterGain.connect(ctx.destination);

    audioGraph = { context: ctx, dryBus, wetBus };
    return audioGraph;
}

function routeToSpatialBus(ctx, sourceNode, { pan = 0, wetSend = 0.34, t0 = ctx.currentTime }) {
    const graph = getAudioGraph(ctx);
    const clampedPan = Math.max(-0.65, Math.min(0.65, pan));

    let panner = null;
    let sendGain = null;
    let outNode = sourceNode;

    if (typeof ctx.createStereoPanner === 'function' && Math.abs(clampedPan) > 0.005) {
        panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(clampedPan, t0);
        sourceNode.connect(panner);
        outNode = panner;
    }

    outNode.connect(graph.dryBus);

    if (wetSend > 0.005) {
        sendGain = ctx.createGain();
        sendGain.gain.setValueAtTime(Math.min(0.85, wetSend), t0);
        outNode.connect(sendGain);
        sendGain.connect(graph.wetBus);
    }

    return { panner, sendGain };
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
    if (!isRecordingSession && audioCtx) {
        // After mic capture ends on iOS, re-verify playback route on next tap
        iosUnlocked = false;
        needsHealthCheck = true;
    }
};

export const unlockAudio = (options = {}) => {
    const fromGesture = options === true || Boolean(options?.fromGesture);
    try {
        resetAudioSessionIfNeeded();
        const ctx = ensureContext(fromGesture);
        if (!ctx) return;

        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            resumeContextOnce(ctx).then((running) => {
                if (running && !iosUnlocked) {
                    primeSilentOutput(ctx);
                }
            });
            if (fromGesture && !iosUnlocked) {
                primeSilentOutput(ctx);
            }
            return;
        }

        if (!iosUnlocked || needsHealthCheck) {
            if (fromGesture) {
                primeSilentOutput(ctx);
            }
        }
    } catch {
        // Ignore browser audio restrictions
    }
};

if (typeof window !== 'undefined' && !listenersAttached) {
    listenersAttached = true;

    const gestureUnlock = (e) => {
        if (e && e.isTrusted === false) return;
        unlockAudio({ fromGesture: true });
    };

    window.addEventListener('pointerdown', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('touchstart', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('touchend', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('click', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('mousedown', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('keydown', gestureUnlock, { capture: true, passive: true });

    const markBackgrounded = () => {
        if (!lastBackgroundAt) lastBackgroundAt = Date.now();
        iosUnlocked = false;
        needsHealthCheck = true;
    };

    const handleForeground = (event) => {
        if (document.visibilityState && document.visibilityState !== 'visible') return;
        const bgDuration = lastBackgroundAt ? Date.now() - lastBackgroundAt : 0;
        lastBackgroundAt = 0;
        iosUnlocked = false;
        needsHealthCheck = true;
        if (event?.persisted || bgDuration >= LONG_BG_REBUILD_MS) {
            pendingBgRebuild = true;
        }
        resetAudioSessionIfNeeded();
        unlockAudio({ fromGesture: false });
    };

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            markBackgrounded();
        } else {
            handleForeground();
        }
    });
    window.addEventListener('pagehide', markBackgrounded);
    window.addEventListener('freeze', markBackgrounded);
    window.addEventListener('pageshow', handleForeground);
    window.addEventListener('resume', handleForeground);
    window.addEventListener('focus', handleForeground);
}

function clampFreq(f) {
    return Math.max(40, Math.min(8000, f));
}

function jitter(val, pct = 0.025) {
    return val * (1 + (Math.random() * 2 - 1) * pct);
}

// Warm tactile UI tap — clean pure sine/triangle core with smooth envelope
// (no harsh resonant whistles or buzzing harmonics on PC headphones or speakers).
function playCyberBlip(ctx, {
    startFreq = 460,
    endFreq = 220,
    type = 'sine',
    delay = 0,
    duration = 0.05,
    peakGain = 0.065,
    attack = 0.006,
    pan = 0,
    wetSend = 0.08,
    filterFreq = 2200,
    filterQ = 0.85,
    detune = 0,
} = {}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.02, duration);
    const f0 = clampFreq(jitter(startFreq, 0.012));
    const f1 = clampFreq(jitter(endFreq, 0.012));

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.78);
    if (detune) osc.detune.setValueAtTime(detune, t0);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(Math.min(1.6, Math.max(0.5, filterQ)), t0);
    filter.frequency.setValueAtTime(clampFreq(filterFreq), t0);

    const gain = ctx.createGain();
    const atk = Math.min(attack, dur * 0.35);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(filter);
    filter.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });

    osc.onended = () => safeDisconnect(osc, filter, gain, panner, sendGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
}

// Smooth glass bell chime — pure sine fundamental with gentle soft sine overtone
function playCyberTone(ctx, {
    freq,
    endFreq = null,
    delay = 0,
    duration = 0.2,
    peakGain = 0.055,
    attack = 0.008,
    harmonicMix = 0.16,
    type = 'sine',
    pan = 0,
    wetSend = 0.18,
}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.045, duration);
    const f0 = clampFreq(freq);
    const f1 = clampFreq(endFreq ?? freq);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
        osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.85);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + Math.min(attack, dur * 0.32));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    osc.onended = () => safeDisconnect(osc, gain, panner, sendGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);

    if (harmonicMix > 0.01) {
        // Pure sine octave overtone instead of harsh square buzz
        const hOsc = ctx.createOscillator();
        const hGain = ctx.createGain();
        hOsc.type = 'sine';
        hOsc.frequency.setValueAtTime(clampFreq(f0 * 2), t0);
        hOsc.detune.setValueAtTime(2.5, t0);
        hGain.gain.setValueAtTime(0.0001, t0);
        hGain.gain.linearRampToValueAtTime(peakGain * harmonicMix, t0 + Math.min(attack, dur * 0.28));
        hGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.52);
        hOsc.connect(hGain);
        const hRoute = routeToSpatialBus(ctx, hGain, { pan: pan * 0.6, wetSend: Math.min(0.28, wetSend + 0.06), t0 });
        hOsc.onended = () => safeDisconnect(hOsc, hGain, hRoute.panner, hRoute.sendGain);
        hOsc.start(t0);
        hOsc.stop(t0 + dur * 0.56 + 0.03);
    }
}

// Soft silk air glide — gentle low-mid filtered noise for subtle transitions
function playCyberNoise(ctx, {
    duration = 0.1,
    startFreq = 520,
    endFreq = 1800,
    peakGain = 0.018,
    delay = 0,
    pan = 0,
    q = 0.65,
}) {
    const dur = Math.max(0.03, duration);
    const len = Math.max(128, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let smooth = 0;
    for (let i = 0; i < len; i++) {
        const win = Math.sin((i / len) * Math.PI);
        smooth = smooth * 0.72 + (Math.random() * 2 - 1) * 0.28;
        data[i] = smooth * win;
    }

    const t0 = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(Math.min(1.2, q), t0);
    filter.frequency.setValueAtTime(clampFreq(startFreq), t0);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(endFreq), t0 + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + dur * 0.34);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend: 0.14, t0 });
    src.onended = () => safeDisconnect(src, filter, gain, panner, sendGain);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
}

function dispatchCyberPreset(ctx, type) {
    switch (type) {
        case 'click':
        case 'tap':
        case 'pop':
        case 'cyber_click':
        case 'soft_tap': {
            playCyberBlip(ctx, { startFreq: 480, endFreq: 210, duration: 0.042, peakGain: 0.068, attack: 0.005, filterFreq: 1600, wetSend: 0.06 });
            break;
        }

        case 'premium_tap': {
            playCyberBlip(ctx, { startFreq: 540, endFreq: 260, duration: 0.045, peakGain: 0.064, attack: 0.005, filterFreq: 2000, wetSend: 0.08 });
            playCyberTone(ctx, { freq: 1046.5, delay: 0.005, duration: 0.095, peakGain: 0.022, harmonicMix: 0.08, wetSend: 0.14 });
            break;
        }

        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            playCyberBlip(ctx, { startFreq: 340, endFreq: 490, duration: 0.052, peakGain: 0.062, attack: 0.006, filterFreq: 1800, wetSend: 0.08 });
            break;
        }

        case 'cyber_toggle_on': {
            playCyberTone(ctx, { freq: 523.25, duration: 0.09, peakGain: 0.048, harmonicMix: 0.1, pan: -0.08, wetSend: 0.14 });
            playCyberTone(ctx, { freq: 783.99, delay: 0.042, duration: 0.14, peakGain: 0.052, harmonicMix: 0.14, pan: 0.08, wetSend: 0.18 });
            break;
        }

        case 'cyber_toggle_off': {
            playCyberTone(ctx, { freq: 659.25, duration: 0.085, peakGain: 0.044, harmonicMix: 0.08, pan: 0.08, wetSend: 0.12 });
            playCyberTone(ctx, { freq: 440, delay: 0.042, duration: 0.12, peakGain: 0.042, harmonicMix: 0.06, pan: -0.08, wetSend: 0.12 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            [698.46, 880, 1046.5].forEach((f, i) => {
                playCyberTone(ctx, { freq: f, delay: i * 0.04, duration: 0.22, peakGain: 0.042, attack: 0.008, harmonicMix: 0.14, pan: (i - 1) * 0.14, wetSend: 0.22 });
            });
            break;
        }

        case 'cyber_unlike': {
            playCyberBlip(ctx, { startFreq: 440, endFreq: 260, duration: 0.058, peakGain: 0.048, filterFreq: 1400, wetSend: 0.08 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            playCyberBlip(ctx, { type: 'triangle', startFreq: 250, endFreq: 135, duration: 0.085, peakGain: 0.062, filterFreq: 680, wetSend: 0.08 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            playCyberNoise(ctx, { duration: 0.085, startFreq: 640, endFreq: 1700, peakGain: 0.016, pan: -0.1 });
            playCyberTone(ctx, { freq: 659.25, endFreq: 783.99, delay: 0.025, duration: 0.13, peakGain: 0.048, harmonicMix: 0.12, pan: 0.1, wetSend: 0.16 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            playCyberNoise(ctx, { duration: 0.065, startFreq: 720, endFreq: 1900, peakGain: 0.014 });
            playCyberTone(ctx, { freq: 783.99, duration: 0.09, peakGain: 0.046, harmonicMix: 0.1, pan: -0.06, wetSend: 0.16 });
            playCyberTone(ctx, { freq: 1046.5, delay: 0.04, duration: 0.17, peakGain: 0.044, harmonicMix: 0.14, pan: 0.08, wetSend: 0.2 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            playCyberNoise(ctx, { duration: 0.095, startFreq: 480, endFreq: 1800, peakGain: 0.017, pan: -0.08 });
            playCyberBlip(ctx, { startFreq: 420, endFreq: 640, delay: 0.015, duration: 0.055, peakGain: 0.046, filterFreq: 1600, wetSend: 0.1 });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            playCyberNoise(ctx, { duration: 0.09, startFreq: 1650, endFreq: 460, peakGain: 0.016, pan: 0.08 });
            playCyberBlip(ctx, { startFreq: 560, endFreq: 310, delay: 0.01, duration: 0.055, peakGain: 0.046, filterFreq: 1400, wetSend: 0.08 });
            break;
        }

        case 'logo_intro':
        case 'splash': {
            // Warm luxury chord swell (D4 · A4 · D5 · F#5) — pure sine warmth, zero buzz
            [293.66, 440, 587.33, 739.99].forEach((freq, i) => {
                playCyberTone(ctx, { freq, delay: 0.03 + i * 0.075, duration: 0.52, peakGain: 0.042, attack: 0.025, harmonicMix: 0.12, pan: (i - 1.5) * 0.18, wetSend: 0.28 });
            });
            break;
        }

        case 'success':
        case 'cyber_success':
        case 'magic':
        case 'post': {
            [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
                playCyberTone(ctx, { freq, delay: i * 0.048, duration: 0.18, peakGain: 0.044, attack: 0.008, harmonicMix: 0.12, pan: (i - 1.5) * 0.12, wetSend: 0.2 });
            });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            playCyberTone(ctx, { freq: 659.25, duration: 0.22, peakGain: 0.056, attack: 0.008, harmonicMix: 0.15, pan: -0.1, wetSend: 0.24 });
            playCyberTone(ctx, { freq: 987.77, delay: 0.09, duration: 0.3, peakGain: 0.048, attack: 0.01, harmonicMix: 0.14, pan: 0.1, wetSend: 0.28 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            playCyberNoise(ctx, { duration: 0.08, startFreq: 1400, endFreq: 380, peakGain: 0.016 });
            playCyberBlip(ctx, { type: 'triangle', startFreq: 310, endFreq: 130, duration: 0.09, peakGain: 0.06, filterFreq: 720, wetSend: 0.08 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            playCyberBlip(ctx, { type: 'triangle', startFreq: 210, endFreq: 165, duration: 0.085, peakGain: 0.062, attack: 0.008, filterFreq: 560, pan: -0.06, wetSend: 0.08 });
            playCyberBlip(ctx, { type: 'triangle', startFreq: 175, endFreq: 132, delay: 0.1, duration: 0.11, peakGain: 0.056, attack: 0.008, filterFreq: 480, pan: 0.06, wetSend: 0.08 });
            break;
        }

        case 'mic_start': {
            playCyberTone(ctx, { freq: 392, duration: 0.085, peakGain: 0.048, harmonicMix: 0.08, pan: -0.08, wetSend: 0.12 });
            playCyberTone(ctx, { freq: 587.33, delay: 0.045, duration: 0.12, peakGain: 0.05, harmonicMix: 0.1, pan: 0.08, wetSend: 0.15 });
            break;
        }

        case 'mic_stop': {
            playCyberTone(ctx, { freq: 587.33, duration: 0.085, peakGain: 0.046, harmonicMix: 0.08, pan: 0.08, wetSend: 0.12 });
            playCyberTone(ctx, { freq: 392, delay: 0.045, duration: 0.11, peakGain: 0.042, harmonicMix: 0.06, pan: -0.08, wetSend: 0.12 });
            break;
        }

        case 'cyber_scroll': {
            playCyberBlip(ctx, { startFreq: 950, endFreq: 600, duration: 0.018, peakGain: 0.012, attack: 0.003, filterFreq: 2200, wetSend: 0.04 });
            break;
        }

        case 'premium_logout': {
            playCyberTone(ctx, { freq: 587.33, endFreq: 220, duration: 0.36, peakGain: 0.044, attack: 0.014, harmonicMix: 0.08, pan: -0.08, wetSend: 0.24 });
            playCyberNoise(ctx, { duration: 0.16, startFreq: 1400, endFreq: 380, peakGain: 0.014, pan: 0.08 });
            break;
        }

        default: {
            playCyberBlip(ctx, { startFreq: 480, endFreq: 210, duration: 0.042, peakGain: 0.064, attack: 0.005, filterFreq: 1600, wetSend: 0.06 });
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
        const isInteractive = !NON_INTERACTIVE_SFX.has(key);

        const prev = typeCooldowns.get(key) || 0;
        if (now - prev < 55) return;
        // Global single-sound gate so overlapping React handlers never play TWO tap sounds on one click
        if (isInteractive && nowMs - lastSfxAt < 95) return;

        resetAudioSessionIfNeeded();
        const ctx = ensureContext(isInteractive);
        if (!ctx) return;

        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            const startedAt = nowMs;
            if (isInteractive && !iosUnlocked) {
                primeSilentOutput(ctx);
            }
            resumeContextOnce(ctx).then((running) => {
                if (!running) return;
                // Avoid playing stale delayed ghost taps if WebKit took too long to wake
                if (isInteractive && Date.now() - startedAt > 360) return;
                const playNowMs = Date.now();
                if (isInteractive && playNowMs - lastSfxAt < 95) return;
                typeCooldowns.set(key, performance.now());
                lastSfxAt = playNowMs;
                dispatchCyberPreset(ctx, key);
            });
            return;
        }

        typeCooldowns.set(key, now);
        lastSfxAt = nowMs;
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
        '[role="switch"]',
        '.cyber-link-card',
        '.founder-affiliation-badge',
        '.profile-tab-btn',
        '.settings-tab-btn',
        '.nav-drawer-item',
    ].join(',');

    // Strictly ONE listener on bubble-phase `click`:
    // React's own onClick fires FIRST on #root and sets lastSfxAt.
    // If React already played a sound, we skip. Otherwise play strictly ONE cyber tap.
    document.addEventListener(
        'click',
        (e) => {
            if (!e.isTrusted) return;
            const target = e.target;
            if (!target || target.nodeType !== 1) return;
            if (!isCyberAudioEnabled()) return;
            if (target.closest('.bubble-space-overlay')) return;
            if (target.closest('input, textarea, select, [contenteditable="true"]')) return;

            const el = target.closest(INTERACTIVE_SELECTOR);
            if (!el) return;
            if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;

            if (Date.now() - lastSfxAt < 180) return;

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
