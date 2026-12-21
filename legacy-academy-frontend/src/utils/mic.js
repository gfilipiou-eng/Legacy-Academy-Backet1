import { setAudioSessionForRecording } from './sounds';

const PREFERRED_AUDIO_MIMES = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/aac',
    'audio/ogg;codecs=opus',
    'audio/ogg',
];

export const pickSupportedAudioMime = () => {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
        return '';
    }
    for (const mime of PREFERRED_AUDIO_MIMES) {
        try {
            if (MediaRecorder.isTypeSupported(mime)) return mime;
        } catch {
            // Continue probing
        }
    }
    return '';
};

export const createSafeMediaRecorder = (stream) => {
    const preferredMime = pickSupportedAudioMime();
    let recorder;
    if (preferredMime) {
        try {
            recorder = new MediaRecorder(stream, { mimeType: preferredMime });
        } catch {
            recorder = new MediaRecorder(stream);
        }
    } else {
        recorder = new MediaRecorder(stream);
    }
    return {
        recorder,
        mimeType: recorder.mimeType || preferredMime || 'audio/mp4',
    };
};

export const createAudioBlob = (chunks, recorder, fallbackMime = 'audio/mp4') => {
    const firstChunkType = chunks?.[0]?.type || '';
    const resolvedType = recorder?.mimeType || firstChunkType || fallbackMime || 'audio/mp4';
    return new Blob(chunks, { type: resolvedType });
};

export const getAudioFilename = (blobOrMime) => {
    const mime = String(
        typeof blobOrMime === 'string' ? blobOrMime : (blobOrMime?.type || '')
    ).toLowerCase();
    if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'voice.m4a';
    if (mime.includes('ogg')) return 'voice.ogg';
    if (mime.includes('wav')) return 'voice.wav';
    return 'voice.webm';
};

export const releaseMicStream = (stream) => {
    try {
        if (stream && typeof stream.getTracks === 'function') {
            stream.getTracks().forEach((track) => {
                try {
                    track.stop();
                } catch {
                    // Ignore already-stopped track errors
                }
            });
        }
    } finally {
        setAudioSessionForRecording(false);
    }
};

export const requestMicStream = async () => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
        const err = new Error('Microphone unavailable in this environment.');
        err.name = 'NotSupportedError';
        throw err;
    }

    const host = window.location?.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (window.isSecureContext === false && !isLocal) {
        const err = new Error('Microphone requires HTTPS.');
        err.name = 'InsecureContext';
        throw err;
    }

    // Critical for iOS Safari / standalone PWA:
    // Switch away from playback-only 'ambient' BEFORE requesting microphone capture.
    setAudioSessionForRecording(true);

    try {
        if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
            return await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        const legacyGetUserMedia =
            navigator.getUserMedia ||
            navigator.webkitGetUserMedia ||
            navigator.mozGetUserMedia;
        if (typeof legacyGetUserMedia === 'function') {
            return await new Promise((resolve, reject) => {
                legacyGetUserMedia.call(navigator, { audio: true }, resolve, reject);
            });
        }
        const err = new Error('MediaDevices API not supported.');
        err.name = 'NotSupportedError';
        throw err;
    } catch (err) {
        setAudioSessionForRecording(false);
        throw err;
    }
};

export const describeMicError = (err, t) => {
    const name = err?.name || '';
    const translate = typeof t === 'function' ? t : (_k, fallback) => fallback;

    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        const base = translate('MIC_DENIED', 'Microphone access denied.');
        return `${base} Allow Microphone in browser/device Settings and try again.`;
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return translate('MIC_NOT_FOUND', 'No microphone found on this device.');
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
        return translate('MIC_BUSY', 'Microphone is busy or used by another app.');
    }
    if (name === 'InsecureContext') {
        return translate('MIC_HTTPS_REQUIRED', 'Microphone recording requires a secure HTTPS connection.');
    }
    if (name === 'NotSupportedError' || name === 'TypeError') {
        return translate('MIC_UNSUPPORTED', 'Voice recording is not supported in this browser.');
    }
    if (name === 'AbortError') {
        return translate('MIC_ABORTED', 'Microphone could not start. Please try again.');
    }
    return `${translate('MIC_DENIED', 'Microphone unavailable.')}${name ? ` (${name})` : ''}`;
};

let activeNoticeEl = null;
let activeNoticeTimer = null;

export const showMicError = (err, t, onToast) => {
    const msg = describeMicError(err, t);
    console.warn('[MIC] Recording error:', err?.name, err?.message);
    if (typeof onToast === 'function') {
        onToast(msg);
        return;
    }
    if (typeof document === 'undefined') return;
    try {
        if (activeNoticeTimer) clearTimeout(activeNoticeTimer);
        if (activeNoticeEl && activeNoticeEl.parentNode) {
            activeNoticeEl.parentNode.removeChild(activeNoticeEl);
        }
        const el = document.createElement('div');
        el.setAttribute('role', 'alert');
        el.textContent = msg;
        el.style.cssText = [
            'position:fixed',
            'left:50%',
            'bottom:calc(84px + env(safe-area-inset-bottom, 0px))',
            'transform:translateX(-50%)',
            'z-index:2147483000',
            'max-width:min(92vw,380px)',
            'padding:10px 16px',
            'border-radius:14px',
            'background:rgba(15,15,18,0.96)',
            'border:1px solid rgba(220,38,38,0.55)',
            'color:#ffffff',
            'font-size:13px',
            'font-weight:600',
            'line-height:1.35',
            'text-align:center',
            'backdrop-filter:blur(16px)',
            '-webkit-backdrop-filter:blur(16px)',
            'box-shadow:0 10px 30px rgba(0,0,0,0.45)',
            'pointer-events:none',
        ].join(';');
        document.body.appendChild(el);
        activeNoticeEl = el;
        activeNoticeTimer = setTimeout(() => {
            if (activeNoticeEl === el && el.parentNode) {
                el.parentNode.removeChild(el);
                activeNoticeEl = null;
            }
        }, 4200);
    } catch {
        // Never throw from notice rendering
    }
};
