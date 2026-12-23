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

// Tiny, bright "cyber" impulse response for crisp metallic digital reflections
function createCyberIR(ctx, durationSec = 0.1) {
    const length = Math.max(256, Math.floor(ctx.sampleRate * durationSec));
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        let prev = 0;
        for (let i = 0; i < length; i++) {
            const env = Math.pow(1 - i / length, 2.6);
            const n = Math.random() * 2 - 1;
            // First-difference brightens the tail → metallic cyber shimmer
            const bright = n - prev * 0.55;
            prev = n;
            data[i] = bright * env * 0.5;
        }
        [0.006, 0.017, 0.031].forEach((t, k) => {
            const idx = Math.min(length - 1, Math.floor(t * ctx.sampleRate));
            data[idx] += (k % 2 === 0 ? 0.34 : -0.26) * (ch === 0 ? 1 : 0.85);
        });
    }
    return ir;
}

// tanh soft-clip curve — rounds the final peaks so stacked voices can never turn
// into digital "burning"/tearing distortion, no matter how many play at once.
function makeSoftClipCurve() {
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * 1.12);
    }
    return curve;
}

function getAudioGraph(ctx) {
    if (audioGraph && audioGraph.context === ctx) return audioGraph;

    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.92, ctx.currentTime);

    const wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.18, ctx.currentTime);

    const convolver = ctx.createConvolver();
    convolver.buffer = createCyberIR(ctx, 0.1);

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'highpass';
    wetFilter.frequency.setValueAtTime(700, ctx.currentTime);

    const subGuard = ctx.createBiquadFilter();
    subGuard.type = 'highpass';
    subGuard.frequency.setValueAtTime(110, ctx.currentTime);

    const warmthCeiling = ctx.createBiquadFilter();
    warmthCeiling.type = 'lowpass';
    warmthCeiling.frequency.setValueAtTime(6800, ctx.currentTime);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-14, ctx.currentTime);
    comp.knee.setValueAtTime(20, ctx.currentTime);
    comp.ratio.setValueAtTime(2.4, ctx.currentTime);
    comp.attack.setValueAtTime(0.004, ctx.currentTime);
    comp.release.setValueAtTime(0.12, ctx.currentTime);

    // Safety limiter — catches loud stacks so the output stays clean on every speaker
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-2.5, ctx.currentTime);
    limiter.knee.setValueAtTime(0, ctx.currentTime);
    limiter.ratio.setValueAtTime(20, ctx.currentTime);
    limiter.attack.setValueAtTime(0.002, ctx.currentTime);
    limiter.release.setValueAtTime(0.09, ctx.currentTime);

    // Soft clipper — removes any residual harsh peaks (anti "burning" distortion)
    const softClip = ctx.createWaveShaper();
    softClip.curve = makeSoftClipCurve();
    softClip.oversample = '2x';

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.82, ctx.currentTime);

    dryBus.connect(subGuard);
    wetBus.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(subGuard);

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

// Crisp cyber blip — short digital stab with a fast pitch sweep and a bandpass bite.
// Uses a triangle core + gentle bandpass so it stays clean and non-fatiguing on PC
// speakers/headphones (a raw square + high-Q bandpass sounds harsh/"burning").
function playCyberBlip(ctx, {
    startFreq = 880,
    endFreq = 1400,
    type = 'triangle',
    delay = 0,
    duration = 0.06,
    peakGain = 0.05,
    attack = 0.004,
    pan = 0,
    wetSend = 0.16,
    filterFreq = 2000,
    filterQ = 3,
    detune = 0,
} = {}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.02, duration);
    const f0 = clampFreq(jitter(startFreq, 0.02));
    const f1 = clampFreq(jitter(endFreq, 0.02));

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.7);
    if (detune) osc.detune.setValueAtTime(detune, t0);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    // Cap the resonance: high Q values are what make blips sound buzzy/harsh.
    filter.Q.setValueAtTime(Math.min(4, Math.max(0.6, filterQ)), t0);
    filter.frequency.setValueAtTime(clampFreq(filterFreq), t0);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(Math.max(filterFreq * 0.7, f1 * 1.5)), t0 + dur);

    // Post tone-shaper: keeps the "cyber" bite but shaves harsh buzzing harmonics.
    const shave = ctx.createBiquadFilter();
    shave.type = 'lowpass';
    shave.frequency.setValueAtTime(clampFreq(Math.min(filterFreq * 1.8, 5600)), t0);

    const gain = ctx.createGain();
    const atk = Math.min(attack, dur * 0.3);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(filter);
    filter.connect(shave);
    shave.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });

    osc.onended = () => safeDisconnect(osc, filter, shave, gain, panner, sendGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
}

