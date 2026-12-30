import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Icons } from './Icons';
import { playSound } from '../utils/sounds';

const IS_BROWSER = typeof window !== 'undefined';

export const isIosDevice = () => {
    if (!IS_BROWSER) return false;
    try {
        return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    } catch {
        return false;
    }
};

// Web NFC exists only on Chromium/Android (and only in a secure context).
// iOS Safari — including installed PWAs — does not expose NDEFReader at all.
export const hasWebNfc = () => {
    if (!IS_BROWSER) return false;
    try {
        return 'NDEFReader' in window && window.isSecureContext;
    } catch {
        return false;
    }
};

/**
 * Tappable QR block used by the profile share sheets.
 * The QR itself is rendered exactly as before; tapping it now triggers
 * an NFC write on Android (Web NFC) or the native share sheet (AirDrop) elsewhere.
 */
const NfcShareQr = ({ url, title, qrDataUrl, t, onShared, className = '' }) => {
    const [stage, setStage] = useState(null); // 'reading' | 'done' | 'error'
    const abortRef = useRef(null);
    const timerRef = useRef(null);

    useEffect(() => () => {
        try { abortRef.current?.abort(); } catch { /* ignore */ }
        clearTimeout(timerRef.current);
    }, []);

    const nfcReady = hasWebNfc();
    const ios = isIosDevice();

    const hint = nfcReady
        ? (t ? t('TAP_TO_NFC', 'Tap to send via NFC') : 'Tap to send via NFC')
        : ios
            ? (t ? t('TAP_TO_AIRDROP', 'Tap to AirDrop') : 'Tap to AirDrop')
            : (t ? t('TAP_TO_SHARE', 'Tap to share') : 'Tap to share');

    const finish = useCallback((delay = 0) => {
        const run = () => { setStage(null); onShared?.(); };
        if (delay) {
            timerRef.current = setTimeout(run, delay);
        } else {
            run();
        }
    }, [onShared]);

    const nativeShare = useCallback(async () => {
        try {
            if (navigator.share) {
                await navigator.share({ title, url });
                finish();
                return;
            }
        } catch {
            return;
        }
        try { await navigator.clipboard?.writeText(url); } catch { /* ignore */ }
        finish();
    }, [title, url, finish]);

    const handleTap = useCallback(async () => {
        if (stage === 'reading') return;
        playSound('cyber_click');

        if (!nfcReady) {
            await nativeShare();
            return;
        }

        try {
            const reader = new window.NDEFReader();
            const controller = new AbortController();
            abortRef.current = controller;
            setStage('reading');
            await reader.write(
                { records: [{ recordType: 'url', data: url }] },
                { overwrite: true, signal: controller.signal }
            );
            playSound('cyber_success');
            setStage('done');
            finish(1500);
        } catch (err) {
            if (err?.name === 'AbortError') {
                setStage(null);
                return;
            }
            setStage('error');
        }
    }, [stage, nfcReady, url, finish, nativeShare]);

    const cancel = useCallback(() => {
        try { abortRef.current?.abort(); } catch { /* ignore */ }
        setStage(null);
    }, []);

    return (
        <>
            <button
                type="button"
                onClick={handleTap}
                aria-label={hint}
                style={{ WebkitTapHighlightColor: 'transparent' }}
                className={`flex flex-col items-center gap-2 cursor-pointer ${className}`}
            >
                <div className="relative p-2.5 bg-white rounded-2xl border border-white/10 transition-transform duration-200 active:scale-[0.97]">
                    {qrDataUrl ? (
                        <img
                            src={qrDataUrl}
                            alt={title ? `QR code for ${title}` : 'QR code'}
                            className="block w-[126px] h-[126px]"
                        />
                    ) : (
                        <div className="w-[126px] h-[126px] flex items-center justify-center text-[11px] font-bold uppercase tracking-wider text-black/40">
                            {t ? t('LOADING', 'Loading') : 'Loading'}
                        </div>
                    )}
                </div>
                <span className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.18em] text-white/40">
                    <Icons.Smartphone className="w-3 h-3 text-[#d4af37]" />
                    {hint}
                </span>
            </button>

            {stage && createPortal(
                <div className="fixed inset-0 z-[9999] flex items-center justify-center p-6 bg-black/85 backdrop-blur-md">
                    <div className="relative w-full max-w-[320px] bg-black border border-white/[0.12] rounded-[28px] overflow-hidden">
                        <div className="h-[3px] w-full bg-gradient-to-r from-[#d4af37] via-[#e0c158] to-transparent" />
                        <div className="p-7 flex flex-col items-center text-center">
                            {stage === 'reading' && (
                                <>
                                    <div className="relative w-[104px] h-[104px] flex items-center justify-center">
                                        <span className="absolute inset-0 rounded-full border border-[#d4af37]/25 animate-ping" />
                                        <span className="absolute inset-[12px] rounded-full border border-[#d4af37]/35 animate-ping [animation-delay:0.5s]" />
                                        <div className="relative w-[64px] h-[64px] rounded-full bg-[#d4af37] flex items-center justify-center">
                                            <Icons.Smartphone className="w-7 h-7 text-black" />
                                        </div>
                                    </div>
                                    <p className="mt-5 text-white font-bold text-[15px]">{t ? t('NFC_READY_TITLE', 'Ready to send') : 'Ready to send'}</p>
                                    <p className="mt-1.5 text-[12px] text-white/50 leading-relaxed">{t ? t('NFC_READY_SUB', 'Hold your phone near the other phone or an NFC tag.') : 'Hold your phone near the other phone or an NFC tag.'}</p>
                                    <button
                                        type="button"
                                        onClick={cancel}
                                        className="mt-5 w-full rounded-2xl py-3 text-[12.5px] font-bold uppercase tracking-wider text-white/70 bg-white/[0.06] border border-white/10 hover:bg-white/10 transition-colors cursor-pointer"
                                    >
                                        {t ? t('CANCEL', 'Cancel') : 'Cancel'}
                                    </button>
                                </>
                            )}

                            {stage === 'done' && (
                                <>
                                    <div className="w-[72px] h-[72px] rounded-full bg-[#d4af37] flex items-center justify-center">
                                        <Icons.Check className="w-8 h-8 text-black" />
                                    </div>
                                    <p className="mt-5 text-white font-bold text-[15px]">{t ? t('NFC_DONE_TITLE', 'Sent!') : 'Sent!'}</p>
                                    <p className="mt-1.5 text-[12px] text-white/50 leading-relaxed">{t ? t('NFC_DONE_SUB', 'The link is ready for the other phone.') : 'The link is ready for the other phone.'}</p>
                                </>
                            )}

                            {stage === 'error' && (
                                <>
                                    <div className="w-[72px] h-[72px] rounded-full bg-[#E0245E]/15 border border-[#E0245E]/40 flex items-center justify-center">
                                        <Icons.X className="w-8 h-8 text-[#E0245E]" />
                                    </div>
                                    <p className="mt-5 text-white font-bold text-[15px]">{t ? t('NFC_ERROR_TITLE', 'Could not connect') : 'Could not connect'}</p>
                                    <p className="mt-1.5 text-[12px] text-white/50 leading-relaxed">{t ? t('NFC_ERROR_SUB', 'Make sure NFC is on and try again, or use the share sheet.') : 'Make sure NFC is on and try again, or use the share sheet.'}</p>
                                    <button
                                        type="button"
                                        onClick={handleTap}
                                        className="mt-5 w-full rounded-2xl py-3.5 font-bold text-[13px] text-black bg-[#d4af37] hover:bg-[#e0c158] transition-colors cursor-pointer"
                                    >
                                        {t ? t('NFC_RETRY', 'Try again') : 'Try again'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={async () => { setStage(null); await nativeShare(); }}
                                        className="mt-2 w-full rounded-2xl py-3 text-[12.5px] font-bold uppercase tracking-wider text-white/70 bg-white/[0.06] border border-white/10 hover:bg-white/10 transition-colors cursor-pointer"
                                    >
                                        {t ? t('NFC_USE_SHARE', 'Share instead') : 'Share instead'}
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </>
    );
};

export default NfcShareQr;
