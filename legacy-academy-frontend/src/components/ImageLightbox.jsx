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

// Upgrade Cloudinary image URLs dynamically on CDN (0 extra storage) to 4K max crisp delivery
const upgradeToHighResUrl = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
    if (
        rawUrl.includes('/video/upload/') ||
        rawUrl.match(/\.(mp4|webm|mov|m4v)(\?|$)/i)
    ) {
        return rawUrl;
    }
    if (rawUrl.includes('cloudinary.com') && rawUrl.includes('/image/upload/')) {
        // Strip existing transform segment before v1234/ if present, otherwise inject after /upload/
        const clean = rawUrl.replace(/([?&])t=[^&]+(&|$)/, '$1').replace(/[?&]$/, '');
        if (/\/image\/upload\/[^/]+\/v\d+\//i.test(clean)) {
            return clean.replace(
                /\/image\/upload\/[^/]+\/(v\d+\/)/i,
                '/image/upload/w_3840,c_limit,q_auto:best,f_auto,e_sharpen:50/$1'
            );
        }
        return clean.replace(
            '/image/upload/',
            '/image/upload/w_3840,c_limit,q_auto:best,f_auto,e_sharpen:50/'
        );
    }
    return rawUrl;
};

// Lightweight client-side 4K Canvas + Luminance Unsharp Mask (zero server/DB storage)
const upscaleImageInMemory = (imageUrl) =>
    new Promise((resolve) => {
        if (!imageUrl || imageUrl.startsWith('blob:') || imageUrl.startsWith('data:')) {
            resolve(null);
            return;
        }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const nw = img.naturalWidth || 0;
                const nh = img.naturalHeight || 0;
                if (!nw || !nh) {
                    resolve(null);
                    return;
                }
                // Only upscale if smaller than 3200px; cap at 3840px (4K) so mobile memory stays safe
                const maxSide = Math.max(nw, nh);
                if (maxSide >= 3200) {
                    resolve(null);
                    return;
                }
                const scale = Math.min(3840 / maxSide, 2.25);
                if (scale <= 1.08) {
                    resolve(null);
                    return;
                }
                const targetW = Math.round(nw * scale);
                const targetH = Math.round(nh * scale);

                const canvas = document.createElement('canvas');
                canvas.width = targetW;
                canvas.height = targetH;
                const ctx = canvas.getContext('2d', { willReadFrequently: false });
                if (!ctx) {
                    resolve(null);
                    return;
                }
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(img, 0, 0, targetW, targetH);

                // Subtle luminance unsharp mask on medium-sized upscales (<= 10MP) for crisp 4K edge clarity
                if (targetW * targetH <= 10_000_000) {
                    const imgData = ctx.getImageData(0, 0, targetW, targetH);
                    const srcData = imgData.data;
                    const copy = new Uint8ClampedArray(srcData);
                    const amount = 0.24;
                    const rowStride = targetW * 4;
                    for (let y = 1; y < targetH - 1; y++) {
                        const yOff = y * rowStride;
                        for (let x = 1; x < targetW - 1; x++) {
                            const idx = yOff + x * 4;
                            for (let c = 0; c < 3; c++) {
                                const center = copy[idx + c];
                                const avg =
                                    (copy[idx - 4 + c] +
                                        copy[idx + 4 + c] +
                                        copy[idx - rowStride + c] +
                                        copy[idx + rowStride + c]) *
                                    0.25;
                                const sharpened = center + (center - avg) * amount;
                                srcData[idx + c] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : sharpened;
                            }
                        }
                    }
                    ctx.putImageData(imgData, 0, 0);
                }

                canvas.toBlob(
                    (blob) => {
                        if (blob) {
                            resolve(URL.createObjectURL(blob));
                        } else {
                            resolve(null);
                        }
                    },
                    'image/jpeg',
                    0.94
                );
            } catch {
                // CORS-blocked external images gracefully fall back to high-res original
                resolve(null);
            }
        };
        img.onerror = () => resolve(null);
        img.src = imageUrl;
    });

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
    const [upscaledBlobUrl, setUpscaledBlobUrl] = useState(null);
    const [isZoomed, setIsZoomed] = useState(false);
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
        setIsZoomed(false);

        let cancelled = false;
        let createdBlobUrl = null;
        setUpscaledBlobUrl(null);

        if (imgRef.current && imgRef.current.complete) {
            setLoaded(true);
        }

        if (!isVideoMedia) {
            upscaleImageInMemory(highResSrc).then((blobUrl) => {
                if (cancelled) {
                    if (blobUrl) URL.revokeObjectURL(blobUrl);
                    return;
                }
                if (blobUrl) {
                    createdBlobUrl = blobUrl;
                    setUpscaledBlobUrl(blobUrl);
                }
            });
        }

        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKeyDown);

        return () => {
            cancelled = true;
            if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [highResSrc, isVideoMedia, onClose]);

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
    const displaySrc = upscaledBlobUrl || highResSrc;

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
                        onClick={onClose}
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

                {!isVideoMedia && (
                    <button
                        type="button"
                        onClick={() => setIsZoomed(z => !z)}
                        className="px-3 py-1 rounded-full text-[11px] font-semibold text-white/80 hover:text-white bg-white/10 hover:bg-white/20 transition-colors backdrop-blur-md shrink-0"
                    >
                        {isZoomed ? '1×' : '4K Zoom'}
                    </button>
                )}
            </div>

            {/* CENTER IMAGE / VIDEO */}
            <div 
                className={`relative flex-1 w-full flex items-center justify-center px-2 sm:px-4 py-2 min-h-0 ${isZoomed ? 'overflow-auto' : 'overflow-hidden'}`}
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
                        className={`max-w-[98vw] max-h-[calc(100dvh-150px)] sm:max-h-[82vh] w-auto h-auto object-contain rounded-xl transition-all duration-300 ${loaded ? 'opacity-100 scale-100' : 'opacity-0 scale-98'}`}
                        onClick={(e) => e.stopPropagation()}
                        onLoadedData={() => setLoaded(true)}
                        onError={() => setFailed(true)}
                    />
                ) : (
                    <img
                        ref={imgRef}
                        src={displaySrc}
                        alt={alt}
                        className={`max-w-[98vw] max-h-[calc(100dvh-150px)] sm:max-h-[82vh] w-auto h-auto object-contain rounded-xl transition-transform duration-300 cursor-zoom-in ${isZoomed ? 'scale-[2] sm:scale-[2.2] cursor-zoom-out' : 'scale-100'} ${loaded ? 'opacity-100' : 'opacity-0'}`}
                        style={{ imageRendering: 'high-quality' }}
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsZoomed(z => !z);
                        }}
                        onLoad={() => setLoaded(true)}
                        onError={() => {
                            if (upscaledBlobUrl) {
                                setUpscaledBlobUrl(null);
                            } else {
                                setFailed(true);
                            }
                        }}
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
                        {/* LIKE */}
                        <button
                            type="button"
                            onClick={handleLikeClick}
                            className={`group flex items-center gap-1.5 text-[13px] font-medium transition-colors cursor-pointer px-2 ${isLiked ? 'text-[#F91880]' : 'text-gray-300 hover:text-[#F91880]'}`}
                            title="Like"
                        >
                            <div className="p-1.5 rounded-full group-hover:bg-[#F91880]/15 transition-colors">
                                <Icons.Heart key={`lk-pop-${likePop}`} className={`w-5 h-5 ${isLiked ? 'text-[#F91880] fill-current' : 'text-gray-300 group-hover:text-[#F91880]'}`} />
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
                            className={`group flex items-center gap-1.5 text-[13px] font-medium transition-colors cursor-pointer px-2 ${isReposted ? 'text-[#00BA7C]' : 'text-gray-300 hover:text-[#00BA7C]'}`}
                            title="Repost"
                        >
                            <div className="p-1.5 rounded-full group-hover:bg-[#00BA7C]/15 transition-colors">
                                <Icons.RefreshCcw key={`rp-pop-${repostPop}`} className={`w-5 h-5 ${isReposted ? 'text-[#00BA7C]' : 'text-gray-300 group-hover:text-[#00BA7C]'}`} />
                            </div>
                            <span className="tabular-nums text-xs">{localReposts.length}</span>
                        </button>

                        {/* DISLIKE */}
                        <button
                            type="button"
                            onClick={handleDislikeClick}
                            className={`group flex items-center gap-1.5 text-[13px] font-medium transition-colors cursor-pointer px-2 ${isDisliked ? 'text-[#F97316]' : 'text-gray-300 hover:text-[#F97316]'}`}
                            title="Dislike"
                        >
                            <div className="p-1.5 rounded-full group-hover:bg-[#F97316]/15 transition-colors">
                                <Icons.ThumbsDown key={`dk-pop-${dislikePop}`} className={`w-5 h-5 ${isDisliked ? 'text-[#F97316] fill-current' : 'text-gray-300 group-hover:text-[#F97316]'}`} />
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
