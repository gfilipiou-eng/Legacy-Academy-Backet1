// Studio-grade Web Audio API Cyber SFX Engine (Desktop + iOS Safari + Android Chrome + PWA)

let audioCtx = null;
let masterBus = null;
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
        masterBus = null;
        iosUnlocked = false;
    }
    return audioCtx;
}

function getMasterBus(ctx) {
    if (masterBus && masterBus.context === ctx) return masterBus;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-16, ctx.currentTime);
    comp.knee.setValueAtTime(18, ctx.currentTime);
    comp.ratio.setValueAtTime(4, ctx.currentTime);
    comp.attack.setValueAtTime(0.002, ctx.currentTime);
    comp.release.setValueAtTime(0.12, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.9, ctx.currentTime);

    comp.connect(masterGain);
    masterGain.connect(ctx.destination);
    masterBus = comp;
    return masterBus;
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
    attack = 0.003,
    filterType = 'lowpass',
    filterFreq = null,
    filterEndFreq = null,
    filterQ = 1,
}) {
    const t0 = ctx.currentTime + Math.max(0, delay);
    const dur = Math.max(0.012, duration);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    const f0 = clampFreq(startFreq);
    const f1 = clampFreq(endFreq ?? startFreq);
    osc.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
        osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.92);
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

    gain.connect(getMasterBus(ctx));
    osc.start(t0);
    osc.stop(t0 + dur + 0.015);
}

