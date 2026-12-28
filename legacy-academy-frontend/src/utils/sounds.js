// Cyber Time-Travel Web Audio Engine (Desktop + Mac + iOS Safari + Android Chrome + PWA)
// Pure studio-clean chrono-warp synth: silky time-dilation pitch glides, reverse-envelope swells,
// wide stereo ping-pong temporal echo, and precision watch-dial ticks.
// Zero Convolver FFT stutter, zero WaveShaper crackle, zero FM harshness, zero slapback comb-filter.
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

// Wide stereo temporal ping-pong echo (98ms L / 162ms R, heavily low-passed at 2100Hz).
// Eliminates the hollow 52ms mono slapback ring while giving true cinematic time-travel space.
function getAudioGraph(ctx) {
    if (audioGraph && audioGraph.context === ctx) return audioGraph;

    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(1.0, ctx.currentTime);

    const wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.22, ctx.currentTime);

    const delayL = ctx.createDelay(0.5);
    delayL.delayTime.setValueAtTime(0.098, ctx.currentTime);

    const delayR = ctx.createDelay(0.5);
    delayR.delayTime.setValueAtTime(0.162, ctx.currentTime);

    const fbL = ctx.createGain();
    fbL.gain.setValueAtTime(0.22, ctx.currentTime);

    const fbR = ctx.createGain();
    fbR.gain.setValueAtTime(0.2, ctx.currentTime);

    const wetFilterL = ctx.createBiquadFilter();
    wetFilterL.type = 'lowpass';
    wetFilterL.frequency.setValueAtTime(2100, ctx.currentTime);

    const wetFilterR = ctx.createBiquadFilter();
    wetFilterR.type = 'lowpass';
    wetFilterR.frequency.setValueAtTime(1900, ctx.currentTime);

    const panL = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    const panR = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panL) panL.pan.setValueAtTime(-0.55, ctx.currentTime);
    if (panR) panR.pan.setValueAtTime(0.55, ctx.currentTime);

    const subGuard = ctx.createBiquadFilter();
    subGuard.type = 'highpass';
    subGuard.frequency.setValueAtTime(85, ctx.currentTime);

    const warmthCeiling = ctx.createBiquadFilter();
    warmthCeiling.type = 'lowpass';
    warmthCeiling.frequency.setValueAtTime(5200, ctx.currentTime);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-10, ctx.currentTime);
    limiter.knee.setValueAtTime(28, ctx.currentTime);
    limiter.ratio.setValueAtTime(2.6, ctx.currentTime);
    limiter.attack.setValueAtTime(0.008, ctx.currentTime);
    limiter.release.setValueAtTime(0.16, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.86, ctx.currentTime);

    // Ping-pong cross-feedback loop for airy sci-fi time-echo tail
    dryBus.connect(subGuard);

    wetBus.connect(delayL);
    delayL.connect(wetFilterL);
    wetFilterL.connect(fbL);
    fbL.connect(delayR);
    delayR.connect(wetFilterR);
    wetFilterR.connect(fbR);
    fbR.connect(delayL);

    if (panL && panR) {
        wetFilterL.connect(panL);
        panL.connect(subGuard);
        wetFilterR.connect(panR);
        panR.connect(subGuard);
    } else {
        wetFilterL.connect(subGuard);
        wetFilterR.connect(subGuard);
    }

    subGuard.connect(warmthCeiling);
    warmthCeiling.connect(limiter);
    limiter.connect(masterGain);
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