// Bright cyber chime — triangle core with a faint squared harmonic for a synth-tone feel
function playCyberTone(ctx, {
    freq,
    endFreq = null,
    delay = 0,
    duration = 0.18,
    peakGain = 0.042,
    attack = 0.005,
    harmonicMix = 0.2,
    type = 'triangle',
    pan = 0,
    wetSend = 0.22,
}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.04, duration);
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
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + Math.min(attack, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    osc.onended = () => safeDisconnect(osc, gain, panner, sendGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);

    if (harmonicMix > 0.01) {
        const hOsc = ctx.createOscillator();
        const hGain = ctx.createGain();
        hOsc.type = 'square';
        hOsc.frequency.setValueAtTime(clampFreq(f0 * 2), t0);
        hOsc.detune.setValueAtTime(6, t0);
        hGain.gain.setValueAtTime(0.0001, t0);
        hGain.gain.linearRampToValueAtTime(peakGain * harmonicMix, t0 + Math.min(attack, dur * 0.25));
        hGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.5);
        hOsc.connect(hGain);
        const hRoute = routeToSpatialBus(ctx, hGain, { pan: pan * 0.7, wetSend: Math.min(0.4, wetSend + 0.08), t0 });
        hOsc.onended = () => safeDisconnect(hOsc, hGain, hRoute.panner, hRoute.sendGain);
        hOsc.start(t0);
        hOsc.stop(t0 + dur * 0.55 + 0.03);
    }
}

