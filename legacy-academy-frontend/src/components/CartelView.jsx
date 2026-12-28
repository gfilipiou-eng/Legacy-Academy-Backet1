import React, { useState, useEffect, useRef, useMemo } from 'react';
import ReactDOM from 'react-dom';
import axios from '../api';
import { Icons } from './Icons';
import { motion, AnimatePresence } from 'framer-motion';
import { useVisualViewportBounds, getViewportOverlayStyle } from '../utils/visualViewport';
import { compressImageTo4K, isVideoFile } from '../utils/imageCompress';

/* ─── Shared Session Post Modal (used for both Create and Edit) ────────────── */
const CartelPostModal = ({ cartel, user, t, onClose, onPosted, editPost = null }) => {
    const isEdit = !!editPost;
    const [desc, setDesc] = useState(editPost?.desc || '');
    const [imageFile, setImageFile] = useState(null);
    const [imagePreview, setImagePreview] = useState(editPost?.image || null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const fileRef = useRef(null);
    const { viewportBounds } = useVisualViewportBounds(true);

    useEffect(() => {
        return () => {
            if (imageFile && imagePreview && imagePreview.startsWith('blob:')) {
                try { URL.revokeObjectURL(imagePreview); } catch {}
            }
        };
    }, [imageFile, imagePreview]);

    const handleFile = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (isVideoFile(file)) {
            alert(t('NO_VIDEO_ALLOWED_SESSIONS', 'Videos are not allowed in Sessions. Please upload an image.'));
            e.target.value = '';
            return;
        }
        setImageFile(file);
        setImagePreview(URL.createObjectURL(file));
    };

    const handleSubmit = async () => {
        if (isSubmitting || (!desc.trim() && !imageFile && !imagePreview)) return;
        setIsSubmitting(true);
        try {
            const fd = new FormData();
            fd.append('desc', desc);
            if (!isEdit) fd.append('cartelId', cartel._id);
            if (imageFile) {
                const optimized = await compressImageTo4K(imageFile, { maxDim: 3840, maxBytes: 8.5 * 1024 * 1024 });
                fd.append('image', optimized);
            }

            let res;
            if (isEdit) {
                res = await axios.put(`/posts/${editPost._id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
            } else {
                res = await axios.post('/posts', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
            }
            onPosted(res.data, isEdit);
            onClose();
        } catch (e) {
            console.error(e);
            alert(t('POST_FAILED', 'Failed to post'));
        } finally {
            setIsSubmitting(false);
        }
    };

    return ReactDOM.createPortal(
        <div
            className="fixed inset-0 z-[99999] flex items-stretch sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
            style={getViewportOverlayStyle(viewportBounds)}
        >
            <div className="absolute inset-0 bg-black/85" onClick={onClose} />
            <motion.div
                initial={{ scale: 0.96, y: 80 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.96, y: 80 }}
                transition={{ duration: 0.18 }}
                className="relative w-full max-w-full sm:max-w-md bg-[#000000] border-0 sm:border border-white/[0.11] px-5 sm:px-6 rounded-none sm:rounded-[24px] flex flex-col h-full sm:h-auto sm:max-h-[90vh] overflow-hidden"
                data-dark-surface="true"
                style={{
                    paddingTop: 'max(1rem, calc(env(safe-area-inset-top, 0px) + 8px))',
                    paddingBottom: viewportBounds?.isKeyboardOpen ? '0.75rem' : 'max(1.25rem, env(safe-area-inset-bottom, 0px))',
                    '--app-bg': '#000000',
                    '--app-text': '#e7e9ea',
                    '--app-secondary': '#71767b',
                    '--app-border': 'rgba(255,255,255,0.11)',
                    '--app-hover': 'rgba(255,255,255,0.05)',
                }}
            >
                {/* Header */}
                <div className="flex-none flex items-center justify-between pb-3 border-b border-white/[0.09] mb-4">
                    <button type="button" onClick={onClose} className="sm:hidden text-[14px] font-medium text-white/60 hover:text-white cursor-pointer">
                        {t('CANCEL', 'Cancel')}
                    </button>
                    <h2 className="text-[16px] sm:text-[17px] font-bold text-white tracking-[-0.015em]">
                        {isEdit ? t('EDIT_POST', 'Edit') : t('UPLOAD_TITLE', 'New post')}
                    </h2>
                    <button
                        type="button"
                        disabled={isSubmitting || (!desc.trim() && !imageFile && !imagePreview)}
                        onClick={handleSubmit}
                        className="sm:hidden px-3.5 py-1.5 bg-white hover:opacity-90 disabled:opacity-40 text-black font-bold text-[12.5px] rounded-full cursor-pointer whitespace-nowrap shrink-0"
                    >
                        {isSubmitting ? '...' : (isEdit ? t('SAVE', 'Save') : t('POST', 'Post'))}
                    </button>
                    <button type="button" onClick={onClose} className="hidden sm:flex w-8 h-8 items-center justify-center rounded-full bg-white/[0.06] border border-white/[0.1] text-white/70 hover:text-white cursor-pointer">
                        <Icons.X className="w-4 h-4" />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 min-h-0 overflow-y-auto oled-scrollbar pr-0.5 pb-6 sm:pb-4 flex flex-col gap-4">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 relative shrink-0 rounded-full overflow-hidden bg-neutral-900 border border-white/[0.1]">
                            {user?.profilePic
                                ? <img src={user.profilePic} className="w-full h-full object-cover" alt="" />
                                : <Icons.User className="w-4 h-4 m-2.5 text-white/50" />}
                        </div>
                        <span className="text-[13.5px] font-semibold text-white truncate">{user?.username}</span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between px-0.5">
                            <span className="text-[12px] font-semibold text-white/60">{t('DESCRIPTION', 'Message')}</span>
                            <span className="text-[11px] font-mono text-white/35 tabular-nums">{desc.length}/300</span>
                        </div>
                        <textarea
                            value={desc}
                            onChange={(e) => setDesc(e.target.value)}
                            maxLength={300}
                            placeholder={t('DECRYPT_PH', "What's new?")}
                            className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-2xl px-4 py-3.5 text-[16px] sm:text-[15px] text-white outline-none min-h-[140px] resize-none placeholder:text-white/35 oled-scrollbar font-normal leading-[1.45] break-words whitespace-pre-wrap focus:border-white/35"
                        />
                    </div>

                    {imagePreview && (
                        <div className="relative w-full rounded-xl overflow-hidden bg-neutral-950 border border-white/[0.1]">
                            <img src={imagePreview} className="relative z-10 w-full max-h-72 object-contain" alt="" />
                            <button
                                type="button"
                                onClick={() => { setImageFile(null); setImagePreview(null); if (fileRef.current) fileRef.current.value = ''; }}
                                className="absolute top-2 right-2 z-20 w-8 h-8 bg-black/80 border border-white/15 rounded-full hover:bg-black flex items-center justify-center cursor-pointer"
                            >
                                <Icons.X className="w-4 h-4 text-white" />
                            </button>
                        </div>
                    )}

                    <input type="file" accept="image/*" ref={fileRef} onChange={handleFile} className="hidden" />
                    <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="w-full bg-[#0b0b0c] border border-dashed border-white/20 rounded-xl p-3.5 text-white/85 hover:border-white/35 transition-colors text-[13px] flex justify-center items-center gap-2 font-semibold cursor-pointer"
                    >
                        <Icons.Image className="w-4 h-4 text-white/70" />
                        <span className="truncate">{imageFile ? imageFile.name : t('CARTELS_UPLOAD_IMG', 'Upload image')}</span>
                    </button>
                </div>

                {/* Desktop submit */}
                <div className="hidden sm:block flex-none pt-3.5 border-t border-white/[0.09] mt-2">
                    <button
                        type="button"
                        disabled={isSubmitting || (!desc.trim() && !imageFile && !imagePreview)}
                        onClick={handleSubmit}
                        className="w-full bg-white hover:opacity-90 text-black font-bold text-[14px] py-3 rounded-full active:scale-[0.985] transition-all disabled:opacity-40 cursor-pointer"
                    >
                        {isSubmitting ? '...' : (isEdit ? t('SAVE', 'Save') : t('POST', 'Post'))}
                    </button>
                </div>
            </motion.div>
        </div>,
        document.body
    );
};

/* ─── Edit Session Modal ───────────────────────────────────────────────────── */
const EditCartelModal = ({ onClose, onUpdated, cartel, t }) => {
    const [name, setName] = useState(cartel.name || '');
    const [desc, setDesc] = useState(cartel.description || '');
    const [imageFile, setImageFile] = useState(null);
    const [imageUrl, setImageUrl] = useState(cartel.image || '');
    const [enablePin, setEnablePin] = useState(cartel.isPrivate || false);
    const [pin, setPin] = useState('');
    const [loading, setLoading] = useState(false);
    const fileInputRef = React.useRef(null);
    const { viewportBounds } = useVisualViewportBounds(true);

    const previewSrc = useMemo(() => {
        if (imageFile) return URL.createObjectURL(imageFile);
        return imageUrl || '';
    }, [imageFile, imageUrl]);

    useEffect(() => {
        return () => {
            if (imageFile && previewSrc) {
                try { URL.revokeObjectURL(previewSrc); } catch {}
            }
        };
    }, [imageFile, previewSrc]);

    const handleSubmit = async (e) => {
        e?.preventDefault();
        if (!name.trim()) return;
        try {
            setLoading(true);
            const formData = new FormData();
            formData.append('name', name.trim());
            formData.append('description', desc.trim());
            if (imageFile) {
                const optimized = await compressImageTo4K(imageFile, { maxDim: 2560, maxBytes: 8.5 * 1024 * 1024 });
                formData.append('image', optimized);
            } else if (imageUrl) {
                formData.append('image', imageUrl);
            }
            if (enablePin && pin.trim()) formData.append('pin', pin.trim());
            else if (!enablePin) formData.append('pin', '');
            const res = await axios.put(`/cartels/${cartel._id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
            onUpdated(res.data);
        } catch (err) {
            console.error(err);
            const msg = err.response?.data?.message || (typeof err.response?.data === 'string' ? err.response.data : null) || t('CARTELS_UPDATE_ERROR', 'Error updating session');
            alert(msg);
        } finally {
            setLoading(false);
        }
    };

    return ReactDOM.createPortal(
        <div
            className="fixed inset-0 z-[99999] flex items-stretch sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
            style={getViewportOverlayStyle(viewportBounds)}
        >
            <div className="absolute inset-0 bg-black/85" onClick={onClose} />
            <motion.div
                initial={{ scale: 0.96, y: 80 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.96, y: 80 }}
                transition={{ duration: 0.18 }}
                className="relative w-full max-w-full sm:max-w-md bg-[#000000] border-0 sm:border border-white/[0.11] px-5 sm:px-6 rounded-none sm:rounded-[24px] flex flex-col h-full sm:h-auto sm:max-h-[90vh] overflow-hidden"
                data-dark-surface="true"
                style={{
                    paddingTop: 'max(1rem, calc(env(safe-area-inset-top, 0px) + 8px))',
                    paddingBottom: viewportBounds?.isKeyboardOpen ? '0.75rem' : 'max(1.25rem, env(safe-area-inset-bottom, 0px))',
                }}
            >
                <div className="flex-none flex items-center justify-between pb-3 border-b border-white/[0.09] mb-4">
                    <button type="button" onClick={onClose} className="sm:hidden text-[14px] font-medium text-white/60 hover:text-white cursor-pointer">
                        {t('CANCEL', 'Cancel')}
                    </button>
                    <h2 className="text-[16px] sm:text-[17px] font-bold text-white tracking-[-0.015em]">
                        {t('CARTELS_EDIT', 'Edit')}
                    </h2>
                    <button
                        type="button"
                        disabled={loading || !name.trim()}
                        onClick={handleSubmit}
                        className="sm:hidden px-3.5 py-1.5 bg-white hover:opacity-90 disabled:opacity-40 text-black font-bold text-[12.5px] rounded-full cursor-pointer whitespace-nowrap shrink-0"
                    >
                        {loading ? '...' : t('CARTELS_SAVE', 'Save')}
                    </button>
                    <button type="button" onClick={onClose} className="hidden sm:flex w-8 h-8 items-center justify-center rounded-full bg-white/[0.06] border border-white/[0.1] text-white/70 hover:text-white cursor-pointer">
                        <Icons.X className="w-4 h-4" />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto oled-scrollbar pr-0.5 pb-6 sm:pb-4 flex flex-col gap-4">
                    <form onSubmit={handleSubmit} id="editCartelForm" className="flex flex-col gap-4">
                        <div className="flex flex-col gap-1.5">
                            <label className="text-[12px] font-semibold text-white/65 pl-0.5">{t('CARTELS_NAME', 'Session name')}</label>
                            <input type="text" required value={name} onChange={e => setName(e.target.value)} className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-xl px-3.5 py-3 text-[16px] sm:text-[14.5px] text-white focus:border-white/35 outline-none" placeholder={t('CARTELS_NAME_PH', 'e.g. Founders Club')} />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className="text-[12px] font-semibold text-white/65 pl-0.5">{t('CARTELS_DESC', 'Description')}</label>
                            <textarea value={desc} onChange={e => setDesc(e.target.value)} className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-xl px-3.5 py-3 text-[16px] sm:text-[14.5px] text-white focus:border-white/35 outline-none min-h-[96px] resize-none oled-scrollbar" placeholder={t('CARTELS_DESC_PH', 'What is this session about?')} />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className="text-[12px] font-semibold text-white/65 pl-0.5">{t('CARTELS_IMAGE', 'Cover image')}</label>
                            {previewSrc && (
                                <div className="relative w-full rounded-xl overflow-hidden bg-neutral-950 border border-white/[0.1]">
                                    <img src={previewSrc} className="relative z-10 w-full max-h-52 object-contain" alt="" />
                                    <button type="button" onClick={() => { setImageFile(null); setImageUrl(''); if (fileInputRef.current) fileInputRef.current.value = ''; }} className="absolute top-2 right-2 z-20 w-8 h-8 bg-black/80 border border-white/15 rounded-full hover:bg-black flex items-center justify-center cursor-pointer">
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
                            <button type="button" onClick={() => fileInputRef.current?.click()} className="w-full bg-[#0b0b0c] border border-dashed border-white/20 rounded-xl p-3 text-white/85 hover:border-white/35 transition-colors text-[13px] flex justify-center items-center gap-2 font-semibold cursor-pointer">
                                <Icons.Image className="w-4 h-4 text-white/70" />
                                <span className="truncate">{imageFile ? imageFile.name : t('CARTELS_UPLOAD_IMG', 'Upload image')}</span>
                            </button>
                            {!imageFile && (
                                <input type="text" value={imageUrl} onChange={e => setImageUrl(e.target.value)} className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-[16px] sm:text-[13.5px] text-white placeholder:text-white/35 focus:border-white/35 outline-none" placeholder={t('CARTELS_IMAGE_URL_PH', 'Or paste image link...')} />
                            )}
                        </div>
                        <div className="flex flex-col gap-2">
                            <div className="flex items-center justify-between px-0.5">
                                <div className="flex items-center gap-2">
                                    <label className="text-[13px] font-semibold text-white">{t('CARTELS_PIN_TOGGLE', 'Require PIN')}</label>
                                    {cartel.isPrivate && (
                                        <span className="px-2 py-0.5 bg-white/[0.08] border border-white/[0.14] rounded-full text-white/80 text-[10.5px] font-semibold">
                                            {t('CARTELS_PIN_SET', 'PIN active')}
                                        </span>
                                    )}
                                </div>
                                <button type="button" onClick={() => { setEnablePin(!enablePin); if (enablePin) setPin(''); }} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${enablePin ? 'bg-white' : 'bg-white/20'}`}>
                                    <span className={`inline-block h-4 w-4 transform rounded-full transition-transform ${enablePin ? 'translate-x-6 bg-black' : 'translate-x-1 bg-white'}`} />
                                </button>
                            </div>
                            {enablePin && (
                                <>
                                    <input
                                        type={cartel.isPrivate && pin === '' ? "password" : "text"}
                                        value={pin}
                                        onChange={e => setPin(e.target.value)}
                                        className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-xl px-3.5 py-3 text-[16px] sm:text-[14.5px] text-white focus:border-white/35 outline-none"
                                        placeholder={cartel.isPrivate ? t('CARTELS_PIN_CHANGE_PH', 'Type to change PIN') : t('CARTELS_PIN_PH', 'Enter PIN code...')}
                                    />
                                    {cartel.isPrivate && pin === '' && (
                                        <p className="text-[11px] text-white/45 pl-0.5">{t('CARTELS_PIN_KEEP_HINT', 'Leave blank to keep existing PIN')}</p>
                                    )}
                                </>
                            )}
                        </div>
                        <button disabled={loading || !name.trim()} type="submit" form="editCartelForm" className="hidden sm:flex w-full bg-white hover:opacity-90 text-black font-bold text-[14px] py-3 rounded-full items-center justify-center active:scale-[0.985] transition-all disabled:opacity-40 mt-1 cursor-pointer">
                            {loading ? '...' : t('CARTELS_SAVE', 'Save')}
                        </button>
                    </form>
                </div>
            </motion.div>
        </div>,
        document.body
    );
};

/* ─── Clean OLED Session Post Card ─────────────────────────────────────────── */
const CartelPostCard = ({ post, user, onEdit, onDelete, t }) => {
    const author = post.author || {};
    const isMe = String(author._id || author) === String(user?._id);
    const [showMenu, setShowMenu] = useState(false);
    const [menuPos, setMenuPos] = useState({ top: 0, right: 16, openUp: false });
    const menuBtnRef = useRef(null);

    const openMenu = (e) => {
        e.stopPropagation();
        if (showMenu) {
            setShowMenu(false);
            return;
        }
        const rect = menuBtnRef.current?.getBoundingClientRect();
        if (rect) {
            const vw = window.innerWidth || 360;
            const vh = window.innerHeight || 700;
            const openUp = vh - rect.bottom < 120 && rect.top > 120;
            setMenuPos({
                top: openUp ? rect.top - 6 : rect.bottom + 6,
                right: Math.max(12, vw - rect.right),
                openUp
            });
        }
        setShowMenu(true);
    };

    useEffect(() => {
        if (!showMenu) return undefined;
        const close = () => setShowMenu(false);
        const onKey = (ev) => { if (ev.key === 'Escape') close(); };
        window.addEventListener('keydown', onKey);
        window.addEventListener('resize', close);
        window.addEventListener('scroll', close, true);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', close);
            window.removeEventListener('scroll', close, true);
        };
    }, [showMenu]);

    const d = new Date(post.createdAt);
    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    const dateStr = d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const isAuthorFounder = String(author.role || '').toLowerCase() === 'founder';
    const roleLabel = isAuthorFounder ? t('ROLE_FOUNDER', 'Founder') : null;

    return (
        <div className="w-full px-3 sm:px-4 mb-3">
            <div className="relative rounded-[18px] overflow-hidden border border-white/[0.11] bg-black/70 backdrop-blur-md">
                <div className="p-4">
                    {/* Header row */}
                    <div className="flex items-start gap-3 mb-2.5">
                        <div className="w-9 h-9 rounded-full overflow-hidden bg-neutral-900 border border-white/[0.1] shrink-0 flex items-center justify-center">
                            {author.profilePic
                                ? <img src={author.profilePic} className="w-full h-full object-cover" alt="" loading="lazy" />
                                : <Icons.User className="w-4 h-4 text-white/45" />}
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[14px] font-bold text-white leading-[1.3] pb-[1px] truncate">
                                    {author.username || t('CARTELS_POST_AUTHOR_FALLBACK', 'Member')}
                                </span>
                                {isMe && (
                                    <span className="px-2 py-0.5 bg-white/[0.08] border border-white/[0.12] rounded-full text-[10.5px] font-semibold text-white/80">
                                        {t('CARTELS_POST_YOU', 'You')}
                                    </span>
                                )}
                                {roleLabel && (
                                    <span className="px-2 py-0.5 bg-[#120606] border border-red-500/35 rounded-full text-[10.5px] font-semibold text-[#ff5a3c]">
                                        {roleLabel}
                                    </span>
                                )}
                            </div>
                            <div className="text-[11.5px] text-white/45 mt-0.5 tabular-nums">
                                {dateStr} · {timeStr}
                            </div>
                        </div>

                        {isMe && (
                            <div className="relative shrink-0">
                                <button
                                    ref={menuBtnRef}
                                    type="button"
                                    onClick={openMenu}
                                    aria-label="Post options"
                                    aria-expanded={showMenu}
                                    className="w-8 h-8 flex items-center justify-center rounded-full text-white/55 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
                                >
                                    <Icons.MoreHorizontal className="w-4 h-4" />
                                </button>
                                {showMenu && ReactDOM.createPortal(
                                    <div className="fixed inset-0 z-[99999]" onClick={() => setShowMenu(false)}>
                                        <div
                                            onClick={(e) => e.stopPropagation()}
                                            className="fixed bg-[#0a0a0c] border border-white/[0.16] rounded-2xl overflow-hidden min-w-[168px] py-1 shadow-[0_14px_38px_rgba(0,0,0,0.85)]"
                                            style={{
                                                top: menuPos.top,
                                                right: menuPos.right,
                                                transform: menuPos.openUp ? 'translateY(-100%)' : 'none',
                                            }}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => { setShowMenu(false); onEdit(post); }}
                                                className="flex items-center gap-2.5 w-full px-4 py-3 text-[13.5px] text-white hover:bg-white/[0.08] transition font-medium cursor-pointer text-left"
                                            >
                                                <Icons.Edit className="w-4 h-4 text-white/75 shrink-0" />
                                                <span>{t('EDIT_POST', 'Edit')}</span>
                                            </button>
                                            <div className="h-px bg-white/[0.08] mx-2" />
                                            <button
                                                type="button"
                                                onClick={() => { setShowMenu(false); onDelete(post._id); }}
                                                className="flex items-center gap-2.5 w-full px-4 py-3 text-[13.5px] text-red-400 hover:bg-red-500/12 transition font-medium cursor-pointer text-left"
                                            >
                                                <Icons.Trash className="w-4 h-4 shrink-0" />
                                                <span>{t('DELETE', 'Delete')}</span>
                                            </button>
                                        </div>
                                    </div>,
                                    document.body
                                )}
                            </div>
                        )}
                    </div>

                    {/* Media */}
                    {(post.image || post.videoUrl) && (
                        <div className="relative w-full rounded-xl overflow-hidden bg-neutral-950 mb-2.5 border border-white/[0.08]">
                            {post.videoUrl
                                ? <video src={post.videoUrl} className="w-full max-h-80 object-contain" controls playsInline />
                                : <img src={post.image} className="w-full max-h-80 object-contain" alt="" loading="lazy" />}
                        </div>
                    )}

                    {/* Text content */}
                    {post.desc && (
                        <p className="text-[14.5px] text-white/92 font-normal whitespace-pre-wrap leading-[1.48] break-words">
                            {post.desc}
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
};

const isCartelMember = (cartelObj, u) => {
    if (!cartelObj || !u) return false;
    const uid = String(u._id || u.userId || u);
    if (!Array.isArray(cartelObj.members)) return false;
    return cartelObj.members.some(m => {
        const mid = String(m?._id || m?.userId || m);
        return mid === uid;
    });
};

/* ─── Main CartelView ─────────────────────────────────────────────────────── */
export const CartelView = ({ cartel, user, onBack, t, onUpdateCartel }) => {
    const [liveCartel, setLiveCartel] = useState(cartel);
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isMember, setIsMember] = useState(false);
    const [showJoinPinModal, setShowJoinPinModal] = useState(false);
    const [joinPinInput, setJoinPinInput] = useState('');
    const [isJoining, setIsJoining] = useState(false);
    const [memberCount, setMemberCount] = useState(0);
    const [isEditCartelOpen, setIsEditCartelOpen] = useState(false);
    const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);
    const [editingPost, setEditingPost] = useState(null);
    const { viewportBounds: pinViewportBounds } = useVisualViewportBounds(showJoinPinModal);
    const isCreator = Boolean(
        user && liveCartel?.creator && (
            String(user._id || user) === String(liveCartel.creator._id || liveCartel.creator) ||
            user.role === 'Founder'
        )
    );

    useEffect(() => {
        setLiveCartel(cartel);
    }, [cartel]);

    useEffect(() => {
        if (!liveCartel) return;
        const memberStatus = isCartelMember(liveCartel, user);
        setIsMember(memberStatus);
        setMemberCount(liveCartel.members?.length || (memberStatus ? 1 : 0));
        if (memberStatus || user?.role === 'Founder') {
            fetchPosts();
        }
    }, [liveCartel, user]);

    const fetchPosts = async () => {
        try {
            setLoading(true);
            const res = await axios.get(`/cartels/${liveCartel._id}/posts`);
            setPosts(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handlePostSaved = (savedPost, isEdit) => {
        if (isEdit) {
            setPosts(prev => prev.map(p => p._id === savedPost._id ? savedPost : p));
        } else {
            setPosts(prev => [savedPost, ...prev]);
        }
        setEditingPost(null);
    };

    const handleDeletePost = async (postId) => {
        try {
            await axios.delete(`/posts/${postId}`);
            setPosts(prev => prev.filter(p => p._id !== postId));
        } catch (err) {
            console.error(err);
            alert(t('CARTELS_POST_DELETE_ERROR', 'Error deleting post'));
        }
    };

    const handleDeleteCartel = async () => {
        try {
            await axios.delete(`/cartels/${liveCartel._id}`);
            onBack();
        } catch (err) {
            console.error(err);
            alert(t('CARTELS_DELETE_ERROR', 'Error deleting session'));
        }
    };

    const executeJoin = async (enteredPin = '') => {
        if (isJoining) return;
        setIsJoining(true);
        const pinToSend = String(enteredPin || '').trim();
        try {
            await axios.post(`/cartels/${liveCartel._id}/join`, { pin: pinToSend });
            const updatedRes = await axios.get(`/cartels/${liveCartel._id}`);
            const updatedCartel = updatedRes.data;
            setLiveCartel(updatedCartel);
            if (onUpdateCartel) onUpdateCartel(updatedCartel);

            const memberStatus = isCartelMember(updatedCartel, user);
            setIsMember(memberStatus);
            setMemberCount(updatedCartel.members?.length || (memberStatus ? 1 : 0));
            setShowJoinPinModal(false);
            setJoinPinInput('');
            if (memberStatus || user?.role === 'Founder') {
                fetchPosts();
            }
        } catch (err) {
            console.error(err);
            const msg = err.response?.data?.message || (typeof err.response?.data === 'string' ? err.response.data : null) || t('CARTELS_JOIN_LEAVE_ERROR', 'Error joining/leaving session');
            alert(msg);
        } finally {
            setIsJoining(false);
        }
    };

    const handleJoin = async () => {
        if (!isMember && liveCartel.isPrivate) {
            setJoinPinInput('');
            setShowJoinPinModal(true);
            return;
        }
        await executeJoin('');
    };

    const submitJoinPin = async (e) => {
        if (e) e.preventDefault();
        if (!joinPinInput.trim()) return;
        await executeJoin(joinPinInput);
    };

    return (
        <div className="w-full h-full flex flex-col bg-[#000000] z-[2000] fixed inset-0 overflow-y-auto pb-24 oled-scrollbar">
            {/* Sleek Executive Boardroom / Architectural Office Backdrop */}
            <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
                <img
                    src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=1600&q=75"
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover opacity-[0.2] grayscale contrast-[1.08]"
                />
                <div
                    className="absolute inset-0"
                    style={{
                        background: 'linear-gradient(180deg, rgba(0,0,0,0.68) 0%, rgba(4,5,7,0.88) 42%, rgba(0,0,0,0.97) 100%)'
                    }}
                />
                <div
                    className="absolute inset-0 opacity-[0.04]"
                    style={{
                        backgroundImage: 'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
                        backgroundSize: '48px 48px'
                    }}
                />
            </div>

            <div className="relative z-10 w-full max-w-[680px] mx-auto flex-1 flex flex-col">
                {/* Cover Banner */}
                <div className="relative w-full h-44 sm:h-56 bg-[#060607] shrink-0 overflow-hidden">
                    {liveCartel.coverImage ? (
                        <img src={liveCartel.coverImage} alt="" className="w-full h-full object-cover opacity-80" />
                    ) : (
                        <div className="w-full h-full" style={{ background: 'linear-gradient(135deg, #101012 0%, #030304 100%)' }} />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#000000] via-black/30 to-black/45" />

                    {/* Back button */}
                    <button
                        type="button"
                        onClick={onBack}
                        aria-label="Back"
                        className="absolute top-3.5 sm:top-5 left-3.5 sm:left-5 mt-[env(safe-area-inset-top)] z-50 w-10 h-10 bg-black/75 border border-white/20 rounded-full flex items-center justify-center text-white hover:bg-black transition cursor-pointer"
                    >
                        <Icons.Back className="w-5 h-5" />
                    </button>

                    {/* Creator controls */}
                    {isCreator && (
                        <div className="absolute top-3.5 sm:top-5 right-3.5 sm:right-5 mt-[env(safe-area-inset-top)] z-50 flex gap-2">
                            <button
                                type="button"
                                onClick={() => setIsEditCartelOpen(true)}
                                className="bg-black/75 border border-white/20 rounded-full px-3.5 py-2 text-white text-[12px] font-semibold hover:bg-black transition cursor-pointer"
                            >
                                {t('CARTELS_EDIT', 'Edit')}
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteCartel}
                                className="bg-red-600/90 rounded-full px-3.5 py-2 text-white text-[12px] font-semibold hover:bg-red-500 transition cursor-pointer"
                            >
                                {t('CARTELS_DELETE', 'Delete')}
                            </button>
                        </div>
                    )}

                    {/* Avatar + info */}
                    <div className="absolute bottom-3 left-4 right-4 flex items-end gap-3.5">
                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-neutral-900 border-2 border-black overflow-hidden shrink-0 flex items-center justify-center">
                            {liveCartel.image
                                ? <img src={liveCartel.image} alt={liveCartel.name} className="w-full h-full object-cover" />
                                : <Icons.Users className="w-7 h-7 text-white/50" />}
                        </div>
                        <div className="flex-1 min-w-0 pb-0.5">
                            <h1 className="text-[19px] sm:text-[24px] font-bold text-white leading-[1.25] pb-[1px] truncate flex items-center gap-1.5">
                                <span className="truncate">{liveCartel.name}</span>
                                {liveCartel.isPrivate && <Icons.Lock className="w-4 h-4 text-white/60 shrink-0" />}
                            </h1>
                            <p className="text-white/60 font-medium text-[12.5px] tabular-nums">
                                {memberCount} {t('CARTELS_MEMBERS', 'Members')}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={handleJoin}
                            className={`shrink-0 px-4 sm:px-5 py-2 rounded-full font-bold text-[12.5px] transition-colors cursor-pointer whitespace-nowrap ${
                                isMember
                                    ? 'bg-transparent text-white border border-white/25 hover:border-white/45'
                                    : 'bg-white text-black hover:opacity-90'
                            }`}
                        >
                            {isMember ? t('CARTELS_LEAVE', 'Leave') : t('CARTELS_JOIN', 'Join')}
                        </button>
                    </div>
                </div>

                {/* Description */}
                <div className="px-4 py-3 border-b border-white/[0.08]">
                    <p className="text-white/75 text-[14px] font-normal leading-[1.45]">
                        {liveCartel.description || t('CARTELS_WELCOME_DESC', 'Welcome to this session.')}
                    </p>
                </div>

                {/* Non-member lock */}
                {!isMember && user?.role !== 'Founder' && (
                    <div className="px-4 py-12 text-center space-y-2.5">
                        <Icons.Lock className="w-7 h-7 text-white/30 mx-auto" />
                        <p className="text-white/60 font-medium text-[13.5px]">
                            {t('CARTELS_JOIN_TO_VIEW', 'Join this session to view and create posts.')}
                        </p>
                    </div>
                )}

                {/* Compose bar */}
                {(isMember || user?.role === 'Founder') && (
                    <button
                        type="button"
                        className="mx-4 mt-4 mb-3 px-4 py-3 flex items-center gap-3 bg-black/70 backdrop-blur-md border border-white/[0.12] rounded-full cursor-pointer hover:border-white/25 transition text-left"
                        onClick={() => setIsCreatePostOpen(true)}
                    >
                        <div className="w-8 h-8 rounded-full bg-neutral-900 border border-white/[0.1] flex items-center justify-center shrink-0 overflow-hidden">
                            {user?.profilePic
                                ? <img src={user.profilePic} className="w-full h-full object-cover" alt="" />
                                : <Icons.User className="w-4 h-4 text-white/45" />}
                        </div>
                        <span className="text-white/50 font-normal text-[14px] flex-1 truncate">
                            {t('DECRYPT_PH', "What's new?")}
                        </span>
                        <Icons.Image className="w-4 h-4 text-white/65 shrink-0" />
                    </button>
                )}

                {/* Posts */}
                {(isMember || user?.role === 'Founder') && (
                    <div className="flex-1 pt-1">
                        {loading ? (
                            <div className="flex justify-center py-12">
                                <Icons.Loader className="w-7 h-7 text-white/50 animate-spin" />
                            </div>
                        ) : posts.length === 0 ? (
                            <div className="text-center py-12 px-4">
                                <p className="text-white/45 font-medium text-[13.5px]">
                                    {t('CARTELS_NO_INTEL', 'No posts yet.')}
                                </p>
                            </div>
                        ) : (
                            <div className="flex flex-col py-1">
                                {posts.map(post => (
                                    <CartelPostCard
                                        key={post._id}
                                        post={post}
                                        user={user}
                                        onEdit={(p) => setEditingPost(p)}
                                        onDelete={handleDeletePost}
                                        t={t}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Modals */}
            <AnimatePresence>
                {isCreatePostOpen && (
                    <CartelPostModal
                        key="create"
                        cartel={liveCartel}
                        user={user}
                        t={t}
                        onClose={() => setIsCreatePostOpen(false)}
                        onPosted={(p) => handlePostSaved(p, false)}
                    />
                )}
                {editingPost && (
                    <CartelPostModal
                        key="edit"
                        cartel={liveCartel}
                        user={user}
                        t={t}
                        editPost={editingPost}
                        onClose={() => setEditingPost(null)}
                        onPosted={(p) => handlePostSaved(p, true)}
                    />
                )}
                {showJoinPinModal && (
                    <div
                        key="joinPin"
                        className="fixed inset-0 z-[99999] flex items-center justify-center p-4 overflow-hidden"
                        style={getViewportOverlayStyle(pinViewportBounds)}
                    >
                        <div className="absolute inset-0 bg-black/85" onClick={() => !isJoining && setShowJoinPinModal(false)} />
                        <motion.div
                            initial={{ scale: 0.96, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.96, opacity: 0 }}
                            className="relative w-full max-w-sm bg-[#000000] border border-white/[0.12] rounded-[22px] p-5 flex flex-col gap-4"
                        >
                            <form onSubmit={submitJoinPin} className="flex flex-col gap-4">
                                <div>
                                    <h3 className="text-white font-bold text-[16px]">{t('CARTELS_ENTER_PIN', 'Private Session')}</h3>
                                    <p className="text-white/55 text-[13px] mt-1">{t('CARTELS_PIN_PROMPT', 'Enter the PIN to join this session.')}</p>
                                </div>
                                <input
                                    type="password"
                                    value={joinPinInput}
                                    onChange={e => setJoinPinInput(e.target.value)}
                                    className="w-full bg-[#0b0b0c] border border-white/[0.12] rounded-xl p-3.5 text-white focus:border-white/35 outline-none tracking-[0.25em] text-center text-[17px] font-bold"
                                    placeholder="••••"
                                    autoFocus
                                    disabled={isJoining}
                                />
                                <div className="flex justify-end gap-2">
                                    <button
                                        type="button"
                                        disabled={isJoining}
                                        onClick={() => setShowJoinPinModal(false)}
                                        className="px-4 py-2 text-white/65 hover:text-white font-semibold text-[13px] cursor-pointer disabled:opacity-40"
                                    >
                                        {t('CANCEL', 'Cancel')}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isJoining || !joinPinInput.trim()}
                                        className="px-5 py-2 bg-white text-black rounded-full font-bold text-[13px] hover:opacity-90 disabled:opacity-40 cursor-pointer"
                                    >
                                        {isJoining ? t('CARTELS_JOINING', 'Joining...') : t('CARTELS_JOIN', 'Join')}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
                {isEditCartelOpen && (
                    <EditCartelModal
                        key="editCartel"
                        t={t}
                        cartel={liveCartel}
                        onClose={() => setIsEditCartelOpen(false)}
                        onUpdated={(updatedCartel) => {
                            setLiveCartel(updatedCartel);
                            onUpdateCartel?.(updatedCartel);
                            setIsEditCartelOpen(false);
                        }}
                    />
                )}
            </AnimatePresence>
        </div>
    );
};