function playFM(ctx, {
    carrierStart,
    carrierEnd,
    modFreq,
    modDepth = 220,
    delay = 0,
    duration = 0.045,
    peakGain = 0.04,
    attack = 0.002,
    filterFreq = 4800,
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
    modGain.gain.exponentialRampToValueAtTime(1, t0 + dur * 0.75);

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
    outGain.connect(getMasterBus(ctx));

    mod.start(t0);
    carrier.start(t0);
    mod.stop(t0 + dur + 0.015);
    carrier.stop(t0 + dur + 0.015);
}

function playFilteredNoise(ctx, {
    duration = 0.06,
    filterType = 'bandpass',
    startFreq = 2600,
    endFreq = 1200,
    q = 1.6,
    peakGain = 0.04,
    delay = 0,
    decayPower = 2.4,
}) {
    const dur = Math.max(0.008, duration);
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
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t0 + Math.min(0.002, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(getMasterBus(ctx));
    src.start(t0);
    src.stop(t0 + dur + 0.012);
}

function dispatchCyberPreset(ctx, type) {
    switch (type) {
        case 'click':
        case 'tap':
        case 'pop':
        case 'cyber_click':
        case 'premium_tap':
        case 'soft_tap': {
            // Precision cyber-glass micro-switch (crisp mechanical transient + crystalline FM snap, zero boop)
            const fCrystal = jitter(2150, 0.035);
            playFilteredNoise(ctx, {
                duration: 0.011,
                filterType: 'bandpass',
                startFreq: jitter(3900, 0.04),
                endFreq: 2100,
                q: 2.1,
                peakGain: 0.068,
                decayPower: 3.2,
            });
            playFM(ctx, {
                carrierStart: fCrystal,
                carrierEnd: fCrystal * 0.68,
                modFreq: fCrystal * 2.02,
                modDepth: 340,
                duration: 0.022,
                peakGain: 0.028,
                attack: 0.001,
                filterFreq: 5200,
            });
            playTone(ctx, {
                type: 'sine',
                startFreq: jitter(185, 0.03),
                endFreq: 88,
                duration: 0.02,
                peakGain: 0.036,
                attack: 0.0015,
            });
            break;
        }

        case 'menu':
        case 'nav_click':
        case 'cyber_nav': {
            // Sleek HUD magnetic lock switch (tactile tick + clean harmonic fifth shimmer)
            const root = jitter(784, 0.02); // G5
            playFilteredNoise(ctx, {
                duration: 0.012,
                filterType: 'bandpass',
                startFreq: 3400,
                endFreq: 1800,
                q: 2.0,
                peakGain: 0.048,
                decayPower: 3.0,
            });
            playFM(ctx, {
                carrierStart: root,
                carrierEnd: root * 1.12,
                modFreq: root * 1.5,
                modDepth: 160,
                duration: 0.046,
                peakGain: 0.038,
                attack: 0.002,
                filterFreq: 3800,
            });
            playTone(ctx, {
                type: 'sine',
                startFreq: root * 1.5,
                endFreq: root * 1.5,
                delay: 0.01,
                duration: 0.052,
                peakGain: 0.022,
                filterFreq: 3400,
            });
            break;
        }

        case 'cyber_toggle_on': {
            // Ascending dual-lock cyber activation
            playFilteredNoise(ctx, { duration: 0.01, startFreq: 3600, endFreq: 2200, q: 2.0, peakGain: 0.045 });
            playFM(ctx, { carrierStart: 660, carrierEnd: 880, modFreq: 1320, modDepth: 140, duration: 0.045, peakGain: 0.038 });
            playFM(ctx, { carrierStart: 990, carrierEnd: 1320, modFreq: 1980, modDepth: 120, delay: 0.036, duration: 0.065, peakGain: 0.042 });
            break;
        }

        case 'cyber_toggle_off': {
            // Smooth magnetic disarm
            playFilteredNoise(ctx, { duration: 0.01, startFreq: 2600, endFreq: 1200, q: 1.8, peakGain: 0.038 });
            playFM(ctx, { carrierStart: 880, carrierEnd: 520, modFreq: 1100, modDepth: 110, duration: 0.055, peakGain: 0.036, filterFreq: 2400 });
            break;
        }

        case 'cyber_like':
        case 'like': {
            // Energetic holographic surge + crystal fifth chord
            playTone(ctx, { type: 'sine', startFreq: 185, endFreq: 320, duration: 0.07, peakGain: 0.055 });
            playFM(ctx, { carrierStart: 587.33, carrierEnd: 880, modFreq: 1174.66, modDepth: 210, duration: 0.085, peakGain: 0.05, filterFreq: 4800 });
            playFM(ctx, { carrierStart: 1174.66, carrierEnd: 1480, modFreq: 2349.32, modDepth: 150, delay: 0.032, duration: 0.11, peakGain: 0.035, filterFreq: 6000 });
            break;
        }

        case 'cyber_unlike': {
            // Smooth crystal de-latch
            playFM(ctx, { carrierStart: 740, carrierEnd: 350, modFreq: 980, modDepth: 95, duration: 0.075, peakGain: 0.04, filterFreq: 2200 });
            break;
        }

        case 'cyber_dislike':
        case 'dislike': {
            // Tactical muted sub-reject pulse
            playTone(ctx, { type: 'triangle', startFreq: 230, endFreq: 86, duration: 0.085, peakGain: 0.06, filterFreq: 820, filterEndFreq: 280 });
            playFilteredNoise(ctx, { duration: 0.028, filterType: 'bandpass', startFreq: 1100, endFreq: 420, q: 1.8, peakGain: 0.035 });
            break;
        }

        case 'cyber_repost':
        case 'repost': {
            // Telemetry double relay chirp
            playFM(ctx, { carrierStart: 698.46, carrierEnd: 1046.5, modFreq: 1396.9, modDepth: 180, duration: 0.058, peakGain: 0.046 });
            playFM(ctx, { carrierStart: 932.33, carrierEnd: 1396.9, modFreq: 1864.6, modDepth: 180, delay: 0.058, duration: 0.078, peakGain: 0.048 });
            break;
        }

        case 'cyber_comment':
        case 'comment':
        case 'send': {
            // Encrypted packet uplink ping
            playFilteredNoise(ctx, { duration: 0.016, startFreq: 4200, endFreq: 2400, q: 1.8, peakGain: 0.045 });
            playFM(ctx, { carrierStart: 820, carrierEnd: 1640, modFreq: 1640, modDepth: 220, duration: 0.068, peakGain: 0.048, filterFreq: 5600 });
            playTone(ctx, { type: 'sine', startFreq: 1960, endFreq: 2460, delay: 0.025, duration: 0.075, peakGain: 0.022 });
            break;
        }

        case 'whoosh':
        case 'swipe':
        case 'cyber_open':
        case 'open': {
            // Smooth futuristic air-lock panel slide in
            playFilteredNoise(ctx, {
                duration: 0.11,
                filterType: 'bandpass',
                startFreq: 520,
                endFreq: 2700,
                q: 1.35,
                peakGain: 0.042,
                decayPower: 1.7,
            });
            playFM(ctx, {
                carrierStart: 320,
                carrierEnd: 740,
                modFreq: 640,
                modDepth: 110,
                duration: 0.095,
                peakGain: 0.035,
                filterFreq: 2800,
            });
            break;
        }

        case 'cyber_back':
        case 'cyber_close':
        case 'close': {
            // Smooth reverse panel retract
            playFilteredNoise(ctx, {
                duration: 0.085,
                filterType: 'bandpass',
                startFreq: 2100,
                endFreq: 460,
                q: 1.4,
                peakGain: 0.03,
                decayPower: 2.0,
            });
            playTone(ctx, {
                type: 'sine',
                startFreq: 540,
                endFreq: 230,
                duration: 0.08,
                peakGain: 0.036,
                filterFreq: 1800,
                filterEndFreq: 600,
            });
            break;
        }

        case 'success':
        case 'cyber_success':
        case 'magic':
        case 'post': {
            // Futuristic 4-note neural vault lock-in chord
            [587.33, 880, 1174.66, 1479.98].forEach((freq, i) => {
                playFM(ctx, {
                    carrierStart: freq,
                    carrierEnd: freq * 1.015,
                    modFreq: freq * 2,
                    modDepth: 140 - i * 20,
                    delay: i * 0.044,
                    duration: 0.14,
                    peakGain: 0.045,
                    filterFreq: 5400,
                });
            });
            break;
        }

        case 'cyber_notification':
        case 'notification':
        case 'notification_arrive': {
            // Crystalline HUD radar ping
            playFM(ctx, { carrierStart: 1174.66, carrierEnd: 1174.66, modFreq: 2349.32, modDepth: 120, duration: 0.2, peakGain: 0.055, filterFreq: 5200 });
            playFM(ctx, { carrierStart: 1567.98, carrierEnd: 1567.98, modFreq: 3135.96, modDepth: 90, delay: 0.075, duration: 0.28, peakGain: 0.052, filterFreq: 6000 });
            playTone(ctx, { type: 'sine', startFreq: 392, endFreq: 587.33, duration: 0.28, peakGain: 0.025, filterFreq: 1100 });
            break;
        }

        case 'delete':
        case 'strike':
        case 'cyber_delete':
        case 'premium_delete': {
            // Holographic de-rez vaporize sweep
            playFM(ctx, { carrierStart: 520, carrierEnd: 88, modFreq: 310, modDepth: 260, duration: 0.14, peakGain: 0.052, filterFreq: 2600 });
            playFilteredNoise(ctx, { duration: 0.095, filterType: 'highpass', startFreq: 2200, endFreq: 420, q: 1.5, peakGain: 0.036 });
            break;
        }

        case 'error':
        case 'cyber_error': {
            // Clean dual low-end cyber reject pulse
            playTone(ctx, { type: 'triangle', startFreq: 220, endFreq: 160, duration: 0.085, peakGain: 0.052, filterFreq: 780, filterEndFreq: 380 });
            playTone(ctx, { type: 'triangle', startFreq: 175, endFreq: 115, delay: 0.09, duration: 0.115, peakGain: 0.052, filterFreq: 680, filterEndFreq: 280 });
            break;
        }

        case 'mic_start': {
            playFM(ctx, { carrierStart: 660, carrierEnd: 1240, modFreq: 1320, modDepth: 160, duration: 0.075, peakGain: 0.048 });
            break;
        }

        case 'mic_stop': {
            playFM(ctx, { carrierStart: 1020, carrierEnd: 460, modFreq: 900, modDepth: 120, duration: 0.075, peakGain: 0.046 });
            break;
        }

        case 'cyber_scroll': {
            playFilteredNoise(ctx, { duration: 0.008, startFreq: 3200, endFreq: 2200, q: 2.2, peakGain: 0.018, decayPower: 3.4 });
            break;
        }

        case 'premium_logout': {
            playFM(ctx, { carrierStart: 540, carrierEnd: 110, modFreq: 270, modDepth: 150, duration: 0.24, peakGain: 0.052, filterFreq: 2200 });
            playFilteredNoise(ctx, { duration: 0.16, filterType: 'bandpass', startFreq: 1400, endFreq: 280, q: 1.2, peakGain: 0.025 });
            break;
        }

        default: {
            playFilteredNoise(ctx, { duration: 0.011, startFreq: 3800, endFreq: 2000, q: 2.0, peakGain: 0.055, decayPower: 3.2 });
            playFM(ctx, { carrierStart: 2050, carrierEnd: 1400, modFreq: 4100, modDepth: 280, duration: 0.02, peakGain: 0.025 });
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
