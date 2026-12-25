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

if (hasCloudinary) {
    storage = new CloudinaryStorage({
        cloudinary,
        params: async (req, file) => {
            const isVideo = file.mimetype.startsWith('video');
            const isDesktop = isDesktopUploadRequest(req);
            return {
                folder: "legacyacademy",
                resource_type: "auto",
                transformation: isVideo ? (
                    isDesktop
                        ? [{ width: 3840, crop: "limit", quality: "auto:good" }]
                        : [{ width: 720, crop: "limit", quality: "auto:eco" }]
                ) : (
                    isDesktop
                        ? [{ width: 3840, crop: "limit", quality: "auto:best", fetch_format: "auto" }]
                        : [{ width: 1200, crop: "limit", quality: "auto", fetch_format: "auto" }]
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

export default upload;
