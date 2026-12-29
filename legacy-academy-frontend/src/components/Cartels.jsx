import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom';
import axios from '../api';
import { Icons } from './Icons';
import { motion, AnimatePresence } from 'framer-motion';
import { useVisualViewportBounds, getViewportOverlayStyle } from '../utils/visualViewport';
import { compressImageTo4K, isVideoFile } from '../utils/imageCompress';
import { ExecutiveOfficeScene } from './ExecutiveOfficeScene';

export const CartelsExplore = ({ user, onViewCartel, t }) => {
    const [cartels, setCartels] = useState([]);
    const [search, setSearch] = useState('');
    const [isCreateModalOpen, setIsCreateOpen] = useState(false);
    const [loading, setLoading] = useState(true);

    const fetchCartels = async () => {
        try {
            setLoading(true);
            const res = await axios.get('/cartels');
            setCartels(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchCartels();
    }, []);

    const q = search.trim().toLowerCase();
    const filtered = q
        ? cartels.filter(c => (c.name || '').toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q))
        : cartels;

    return (
        <div className="w-full flex flex-col relative z-10 min-h-[calc(100dvh-110px)] overflow-hidden bg-[#000000]">
            {/* 3D Architectural Vector Executive Office Backdrop (Zero Raster Pixels) */}
            <ExecutiveOfficeScene variant="lobby" />

            {/* 3D Sculpted Executive Office Header */}
            <div className="relative z-10 px-4 pt-4 pb-3.5 flex justify-between items-center gap-3 border-b border-white/[0.12] bg-gradient-to-b from-[#12141a]/88 to-[#06070a]/82 backdrop-blur-md shadow-[0_14px_30px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)]">
                <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-emerald-400/90 shrink-0" />
                        <h1 className="text-[19px] sm:text-[21px] font-bold text-white tracking-[-0.02em] leading-tight truncate">
                            {t('CARTELS_TITLE', 'Sessions')}
                        </h1>
                    </div>
                    <p className="text-[12px] text-white/55 truncate mt-0.5 pl-4">
                        {t('CARTELS_SUBTITLE', 'Group spaces for members')}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setIsCreateOpen(true)}
                    className="shrink-0 inline-flex items-center gap-1.5 bg-gradient-to-b from-white to-neutral-200 text-black px-4 py-1.5 rounded-full font-bold text-[12.5px] shadow-[0_6px_18px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.9)] hover:opacity-95 active:scale-[0.97] transition-all cursor-pointer whitespace-nowrap"
                >
                    <Icons.Plus className="w-3.5 h-3.5 stroke-[2.6]" />
                    <span>{t('CREATE', 'Create')}</span>
                </button>
            </div>

            {/* High-Contrast 3D Search Console */}
            <div className="relative z-20 px-4 pt-3.5 pb-3">
                <div className="relative">
                    <Icons.Search className="absolute left-4 top-1/2 -translate-y-1/2 z-10 w-[17px] h-[17px] text-white/80 pointer-events-none shrink-0" />
                    <input
                        type="text"
                        placeholder={t('CARTELS_SEARCH', 'Search sessions...')}
                        className="relative z-0 w-full bg-[#12151d]/95 backdrop-blur-md border border-white/[0.24] border-t-white/[0.34] rounded-full py-3 pl-11 pr-10 text-[16px] sm:text-[14px] font-medium text-white placeholder:text-white/65 shadow-[0_10px_24px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.16)] focus:outline-none focus:bg-[#161a24] focus:border-white/70 transition-all"
                        style={{ WebkitAppearance: 'none' }}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch('')}
                            aria-label="Clear search"
                            className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-white/[0.14] text-white/80 hover:text-white hover:bg-white/[0.22] flex items-center justify-center cursor-pointer transition-colors"
                        >
                            <Icons.X className="w-3.5 h-3.5" />
                        </button>
                    )}
                </div>
            </div>

            {/* 3D Executive Office Room Menu */}
            <div className="relative z-10 flex-1 px-4 pb-28" style={{ perspective: '1200px' }}>
                {loading ? (
                    <div className="flex justify-center py-12">
                        <Icons.Loader className="animate-spin text-white/60 w-7 h-7" />
                    </div>
                ) : filtered.length === 0 ? (
                    <div
                        className="rounded-[22px] border border-white/[0.13] border-t-white/[0.22] backdrop-blur-md py-12 px-6 text-center space-y-2 shadow-[0_18px_36px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.12)]"
                        style={{ background: 'linear-gradient(160deg, rgba(22,24,31,0.88) 0%, rgba(7,8,11,0.95) 100%)' }}
                    >
                        <div className="w-12 h-12 rounded-2xl mx-auto bg-white/[0.05] border border-white/[0.12] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]">
                            <Icons.Users className="w-6 h-6 text-white/55" />
                        </div>
                        <p className="text-[14.5px] font-semibold text-white pt-1">
                            {t('CARTELS_NO_FOUND', 'No sessions found')}
                        </p>
                        <p className="text-[12.5px] text-white/55 max-w-xs mx-auto">
                            {t('CARTELS_EMPTY_HINT', 'Create a session to start sharing with members.')}
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {filtered.map((cartel, index) => (
                            <button
                                type="button"
                                key={cartel._id}
                                onClick={() => onViewCartel(cartel)}
                                className="w-full text-left rounded-[22px] border border-white/[0.12] border-t-white/[0.24] border-b-black backdrop-blur-md p-4 cursor-pointer transition-all duration-200 group shadow-[0_18px_34px_-10px_rgba(0,0,0,0.96),inset_0_1px_0_rgba(255,255,255,0.15)] sm:hover:-translate-y-[2px] sm:hover:border-t-white/[0.42] sm:hover:shadow-[0_24px_42px_-10px_rgba(0,0,0,0.98),inset_0_1px_0_rgba(255,255,255,0.24)] active:translate-y-[1px] active:scale-[0.99]"
                                style={{ background: 'linear-gradient(155deg, rgba(25,28,36,0.88) 0%, rgba(10,12,16,0.93) 50%, rgba(4,4,6,0.97) 100%)' }}
                            >
                                {/* Sculpted Room Top Plate */}
                                <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/[0.07]">
                                    <span className="text-[10.5px] font-mono font-semibold text-white/45 tabular-nums tracking-[0.06em]">
                                        #{String(index + 1).padStart(2, '0')}
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-white/60">
                                        {cartel.isPrivate ? (
                                            <>
                                                <Icons.Lock className="w-3 h-3 text-white/60" />
                                                <span>{t('CARTELS_PRIVATE', 'Private')}</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/90" />
                                                <span>{t('CARTELS_MEMBERS', 'Members')}: {cartel.members?.length || 0}</span>
                                            </>
                                        )}
                                    </span>
                                </div>

                                <div className="flex items-center gap-3.5 min-w-0">
                                    {/* Framed 3D Room Emblem */}
                                    <div className="w-14 h-14 rounded-2xl bg-[#0b0d12] overflow-hidden shrink-0 border border-white/[0.15] border-t-white/[0.28] shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_8px_16px_rgba(0,0,0,0.8)] flex items-center justify-center">
                                        {cartel.image ? (
                                            <img src={cartel.image} alt={cartel.name} className="w-full h-full object-cover" loading="lazy" />
                                        ) : (
                                            <Icons.Users className="w-6 h-6 text-white/55" />
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <h3 className="text-white font-bold text-[15px] leading-[1.3] pb-[1px] truncate">
                                            {cartel.name}
                                        </h3>
                                        <p className="text-white/55 text-[12.5px] truncate mt-0.5">
                                            {cartel.description || t('CARTELS_NO_DESC', 'No description')}
                                        </p>
                                        <div className="text-white/45 text-[11.5px] font-medium mt-1.5 tabular-nums flex items-center gap-1.5">
                                            <span>{cartel.members?.length || 0} {t('CARTELS_MEMBERS', 'Members')}</span>
                                        </div>
                                    </div>
                                    <div className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/[0.1] sm:group-hover:bg-white sm:group-hover:text-black text-white/55 flex items-center justify-center shrink-0 transition-all shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
                                        <Icons.ChevronRight className="w-4 h-4" />
                                    </div>
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <AnimatePresence>
                {isCreateModalOpen && (
                    <CreateCartelModal
                        t={t}
                        onClose={() => setIsCreateOpen(false)}
                        onCreated={(c) => { setCartels([c, ...cartels]); setIsCreateOpen(false); }}
                    />
                )}
            </AnimatePresence>
        </div>
    );
};

const CreateCartelModal = ({ onClose, onCreated, t }) => {
    const [name, setName] = useState('');
    const [desc, setDesc] = useState('');
    const [imageFile, setImageFile] = useState(null);
    const [imageUrl, setImageUrl] = useState('');
    const [enablePin, setEnablePin] = useState(false);
    const [pin, setPin] = useState('');
    const [loading, setLoading] = useState(false);
    const fileInputRef = React.useRef(null);
    const { viewportBounds } = useVisualViewportBounds(true);

    const previewUrl = React.useMemo(() => {
        if (imageFile) return URL.createObjectURL(imageFile);
        return imageUrl || '';
    }, [imageFile, imageUrl]);

    useEffect(() => {
        return () => {
            if (imageFile && previewUrl) {
                try { URL.revokeObjectURL(previewUrl); } catch {}
            }
        };
    }, [imageFile, previewUrl]);

    const handleSubmit = async (e) => {
        if (e?.preventDefault) e.preventDefault();
        if (!name.trim()) return;
        try {
            setLoading(true);
            const formData = new FormData();
            formData.append('name', name.trim());
            formData.append('description', desc.trim());
            if (enablePin && pin.trim()) formData.append('pin', pin.trim());
            if (imageFile) {
                const optimized = await compressImageTo4K(imageFile, { maxDim: 2560, maxBytes: 8.5 * 1024 * 1024 });
                formData.append('image', optimized);
            } else if (imageUrl.trim()) {
                formData.append('image', imageUrl.trim());
            }
            const res = await axios.post('/cartels', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
            onCreated(res.data);
        } catch (err) {
            console.error(err);
            alert(err.response?.data || t('CARTELS_CREATE_ERROR', 'Error creating session'));
        } finally {
            setLoading(false);
        }
    };

    return ReactDOM.createPortal(
        <div
            className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
            style={getViewportOverlayStyle(viewportBounds)}
        >
            <div className="absolute inset-0 bg-black/85" onClick={onClose} />
            <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 32, stiffness: 320 }}
                className="relative w-full sm:max-w-md bg-[#000000] border-t border-[var(--app-border)] sm:border sm:rounded-[24px] rounded-t-[24px] flex flex-col overflow-hidden"
                data-dark-surface="true"
                style={{
                    maxHeight: viewportBounds
                        ? (viewportBounds.isKeyboardOpen ? '98%' : `min(${Math.round(viewportBounds.height * 0.9)}px, 700px)`)
                        : 'min(88dvh, 700px)',
                    paddingTop: 'max(1rem, calc(env(safe-area-inset-top, 0px) + 4px))',
                    paddingBottom: viewportBounds?.isKeyboardOpen ? '0.5rem' : 'max(1rem, env(safe-area-inset-bottom, 0px))'
                }}
            >
                <div className="absolute top-2 left-1/2 -translate-x-1/2 w-10 h-1 rounded-full bg-white/20 sm:hidden" />

                {/* Header */}
                <div className="flex-none flex items-center justify-between px-5 pb-3 pt-1 border-b border-white/[0.09]">
                    <button type="button" onClick={onClose} className="sm:hidden text-[14px] font-medium text-white/60 hover:text-white cursor-pointer">
                        {t('CANCEL', 'Cancel')}
                    </button>
                    <h2 className="text-[16px] sm:text-[17px] font-bold text-white tracking-[-0.015em] truncate px-1">
                        {t('CARTELS_ESTABLISH', 'Create Session')}
                    </h2>
                    <button
                        type="button"
                        disabled={loading || !name.trim()}
                        onClick={handleSubmit}
                        className="sm:hidden px-3.5 py-1.5 bg-white hover:opacity-90 disabled:opacity-40 text-black font-bold text-[12.5px] rounded-full cursor-pointer whitespace-nowrap shrink-0"
                    >
                        {loading ? '...' : t('CREATE', 'Create')}
                    </button>
                    <button type="button" onClick={onClose} className="hidden sm:flex w-8 h-8 items-center justify-center rounded-full bg-white/[0.06] border border-white/[0.1] text-white/70 hover:text-white cursor-pointer">
                        <Icons.X className="w-4 h-4" />
                    </button>
                </div>

                {/* Form */}
                <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-4 min-h-0 oled-scrollbar">
                    <form onSubmit={handleSubmit} id="cartelForm" className="flex flex-col gap-4">
                        <div className="flex flex-col gap-1.5">
                            <label className="text-[12px] font-semibold text-white/65 pl-0.5">{t('CARTELS_NAME', 'Session name')}</label>
                            <input
                                type="text"
                                required
                                value={name}
                                onChange={e => setName(e.target.value)}
                                className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-xl px-3.5 py-3 text-[16px] sm:text-[14.5px] text-white placeholder:text-white/35 focus:border-white/35 outline-none"
                                placeholder={t('CARTELS_NAME_PH', 'e.g. Founders Club')}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label className="text-[12px] font-semibold text-white/65 pl-0.5">{t('CARTELS_DESC', 'Description')}</label>
                            <textarea
                                value={desc}
                                onChange={e => setDesc(e.target.value)}
                                className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-xl px-3.5 py-3 text-[16px] sm:text-[14.5px] text-white placeholder:text-white/35 focus:border-white/35 outline-none min-h-[84px] resize-none oled-scrollbar"
                                placeholder={t('CARTELS_DESC_PH', 'What is this session about?')}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label className="text-[12px] font-semibold text-white/65 pl-0.5">{t('CARTELS_IMAGE', 'Cover image')}</label>
                            {previewUrl && (
                                <div className="relative w-full rounded-xl overflow-hidden bg-neutral-950 border border-white/[0.1]">
                                    <img src={previewUrl} className="relative z-10 w-full max-h-44 object-contain" alt="" />
                                    <button
                                        type="button"
                                        onClick={() => { setImageFile(null); setImageUrl(''); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                                        className="absolute top-2 right-2 z-20 w-8 h-8 bg-black/80 border border-white/15 rounded-full hover:bg-black flex items-center justify-center cursor-pointer"
                                    >
                                        <Icons.X className="w-4 h-4 text-white" />
                                    </button>
                                </div>
                            )}
                            <input
                                type="file"
                                accept="image/*"
                                ref={fileInputRef}
                                onChange={e => {
                                    const picked = e.target.files?.[0];
                                    if (!picked) return;
                                    if (isVideoFile(picked)) {
                                        alert(t('NO_VIDEO_ALLOWED_SESSIONS', 'Videos are not allowed in Sessions. Please upload an image.'));
                                        e.target.value = '';
                                        return;
                                    }
                                    setImageFile(picked);
                                    setImageUrl('');
                                }}
                                className="hidden"
                            />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="w-full bg-[#0b0b0c] border border-dashed border-white/20 rounded-xl p-3 text-white/85 hover:border-white/35 transition-colors text-[13px] flex justify-center items-center gap-2 font-semibold cursor-pointer"
                            >
                                <Icons.Image className="w-4 h-4 text-white/70" />
                                <span className="truncate">{imageFile ? imageFile.name : t('CARTELS_UPLOAD_IMG', 'Upload image')}</span>
                            </button>
                            {!imageFile && !imageUrl && (
                                <input
                                    type="text"
                                    value={imageUrl}
                                    onChange={e => setImageUrl(e.target.value)}
                                    className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-[16px] sm:text-[13.5px] text-white placeholder:text-white/35 focus:border-white/35 outline-none"
                                    placeholder={t('CARTELS_IMAGE_URL_PH', 'Or paste image link...')}
                                />
                            )}
                        </div>

                        <div className="flex flex-col gap-2 pt-1">
                            <div className="flex items-center justify-between px-0.5">
                                <div>
                                    <label className="text-[13px] font-semibold text-white block">{t('CARTELS_PIN_TOGGLE', 'Require PIN')}</label>
                                    <span className="text-[11px] text-white/45">{t('CARTELS_PRIVATE', 'Private')}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => { setEnablePin(!enablePin); if (enablePin) setPin(''); }}
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${enablePin ? 'bg-white' : 'bg-white/20'}`}
                                >
                                    <span className={`inline-block h-4 w-4 transform rounded-full transition-transform ${enablePin ? 'translate-x-6 bg-black' : 'translate-x-1 bg-white'}`} />
                                </button>
                            </div>
                            {enablePin && (
                                <input
                                    type="text"
                                    value={pin}
                                    onChange={e => setPin(e.target.value)}
                                    className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-xl px-3.5 py-3 text-[16px] sm:text-[14.5px] text-white placeholder:text-white/35 focus:border-white/35 outline-none"
                                    placeholder={t('CARTELS_PIN_PH', 'Enter PIN code...')}
                                />
                            )}
                        </div>

                        <button
                            disabled={loading || !name.trim()}
                            type="submit"
                            form="cartelForm"
                            className="hidden sm:flex w-full bg-white hover:opacity-90 text-black font-bold text-[14px] py-3 rounded-full items-center justify-center active:scale-[0.985] transition-all disabled:opacity-40 mt-1 cursor-pointer"
                        >
                            {loading ? t('CARTELS_FOUNDING', 'Creating...') : t('CARTELS_ESTABLISH', 'Create Session')}
                        </button>
                    </form>
                </div>
            </motion.div>
        </div>,
        document.body
    );
};
