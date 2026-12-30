import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { playSound } from '../utils/sounds';

/**
 * Tappable QR block used by the profile share sheets.
 * The QR renders exactly as before; tapping it opens a fullscreen zoom of the barcode.
 */
const NfcShareQr = ({ title, qrDataUrl, t, className = '' }) => {
    const [zoomed, setZoomed] = useState(false);

    useEffect(() => {
        if (!zoomed) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') setZoomed(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [zoomed]);

    return (
        <>
            <button
                type="button"
                onClick={() => { playSound('cyber_click'); setZoomed(true); }}
                aria-label={t ? t('ZOOM_QR', 'Zoom QR code') : 'Zoom QR code'}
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
            </button>

            {zoomed && qrDataUrl && createPortal(
                <div
                    className="fixed inset-0 z-[9999] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md"
                    onClick={() => setZoomed(false)}
                >
                    <div className="bg-white rounded-[28px] p-4 shadow-2xl">
                        <img
                            src={qrDataUrl}
                            alt={title ? `QR code for ${title}` : 'QR code'}
                            className="block w-[min(78vw,360px)] h-[min(78vw,360px)]"
                        />
                    </div>
                </div>,
                document.body
            )}
        </>
    );
};

export default NfcShareQr;
