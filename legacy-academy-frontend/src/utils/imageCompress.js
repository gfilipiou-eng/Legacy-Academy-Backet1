// Smart client-side image optimizer:
// Allows heavy photos up to 8K+ (even 30-90MB PNG/JPEG/WebP) and cleanly downscales
// them to crisp 4K (default max 3840px) under Cloudinary's 10MB image limit so uploads never fail.

const VIDEO_EXT_RE = /\.(mp4|mov|webm|avi|mkv|m4v|3gp|wmv|flv|mpeg|mpg)$/i;

export const isVideoFile = (file) => {
    if (!file) return false;
    const type = String(file.type || '').toLowerCase();
    const name = String(file.name || '').toLowerCase();
    return type.startsWith('video/') || VIDEO_EXT_RE.test(name);
};

export const isImageFile = (file) => {
    if (!file) return false;
    if (isVideoFile(file)) return false;
    const type = String(file.type || '').toLowerCase();
    const name = String(file.name || '').toLowerCase();
    return type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(name);
};

const loadImageElement = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
    };
    img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
    };
    img.src = url;
});

const canvasToBlob = (canvas, type, quality) => new Promise((resolve) => {
    try {
        canvas.toBlob((blob) => resolve(blob || null), type, quality);
    } catch {
        resolve(null);
    }
});

const replaceExtension = (name, ext) => {
    const base = String(name || 'image').replace(/\.[^/.]+$/, '');
    return `${base}${ext}`;
};

/**
 * Downscales large images (including 8K) to crisp 4K (maxDim) and compresses under maxBytes
 * so uploads stay sharp while never failing Cloudinary's 10MB image limit.
 */
export const compressImageTo4K = async (file, options = {}) => {
    if (!file || !isImageFile(file)) return file;
    const {
        maxDim = 3840,
        maxBytes = 8.5 * 1024 * 1024,
        initialQuality = 0.88,
    } = options;

    const mime = String(file.type || '').toLowerCase();
    // Preserve animated GIFs when they're already safely under limit
    if (mime === 'image/gif' && file.size <= maxBytes) return file;

    let source = null;
    let srcW = 0;
    let srcH = 0;
    let isBitmap = false;

    try {
        if (typeof createImageBitmap === 'function') {
            try {
                source = await createImageBitmap(file, { imageOrientation: 'from-image' });
            } catch {
                source = await createImageBitmap(file);
            }
            srcW = source.width;
            srcH = source.height;
            isBitmap = true;
        } else {
            source = await loadImageElement(file);
            srcW = source.naturalWidth || source.width;
            srcH = source.naturalHeight || source.height;
        }
    } catch {
        try {
            source = await loadImageElement(file);
            srcW = source.naturalWidth || source.width;
            srcH = source.naturalHeight || source.height;
            isBitmap = false;
        } catch {
            // Browser cannot decode format (e.g. raw HEIC on Chrome) — pass original through
            return file;
        }
    }

    if (!srcW || !srcH) {
        if (isBitmap && source?.close) source.close();
        return file;
    }

    // Fast path: already <= maxDim and safely under size cap and browser-friendly format
    const alreadySmall = Math.max(srcW, srcH) <= maxDim && file.size <= maxBytes;
    const webFriendly = /^image\/(jpeg|jpg|png|webp)$/i.test(mime);
    if (alreadySmall && webFriendly && file.size <= 3.5 * 1024 * 1024) {
        if (isBitmap && source?.close) source.close();
        return file;
    }

    // Transparent source formats keep their alpha channel so PNG/WebP logos never flatten to black.
    const preserveAlpha = /^image\/(png|webp|gif|avif|heic|heif|bmp|tiff?)$/i.test(mime) ||
        /\.(png|webp|gif|avif|heic|heif|bmp|tiff?)$/i.test(String(file.name || ''));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: preserveAlpha });
    if (!ctx) {
        if (isBitmap && source?.close) source.close();
        return file;
    }

    // Try WebP first (sharpest 4K compression); fall back to PNG for transparent sources, JPEG otherwise
    const tryFormats = preserveAlpha
        ? [
            { type: 'image/webp', ext: '.webp' },
            { type: 'image/png', ext: '.png' },
        ]
        : [
            { type: 'image/webp', ext: '.webp' },
            { type: 'image/jpeg', ext: '.jpg' },
        ];

    // Step down resolution only if needed to fit comfortably under Cloudinary's 10MB limit
    const dimSteps = [maxDim, Math.min(maxDim, 2880), Math.min(maxDim, 2048), Math.min(maxDim, 1600)]
        .filter((v, idx, arr) => v > 0 && arr.indexOf(v) === idx);
    const qualitySteps = [initialQuality, 0.82, 0.75, 0.68];

    let bestBlob = null;
    let bestFormat = tryFormats[0];

    try {
        for (const targetCap of dimSteps) {
            const scale = Math.min(1, targetCap / Math.max(srcW, srcH));
            const outW = Math.max(1, Math.round(srcW * scale));
            const outH = Math.max(1, Math.round(srcH * scale));

            canvas.width = outW;
            canvas.height = outH;
            if (preserveAlpha) {
                ctx.clearRect(0, 0, outW, outH);
            } else {
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, outW, outH);
            }
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(source, 0, 0, outW, outH);

            for (const q of qualitySteps) {
                for (const fmt of tryFormats) {
                    const blob = await canvasToBlob(canvas, fmt.type, q);
                    if (!blob || blob.size === 0) continue;
                    // Some older Safari versions silently return image/png when asked for image/webp
                    if (fmt.type === 'image/webp' && blob.type !== 'image/webp') continue;
                    if (!bestBlob || blob.size < bestBlob.size) {
                        bestBlob = blob;
                        bestFormat = fmt;
                    }
                    if (blob.size <= maxBytes) {
                        return new File([blob], replaceExtension(file.name, fmt.ext), {
                            type: blob.type || fmt.type,
                            lastModified: Date.now(),
                        });
                    }
                    break; // Move to next quality step for primary supported format
                }
            }
        }
    } finally {
        if (isBitmap && source?.close) source.close();
    }

    if (bestBlob && (bestBlob.size < file.size || Math.max(srcW, srcH) > maxDim)) {
        return new File([bestBlob], replaceExtension(file.name, bestFormat.ext), {
            type: bestBlob.type || bestFormat.type,
            lastModified: Date.now(),
        });
    }
    return file;
};