// Chrono-Warp glide — smooth pure sine time-dilation sweep with optional reverse-time swell
// and lush stereo detuned harmonic (Interstellar / Tenet / Tron Legacy feel, zero crackle).
function playChronoWarp(ctx, {
    startFreq = 392,
    endFreq = 587.33,
    delay = 0,
    duration = 0.14,
    peakGain = 0.058,
    attack = null,
    reverseSwell = false,
    harmonicRatio = 1.5,
    harmonicMix = 0.24,
    detuneCents = 5,
    pan = 0,
    wetSend = 0.34,
    filterFreq = 3600,
} = {}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.05, duration);
    const f0 = clampFreq(jitter(startFreq, 0.004));
    const f1 = clampFreq(jitter(endFreq, 0.004));
    const atk = Math.max(0.008, Math.min(attack ?? (reverseSwell ? dur * 0.62 : 0.014), dur * 0.72));
    const tailEnd = t0 + dur;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
        osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * (reverseSwell ? 0.92 : 0.78));
    }

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(clampFreq(reverseSwell ? filterFreq * 0.45 : filterFreq), t0);
    if (reverseSwell) {
        lp.frequency.exponentialRampToValueAtTime(clampFreq(filterFreq), t0 + atk);
    }
    lp.Q.setValueAtTime(0.6, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    if (reverseSwell) {
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0005, peakGain), t0 + atk);
        gain.gain.exponentialRampToValueAtTime(0.0001, tailEnd);
    } else {
        gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + atk);
        gain.gain.exponentialRampToValueAtTime(0.0001, tailEnd);
    }

    osc.connect(lp);
    lp.connect(gain);
    const { panner, sendGain } = routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    osc.onended = () => safeDisconnect(osc, lp, gain, panner, sendGain);
    osc.start(t0);
    osc.stop(tailEnd + 0.04);

    if (harmonicMix > 0.01) {
        const hOsc = ctx.createOscillator();
        hOsc.type = 'sine';
        hOsc.frequency.setValueAtTime(clampFreq(f0 * harmonicRatio), t0);
        if (Math.abs(f1 - f0) > 1) {
            hOsc.frequency.exponentialRampToValueAtTime(clampFreq(f1 * harmonicRatio), t0 + dur * 0.85);
        }
        if (detuneCents) hOsc.detune.setValueAtTime(detuneCents, t0);

        const hGain = ctx.createGain();
        hGain.gain.setValueAtTime(0.0001, t0);
        const hPeak = Math.max(0.0004, peakGain * harmonicMix);
        if (reverseSwell) {
            hGain.gain.exponentialRampToValueAtTime(hPeak, t0 + atk);
        } else {
            hGain.gain.linearRampToValueAtTime(hPeak, t0 + Math.min(atk + 0.006, dur * 0.5));
        }
        hGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.92);

        hOsc.connect(hGain);
        const hRoute = routeToSpatialBus(ctx, hGain, { pan: -pan * 0.7 || 0.14, wetSend: Math.min(0.6, wetSend + 0.12), t0 });
        hOsc.onended = () => safeDisconnect(hOsc, hGain, hRoute.panner, hRoute.sendGain);
        hOsc.start(t0);
        hOsc.stop(tailEnd + 0.04);
    }
}

// Precision Chrono-Dial Tick — clean futuristic watch/portal click with soft rounded envelope
function playChronoTick(ctx, {
    freq = 659.25,
    endFreq = 493.88,
    delay = 0,
    duration = 0.068,
    peakGain = 0.066,
    pan = 0,
    wetSend = 0.22,
} = {}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.036, duration);
    const f0 = clampFreq(jitter(freq, 0.005));
    const f1 = clampFreq(jitter(endFreq, 0.005));

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.65);

    const over = ctx.createOscillator();
    over.type = 'sine';
    over.frequency.setValueAtTime(clampFreq(f0 * 2), t0);
    over.detune.setValueAtTime(3.5, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.0001, t0);
    oGain.gain.linearRampToValueAtTime(Math.max(0.0004, peakGain * 0.26), t0 + 0.006);
    oGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.58);

    osc.connect(gain);
    over.connect(oGain);
    const r1 = routeToSpatialBus(ctx, gain, { pan, wetSend, t0 });
    const r2 = routeToSpatialBus(ctx, oGain, { pan: -pan * 0.5, wetSend: Math.min(0.45, wetSend + 0.08), t0 });

    osc.onended = () => safeDisconnect(osc, over, gain, oGain, r1.panner, r1.sendGain, r2.panner, r2.sendGain);
    osc.start(t0);
    over.start(t0);
    osc.stop(t0 + dur + 0.03);
    over.stop(t0 + dur * 0.62 + 0.03);
}

// Wide stereo temporal chord shimmer — lush cinematic time-portal bloom
function playChronoShimmer(ctx, {
    freqs = [293.66, 440, 587.33, 739.99],
    stagger = 0.05,
    duration = 0.42,
    peakGain = 0.038,
    reverse = false,
    wetSend = 0.42,
} = {}) {
    const mid = (freqs.length - 1) / 2;
    freqs.forEach((f, i) => {
        playChronoWarp(ctx, {
            startFreq: reverse ? f * 1.12 : f * 0.94,
            endFreq: f,
            delay: i * stagger,
            duration,
            peakGain,
            reverseSwell: reverse,
            harmonicRatio: 2.0,
            harmonicMix: 0.16,
            detuneCents: i % 2 === 0 ? 4 : -4,
            pan: mid > 0 ? ((i - mid) / mid) * 0.34 : 0,
            wetSend,
            filterFreq: 3800,
        });
    });
}

