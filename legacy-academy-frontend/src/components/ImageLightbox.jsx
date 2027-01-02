import React, { useEffect, useState, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Icons } from './Icons';
import { playSound } from '../utils/sounds';

const isSameId = (a, b) => {
    if (!a || !b) return false;
    const idA = typeof a === 'object' ? a._id || a.id : a;
    const idB = typeof b === 'object' ? b._id || b.id : b;
    return String(idA) === String(idB);
};

// Deliver full 4K on desktop/PC, crisp bandwidth-saving resolution on mobile/Data Saver
const upgradeToHighResUrl = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
    if (
        rawUrl.includes('/video/upload/') ||
        rawUrl.match(/\.(mp4|webm|mov|m4v)(\?|$)/i)
    ) {
        return rawUrl;
    }
    if (rawUrl.includes('cloudinary.com') && rawUrl.includes('/image/upload/')) {
        const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
        const isMobileUA = /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
        const conn = typeof navigator !== 'undefined' ? (navigator.connection || navigator.mozConnection || navigator.webkitConnection) : null;
        const isEcoNetwork = Boolean(conn && (conn.saveData || /^(slow-)?2g|3g$/i.test(String(conn.effectiveType || ''))));
        const isDesktop = typeof window !== 'undefined' && !isMobileUA && window.innerWidth >= 1024 && !isEcoNetwork;
        const tx = isDesktop
            ? 'w_3840,c_limit,q_auto:best,f_auto'
            : (isEcoNetwork ? 'w_960,c_limit,q_auto:eco,f_auto' : 'w_1440,c_limit,q_auto:good,f_auto');
        const clean = rawUrl.replace(/([?&])t=[^&]+(&|$)/, '$1').replace(/[?&]$/, '');
        if (/\/image\/upload\/[^/]+\/v\d+\//i.test(clean)) {
            return clean.replace(
                /\/image\/upload\/[^/]+\/(v\d+\/)/i,
                `/image/upload/${tx}/$1`
            );
        }
        return clean.replace(
            '/image/upload/',
            `/image/upload/${tx}/`
        );
    }
    return rawUrl;
};

