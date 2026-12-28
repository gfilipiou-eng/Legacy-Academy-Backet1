// Cyber Futuristic Web Audio Engine (Desktop + iOS Safari + Android Chrome + PWA)
// Pure crystalline 2-operator FM holographic UI synth — sleek Tron / Vision Pro feel.
// Studio-clean on PC headphones/speakers & mobile: zero raw square/sawtooth buzz, zero white-noise fizz.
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

// Sleek holographic FM room reflection — silky crystalline space with zero harsh hiss on PC headphones
function createWarmRoomIR(ctx, durationSec = 0.16) {
    const length = Math.max(256, Math.floor(ctx.sampleRate * durationSec));
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        let smooth = 0;
        for (let i = 0; i < length; i++) {
            const env = Math.pow(1 - i / length, 3.0);
            const n = Math.random() * 2 - 1;
            smooth = smooth * 0.78 + n * 0.22;
            data[i] = smooth * env * 0.36;
        }
        // Subtle stereo holographic micro-taps
        [0.011, 0.024, 0.043, 0.068].forEach((t, k) => {
            const idx = Math.min(length - 1, Math.floor(t * ctx.sampleRate));
            data[idx] += (k % 2 === 0 ? 0.18 : -0.12) * (ch === 0 ? 1 : 0.86);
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

// Holographic 2-operator FM glass pulse — sleek futuristic cyber feel with zero harsh buzzing
function playHoloPulse(ctx, {
    startFreq = 660,
    endFreq = 1120,
    modRatio = 2.0,
    modIndex = 140,
    delay = 0,
    duration = 0.048,
    peakGain = 0.064,
    attack = 0.004,
    pan = 0,
    wetSend = 0.16,
    filterFreq = 3600,
} = {}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.02, duration);
    const f0 = clampFreq(jitter(startFreq, 0.01));
    const f1 = clampFreq(jitter(endFreq, 0.01));

    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
        carrier.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.72);
    }

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(clampFreq(f0 * modRatio), t0);
    if (Math.abs(f1 - f0) > 1) {
        mod.frequency.exponentialRampToValueAtTime(clampFreq(f1 * modRatio), t0 + dur * 0.72);
    }

    const modGain = ctx.createGain();
    const peakMod = Math.max(0, modIndex);
    modGain.gain.setValueAtTime(peakMod, t0);
    modGain.gain.exponentialRampToValueAtTime(0.01, t0 + dur * 0.55);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(clampFreq(filterFreq), t0);
    filter.Q.setValueAtTime(0.7, t0);

    const gain = ctx.createGain();
    const atk = Math.min(attack, dur * 0.3);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });

    carrier.onended = () => safeDisconnect(mod, modGain, carrier, filter, gain, panner, sendGain);
    mod.start(t0);
    carrier.start(t0);
    mod.stop(t0 + dur + 0.03);
    carrier.stop(t0 + dur + 0.03);
}

// Smooth crystalline cyber bell — dual pure sine oscillators with subtle holographic detune
function playHoloTone(ctx, {
    freq,
    endFreq = null,
    delay = 0,
    duration = 0.2,
    peakGain = 0.052,
    attack = 0.006,
    shimmerMix = 0.22,
    pan = 0,
    wetSend = 0.22,
}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.04, duration);
    const f0 = clampFreq(freq);
    const f1 = clampFreq(endFreq ?? freq);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
        osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.85);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + Math.min(attack, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    osc.onended = () => safeDisconnect(osc, gain, panner, sendGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);

    if (shimmerMix > 0.01) {
        const sOsc = ctx.createOscillator();
        const sGain = ctx.createGain();
        sOsc.type = 'sine';
        sOsc.frequency.setValueAtTime(clampFreq(f0 * 2), t0);
        sOsc.detune.setValueAtTime(4, t0);
        sGain.gain.setValueAtTime(0.0001, t0);
        sGain.gain.linearRampToValueAtTime(peakGain * shimmerMix, t0 + Math.min(attack, dur * 0.25));
        sGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.58);
        sOsc.connect(sGain);
        const sRoute = routeToSpatialBus(ctx, sGain, { pan: -pan * 0.6, wetSend: Math.min(0.34, wetSend + 0.08), t0 });
        sOsc.onended = () => safeDisconnect(sOsc, sGain, sRoute.panner, sRoute.sendGain);
        sOsc.start(t0);
        sOsc.stop(t0 + dur * 0.62 + 0.03);
    }
}