function dispatchCyberPreset(ctx, type) {
    switch (type) {
        case 'click':
        case 'tap':
        case 'pop':
        case 'cyber_click':
        case 'soft_tap': {
            // Precision chrono-dial tick + whisper upward time-slip harmonic
            playChronoTick(ctx, { freq: 587.33, endFreq: 783.99, duration: 0.068, peakGain: 0.06, wetSend: 0.22 });
            break;
        }

        case 'builder_tap': {
            // Studio time-calibration click for Website Builder controls
            playChronoTick(ctx, { freq: 659.25, endFreq: 880, duration: 0.074, peakGain: 0.058, pan: -0.06, wetSend: 0.28 });
            playChronoWarp(ctx, { startFreq: 880, endFreq: 1174.66, delay: 0.012, duration: 0.12, peakGain: 0.022, reverseSwell: false, harmonicMix: 0.14, pan: 0.1, wetSend: 0.38 });
            break;
        }

        case 'premium_tap': {
            // Signature Cyber Time-Travel Portal Tap (links, cards, "More Information", website CTAs)
            playChronoTick(ctx, { freq: 523.25, endFreq: 783.99, duration: 0.075, peakGain: 0.054, pan: -0.08, wetSend: 0.26 });
            playChronoWarp(ctx, { startFreq: 392, endFreq: 783.99, delay: 0.008, duration: 0.18, peakGain: 0.036, reverseSwell: true, harmonicRatio: 1.5, harmonicMix: 0.28, detuneCents: 6, pan: 0.1, wetSend: 0.44, filterFreq: 3800 });
            break;
        }

        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            // Sleek time-shift navigation glide
            playChronoWarp(ctx, { startFreq: 349.23, endFreq: 523.25, duration: 0.11, peakGain: 0.052, reverseSwell: false, harmonicRatio: 1.5, harmonicMix: 0.22, wetSend: 0.32 });
            break;
        }

        case 'cyber_toggle_on': {
            // Temporal lock ENGAGE (ascending fifth warp)
            playChronoTick(ctx, { freq: 440, endFreq: 659.25, duration: 0.065, peakGain: 0.05, pan: -0.12, wetSend: 0.24 });
            playChronoWarp(ctx, { startFreq: 523.25, endFreq: 880, delay: 0.035, duration: 0.16, peakGain: 0.044, harmonicRatio: 1.5, harmonicMix: 0.24, pan: 0.12, wetSend: 0.38 });
            break;
        }

        case 'cyber_toggle_off': {
            // Temporal lock RELEASE (descending rewind slip)
            playChronoWarp(ctx, { startFreq: 783.99, endFreq: 440, duration: 0.13, peakGain: 0.046, harmonicRatio: 1.5, harmonicMix: 0.18, pan: 0.1, wetSend: 0.28 });
            playChronoTick(ctx, { freq: 440, endFreq: 293.66, delay: 0.04, duration: 0.075, peakGain: 0.042, pan: -0.1, wetSend: 0.2 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            // Luminous Dmaj9 time-bloom shimmer
            playChronoShimmer(ctx, { freqs: [587.33, 739.99, 880, 1174.66], stagger: 0.038, duration: 0.28, peakGain: 0.036, wetSend: 0.44 });
            break;
        }

        case 'cyber_unlike': {
            playChronoWarp(ctx, { startFreq: 587.33, endFreq: 329.63, duration: 0.12, peakGain: 0.046, harmonicMix: 0.16, wetSend: 0.24 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            // Gravity time-slowdown drop
            playChronoWarp(ctx, { startFreq: 293.66, endFreq: 146.83, duration: 0.15, peakGain: 0.056, harmonicRatio: 1.5, harmonicMix: 0.14, filterFreq: 1400, wetSend: 0.24 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            // Time-loop echo pulse
            playChronoWarp(ctx, { startFreq: 440, endFreq: 659.25, duration: 0.12, peakGain: 0.042, reverseSwell: true, pan: -0.16, wetSend: 0.42 });
            playChronoTick(ctx, { freq: 659.25, endFreq: 880, delay: 0.06, duration: 0.075, peakGain: 0.048, pan: 0.16, wetSend: 0.36 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            // Chrono transmission pulse (forward warp + crystalline receipt)
            playChronoWarp(ctx, { startFreq: 392, endFreq: 783.99, duration: 0.14, peakGain: 0.044, reverseSwell: true, pan: -0.1, wetSend: 0.36 });
            playChronoTick(ctx, { freq: 1046.5, endFreq: 1174.66, delay: 0.05, duration: 0.09, peakGain: 0.042, pan: 0.12, wetSend: 0.42 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            // Forward Time-Jump portal open
            playChronoWarp(ctx, { startFreq: 196, endFreq: 587.33, duration: 0.22, peakGain: 0.048, reverseSwell: true, harmonicRatio: 2.0, harmonicMix: 0.26, detuneCents: 6, pan: -0.12, wetSend: 0.46, filterFreq: 3400 });
            playChronoTick(ctx, { freq: 880, endFreq: 1174.66, delay: 0.075, duration: 0.08, peakGain: 0.032, pan: 0.14, wetSend: 0.38 });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            // Reverse Time-Rewind portal close
            playChronoWarp(ctx, { startFreq: 587.33, endFreq: 196, duration: 0.19, peakGain: 0.044, reverseSwell: false, harmonicRatio: 1.5, harmonicMix: 0.2, detuneCents: -5, pan: 0.1, wetSend: 0.36, filterFreq: 2600 });
            break;
        }

        case 'logo_intro':
        case 'splash': {
            // Signature LEGACY Time-Travel Overture (sub-warp swell + Dmaj9 temporal chord)
            playChronoWarp(ctx, { startFreq: 146.83, endFreq: 293.66, duration: 0.56, peakGain: 0.042, reverseSwell: true, harmonicRatio: 1.5, harmonicMix: 0.28, detuneCents: 5, wetSend: 0.52, filterFreq: 2600 });
            playChronoShimmer(ctx, { freqs: [293.66, 440, 659.25, 739.99, 880], stagger: 0.065, duration: 0.62, peakGain: 0.034, reverse: false, wetSend: 0.52 });
            break;
        }

        case 'success':
        case 'cyber_success':
        case 'magic':
        case 'post': {
            // Chrono-sync confirmed arpeggio
            playChronoShimmer(ctx, { freqs: [587.33, 739.99, 880, 1174.66], stagger: 0.048, duration: 0.28, peakGain: 0.04, reverse: false, wetSend: 0.44 });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            // Wide stereo temporal beacon double chime
            playChronoWarp(ctx, { startFreq: 659.25, endFreq: 659.25, duration: 0.26, peakGain: 0.05, harmonicRatio: 2.0, harmonicMix: 0.2, pan: -0.22, wetSend: 0.46 });
            playChronoWarp(ctx, { startFreq: 987.77, endFreq: 987.77, delay: 0.095, duration: 0.34, peakGain: 0.044, harmonicRatio: 1.5, harmonicMix: 0.18, pan: 0.22, wetSend: 0.5 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            // Smooth time-erase rewind collapse
            playChronoWarp(ctx, { startFreq: 523.25, endFreq: 123.47, duration: 0.22, peakGain: 0.054, harmonicRatio: 1.5, harmonicMix: 0.16, filterFreq: 1600, wetSend: 0.3 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            // Calm temporal paradox double-drop (smooth low sine, zero buzz)
            playChronoWarp(ctx, { startFreq: 246.94, endFreq: 185, duration: 0.14, peakGain: 0.056, harmonicMix: 0.1, filterFreq: 920, pan: -0.08, wetSend: 0.22 });
            playChronoWarp(ctx, { startFreq: 196, endFreq: 146.83, delay: 0.11, duration: 0.17, peakGain: 0.05, harmonicMix: 0.1, filterFreq: 800, pan: 0.08, wetSend: 0.22 });
            break;
        }

        case 'mic_start': {
            playChronoWarp(ctx, { startFreq: 392, endFreq: 659.25, duration: 0.14, peakGain: 0.046, reverseSwell: true, pan: -0.1, wetSend: 0.34 });
            playChronoTick(ctx, { freq: 880, endFreq: 1046.5, delay: 0.055, duration: 0.07, peakGain: 0.038, pan: 0.1, wetSend: 0.32 });
            break;
        }

        case 'mic_stop': {
            playChronoWarp(ctx, { startFreq: 659.25, endFreq: 349.23, duration: 0.15, peakGain: 0.044, pan: 0.08, wetSend: 0.28 });
            break;
        }

        case 'cyber_scroll': {
            playChronoTick(ctx, { freq: 880, endFreq: 659.25, duration: 0.036, peakGain: 0.011, wetSend: 0.14 });
            break;
        }

        case 'premium_logout': {
            // Cinematic temporal deceleration fade
            playChronoWarp(ctx, { startFreq: 587.33, endFreq: 146.83, duration: 0.52, peakGain: 0.046, harmonicRatio: 1.5, harmonicMix: 0.24, pan: 0, wetSend: 0.52, filterFreq: 2400 });
            break;
        }

        default: {
            playChronoTick(ctx, { freq: 587.33, endFreq: 783.99, duration: 0.068, peakGain: 0.058, wetSend: 0.22 });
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

            const run = () => {
                if (lastSfxAt >= clickAt - 20 || Date.now() - lastSfxAt < 180) return;
                playSound(inBuilder ? 'builder_tap' : (isCardOrLink ? 'premium_tap' : 'soft_tap'));
            };
            if (typeof queueMicrotask === 'function') {
                queueMicrotask(run);
            } else {
                Promise.resolve().then(run);
            }
        },
        true
    );
};

export const playCyberSFX = playSound;

export const explodeEffect = () => playSound('cyber_success');
export const cyberDeleteEffect = () => playSound('cyber_delete');