// Airy cyber sweep — filtered noise with a fast frequency glide for whooshes / open-close
function playCyberNoise(ctx, {
    duration = 0.12,
    startFreq = 700,
    endFreq = 3400,
    peakGain = 0.028,
    delay = 0,
    pan = 0,
    q = 0.9,
}) {
    const dur = Math.max(0.03, duration);
    const len = Math.max(128, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
        const win = Math.sin((i / len) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * win;
    }

    const t0 = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(clampFreq(startFreq), t0);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(endFreq), t0 + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + dur * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend: 0.28, t0 });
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
            playCyberBlip(ctx, { startFreq: 900, endFreq: 1500, duration: 0.05, peakGain: 0.05, filterFreq: 2600, filterQ: 7 });
            break;
        }

        case 'premium_tap': {
            playCyberBlip(ctx, { startFreq: 1150, endFreq: 1900, duration: 0.052, peakGain: 0.052, filterFreq: 3000, filterQ: 8 });
            playCyberTone(ctx, { freq: 1760, delay: 0.006, duration: 0.12, peakGain: 0.026, wetSend: 0.28 });
            break;
        }

        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            playCyberBlip(ctx, { startFreq: 720, endFreq: 1180, duration: 0.055, peakGain: 0.048, filterFreq: 2200, filterQ: 6.5 });
            break;
        }

        case 'cyber_toggle_on': {
            playCyberBlip(ctx, { startFreq: 680, endFreq: 1180, duration: 0.05, peakGain: 0.046, pan: -0.12 });
            playCyberBlip(ctx, { startFreq: 1180, endFreq: 1760, delay: 0.045, duration: 0.06, peakGain: 0.05, pan: 0.12, filterFreq: 3400 });
            break;
        }

        case 'cyber_toggle_off': {
            playCyberBlip(ctx, { startFreq: 1180, endFreq: 760, duration: 0.05, peakGain: 0.044, pan: 0.12 });
            playCyberBlip(ctx, { startFreq: 820, endFreq: 480, delay: 0.045, duration: 0.062, peakGain: 0.042, pan: -0.12, filterFreq: 1900 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            [1046.5, 1318.5, 1568].forEach((f, i) => {
                playCyberBlip(ctx, { startFreq: f * 0.8, endFreq: f, delay: i * 0.045, duration: 0.07, peakGain: 0.04, pan: (i - 1) * 0.16, filterFreq: f * 2.2 });
            });
            playCyberTone(ctx, { freq: 1568, delay: 0.05, duration: 0.24, peakGain: 0.032, pan: 0.14, wetSend: 0.34 });
            break;
        }

        case 'cyber_unlike': {
            playCyberBlip(ctx, { startFreq: 980, endFreq: 620, duration: 0.06, peakGain: 0.04, wetSend: 0.16 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            playCyberBlip(ctx, { type: 'sawtooth', startFreq: 520, endFreq: 240, duration: 0.09, peakGain: 0.046, filterFreq: 1400, filterQ: 5 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            playCyberNoise(ctx, { duration: 0.09, startFreq: 900, endFreq: 3200, peakGain: 0.022, pan: -0.16 });
            playCyberBlip(ctx, { startFreq: 760, endFreq: 1240, delay: 0.03, duration: 0.06, peakGain: 0.044, pan: 0.16, filterFreq: 3000 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            playCyberNoise(ctx, { duration: 0.08, startFreq: 1200, endFreq: 3600, peakGain: 0.02 });
            playCyberBlip(ctx, { startFreq: 880, endFreq: 1320, duration: 0.055, peakGain: 0.044, pan: -0.08 });
            playCyberTone(ctx, { freq: 1318.5, delay: 0.04, duration: 0.16, peakGain: 0.03, pan: 0.12 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            playCyberNoise(ctx, { duration: 0.11, startFreq: 620, endFreq: 3600, peakGain: 0.024, pan: -0.12 });
            playCyberBlip(ctx, { startFreq: 720, endFreq: 1320, delay: 0.02, duration: 0.06, peakGain: 0.042, pan: 0.1, filterFreq: 3200 });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            playCyberNoise(ctx, { duration: 0.1, startFreq: 3200, endFreq: 620, peakGain: 0.022, pan: 0.1 });
            playCyberBlip(ctx, { startFreq: 1040, endFreq: 560, delay: 0.015, duration: 0.06, peakGain: 0.04, pan: -0.08, filterFreq: 2200 });
            break;
        }

        case 'logo_intro':
        case 'splash': {
            [659.25, 987.77, 1318.51, 1567.98].forEach((freq, i) => {
                playCyberTone(ctx, { freq, delay: 0.03 + i * 0.07, duration: 0.42, peakGain: 0.03, attack: 0.012, harmonicMix: 0.22, pan: (i - 1.5) * 0.2, wetSend: 0.4 });
            });
            break;
        }

        case 'success':
        case 'cyber_success':
        case 'magic':
        case 'post': {
            [783.99, 1046.5, 1318.51, 1567.98].forEach((freq, i) => {
                playCyberBlip(ctx, { startFreq: freq * 0.85, endFreq: freq, delay: i * 0.05, duration: 0.085, peakGain: 0.04, pan: (i - 1.5) * 0.16, filterFreq: freq * 2.2 });
            });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            playCyberTone(ctx, { freq: 1046.5, duration: 0.2, peakGain: 0.036, pan: -0.14, wetSend: 0.32 });
            playCyberTone(ctx, { freq: 1567.98, delay: 0.085, duration: 0.26, peakGain: 0.032, pan: 0.14, wetSend: 0.36 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            playCyberNoise(ctx, { duration: 0.09, startFreq: 2600, endFreq: 500, peakGain: 0.024 });
            playCyberBlip(ctx, { type: 'sawtooth', startFreq: 620, endFreq: 180, duration: 0.1, peakGain: 0.046, filterFreq: 1200, filterQ: 5 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            playCyberBlip(ctx, { type: 'square', startFreq: 300, endFreq: 220, duration: 0.09, peakGain: 0.044, filterFreq: 900, filterQ: 5, pan: -0.08 });
            playCyberBlip(ctx, { type: 'square', startFreq: 240, endFreq: 170, delay: 0.095, duration: 0.11, peakGain: 0.04, filterFreq: 800, filterQ: 5, pan: 0.08 });
            break;
        }

        case 'mic_start': {
            playCyberBlip(ctx, { startFreq: 700, endFreq: 1180, duration: 0.055, peakGain: 0.044, pan: -0.1 });
            playCyberBlip(ctx, { startFreq: 1040, endFreq: 1620, delay: 0.05, duration: 0.06, peakGain: 0.046, pan: 0.1, filterFreq: 3400 });
            break;
        }

        case 'mic_stop': {
            playCyberBlip(ctx, { startFreq: 1180, endFreq: 700, duration: 0.055, peakGain: 0.042, pan: 0.1 });
            playCyberBlip(ctx, { startFreq: 880, endFreq: 520, delay: 0.05, duration: 0.058, peakGain: 0.04, pan: -0.1, filterFreq: 1900 });
            break;
        }

        case 'cyber_scroll': {
            playCyberBlip(ctx, { startFreq: 1500, endFreq: 2100, duration: 0.022, peakGain: 0.014, attack: 0.002, filterFreq: 3600, filterQ: 9, wetSend: 0.1 });
            break;
        }

        case 'premium_logout': {
            playCyberTone(ctx, { freq: 1046.5, endFreq: 261.63, duration: 0.34, peakGain: 0.032, attack: 0.01, pan: -0.1, wetSend: 0.34 });
            playCyberNoise(ctx, { duration: 0.18, startFreq: 2600, endFreq: 500, peakGain: 0.02, pan: 0.1 });
            break;
        }

        default: {
            playCyberBlip(ctx, { startFreq: 900, endFreq: 1400, duration: 0.05, peakGain: 0.048, filterFreq: 2600, filterQ: 7 });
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
