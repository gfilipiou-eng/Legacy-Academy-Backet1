// Web Audio API synthesizer for realistic Minnaert soap/water bubble acoustics
// Reuses the shared AudioContext from sounds.js to prevent multiple competing iOS AVAudioSessions.

import { getSharedAudioContext, unlockAudio } from '../../utils/sounds';

let lastKeySoundAt = 0;

function disconnectLater(...nodes) {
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

export function unlockBubbleAudio() {
  try {
    unlockAudio({ fromGesture: true });
  } catch {
    // Ignore audio context restrictions
  }
}

export function playBubbleKeySound(charCount = 0, isDelete = false) {
  try {
    const nowMs = performance.now();
    if (nowMs - lastKeySoundAt < 30) return;
    lastKeySoundAt = nowMs;

    const ctx = getSharedAudioContext();
    if (!ctx || ctx.state !== 'running') return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harmOsc = ctx.createOscillator();
    const gain = ctx.createGain();
    const harmGain = ctx.createGain();

    const baseFreq = isDelete
      ? 420
      : 340 + ((charCount % 14) * 32) + (Math.random() * 24 - 12);
    const endFreq = isDelete ? baseFreq * 0.62 : baseFreq * 1.92;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(120, endFreq), t + 0.058);

    harmOsc.type = 'sine';
    harmOsc.frequency.setValueAtTime(baseFreq * 2.02, t);
    harmOsc.frequency.exponentialRampToValueAtTime(Math.max(240, endFreq * 1.85), t + 0.05);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.072);

    harmGain.gain.setValueAtTime(0.0001, t);
    harmGain.gain.linearRampToValueAtTime(0.024, t + 0.004);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);

    osc.connect(gain);
    harmOsc.connect(harmGain);
    gain.connect(ctx.destination);
    harmGain.connect(ctx.destination);

    osc.onended = () => disconnectLater(osc, gain);
    harmOsc.onended = () => disconnectLater(harmOsc, harmGain);

    osc.start(t);
    harmOsc.start(t);
    osc.stop(t + 0.076);
    harmOsc.stop(t + 0.058);
  } catch {
    // Fail gracefully if browser blocks autoplay
  }
}

export function playBubbleBlowSound() {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx || ctx.state !== 'running') return;

    const t = ctx.currentTime;

    // 1. Rising liquid soap-bubble inflation tone
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(185, t);
    osc.frequency.exponentialRampToValueAtTime(590, t + 0.17);
    osc.frequency.exponentialRampToValueAtTime(740, t + 0.24);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, t);
    lfoGain.gain.setValueAtTime(18, t);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.onended = () => disconnectLater(osc, lfo, lfoGain, gain);

    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.27);
    lfo.stop(t + 0.27);

    // 2. Soft airy breath puff filtered through bandpass
    const bufferSize = Math.floor(ctx.sampleRate * 0.14);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(850, t);
    filter.Q.setValueAtTime(1.8, t);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.linearRampToValueAtTime(0.045, t + 0.02);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);

    noise.onended = () => disconnectLater(noise, filter, noiseGain);

    noise.start(t);
    noise.stop(t + 0.145);
  } catch {
    // Ignore audio errors
  }
}

export function playBubblePopSound() {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx || ctx.state !== 'running') return;

    const t = ctx.currentTime;

    // Crisp droplet snap chirp
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.048);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.13, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.onended = () => disconnectLater(osc, gain);

    osc.start(t);
    osc.stop(t + 0.056);

    // Thin-film surface snap click
    const bufSize = Math.floor(ctx.sampleRate * 0.022);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 2);
    }
    const click = ctx.createBufferSource();
    click.buffer = buf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1900, t);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.06, t);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);

    click.connect(hp);
    hp.connect(clickGain);
    clickGain.connect(ctx.destination);

    click.onended = () => disconnectLater(click, hp, clickGain);

    click.start(t);
    click.stop(t + 0.024);
  } catch {
    // Ignore audio errors
  }
}
