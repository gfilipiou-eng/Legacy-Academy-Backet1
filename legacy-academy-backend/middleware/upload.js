import multer from "multer";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import cloudinary from "../config/cloudinary.js";
import path from "path";

// Hybrid storage strategy
const hasCloudinary = process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET;

let storage;

const isDesktopUploadRequest = (req) => {
    const header = String(req?.headers?.['x-client-platform'] || '').toLowerCase();
    if (header === 'desktop') return true;
    if (header === 'mobile') return false;
    const ua = String(req?.headers?.['user-agent'] || '');
    if (!ua) return false;
    return !/Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
};

const VIDEO_EXT_RE = /\.(mp4|mov|webm|avi|mkv|m4v|3gp|wmv|flv|mpeg|mpg)$/i;

export const isVideoUploadFile = (file) => {
    if (!file) return false;
    const mime = String(file.mimetype || '').toLowerCase();
    const name = String(file.originalname || file.name || '').toLowerCase();
    return mime.startsWith('video/') || VIDEO_EXT_RE.test(name);
};

if (hasCloudinary) {
    storage = new CloudinaryStorage({
        cloudinary,
        params: async (req, file) => {
            const isVideo = isVideoUploadFile(file);
            const isDesktop = isDesktopUploadRequest(req);
            return {
                folder: "legacyacademy",
                resource_type: isVideo ? "video" : "image",
                transformation: isVideo ? (
                    isDesktop
                        ? [{ width: 3840, crop: "limit", quality: "auto:good" }]
                        : [{ width: 720, crop: "limit", quality: "auto:eco" }]
                ) : (
                    [{ width: 3840, crop: "limit", quality: "auto:good", fetch_format: "auto" }]
                )
            };
        }
    });
} else {
    storage = multer.diskStorage({
        destination: (req, file, cb) => {
            cb(null, 'uploads/');
        },
        filename: (req, file, cb) => {
            const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
            const ext = path.extname(file.originalname);
            cb(null, file.fieldname + '-' + uniqueSuffix + ext);
        }
    });
}

const upload = multer({
    storage,
    limits: { fileSize: 50000 * 1024 * 1024 } // 50GB limit
});

// Strict image-only upload (blocks videos before touching Cloudinary/disk)
export const imageOnlyUpload = multer({
    storage,
    limits: { fileSize: 150 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (isVideoUploadFile(file)) {
            const err = new Error('Videos are not allowed here. Please upload an image.');
            err.statusCode = 400;
            return cb(err, false);
        }
        const mime = String(file.mimetype || '').toLowerCase();
        const name = String(file.originalname || '').toLowerCase();
        const isImg = mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(name);
        if (!isImg) {
            const err = new Error('Only image files are allowed.');
            err.statusCode = 400;
            return cb(err, false);
        }
        return cb(null, true);
    }
});

// Helper middleware wrapper so multer errors return clean JSON 400 instead of HTML 500
export const handleImageUpload = (fieldName = 'image') => (req, res, next) => {
    imageOnlyUpload.single(fieldName)(req, res, (err) => {
        if (err) {
            const status = err.statusCode || (err.code === 'LIMIT_FILE_SIZE' ? 400 : 400);
            const message = err.code === 'LIMIT_FILE_SIZE'
                ? 'Image is too large.'
                : (err.message || 'Image upload failed.');
            return res.status(status).json({ message });
        }
        next();
    });
};

export default upload;