export const ImageLightbox = ({
    src,
    onClose,
    alt = 'Image',
    post = null,
    user = null,
    onLike = null,
    onRepost = null,
    onComment = null,
    onShare = null,
    onDislike = null
}) => {
    const [loaded, setLoaded] = useState(false);
    const [failed, setFailed] = useState(false);
    const [localLikes, setLocalLikes] = useState(post?.likes || []);
    const [localReposts, setLocalReposts] = useState(post?.reposts || []);
    const [likePop, setLikePop] = useState(0);
    const [repostPop, setRepostPop] = useState(0);
    const [localDislikes, setLocalDislikes] = useState(post?.dislikes || []);
    const [dislikePop, setDislikePop] = useState(0);
    const imgRef = useRef(null);

    const highResSrc = useMemo(() => upgradeToHighResUrl(src), [src]);
    const isVideoMedia = Boolean(
        (post?.videoUrl && !post?.image) ||
        (typeof src === 'string' && (src.includes('.mp4') || src.includes('.webm') || src.includes('.mov') || src.includes('/video/upload/')))
    );

    useEffect(() => {
        if (post?.likes) setLocalLikes(post.likes);
        if (post?.reposts) setLocalReposts(post.reposts);
        if (post?.dislikes) setLocalDislikes(post.dislikes);
    }, [post]);

    useEffect(() => {
        if (!highResSrc) return undefined;
        setLoaded(false);
        setFailed(false);

        if (imgRef.current && imgRef.current.complete) {
            setLoaded(true);
        }

        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKeyDown);

        return () => {
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [highResSrc, onClose]);

    if (!src) return null;

    const isLiked = localLikes.some(id => isSameId(id, user?._id));
    const isReposted = localReposts.some(id => isSameId(id, user?._id));
    const isDisliked = localDislikes.some(id => isSameId(id, user?._id));

    const handleLikeClick = (e) => {
        e.stopPropagation();
        if (!post?._id || !onLike) return;
        playSound(isLiked ? 'cyber_unlike' : 'cyber_like');
        setLikePop(v => v + 1);
        if (isLiked) {
            setLocalLikes(prev => prev.filter(id => !isSameId(id, user?._id)));
        } else {
            setLocalLikes(prev => [...prev, user?._id || 'me']);
        }
        onLike(post._id);
    };

    const handleRepostClick = (e) => {
        e.stopPropagation();
        if (!post?._id || !onRepost) return;
        setRepostPop(v => v + 1);
        if (isReposted) {
            setLocalReposts(prev => prev.filter(id => !isSameId(id, user?._id)));
        } else {
            setLocalReposts(prev => [...prev, user?._id || 'me']);
        }
        onRepost(post._id);
    };

    const handleDislikeClick = (e) => {
        e.stopPropagation();
        if (!post?._id || !onDislike) return;
        setDislikePop(v => v + 1);
        if (isDisliked) {
            setLocalDislikes(prev => prev.filter(id => !isSameId(id, user?._id)));
        } else {
            setLocalDislikes(prev => [...prev, user?._id || 'me']);
        }
        onDislike(post._id);
    };

    const authorName = post?.author?.username || (typeof post?.author === 'string' ? post.author : 'Author');

    return createPortal(
        <div
            className="image-lightbox fixed inset-0 z-[20000] flex flex-col items-center justify-between bg-black/96 backdrop-blur-2xl select-none overscroll-contain"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label={alt}
            style={{
                touchAction: 'none'
            }}
        >
            {/* TOP BAR */}
            <div 
                className="w-full flex items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top,12px))] pb-3 z-50 bg-gradient-to-b from-black/90 via-black/50 to-transparent shrink-0"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center gap-3 min-w-0">
                    <button
                        type="button"
                        onClick={() => { playSound('cyber_close'); onClose(); }}
                        className="w-9 h-9 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 active:scale-95 text-white transition-all cursor-pointer backdrop-blur-md shrink-0"
                        aria-label="Close"
                    >
                        <Icons.X className="w-[18px] h-[18px] text-white" />
                    </button>

                    {post && (
                        <div className="flex items-center gap-2.5 min-w-0">
                            {post.author?.profilePic && (
                                <img 
                                    src={post.author.profilePic} 
                                    alt="" 
                                    className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
                                />
                            )}
                            <span className="font-semibold text-[14px] text-white leading-tight truncate max-w-[200px] sm:max-w-xs">
                                {authorName}
                            </span>
                        </div>
                    )}
                </div>

                <div className="w-9 shrink-0" />
            </div>

            {/* CENTER IMAGE / VIDEO */}
            <div 
                className="relative flex-1 w-full flex items-center justify-center overflow-hidden px-2 sm:px-4 py-2 min-h-0"
                style={{ touchAction: 'pan-x pan-y pinch-zoom' }}
            >
                {!loaded && !failed && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <Icons.Loader className="w-9 h-9 text-white/60 animate-spin" />
                    </div>
                )}

                {failed ? (
                    <div className="text-center px-6 text-white/70">
                        <Icons.Image className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="text-sm font-semibold">Media unavailable</p>
                    </div>
                ) : isVideoMedia ? (
                    <video
                        src={highResSrc}
                        controls
                        autoPlay
                        playsInline
                        className={`max-w-[98vw] max-h-[calc(100dvh-150px)] sm:max-h-[82vh] w-auto h-auto object-contain rounded-xl transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
                        onClick={(e) => e.stopPropagation()}
                        onLoadedData={() => setLoaded(true)}
                        onError={() => setFailed(true)}
                    />
                ) : (
                    <img
                        ref={imgRef}
                        src={highResSrc}
                        alt={alt}
                        className={`max-w-[98vw] max-h-[calc(100dvh-150px)] sm:max-h-[82vh] w-auto h-auto object-contain rounded-xl transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
                        style={{ imageRendering: 'high-quality' }}
                        onClick={(e) => e.stopPropagation()}
                        onLoad={() => setLoaded(true)}
                        onError={() => setFailed(true)}
                        draggable={false}
                    />
                )}
            </div>

            {/* BOTTOM BAR / ACTIONS */}
            <div 
                className="w-full bg-gradient-to-t from-black via-black/85 to-transparent pt-4 pb-[max(16px,env(safe-area-inset-bottom,16px))] px-4 z-50 flex flex-col items-center pointer-events-auto shrink-0"
                onClick={(e) => e.stopPropagation()}
            >
                {post?.desc && (
                    <p className="w-full max-w-xl text-center text-[13px] sm:text-[14.5px] text-white/90 leading-snug line-clamp-2 mb-2.5 select-text px-2">
                        {post.desc}
                    </p>
                )}

                {post ? (
                    <div className="flex items-center justify-between w-full max-w-md px-4 py-1.5 text-gray-300 bg-white/[0.08] backdrop-blur-xl rounded-full border border-white/10">
                        {/* LIKE (Red Heart) */}
                        <button
                            type="button"
                            onClick={handleLikeClick}
                            className={`group flex items-center gap-1.5 text-[13px] font-medium transition-colors cursor-pointer px-2 ${isLiked ? 'text-[#c1121f]' : 'text-gray-300 hover:text-[#c1121f]'}`}
                            title="Like"
                        >
                            <div className={`p-1.5 rounded-full transition-colors ${isLiked ? 'bg-[#c1121f]/15' : 'group-hover:bg-[#c1121f]/15'}`}>
                                <Icons.Heart key={`lk-pop-${likePop}`} className={`w-5 h-5 ${isLiked ? 'text-[#c1121f] fill-current' : 'text-gray-300 group-hover:text-[#c1121f]'}`} />
                            </div>
                            <span className="tabular-nums text-xs">{localLikes.length}</span>
                        </button>

                        {/* REPLY */}
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onComment ? onComment(post) : onClose();
                            }}
                            className="group flex items-center gap-1.5 text-[13px] font-medium text-gray-300 hover:text-white transition-colors cursor-pointer px-2"
                            title="Reply"
                        >
                            <div className="p-1.5 rounded-full group-hover:bg-white/10 transition-colors">
                                <Icons.MessageSquare className="w-5 h-5 text-gray-300 group-hover:text-white" />
                            </div>
                            <span className="tabular-nums text-xs">{post.comments?.length || 0}</span>
                        </button>

                        {/* REPOST */}
                        <button
                            type="button"
                            onClick={handleRepostClick}
                            className={`group flex items-center gap-1.5 text-[13px] font-medium transition-colors cursor-pointer px-2 ${isReposted ? 'text-[#c1121f]' : 'text-gray-300 hover:text-[#c1121f]'}`}
                            title="Repost"
                        >
                            <div className="p-1.5 rounded-full group-hover:bg-[#c1121f]/15 transition-colors">
                                <Icons.RefreshCcw key={`rp-pop-${repostPop}`} className={`w-5 h-5 ${isReposted ? 'text-[#c1121f]' : 'text-gray-300 group-hover:text-[#c1121f]'}`} />
                            </div>
                            <span className="tabular-nums text-xs">{localReposts.length}</span>
                        </button>

                        {/* DISLIKE (Facebook Blue) */}
                        <button
                            type="button"
                            onClick={handleDislikeClick}
                            className={`group flex items-center gap-1.5 text-[13px] font-medium transition-colors cursor-pointer px-2 ${isDisliked ? 'text-[#c1121f]' : 'text-gray-300 hover:text-[#c1121f]'}`}
                            title="Dislike"
                        >
                            <div className={`p-1.5 rounded-full transition-colors ${isDisliked ? 'bg-[#c1121f]/15' : 'group-hover:bg-[#c1121f]/15'}`}>
                                <Icons.ThumbsDown key={`dk-pop-${dislikePop}`} className={`w-5 h-5 ${isDisliked ? 'text-[#c1121f] fill-current' : 'text-gray-300 group-hover:text-[#c1121f]'}`} />
                            </div>
                            <span className="tabular-nums text-xs">{localDislikes.length}</span>
                        </button>
                    </div>
                ) : (
                    <div className="py-1" />
                )}
            </div>
        </div>,
        document.body
    );
};

export default ImageLightbox;