// Silky holographic phase-sweep — smooth air glide for drawers, modals & cyber transitions
function playHoloSweep(ctx, {
    duration = 0.1,
    startFreq = 580,
    endFreq = 2400,
    peakGain = 0.018,
    delay = 0,
    pan = 0,
    q = 0.9,
}) {
    const dur = Math.max(0.03, duration);
    const len = Math.max(128, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let smooth = 0;
    for (let i = 0; i < len; i++) {
        const win = Math.sin((i / len) * Math.PI);
        smooth = smooth * 0.68 + (Math.random() * 2 - 1) * 0.32;
        data[i] = smooth * win;
    }

    const t0 = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(Math.min(1.6, q), t0);
    filter.frequency.setValueAtTime(clampFreq(startFreq), t0);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(endFreq), t0 + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + dur * 0.32);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend: 0.2, t0 });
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
            // Sleek Vision-Pro / Tron holographic crystal tick
            playHoloPulse(ctx, { startFreq: 680, endFreq: 1180, modRatio: 2.0, modIndex: 150, duration: 0.042, peakGain: 0.064, attack: 0.003, filterFreq: 3400, wetSend: 0.14 });
            break;
        }

        case 'builder_tap': {
            // Precision futuristic studio click for Website Builder controls
            playHoloPulse(ctx, { startFreq: 620, endFreq: 1080, modRatio: 3.0, modIndex: 120, duration: 0.046, peakGain: 0.06, attack: 0.003, filterFreq: 3600, wetSend: 0.18 });
            playHoloTone(ctx, { freq: 1318.5, delay: 0.008, duration: 0.075, peakGain: 0.018, shimmerMix: 0.14, wetSend: 0.18 });
            break;
        }

        case 'premium_tap': {
            // Luminous dual-harmonic futuristic tap for cards, links & tabs
            playHoloPulse(ctx, { startFreq: 760, endFreq: 1380, modRatio: 2.0, modIndex: 165, duration: 0.048, peakGain: 0.062, attack: 0.003, filterFreq: 3800, wetSend: 0.18 });
            playHoloTone(ctx, { freq: 1760, delay: 0.007, duration: 0.11, peakGain: 0.022, shimmerMix: 0.18, wetSend: 0.24 });
            break;
        }

        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            playHoloPulse(ctx, { startFreq: 520, endFreq: 940, modRatio: 1.5, modIndex: 125, duration: 0.052, peakGain: 0.06, attack: 0.004, filterFreq: 3200, wetSend: 0.16 });
            break;
        }

        case 'cyber_toggle_on': {
            playHoloPulse(ctx, { startFreq: 587.33, endFreq: 880, modRatio: 2.0, modIndex: 130, duration: 0.052, peakGain: 0.056, pan: -0.1, wetSend: 0.18 });
            playHoloTone(ctx, { freq: 1174.66, delay: 0.04, duration: 0.14, peakGain: 0.042, shimmerMix: 0.22, pan: 0.1, wetSend: 0.24 });
            break;
        }

        case 'cyber_toggle_off': {
            playHoloPulse(ctx, { startFreq: 880, endFreq: 523.25, modRatio: 2.0, modIndex: 110, duration: 0.052, peakGain: 0.05, pan: 0.1, wetSend: 0.14 });
            playHoloPulse(ctx, { startFreq: 587.33, endFreq: 349.23, delay: 0.038, modRatio: 1.5, modIndex: 80, duration: 0.068, peakGain: 0.044, pan: -0.1, filterFreq: 2000, wetSend: 0.12 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            // Luminous holographic E major shimmer
            [659.25, 830.61, 987.77, 1318.51].forEach((f, i) => {
                playHoloTone(ctx, { freq: f, delay: i * 0.034, duration: 0.22, peakGain: 0.038, attack: 0.006, shimmerMix: 0.2, pan: (i - 1.5) * 0.14, wetSend: 0.26 });
            });
            break;
        }

        case 'cyber_unlike': {
            playHoloPulse(ctx, { startFreq: 680, endFreq: 380, modRatio: 1.5, modIndex: 90, duration: 0.06, peakGain: 0.048, filterFreq: 2000, wetSend: 0.12 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            playHoloPulse(ctx, { startFreq: 320, endFreq: 138, modRatio: 1.5, modIndex: 140, duration: 0.085, peakGain: 0.06, filterFreq: 980, wetSend: 0.12 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            playHoloSweep(ctx, { duration: 0.09, startFreq: 640, endFreq: 2400, peakGain: 0.017, pan: -0.12 });
            playHoloPulse(ctx, { startFreq: 740, endFreq: 1180, delay: 0.025, modRatio: 2.0, modIndex: 130, duration: 0.06, peakGain: 0.052, pan: 0.12, wetSend: 0.2 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            playHoloSweep(ctx, { duration: 0.07, startFreq: 800, endFreq: 2600, peakGain: 0.015 });
            playHoloPulse(ctx, { startFreq: 740, endFreq: 1108.73, modRatio: 2.0, modIndex: 120, duration: 0.05, peakGain: 0.05, pan: -0.08, wetSend: 0.18 });
            playHoloTone(ctx, { freq: 1318.51, delay: 0.04, duration: 0.17, peakGain: 0.04, shimmerMix: 0.2, pan: 0.08, wetSend: 0.24 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            playHoloSweep(ctx, { duration: 0.105, startFreq: 520, endFreq: 2600, peakGain: 0.019, pan: -0.1 });
            playHoloPulse(ctx, { startFreq: 560, endFreq: 1120, delay: 0.014, modRatio: 2.0, modIndex: 135, duration: 0.058, peakGain: 0.05, pan: 0.1, filterFreq: 3400, wetSend: 0.2 });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            playHoloSweep(ctx, { duration: 0.095, startFreq: 2300, endFreq: 480, peakGain: 0.017, pan: 0.1 });
            playHoloPulse(ctx, { startFreq: 920, endFreq: 460, delay: 0.012, modRatio: 1.5, modIndex: 110, duration: 0.058, peakGain: 0.048, pan: -0.1, filterFreq: 2400, wetSend: 0.14 });
            break;
        }

        case 'logo_intro':
        case 'splash': {
            // Cinematic futuristic Legacy chord swell (D4 · A4 · D5 · F#5 · A5)
            [293.66, 440, 587.33, 739.99, 880].forEach((freq, i) => {
                playHoloTone(ctx, { freq, delay: 0.03 + i * 0.068, duration: 0.56, peakGain: 0.038, attack: 0.022, shimmerMix: 0.2, pan: (i - 2) * 0.16, wetSend: 0.3 });
            });
            playHoloSweep(ctx, { duration: 0.36, startFreq: 480, endFreq: 2400, peakGain: 0.014, delay: 0.02 });
            break;
        }

        case 'success':
        case 'cyber_success':
        case 'magic':
        case 'post': {
            // Verified uplink futuristic arpeggio
            [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
                playHoloPulse(ctx, { startFreq: freq * 0.88, endFreq: freq, delay: i * 0.044, modRatio: 2.0, modIndex: 110, duration: 0.14, peakGain: 0.046, pan: (i - 1.5) * 0.14, filterFreq: 4000, wetSend: 0.24 });
            });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            // Sleek futuristic sonar double-ping
            playHoloTone(ctx, { freq: 880, duration: 0.2, peakGain: 0.052, attack: 0.006, shimmerMix: 0.24, pan: -0.1, wetSend: 0.28 });
            playHoloTone(ctx, { freq: 1318.51, delay: 0.085, duration: 0.28, peakGain: 0.046, attack: 0.007, shimmerMix: 0.24, pan: 0.1, wetSend: 0.3 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            playHoloSweep(ctx, { duration: 0.09, startFreq: 2000, endFreq: 400, peakGain: 0.018 });
            playHoloPulse(ctx, { startFreq: 520, endFreq: 165, modRatio: 1.5, modIndex: 160, duration: 0.095, peakGain: 0.058, filterFreq: 1100, wetSend: 0.14 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            // Calm futuristic denial pulse (smooth low FM, zero Atari buzz)
            playHoloPulse(ctx, { startFreq: 250, endFreq: 185, modRatio: 1.5, modIndex: 130, duration: 0.09, peakGain: 0.06, filterFreq: 760, pan: -0.06, wetSend: 0.12 });
            playHoloPulse(ctx, { startFreq: 200, endFreq: 145, delay: 0.1, modRatio: 1.5, modIndex: 115, duration: 0.12, peakGain: 0.054, filterFreq: 680, pan: 0.06, wetSend: 0.12 });
            break;
        }

        case 'mic_start': {
            playHoloPulse(ctx, { startFreq: 520, endFreq: 880, modRatio: 2.0, modIndex: 110, duration: 0.06, peakGain: 0.05, pan: -0.08, wetSend: 0.18 });
            playHoloTone(ctx, { freq: 1174.66, delay: 0.045, duration: 0.12, peakGain: 0.036, shimmerMix: 0.18, pan: 0.08, wetSend: 0.22 });
            break;
        }

        case 'mic_stop': {
            playHoloTone(ctx, { freq: 880, duration: 0.08, peakGain: 0.044, shimmerMix: 0.12, pan: 0.08, wetSend: 0.16 });
            playHoloPulse(ctx, { startFreq: 640, endFreq: 380, delay: 0.045, modRatio: 1.5, modIndex: 90, duration: 0.075, peakGain: 0.044, pan: -0.08, wetSend: 0.14 });
            break;
        }

        case 'cyber_scroll': {
            playHoloPulse(ctx, { startFreq: 1180, endFreq: 1580, modRatio: 2.0, modIndex: 90, duration: 0.018, peakGain: 0.012, attack: 0.002, filterFreq: 3200, wetSend: 0.06 });
            break;
        }

        case 'premium_logout': {
            playHoloTone(ctx, { freq: 739.99, endFreq: 220, duration: 0.36, peakGain: 0.044, attack: 0.012, shimmerMix: 0.16, pan: -0.08, wetSend: 0.28 });
            playHoloSweep(ctx, { duration: 0.22, startFreq: 1900, endFreq: 380, peakGain: 0.015, pan: 0.08 });
            break;
        }

        default: {
            playHoloPulse(ctx, { startFreq: 680, endFreq: 1180, modRatio: 2.0, modIndex: 150, duration: 0.042, peakGain: 0.062, attack: 0.003, filterFreq: 3400, wetSend: 0.14 });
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
        '[role="option"]',
        '[role="menuitem"]',
        'summary',
        'select',
        'label[for]',
        '.website-builder-panel label',
        '.cyber-link-card',
        '.founder-affiliation-badge',
        '.profile-tab-btn',
        '.settings-tab-btn',
        '.nav-drawer-item',
    ].join(',');

    // Capture-phase listener guarantees every button across the entire app AND Website Builder
    // plays a cyber futuristic tap even if a handler calls e.stopPropagation().
    // A tiny 14ms check lets React handlers that emit a custom SFX (like success/toggle/open) win cleanly.
    document.addEventListener(
        'click',
        (e) => {
            if (!e.isTrusted) return;
            const target = e.target;
            if (!target || target.nodeType !== 1) return;
            if (!isCyberAudioEnabled()) return;
            if (target.closest('.bubble-space-overlay')) return;
            if (target.closest('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]')) return;

            const el = target.closest(INTERACTIVE_SELECTOR);
            if (!el) return;
            if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;

            const clickAt = Date.now();
            unlockAudio({ fromGesture: true });

            const inBuilder = Boolean(el.closest('.website-builder-panel') || el.closest('[data-website-builder="true"]'));
            const isCardOrLink =
                el.tagName === 'A' ||
                el.classList.contains('cyber-link-card') ||
                el.classList.contains('founder-affiliation-badge') ||
                el.getAttribute('role') === 'tab';

            setTimeout(() => {
                if (lastSfxAt >= clickAt - 20 || Date.now() - lastSfxAt < 180) return;
                playSound(inBuilder ? 'builder_tap' : (isCardOrLink ? 'premium_tap' : 'soft_tap'));
            }, 14);
        },
        true
    );
};

export const playCyberSFX = playSound;

export const explodeEffect = () => playSound('cyber_success');
export const cyberDeleteEffect = () => playSound('cyber_delete');
