import React, { useState, useEffect, useRef, memo, useMemo, useCallback, startTransition, forwardRef, useImperativeHandle } from 'react';
import { createPortal } from 'react-dom';
import EnhancedButton from './components/EnhancedButton';
import { urlBase64ToUint8Array } from './utils/urlBase64ToUint8Array';
import { useVisualViewportBounds, getViewportOverlayStyle } from './utils/visualViewport';

export const getActiveStreak = (u) => {
    if (!u) return 0;
    const streak = Number(u.missionsStreak) || 0;
    if (streak <= 0) return 0;
    if (!u.lastMissionCompleted) return 0;
    
    try {
        const lastDate = new Date(u.lastMissionCompleted);
        const now = new Date();
        const diffHours = Math.abs(now - lastDate) / 3600000;
        return diffHours <= 48 ? streak : 0;
    } catch(e) {
        return 0;
    }
};

export const isTopStreak = (u) => {
    return false;
};

import axios, { getSafeToken, setSafeToken, removeSafeToken, wakeBackend, getServerNow } from './api';
const decodeJWT = (t) => { try { return JSON.parse(atob(t.split('.')[1])); } catch(e) { return null; } };
import { motion, AnimatePresence } from 'framer-motion';
import { useGoogleLogin } from '@react-oauth/google';
import { Icons } from './components/Icons';
import { VoiceNotePlayer } from './components/VoiceNotePlayer';
import { useTranslation } from './translations';
import { applyAppLanguage, getRecentManualLanguageSwitch, normalizeLanguageCode as normalizeAppLanguageCode, SUPPORTED_LANGUAGES } from './i18n';
import { playSound, playCyberSFX, setCyberAudioEnabled, getLastSfxAt, explodeEffect, cyberDeleteEffect } from './utils/sounds';
import { requestMicStream, createSafeMediaRecorder, createAudioBlob, getAudioFilename, releaseMicStream, showMicError } from './utils/mic';
import CommentView from './CommentView';
import ImageLightbox from './components/ImageLightbox';
import VerifiedBadge, { AvatarFounderBadge } from './components/VerifiedBadge';
import MatchWidget from './components/MatchWidget';
import socket from './socket';
import ScrollToTop from './components/ScrollToTop';
import BottomNavbar from './components/BottomNavbar';
import { WebsiteManager, PublicWebsiteViewer } from './components/WebsiteBuilder';
import BubbleSpace from './components/Bubbles/BubbleSpace';
import { CartelsExplore } from './components/Cartels';
import { CartelView } from './components/CartelView';
import IosInstallModal from './components/IosInstallModal';
import LaunchSplash from './components/LaunchSplash';
import EmojiReactionTray from './components/EmojiReactionTray';
import HashtagHubModal from './components/HashtagHubModal';
import PlayerCardHeader from './components/PlayerCardHeader';
import './components/Whispers/whispers.css';
import {
    WHISPER_DEFAULT_BURN_MS,
    WhisperBurnRing,
    WhisperBurnBar,
    WhisperEmberBurst,
    WhisperTypingIndicator,
} from './components/Whispers/WhisperBurnUI';
// --- CONFIG ---
const API_URL = axios.defaults.baseURL;
const BASE_URL = API_URL.replace('/api', '');
const APP_ASSET_VERSION = '20261213b';
const ASSET_PATHS = {
    favicon: `/favicon.png?v=${APP_ASSET_VERSION}`,
    applogo: `/Applogo.png?v=${APP_ASSET_VERSION}`,
    applogoIos: `/Applogo-ios.png?v=${APP_ASSET_VERSION}`,
    logo: `/logo.png?v=${APP_ASSET_VERSION}`,
    manifest: `/manifest.json?v=${APP_ASSET_VERSION}`,
};
const PUBLIC_PROFILE_CACHE_PREFIX = 'public-profile-cache-v3:';

// Wake up Render.com backend immediately
if (typeof window !== 'undefined') {
    wakeBackend({ force: true }).catch(() => {});
}

const upsertHeadLink = ({ rel, href, sizes, type = 'image/png' }) => {
    if (typeof document === 'undefined' || !rel || !href) return;
    const selector = sizes ? `link[rel="${rel}"][sizes="${sizes}"]` : `link[rel="${rel}"]`;
    let link = document.head.querySelector(selector);
    if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', rel);
        if (sizes) link.setAttribute('sizes', sizes);
        document.head.appendChild(link);
    }
    if (type) link.setAttribute('type', type);
    link.setAttribute('href', href);
};

const applyHeadBranding = ({ title } = {}) => {
    if (typeof document === 'undefined') return;
    document.title = title || 'Legacy';
    upsertHeadLink({ rel: 'icon', sizes: '16x16', href: ASSET_PATHS.favicon });
    upsertHeadLink({ rel: 'icon', sizes: '32x32', href: ASSET_PATHS.favicon });
    upsertHeadLink({ rel: 'icon', sizes: '192x192', href: ASSET_PATHS.applogo });
    upsertHeadLink({ rel: 'icon', sizes: '512x512', href: ASSET_PATHS.applogo });
    upsertHeadLink({ rel: 'apple-touch-icon', sizes: '180x180', href: ASSET_PATHS.applogoIos });
    upsertHeadLink({ rel: 'manifest', href: ASSET_PATHS.manifest, type: 'application/manifest+json' });
};

const normalizeProfileCacheKey = (username) => {
    try {
        return decodeURIComponent(String(username || '').replace(/\+/g, ' '))
            .trim()
            .replace(/^@+/, '')
            .replace(/[\s_.]+/g, '')
            .toLowerCase();
    } catch {
        return String(username || '').trim().replace(/^@+/, '').replace(/[\s_.]+/g, '').toLowerCase();
    }
};

const readPublicProfileCache = (username) => {
    if (typeof window === 'undefined' || !username) return null;
    const normKey = `${PUBLIC_PROFILE_CACHE_PREFIX}${normalizeProfileCacheKey(username)}`;
    const rawKey = `${PUBLIC_PROFILE_CACHE_PREFIX}${username}`;
    try {
        const raw =
            window.sessionStorage.getItem(normKey) ||
            window.sessionStorage.getItem(rawKey) ||
            window.localStorage.getItem(normKey) ||
            window.localStorage.getItem(rawKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        return {
            user: parsed.user || null,
            posts: Array.isArray(parsed.posts) ? parsed.posts : [],
        };
    } catch {
        return null;
    }
};

const writePublicProfileCache = (username, payload) => {
    if (typeof window === 'undefined' || !username || !payload) return;
    const normKey = `${PUBLIC_PROFILE_CACHE_PREFIX}${normalizeProfileCacheKey(username)}`;
    const serialized = JSON.stringify({
        user: payload.user || null,
        posts: Array.isArray(payload.posts) ? payload.posts : [],
        cachedAt: Date.now(),
    });
    try {
        window.sessionStorage.setItem(normKey, serialized);
    } catch {
        // Ignore storage failures in private mode / quota errors.
    }
    try {
        window.localStorage.setItem(normKey, serialized);
    } catch {
        // Ignore storage failures in private mode / quota errors.
    }
};

const GREEK_PHONETIC = {
    'a': 'α', 'b': 'β', 'c': 'ψ', 'd': 'δ', 'e': 'ε', 'f': 'φ', 'g': 'γ', 'h': 'η', 'i': 'ι', 'j': 'ξ', 'k': 'κ', 'l': 'λ', 'm': 'μ', 'n': 'ν', 'o': 'ο', 'p': 'π', 'q': 'θ', 'r': 'ρ', 's': 'σ', 't': 'τ', 'u': 'υ', 'v': 'ω', 'w': 'ς', 'x': 'χ', 'y': 'υ', 'z': 'ζ',
    'A': 'Α', 'B': 'Β', 'C': 'Ψ', 'D': 'Δ', 'E': 'Ε', 'F': 'Φ', 'G': 'Γ', 'H': 'Η', 'I': 'Ι', 'J': 'Ξ', 'K': 'Κ', 'L': 'Λ', 'M': 'Μ', 'N': 'Ν', 'O': 'Ο', 'P': 'Π', 'Q': 'Θ', 'R': 'Ρ', 'S': 'Σ', 'T': 'Τ', 'U': 'Υ', 'V': 'Ω', 'W': 'Σ', 'X': 'Χ', 'Y': 'Υ', 'Z': 'Ζ'
};

const resolveMediaUrl = (path, width = null, isAvatar = false, isPoster = false, isCover = false, cacheKey = null) => {
    if (!path) return '';
    let url = path;
    if (!path.startsWith('http') && !path.startsWith('blob:')) {
        url = `${BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
    }
    // CLEANUP: If URL is just 'undefined' or 'null' as string (backend artifacts), treat as null
    let cleanUrl = String(url || '').trim();
    if (!cleanUrl || cleanUrl === 'undefined' || cleanUrl === 'null' || cleanUrl === '[object Object]') return null;

    // Strip legacy t= timestamps from URL that break Cloudinary caching/transforms
    cleanUrl = cleanUrl.replace(/([?&])t=[^&]+(&|$)/, '$1').replace(/[?&]$/, '');
    url = cleanUrl;
    // AUTO-OPTIMIZE CLOUDINARY
    if (cleanUrl.includes('cloudinary.com') && cleanUrl.includes('/upload/')) {
        const parts = cleanUrl.split('/upload/');
        if (parts.length < 2) return cleanUrl; // Ensure there's a path after /upload/
        // Only inject if not already transformed
        if (!parts[1].startsWith('c_') && !parts[1].startsWith('w_') && !parts[1].startsWith('so_') && !parts[1].startsWith('q_')) {
            const isVideo = cleanUrl.includes('/video/upload/');

            // 4K CDN Delivery: Crisp 4K resolution + sharpening on-the-fly (0 extra storage)
            if (isCover) {
                const coverTx = isVideo ? 'w_3840,c_limit,q_auto:best,vc_auto' : 'w_3840,c_limit,q_auto:best,f_auto,e_sharpen:30';
                url = cleanUrl.replace(/\/upload\/.*?(v\d+\/)/i, `/upload/${coverTx}/$1`);
            } else {
                let transform = '';
                if (isPoster && isVideo) {
                    transform = `so_0.0,f_auto,q_auto:best,w_1200,c_limit`;
                    parts[1] = parts[1].replace(/\.(mp4|mov|webm|m4v)$/i, '.jpg');
                } else if (isAvatar && isVideo) {
                    transform = `w_500,h_500,c_fill,so_0,eo_2,q_auto:best,f_webp,fl_animated`;
                    parts[1] = parts[1].replace(/\.(mp4|mov|webm|m4v)$/i, '.webp');
                } else if (isAvatar) {
                    transform = `w_800,h_800,c_fill,q_auto:best,f_auto`;
                } else if (width === 2000 || isCover) {
                    transform = `w_3840,c_limit,q_auto:best,${isVideo ? 'vc_auto' : 'f_auto,e_sharpen:30'}`;
                } else if (width && !isNaN(width)) {
                    transform = `w_${Math.min(width, 3840)},c_limit,q_auto:best,${isVideo ? 'vc_auto' : 'f_auto,e_sharpen:35'}`;
                } else {
                    transform = isVideo
                        ? `c_limit,w_2400,q_auto:best,vc_auto`
                        : `c_limit,w_3840,q_auto:best,f_auto,e_sharpen:35`;
                }

                url = parts[0] + '/upload/' + transform + '/' + parts[1];
            }
        }
    }

    // Add cache-busting parameter if provided
    if (cacheKey && url && !url.startsWith('blob:')) {
        const sep = url.includes('?') ? '&' : '?';
        url = `${url}${sep}v=${cacheKey}`;
    }

    return url;
};

// --- GLOBAL STYLES FOR SAFE AREAS ---
if (typeof document !== 'undefined') {
    const style = document.createElement('style');
    style.innerHTML = `
        .safe-area-bottom {
            padding-bottom: env(safe-area-inset-bottom, 20px) !important;
        }
        * {
            -webkit-tap-highlight-color: transparent !important;
            outline: none !important;
        }
        button, a, [role="button"], input[type="button"], input[type="submit"], input[type="reset"], summary, label {
            touch-action: manipulation;
            -webkit-touch-callout: none;
        }
        html, body {
            -webkit-tap-highlight-color: transparent !important;
            overscroll-behavior-y: none;
            overscroll-behavior-x: none;
            box-sizing: border-box;
            overflow-x: hidden !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
        }
        *, *:before, *:after {
            box-sizing: inherit;
        }
        .liquid-glass-nav {
            background: rgba(0, 0, 0, 0.15) !important;
            backdrop-filter: blur(40px) saturate(200%) !important;
            -webkit-backdrop-filter: blur(40px) saturate(200%) !important;
            border-right: 1px solid rgba(255, 255, 255, 0.15) !important;
            box-shadow: 15px 0 60px rgba(0,0,0,0.95), inset -1px 0 0 rgba(255,255,255,0.05) !important;
        }
        @keyframes gradient-shift {
            0%, 100% {
                background-position: 0% 50%;
            }
            50% {
                background-position: 100% 50%;
            }
        }
        @keyframes gradient-shift-reverse {
            0%, 100% {
                background-position: 100% 50%;
            }
            50% {
                background-position: 0% 50%;
            }
        }
        .animate-gradient-shift {
            background-size: 200% 200%;
            animation: gradient-shift 15s ease infinite;
        }
        .animate-gradient-shift-reverse {
            background-size: 200% 200%;
            animation: gradient-shift-reverse 20s ease infinite;
        }
        @keyframes heart-beat {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.15); }
        }
        .animate-heart-beat {
            animation: heart-beat 0.3s ease-in-out;
        }
        
        /* --- MOBILE LANDSCAPE SOFT LOCK --- */
        @media screen and (orientation: landscape) and (max-width: 950px) {
            #root {
                display: flex !important;
                flex-direction: column;
                align-items: center;
                max-width: 480px; 
                margin: 0 auto;
                height: 100vh;
                background: #000;
                border-left: 1px solid #222;
                border-right: 1px solid #222;
            }
            .post-card-root:active,
            .post-card-root:hover {
                transform: none !important;
                background-color: transparent !important;
                transition: none !important;
            }
            body {
                background-color: #050505; /* Dark background for empty space */
            }
        }
        @keyframes ghost-pulse {
            0%, 100% { opacity: 0.8; filter: drop-shadow(0 0 5px var(--gold-glow)); transform: scale(1); }
            50% { opacity: 1; filter: drop-shadow(0 0 15px var(--gold-glow)); transform: scale(1.05); }
        }
        .animate-ghost-pulse {
            animation: ghost-pulse 2s ease-in-out infinite;
        }
        @keyframes shimmer {
            0% { transform: translateX(-100%); }
            100% { transform: translateX(100%); }
        }
    `;
    document.head.appendChild(style);
}

// Helpers for Youtube detection/embed
// Helpers for Youtube detection/embed
const getYouTubeId = (url) => {
    if (!url) return null;
    const m = url.match(/(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:shorts\/|[^\/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i);
    return m ? m[1] : null;
};
const isYouTubeUrl = (url) => !!getYouTubeId(url);
const getYouTubeEmbedUrl = (url) => {
    const id = getYouTubeId(url);
    return id ? `https://www.youtube.com/embed/${id}` : null;
};

const formatDisplayUrl = (rawUrl) => {
    if (!rawUrl) return '';
    try {
        const parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
        const host = parsed.hostname.replace(/^www\./i, '');
        const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
        const shortPath = cleanPath === '/' ? '' : cleanPath.split('/').slice(0, 2).join('/');
        const suffix = cleanPath.length > 28 ? '...' : '';
        return `${host}${shortPath}${suffix}`;
    } catch {
        return String(rawUrl || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    }
};

const BACKGROUND_MODES = [
    { value: 'dark', labelKey: 'DARK_MODE', label: 'Lights out', color: '#000000', textColor: '#ffffff', borderColor: '#2f3336', className: 'bg-dark' },
];

const normalizeBackgroundMode = (_mode) => 'dark';

const getBackgroundMode = (user) => {
    const raw = user?.settings?.background || localStorage.getItem('backgroundMode') || 'dark';
    return normalizeBackgroundMode(raw);
};

const getBackgroundEntry = (mode) => {
    const normalized = normalizeBackgroundMode(mode);
    return BACKGROUND_MODES.find((entry) => entry.value === normalized) || BACKGROUND_MODES[0];
};



const getPostTextPreview = (text, maxLen = 110) => {
    if (!text) return '';
    const withoutUrls = String(text)
        .replace(/(https?:\/\/[^\s]+|www\.[^\s]+)/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!withoutUrls) return 'Link post';
    if (withoutUrls.length <= maxLen) return withoutUrls;
    return `${withoutUrls.slice(0, maxLen).trim()}…`;
};

const isPostMediaPath = (value) => {
    const path = String(value || '').trim();
    if (!path || path === 'undefined' || path === 'null' || path === '[object Object]') return false;
    if (path.startsWith('blob:')) return true;
    if (path.includes('cloudinary.com') && (path.includes('/image/upload/') || path.includes('/video/upload/') || path.includes('/audio/upload/'))) return true;
    if (/^\/?uploads\//i.test(path) || path.includes('/uploads/')) return true;
    if (isYouTubeUrl(path)) return true;
    if (/\.(jpg|jpeg|png|gif|webp|bmp|svg|mp4|mov|webm|avi|m4v|mp3|wav|ogg|flac|m4a|aac)(\?|#|$)/i.test(path)) return true;
    if (/^https?:\/\//i.test(path)) return false;
    if (!path.startsWith('http')) return true;
    return false;
};

const postHasMedia = (post) => {
    if (!post) return false;
    return isPostMediaPath(post.image) || isPostMediaPath(post.videoUrl) || isPostMediaPath(post.thumbnailUrl) || isPostMediaPath(post.audioUrl);
};

const extractFirstUrl = (text) => {
    if (!text) return null;
    const match = String(text).match(/(https?:\/\/[^\s]+|www\.[^\s]+)/i);
    if (!match) return null;
    let url = match[0];
    if (!url.startsWith('http')) url = 'https://' + url;
    return url;
};

const TwitterLinkPreviewCard = ({ url }) => {
    if (!url) return null;
    let domain = '';
    try {
        const u = new URL(url.startsWith('http') ? url : `https://${url}`);
        domain = u.hostname.replace(/^www\./i, '');
    } catch {
        domain = url;
    }

    const isYT = isYouTubeUrl(url);
    const ytId = isYT ? getYouTubeId(url) : null;
    const ytThumb = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;

    return (
        <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="twitter-link-card group block select-none"
        >
            {ytThumb && (
                <div className="twitter-link-card-image-wrap relative group/play">
                    <img src={ytThumb} alt="YouTube thumbnail" className="twitter-link-card-image" loading="lazy" />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover/play:bg-black/15 transition-colors">
                        <div className="w-12 h-12 rounded-full bg-red-600 text-white flex items-center justify-center shadow-xl">
                            <Icons.Play className="w-5 h-5 fill-current translate-x-0.5" />
                        </div>
                    </div>
                </div>
            )}
            <div className="twitter-link-card-content">
                <div className="twitter-link-card-domain">
                    <Icons.Link className="w-3.5 h-3.5 opacity-70 shrink-0" />
                    <span>{domain}</span>
                </div>
                <div className="twitter-link-card-title">
                    {isYT ? 'Watch on YouTube' : domain}
                </div>
                <div className="twitter-link-card-desc">
                    {url}
                </div>
            </div>
        </a>
    );
};

const parseText = (text, onHashtagClick, onMentionClick) => {
    if (!text) return [];
    
    // First, split by URLs to protect them from hashtag splitting
    const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+)/g;
    const parts = text.split(urlRegex);
    
    return parts.map((part, i) => {
        if (part.match(urlRegex)) {
            const href = part.startsWith('http') ? part : `https://${part}`;
            const displayUrl = formatDisplayUrl(part);
            return (
                <a
                    key={`url-${i}`}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#1D9BF0] hover:underline cursor-pointer font-normal break-all inline"
                    onClick={(e) => e.stopPropagation()}
                    title={href}
                >
                    {displayUrl}
                </a>
            );
        }
        
        // It's normal text, now we can safely parse hashtags and mentions
        const tagRegex = /([#@][\p{L}\p{N}_.]+)/gu;
        const subParts = part.split(tagRegex);
        
        return subParts.map((subPart, j) => {
            if (subPart.startsWith('#')) {
                return (
                    <span 
                        key={`tag-${i}-${j}`} 
                        onClick={(e) => { 
                            e.stopPropagation(); 
                            if (onHashtagClick) onHashtagClick(subPart);
                        }} 
                        className="text-red-500 sm:hover:underline cursor-pointer font-semibold"
                    >
                        {subPart}
                    </span>
                );
            } else if (subPart.startsWith('@')) {
                return (
                    <span 
                        key={`tag-${i}-${j}`} 
                        onClick={(e) => { 
                            e.stopPropagation(); 
                            if (onMentionClick) onMentionClick(subPart.slice(1));
                        }} 
                        className="text-[#1D9BF0] hover:underline cursor-pointer font-normal"
                    >
                        {subPart}
                    </span>
                );
            }
            return subPart;
        });
    });
};

const formatUserHandle = (username) =>
    '@' + String(username || 'agent').toLowerCase().replace(/\s+/g, '');

const THEME_PALETTE = [
    { value: '#1D9BF0', labelKey: 'COLOR_BLUE',    label: 'Blue' },
    { value: '#FFD400', labelKey: 'COLOR_GOLD',    label: 'Yellow' },
    { value: '#DC2626', labelKey: 'COLOR_RED',     label: 'Red' },
    { value: '#7856FF', labelKey: 'COLOR_PURPLE',  label: 'Purple' },
    { value: '#FF7A00', labelKey: 'COLOR_ORANGE',  label: 'Orange' },
    { value: '#00BA7C', labelKey: 'COLOR_GREEN',   label: 'Green' },
    { value: '#E02020', labelKey: 'COLOR_CRIMSON', label: 'Crimson' },
    { value: '#FF2A00', labelKey: 'COLOR_RED_FIRE', label: 'Red Fire' },
    { value: '#00C9C9', labelKey: 'COLOR_TEAL',    label: 'Teal' },
    { value: '#84CC16', labelKey: 'COLOR_LIME',    label: 'Lime' },
    { value: '#A855F7', labelKey: 'COLOR_VIOLET',  label: 'Violet' }
];
const PROFILE_DESCRIPTOR_OPTIONS = [
    {
        value: 'entrepreneur',
        label: 'Entrepreneur',
        description: 'Building something big',
        Icon: Icons.Briefcase,
        accentClass: 'descriptor-entrepreneur'
    },
    {
        value: 'creator',
        label: 'Creator',
        description: 'Making content and ideas',
        Icon: Icons.Camera,
        accentClass: 'descriptor-creator'
    },
    {
        value: 'popular',
        label: 'Popular',
        description: 'Always in demand',
        Icon: Icons.Sparkles,
        accentClass: 'descriptor-popular'
    },
    {
        value: 'pet-lover',
        label: 'Dog Lover',
        description: 'Pets are family',
        Icon: Icons.PawPrint,
        accentClass: 'descriptor-pet-lover'
    },
    {
        value: 'community',
        label: 'Community',
        description: 'People first energy',
        Icon: Icons.Users,
        accentClass: 'descriptor-community'
    },
    {
        value: 'visionary',
        label: 'Visionary',
        description: 'Future focused mindset',
        Icon: Icons.Zap,
        accentClass: 'descriptor-visionary'
    }
];
const PROFILE_DESCRIPTOR_MAP = Object.fromEntries(PROFILE_DESCRIPTOR_OPTIONS.map(option => [option.value, option]));
const getDescriptorAccentClass = (descriptor, role) => {
    const isFounder = role && role.toLowerCase() === 'founder';
    if (isFounder) {
        return 'descriptor-founder-entrepreneur descriptor-founder-prestige';
    }
    return PROFILE_DESCRIPTOR_MAP[descriptor]?.accentClass || '';
};


const sanitizeAffiliation = (value) => String(value || '').trim().replace(/^@+/, '');
const normalizeProfileDescriptor = (value) => {
    const raw = String(value || '').trim();
    return raw.startsWith('custom:') ? '' : raw;
};
const getFounderAffiliation = (userLike) => {
    const explicit = sanitizeAffiliation(userLike?.founderAffiliation);
    if (explicit) return explicit;
    const legacyDescriptor = String(userLike?.profileDescriptor || '').trim();
    if (legacyDescriptor.startsWith('custom:')) {
        return sanitizeAffiliation(legacyDescriptor.slice('custom:'.length));
    }
    return '';
};
const getUniqueCount = (arr) => {
    if (!arr || !Array.isArray(arr)) return 0;
    const set = new Set();
    arr.forEach(id => {
        const safe = safeId(id);
        if (safe) set.add(String(safe));
    });
    return set.size;
};
const founderAffiliationHref = (username) => {
    const params = new URLSearchParams(window.location.search);
    params.set('profile', sanitizeAffiliation(username));
    const savedLang = params.get('lang') || localStorage.getItem('language') || 'en';
    const rawTheme = params.get('theme') || localStorage.getItem('themeColor') || '#FF2A00';
    const savedTheme = ['#F91880', '#FF4466', '#f472b6', '#fb7185'].includes(rawTheme) ? '#FF2A00' : rawTheme;
    params.set('lang', savedLang);
    params.set('theme', savedTheme);
    return `/?${params.toString()}`;
};
const buildPublicUrl = (type, value, extraParams = {}) => {
    const params = new URLSearchParams(window.location.search);
    const savedLang = params.get('lang') || localStorage.getItem('language') || 'en';
    const rawTheme = params.get('theme') || localStorage.getItem('themeColor') || '#FF2A00';
    const savedTheme = ['#F91880', '#FF4466', '#f472b6', '#fb7185'].includes(rawTheme) ? '#FF2A00' : rawTheme;
    params.set(type, value);
    params.set('lang', savedLang);
    params.set('theme', savedTheme);
    Object.entries(extraParams).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== '') params.set(key, val);
    });
    return `/?${params.toString()}`;
};
const founderAffiliationUserCache = new Map();
const founderAffiliationPendingRequests = new Map();

const fetchFounderAffiliationUser = async (username) => {
    const normalizedUsername = sanitizeAffiliation(username);
    if (!normalizedUsername) return null;
    if (founderAffiliationUserCache.has(normalizedUsername)) {
        return founderAffiliationUserCache.get(normalizedUsername);
    }
    if (founderAffiliationPendingRequests.has(normalizedUsername)) {
        return founderAffiliationPendingRequests.get(normalizedUsername);
    }

    const request = axios
        .get(`/users/username/${encodeURIComponent(normalizedUsername)}?minimal=true`, { timeout: 30000 })
        .then((res) => {
            const user = res.data || null;
            if (user && (user._id || user.profilePic || user.username)) {
                founderAffiliationUserCache.set(normalizedUsername, user);
                // Cache for 10 minutes
                setTimeout(() => founderAffiliationUserCache.delete(normalizedUsername), 10 * 60 * 1000);
            }
            return user;
        })
        .catch(() => null)
        .finally(() => {
            founderAffiliationPendingRequests.delete(normalizedUsername);
        });

    founderAffiliationPendingRequests.set(normalizedUsername, request);
    return request;
};

const FounderAffiliationBadge = ({ username, linkedUser, size = 'md', className = '', maxTextWidth, iconOnly = false, onViewProfile, onClick, t: propT }) => {
    const { t: hookT } = useTranslation();
    const t = propT || hookT;
    const normalizedUsername = sanitizeAffiliation(username);

    const [resolvedLinkedUser, setResolvedLinkedUser] = useState(() => {
        if (linkedUser?.profilePic || linkedUser?.username) return linkedUser;
        if (!normalizedUsername) return null;
        return founderAffiliationUserCache.get(normalizedUsername) || null;
    });
    const [isLoading, setIsLoading] = useState(() => !resolvedLinkedUser && !!normalizedUsername);
    const [imgError, setImgError] = useState(false);

    useEffect(() => {
        let cancelled = false;
        if (!normalizedUsername) return;
        if (linkedUser?._id || linkedUser?.profilePic || linkedUser?.username) {
            founderAffiliationUserCache.set(normalizedUsername, linkedUser);
            setResolvedLinkedUser(linkedUser);
            setIsLoading(false);
            return () => { };
        }

        const cachedUser = founderAffiliationUserCache.get(normalizedUsername);
        if (cachedUser && (cachedUser.profilePic || cachedUser.username)) {
            setResolvedLinkedUser(cachedUser);
            setIsLoading(false);
            return () => { };
        }

        setIsLoading(true);
        fetchFounderAffiliationUser(normalizedUsername)
            .then((user) => {
                if (!cancelled) {
                    if (user) {
                        setResolvedLinkedUser(user);
                    }
                    setIsLoading(false);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setIsLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [normalizedUsername, linkedUser]);

    if (!normalizedUsername) return null;

    // Request a 200px image: at 28px rendered size this is 7x oversampled = crystal clear on all screens
    const resolvedProfilePic = resolveMediaUrl(resolvedLinkedUser?.profilePic, 200, true);

    return (
        <div 
            onClick={(e) => {
                e.stopPropagation();
                const targetProfilePayload = resolvedLinkedUser?._id
                    ? resolvedLinkedUser
                    : { username: normalizedUsername };
                if (onClick) {
                    onClick(e);
                    return;
                }
                if (onViewProfile) {
                    onViewProfile(targetProfilePayload);
                    return;
                }
                if (window.__legacyViewProfile) {
                    window.__legacyViewProfile(targetProfilePayload);
                    return;
                }
                window.location.href = founderAffiliationHref(normalizedUsername);
            }}
            style={{ WebkitTapHighlightColor: 'transparent', outline: 'none' }}
            className={`founder-affiliation-badge inline-flex items-center gap-2.5 cursor-pointer select-none max-w-full touch-manipulation ${className}`}
            title={`${t('AFFILIATED_WITH', 'In partnership with')} @${normalizedUsername}`}
        >
            <div className={`relative rounded-full shrink-0 overflow-hidden bg-neutral-900 ring-2 ring-[var(--app-border)] ${size === 'lg' ? 'w-8 h-8 sm:w-9 sm:h-9' : 'w-7 h-7 sm:w-8 sm:h-8'}`}>
                {isLoading ? (
                    <div className="w-full h-full flex items-center justify-center bg-white/10">
                        <Icons.Loader className="w-3.5 h-3.5 text-white/80" />
                    </div>
                ) : resolvedProfilePic && !imgError ? (
                    <img 
                        src={resolvedProfilePic} 
                        alt={normalizedUsername} 
                        className="w-full h-full object-cover rounded-full" 
                        loading="lazy" 
                        decoding="async"
                        onError={() => setImgError(true)}
                        draggable={false}
                    />
                ) : (
                    <div className="w-full h-full flex items-center justify-center bg-white/10">
                        <span className={`${size === 'lg' ? 'text-[13px]' : 'text-[12px]'} font-bold text-[var(--app-text,#ffffff)]`}>
                            {(resolvedLinkedUser?.username || normalizedUsername)[0]?.toUpperCase() || '@'}
                        </span>
                    </div>
                )}
            </div>
            
            <div className="flex flex-col min-w-0 text-left">
                <span className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--app-secondary)] leading-[1.3] truncate">
                    {t('AFFILIATED_WITH', 'In partnership with')}
                </span>
                <span className={`min-w-0 font-mono ${size === 'lg' ? 'text-[13.5px] sm:text-[14.5px]' : 'text-[13px]'} font-bold text-[var(--app-text)] no-underline truncate leading-[1.4] pb-[1px]`}>
                    @{normalizedUsername}
                </span>
            </div>
        </div>
    );
};

const isUserOnline = (u, currentUser) => {
    if (!u) return false;
    // Rule: You are always online to yourself (instant feedback)
    if (currentUser && isSameId(u, currentUser)) return true;
    // Autonomous accounts (e.g. Nova Intel Guard) are never real "inside" members.
    if (u.isBot) return false;

    const lastSeen = u?.lastSeen;
    let freshLastSeen = false;
    if (lastSeen) {
        try {
            const ts = new Date(lastSeen).getTime();
            if (Number.isFinite(ts) && ts > 0) {
                const diff = getServerNow() - ts;
                // Backend refreshes lastSeen on join + every ~25s activity heartbeat while
                // the app is truly foreground. 60s survives a single missed beat while still
                // dropping a ghost far faster than a stale raw isOnline flag ever did.
                freshLastSeen = diff < 60000;
            }
        } catch {
            freshLastSeen = false;
        }
    }

    // A fresh lastSeen alone is not enough: the server is the single source of truth for
    // who is genuinely active (join / ping_active / HTTP heartbeat within 45s). If it has
    // explicitly marked this user offline we honour that immediately, so no ghost lingers
    // between polls. Users we have not heard a verdict for yet fall back to lastSeen.
    return freshLastSeen && u.isOnline !== false;
};

// Live presence recognition engine: re-evaluates the online set on a 1s clock so members
// drop out the instant their activity window expires — no waiting for the next poll.
// It understands who is genuinely "inside" by re-running isUserOnline (server verdict +
// fresh heartbeat) every second, and surfaces them as a live avatar stack on all screens.
const LiveOnlineStrip = ({ users, currentUser, t, onViewProfile, ProfileAvatar, imgKey }) => {
    const [, setTick] = React.useState(0);
    React.useEffect(() => {
        const id = setInterval(() => setTick((n) => n + 1), 1000);
        return () => clearInterval(id);
    }, []);

    const onlineUsers = (Array.isArray(users) ? users : []).filter(
        (u) => u && !isSameId(u._id, currentUser?._id) && isUserOnline(u, currentUser)
    );
    const hasAnyone = onlineUsers.length > 0;

    return (
        <div className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[var(--app-card-bg,var(--app-hover))] border border-[var(--app-border)]">
            <div className="flex items-center gap-2 shrink-0">
                <span className={`w-2 h-2 rounded-full ${hasAnyone ? 'bg-emerald-400' : 'bg-white/25'}`} />
                <span className="text-[10px] font-black uppercase tracking-[0.16em] text-[var(--app-secondary)]">
                    {t('LIVE_ONLINE', 'Live')}
                </span>
                <span className="text-[13px] font-bold text-[var(--app-text)] tabular-nums">{onlineUsers.length}</span>
            </div>
            <div className="h-4 w-px bg-[var(--app-border)] shrink-0" />
            {hasAnyone ? (
                <div className="flex items-center -space-x-2 overflow-x-auto no-scrollbar min-w-0 flex-1">
                    {onlineUsers.slice(0, 15).map((u) => (
                        <button
                            key={u._id}
                            type="button"
                            title={`@${u.username || ''}`}
                            onClick={() => onViewProfile?.(u)}
                            className="w-8 h-8 rounded-full overflow-hidden border-2 border-[var(--app-bg,#000)] bg-neutral-900 shrink-0 cursor-pointer"
                        >
                            <ProfileAvatar user={u} cacheKey={imgKey} className="w-full h-full object-cover" />
                        </button>
                    ))}
                </div>
            ) : (
                <span className="text-[12px] text-[var(--app-secondary)] truncate">
                    {t('NOBODY_ONLINE', 'No one else is online right now')}
                </span>
            )}
        </div>
    );
};

const getLocaleForLang = (lang) => {
    const map = { 'el': 'el-GR', 'cy': 'el-CY', 'de': 'de-DE', 'ru': 'ru-RU', 'es': 'es-ES', 'tr': 'tr-TR', 'fr': 'fr-FR' };
    return map[lang] || 'en-US';
};

const formatDate = (dateString, t, lang) => {
    if (!dateString) return '';
    try {
        const date = new Date(dateString);
        const now = new Date();
        const diffInSeconds = Math.floor((now - date) / 1000);

        if (diffInSeconds < 60) return t('JUST_NOW') || 'Just now';

        const isEl = lang === 'el';
        const isDe = lang === 'de';

        const diffInMinutes = Math.round(diffInSeconds / 60);
        if (diffInMinutes < 60) {
            return isEl ? (diffInMinutes === 1 ? '1 λεπτό' : `${diffInMinutes} λεπτά`) : 
                   isDe ? (diffInMinutes === 1 ? '1 Minute' : `${diffInMinutes} Minuten`) : 
                   (diffInMinutes === 1 ? '1 minute' : `${diffInMinutes} minutes`);
        }

        const diffInHours = Math.round(diffInSeconds / 3600);
        if (diffInHours < 24) {
            return diffInHours === 1 
                ? (isEl ? '1 ώρα' : isDe ? '1 Stunde' : '1 hour')
                : (isEl ? `${diffInHours} ώρες` : isDe ? `${diffInHours} Stunden` : `${diffInHours} hours`);
        }

        const diffInDays = Math.round(diffInSeconds / 86400);
        if (diffInDays < 7) {
            return diffInDays === 1 
                ? (isEl ? '1 μέρα' : isDe ? '1 Tag' : '1 day')
                : (isEl ? `${diffInDays} μέρες` : isDe ? `${diffInDays} Tage` : `${diffInDays} days`);
        }

        const currentYear = new Date().getFullYear();
        const yearSuffix = date.getFullYear() !== currentYear ? ` ${date.getFullYear()}` : '';
        const day = date.getDate();
        
        if (isEl) {
            const greekMonths = ['Ιανουαρίου', 'Φεβρουαρίου', 'Μαρτίου', 'Απριλίου', 'Μαΐου', 'Ιουνίου', 'Ιουλίου', 'Αυγούστου', 'Σεπτεμβρίου', 'Οκτωβρίου', 'Νοεμβρίου', 'Δεκεμβρίου'];
            return `${day} ${greekMonths[date.getMonth()]}${yearSuffix}`;
        }

        const locale = getLocaleForLang(lang);
        const options = { month: 'long', day: 'numeric' };
        if (date.getFullYear() !== currentYear) {
            options.year = 'numeric';
        }
        return date.toLocaleDateString(locale, options);
    } catch (e) { return ''; }
};

/**
 * Robustly converts any ID (string, number, or object) to a clean hex string.
 * Prevents the "[object Object]" bug that causes state corruption.
 */
const CyberDate = ({ date, t, lang }) => {
    if (!date) return null;
    const formatted = formatDate(date, t, lang);
    
    return (
        <span className="text-[11px] font-bold text-gray-500 whitespace-nowrap">
            {formatted}
        </span>
    );
};

const safeId = (id) => {
    if (id === null || id === undefined) return null;
    if (typeof id === 'string') return id;
    if (typeof id === 'number') return String(id);
    if (typeof id === 'object') {
        if (id._id) return safeId(id._id);
        if (id.id) return safeId(id.id);
        if (id.userId) return safeId(id.userId);
        if (id.toString && id.toString() !== '[object Object]') return id.toString();
    }
    return String(id);
};

const isSameId = (id1, id2) => {
    const s1 = safeId(id1);
    const s2 = safeId(id2);
    return !!(s1 && s2 && s1 === s2);
};

/**
 * INTELLIGENCE RESOLVER:
 * Ensures we always have a full user object by merging partial data with the local database.
 * SAFE: Will NEVER return a user with _id: 'unknown' or overwrite others.
 */
const resolveFullUser = (partial, database) => {
    if (!partial) return null;
    const uid = safeId(partial);
    const partialUsername = typeof partial === 'string'
        ? partial
        : (typeof partial === 'object' && partial !== null ? partial.username : null);
    const cleanUsername = partialUsername
        ? String(partialUsername).trim().replace(/^@+/, '').replace(/\+/g, ' ').toLowerCase()
        : '';

    const dbUser = (database || []).find(u => {
        if (uid && isSameId(u._id, uid)) return true;
        if (cleanUsername) {
            const cleanDbUsername = (u.username || '').trim().replace(/^@+/, '').toLowerCase();
            if (cleanUsername === cleanDbUsername) return true;
            if (cleanUsername.replace(/\s+/g, '') === cleanDbUsername.replace(/\s+/g, '')) return true;
        }
        return false;
    });
    
    const base = typeof dbUser === 'object' && dbUser !== null ? dbUser : (typeof partial === 'object' && partial !== null ? partial : {});
    
    if (Object.keys(base).length === 0 && !uid) return null;

    const result = { ...base };
    
    if (typeof partial === 'object' && partial !== null) {
        Object.keys(partial).forEach(key => {
            const val = partial[key];
            if (val !== null && val !== undefined) {
                result[key] = val;
            }
        });
    }
    
    if (dbUser && dbUser._id) {
        result._id = dbUser._id;
    } else if (uid) {
        result._id = uid;
    }
    return result;
};

const clearLargeCaches = () => {
    try {
        localStorage.removeItem('cached_posts');
        localStorage.removeItem('cached_messages');
        localStorage.removeItem('cached_users');
    } catch(e) {}
};

// --- COMPONENTS ---

const CommentComposeModal = ({ isOpen, onClose, onSubmit, value, onChange, onAudioSubmit, t, loading }) => {
    const [isRecording, setIsRecording] = useState(false);
    const mediaRecorder = useRef(null);
    const mediaStreamRef = useRef(null);
    const [audioBlob, setAudioBlob] = useState(null);

    const startRecording = async () => {
        let stream = null;
        try {
            stream = await requestMicStream();
            mediaStreamRef.current = stream;
            const { recorder, mimeType } = createSafeMediaRecorder(stream);
            mediaRecorder.current = recorder;
            const chunks = [];
            recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
            recorder.onstop = () => {
                releaseMicStream(stream);
                if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
                if (chunks.length > 0) {
                    setAudioBlob(createAudioBlob(chunks, recorder, mimeType));
                }
                setIsRecording(false);
            };
            recorder.start(250);
            setIsRecording(true);
        } catch (e) {
            releaseMicStream(stream);
            if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
            setIsRecording(false);
            showMicError(e, t);
        }
    };

    const stopRecording = () => {
        if (mediaRecorder.current && mediaRecorder.current.state === 'recording') {
            mediaRecorder.current.stop();
        } else {
            releaseMicStream(mediaStreamRef.current);
            mediaStreamRef.current = null;
            setIsRecording(false);
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (audioBlob) {
            onAudioSubmit(audioBlob);
            setAudioBlob(null);
        } else {
            onSubmit(value);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[6000] flex items-start justify-center pointer-events-none p-0 sm:p-4">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-md pointer-events-auto" onClick={onClose} />
            <div className="relative w-full sm:max-w-[400px] bg-black border-b border-white/20 sm:border  rounded-none p-6 animate-slide-down pointer-events-auto flex flex-col pt-[calc(1.5rem+env(safe-area-inset-top,20px))] sm:mt-10">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-lg font-black italic text-white flex items-center gap-3">
                        <Icons.Terminal className="w-5 h-5 text-white" />
                        {t('FOUNDER_CONSOLE')} <span className="text-white opacity-30 select-none">///</span>
                    </h3>
                    <button onClick={onClose} className="p-2 rounded-none"><Icons.X className="w-6 h-6 text-gray-500" /></button>
                </div>

                <div className="flex flex-col gap-4">
                    {audioBlob ? (
                        <div className="flex items-center justify-between p-4 bg-white/5  rounded-none ">
                            <div className="flex items-center gap-3">
                                <div className="w-2.5 h-2.5 rounded-none bg-white" />
                                <span className="text-xs font-black text-white uppercase tracking-widest">{t('VOICE_NOTE_READY')}</span>
                            </div>
                            <button onClick={() => setAudioBlob(null)} className="p-2 rounded-none"><Icons.Trash className="w-5 h-5 text-red-500" /></button>
                        </div>
                    ) : isRecording ? (
                        <div className="flex items-center justify-between p-5 bg-red-600 border border-red-500 rounded-none ">
                            <div className="flex items-center gap-3">
                                <div className="w-3 h-3 rounded-none bg-white animate-ping" />
                                <span className="text-sm font-black text-white uppercase tracking-widest">{t('RECORDING')}...</span>
                            </div>
                            <button onClick={stopRecording} className="px-5 py-2 bg-white text-red-600 font-black text-xs uppercase tracking-widest rounded-none shadow-none">{t('STOP')}</button>
                        </div>
                    ) : (
                        <div className="relative">
                            <textarea
                                autoFocus
                                value={value}
                                onChange={(e) => onChange(e.target.value)}
                                placeholder={t('WRITE_COMMENT')}
                                className="w-full h-32 bg-black  rounded-none p-5 text-base text-white font-medium resize-none focus:border-white outline-none placeholder-gray-600 shadow-none"
                            />
                            <div className="absolute bottom-3 right-3 text-[10px] font-black text-gray-700 uppercase tracking-widest">{value.length} / 500</div>
                        </div>
                    )}

                    <div className="flex items-center gap-3 mt-2">
                        {!audioBlob && !isRecording && (
                            <button
                                type="button"
                                onClick={startRecording}
                                className="p-4 bg-black  rounded-none text-gray-400 shadow-none group"
                            >
                                <Icons.Mic className="w-6 h-6 group-hover:scale-110 " />
                            </button>
                        )}
                        <button
                            onClick={handleSubmit}
                            disabled={(audioBlob ? false : !value.trim()) || loading}
                            className="flex-1 py-4 bg-white text-black font-black text-xs uppercase tracking-[0.15em] rounded-none disabled:opacity-50 flex items-center justify-center gap-3 hover:bg-gray-200"
                        >
                            {loading ? (
                                <div className="w-5 h-5 text-black/50">
                                    <Icons.Loader />
                                </div>
                            ) : <Icons.Send className="w-5 h-5" />}
                            {t('SEND_COMMENT')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

const DefaultAvatar = ({ name, size = "normal" }) => {
    const initial = name ? String(name).trim().charAt(0).toUpperCase() : null;
    return (
        <div className="w-full h-full rounded-full bg-gradient-to-tr from-[#16171a] via-[#22252b] to-[#2d313a] border border-white/15 flex items-center justify-center text-white relative overflow-hidden select-none shadow-inner">
            {initial ? (
                <span className={`${size === "large" ? "text-3xl" : "text-[12px] sm:text-[13px]"} font-black uppercase text-white/90 tracking-wide`}>
                    {initial}
                </span>
            ) : (
                <Icons.User className={`${size === "large" ? "w-10 h-10" : "w-1/2 h-1/2"} text-white/80`} />
            )}
        </div>
    );
};

const ProfileAvatar = ({ user, size = "normal", className, onClick, priority = false, cacheKey = null }) => {
    const [imgError, setImgError] = useState(false);
    const [imgLoaded, setImgLoaded] = useState(false);
    const [useRawFallback, setUseRawFallback] = useState(false);
    const imgRef = useRef(null);

    const rawUrl = user && typeof user === 'object' 
        ? (user.profilePic || user.photoURL || user.avatar || user.avatarUrl || user.avatar_url || user.image || user.picture || user.profile_image || user.authorProfilePic || user.fromProfilePic || user.author?.profilePic || user.author?.avatar) 
        : (typeof user === 'string' ? user : null);
    const name = user && typeof user === 'object' 
        ? (user.username || user.fromUsername || user.author?.username || user.name) 
        : null;

    const optimizedUrl = resolveMediaUrl(rawUrl, size === 'large' ? 800 : 300, !String(rawUrl || '').includes('/video/upload/'), false, false, cacheKey);
    const flatMediaUrl = useRawFallback ? rawUrl : (optimizedUrl || rawUrl);
    const isVideo = rawUrl && (String(rawUrl).match(/\.(mp4|mov|webm)($|\?)/i) || String(rawUrl).includes('/video/upload/')) && flatMediaUrl;

    // Reset error state if url or cache key changes, or when app becomes visible again
    useEffect(() => { 
        setImgError(false);
        setImgLoaded(false); 
        setUseRawFallback(false);
        const handleVisibility = () => { 
            if (document.visibilityState === 'visible') {
                setImgError(false); 
                setUseRawFallback(false);
            }
        };
        window.addEventListener('visibilitychange', handleVisibility);
        window.addEventListener('online', handleVisibility);
        return () => {
            window.removeEventListener('visibilitychange', handleVisibility);
            window.removeEventListener('online', handleVisibility);
        };
    }, [String(rawUrl || ''), cacheKey]);

    useEffect(() => {
        if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
            setImgLoaded(true);
        }
    }, [flatMediaUrl]);

    const handleImgRef = (node) => {
        imgRef.current = node;
        if (node && node.complete && node.naturalWidth > 0) {
            setImgLoaded(true);
        }
    };

    if (!user || (!rawUrl && typeof user !== 'object')) return <DefaultAvatar name={name} size={size} />;

    let baseClass = 'w-full h-full object-cover rounded-full';
    if (className) {
        const cleanedClassName = className.replace(/w-full|h-full|object-cover|rounded-full|opacity-\d+/g, '').trim();
        baseClass = `${baseClass} ${cleanedClassName}`.trim();
    }
    const finalClassName = baseClass.replace(/rounded-none/g, '');

    if (imgError || !flatMediaUrl) return <DefaultAvatar name={name} size={size} />;

    if (isVideo) {
        return (
            <div className={`w-full h-full bg-gray-900 ${finalClassName}`} onClick={onClick}>
                <div className={`w-full h-full relative overflow-hidden bg-black ${finalClassName}`}>
                    <video
                        src={flatMediaUrl}
                        className={`w-full h-full object-cover pointer-events-none ${finalClassName}`}
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload="metadata"
                        disableRemotePlayback
                        onError={() => {
                            if (!useRawFallback && rawUrl && rawUrl !== flatMediaUrl) {
                                setUseRawFallback(true);
                            } else {
                                setImgError(true);
                            }
                        }}
                        onLoadedMetadata={(e) => { e.target.currentTime = 0.1; }}
                    />
                </div>
            </div>
        );
    }

    return (
        <div className={`relative w-full h-full overflow-hidden bg-neutral-900 ${finalClassName}`}>
            {!imgLoaded && (
                <div className="absolute inset-0 z-10 animate-pulse">
                    <DefaultAvatar name={name} size={size} />
                </div>
            )}
            <img
                ref={handleImgRef}
                src={flatMediaUrl}
                className={`${finalClassName.replace(/opacity-\d+/g, '')} absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
                onClick={onClick}
                loading={priority ? 'eager' : 'lazy'}
                fetchPriority={priority ? 'high' : undefined}
                decoding={priority ? 'sync' : 'async'}
                alt=""
                onLoad={() => setImgLoaded(true)}
                onError={() => {
                    if (!useRawFallback && rawUrl && rawUrl !== flatMediaUrl) {
                        setUseRawFallback(true);
                    } else {
                        setImgError(true);
                    }
                }}
            />
        </div>
    );
};


const DropdownMenu = ({ post, user, onShare, onEdit, onDelete, onSave, t }) => {
    const [showMenu, setShowMenu] = useState(false);
    const [coords, setCoords] = useState({ top: 0, left: 0 });
    const [copiedType, setCopiedType] = useState(null);
    const btnRef = useRef(null);
    const isOwner = isSameId(post.author?._id || post.author, user?._id);
    const canDelete = isOwner || user?.role === 'Founder';
    const hasActions = Boolean(post.desc || isOwner || canDelete);

    if (!hasActions) return null;

    const toggle = (e) => {
        e.stopPropagation();
        if (!showMenu) {
            const rect = btnRef.current.getBoundingClientRect();
            const menuWidth = 200;
            let left = rect.right - menuWidth;
            if (left < 8) left = 8;
            const maxLeft = window.innerWidth - menuWidth - 8;
            if (left > maxLeft) left = maxLeft;
            setCoords({ top: rect.bottom + 8, left });
        }
        setShowMenu(!showMenu);
    };

    return (
        <div className="relative shrink-0 z-30">
            <button ref={btnRef} onClick={toggle} className="p-1.5 sm:p-2 bg-[var(--app-hover,rgba(255,255,255,0.05))] hover:brightness-110 backdrop-blur-[40px] border border-[var(--app-border,rgba(255,255,255,0.1))] text-[var(--app-secondary,#71767b)] hover:text-[var(--app-text,#ffffff)] rounded-full transition-all active:scale-95 touch-manipulation select-none cursor-pointer">
                <Icons.MoreHorizontal className="w-5 h-5" />
            </button>
            {showMenu && createPortal(
                <>
                    <div className="fixed inset-0 z-[10000]" onClick={(e) => { e.stopPropagation(); setShowMenu(false); }} />
                    <div
                        style={{
                            position: 'fixed',
                            top: `${coords.top}px`,
                            left: `${coords.left}px`,
                            zIndex: 10001
                        }}
                        className="w-[200px] liquid-glass-video-panel rounded-2xl overflow-hidden flex flex-col gap-0.5 p-1.5 animate-fade-in border border-[var(--app-border)]"
                    >
                        {post.desc && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    navigator.clipboard?.writeText(post.desc);
                                    setCopiedType('text');
                                    setTimeout(() => { setCopiedType(null); setShowMenu(false); }, 550);
                                }}
                                className="flex items-center gap-3 px-3 py-2.5 rounded-xl w-full text-left transition-colors sm:hover:bg-[var(--app-hover,rgba(255,255,255,0.08))] cursor-pointer"
                            >
                                <Icons.Copy className="w-4 h-4 text-[var(--app-secondary)]" />
                                <span className="text-xs font-bold text-[var(--app-text)]">
                                    {copiedType === 'text' ? t('COPIED', 'Copied') : t('COPY_TEXT', 'Copy text')}
                                </span>
                            </button>
                        )}
                        {isOwner && (
                            <button type="button" onClick={(e) => { e.stopPropagation(); onEdit(post); setShowMenu(false); }} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl w-full text-left transition-colors hover:bg-[var(--app-hover,rgba(255,255,255,0.08))] active:scale-95 cursor-pointer ${post.desc ? 'border-t border-[var(--app-border)]/50' : ''}`}>
                                <Icons.Edit className="w-4 h-4 text-[#1D9BF0]" />
                                <span className="text-xs font-bold text-[#1D9BF0]">{t('EDIT', 'Edit')}</span>
                            </button>
                        )}
                        {canDelete && (
                            <button type="button" onClick={(e) => { e.stopPropagation(); onDelete(post._id); setShowMenu(false); }} className="flex items-center gap-3 px-3 py-2.5 rounded-xl w-full text-left transition-colors hover:bg-red-500/10 active:scale-95 cursor-pointer">
                                <Icons.Trash className="w-4 h-4 text-red-500" />
                                <span className="text-xs font-bold text-red-500">{t('DELETE', 'Delete')}</span>
                            </button>
                        )}
                    </div>
                </>,
                document.body
            )}
        </div>
    );
};

const AlertTriangle = p => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>;

// VerifiedBadge is imported from ./components/VerifiedBadge.jsx


// Cyber SFX engine imported from ./utils/sounds

const NeuralNarratorButton = ({ text }) => {
    const [speaking, setSpeaking] = useState(false);

    const handleNarrate = (e) => {
        e.stopPropagation();
        playCyberSFX('click');
        if (speaking) {
            window.speechSynthesis.cancel();
            setSpeaking(false);
            return;
        }

        const cleanText = String(text || '').replace(/#\w+/g, '').replace(/@\w+/g, '').trim();
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.onend = () => setSpeaking(false);
        utterance.onerror = () => setSpeaking(false);
        
        utterance.rate = 1.05;
        utterance.pitch = 0.95;

        setSpeaking(true);
        window.speechSynthesis.speak(utterance);
    };

    useEffect(() => {
        return () => {
            window.speechSynthesis.cancel();
        };
    }, []);

    return (
        <button
            onClick={handleNarrate}
            className={`text-[10px] sm:text-[11px] font-black uppercase tracking-widest hover:underline flex items-center gap-1.5 transition-all ${speaking ? 'text-[var(--gold-primary)] opacity-100 ' : 'text-white opacity-60 hover:opacity-100'}`}
        >
            {speaking ? (
                <>
                    <Icons.Volume2 className="w-3.5 h-3.5 text-[var(--gold-primary)]" />
                    Narrating...
                </>
            ) : (
                <>
                    <Icons.VolumeX className="w-3.5 h-3.5" />
                    Narrate
                </>
            )}
        </button>
    );
};

const SOCIAL_REACTION_EMOJIS = ['❤️', '🔥', '😂', '😮', '👏', '💯'];
const QUICK_COMMENT_EMOJIS = ['🔥', '💯', '❤️', '👏', '😂', '😮', '⚡', '🙌'];

const CommentItem = memo(({
    comment,
    post,
    user,
    allUsers,
    onEdit,
    onDelete,
    onLikeComment,
    onReactComment,
    onPinComment,
    t = (k, d) => d || k,
    lang,
    onViewProfile,
    userBadgeKey,
    onReply,
    isReply = false,
    rootId = null
}) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editText, setEditText] = useState(comment.text);
    const [translatedText, setTranslatedText] = useState(null);
    const [isTranslating, setIsTranslating] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [reactAnchorEl, setReactAnchorEl] = useState(null);
    const [isExpanded, setIsExpanded] = useState(false);

    const currentCommentAuthorId = comment.authorId || comment.user?._id || comment.userId;
    const isCommentAuthor = isSameId(currentCommentAuthorId, user?._id);
    const postAuthorId = post.author?._id || post.author;
    const isPostAuthor = isSameId(postAuthorId, user?._id);
    const isCommentPostAuthor = isSameId(currentCommentAuthorId, postAuthorId);

    const foundUserInList = allUsers?.find(u => isSameId(u._id, currentCommentAuthorId));
    const rawBase = isCommentAuthor
        ? user
        : (comment.user || { username: comment.authorName, profilePic: comment.authorProfilePic });
    const commentAuthor = {
        ...rawBase,
        ...(foundUserInList ? { role: foundUserInList.role } : {}),
        settings: {
            ...(rawBase?.settings || {}),
            ...(foundUserInList?.settings || {}),
            ...(isCommentAuthor ? (user?.settings || {}) : {}),
        },
    };
    const commentAuthorRole = (isCommentAuthor ? user?.role : null) || foundUserInList?.role || commentAuthor?.role || comment.user?.role || comment.authorRole;
    const isFounder = String(commentAuthorRole || '').toLowerCase() === 'founder';
    const showBadge = isFounder ? true : (commentAuthor?.settings?.showBadge !== false);

    const canEdit = isCommentAuthor || user?.role === 'Founder';
    const canDelete = isCommentAuthor || isPostAuthor || user?.role === 'Founder';
    const canPin = !isReply && (isPostAuthor || user?.role === 'Founder') && typeof onPinComment === 'function';

    const likedByMe = Array.isArray(comment.likes) && comment.likes.some(id => isSameId(id, user?._id));
    const likesCount = Array.isArray(comment.likes) ? comment.likes.length : 0;
    const reactionEntries = Object.entries(comment.reactions || {}).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
    const myReaction = (() => {
        if (!comment.reactions || !user?._id) return null;
        for (const [emoji, arr] of Object.entries(comment.reactions)) {
            if (Array.isArray(arr) && arr.some(id => isSameId(id, user?._id))) return emoji;
        }
        return null;
    })();

    const handleSave = () => {
        if (typeof onEdit === 'function') onEdit(post._id, comment._id, editText);
        setIsEditing(false);
    };

    const handleTranslate = async () => {
        if (isTranslating) return;
        if (translatedText) { setTranslatedText(null); return; }
        setIsTranslating(true);
        try {
            const res = await axios.post('/posts/translate', { text: comment.text, lang });
            setTranslatedText(res.data.translatedText);
        } catch (e) {
            console.error("Comment decryption failed");
        } finally {
            setIsTranslating(false);
        }
    };

    return (
        <motion.div
            layout
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className={`x-comment relative group ${isReply ? '!py-2.5 !px-0 !border-b-0' : ''} ${menuOpen || Boolean(reactAnchorEl) ? 'z-50' : 'z-10'}`}
        >
            {/* Avatar */}
            <div
                className={`x-comment__avatar relative cursor-pointer ${isReply ? '!w-7 !h-7' : ''} ${isFounder ? 'x-comment__avatar--founder' : ''}`}
                onClick={() => onViewProfile && onViewProfile(commentAuthor)}
            >
                <div className="w-full h-full rounded-full overflow-hidden">
                    <ProfileAvatar user={commentAuthor} />
                </div>
            </div>

            {/* Body */}
            <div className="x-comment__body pr-7">
                {comment.isPinned && !isReply && (
                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-red-600/15 border border-red-600/25 text-[10px] font-bold uppercase tracking-[0.08em] text-red-500 mb-1">
                        <Icons.Sparkles className="w-3 h-3" />
                        <span>{t('PINNED_COMMENT', 'Pinned by author')}</span>
                    </div>
                )}

                {/* Threads-style Single-Line Comment Header */}
                <div className="x-comment__header flex items-center justify-between gap-2 mb-0.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span
                            className="x-comment__username font-semibold text-[14.5px] text-[var(--app-text)] hover:underline cursor-pointer truncate"
                            onClick={() => onViewProfile && onViewProfile(commentAuthor)}
                        >
                            {commentAuthor?.username || 'User'}
                        </span>
                        <VerifiedBadge isFounder={isFounder} isUser={!isFounder && showBadge} className="w-3.5 h-3.5 shrink-0" user={commentAuthor} forceGold={isFounder && !commentAuthor?.settings?.badgeColor} />
                    </div>
                    <span className="x-comment__time shrink-0 pr-1">
                        <CyberDate date={comment.createdAt} t={t} lang={lang} />
                        {comment.editedAt ? ` · ${t('EDITED', 'Edited')}` : ''}
                    </span>
                </div>

                {/* Edit mode */}
                {isEditing ? (
                    <div className="w-full mt-2">
                        <textarea
                            autoFocus
                            value={editText}
                            onChange={e => setEditText(e.target.value)}
                            className="w-full bg-[var(--app-hover)] border border-[var(--app-border)] rounded-xl px-3 py-2.5 text-[15px] text-[var(--app-text)] outline-none mb-2 focus:border-red-600 min-h-[72px] resize-none leading-relaxed"
                        />
                        <div className="flex gap-2 justify-end">
                            <button
                                type="button"
                                onClick={() => setIsEditing(false)}
                                className="px-4 py-1.5 rounded-full border border-[var(--app-border)] text-[12px] font-semibold text-[var(--app-secondary)] hover:text-[var(--app-text)] active:scale-95 transition-all cursor-pointer"
                            >
                                {t('CANCEL')}
                            </button>
                            <button
                                type="button"
                                onClick={handleSave}
                                className="px-4 py-1.5 rounded-full bg-red-600 text-white text-[12px] font-semibold active:scale-95 transition-all cursor-pointer"
                            >
                                {t('SAVE')}
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {comment.replyToUsername && isReply && (
                            <div className="text-[12px] text-[var(--app-secondary)] mb-0.5">
                                {t('REPLYING_TO', 'Replying to')} <span className="text-red-500 font-semibold">@{comment.replyToUsername}</span>
                            </div>
                        )}

                        {/* Comment text */}
                        {comment.text && (
                            <p className="x-comment__text">
                                {parseText((translatedText || comment.text) && (translatedText || comment.text).length > 250 && !isExpanded ? (translatedText || comment.text).slice(0, 250) + '...' : (translatedText || comment.text), null, (username) => {
                                    const u = allUsers?.find(u => String(u.username).toLowerCase() === String(username).toLowerCase());
                                    if (u && onViewProfile) onViewProfile(u);
                                })}
                                {(translatedText || comment.text) && (translatedText || comment.text).length > 250 && (
                                    <button onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }} className="text-[#1D9BF0] text-[13px] font-bold ml-2 hover:underline">
                                        {isExpanded ? t('READ_LESS', 'Show less') : t('READ_MORE', 'Show more')}
                                    </button>
                                )}
                            </p>
                        )}

                        {/* Voice note */}
                        {comment.audioUrl && (
                            <div className="mt-2 w-full max-w-[240px]">
                                <VoiceNotePlayer src={resolveMediaUrl(comment.audioUrl)} t={t} />
                            </div>
                        )}

                        {/* Facebook-style Reaction Summary Pills */}
                        {reactionEntries.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                {reactionEntries.map(([emoji, usersArr]) => {
                                    const isMine = myReaction === emoji;
                                    return (
                                        <button
                                            key={emoji}
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onReactComment?.(post._id, comment._id, emoji);
                                            }}
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                                                isMine
                                                    ? 'bg-red-600/15 border-red-600/40 text-red-500'
                                                    : 'bg-[var(--app-hover)] border-[var(--app-border)] text-[var(--app-secondary)] hover:text-[var(--app-text)]'
                                            }`}
                                        >
                                            <span>{emoji}</span>
                                            <span className="tabular-nums">{usersArr.length}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {/* Action Bar (IG / FB / Threads) */}
                        <div className="flex items-center gap-4 mt-1.5 text-[var(--app-secondary,#71767b)] relative">
                            {onLikeComment && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onLikeComment(post._id, comment._id);
                                    }}
                                    className={`flex items-center gap-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                                        likedByMe ? 'text-red-500' : 'hover:text-red-500'
                                    }`}
                                >
                                    <Icons.Heart className={`w-4 h-4 ${likedByMe ? 'fill-current' : ''}`} />
                                    {likesCount > 0 && <span className="tabular-nums">{likesCount}</span>}
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onReply && onReply({
                                        rootId: rootId || String(comment._id),
                                        commentId: comment._id,
                                        username: commentAuthor?.username
                                    });
                                }}
                                className="flex items-center gap-1 text-[12px] font-semibold hover:text-[var(--app-text)] transition-colors cursor-pointer"
                            >
                                <Icons.Comment className="w-4 h-4" />
                                <span>{t('REPLY', 'Reply')}</span>
                            </button>

                            {onReactComment && (
                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            const el = e.currentTarget;
                                            setReactAnchorEl(prev => (prev ? null : el));
                                        }}
                                        title={t('REACT', 'React')}
                                        aria-label={t('REACT', 'React')}
                                        className={`text-[12px] font-semibold px-1.5 py-0.5 rounded-full transition-colors cursor-pointer ${
                                            myReaction ? 'text-red-500 bg-red-600/10' : 'sm:hover:text-[var(--app-text)] sm:hover:bg-[var(--app-hover)]'
                                        }`}
                                    >
                                        {myReaction || '🔥+'}
                                    </button>
                                    <EmojiReactionTray
                                        isOpen={Boolean(reactAnchorEl)}
                                        anchorEl={reactAnchorEl}
                                        onClose={() => setReactAnchorEl(null)}
                                        emojis={SOCIAL_REACTION_EMOJIS}
                                        activeEmoji={myReaction}
                                        onSelect={(emoji) => onReactComment(post._id, comment._id, emoji)}
                                    />
                                </div>
                            )}

                            {comment.text && comment.text.length > 3 && (
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); handleTranslate(); }}
                                    disabled={isTranslating}
                                    className="text-[11.5px] font-semibold text-[var(--app-secondary)] hover:text-[var(--app-text)] transition-colors cursor-pointer ml-auto disabled:opacity-50"
                                >
                                    {isTranslating ? '...' : (translatedText ? t('SHOW_ORIGINAL', 'Original') : t('SEE_TRANSLATION', 'Translate'))}
                                </button>
                            )}
                        </div>
                    </>
                )}
            </div>

            {/* Options Dropdown / Bottom Sheet (Pin / Copy / Edit / Delete) */}
            {(canEdit || canDelete || canPin || comment.text) && !isEditing && (
                <div className="absolute right-0 top-2.5 z-30">
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setMenuOpen(!menuOpen);
                        }}
                        className="p-1.5 rounded-full bg-[var(--app-hover)] hover:bg-[var(--app-border)] border border-[var(--app-border)] text-[var(--app-secondary)] hover:text-[var(--app-text)] active:scale-95 transition-all cursor-pointer touch-manipulation"
                        aria-label="Comment actions"
                    >
                        <Icons.MoreHorizontal className="w-4 h-4" />
                    </button>

                    {menuOpen && createPortal(
                        <>
                            <div
                                className="fixed inset-0 z-[99998] bg-black/60 backdrop-blur-sm cursor-default"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setMenuOpen(false);
                                }}
                            />
                            <div className="fixed inset-x-0 bottom-0 z-[99999] flex justify-center pointer-events-none">
                                <div className="w-full max-w-[620px] pointer-events-auto bg-[var(--app-bg,#121214)] border-t border-[var(--app-border)] rounded-t-3xl py-4 animate-in slide-in-from-bottom duration-200" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}>
                                    <div className="w-10 h-1 bg-[var(--app-secondary)]/30 rounded-full mx-auto mb-4 md:hidden" />

                                    <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); setMenuOpen(false); }}
                                        className="absolute top-3 right-4 p-1.5 rounded-full bg-[var(--app-hover)] text-[var(--app-secondary)] hover:text-[var(--app-text)] transition-colors md:hidden"
                                        aria-label={t('CLOSE', 'Close')}
                                    >
                                        <Icons.X className="w-4 h-4" />
                                    </button>

                                    {canPin && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onPinComment(post._id, comment._id);
                                                setMenuOpen(false);
                                            }}
                                            className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-red-500 hover:bg-[var(--app-hover)] transition-colors flex items-center gap-3 cursor-pointer touch-manipulation"
                                        >
                                            <Icons.Sparkles className="w-5 h-5" />
                                            <span>{comment.isPinned ? t('UNPIN_COMMENT', 'Unpin comment') : t('PIN_COMMENT', 'Pin comment')}</span>
                                        </button>
                                    )}

                                    {comment.text && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                navigator.clipboard?.writeText(comment.text);
                                                setMenuOpen(false);
                                            }}
                                            className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-[var(--app-text)] hover:bg-[var(--app-hover)] transition-colors flex items-center gap-3 border-t border-[var(--app-border)]/40 cursor-pointer touch-manipulation"
                                        >
                                            <Icons.Copy className="w-5 h-5 text-[var(--app-secondary)]" />
                                            <span>{t('COPY_TEXT', 'Copy text')}</span>
                                        </button>
                                    )}

                                    {canEdit && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setIsEditing(true);
                                                setMenuOpen(false);
                                            }}
                                            className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-[var(--app-text)] hover:bg-[var(--app-hover)] transition-colors flex items-center gap-3 border-t border-[var(--app-border)]/40 cursor-pointer touch-manipulation"
                                        >
                                            <Icons.Edit className="w-5 h-5 text-[var(--app-secondary)]" />
                                            <span>{t('EDIT')}</span>
                                        </button>
                                    )}
                                    {canDelete && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onDelete(comment._id);
                                                setMenuOpen(false);
                                            }}
                                            className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-red-500 hover:bg-red-500/10 transition-colors flex items-center gap-3 border-t border-[var(--app-border)] cursor-pointer touch-manipulation"
                                        >
                                            <Icons.Trash className="w-5 h-5" />
                                            <span>{t('DELETE')}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        </>,
                        document.body
                    )}
                </div>
            )}
        </motion.div>
    );
});

const PostDetailModal = ({
    post,
    user,
    allUsers,
    onClose,
    onLike,
    onDislike,
    onRepost,
    onSave,
    onReact,
    onOpenChat,
    onComment,
    onDelete,
    onEdit,
    onDeleteComment,
    onEditComment,
    onLikeComment,
    onReactComment,
    onPinComment,
    onShare,
    loadingActions,
    onClearComments,
    onViewProfile,
    onHashtagClick
}) => {
    const { t, lang } = useTranslation(user);

    // Audio Comment State
    const [commentText, setCommentText] = useState('');
    const [isWritingComment, setIsWritingComment] = useState(false);
    const [commentAudio, setCommentAudio] = useState(null);
    const [isRecordingComment, setIsRecordingComment] = useState(false);
    const audioRef = useRef(null);
    const commentInputRef = useRef(null);
    const commentStreamRef = useRef(null);
    const commentRecorderRef = useRef(null);
    const discardRef = useRef(false);
    const [showMenu, setShowMenu] = useState(false);
    const [isExpanded, setIsExpanded] = useState(false);
    const [imgError, setImgError] = useState(false); // Handle detail image error
    const [zoomImage, setZoomImage] = useState(null);
    const openedAtRef = useRef(0);
    const [detailLikePop, setDetailLikePop] = useState(0);
    const [detailDislikePop, setDetailDislikePop] = useState(0);
    const [detailRepostPop, setDetailRepostPop] = useState(0);
    const [detailCommentPop, setDetailCommentPop] = useState(0);

    const [translatedText, setTranslatedText] = useState(null);
    const [isTranslating, setIsTranslating] = useState(false);
    const [commentSort, setCommentSort] = useState('top');
    const [replyTarget, setReplyTarget] = useState(null);
    const [expandedThreads, setExpandedThreads] = useState({});
    const [postReactAnchorEl, setPostReactAnchorEl] = useState(null);

    // Fixed overlay doesn't resize when the mobile software keyboard opens, so the
    // bottom comment composer would sit behind the keyboard. Bind the overlay to the
    // visual viewport so it always matches the visible area.
    const [viewportBounds, setViewportBounds] = useState(null);
    const viewportFrameRef = useRef(null);
    const syncViewport = useCallback(() => {
        const vp = window.visualViewport;
        if (!vp) return;
        if (viewportFrameRef.current) cancelAnimationFrame(viewportFrameRef.current);
        viewportFrameRef.current = requestAnimationFrame(() => {
            setViewportBounds({ top: vp.offsetTop, height: vp.height });
        });
    }, []);
    useEffect(() => {
        const vp = window.visualViewport;
        if (!vp) return undefined;
        syncViewport();
        vp.addEventListener('resize', syncViewport);
        vp.addEventListener('scroll', syncViewport);
        window.addEventListener('resize', syncViewport);
        return () => {
            if (viewportFrameRef.current) cancelAnimationFrame(viewportFrameRef.current);
            vp.removeEventListener('resize', syncViewport);
            vp.removeEventListener('scroll', syncViewport);
            window.removeEventListener('resize', syncViewport);
        };
    }, [syncViewport]);
    // The keyboard animates in after focus; re-sync a few times so the composer
    // never stays hidden behind it.
    const resyncViewportSoon = useCallback(() => {
        syncViewport();
        [80, 180, 320, 520].forEach((delay) => setTimeout(syncViewport, delay));
    }, [syncViewport]);

    useEffect(() => {
        if (post?._id) openedAtRef.current = Date.now();
    }, [post?._id]);

    const handleBackdropClose = (e) => {
        if (e.target !== e.currentTarget) return;
        if (Date.now() - openedAtRef.current < 400) return;
        onClose();
    };

    const handleTranslate = async (e) => {
        if (e) e.stopPropagation();
        if (isTranslating) return;
        if (translatedText) { setTranslatedText(null); return; }
        setIsTranslating(true);
        try {
            const res = await axios.get(`/posts/${post._id}/translate?lang=${lang}`);
            setTranslatedText(res.data.translatedText);

        } catch (e) {
            console.error(e);
        } finally {
            setIsTranslating(false);
        }
    };


    const stopRecording = (shouldDiscard = false) => {
        discardRef.current = shouldDiscard;
        if (commentRecorderRef.current && commentRecorderRef.current.state === 'recording') {
            commentRecorderRef.current.stop();
        } else {
            releaseMicStream(commentStreamRef.current);
            commentStreamRef.current = null;
            if (shouldDiscard) {
                setCommentAudio(null);
            }
            setIsRecordingComment(false);
        }
    };

    const startCommentRecording = async () => {
        let stream = null;
        try {
            discardRef.current = false;
            stream = await requestMicStream();
            commentStreamRef.current = stream;
            const { recorder, mimeType } = createSafeMediaRecorder(stream);
            commentRecorderRef.current = recorder;
            const chunks = [];
            recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
            recorder.onstop = () => {
                releaseMicStream(stream);
                if (commentStreamRef.current === stream) commentStreamRef.current = null;
                if (discardRef.current || chunks.length === 0) {
                    setCommentAudio(null);
                } else {
                    const blob = createAudioBlob(chunks, recorder, mimeType);
                    setCommentAudio(blob);
                }
                setIsRecordingComment(false);
            };
            recorder.start(250);
            setIsRecordingComment(true);
            setTimeout(() => { if (commentRecorderRef.current?.state === 'recording') { stopRecording(); } }, 60000); // 1 min max
        } catch (e) {
            releaseMicStream(stream);
            if (commentStreamRef.current === stream) commentStreamRef.current = null;
            setIsRecordingComment(false);
            showMicError(e, t);
        }
    };

    const toggleCommentRecording = () => {
        if (isRecordingComment) {
            stopRecording();
        } else {
            startCommentRecording();
        }
    };

    // Late return to protect hook order
    if (!post) return null;

    // Resolve author object and merge live settings from allUsers
    const authorId = post.author?._id || post.author;
    const baseAuthor = (post.author && typeof post.author === 'object' && post.author.username) 
        ? post.author 
        : (post.authorObject || { username: 'Unknown', _id: authorId });
    const liveAuthor = allUsers?.find(u => isSameId(u._id, authorId));
    
    const author = liveAuthor 
        ? { ...baseAuthor, settings: { ...(baseAuthor.settings || {}), ...(liveAuthor.settings || {}) }, role: liveAuthor.role || baseAuthor.role }
        : baseAuthor;

    // Robust reposter resolution
    let reposter = null;
    if (post.isRepost && post.repostedBy) {
        const rId = post.repostedBy?._id || post.repostedBy;
        reposter = allUsers?.find(u => isSameId(u._id, rId));
        if (!reposter && typeof post.repostedBy === 'object' && post.repostedBy.username) {
            reposter = post.repostedBy;
        }
        if (!reposter) reposter = { username: 'Agent', _id: rId };
    }

    const isOwner = isSameId(author?._id, user?._id);
    const isAuthorFounder = author?.role === 'Founder';
    const authorShowBadge = isAuthorFounder ? true : (author?.settings?.showBadge !== false);

    const handleClearComments = async () => {
        if (!window.confirm(t('CONFIRM_DELETE_ALL_COMMENTS') || "DELETE ALL COMMENTS?")) return;
        try {
            const url = `/posts/${post._id}/comments`;
            console.log(`📡 [DEBUG] Clearing comments: ${url}`);
            await axios.delete(url);
            // Optimistically clear
            post.comments = [];
            if (onClearComments) onClearComments(post._id);
        } catch (e) {
            console.error("Failed to clear comments", e);
            alert("Failed to clear comments.");
        }
    };

    return createPortal(
        <div className="post-detail-modal fixed inset-0 z-[2500] flex items-end md:items-center justify-center bg-black/80 md:bg-black/60 md:backdrop-blur-md p-0 md:p-8 overflow-hidden animate-fade-in touch-manipulation overscroll-contain" onClick={handleBackdropClose} style={{ isolation: 'isolate', ...(viewportBounds ? { top: viewportBounds.top, height: viewportBounds.height, bottom: 'auto' } : {}) }}>
            {/* The "Sheet" / Modal */}
            <div 
                className="post-detail-modal__sheet w-full h-full max-h-full md:h-auto md:max-h-[90vh] md:max-w-[620px] bg-[var(--app-bg)] text-[var(--app-text)] md:rounded-[24px] rounded-t-[24px] border-t md:border border-[var(--app-border)] flex flex-col overflow-hidden relative shadow-[0_-10px_40px_rgba(0,0,0,0.5)] md:shadow-2xl overscroll-contain" 
                onClick={(e) => e.stopPropagation()}
                style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            >
                
                {/* Visual Drag Handle (Mobile Only) */}
                <div className="w-full flex justify-center pt-3 pb-1 md:hidden absolute top-0 z-[60] bg-transparent pointer-events-none">
                    <div className="w-12 h-1.5 bg-[var(--app-secondary,#71767b)]/40 rounded-full"></div>
                </div>

                {/* Glassmorphic Header */}
                <div className="pt-6 md:pt-4 pb-3 px-4 border-b border-[var(--app-border)] flex items-center justify-between bg-[var(--app-bg)]/90 backdrop-blur-2xl shrink-0 sticky top-0 z-50">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Icons.ArrowLeft className="w-6 h-6 text-[var(--app-text)] cursor-pointer hover:bg-[var(--app-hover)] rounded-full p-1 transition-colors md:hidden" onClick={onClose} />
                        <div className="w-10 h-10 relative group shrink-0 cursor-pointer hover:opacity-80 transition-opacity" onClick={(e) => { e.stopPropagation(); onViewProfile(author); }}>
                            <ProfileAvatar user={author} className="w-full h-full object-cover rounded-full" />
                        </div>
                        <div className="flex flex-col min-w-0 flex-1" onClick={(e) => { e.stopPropagation(); onViewProfile(author); }}>
                            <div className="flex items-center gap-1">
                                <span className="font-bold text-[16px] text-[var(--app-text)] truncate cursor-pointer hover:underline">{author?.username || 'User'}</span>
                                <VerifiedBadge isFounder={isAuthorFounder} isUser={!isAuthorFounder && authorShowBadge} className="w-4 h-4 shrink-0" user={author} />
                            </div>
                            <span className="text-[13px] text-[var(--app-secondary,#71767b)] font-medium tracking-wide">@{String(author?.username || 'user').toLowerCase().replace(/\s+/g, '')}</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-1">
                        {isOwner && (
                            <button type="button" onClick={(e) => { e.stopPropagation(); onEdit(post); }} className="p-2.5 text-[var(--app-secondary)] hover:text-[var(--app-text)] hover:bg-[var(--app-hover)] rounded-full transition-colors active:scale-95">
                                <Icons.Edit className="w-5 h-5" />
                            </button>
                        )}
                        <DropdownMenu post={post} user={user} onShare={onShare} onEdit={onEdit} onDelete={onDelete} onSave={onSave} t={t} />
                        <button onClick={onClose} className="hidden md:flex p-2.5 text-[var(--app-secondary)] hover:text-[var(--app-text)] hover:bg-[var(--app-hover)] rounded-full transition-colors active:scale-95 bg-[var(--app-hover)]">
                            <Icons.X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* Scrollable Feed */}
                <div 
                    className="flex-1 min-h-0 overflow-y-auto custom-scrollbar bg-transparent overscroll-contain touch-pan-y"
                    style={{ WebkitOverflowScrolling: 'touch' }}
                >
                    {/* Post Content */}
                    <div className="px-5 py-4 bg-transparent z-10 relative">
                        <p className="text-[16px] sm:text-[17px] text-[var(--app-text)] leading-relaxed whitespace-pre-wrap break-words font-medium">
                            {parseText((translatedText || post.desc) && (translatedText || post.desc).length > 800 && !isExpanded ? (translatedText || post.desc).slice(0, 800) + '...' : (translatedText || post.desc), (tag) => {
                                onClose();
                                if (onHashtagClick) onHashtagClick(tag);
                            }, (username) => {
                                onClose();
                                const u = allUsers?.find(u => String(u.username).toLowerCase() === String(username).toLowerCase());
                                if (u && onViewProfile) onViewProfile(u);
                            })}
                            {(translatedText || post.desc) && (translatedText || post.desc).length > 800 && (
                                <button onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }} className="text-[#1D9BF0] text-[15px] font-bold ml-2 hover:underline">
                                    {isExpanded ? t('READ_LESS', 'Show less') : t('READ_MORE', 'Show more')}
                                </button>
                            )}
                        </p>
                        <div className="mt-4">
                            <button
                                onClick={handleTranslate}
                                disabled={isTranslating}
                                className="text-[13px] font-bold text-[#1D9BF0] hover:bg-[#1D9BF0]/10 px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-colors"
                            >
                                <Icons.Globe className={`w-4 h-4 ${isTranslating ? 'animate-spin' : ''}`} />
                                {isTranslating ? t('DECRYPTING', 'Translating...') : (translatedText ? t('SHOW_ORIGINAL', 'Show Original') : t('SEE_TRANSLATION', 'Translate'))}
                            </button>
                        </div>
                    </div>

                    {/* Image/Video/Audio Section */}
                    {postHasMedia(post) && (
                        <div className="w-full bg-black flex items-center justify-center relative overflow-hidden shrink-0 mt-2">
                            {isPostMediaPath(post.audioUrl) ? (
                                <div className="w-full p-4">
                                    <AudioPlayer audioUrl={resolveMediaUrl(post.audioUrl)} trackName={post.desc ? post.desc.split('\n')[0] : 'Audio Track'} />
                                </div>
                            ) : (post.videoUrl || (post.image && post.image.match(/\.(mp4|mov|webm)$/i))) ? (
                                <NeuralVideoPlayer
                                    src={resolveMediaUrl(post.videoUrl || post.image)}
                                    poster={resolveMediaUrl(post.thumbnailUrl || post.videoUrl || post.image, null, false, true)}
                                    className="w-full h-auto max-h-[65vh] object-contain"
                                    forcePause={isWritingComment}
                                />
                            ) : (
                                !imgError ? (
                                    <img
                                        src={resolveMediaUrl(post.image || post.thumbnailUrl)}
                                        className="w-full h-auto max-h-[65vh] object-contain cursor-zoom-in touch-manipulation"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setZoomImage(resolveMediaUrl(post.image || post.thumbnailUrl, null, false, false));
                                        }}
                                        decoding="async"
                                        onError={() => setImgError(true)}
                                        alt="Post media"
                                    />
                                ) : (
                                    <div className="flex flex-col items-center justify-center p-10 text-[var(--app-secondary)] bg-[var(--app-hover)] w-full aspect-video">
                                        <Icons.Image className="w-12 h-12 opacity-30 mb-3" />
                                        <span className="text-[13px] font-medium opacity-70">{t('MEDIA_EXPIRED', 'Media expired')}</span>
                                    </div>
                                )
                            )}
                        </div>
                    )}

                    {/* Meta & Stats */}
                    <div className="px-5 py-4 border-b border-[var(--app-border,rgba(255,255,255,0.08))] flex items-center gap-2 text-[var(--app-secondary,#71767b)] text-[14px] font-medium">
                        <span>{new Date(post.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        <span>·</span>
                        <span>{new Date(post.createdAt || Date.now()).toLocaleDateString()}</span>
                    </div>

                    {/* Action Bar (IG + FB + Threads Style) */}
                    <div className="px-4 py-1.5 border-b border-[var(--app-border)] relative">
                        {(() => {
                            const detailReactions = Object.entries(post.reactions || {}).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
                            const myPostReaction = (() => {
                                if (!post.reactions || !user?._id) return null;
                                for (const [emoji, arr] of Object.entries(post.reactions)) {
                                    if (Array.isArray(arr) && arr.some(id => isSameId(id, user?._id))) return emoji;
                                }
                                return null;
                            })();
                            const isSaved = (post.saves || []).some(id => isSameId(id, user?._id));
                            return (
                                <>
                                    {detailReactions.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5 px-1 pb-1.5 pt-1">
                                            {detailReactions.map(([emoji, arr]) => (
                                                <button
                                                    key={emoji}
                                                    type="button"
                                                    onClick={(e) => { e.stopPropagation(); onReact?.(post._id, emoji); }}
                                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11.5px] font-semibold cursor-pointer ${
                                                        myPostReaction === emoji
                                                            ? 'bg-red-600/15 border-red-600/40 text-red-500'
                                                            : 'bg-[var(--app-hover)] border-[var(--app-border)] text-[var(--app-secondary)]'
                                                    }`}
                                                >
                                                    <span>{emoji}</span>
                                                    <span className="tabular-nums">{arr.length}</span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    <div className="flex items-center justify-between w-full text-[var(--app-secondary)]">
                                        <div className="flex items-center gap-3 sm:gap-5">
                                            {/* COMMENTS */}
                                            <button
                                                onClick={(e) => { e.stopPropagation(); setDetailCommentPop(v => v + 1); document.getElementById(`comment-input-${post._id}`)?.focus(); }}
                                                className="group flex items-center gap-1 text-[13px] font-normal transition-colors cursor-pointer select-none text-[var(--app-secondary)] hover:text-[#1D9BF0]"
                                                title={t('REPLY', 'Reply')}
                                                aria-label={t('REPLY', 'Reply')}
                                            >
                                                <div className="p-2 rounded-full group-hover:bg-[#1D9BF0]/10 transition-colors">
                                                    <Icons.MessageSquare key={`dcmt-${detailCommentPop}`} className="w-[18px] h-[18px]" />
                                                </div>
                                                <span className="tabular-nums pr-1">{post.comments?.length || 0}</span>
                                            </button>

                                            {/* REPOSTS */}
                                            <button
                                                onClick={(e) => { e.stopPropagation(); setDetailRepostPop(v => v + 1); onRepost?.(post._id); }}
                                                className={`group flex items-center gap-1 text-[13px] font-normal transition-colors cursor-pointer select-none ${post.reposts?.some(id => isSameId(id, user?._id)) ? 'text-[#00BA7C]' : 'text-[var(--app-secondary)] hover:text-[#00BA7C]'}`}
                                                title={t('REPOST', 'Repost')}
                                                aria-label={t('REPOST', 'Repost')}
                                            >
                                                <div className="p-2 rounded-full group-hover:bg-[#00BA7C]/10 transition-colors">
                                                    <Icons.Repost key={`drp-${detailRepostPop}`} className="w-[18px] h-[18px] transition-transform duration-200 active:scale-125" />
                                                </div>
                                                <span className="tabular-nums pr-1">{post.reposts?.length || 0}</span>
                                            </button>

                                            {/* LIKE */}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const isLiked = post.likes?.some(id => isSameId(id, user?._id));
                                                    setDetailLikePop(v => v + 1);
                                                    playSound(isLiked ? 'cyber_unlike' : 'cyber_like');
                                                    onLike?.(post._id);
                                                }}
                                                className={`group flex items-center gap-1 text-[13px] font-normal transition-colors cursor-pointer select-none ${post.likes?.some(id => isSameId(id, user?._id)) ? 'text-red-500' : 'text-[var(--app-secondary)] hover:text-red-500'}`}
                                                title={t('LIKE', 'Like')}
                                                aria-label={t('LIKE', 'Like')}
                                            >
                                                <div className="p-2 rounded-full group-hover:bg-red-500/10 transition-colors">
                                                    <Icons.Heart key={`dlk-${detailLikePop}`} className={`w-[18px] h-[18px] ${post.likes?.some(id => isSameId(id, user?._id)) ? 'fill-current' : ''}`} />
                                                </div>
                                                <span className="tabular-nums pr-1">{post.likes?.length || 0}</span>
                                            </button>

                                            {/* REACTION PICKER */}
                                            {onReact && (
                                                <div className="relative">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            const el = e.currentTarget;
                                                            setPostReactAnchorEl(prev => (prev ? null : el));
                                                        }}
                                                        className={`px-2 py-1 rounded-full text-[13px] font-semibold transition-colors cursor-pointer ${myPostReaction ? 'text-red-500 bg-red-600/10' : 'sm:hover:text-[var(--app-text)] sm:hover:bg-[var(--app-hover)]'}`}
                                                        title={t('REACT', 'React')}
                                                        aria-label={t('REACT', 'React')}
                                                    >
                                                        {myPostReaction || '🔥+'}
                                                    </button>
                                                    <EmojiReactionTray
                                                        isOpen={Boolean(postReactAnchorEl)}
                                                        anchorEl={postReactAnchorEl}
                                                        onClose={() => setPostReactAnchorEl(null)}
                                                        emojis={SOCIAL_REACTION_EMOJIS}
                                                        activeEmoji={myPostReaction}
                                                        onSelect={(emoji) => onReact(post._id, emoji)}
                                                    />
                                                </div>
                                            )}

                                            {/* DISLIKE */}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setDetailDislikePop(v => v + 1);
                                                    onDislike?.(post._id);
                                                }}
                                                className={`group flex items-center gap-1 text-[13px] font-normal transition-colors cursor-pointer select-none ${post.dislikes?.some(id => isSameId(id, user?._id)) ? 'text-[#F97316]' : 'text-[var(--app-secondary)] sm:hover:text-[#F97316]'}`}
                                                title={t('DISLIKE', 'Dislike')}
                                                aria-label={t('DISLIKE', 'Dislike')}
                                            >
                                                <div className="p-2 rounded-full sm:group-hover:bg-[#F97316]/10 transition-colors">
                                                    <Icons.ThumbsDown key={`ddk-${detailDislikePop}`} className={`w-[18px] h-[18px] transition-transform duration-200 ${post.dislikes?.some(id => isSameId(id, user?._id)) ? 'fill-current' : ''}`} />
                                                </div>
                                                <span className="tabular-nums pr-1">{post.dislikes?.length || 0}</span>
                                            </button>
                                        </div>
                                    </div>
                                </>
                            );
                        })()}
                    </div>

                    {/* Edge-to-Edge Threaded Comments Feed */}
                    <div className="w-full pb-6">
                        {!post.comments?.length ? (
                            <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
                                <div className="w-14 h-14 rounded-full bg-[var(--app-hover)] border border-[var(--app-border)] flex items-center justify-center mb-3 text-[var(--app-secondary)]">
                                    <Icons.MessageSquare className="w-7 h-7" />
                                </div>
                                <h3 className="text-[var(--app-text)] font-semibold text-[16px] mb-1">{t('NO_COMMENTS_TITLE', 'No comments yet')}</h3>
                                <p className="text-[var(--app-secondary)] text-[14px]">{t('BE_FIRST_COMMENT', 'Be the first to comment!')}</p>
                            </div>
                        ) : (() => {
                            const all = Array.isArray(post.comments) ? post.comments : [];
                            const commentIds = new Set(all.map(c => String(c._id)));
                            const roots = [];
                            const byParent = {};
                            all.forEach(c => {
                                const pid = c.parentCommentId ? String(c.parentCommentId) : null;
                                if (pid && commentIds.has(pid)) {
                                    if (!byParent[pid]) byParent[pid] = [];
                                    byParent[pid].push(c);
                                } else {
                                    roots.push(c);
                                }
                            });
                            Object.values(byParent).forEach(arr => arr.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)));
                            const hasAuthor = all.some(c => isSameId(c.authorId || c.user?._id || c.userId, authorId));
                            const hasVoice = all.some(c => !!c.audioUrl);
                            let filtered = [...roots];
                            if (commentSort === 'author') {
                                filtered = roots.filter(r => isSameId(r.authorId || r.user?._id || r.userId, authorId) || (byParent[String(r._id)] || []).some(rep => isSameId(rep.authorId || rep.user?._id || rep.userId, authorId)));
                            } else if (commentSort === 'voice') {
                                filtered = roots.filter(r => !!r.audioUrl || (byParent[String(r._id)] || []).some(rep => !!rep.audioUrl));
                            }
                            const getScore = (c) => {
                                const lk = Array.isArray(c.likes) ? c.likes.length : 0;
                                const rc = Object.values(c.reactions || {}).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0);
                                const rp = (byParent[String(c._id)] || []).length;
                                return lk * 2 + rc * 2 + rp * 3;
                            };
                            filtered.sort((a, b) => {
                                if (a.isPinned && !b.isPinned) return -1;
                                if (!a.isPinned && b.isPinned) return 1;
                                if (commentSort === 'newest') return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
                                if (commentSort === 'oldest') return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
                                const d = getScore(b) - getScore(a);
                                return d !== 0 ? d : (new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
                            });
                            const handleReplySelect = (info) => {
                                const targetObj = typeof info === 'string'
                                    ? { rootId: null, commentId: null, username: info }
                                    : info;
                                setReplyTarget(targetObj);
                                if (targetObj?.rootId) setExpandedThreads(prev => ({ ...prev, [targetObj.rootId]: true }));
                                requestAnimationFrame(() => {
                                    setTimeout(() => {
                                        setIsWritingComment(true);
                                        document.getElementById(`comment-input-${post._id}`)?.focus();
                                    }, 40);
                                });
                            };
                            return (
                                <>
                                    <div className="px-4 py-2.5 border-b border-[var(--app-border)] flex items-center gap-2 overflow-x-auto no-scrollbar">
                                        {[
                                            { key: 'top', label: t('SORT_TOP', 'Top') },
                                            { key: 'newest', label: t('SORT_NEWEST', 'Newest') },
                                            { key: 'oldest', label: t('SORT_OLDEST', 'Oldest') },
                                            ...(hasAuthor ? [{ key: 'author', label: t('SORT_AUTHOR', 'Author') }] : []),
                                            ...(hasVoice ? [{ key: 'voice', label: t('SORT_VOICE', 'Voice') }] : [])
                                        ].map(tab => (
                                            <button
                                                key={tab.key}
                                                type="button"
                                                onClick={() => setCommentSort(tab.key)}
                                                className={`px-3 py-1 rounded-full text-[12px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                                                    commentSort === tab.key
                                                        ? 'bg-red-600 text-white'
                                                        : 'bg-[var(--app-hover)] text-[var(--app-secondary)] hover:text-[var(--app-text)]'
                                                }`}
                                            >
                                                {tab.label}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="px-1 py-1">
                                        {filtered.slice(0, 80).map((c, idx) => {
                                            const rId = String(c._id);
                                            const reps = byParent[rId] || [];
                                            const expanded = expandedThreads[rId] ?? (reps.length <= 1);
                                            return (
                                                <div key={rId || idx}>
                                                    <CommentItem
                                                        comment={c}
                                                        post={post}
                                                        user={user}
                                                        allUsers={allUsers}
                                                        onEdit={onEditComment}
                                                        onDelete={(cid) => onDeleteComment(post._id, cid)}
                                                        onLikeComment={onLikeComment}
                                                        onReactComment={onReactComment}
                                                        onPinComment={onPinComment}
                                                        t={t}
                                                        lang={lang}
                                                        onViewProfile={onViewProfile}
                                                        userBadgeKey={`${user?.settings?.badgeColor}-${user?.settings?.showBadge}`}
                                                        onReply={handleReplySelect}
                                                        rootId={rId}
                                                    />
                                                    {reps.length > 0 && (
                                                        <div className="pl-12 sm:pl-14 pr-4 border-b border-[var(--app-border)] bg-[var(--app-hover)]/20 pb-2">
                                                            {!expanded ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setExpandedThreads(prev => ({ ...prev, [rId]: true }))}
                                                                    className="flex items-center gap-2 py-2 text-[12px] font-bold text-red-500 hover:underline cursor-pointer"
                                                                >
                                                                    <span className="w-5 h-px bg-[var(--app-border)] inline-block" />
                                                                    <span>{t('VIEW_REPLIES', 'View')} {reps.length} {reps.length === 1 ? t('REPLY_SINGULAR', 'reply') : t('REPLIES_PLURAL', 'replies')}</span>
                                                                </button>
                                                            ) : (
                                                                <>
                                                                    {reps.map(rep => (
                                                                        <CommentItem
                                                                            key={rep._id}
                                                                            comment={rep}
                                                                            post={post}
                                                                            user={user}
                                                                            allUsers={allUsers}
                                                                            onEdit={onEditComment}
                                                                            onDelete={(cid) => onDeleteComment(post._id, cid)}
                                                                            onLikeComment={onLikeComment}
                                                                            onReactComment={onReactComment}
                                                                            t={t}
                                                                            lang={lang}
                                                                            onViewProfile={onViewProfile}
                                                                            userBadgeKey={`${user?.settings?.badgeColor}-${user?.settings?.showBadge}`}
                                                                            onReply={handleReplySelect}
                                                                            isReply={true}
                                                                            rootId={rId}
                                                                        />
                                                                    ))}
                                                                    {reps.length > 1 && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setExpandedThreads(prev => ({ ...prev, [rId]: false }))}
                                                                            className="mt-1 text-[11.5px] font-semibold text-[var(--app-secondary)] hover:text-[var(--app-text)] cursor-pointer"
                                                                        >
                                                                            {t('HIDE_REPLIES', 'Hide replies')}
                                                                        </button>
                                                                    )}
                                                                </>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </>
                            );
                        })()}
                    </div>
                </div>

                {/* Sleek Threads + IG Bottom Reply Bar */}
                <div className="px-3 sm:px-4 pt-2 pb-2.5 bg-[var(--app-bg)]/95 backdrop-blur-2xl shrink-0 z-[100] border-t border-[var(--app-border)]" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}>
                    <div className="w-full max-w-[620px] mx-auto space-y-2">
                        {replyTarget?.username && (
                            <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-red-600/10 border border-red-600/25 text-[12px]">
                                <span className="text-[var(--app-text)] font-medium">
                                    {t('REPLYING_TO', 'Replying to')} <span className="text-red-500 font-bold">@{replyTarget.username}</span>
                                </span>
                                <button type="button" onClick={() => setReplyTarget(null)} className="text-[var(--app-secondary)] hover:text-[var(--app-text)] cursor-pointer">
                                    <Icons.X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        )}
                        {!isRecordingComment && !commentAudio && (
                            <div className="grid grid-cols-8 items-center gap-0.5 w-full">
                                {QUICK_COMMENT_EMOJIS.map(emoji => (
                                    <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => {
                                            setCommentText(prev => `${prev}${emoji}`);
                                            document.getElementById(`comment-input-${post._id}`)?.focus();
                                        }}
                                        className="h-9 rounded-full flex items-center justify-center text-[18px] leading-none sm:hover:bg-[var(--app-hover)] transition-colors cursor-pointer"
                                    >
                                        {emoji}
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="flex items-end gap-2.5 w-full">
                            {isRecordingComment ? (
                                <div className="flex-1 bg-red-500/10 border border-red-500/30 rounded-[24px] px-4 py-2.5 flex items-center justify-between">
                                    <div className="flex items-center gap-2 text-red-500 text-[14px] font-semibold animate-pulse">
                                        <Icons.Mic className="w-5 h-5" />
                                        {t('RECORDING', 'Recording...')}
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <button type="button" onClick={() => stopRecording(true)} className="p-1 text-[var(--app-secondary)] hover:text-red-500 transition-colors"><Icons.Trash2 className="w-5 h-5" /></button>
                                        <button type="button" onClick={() => stopRecording(false)} className="px-4 py-1.5 bg-red-600 text-white font-semibold text-[13px] rounded-full active:scale-95 transition-all">{t('STOP', 'Stop')}</button>
                                    </div>
                                </div>
                            ) : commentAudio ? (
                                <div className="flex-1 bg-[var(--app-hover)] border border-[var(--app-border)] rounded-[24px] px-4 py-2.5 flex items-center justify-between">
                                    <div className="flex items-center gap-2 text-[var(--app-text)] text-[14px] font-semibold">
                                        <Icons.Play className="w-4 h-4 fill-current" />
                                        {t('VOICE_NOTE_READY', 'Voice note ready')}
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <button type="button" onClick={() => setCommentAudio(null)} className="p-1 text-[var(--app-secondary)] hover:text-red-500 transition-colors"><Icons.Trash2 className="w-5 h-5" /></button>
                                        <button type="button" onClick={() => {
                                            const fd = new FormData(); fd.append('file', commentAudio, getAudioFilename(commentAudio));
                                            if (commentText.trim()) fd.append('text', commentText.trim());
                                            if (replyTarget?.rootId) {
                                                fd.append('parentCommentId', replyTarget.rootId);
                                                if (replyTarget.username) fd.append('replyToUsername', replyTarget.username);
                                            }
                                            onComment(post._id, fd); setCommentAudio(null); setCommentText(''); setReplyTarget(null);
                                        }} className="px-4 py-1.5 bg-red-600 text-white font-semibold text-[13px] rounded-full active:scale-95 transition-all">{t('SEND', 'Send')}</button>
                                    </div>
                                </div>
                            ) : (
                                <form onSubmit={(e) => {
                                    e.preventDefault();
                                    if (commentText.trim()) {
                                        onComment(post._id, replyTarget?.rootId ? { text: commentText.trim(), parentCommentId: replyTarget.rootId, replyToUsername: replyTarget.username } : commentText.trim());
                                        setCommentText('');
                                        setReplyTarget(null);
                                        const ta = document.getElementById(`comment-input-${post._id}`);
                                        if (ta) ta.style.height = 'auto';
                                    }
                                }} className="flex-1 flex items-end gap-2 bg-[var(--app-hover)] border border-[var(--app-border)] rounded-[24px] px-3 py-1.5 focus-within:border-red-600/60 transition-colors touch-manipulation">
                                    <div className="w-7 h-7 mb-0.5 shrink-0 rounded-full overflow-hidden border border-[var(--app-border)]">
                                        <ProfileAvatar user={user} />
                                    </div>
                                    <textarea
                                        id={`comment-input-${post._id}`}
                                        placeholder={replyTarget?.username ? `${t('REPLY_TO', 'Reply to')} @${replyTarget.username}...` : t('WRITE_COMMENT', 'Add a comment...')}
                                        value={commentText}
                                        onFocus={resyncViewportSoon}
                                        onChange={(e) => {
                                            setCommentText(e.target.value);
                                            e.target.style.height = 'auto';
                                            e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                                        }}
                                        className="flex-1 bg-transparent py-1.5 px-1 text-[16px] sm:text-[15px] text-[var(--app-text)] outline-none placeholder:text-[var(--app-secondary)] resize-none min-h-[36px] max-h-[120px] custom-scrollbar leading-snug"
                                        rows="1"
                                    />
                                    <button type="button" onClick={toggleCommentRecording} className="p-1.5 mb-0.5 text-[var(--app-secondary)] hover:text-red-500 rounded-full transition-colors active:scale-95 shrink-0 cursor-pointer" aria-label={t('VOICE_REPLY', 'Voice reply')}>
                                        <Icons.Mic className="w-[18px] h-[18px]" />
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={!commentText.trim()}
                                        aria-label={t('SEND', 'Send')}
                                        className="w-8 h-8 mb-0.5 rounded-full bg-red-600 text-white flex items-center justify-center disabled:opacity-25 hover:bg-red-500 transition-all active:scale-90 shrink-0 cursor-pointer"
                                    >
                                        <Icons.ArrowUp className="w-4 h-4 stroke-[2.5]" />
                                    </button>
                                </form>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <ImageLightbox
                src={zoomImage}
                post={post}
                user={user}
                onLike={onLike}
                onDislike={onDislike}
                onRepost={onRepost}
                onComment={() => { setZoomImage(null); }}
                onShare={onShare}
                onClose={() => setZoomImage(null)}
                alt="Post media"
            />
        </div>,
        document.body
    );
};

const NeuralVideoPlayer = memo(({ src, poster, className, onExpand, forcePause }) => {
    const videoRef = useRef(null);
    const seekRef = useRef(null);
    const ytPlayerRef = useRef(null);
    const ytIdRef = useRef(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(true);
    const [progress, setProgress] = useState(0);
    const [isHovered, setIsHovered] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [isActivated, setIsActivated] = useState(false);
    const [duration, setDuration] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);
    const [isActuallyPlaying, setIsActuallyPlaying] = useState(false);
    const [videoError, setVideoError] = useState(false);
    const playerUniqueId = useMemo(() => `yt-${Math.random().toString(36).substr(2, 9)}`, []);

    const ytId = getYouTubeId(src);

    // Reset video error when src changes
    useEffect(() => {
        setVideoError(false);
    }, [src]);

    // Initialize YouTube API once
    useEffect(() => {
        if (!ytId) return;
        if (!window._yt_api_loading) {
            window._yt_api_loading = true;
            const tag = document.createElement('script');
            tag.src = "https://www.youtube.com/iframe_api";
            const firstScriptTag = document.getElementsByTagName('script')[0];
            firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
        }
    }, [ytId]);

    const onYTReady = (event) => {
        ytPlayerRef.current = event.target;
        if (isMuted) event.target.mute();
        setDuration(event.target.getDuration());
    };

    const onYTStateChange = (event) => {
        if (event.data === window.YT.PlayerState.PLAYING) {
            setIsPlaying(true);
            setIsActivated(true);
            // Slight delay to allow first frame to render before hiding poster
            setTimeout(() => setIsActuallyPlaying(true), 300);
        } else if (event.data === window.YT.PlayerState.PAUSED) {
            setIsPlaying(false);
        } else if (event.data === window.YT.PlayerState.ENDED) {
            // Force loop seamlessly, bypassing suggested videos
            if (ytPlayerRef.current && ytPlayerRef.current.seekTo) {
                ytPlayerRef.current.seekTo(0);
                ytPlayerRef.current.playVideo();
            }
        }
    };

    useEffect(() => {
        let interval;
        if (isPlaying && ytPlayerRef.current) {
            interval = setInterval(() => {
                try {
                    const cur = ytPlayerRef.current.getCurrentTime();
                    const dur = ytPlayerRef.current.getDuration();
                    if (cur && dur) {
                        setCurrentTime(cur);
                        setProgress((cur / dur) * 100);
                    }
                } catch (e) { }
            }, 500);
        }
        return () => clearInterval(interval);
    }, [isPlaying]);

    useEffect(() => {
        if (forcePause) {
            if (ytPlayerRef.current && ytPlayerRef.current.pauseVideo) ytPlayerRef.current.pauseVideo();
            if (videoRef.current) videoRef.current.pause();
            setIsPlaying(false);
            setIsActuallyPlaying(false);
        }
    }, [forcePause]);

    const togglePlay = (e) => {
        if (e) e.stopPropagation();
        if (ytId) {
            if (!isActivated) setIsActivated(true);
            if (!ytPlayerRef.current) {
                // Not ready yet, just wait or re-init
                return;
            }
            if (isPlaying) {
                ytPlayerRef.current.pauseVideo();
            } else {
                ytPlayerRef.current.playVideo();
            }

            return;
        }

        if (!videoRef.current) return;
        if (videoRef.current.paused) {
            videoRef.current.play();
            setIsPlaying(true);

        } else {
            videoRef.current.pause();
            setIsPlaying(false);

        }
    };

    const toggleMute = (e) => {
        e.stopPropagation();
        const nextMute = !isMuted;
        setIsMuted(nextMute);

        if (ytId && ytPlayerRef.current) {
            if (nextMute) ytPlayerRef.current.mute();
            else ytPlayerRef.current.unMute();
        } else if (videoRef.current) {
            videoRef.current.muted = nextMute;
        }

    };

    const handleTimeUpdate = () => {
        if (!videoRef.current || isDragging) return;
        const p = (videoRef.current.currentTime / videoRef.current.duration) * 100;
        setProgress(p);
        setCurrentTime(videoRef.current.currentTime);
        setDuration(videoRef.current.duration);
    };

    const handleSeek = (e) => {
        if (!seekRef.current) return;
        const rect = seekRef.current.getBoundingClientRect();
        const clientX = e.clientX || (e.touches && e.touches[0].clientX);
        const pos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));

        if (ytId && ytPlayerRef.current && ytPlayerRef.current.seekTo) {
            const goTo = pos * ytPlayerRef.current.getDuration();
            ytPlayerRef.current.seekTo(goTo, true);
            setProgress(pos * 100);
            setCurrentTime(goTo);
        } else if (videoRef.current) {
            videoRef.current.currentTime = pos * videoRef.current.duration;
            setProgress(pos * 100);
        }
    };

    useEffect(() => {
        const handleMove = (e) => { if (isDragging) handleSeek(e); };
        const handleEnd = () => setIsDragging(false);
        if (isDragging) {
            window.addEventListener('mousemove', handleMove);
            window.addEventListener('mouseup', handleEnd);
            window.addEventListener('touchmove', handleMove);
            window.addEventListener('touchend', handleEnd);
        }
        return () => {
            window.removeEventListener('mousemove', handleMove);
            window.removeEventListener('mouseup', handleEnd);
            window.removeEventListener('touchmove', handleMove);
            window.removeEventListener('touchend', handleEnd);
        };
    }, [isDragging]);

    const formatTime = (time) => {
        if (isNaN(time)) return '0:00';
        const mins = Math.floor(time / 60);
        const secs = Math.floor(time % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const handleMouseDown = (e) => {
        e.stopPropagation();
        setIsDragging(true);
        handleSeek(e);
    };

    // Initialize YouTube Player with unique ID
    useEffect(() => {
        if (isActivated && ytId && !ytPlayerRef.current) {
            const initPlayer = () => {
                if (window.YT && window.YT.Player) {
                    new window.YT.Player(playerUniqueId, {
                        videoId: ytId,
                        playerVars: {
                            autoplay: 1,
                            controls: 0,
                            modestbranding: 1,
                            rel: 0,
                            iv_load_policy: 3,
                            disablekb: 1,
                            fs: 0,
                            playsinline: 1,
                            widget_referrer: window.location.origin,
                            loop: 1,
                            playlist: ytId
                        },
                        events: {
                            onReady: onYTReady,
                            onStateChange: onYTStateChange
                        }
                    });
                } else {
                    setTimeout(initPlayer, 100);
                }
            };
            initPlayer();
        }
    }, [isActivated, ytId, playerUniqueId]);

    const youtubeThumb = ytId ? `https://img.youtube.com/vi/${ytId}/maxresdefault.jpg` : null;

    if (videoError) {
        return (
            <div className={`relative flex items-center justify-center bg-white/5 ${className || ''}`}>
                <div className="w-full h-40 flex flex-col items-center justify-center text-gray-600 gap-2">
                    <Icons.Image className="w-8 h-8 opacity-20" />
                    <span className="text-[10px] font-black uppercase tracking-widest opacity-50">Media Expired</span>
                </div>
            </div>
        );
    }

    return (
        <div
            className={`relative group/video overflow-hidden flex items-center justify-center pointer-events-auto ${className?.includes('liquid-glass-video-panel') ? 'liquid-glass-video-panel' : 'bg-black'} ${className || ''}`}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onClick={(e) => {
                const selection = window.getSelection();
                if (selection.toString().length > 0) return;
                togglePlay(e);
            }}
        >
            {/* YOUTUBE ENGINE LAYER - DEEP STEALTH MASKING */}
            {ytId && isActivated && (
                <div className={`w-full h-full absolute inset-0 pointer-events-none transform-gpu transition-opacity duration-1000 overflow-hidden bg-black ${isActuallyPlaying ? 'opacity-100' : 'opacity-0'}`}>
                    {/* Ghost Layer - Precision masking (120% zoom instead of 115%) to avoid cutting content */}
                    <div className="absolute top-[-10%] left-[-10%] w-[120%] h-[120%] pointer-events-none select-none transform-gpu backface-hidden">
                        <div id={playerUniqueId} className="w-full h-full pointer-events-none shadow-[0_0_100px_black_inset]" />
                    </div>
                </div>
            )}

            {/* NEUTRAL POSTER LAYER (Keeps visual consistency until confirmed play) */}
            {(!isActuallyPlaying || !ytId) && (
                <div className={`${ytId ? 'absolute inset-0' : 'relative w-full'} z-10 will-change-transform transform-gpu`}>
                    {ytId ? (
                        <div className="w-full h-full relative bg-[#050505]">
                            <img
                                src={youtubeThumb}
                                className="w-full h-full object-cover opacity-60 transform-gpu"
                                onError={(e) => e.target.src = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`}
                            />
                        </div>
                    ) : (
                        <video
                            ref={videoRef}
                            src={src}
                            poster={poster}
                            muted={isMuted}
                            playsInline
                            loop
                            onTimeUpdate={handleTimeUpdate}
                            onPlay={() => { setIsPlaying(true); if (videoRef.current) setDuration(videoRef.current.duration); }}
                            onPause={() => setIsPlaying(false)}
                            onError={() => setVideoError(true)}
                            className="w-full h-auto object-contain cursor-pointer max-h-[75vh] md:max-h-[85vh] duration-500 will-change-transform transform-gpu"
                        />
                    )}
                </div>
            )}

            {/* NEUTRAL OVERLAY - ALWAYS VISIBLE OVER EVERYTHING */}
            <>
                {(isHovered || !isPlaying || isDragging) && (
                    <div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute inset-0 bg-black/30 flex flex-col justify-between p-4 pointer-events-none z-20"
                    >
                        <div className="flex flex-col items-start gap-4">
                            <div className="flex justify-start items-start gap-2.5">
                                <button
                                    onClick={(e) => { e.stopPropagation(); toggleMute(e); }}
                                    className="p-3 rounded-2xl liquid-glass-control text-white pointer-events-auto group/btn"
                                >
                                    {isMuted ? <Icons.VolumeX className="w-5 h-5 group-hover/btn:scale-110 " /> : <Icons.Volume2 className="w-5 h-5 group-hover/btn:scale-110 " />}
                                </button>
                                {onExpand && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (isPlaying) {
                                                if (ytId && ytPlayerRef.current) ytPlayerRef.current.pauseVideo();
                                                else if (videoRef.current) videoRef.current.pause();
                                                setIsPlaying(false);
                                            }
                                            
                                            // Check if it's fullscreen capable
                                            if (videoRef.current) {
                                                if (videoRef.current.requestFullscreen) {
                                                    videoRef.current.requestFullscreen();
                                                } else if (videoRef.current.webkitRequestFullscreen) {
                                                    videoRef.current.webkitRequestFullscreen();
                                                } else if (videoRef.current.webkitEnterFullscreen) {
                                                    videoRef.current.webkitEnterFullscreen(); // For iOS
                                                } else {
                                                    onExpand(); // Fallback to modal
                                                }
                                            } else {
                                                onExpand(); // Fallback for youtube or missing ref
                                            }
                                        }}
                                        className="p-3 rounded-2xl liquid-glass-control text-white pointer-events-auto group/btn"
                                    >
                                        <Icons.Maximize className="w-5 h-5 group-hover/btn:scale-110 " />
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="flex items-center justify-center">
                            <button
                                initial={{ scale: 0.8, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                onClick={(e) => { e.stopPropagation(); togglePlay(e); }}
                                className="w-16 h-16 rounded-full liquid-glass-control flex items-center justify-center text-black shadow-2xl pointer-events-auto"
                            >
                                {isPlaying ? <Icons.Pause className="w-8 h-8 fill-white" /> : <Icons.Play className="w-8 h-8 fill-white ml-1" />}
                            </button>
                        </div>

                        <div className="space-y-2 pointer-events-auto" onClick={e => e.stopPropagation()}>
                            <div className="flex justify-between text-[10px] font-black text-white/70 uppercase tracking-widest px-1">
                                <span>{formatTime(currentTime)}</span>
                                <span>{formatTime(duration)}</span>
                            </div>
                            <div
                                ref={seekRef}
                                className="w-full h-1.5 bg-white/10 backdrop-blur-sm rounded-full cursor-pointer relative group/seek shadow-md border border-white/5"
                                onMouseDown={handleMouseDown}
                                onTouchStart={handleMouseDown}
                            >
                                <div className="absolute inset-x-0 -inset-y-4 group-hover/seek:bg-white/5 rounded-full" />
                                <div
                                    className="absolute inset-y-0 left-0 bg-gradient-to-r from-[var(--gold-primary)] to-[#ffea70] rounded-full"
                                    style={{ width: `${progress}%` }}
                                    transition={{ type: 'spring', bounce: 0, duration: 0.1 }}
                                />
                                <div
                                    className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-white rounded-full scale-0 group-hover/seek:scale-100 hidden sm:block"
                                    style={{ left: `${progress}%`, marginLeft: '-6px' }}
                                />
                            </div>
                        </div>
                    </div>
                )}
            </>
        </div >
    );
});

// Notification item component for Alerts tab
const NotificationItem = memo(({ note, onViewProfile, onOpenPost, onOpenChat, onAcceptRequest, onRejectRequest, t, lang, isSelected, selectionMode = false, onToggleSelect }) => {
    const handleClick = () => {
        if (selectionMode && onToggleSelect && note._id) {
            onToggleSelect(note._id);
            return;
        }
        if (note.type === 'message') onOpenChat(note.sender);
        else if (note.type === 'follow_request') onViewProfile(note.sender);
        else if (note.type === 'security_alert') onOpenPost(note.post || note.postId);
        else if (note.post || note.postId) onOpenPost(note.post || note.postId);
        else onViewProfile(note.sender);
    };

    const isFounderSender = note?.sender?.role === 'Founder' || note?.fromRole === 'Founder';

    const getTypeConfig = () => {
        switch(note.type) {
            case 'like': return { color: 'bg-red-600', accentBar: 'bg-red-600', icon: Icons.Heart, textClass: 'text-red-400' };
            case 'dislike': return { color: 'bg-orange-500', accentBar: 'bg-orange-500', icon: Icons.ThumbsDown, textClass: 'text-orange-400' };
            case 'repost': return { color: 'bg-emerald-600', accentBar: 'bg-emerald-500', icon: Icons.Repost, textClass: 'text-emerald-400' };
            case 'reaction':
            case 'comment_reaction': return { color: 'bg-red-600', accentBar: 'bg-red-600', icon: Icons.Sparkles, textClass: 'text-red-400' };
            case 'comment':
            case 'reply': return { color: 'bg-blue-500', accentBar: 'bg-blue-500', icon: Icons.MessageSquare, textClass: 'text-blue-400' };
            case 'comment_like': return { color: 'bg-red-600', accentBar: 'bg-red-600', icon: Icons.Heart, textClass: 'text-red-400' };
            case 'comment_pin': return { color: 'bg-red-600', accentBar: 'bg-red-600', icon: Icons.Sparkles, textClass: 'text-red-400' };
            case 'message': return { color: 'bg-emerald-600', accentBar: 'bg-emerald-500', icon: Icons.Mail, textClass: 'text-emerald-400' };
            case 'follow':
            case 'follow_accepted': return { color: 'bg-white text-black', accentBar: 'bg-white', icon: Icons.UserPlus, textClass: 'text-white/90' };
            case 'follow_request': return { color: 'bg-purple-500', accentBar: 'bg-purple-500', icon: Icons.Shield, textClass: 'text-purple-400' };
            case 'security_alert': return { color: 'bg-orange-500', accentBar: 'bg-orange-500', icon: Icons.ShieldCheck, textClass: 'text-orange-400' };
            case 'mention': return { color: 'bg-cyan-500', accentBar: 'bg-cyan-500', icon: Icons.AtSign, textClass: 'text-cyan-400' };
            default: return { color: 'bg-neutral-600', accentBar: 'bg-neutral-500', icon: Icons.Bell, textClass: 'text-white/70' };
        }
    };
    
    const config = getTypeConfig();
    const isLightBadge = note.type === 'follow' || note.type === 'follow_accepted';

    return (
        <div
            className={`relative flex items-start gap-3 p-3.5 sm:p-4 rounded-2xl cursor-pointer border transition-colors duration-150 mb-2.5 group overflow-hidden ${
                isSelected
                    ? 'bg-red-600/[0.08] border-red-600/55'
                    : note.read 
                        ? 'bg-[#09090b] border-white/[0.06] sm:hover:bg-white/[0.03] sm:hover:border-white/[0.14]' 
                        : 'bg-white/[0.03] border-white/[0.14] sm:hover:border-white/[0.24]'
            }`}
            onClick={handleClick}
        >
            {!note.read && !isSelected && (
                <div className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full ${config.accentBar}`} />
            )}

            <div className="relative shrink-0 mt-0.5">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full overflow-hidden border border-white/10 relative">
                    <ProfileAvatar user={{ username: note.fromUsername, profilePic: note.fromProfilePic }} />
                </div>
                <div className={`absolute -bottom-0.5 -right-0.5 ${config.color} rounded-full p-1 border-2 border-black z-10`}>
                    <config.icon className={`w-2.5 h-2.5 ${isLightBadge ? 'text-black' : 'text-white'} fill-current`} />
                </div>
            </div>

            <div className="flex-1 min-w-0 text-left relative z-10">
                <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-white tracking-tight text-[13.5px] sm:text-[14px] truncate">
                        {(note.fromUsername && note.fromUsername !== 'Unknown' && note.fromUsername !== 'Someone') ? note.fromUsername : 'Agent'}
                    </span>
                    <VerifiedBadge isFounder={isFounderSender} isUser={!isFounderSender} className="w-3.5 h-3.5 shrink-0" user={note.sender} />
                    {getActiveStreak(note?.sender) > 0 && (
                        <span className="text-red-500 font-bold text-[11px] shrink-0 flex items-center"><Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" />{getActiveStreak(note?.sender)}</span>
                    )}
                    {!note.read && (
                        <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                    )}
                </div>

                <div className={`text-[12px] mt-0.5 font-semibold leading-snug ${config.textClass}`}>
                    {note.type === 'follow' ? t('NOTIF_FOLLOW', 'Started following you') :
                        note.type === 'follow_accepted' ? t('NOTIF_FOLLOW_ACCEPTED', 'Accepted your follow request') :
                        note.type === 'like' ? t('NOTIF_LIKE', 'Liked your post') :
                        note.type === 'dislike' ? t('NOTIF_DISLIKE', 'Disliked your post') :
                        note.type === 'repost' ? t('NOTIF_REPOST', 'Reposted your post') :
                        note.type === 'reaction' ? t('NOTIF_REACTION', 'Reacted to your post') :
                        note.type === 'comment' ? t('NOTIF_COMMENT', 'Commented on your post') :
                        note.type === 'reply' ? t('NOTIF_REPLY', 'Replied to your comment') :
                        note.type === 'comment_like' ? t('NOTIF_COMMENT_LIKE', 'Liked your comment') :
                        note.type === 'comment_reaction' ? t('NOTIF_COMMENT_REACTION', 'Reacted to your comment') :
                        note.type === 'comment_pin' ? t('NOTIF_COMMENT_PIN', 'Pinned your comment') :
                        note.type === 'message' ? t('NOTIF_MESSAGE', 'Sent you a message') :
                        note.type === 'mention' ? t('NOTIF_MENTION', 'Mentioned you') :
                        note.type === 'security_alert' ? 'SECURITY ANOMALY DETECTED' :
                        note.type === 'follow_request' ? t('NOTIF_REQUEST', 'Wants to follow you') : ''}
                </div>

                {note.text && (
                    <div className="text-[12.5px] text-white/75 mt-1.5 px-2.5 py-2 bg-black/50 border border-white/[0.06] rounded-xl font-normal max-w-full line-clamp-2 leading-relaxed">
                        {note.text}
                    </div>
                )}

                <div className="flex items-center gap-3 mt-1.5">
                    <CyberDate date={note.createdAt} t={t} lang={lang} />
                </div>

                {note.type === 'follow_request' && (
                    <div className="flex gap-2 mt-2.5" onClick={e => e.stopPropagation()}>
                        <button type="button" onClick={() => onAcceptRequest(note.sender?._id || note.from, note._id)} className="flex-1 py-2 bg-white text-black text-[12px] font-bold rounded-xl hover:bg-white/90 active:scale-[0.98] transition-all cursor-pointer">{t('ACCEPT')}</button>
                        <button type="button" onClick={() => onRejectRequest(note.sender?._id || note.from, note._id)} className="flex-1 py-2 bg-white/[0.08] border border-white/10 text-white text-[12px] font-bold rounded-xl hover:bg-white/[0.14] active:scale-[0.98] transition-all cursor-pointer">{t('REJECT')}</button>
                    </div>
                )}
            </div>

            {note.postImage && (
                <div className="w-12 h-12 rounded-xl border border-white/10 overflow-hidden shrink-0 self-center">
                    <img 
                        src={resolveMediaUrl(note.postImage)} 
                        className="w-full h-full object-cover" 
                        onError={(e) => { e.target.style.display = 'none'; }} 
                        alt=""
                    />
                </div>
            )}

            <button
                type="button"
                aria-label={isSelected ? t('DESELECT_ALL', 'Deselect') : t('SELECT_ALL', 'Select')}
                aria-pressed={isSelected}
                className="w-9 h-9 -mr-1.5 shrink-0 self-center rounded-full flex items-center justify-center cursor-pointer touch-manipulation bg-transparent border-none outline-none"
                onClick={(e) => {
                    e.stopPropagation();
                    if (onToggleSelect && note._id) onToggleSelect(note._id);
                }}
            >
                <span
                    className={`w-[22px] h-[22px] rounded-full border-2 flex items-center justify-center transition-colors duration-150 ${
                        isSelected
                            ? 'bg-red-600 border-red-600 text-white'
                            : 'border-white/25 bg-black/30 sm:hover:border-white/55'
                    }`}
                >
                    {isSelected && <Icons.Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
                </span>
            </button>
        </div>
    );
});

const StoriesBar = ({ stories, user, onAddStory, onViewStory, imgKey }) => {
    const { t } = useTranslation(user);
    const cardBgs = [
        'from-[#261114] via-[#171217] to-[#0b0d12]',
        'from-[#111c26] via-[#11161f] to-[#0b0d12]',
        'from-[#22190f] via-[#161412] to-[#0b0d12]',
        'from-[#122019] via-[#101715] to-[#0b0d12]',
        'from-[#1b1626] via-[#13121c] to-[#0b0d12]',
    ];
    return (
        <div className="storyline-strip flex gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar py-3 px-4 border-b border-[var(--app-border)] bg-transparent">

            {/* CURRENT USER — Add Storyline Card */}
            <button
                type="button"
                onClick={onAddStory}
                className="storyline-card relative flex flex-col justify-between shrink-0 w-[82px] h-[112px] sm:w-[92px] sm:h-[124px] rounded-[14px] overflow-hidden border border-dashed border-[var(--app-border)] hover:border-red-600/60 bg-[var(--app-hover)] p-2 text-left transition-colors cursor-pointer group touch-manipulation"
            >
                <div className="w-9 h-9 rounded-full overflow-hidden border border-[var(--app-border)] bg-[#14171d] shrink-0">
                    <ProfileAvatar user={user} className="object-cover w-full h-full" key={imgKey} cacheKey={imgKey} />
                </div>
                <div className="flex flex-col gap-1.5 min-w-0">
                    <div className="w-6 h-6 rounded-[8px] bg-red-600 flex items-center justify-center text-white shrink-0">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                            <line x1="12" y1="5" x2="12" y2="19"></line>
                            <line x1="5" y1="12" x2="19" y2="12"></line>
                        </svg>
                    </div>
                    <span className="text-[10.5px] font-semibold text-[var(--app-text)] leading-tight line-clamp-2">
                        {t('ADD_STORYLINE', t('YOUR_STORY') || 'Add Storyline')}
                    </span>
                </div>
            </button>

            {/* OTHER USERS' STORYLINE CARDS */}
            {stories && stories.map((s, i) => {
                const isYT = isYouTubeUrl(s.videoUrl);
                const isNativeVideo = (!isYT) && ((s.videoUrl && s.videoUrl.match(/\.(mp4|mov|webm|avi|m4v)$/i)) || (s.image && s.image.match(/\.(mp4|mov|webm|avi|m4v)$/i)));
                const authorName = s.author?.username || 'Agent';
                const hasStoryMedia = postHasMedia(s);
                const storyMediaUrl = hasStoryMedia ? (s.thumbnailUrl || s.image || s.videoUrl) : null;
                const gradClass = cardBgs[i % cardBgs.length];

                return (
                    <button
                        type="button"
                        key={s._id || i}
                        onClick={() => onViewStory(s)}
                        className="storyline-card relative flex flex-col justify-between shrink-0 w-[82px] h-[112px] sm:w-[92px] sm:h-[124px] rounded-[14px] overflow-hidden border border-red-600/45 sm:hover:border-red-500 bg-[#0d1015] text-left transition-colors cursor-pointer group touch-manipulation"
                    >
                        {/* Media or dark editorial backdrop */}
                        <div className={`absolute inset-0 bg-gradient-to-br ${gradClass} z-0`} />
                        {hasStoryMedia && storyMediaUrl && (
                            <img
                                src={resolveMediaUrl(storyMediaUrl, null, false, true)}
                                className="absolute inset-0 w-full h-full object-cover object-center z-[1] transition-transform duration-300 sm:group-hover:scale-105"
                                alt=""
                                onError={(e) => { e.target.style.display = 'none'; }}
                            />
                        )}
                        {/* Crisp bottom dark scrim for legibility */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/45 z-[2]" />
                        {/* Top red hairline accent */}
                        <div className="absolute inset-x-0 top-0 h-[2px] bg-red-600 z-[3]" />

                        {/* Top row: mini avatar + video pill */}
                        <div className="relative z-[4] flex items-center justify-between p-1.5">
                            <div className="w-6 h-6 rounded-full overflow-hidden border border-white/25 bg-[#14171d] shrink-0">
                                <ProfileAvatar user={s.author} className="w-full h-full object-cover" />
                            </div>
                            {(isNativeVideo || isYT) && (
                                <div className="w-5 h-5 rounded-[6px] bg-black/75 border border-white/15 flex items-center justify-center text-white shrink-0">
                                    <Icons.Play className="w-2.5 h-2.5 fill-white pl-[1px]" />
                                </div>
                            )}
                        </div>

                        {/* Bottom caption + handle */}
                        <div className="relative z-[4] px-2 pb-2 min-w-0">
                            {!hasStoryMedia && s.desc && (
                                <p className="text-[10px] font-medium text-white/85 leading-tight line-clamp-2 mb-1 break-words">
                                    {getPostTextPreview(s.desc, 28)}
                                </p>
                            )}
                            <span className="block text-[10.5px] font-bold text-white truncate leading-tight">
                                {authorName}
                            </span>
                        </div>
                    </button>
                );
            })}
        </div>
    );
};


const AudioPlayer = memo(({ audioUrl, trackName }) => {
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const audioRef = useRef(null);

    const togglePlay = () => {
        if (audioRef.current) {
            if (isPlaying) {
                audioRef.current.pause();
            } else {
                audioRef.current.play();
            }
            setIsPlaying(!isPlaying);
        }
    };

    const handleTimeUpdate = () => {
        if (audioRef.current) {
            setCurrentTime(audioRef.current.currentTime);
        }
    };

    const handleLoadedMetadata = () => {
        if (audioRef.current) {
            setDuration(audioRef.current.duration);
        }
    };

    const handleSeek = (e) => {
        const time = parseFloat(e.target.value);
        if (audioRef.current) {
            audioRef.current.currentTime = time;
            setCurrentTime(time);
        }
    };

    const formatTime = (seconds) => {
        if (isNaN(seconds)) return '0:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

    return (
        <div className="w-full p-4 sm:p-6 bg-gradient-to-br from-[#121212] to-[#181818] rounded-2xl border border-white/10 shadow-xl flex flex-col gap-4">
            <audio 
                ref={audioRef}
                src={audioUrl} 
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onEnded={() => setIsPlaying(false)}
            />
            
            <div className="flex items-center gap-4">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-gradient-to-br from-[#1DB954] to-[#1ed760] flex items-center justify-center shrink-0 shadow-lg">
                    <Icons.Music className="w-8 h-8 sm:w-10 sm:h-10 text-black" />
                </div>
                <div className="flex-1 min-w-0">
                    <div className="text-white font-bold text-sm sm:text-base truncate">{trackName}</div>
                    <div className="text-white/50 text-xs sm:text-sm mt-1">Audio</div>
                </div>
                <button 
                    onClick={togglePlay}
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#1DB954] flex items-center justify-center text-black hover:scale-105 active:scale-95 transition-all duration-300 shadow-lg shadow-[#1DB954]/40"
                >
                    {isPlaying ? (
                        <Icons.Pause className="w-6 h-6 sm:w-7 sm:h-7 fill-current" />
                    ) : (
                        <Icons.Play className="w-6 h-6 sm:w-7 sm:h-7 fill-current ml-1" />
                    )}
                </button>
            </div>

            <div className="flex flex-col gap-2">
                <div className="relative w-full h-1.5 sm:h-2 bg-white/20 rounded-full cursor-pointer group">
                    <div 
                        className="absolute top-0 left-0 h-full bg-[#1DB954] rounded-full transition-all duration-100"
                        style={{ width: `${progressPercent}%` }}
                    />
                    <input 
                        type="range"
                        min="0"
                        max={duration || 100}
                        value={currentTime}
                        onChange={handleSeek}
                        className="absolute top-0 left-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <div 
                        className="absolute top-1/2 -translate-y-1/2 w-3 h-3 sm:w-3.5 sm:h-3.5 bg-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                        style={{ left: `calc(${progressPercent}% - 6px)` }}
                    />
                </div>
                <div className="flex justify-between text-[10px] sm:text-xs text-white/50 font-bold">
                    <span>{formatTime(currentTime)}</span>
                    <span>{formatTime(duration)}</span>
                </div>
            </div>
        </div>
    );
});

const PostCommentInput = forwardRef(({ post, user, t, onComment }, ref) => {
    const [commentText, setCommentText] = useState('');
    const [commentAudio, setCommentAudio] = useState(null);
    const [isRecordingComment, setIsRecordingComment] = useState(false);
    
    const commentRecorderRef = useRef(null);
    const commentStreamRef = useRef(null);
    const discardRef = useRef(false);

    useImperativeHandle(ref, () => ({
        addMention: (username) => {
            setCommentText(prev => prev ? prev + ' @' + username + ' ' : '@' + username + ' ');
        }
    }));

    const stopRecording = (shouldDiscard = false) => {
        discardRef.current = shouldDiscard;
        if (commentRecorderRef.current && commentRecorderRef.current.state === 'recording') {
            commentRecorderRef.current.stop();
        } else {
            releaseMicStream(commentStreamRef.current);
            commentStreamRef.current = null;
            if (shouldDiscard) {
                setCommentAudio(null);
            }
            setIsRecordingComment(false);
        }
    };

    const startCommentRecording = async () => {
        let stream = null;
        try {
            discardRef.current = false;
            stream = await requestMicStream();
            commentStreamRef.current = stream;
            const { recorder, mimeType } = createSafeMediaRecorder(stream);
            commentRecorderRef.current = recorder;
            const chunks = [];
            recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
            recorder.onstop = () => {
                releaseMicStream(stream);
                if (commentStreamRef.current === stream) commentStreamRef.current = null;
                if (discardRef.current || chunks.length === 0) {
                    setCommentAudio(null);
                } else {
                    const blob = createAudioBlob(chunks, recorder, mimeType);
                    setCommentAudio(blob);
                }
                setIsRecordingComment(false);
            };
            recorder.start(250);
            setIsRecordingComment(true);
            setTimeout(() => { if (commentRecorderRef.current?.state === 'recording') { stopRecording(); } }, 60000);
        } catch (e) {
            releaseMicStream(stream);
            if (commentStreamRef.current === stream) commentStreamRef.current = null;
            setIsRecordingComment(false);
            showMicError(e, t);
        }
    };

    const toggleCommentRecording = () => {
        if (isRecordingComment) {
            stopRecording();
        } else {
            startCommentRecording();
        }
    };

    return (
        <div className="w-full">
            {isRecordingComment ? (
                <div className="bg-red-500/10 border border-red-500/30 rounded-[22px] px-4 py-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-red-500 text-[13.5px] font-semibold animate-pulse">
                        <Icons.Mic className="w-4 h-4" />
                        <span>{t('RECORDING', 'Recording...')}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                        <button type="button" onClick={() => stopRecording(true)} className="p-1.5 text-[var(--app-secondary)] hover:text-red-500 rounded-full transition-colors cursor-pointer"><Icons.Trash2 className="w-4 h-4" /></button>
                        <button type="button" onClick={() => stopRecording(false)} className="px-3.5 py-1 bg-red-500 text-white font-semibold text-[12.5px] rounded-full active:scale-95 transition-all cursor-pointer">{t('STOP', 'Stop')}</button>
                    </div>
                </div>
            ) : commentAudio ? (
                <div className="bg-[var(--app-hover)] border border-[var(--app-border)] rounded-[22px] px-4 py-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[var(--app-text)] text-[13.5px] font-semibold">
                        <Icons.Play className="w-4 h-4 fill-current" />
                        <span>{t('VOICE_NOTE_READY', 'Voice note ready')}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                        <button type="button" onClick={() => setCommentAudio(null)} className="p-1.5 text-[var(--app-secondary)] hover:text-red-500 rounded-full transition-colors cursor-pointer"><Icons.Trash2 className="w-4 h-4" /></button>
                        <button
                            type="button"
                            onClick={() => {
                                const fd = new FormData();
                                fd.append('file', commentAudio, getAudioFilename(commentAudio));
                                if (commentText.trim()) fd.append('text', commentText.trim());
                                onComment(post._id, fd);
                                setCommentAudio(null);
                                setCommentText('');
                            }}
                            className="px-3.5 py-1 bg-[var(--app-text)] text-[var(--app-bg)] font-semibold text-[12.5px] rounded-full active:scale-95 transition-all inline-flex items-center gap-1 cursor-pointer"
                        >
                            <span>{t('SEND', 'Send')}</span>
                            <Icons.ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                    </div>
                </div>
            ) : (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (commentText.trim()) {
                            onComment(post._id, commentText.trim());
                            setCommentText('');
                            const ta = e.currentTarget.querySelector('textarea');
                            if (ta) ta.style.height = 'auto';
                        }
                    }}
                    className="flex items-end gap-2 bg-[var(--app-hover)] border border-[var(--app-border)] rounded-[24px] px-3 py-1.5 focus-within:border-[var(--app-text)]/35 transition-colors touch-manipulation"
                >
                    <div className="w-7 h-7 mb-0.5 shrink-0 rounded-full overflow-hidden border border-[var(--app-border)]">
                        <ProfileAvatar user={user} />
                    </div>
                    <textarea
                        value={commentText}
                        onChange={(e) => {
                            setCommentText(e.target.value);
                            e.target.style.height = 'auto';
                            e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                        }}
                        placeholder={t('WRITE_COMMENT', 'Reply to thread...')}
                        rows="1"
                        className="flex-1 bg-transparent py-1.5 px-1 text-[16px] sm:text-[15px] text-[var(--app-text)] outline-none placeholder:text-[var(--app-secondary)] resize-none min-h-[36px] max-h-[120px] custom-scrollbar leading-snug"
                    />
                    <button
                        type="button"
                        onClick={toggleCommentRecording}
                        className="p-1.5 mb-0.5 text-[var(--app-secondary)] hover:text-[var(--app-text)] rounded-full transition-colors active:scale-95 shrink-0 cursor-pointer"
                        aria-label={t('VOICE_REPLY', 'Voice reply')}
                    >
                        <Icons.Mic className="w-[18px] h-[18px]" />
                    </button>
                    <button
                        type="submit"
                        disabled={!commentText.trim()}
                        aria-label={t('SEND', 'Send')}
                        className="w-8 h-8 mb-0.5 rounded-full bg-[var(--app-text)] text-[var(--app-bg)] flex items-center justify-center disabled:opacity-25 hover:opacity-90 transition-all active:scale-90 shrink-0 cursor-pointer"
                    >
                        <Icons.ArrowUp className="w-4 h-4 stroke-[2.5]" />
                    </button>
                </form>
            )}
        </div>
    );
});

const PostCard = memo(({ post, user, allUsers, onLike, onDislike, onRepost = null, onSave = null, onReact = null, onComment, onDelete, onViewProfile, onOpenDetail, onOpenChat, onEditComment, onDeleteComment, onLikeComment = null, onReactComment = null, onPinComment = null, onEditPost, onShare, onHashtagClick, loadingActions, reposter = null, forcePause = false, onMediaClick = null, isReadOnly = false, isDeleting = false, cacheKey = null, compact = false, onOpenSubscription = null, openCommentsInModal = false, onOpenComments = null }) => {
    const { t, lang } = useTranslation(user);
    const commentInputRef = useRef(null);
    const [imgError, setImgError] = useState(false); // Handle broken images
    const [imgRetryCount, setImgRetryCount] = useState(0);
    const [imgRetryKey, setImgRetryKey] = useState(Date.now());
    const [revealed, setRevealed] = useState(false);
    const [tweetLikePop, setTweetLikePop] = useState(0);
    const [tweetDislikePop, setTweetDislikePop] = useState(0);
    const [tweetRepostPop, setTweetRepostPop] = useState(0);
    const [tweetCommentPop, setTweetCommentPop] = useState(0);

    useEffect(() => {
        if (imgError && imgRetryCount < 8) {
            const t = setTimeout(() => {
                setImgRetryKey(Date.now());
                setImgError(false);
                setImgRetryCount(c => c + 1);
            }, 4000);
            return () => clearTimeout(t);
        }
    }, [imgError, imgRetryCount]);

    const isCurrentUserFounder = user?.role === 'Founder';

    const authorId = post.author?._id || post.author;
    const baseAuthor = (post.author && typeof post.author === 'object' && post.author.username)
        ? post.author
        : (allUsers?.find(u => isSameId(u._id, authorId)) || { username: 'Unknown', _id: authorId });

    const author = isSameId(authorId, user?._id)
        ? { ...baseAuthor, ...user }
        : ((allUsers?.find(u => isSameId(u._id, authorId))) ? { ...baseAuthor, ...(allUsers.find(u => isSameId(u._id, authorId))) } : baseAuthor);

    // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> ROBUST REPOSTER RESOLUTION
    let resolvedReposter = reposter;
    if (!resolvedReposter && post.isRepost && post.repostedBy) {
        const rId = post.repostedBy?._id || post.repostedBy;
        resolvedReposter = allUsers?.find(u => isSameId(u._id, rId));
        if (!resolvedReposter && typeof post.repostedBy === 'object' && post.repostedBy.username) {
            resolvedReposter = post.repostedBy;
        }
        if (!resolvedReposter) resolvedReposter = { username: 'Agent', _id: rId };
    }

    const isFounder = author?.role === 'Founder';
    const isOwner = isSameId(author?._id || author, user?._id);
    const hasEnoughEquity = user ? (user.sharesBalance || 0) >= 0.01 : false;
    const isNSFW = post.is18Plus;
    const shouldBlur = isNSFW && Boolean(user?.settings?.blur18Plus) && !revealed;
    const canDelete = isOwner || isCurrentUserFounder;

    const handleRevealClick = (e) => {
        e.stopPropagation();
        setRevealed(true);
    };
    const cardSpacingClass = compact ? 'px-3 py-2.5 sm:px-4 sm:py-3' : 'px-4 py-3.5 sm:px-5 sm:py-4';
    const headerGapClass = 'gap-3';
    const nameClass = 'font-semibold text-[15px] text-[var(--app-text)] hover:underline cursor-pointer truncate shrink min-w-0 tracking-[-0.01em]';
    const handleClass = 'text-[13px] text-[var(--app-secondary)] truncate shrink';
    const bodyTextClass = 'text-[15px] text-[var(--app-text)] leading-[1.45] font-normal whitespace-pre-wrap break-words pr-1';

    const [translatedText, setTranslatedText] = useState(null);
    const [isTranslating, setIsTranslating] = useState(false);

    const handleTranslate = async (e) => {
        e.stopPropagation();
        if (isTranslating) return;
        if (translatedText) { setTranslatedText(null); return; }
        setIsTranslating(true);
        try {
            const res = await axios.get(`/posts/${post._id}/translate?lang=${lang}`);
            setTranslatedText(res.data.translatedText);

        } catch (e) { console.error("Neural link error:", e); }
        finally { setIsTranslating(false); }
    };

    const [showComments, setShowComments] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [cardReactAnchorEl, setCardReactAnchorEl] = useState(null);

    const handleCardClick = (e) => {
        const selection = window.getSelection();
        if (selection && selection.toString().length > 0) return;
        if (onOpenDetail) onOpenDetail(post);
    };

    return (
    <div
      onClick={handleCardClick}
      initial={{ opacity: 0, y: 15 }}
      animate={{ 
        opacity: isDeleting ? 0 : 1, 
        y: isDeleting ? 50 : 0, 
        scale: isDeleting ? 0.8 : 1, 
        filter: isDeleting ? 'blur(10px)' : 'none'
      }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.3, ease: 'easeInOut' }}
      className={`post-card-root group relative w-full max-w-full border-b border-[var(--app-border)] transition-colors cursor-pointer select-text ${cardSpacingClass}`}
    >
            {/* UPLOADING OVERLAY */}
            {post.isUploading && (
                <div className="absolute inset-0 z-50 bg-[var(--app-bg,#000000)]/85 backdrop-blur-md flex flex-col items-center justify-center animate-fade-in pointer-events-none border border-[var(--app-border)] rounded-2xl">
                    <div className="w-12 h-12 text-[#1D9BF0] mb-3">
                        <Icons.Loader />
                    </div>
                    <div className="text-[var(--app-text,#ffffff)] font-bold text-sm">
                        {t('TRANSMITTING_PERCENT', { percent: post.uploadProgress || 0 })}
                    </div>
                </div>
            )}

            {/* CARD CONTENT */}
            <div className="relative z-10 flex flex-col w-full max-w-full">
                {resolvedReposter && (
                    <div className="flex items-center gap-2 mb-1.5 pl-11 sm:pl-12 text-[var(--app-secondary)] text-[12px] font-bold">
                        <Icons.Repost className="w-3.5 h-3.5 text-[#00BA7C]" />
                        <span>
                            {(resolvedReposter?.username || 'Agent') === user?.username ? t('YOU_REPOSTED', 'You Reposted') : `${resolvedReposter?.username || 'Agent'} ${t('REPOSTED', 'reposted')}`}
                        </span>
                    </div>
                )}
                <div className={`flex ${headerGapClass} w-full max-w-full`}>
                    {/* LEFT COL: AVATAR + THREAD CONNECTOR */}
                    <div className="shrink-0 flex flex-col items-center pt-0.5">
                        <div className="w-9 h-9 sm:w-10 sm:h-10 relative cursor-pointer rounded-full overflow-hidden bg-[#14171d] shrink-0 border border-[var(--app-border)] hover:border-red-600/45 transition-colors" onClick={(e) => { e.stopPropagation(); onViewProfile(author); }}>
                            <ProfileAvatar user={author} className="object-cover w-full h-full" cacheKey={cacheKey} />
                        </div>
                        {!isReadOnly && (post.comments?.length || 0) > 0 && (
                            <div className="w-[1.5px] flex-1 min-h-[14px] bg-gradient-to-b from-red-600/45 via-[var(--app-border)] to-transparent rounded-full mt-2" />
                        )}
                    </div>

                    {/* RIGHT COL: CONTENT */}
                    <div className="flex-1 flex flex-col min-w-0 w-full max-w-full">
                        {/* Threads-style Single-Line Header Row */}
                        <div className="flex items-center justify-between gap-2 mb-0.5 min-w-0 w-full">
                            <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-hidden">
                                <span className={nameClass} onClick={(e) => { e.stopPropagation(); onViewProfile(author); }}>{author?.username}</span>
                                <VerifiedBadge isFounder={isFounder} isUser={!isFounder && (author?.settings?.showBadge !== false)} className="w-[15px] h-[15px] shrink-0 flex-shrink-0" user={author} hideFootball={true} />
                                {getActiveStreak(author) > 0 && <span className="text-orange-500 font-bold text-[11px] shrink-0 flex items-center gap-0.5"><Icons.Streak className="w-[1.15em] h-[1.15em]" />{getActiveStreak(author)}</span>}
                                {author?.profileDescriptor && PROFILE_DESCRIPTOR_MAP[author.profileDescriptor] && (
                                    <div className={`hidden xs:inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider shrink-0 ${getDescriptorAccentClass(author.profileDescriptor, author?.role).replace(/rounded-none/g, "")}`}>
                                        {React.createElement(PROFILE_DESCRIPTOR_MAP[author.profileDescriptor].Icon, { className: "w-2.5 h-2.5 shrink-0" })}
                                        <span className="text-[9px] font-bold">{t(`DESC_${author.profileDescriptor.toUpperCase()}`, PROFILE_DESCRIPTOR_MAP[author.profileDescriptor].label)}</span>
                                    </div>
                                )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                                <div className="text-[13px] text-[var(--app-secondary)] whitespace-nowrap">
                                    <CyberDate date={post.createdAt} t={t} lang={lang} />
                                </div>
                                {!isReadOnly && <DropdownMenu post={post} user={user} onShare={onShare} onEdit={onEditPost} onDelete={onDelete} onSave={onSave} t={t} />}
                            </div>
                        </div>

                        <div className="mt-0.5 space-y-2.5">
                            {post.desc && (
                                <div className="space-y-2">
                                    {shouldBlur ? (
                                        <div className="flex items-center gap-2.5 p-3.5 bg-red-500/10 border border-red-500/20 rounded-2xl cursor-pointer" onClick={(e) => { e.stopPropagation(); handleRevealClick(e); }}>
                                            <Icons.Lock className="w-4 h-4 text-red-500 shrink-0" />
                                            <div className="text-left">
                                                <span className="text-xs font-bold text-red-500 uppercase tracking-wider block">{t('NSFW_CONTENT_LOCKED')}</span>
                                                <span className="text-[10px] text-gray-500 font-medium uppercase tracking-wider block mt-0.5">{t('REVEAL_CONTENT')}</span>
                                            </div>
                                        </div>
                                    ) : (
                                        <>
                                            <p className={bodyTextClass}>
                                                {parseText(translatedText || post.desc, (tag) => !isReadOnly && onHashtagClick?.(tag), (username) => {
                                                    if (isReadOnly) return;
                                                    const u = allUsers?.find(u => String(u.username).toLowerCase() === String(username).toLowerCase());
                                                    if (u && onViewProfile) onViewProfile(u);
                                                })}
                                            </p>
                                            {!isReadOnly && (() => {
                                                const rawTags = (post.desc || '').match(/#[\p{L}\p{N}_]+/gu) || [];
                                                const uniqueMap = new Map();
                                                rawTags.forEach((raw) => {
                                                    const k = raw.toLowerCase();
                                                    if (!uniqueMap.has(k)) uniqueMap.set(k, raw);
                                                });
                                                const uniqueTags = Array.from(uniqueMap.values()).slice(0, 5);
                                                if (uniqueTags.length === 0) return null;
                                                return (
                                                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                                        {uniqueTags.map((tag) => (
                                                            <button
                                                                key={tag.toLowerCase()}
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onHashtagClick?.(tag);
                                                                }}
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-red-600/10 border border-red-600/25 text-red-500 text-[11.5px] font-semibold sm:hover:bg-red-600/20 transition-colors cursor-pointer"
                                                            >
                                                                <span>{tag}</span>
                                                            </button>
                                                        ))}
                                                    </div>
                                                );
                                            })()}
                                            {!isReadOnly && (
                                                <div className="flex flex-wrap items-center gap-4 mt-1 pb-1">
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleTranslate(e); }}
                                                        disabled={isTranslating}
                                                        className="text-[11px] font-bold text-[var(--app-secondary)] hover:text-[#1D9BF0] hover:underline flex items-center gap-1.5 transition-colors"
                                                    >
                                                        <Icons.Translate className={`w-3.5 h-3.5 ${isTranslating ? 'animate-spin' : ''}`} />
                                                        {isTranslating ? t('DECRYPTING', 'Translating...') : (translatedText ? t('SHOW_ORIGINAL', 'Show original') : t('SEE_TRANSLATION', 'Translate'))}
                                                    </button>
                                                    {localStorage.getItem('neuralNarrator') === 'true' && (
                                                        <div onClick={(e) => e.stopPropagation()}>
                                                            <NeuralNarratorButton text={translatedText || post.desc} />
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}

                            {/* MEDIA OR TWITTER LINK PREVIEW CARD */}
                            {postHasMedia(post) ? (
                                <div className="rounded-xl border border-[var(--app-border)] overflow-hidden bg-[var(--app-bg,#000000)] relative shadow-none mt-2">
                                    <div className={shouldBlur ? 'blur-2xl pointer-events-none select-none transition-all duration-300' : 'transition-all duration-300'}>
                                        {isPostMediaPath(post.audioUrl) ? (
                                            <AudioPlayer audioUrl={resolveMediaUrl(post.audioUrl)} trackName={post.desc ? post.desc.split('\n')[0] : 'Audio Track'} />
                                        ) : (post.videoUrl || (post.image && post.image.match(/\.(mp4|mov|webm)$/i))) ? (
                                            <NeuralVideoPlayer src={resolveMediaUrl(post.videoUrl || post.image)} poster={resolveMediaUrl(post.thumbnailUrl || post.videoUrl || post.image, null, false, true)} className="w-full h-auto max-h-[62vh] object-contain" onExpand={() => onMediaClick ? onMediaClick(post) : onOpenDetail(post)} forcePause={forcePause || shouldBlur} />
                                        ) : post.image && (
                                            imgError ? (
                                                <div 
                                                    className="w-full h-40 flex flex-col items-center justify-center bg-[var(--app-hover)] text-[var(--app-secondary)] gap-2 cursor-pointer hover:brightness-110 transition-all duration-300 rounded-2xl"
                                                    onClick={(e) => { e.stopPropagation(); setImgError(false); setImgRetryKey(Date.now()); }}
                                                >
                                                    {imgRetryCount < 8 ? (
                                                        <>
                                                            <div className="w-8 h-8 border-2 border-[#1D9BF0]/50 border-t-[#1D9BF0] rounded-full animate-spin"></div>
                                                            <span className="text-[11px] font-bold text-[#1D9BF0]">Loading media... ({imgRetryCount}/8)</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Icons.Image className="w-8 h-8 opacity-60" />
                                                            <span className="text-[11px] font-bold opacity-80">Tap to retry</span>
                                                        </>
                                                    )}
                                                </div>
                                            ) : (
                                                <img
                                                    src={`${resolveMediaUrl(post.image)}${resolveMediaUrl(post.image).includes('?') ? '&' : '?'}retry=${imgRetryKey}`}
                                                    alt="Media"
                                                    className="w-full h-auto max-h-[60vh] object-contain bg-[var(--app-bg,#000000)]"
                                                    loading="lazy"
                                                    decoding="async"
                                                    onClick={(e) => { e.stopPropagation(); onMediaClick ? onMediaClick(post) : onOpenDetail(post); }}
                                                    onDoubleClick={onMediaClick ? () => onMediaClick(post) : undefined}
                                                    onError={() => {
                                                        setImgError(true);
                                                    }}
                                                />
                                            )
                                        )}
                                    </div>
                                    {shouldBlur && (
                                        <div onClick={handleRevealClick} className="absolute inset-0 z-20 bg-[var(--app-bg,#000000)]/85 backdrop-blur-md flex flex-col items-center justify-center cursor-pointer p-4 transition-all hover:bg-[var(--app-bg,#000000)]/95" style={{ touchAction: 'manipulation' }}>
                                            <div className="w-12 h-12 rounded-full bg-[var(--app-bg,#000000)]/70 backdrop-blur-sm border border-[var(--app-border)] flex items-center justify-center text-red-400 mb-2 pointer-events-auto">
                                                <Icons.EyeOff className="w-6 h-6" />
                                            </div>
                                            <span className="text-sm font-bold text-red-400 uppercase tracking-wider">{t('NSFW_MEDIA_LOCKED')}</span>
                                            <span className="text-xs text-[var(--app-secondary)] font-medium mt-1">{t('REVEAL_MEDIA')}</span>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                extractFirstUrl(post.desc) && (
                                    <TwitterLinkPreviewCard url={extractFirstUrl(post.desc)} />
                                )
                            )}
                        </div>

                        {/* ── POST ACTIONS BAR (IG + FB + Threads style) ── */}
                        {!isReadOnly ? (() => {
                            const cardReactions = Object.entries(post.reactions || {}).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
                            const myReaction = (() => {
                                if (!post.reactions || !user?._id) return null;
                                for (const [emoji, arr] of Object.entries(post.reactions)) {
                                    if (Array.isArray(arr) && arr.some(id => isSameId(id, user?._id))) return emoji;
                                }
                                return null;
                            })();
                            const isSaved = (post.saves || []).some(id => isSameId(id, user?._id));
                            return (
                                <div className="mt-2 space-y-1.5 relative">
                                    {cardReactions.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                                            {cardReactions.map(([emoji, arr]) => (
                                                <button
                                                    key={emoji}
                                                    type="button"
                                                    onClick={() => onReact?.(post._id, emoji)}
                                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer ${
                                                        myReaction === emoji
                                                            ? 'bg-red-600/15 border-red-600/40 text-red-500'
                                                            : 'bg-[var(--app-hover)] border-[var(--app-border)] text-[var(--app-secondary)] hover:text-[var(--app-text)]'
                                                    }`}
                                                >
                                                    <span>{emoji}</span>
                                                    <span className="tabular-nums">{arr.length}</span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    <div className="flex items-center justify-between -ml-1.5 text-[var(--app-secondary)]">
                                        <div className="flex items-center gap-2.5 sm:gap-4">
                                            {/* COMMENTS */}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setTweetCommentPop(v => v + 1);
                                                    if (onOpenComments) {
                                                        onOpenComments(post);
                                                    } else if (openCommentsInModal && onOpenDetail) {
                                                        onOpenDetail(post);
                                                    } else {
                                                        setShowComments(!showComments);
                                                    }
                                                }}
                                                className={`group flex items-center gap-1 text-[13px] font-normal transition-colors select-none pointer-events-auto cursor-pointer ${
                                                    showComments ? 'text-[#1D9BF0]' : 'text-[var(--app-secondary)] hover:text-[var(--app-text)]'
                                                }`}
                                                title={t('REPLY', 'Reply')}
                                                aria-label={t('REPLY', 'Reply')}
                                            >
                                                <div className="p-1.5 rounded-full">
                                                    <Icons.MessageSquare key={`cmt-${tweetCommentPop}`} className="w-[18px] h-[18px]" />
                                                </div>
                                                <span className="tabular-nums">{post.comments?.length || 0}</span>
                                            </button>

                                            {/* REPOSTS */}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setTweetRepostPop(v => v + 1);
                                                    onRepost && onRepost(post._id);
                                                }}
                                                className={`group flex items-center gap-1 text-[13px] font-normal transition-colors select-none pointer-events-auto cursor-pointer ${
                                                    post.reposts?.some(id => isSameId(id, user?._id)) ? 'text-[#00BA7C]' : 'text-[var(--app-secondary)] hover:text-[#00BA7C]'
                                                }`}
                                                title={t('REPOST', 'Repost')}
                                                aria-label={t('REPOST', 'Repost')}
                                            >
                                                <div className="p-1.5 rounded-full">
                                                    <Icons.Repost key={`rp-${tweetRepostPop}`} className="w-[18px] h-[18px] transition-transform duration-200" />
                                                </div>
                                                <span className="tabular-nums">{post.reposts?.length || 0}</span>
                                            </button>

                                            {/* LIKE */}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const isLiked = post.likes?.some(id => isSameId(id, user?._id));
                                                    setTweetLikePop(v => v + 1);
                                                    playSound(isLiked ? 'cyber_unlike' : 'cyber_like');
                                                    onLike(post._id);
                                                }}
                                                className={`group flex items-center gap-1 text-[13px] font-normal transition-colors select-none pointer-events-auto cursor-pointer ${
                                                    post.likes?.some(id => isSameId(id, user?._id)) ? 'text-red-500' : 'text-[var(--app-secondary)] hover:text-red-500'
                                                }`}
                                                title={t('LIKE', 'Like')}
                                                aria-label={t('LIKE', 'Like')}
                                            >
                                                <div className="p-1.5 rounded-full">
                                                    <Icons.Heart key={`lk-${tweetLikePop}`} className={`w-[18px] h-[18px] ${post.likes?.some(id => isSameId(id, user?._id)) ? 'fill-current' : ''}`} />
                                                </div>
                                                <span className="tabular-nums">{post.likes?.length || 0}</span>
                                            </button>

                                            {/* QUICK REACTION PICKER (FB style) */}
                                            {onReact && (
                                                <div className="relative" onClick={(e) => e.stopPropagation()}>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            const el = e.currentTarget;
                                                            setCardReactAnchorEl(prev => (prev ? null : el));
                                                        }}
                                                        className={`px-1.5 py-0.5 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                                                            myReaction ? 'text-red-500 bg-red-600/10' : 'text-[var(--app-secondary)] sm:hover:text-[var(--app-text)] sm:hover:bg-[var(--app-hover)]'
                                                        }`}
                                                        title={t('REACT', 'React')}
                                                        aria-label={t('REACT', 'React')}
                                                    >
                                                        {myReaction || '🔥+'}
                                                    </button>
                                                    <EmojiReactionTray
                                                        isOpen={Boolean(cardReactAnchorEl)}
                                                        anchorEl={cardReactAnchorEl}
                                                        onClose={() => setCardReactAnchorEl(null)}
                                                        emojis={SOCIAL_REACTION_EMOJIS}
                                                        activeEmoji={myReaction}
                                                        onSelect={(emoji) => onReact(post._id, emoji)}
                                                    />
                                                </div>
                                            )}

                                            {/* DISLIKE */}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setTweetDislikePop(v => v + 1);
                                                    onDislike && onDislike(post._id);
                                                }}
                                                className={`group flex items-center gap-1 text-[13px] font-normal transition-colors select-none pointer-events-auto cursor-pointer ${
                                                    post.dislikes?.some(id => isSameId(id, user?._id)) ? 'text-[#F97316]' : 'text-[var(--app-secondary)] sm:hover:text-[#F97316]'
                                                }`}
                                                title={t('DISLIKE', 'Dislike')}
                                                aria-label={t('DISLIKE', 'Dislike')}
                                            >
                                                <div className="p-1.5 rounded-full">
                                                    <Icons.ThumbsDown key={`dk-${tweetDislikePop}`} className={`w-[18px] h-[18px] ${post.dislikes?.some(id => isSameId(id, user?._id)) ? 'fill-current' : ''}`} />
                                                </div>
                                                <span className="tabular-nums">{post.dislikes?.length || 0}</span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })() : (
                            <div className="flex items-center justify-between mt-2.5 max-w-[320px] text-[var(--app-secondary)]">
                                <div className="flex items-center gap-1.5 text-[var(--app-secondary)]">
                                    <Icons.Repost className="w-[18px] h-[18px]" />
                                    <span className="text-[13px] tabular-nums">{post.reposts?.length || 0}</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-[var(--app-secondary)]">
                                    <Icons.Heart className="w-[18px] h-[18px]" />
                                    <span className="text-[13px] tabular-nums">{post.likes?.length || 0}</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-[var(--app-secondary)]">
                                    <Icons.ThumbsDown className="w-[18px] h-[18px]" />
                                    <span className="text-[13px] tabular-nums">{post.dislikes?.length || 0}</span>
                                </div>
                            </div>
                        )}

                        {/* IG / Threads Inline Comment Preview Strip */}
                        {!isReadOnly && !showComments && (post.comments?.length || 0) > 0 && (() => {
                            const allC = Array.isArray(post.comments) ? post.comments : [];
                            const pinned = allC.find(c => c.isPinned);
                            const topLevelLatest = allC.filter(c => !c.parentCommentId && (!pinned || String(c._id) !== String(pinned._id))).slice(-2);
                            const previewComments = (pinned ? [pinned, ...topLevelLatest] : topLevelLatest).slice(0, 2);
                            const openComments = (e) => {
                                e.stopPropagation();
                                if (onOpenComments) onOpenComments(post);
                                else if (openCommentsInModal && onOpenDetail) onOpenDetail(post);
                                else setShowComments(true);
                            };
                            return (
                                <div className="mt-2.5 pt-2 pb-2 pl-3 pr-2.5 border-l-[2px] border-red-600/35 rounded-r-[10px] bg-[var(--app-hover)]/40 space-y-1.5" onClick={openComments}>
                                    {allC.length > 2 && (
                                        <button
                                            type="button"
                                            onClick={openComments}
                                            className="text-[12.5px] font-medium text-[var(--app-secondary)] hover:text-[var(--app-text)] transition-colors cursor-pointer block"
                                        >
                                            {t('VIEW_ALL_COMMENTS', 'View all')} {allC.length} {allC.length === 1 ? t('COMMENT_SINGULAR', 'comment') : t('COMMENTS_PLURAL', 'comments')}
                                        </button>
                                    )}
                                    {previewComments.map((c, idx) => {
                                        const cAuthId = c.authorId || c.user?._id || c.userId;
                                        const foundUser = allUsers?.find(u => isSameId(u._id, cAuthId));
                                        const cAuthor = foundUser || c.user || { _id: cAuthId, username: c.authorName, profilePic: c.authorProfilePic };
                                        const cLiked = Array.isArray(c.likes) && c.likes.some(id => isSameId(id, user?._id));
                                        const isAuthorReply = isSameId(cAuthId, authorId);
                                        return (
                                            <div
                                                key={c._id || idx}
                                                onClick={openComments}
                                                className="flex items-center justify-between gap-2 text-[13px] leading-snug cursor-pointer group/preview"
                                            >
                                                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                                    <div className="w-4 h-4 rounded-full overflow-hidden shrink-0 border border-[var(--app-border)] bg-neutral-900">
                                                        <ProfileAvatar user={cAuthor} />
                                                    </div>
                                                    <span className="font-semibold text-[var(--app-text)] shrink-0 truncate max-w-[110px]">
                                                        {cAuthor?.username || c.authorName || 'Agent'}
                                                    </span>
                                                    {c.isPinned && (
                                                        <Icons.Sparkles className="w-3 h-3 text-red-500 shrink-0" />
                                                    )}
                                                    <span className="text-[var(--app-secondary)] truncate">
                                                        {c.text ? c.text : (c.audioUrl ? `🎙️ ${t('VOICE_NOTE', 'Voice note')}` : '')}
                                                    </span>
                                                </div>
                                                {onLikeComment && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            onLikeComment(post._id, c._id);
                                                        }}
                                                        className={`p-1 shrink-0 transition-colors cursor-pointer ${cLiked ? 'text-red-500' : 'text-[var(--app-secondary)] hover:text-red-500'}`}
                                                    >
                                                        <Icons.Heart className={`w-3.5 h-3.5 ${cLiked ? 'fill-current' : ''}`} />
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })()}

                        {showComments && !isReadOnly && (
                            <div className="mt-3 pt-3 border-t border-[var(--app-border)] space-y-3 animate-fade-in relative z-20">
                                <PostCommentInput ref={commentInputRef} post={post} user={user} t={t} onComment={onComment} />
                                <div className="border-t border-[var(--app-border)] mt-3">
                                    {(post.comments || []).slice().reverse().map(c => (
                                        <CommentItem key={c._id} comment={c} post={post} user={user} allUsers={allUsers} onEdit={onEditComment} onDelete={(cid) => onDeleteComment(post._id, cid)} onLikeComment={onLikeComment} onReactComment={onReactComment} onPinComment={onPinComment} t={t} lang={lang} onViewProfile={onViewProfile} userBadgeKey={`${user?.settings?.badgeColor}-${user?.settings?.showBadge}`}
                                            onReply={(info) => {
                                                const uname = typeof info === 'string' ? info : info?.username;
                                                if (commentInputRef.current && uname) commentInputRef.current.addMention(uname);
                                            }} />
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
});


// Format ALL-CAPS locale labels (e.g. 'ΑΚΥΡΩΣΗ') to clean sentence case ('Ακύρωση')
const formatCancelLabel = (label) => (label && label === label.toUpperCase() ? label.charAt(0) + label.slice(1).toLowerCase() : label);

// ── E2EE CHAT UTILS (EU CHAT CONTROL PREVENTION) ──
const cryptoSharedKey = (idA, idB) => {
    if (!idA || !idB) return 'default-secret';
    return [String(idA), String(idB)].sort().join('-');
};

const xorCipher = (text, key) => {
    let result = '';
    for(let i = 0; i < text.length; i++) {
        result += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    }
    return result;
};

const encryptMessageText = (text, user1, user2) => {
    try {
        const key = cryptoSharedKey(user1, user2);
        return 'E2EE::' + btoa(encodeURIComponent(xorCipher(text, key)));
    } catch(e) { return text; }
};

const decryptMessageText = (text, user1, user2) => {
    if (typeof text !== 'string' || !text.startsWith('E2EE::')) return text;
    try {
        const key = cryptoSharedKey(user1, user2);
        const encrypted = text.replace('E2EE::', '');
        return xorCipher(decodeURIComponent(atob(encrypted)), key);
    } catch(e) { return text; }
};

const ChatModal = ({ isOpen, onClose, user, allUsers, initialChatUser, addToast, fetchSpecificUser }) => {
    const { t, lang } = useTranslation(user);
    const [activeChat, setActiveChat] = useState(null);
    const [mountClickLock, setMountClickLock] = useState(true);
    const { viewportBounds, resyncViewportSoon } = useVisualViewportBounds(isOpen);

    // Prevent ghost-clicks/tap-through when Whispers opens
    useEffect(() => {
        if (isOpen) {
            setMountClickLock(true);
            const timer = setTimeout(() => {
                setMountClickLock(false);
            }, 450);
            return () => clearTimeout(timer);
        }
    }, [isOpen]);
    const normalizeWhisper = useCallback((message) => {
        let decryptedText = message?.text || "";
        if (decryptedText.startsWith('E2EE::')) {
            // We use sender and recipient to recreate the shared key
            decryptedText = decryptMessageText(decryptedText, message.sender, message.recipient);
        }
        const isRead = message?.isRead ?? message?.read ?? false;
        const isLocked = message?.isLocked ?? false;
        const burnMs = Number(message?.burnMs) || WHISPER_DEFAULT_BURN_MS;
        let burnAt = message?.burnAt || null;
        if (!burnAt && isRead && !isLocked && message?.readAt) {
            const readMs = new Date(message.readAt).getTime();
            if (!Number.isNaN(readMs)) {
                burnAt = new Date(readMs + burnMs).toISOString();
            }
        }
        
        return {
            ...message,
            text: decryptedText,
            audio: message?.audio || message?.audioUrl || "",
            image: message?.image || "",
            isRead,
            isLocked,
            burnMs,
            burnAt
        };
    }, []);

    const chatUser = React.useMemo(() => {
        if (!activeChat) return null;
        return allUsers.find(au => isSameId(au._id, activeChat._id)) || activeChat;
    }, [activeChat, allUsers]);

    // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> INSTANT STATUS REFRESH: Fetch latest data for target user on mount/change
    useEffect(() => {
        if (isOpen && activeChat?._id && fetchSpecificUser) {
            fetchSpecificUser(activeChat._id);
        }
    }, [isOpen, activeChat?._id]);

    const [messages, setMessages] = useState(() => {
        try {
            const cached = localStorage.getItem('cached_messages');
            return cached ? JSON.parse(cached) : {};
        } catch { return {}; }
    });

    useEffect(() => {
        if (Object.keys(messages).length > 0) {
            try {
                // Ensure we don't blow up localStorage quota (keep only recent 10 chats)
                const trimmed = {};
                Object.keys(messages).slice(-10).forEach(k => trimmed[k] = messages[k].slice(-50));
                localStorage.setItem('cached_messages', JSON.stringify(trimmed));
            } catch (e) { }
        }
    }, [messages]);

    const [inputText, setInputText] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [isRecording, setIsRecording] = useState(false);
    const [recordingSec, setRecordingSec] = useState(0);
    const [imageFile, setImageFile] = useState(null);
    const [imagePreview, setImagePreview] = useState(null);
    const [burningIds, setBurningIds] = useState({});
    const [partnerTyping, setPartnerTyping] = useState(false);
    const [burnNowMs, setBurnNowMs] = useState(() => Date.now());
    const burningIdsRef = useRef({});
    const burnRemoveTimersRef = useRef(new Map());
    const typingStopTimerRef = useRef(null);
    const partnerTypingTimerRef = useRef(null);
    const lastTypingEmitRef = useRef(0);
    const mediaRecorder = useRef(null);
    const audioChunks = useRef([]);
    const scrollRef = useRef();
    const imageInputRef = useRef(null);

    const triggerBurnRemove = useCallback((messageId) => {
        if (!messageId) return;
        const id = String(messageId);
        if (burningIdsRef.current[id]) return;
        burningIdsRef.current[id] = true;
        setBurningIds(prev => (prev[id] ? prev : { ...prev, [id]: true }));
        const timer = setTimeout(() => {
            burnRemoveTimersRef.current.delete(id);
            delete burningIdsRef.current[id];
            setBurningIds(prev => {
                if (!prev[id]) return prev;
                const next = { ...prev };
                delete next[id];
                return next;
            });
            setMessages(prev => {
                let changed = false;
                const next = {};
                Object.keys(prev).forEach(chatId => {
                    const filtered = (prev[chatId] || []).filter(m => String(m._id) !== id);
                    if (filtered.length !== (prev[chatId] || []).length) changed = true;
                    next[chatId] = filtered;
                });
                return changed ? next : prev;
            });
        }, 380);
        burnRemoveTimersRef.current.set(id, timer);
    }, []);

    const cancelBurnRemove = useCallback((messageId) => {
        const id = String(messageId);
        const timer = burnRemoveTimersRef.current.get(id);
        if (timer) {
            clearTimeout(timer);
            burnRemoveTimersRef.current.delete(id);
        }
        if (burningIdsRef.current[id]) {
            delete burningIdsRef.current[id];
            setBurningIds(prev => {
                if (!prev[id]) return prev;
                const next = { ...prev };
                delete next[id];
                return next;
            });
        }
    }, []);

    useEffect(() => {
        if (!isRecording) {
            setRecordingSec(0);
            return;
        }
        const tId = setInterval(() => setRecordingSec(s => s + 1), 1000);
        return () => clearInterval(tId);
    }, [isRecording]);

    useEffect(() => {
        return () => {
            burnRemoveTimersRef.current.forEach(clearTimeout);
            burnRemoveTimersRef.current.clear();
            if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
            if (partnerTypingTimerRef.current) clearTimeout(partnerTypingTimerRef.current);
        };
    }, []);

    const emitTypingState = useCallback((isTyping) => {
        const targetId = activeChat?._id;
        if (!targetId) return;
        const now = Date.now();
        if (isTyping && now - lastTypingEmitRef.current < 1400) return;
        lastTypingEmitRef.current = isTyping ? now : 0;
        try {
            socket.emit('whisper.typing', { to: targetId, isTyping: Boolean(isTyping) });
        } catch {
            // Ignore socket errors
        }
    }, [activeChat?._id]);

    const applyReadReceipt = useCallback((chatId, messageId, payload = {}) => {
        const burnMs = Number(payload.burnMs) || WHISPER_DEFAULT_BURN_MS;
        const readAt = payload.readAt || new Date().toISOString();
        const isLocked = payload.isLocked;
        const burnAt = isLocked
            ? null
            : (payload.burnAt || new Date(new Date(readAt).getTime() + burnMs).toISOString());

        setMessages(prev => {
            const list = prev[chatId];
            if (!list) return prev;
            let changed = false;
            const nextList = list.map(msg => {
                if (String(msg._id) !== String(messageId)) return msg;
                const lockedVal = typeof isLocked === 'boolean' ? isLocked : msg.isLocked;
                changed = true;
                return {
                    ...msg,
                    isRead: true,
                    readAt: msg.readAt || readAt,
                    isLocked: lockedVal,
                    burnMs,
                    burnAt: lockedVal ? null : (msg.burnAt || burnAt),
                };
            });
            return changed ? { ...prev, [chatId]: nextList } : prev;
        });
    }, []);

    const markWhisperRead = useCallback((chatId, message) => {
        if (!message?._id || message.isLocked || message.isRead) return;
        const optimisticReadAt = new Date().toISOString();
        const optimisticBurnAt = new Date(Date.now() + WHISPER_DEFAULT_BURN_MS).toISOString();
        applyReadReceipt(chatId, message._id, {
            readAt: optimisticReadAt,
            burnAt: optimisticBurnAt,
            burnMs: WHISPER_DEFAULT_BURN_MS,
            isLocked: false,
        });
        axios.patch(`/messages/${message._id}/read`)
            .then((res) => {
                if (res?.data && res.data.burnAt) {
                    setMessages(prev => {
                        const list = prev[chatId];
                        if (!list) return prev;
                        return {
                            ...prev,
                            [chatId]: list.map(msg =>
                                String(msg._id) === String(message._id)
                                    ? {
                                        ...msg,
                                        isRead: true,
                                        readAt: res.data.readAt || msg.readAt,
                                        isLocked: Boolean(res.data.isLocked),
                                        burnAt: res.data.isLocked ? null : res.data.burnAt,
                                        burnMs: Number(res.data.burnMs) || WHISPER_DEFAULT_BURN_MS,
                                    }
                                    : msg
                            ),
                        };
                    });
                }
            })
            .catch(() => {});
    }, [applyReadReceipt]);

    const activeChatMessages = activeChat?._id ? (messages[activeChat._id] || []) : [];
    const hasActiveBurns = activeChatMessages.some(m => m.isRead && !m.isLocked && m.burnAt);

    useEffect(() => {
        if (!isOpen || !activeChat?._id || !hasActiveBurns) return;
        setBurnNowMs(Date.now());
        const interval = setInterval(() => {
            const now = Date.now();
            setBurnNowMs(now);
            const currentList = messages[activeChat._id] || [];
            currentList.forEach(m => {
                if (m.isRead && !m.isLocked && m.burnAt) {
                    const targetMs = new Date(m.burnAt).getTime();
                    if (!Number.isNaN(targetMs) && now >= targetMs) {
                        triggerBurnRemove(m._id);
                    }
                }
            });
        }, 100);
        return () => clearInterval(interval);
    }, [isOpen, activeChat?._id, hasActiveBurns, messages, triggerBurnRemove]);

    const nearestBurnMs = useMemo(() => {
        if (!hasActiveBurns) return null;
        let minRem = Infinity;
        activeChatMessages.forEach(m => {
            if (m.isRead && !m.isLocked && m.burnAt) {
                const rem = new Date(m.burnAt).getTime() - burnNowMs;
                if (rem < minRem) minRem = rem;
            }
        });
        return minRem === Infinity ? null : Math.max(0, minRem);
    }, [activeChatMessages, hasActiveBurns, burnNowMs]);

    const handleImageSelect = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        // Max 10MB for images in chat
        if (file.size > 10 * 1024 * 1024) {
            alert("Image must be under 10MB");
            return;
        }
        setImageFile(file);
        setImagePreview(URL.createObjectURL(file));
    };

    const clearImage = () => {
        setImageFile(null);
        setImagePreview(null);
        if (imageInputRef.current) imageInputRef.current.value = '';
    };

    const fetchMessages = async (otherUserId) => {
        try {
            const res = await axios.get(`/messages/conversation/${otherUserId}`);
            const normalizedMessages = (res.data || []).map(normalizeWhisper);

            // Only update if data actually changed to avoid unnecessary re-renders and scroll jumps
            setMessages(prev => {
                const currentMsgs = prev[otherUserId] || [];
                // Simple comparison - for more complex objects we'd use a deep compare helper
                if (currentMsgs.length === normalizedMessages.length && JSON.stringify(currentMsgs[currentMsgs.length - 1]) === JSON.stringify(normalizedMessages[normalizedMessages.length - 1])) {
                    return prev;
                }
                return { ...prev, [otherUserId]: normalizedMessages };
            });

            // WHISPERS: Auto-mark incoming messages as read & start synced live burn countdown
            const incomingUnread = normalizedMessages.filter(m => String(m.recipient) === String(user._id) && !m.isRead && !m.isLocked);
            if (incomingUnread.length > 0) {
                incomingUnread.forEach(m => markWhisperRead(otherUserId, m));
            }
                
        } catch (e) { console.error('Failed to fetch messages', e); }
    };

    const hasInitializedRef = useRef(false);
    const prevActiveChatIdRef = useRef(null);

    useEffect(() => {
        if (!isOpen) {
            if (prevActiveChatIdRef.current) {
                axios.post('/messages/cleanup', { chatUserId: prevActiveChatIdRef.current }).catch(() => {});
                prevActiveChatIdRef.current = null;
            }
            hasInitializedRef.current = false;
            setActiveChat(null);
        }
    }, [isOpen]);

    useEffect(() => {
        if (isOpen && activeChat?._id) {
            if (prevActiveChatIdRef.current && prevActiveChatIdRef.current !== activeChat._id) {
                axios.post('/messages/cleanup', { chatUserId: prevActiveChatIdRef.current }).catch(() => {});
            }
            prevActiveChatIdRef.current = activeChat._id;
        }
    }, [isOpen, activeChat?._id]);

    useEffect(() => {
        if (isOpen && initialChatUser && !hasInitializedRef.current) {
            if (typeof initialChatUser === 'string') {
                const found = allUsers.find(u => isSameId(u._id, initialChatUser));
                if (found) {
                    setActiveChat(found);
                    hasInitializedRef.current = true;
                }
            } else if (initialChatUser._id || initialChatUser.id) {
                setActiveChat(initialChatUser);
                hasInitializedRef.current = true;
            }
        }
    }, [isOpen, initialChatUser, allUsers]);

    useEffect(() => {
        if (!isOpen || !activeChat?._id) return;
        const targetId = activeChat._id;
        fetchMessages(targetId);

        // Removed aggressive 5s polling. Socket updates are enough, polling overrides optimistic UI.
        
        // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> REAL-TIME MESSAGE LISTENER
        const handleMessageReceived = (msg) => {
            const normalizedMessage = normalizeWhisper(msg);
            // Check if message belongs to THIS conversation
            const isFromCurrentTarget = isSameId(normalizedMessage.sender, targetId);
            const isToCurrentTarget = isSameId(normalizedMessage.recipient, targetId);

            if (isFromCurrentTarget || isToCurrentTarget) {
                if (isFromCurrentTarget) {
                    setPartnerTyping(false);
                    if (partnerTypingTimerRef.current) clearTimeout(partnerTypingTimerRef.current);
                }
                setMessages(prev => {
                    const existing = prev[targetId] || [];
                    if (existing.some(m => m._id === normalizedMessage._id)) return prev;
                    return {
                        ...prev,
                        [targetId]: [...existing, normalizedMessage]
                    };
                });
                // Auto-read if we are looking at it — starts synced live burn timer
                if (isFromCurrentTarget && !normalizedMessage.isLocked && !normalizedMessage.isRead) {
                    markWhisperRead(targetId, normalizedMessage);
                }
            }
        };

        const handleMessageRead = (data) => {
            if (!data?.messageId) return;
            const matchesChat =
                isSameId(data.sender, targetId) ||
                isSameId(data.recipient, targetId) ||
                isSameId(data.conversationWith, targetId);
            if (matchesChat) {
                applyReadReceipt(targetId, data.messageId, data);
            }
        };

        const handleMessageLockUpdated = (data) => {
            if (!data?.messageId) return;
            const isLocked = Boolean(data.isLocked);
            if (isLocked) {
                cancelBurnRemove(data.messageId);
            }
            setMessages(prev => {
                const list = prev[targetId];
                if (!list) return prev;
                return {
                    ...prev,
                    [targetId]: list.map(m =>
                        String(m._id) === String(data.messageId)
                            ? {
                                ...m,
                                isLocked,
                                isRead: typeof data.isRead === 'boolean' ? data.isRead : m.isRead,
                                readAt: data.readAt || m.readAt,
                                burnAt: isLocked ? null : (data.burnAt || null),
                                burnMs: Number(data.burnMs) || m.burnMs || WHISPER_DEFAULT_BURN_MS,
                            }
                            : m
                    ),
                };
            });
        };

        const handleMessageDeleted = (data) => {
            if (data?.messageId) {
                triggerBurnRemove(data.messageId);
            }
        };

        const handlePartnerTyping = (data) => {
            if (!data?.from || !isSameId(data.from, targetId)) return;
            if (partnerTypingTimerRef.current) clearTimeout(partnerTypingTimerRef.current);
            if (data.isTyping) {
                setPartnerTyping(true);
                partnerTypingTimerRef.current = setTimeout(() => setPartnerTyping(false), 3200);
            } else {
                setPartnerTyping(false);
            }
        };

        const handleChatCleared = ({ withUser }) => {
            if (activeChat?._id === withUser) {
                setMessages(prev => ({ ...prev, [withUser]: [] }));
                onClose();
            }
        };

        socket.on('message.received', handleMessageReceived);
        socket.on('message.read', handleMessageRead);
        socket.on('message.lock.updated', handleMessageLockUpdated);
        socket.on('message.deleted', handleMessageDeleted);
        socket.on('whisper.typing', handlePartnerTyping);
        socket.on('chat.cleared', handleChatCleared);

        return () => {
            setPartnerTyping(false);
            socket.off('message.received', handleMessageReceived);
            socket.off('message.read', handleMessageRead);
            socket.off('message.lock.updated', handleMessageLockUpdated);
            socket.off('message.deleted', handleMessageDeleted);
            socket.off('whisper.typing', handlePartnerTyping);
            socket.off('chat.cleared', handleChatCleared);
        };
    }, [isOpen, activeChat?._id]);

    // WHISPERS: Improved Auto-Scroll Logic
    useEffect(() => {
        if (activeChat && scrollRef.current) {
            const behavior = (messages[activeChat._id]?.length <= 1) ? 'auto' : 'smooth';
            // Use a small timeout to ensure DOM has updated with new content
            const timer = setTimeout(() => {
                scrollRef.current?.scrollIntoView({ behavior, block: 'end' });
            }, 150);
            return () => clearTimeout(timer);
        }
    }, [messages[activeChat?._id]?.length, activeChat?._id]);

    const handleClearChat = async () => {
        if (!activeChat) return;
        if (!window.confirm(t('CONFIRM_CLEAR_CHAT') || 'Clear this entire conversation?')) return;
        const targetId = activeChat._id || activeChat.id;
        if (!targetId) return;

        try {
            console.log('📡 [DEBUG] Attempting to clear conversation:', targetId);
            await axios.post(`/messages/conversation/clear/${targetId}`);
            setMessages(prev => ({ ...prev, [targetId]: [] }));

        } catch (e) {
            console.error('Clear failed', e);
            setMessages(prev => ({ ...prev, [targetId]: [] }));

        }
    };

    const handleSend = async (audioBlob = null) => {
        if (!activeChat) return;

        // CLIENT-SIDE VALIDATION: Ensure we have a valid recipient
        const targetId = activeChat._id || activeChat.id;
        if (!targetId) {
            console.error("Attempted to send message to user with no ID:", activeChat);
            return;
        }

        if (!inputText.trim() && !audioBlob && !imageFile) return;

        playCyberSFX('cyber_comment');
        emitTypingState(false);
        if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);

        const fd = new FormData();
        fd.append('recipient', targetId);
        if (inputText.trim()) {
            const encryptedText = encryptMessageText(inputText.trim(), user?._id, targetId);
            fd.append('text', encryptedText);
        }
        if (audioBlob) fd.append('file', audioBlob, getAudioFilename(audioBlob));
        if (imageFile) fd.append('file', imageFile, imageFile.name);

        const tempText = inputText;
        setInputText('');
        clearImage();

        try {
            const res = await axios.post('/messages', fd);
            setMessages(prev => {
                const existing = prev[targetId] || [];
                if (existing.some(m => m._id === res.data._id)) return prev;
                return {
                    ...prev,
                    [targetId]: [...existing, normalizeWhisper(res.data)]
                };
            });

        } catch (e) {
            const detail = e.response?.data?.detail || e.response?.data?.message || e.response?.data?.error || e.message;
            const fullOutput = e.response?.data ? JSON.stringify(e.response.data) : 'No response body';
            console.error('Send failed:', detail, fullOutput);
            setInputText(tempText);
        }
    };

    const startRecording = async () => {
        let stream = null;
        try {
            stream = await requestMicStream();
            const { recorder, mimeType } = createSafeMediaRecorder(stream);
            mediaRecorder.current = recorder;
            audioChunks.current = [];
            recorder.ondataavailable = e => { if (e.data && e.data.size > 0) audioChunks.current.push(e.data); };
            recorder.onstop = () => {
                releaseMicStream(stream);
                if (audioChunks.current.length === 0) {
                    setIsRecording(false);
                    return;
                }
                const blob = createAudioBlob(audioChunks.current, recorder, mimeType);
                // Safety: Avoid sending empty or corrupt tiny blobs ( < 500 bytes is usually just silence/header error)
                if (blob.size < 500) {
                    setIsRecording(false);
                    console.warn('[WHISPER] Recording too short/invalid, skipping send');
                    return;
                }
                handleSend(blob);
            };
            recorder.start(250);
            setIsRecording(true);
        } catch (e) {
            releaseMicStream(stream);
            setIsRecording(false);
            showMicError(e, t);
        }
    };

    const stopRecording = () => {
        if (mediaRecorder.current && mediaRecorder.current.state === 'recording') {
            mediaRecorder.current.stop();
            setIsRecording(false);
        } else {
            releaseMicStream(mediaRecorder.current?.stream);
            setIsRecording(false);
        }
    };

    const toggleRecording = () => {
        if (isRecording) {
            stopRecording();
        } else {
            startRecording();
        }
    };

    const filteredUsers = allUsers.filter(u => {
        if (u._id === user?._id) return false;
        const isFollowing = user?.following?.some(id => isSameId(id, u._id));
        
        // Hide private accounts entirely from search unless you follow them
        if (u.isPrivate && !isFollowing) {
            return false;
        }
        
        const isSearchEmpty = searchQuery.trim() === '';
        const matchesSearch = u.username.toLowerCase().includes(searchQuery.toLowerCase());

        if (isSearchEmpty) {
            return isFollowing;
        }
        return matchesSearch;
    });

    if (!isOpen) return null;
    return (
        <div
            className="fixed inset-0 z-[2200] flex items-center justify-center p-0 sm:p-5 overflow-hidden"
            style={viewportBounds ? { top: viewportBounds.top, height: viewportBounds.height, bottom: 'auto' } : undefined}
        >
            <div className="absolute inset-0 bg-black/75 md:backdrop-blur-md" onClick={onClose} />
            <div className="relative w-full max-w-5xl h-full sm:h-[86vh] sm:max-h-[780px] bg-[#000000] text-white border-0 sm:border border-white/[0.1] sm:rounded-[22px] flex overflow-hidden shadow-2xl">
                {/* LEFT SIDEBAR: Conversations */}
                <div className={`w-full sm:w-[320px] md:w-[340px] border-r border-white/[0.08] flex-col bg-[#0a0a0c] absolute inset-0 sm:relative sm:inset-auto z-10 sm:z-0 ${activeChat ? 'hidden sm:flex' : 'flex'}`}>
                    <div
                        className="px-4 pb-3 border-b border-white/[0.08] space-y-3 shrink-0"
                        style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
                    >
                        <div className="flex justify-between items-center gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <h2 className="text-[19px] font-bold tracking-tight text-white truncate">
                                    {t('WHISPERS', 'Messages')}
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label={t('CLOSE_MESSAGES', 'Close messages')}
                                className="w-9 h-9 rounded-full bg-white/[0.06] sm:hover:bg-white/[0.12] flex items-center justify-center text-white/75 sm:hover:text-white transition-colors cursor-pointer shrink-0"
                            >
                                <Icons.X className="w-4 h-4 stroke-[2.2]" />
                            </button>
                        </div>

                        <div className="relative">
                            <Icons.Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                            <input
                                id="chat-search"
                                name="chat-search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={t('SEARCH_USERS_PH')}
                                className="w-full bg-[#161618] text-white border border-white/[0.08] rounded-full py-2.5 pl-10 pr-4 text-[14px] outline-none focus:border-white/25 placeholder:text-white/40 transition-colors"
                            />
                        </div>
                    </div>

                    <div className={`flex-1 overflow-y-auto custom-scrollbar py-1.5 ${mountClickLock ? 'pointer-events-none' : ''}`}>
                        {filteredUsers.length === 0 && (
                            <div className="py-12 px-4 text-center text-white/45 text-[13px] font-medium">
                                {t('ZERO_AGENTS')}
                            </div>
                        )}
                        {filteredUsers.map(u => {
                            const online = isUserOnline(u, user);
                            const isSelected = activeChat && isSameId(activeChat._id, u._id);
                            return (
                                <button
                                    key={u._id}
                                    type="button"
                                    disabled={mountClickLock}
                                    onClick={() => {
                                        if (mountClickLock) return;
                                        setActiveChat(u);
                                    }}
                                    style={{ outline: 'none', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}
                                    className={`w-full px-3.5 py-2.5 flex items-center gap-3 cursor-pointer text-left touch-manipulation transition-colors select-none ${
                                        isSelected ? 'bg-white/[0.08]' : 'sm:hover:bg-white/[0.04]'
                                    }`}
                                >
                                    <div className="relative shrink-0">
                                        <div className="w-12 h-12 rounded-full overflow-hidden bg-neutral-900 border border-white/10">
                                            <ProfileAvatar user={u} />
                                        </div>
                                        <span className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#0a0a0c] ${online ? 'bg-emerald-500' : 'bg-neutral-600'}`} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="font-semibold text-[14.5px] text-white flex items-center gap-1.5 truncate">
                                            <span className="truncate">{u?.username}</span>
                                            <VerifiedBadge isFounder={u.role === 'Founder'} isUser={u.role !== 'Founder'} className="w-3.5 h-3.5 shrink-0" user={u} />
                                            {getActiveStreak(u) > 0 && (
                                                <span className="ml-auto text-red-500 font-semibold text-[11px] shrink-0 flex items-center gap-0.5">
                                                    <Icons.Streak className="w-3 h-3 shrink-0" />
                                                    {getActiveStreak(u)}
                                                </span>
                                            )}
                                        </div>
                                        <div className={`text-[12px] mt-0.5 ${online ? 'text-emerald-400' : 'text-white/45'}`}>
                                            {online ? t('ONLINE') : t('OFFLINE')}
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* RIGHT PANE: Conversation Window */}
                <div className={`flex-1 min-w-0 flex-col bg-[#000000] chat-shell absolute inset-0 sm:relative sm:inset-auto z-20 sm:z-0 overflow-hidden ${activeChat ? 'flex' : 'hidden sm:flex'}`}>
                    {activeChat ? (
                        <>
                            {/* Sticky Conversation Header */}
                            <div
                                className="px-3 sm:px-4 pb-3 border-b border-white/[0.08] flex items-center gap-2.5 sm:gap-3 bg-[#0a0a0c]/95 backdrop-blur-xl shrink-0 z-10"
                                style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 12px))' }}
                            >
                                <button
                                    type="button"
                                    onClick={() => setActiveChat(null)}
                                    aria-label={t('BACK_TO_MESSAGES', 'Back to messages')}
                                    className="w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-white/80 sm:hover:bg-white/[0.08] cursor-pointer touch-manipulation sm:hidden shrink-0"
                                >
                                    <Icons.Back className="w-5 h-5" />
                                </button>

                                <div className="relative shrink-0">
                                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden bg-neutral-900 border border-white/10">
                                        <ProfileAvatar user={chatUser} />
                                    </div>
                                    <span className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[#0a0a0c] ${isUserOnline(chatUser, user) ? 'bg-emerald-500' : 'bg-neutral-600'}`} />
                                </div>

                                <div className="min-w-0 flex-1">
                                    <div className="font-semibold text-[15px] text-white flex items-center gap-1.5 truncate leading-tight">
                                        <span className="truncate">{chatUser?.username}</span>
                                        <VerifiedBadge isFounder={chatUser?.role === 'Founder'} isUser={chatUser?.role !== 'Founder'} className="w-3.5 h-3.5 shrink-0" user={chatUser} />
                                    </div>
                                    <div className="flex items-center gap-2 mt-0.5 leading-tight min-w-0">
                                        {partnerTyping ? (
                                            <span className="text-[11.5px] font-medium text-emerald-400 truncate">
                                                {t('WHISPER_TYPING', 'typing...')}
                                            </span>
                                        ) : nearestBurnMs !== null ? (
                                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-red-400 tabular-nums truncate">
                                                <span className="whisper-live-burn-dot shrink-0" />
                                                <span>{t('WHISPER_BURNING', 'Burning')} · {(nearestBurnMs / 1000).toFixed(1)}s</span>
                                            </span>
                                        ) : (
                                            <span className={`text-[11.5px] truncate ${isUserOnline(chatUser, user) ? 'text-emerald-400' : 'text-white/45'}`}>
                                                {isUserOnline(chatUser, user) ? t('ONLINE') : t('OFFLINE')}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label={t('CLOSE_MESSAGES', 'Close messages')}
                                    className="w-9 h-9 rounded-full flex items-center justify-center text-white/70 sm:hover:text-white sm:hover:bg-white/[0.08] cursor-pointer touch-manipulation shrink-0"
                                >
                                    <Icons.X className="w-5 h-5" />
                                </button>
                            </div>

                            {/* Subtle live whisper rule bar */}
                            <div className="px-3.5 py-1.5 border-b border-white/[0.06] bg-[#08080a] flex items-center justify-center gap-1.5 text-[10.5px] font-medium text-white/45 shrink-0">
                                <Icons.Flame className="w-3 h-3 text-red-500/80 shrink-0" />
                                <span className="truncate">{t('WHISPER_BURN_HINT', 'Whispers burn 8s after read · Tap lock to save')}</span>
                            </div>

                            {/* Messages Stream */}
                            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 py-4 space-y-2.5 custom-scrollbar">
                                {activeChatMessages.map((m, i) => {
                                    const audioVal = m.audio || m.audioUrl || "";
                                    const isAudioActuallyImage = audioVal && /\.(jpg|jpeg|png|gif|webp|bmp|svg|heic|avif)/i.test(audioVal.split('?')[0]);
                                    const imageUrl = m.image || (isAudioActuallyImage ? audioVal : "");
                                    const realAudio = isAudioActuallyImage ? "" : audioVal;
                                    const isOwn = isSameId(m.sender, user?._id);
                                    const isBurningOut = Boolean(burningIds[String(m._id)]);
                                    const totalBurnMs = Number(m.burnMs) || WHISPER_DEFAULT_BURN_MS;
                                    const isCountingDown = Boolean(m.isRead && !m.isLocked && m.burnAt);
                                    const remainingMs = isCountingDown
                                        ? Math.max(0, new Date(m.burnAt).getTime() - burnNowMs)
                                        : totalBurnMs;
                                    const isUrgent = isCountingDown && remainingMs <= 3000;

                                    const toggleLockMessage = async () => {
                                        if (!m._id || isBurningOut) return;
                                        const nextLocked = !m.isLocked;
                                        playCyberSFX(nextLocked ? 'cyber_toggle_on' : 'cyber_toggle_off');
                                        if (nextLocked) cancelBurnRemove(m._id);
                                        try {
                                            const res = await axios.patch(`/messages/${m._id}/lock`, { locked: nextLocked });
                                            const targetId = activeChat._id;
                                            setMessages(prev => ({
                                                ...prev,
                                                [targetId]: (prev[targetId] || []).map(msg =>
                                                    msg._id === m._id
                                                        ? {
                                                            ...msg,
                                                            isLocked: nextLocked,
                                                            burnAt: nextLocked ? null : (res?.data?.burnAt || (msg.isRead ? new Date(Date.now() + WHISPER_DEFAULT_BURN_MS).toISOString() : null)),
                                                            burnMs: Number(res?.data?.burnMs) || WHISPER_DEFAULT_BURN_MS,
                                                        }
                                                        : msg
                                                )
                                            }));
                                        } catch (e) {
                                            console.error('Failed to toggle lock state', e);
                                        }
                                    };

                                    return (
                                        <div
                                            key={m._id || i}
                                            className={`whisper-msg-row relative flex ${isOwn ? 'justify-end' : 'justify-start'} items-end gap-2 ${
                                                isBurningOut
                                                    ? 'whisper-burning'
                                                    : (isOwn ? 'whisper-enter-own' : 'whisper-enter-other')
                                            }`}
                                        >
                                            {!isOwn && (
                                                <div className="w-7 h-7 rounded-full overflow-hidden shrink-0 border border-white/10 bg-neutral-900 mb-0.5">
                                                    <ProfileAvatar user={chatUser} />
                                                </div>
                                            )}

                                            {isOwn && !isBurningOut && (
                                                <button
                                                    type="button"
                                                    onClick={toggleLockMessage}
                                                    title={m.isLocked ? t('WHISPER_UNLOCK', 'Unlock (resume burn)') : t('WHISPER_SAVE', 'Save (stop burn)')}
                                                    aria-label={m.isLocked ? t('WHISPER_UNLOCK', 'Unlock') : t('WHISPER_SAVE', 'Save')}
                                                    className={`whisper-lock-btn mb-5 ${m.isLocked ? 'is-locked' : ''}`}
                                                >
                                                    <Icons.Lock className="w-3 h-3" />
                                                </button>
                                            )}

                                            <div className={`relative flex flex-col ${isOwn ? 'items-end' : 'items-start'} max-w-[76%] sm:max-w-[66%]`}>
                                                <div
                                                    onDoubleClick={toggleLockMessage}
                                                    className={`whisper-bubble px-3.5 py-2.5 rounded-[20px] text-[15px] leading-[1.4] cursor-pointer select-text break-words ${
                                                        isOwn
                                                            ? 'whisper-bubble-own text-white rounded-br-[6px]'
                                                            : 'whisper-bubble-other text-white rounded-bl-[6px]'
                                                    } ${m.isLocked ? 'whisper-bubble-locked' : ''} ${isUrgent ? 'whisper-bubble-urgent' : ''} ${isCountingDown ? 'pb-3' : ''}`}
                                                >
                                                    {imageUrl && (
                                                        <div className={m.text ? 'mb-2' : ''}>
                                                            <img
                                                                src={resolveMediaUrl(imageUrl)}
                                                                alt=""
                                                                className="max-w-full max-h-[260px] rounded-2xl object-cover cursor-pointer"
                                                                onClick={() => window.open(resolveMediaUrl(imageUrl), '_blank')}
                                                                loading="lazy"
                                                                onError={(e) => { e.target.style.display = 'none'; }}
                                                            />
                                                        </div>
                                                    )}

                                                    {realAudio ? (
                                                        <div className="flex flex-col gap-1.5 min-w-[200px]">
                                                            <div className="flex items-center gap-1.5 text-[11px] font-medium opacity-85">
                                                                <Icons.Mic className="w-3.5 h-3.5" />
                                                                <span>{t('VOICE_NOTE', 'Voice note')}</span>
                                                            </div>
                                                            <audio src={resolveMediaUrl(realAudio)} controls className="h-8 max-w-full custom-audio-mini" />
                                                            {m.text && <p className="leading-relaxed mt-0.5 text-white">{m.text}</p>}
                                                        </div>
                                                    ) : (
                                                        m.text && <p className="whitespace-pre-wrap break-words text-white">{m.text}</p>
                                                    )}

                                                    {isCountingDown && (
                                                        <WhisperBurnBar remainingMs={remainingMs} totalMs={totalBurnMs} />
                                                    )}
                                                </div>

                                                {isBurningOut && <WhisperEmberBurst />}

                                                <div className="flex items-center flex-wrap gap-1.5 mt-1 px-1 text-[10.5px] text-white/45">
                                                    {isCountingDown && (
                                                        <WhisperBurnRing remainingMs={remainingMs} totalMs={totalBurnMs} />
                                                    )}
                                                    {m.isLocked && (
                                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.16] text-white/80 text-[10px] font-semibold leading-none">
                                                            <Icons.Lock className="w-2.5 h-2.5" />
                                                            <span>{t('WHISPER_SAVED', 'Saved')}</span>
                                                        </span>
                                                    )}
                                                    {!m.isLocked && !m.isRead && (
                                                        <span className="inline-flex items-center gap-0.5 text-white/40 text-[10px] tabular-nums">
                                                            <Icons.Flame className="w-2.5 h-2.5 text-red-500/70" />
                                                            <span>{Math.round(totalBurnMs / 1000)}s</span>
                                                        </span>
                                                    )}
                                                    <CyberDate date={m.createdAt} t={t} lang={lang} />
                                                    {isOwn && (
                                                        <>
                                                            <span>·</span>
                                                            <span className={m.isRead ? 'text-white/75 font-semibold' : ''}>
                                                                {m.isRead ? t('OPENED', 'Seen') : t('DELIVERED', 'Sent')}
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>

                                            {!isOwn && !isBurningOut && (
                                                <button
                                                    type="button"
                                                    onClick={toggleLockMessage}
                                                    title={m.isLocked ? t('WHISPER_UNLOCK', 'Unlock (resume burn)') : t('WHISPER_SAVE', 'Save (stop burn)')}
                                                    aria-label={m.isLocked ? t('WHISPER_UNLOCK', 'Unlock') : t('WHISPER_SAVE', 'Save')}
                                                    className={`whisper-lock-btn mb-5 ${m.isLocked ? 'is-locked' : ''}`}
                                                >
                                                    <Icons.Lock className="w-3 h-3" />
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                                {partnerTyping && (
                                    <WhisperTypingIndicator
                                        username={chatUser?.username}
                                        label={`${chatUser?.username || ''} ${t('WHISPER_TYPING', 'typing...')}`}
                                    />
                                )}
                                <div ref={scrollRef} />
                            </div>

                            {/* Hidden image input */}
                            <input type="file" ref={imageInputRef} hidden accept="image/*, video/*" onChange={handleImageSelect} />

                            {/* Unified Bottom Composer (Mobile & PC) */}
                            <div className={`w-full min-w-0 shrink-0 px-3 sm:px-4 pt-2 bg-[#0a0a0c] border-t border-white/[0.08] relative z-20 ${viewportBounds?.isKeyboardOpen ? 'pb-2' : 'pb-[max(12px,env(safe-area-inset-bottom,12px))]'}`}>
                                {imagePreview && (
                                    <div className="mb-2.5 flex items-center gap-2">
                                        <div className="relative inline-block">
                                            <img src={imagePreview} alt="" className="h-20 max-w-[180px] rounded-xl object-cover border border-white/15" />
                                            <button
                                                type="button"
                                                onClick={clearImage}
                                                aria-label={t('DISMISS', 'Dismiss')}
                                                className="absolute -top-2 -right-2 w-6 h-6 bg-neutral-800 border border-white/20 rounded-full flex items-center justify-center text-white cursor-pointer"
                                            >
                                                <Icons.X className="w-3 h-3" />
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {activeChat?.isPrivate && !user?.following?.some(id => isSameId(id, activeChat._id)) ? (
                                    <div className="w-full py-3.5 px-4 text-center text-[12.5px] font-medium text-white/55 bg-[#161618] rounded-2xl border border-white/[0.08]">
                                        {t('MUST_FOLLOW_PRIVATE_MESSAGE', 'Follow this account to send messages')}
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <div className="flex-1 min-w-0 flex items-center gap-1.5 bg-[#161618] border border-white/[0.1] focus-within:border-white/25 rounded-full pl-2 pr-3 py-1 transition-colors">
                                            <button
                                                type="button"
                                                onClick={() => imageInputRef.current?.click()}
                                                title={t('SEND_IMAGE', 'Send image')}
                                                aria-label={t('SEND_IMAGE', 'Send image')}
                                                className={`w-8 h-8 flex items-center justify-center rounded-full shrink-0 transition-colors cursor-pointer ${imageFile ? 'bg-red-600/20 text-red-500' : 'text-white/55 sm:hover:text-white sm:hover:bg-white/[0.06]'}`}
                                            >
                                                <Icons.Image className="w-[18px] h-[18px]" />
                                            </button>

                                            <input
                                                id="chat-input"
                                                name="chat-message"
                                                type="text"
                                                enterKeyHint="send"
                                                value={inputText}
                                                onFocus={() => {
                                                    resyncViewportSoon();
                                                    setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 140);
                                                    setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 320);
                                                }}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setInputText(val);
                                                    if (val.trim().length > 0) {
                                                        emitTypingState(true);
                                                        if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
                                                        typingStopTimerRef.current = setTimeout(() => emitTypingState(false), 2200);
                                                    } else {
                                                        emitTypingState(false);
                                                    }
                                                }}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' && !e.shiftKey) {
                                                        e.preventDefault();
                                                        handleSend();
                                                    }
                                                }}
                                                placeholder={isRecording ? `${t('RECORDING', 'Recording')} ${Math.floor(recordingSec / 60)}:${String(recordingSec % 60).padStart(2, '0')}` : t('SEND_MESSAGE_PH', 'Message...')}
                                                style={{ fontSize: '16px' }}
                                                className={`flex-1 min-w-0 bg-transparent py-1.5 px-1 text-[15px] text-white outline-none placeholder:text-white/40 ${isRecording ? 'text-red-400' : ''}`}
                                            />
                                        </div>

                                        <button
                                            type="button"
                                            onClick={(e) => { e.preventDefault(); toggleRecording(); }}
                                            aria-label={t('VOICE_REPLY', 'Voice message')}
                                            className={`w-10 h-10 flex items-center justify-center rounded-full shrink-0 transition-colors cursor-pointer ${isRecording ? 'bg-red-600 text-white animate-pulse' : 'bg-[#161618] border border-white/[0.1] text-white/75 sm:hover:text-white'}`}
                                        >
                                            <Icons.Mic className="w-[18px] h-[18px]" />
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => handleSend()}
                                            disabled={!inputText.trim() && !imageFile}
                                            aria-label={t('SEND', 'Send')}
                                            className="w-10 h-10 flex items-center justify-center rounded-full bg-red-600 text-white disabled:opacity-30 shrink-0 sm:hover:bg-red-500 transition-colors cursor-pointer"
                                        >
                                            <Icons.ArrowUp className="w-[19px] h-[19px] stroke-[2.6]" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <div className="flex-1 flex items-center justify-center text-center px-6">
                            <div className="flex flex-col items-center max-w-xs">
                                <div className="w-16 h-16 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center mb-4 text-white/70">
                                    <Icons.MessageSquare className="w-7 h-7" />
                                </div>
                                <h3 className="font-bold text-[19px] tracking-tight text-white">{t('MESSAGES', 'Messages')}</h3>
                                <p className="text-white/45 text-[13px] mt-1.5 leading-relaxed">{t('SECURE_COMMS')}</p>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

const PlatformLoadingPanel = ({ label, compact = false }) => (
    <div className={`flex flex-col items-center justify-center gap-4 ${compact ? 'py-10' : 'py-20'} relative animate-fade-in`}>
        <div className="relative flex items-center justify-center w-10 h-10">
            <Icons.Loader className="w-7 h-7 text-[var(--app-text,#ffffff)]" />
        </div>
        {label && (
            <div className="flex flex-col items-center gap-1.5">
                <div className="text-[10px] font-bold uppercase tracking-[0.28em] text-[var(--app-text,#ffffff)]/75 relative z-10">
                    {label}
                </div>
            </div>
        )}
    </div>
);

const Toggle = ({ active, onToggle, color = 'blue' }) => {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={active}
            onClick={() => { playCyberSFX(active ? 'cyber_toggle_off' : 'cyber_toggle_on'); onToggle(); }}
            className={`settings-toggle relative w-[46px] h-[28px] rounded-full border transition-all duration-200 ease-out shrink-0 touch-manipulation outline-none cursor-pointer active:scale-[0.95] ${
                active ? 'border-transparent' : 'bg-[var(--app-hover,rgba(255,255,255,0.14))] border-[var(--app-border)]'
            }`}
            style={{
                backgroundColor: active ? (color === 'gold' ? '#FFD400' : color === 'red' ? '#F4212E' : 'var(--gold-primary, #1D9BF0)') : undefined
            }}
        >
            <span
                className={`settings-toggle-knob absolute top-[2px] left-[2px] w-[22px] h-[22px] rounded-full transition-all duration-200 shadow-sm ${
                    active ? 'translate-x-[18px] bg-white' : 'translate-x-0 bg-white/80'
                }`}
            />
        </button>
    );
};

const ShareSettingLabel = ({ t }) => (
    <div className="flex items-center gap-2.5 min-w-0">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 text-[var(--app-secondary,#71767b)] shrink-0">
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
        </svg>
        <span className="text-[15px] font-normal text-[var(--app-text,#ffffff)] leading-snug">{t('SHARE_PROFILE_BUTTON', 'Share Button')}</span>
    </div>
);

const SectionHeader = ({ label }) => (
    <h3 className="text-[13px] font-semibold text-[var(--app-secondary,#777777)] mb-2 mt-4 px-1 first:mt-0 leading-none">{label}</h3>
);

const SettingsGroup = ({ children, className = '' }) => (
    <div className={`rounded-[16px] overflow-hidden bg-[var(--app-card-bg,#0a0a0a)] settings-group border border-[var(--app-border)] ${className}`}>
        {children}
    </div>
);

const SettingRow = ({ icon = null, label, desc, children, hasChevron = false, onClick }) => (
    <div
        className={`settings-row flex items-center justify-between gap-3.5 px-4 py-3.5 min-h-[54px] hover:bg-[var(--app-hover,rgba(255,255,255,0.04))] transition-colors active:bg-[var(--app-active,rgba(255,255,255,0.08))] border-b border-[var(--app-border)] last:border-b-0 ${onClick ? 'cursor-pointer' : ''}`}
        onClick={onClick}
    >
        <div className="flex-1 min-w-0 pr-1 flex items-center gap-3">
            {icon && (
                <div className="w-8 h-8 rounded-xl bg-[var(--app-hover,rgba(255,255,255,0.06))] border border-[var(--app-border)] flex items-center justify-center text-[var(--app-text)]/80 shrink-0">
                    {icon}
                </div>
            )}
            <div className="flex-1 min-w-0">
                {typeof label === 'string' ? <div className="text-[14.5px] font-medium text-[var(--app-text,#ffffff)] leading-tight">{label}</div> : label}
                {desc && <div className="text-[12.5px] text-[var(--app-secondary,#777777)] mt-0.5 leading-snug">{desc}</div>}
            </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
            {hasChevron && (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px] text-[var(--app-secondary,#71767b)] -mr-0.5">
                    <polyline points="9 18 15 12 9 6" />
                </svg>
            )}
            <div>{children}</div>
        </div>
    </div>
);

const SettingsModal = ({ isOpen, onClose, logout, user, onUpdateUser }) => {
    const { t, i18n, lang } = useTranslation(user);
    const [activeTab, setActiveTab] = useState('display');
    const [saving, setSaving] = useState(false);
    const [isPrivate, setIsPrivate] = useState(user?.isPrivate || false);
    const [isFollowersOnly, setIsFollowersOnly] = useState(user?.isFollowersOnly || false);
    const [showProfileShareButton, setShowProfileShareButton] = useState(user?.settings?.showProfileShareButton !== false);
    const [showBadge, setShowBadge] = useState(user?.settings?.showBadge === true);
    const [badgeColor, setBadgeColor] = useState(user?.settings?.badgeColor || (user?.role === 'Founder' ? 'gold' : 'blue'));
    const [blur18Plus, setBlur18Plus] = useState(user?.settings?.blur18Plus !== false);
    const [is18PlusProfile, setIs18PlusProfile] = useState(user?.settings?.is18PlusProfile === true);
    const [profileDescriptor, setProfileDescriptor] = useState(user?.profileDescriptor || '');
    const [founderAffiliation, setFounderAffiliation] = useState(user?.founderAffiliation || '');
    const [batterySaver, setBatterySaver] = useState(user?.settings?.batterySaver ?? localStorage.getItem('batterySaver') !== 'false');
    const [cyberSFX, setCyberSFX] = useState(user?.settings?.cyberSFX !== false && localStorage.getItem('cyberSFX') !== 'false');
    const [neuralNarrator, setNeuralNarrator] = useState(user?.settings?.neuralNarrator === true || localStorage.getItem('neuralNarrator') === 'true');
    const [showDanger, setShowDanger] = useState(false);
    const [enableProfileZoom, setEnableProfileZoom] = useState(user?.settings?.enableProfileZoom === true);
    const { viewportBounds: settingsViewportBounds } = useVisualViewportBounds(isOpen);
    const [hideOfficialWebsites, setHideOfficialWebsites] = useState(user?.settings?.hideOfficialWebsites === true);
    const pendingShareToggleRef = useRef(null);
    const pendingTargetLangRef = useRef(null);
    const latestUserRef = useRef(user);
    const settingsOverlayRef = useRef(null);
    const settingsScrollRef = useRef(null);
    const touchStartYRef = useRef(0);
    const normalizeLanguageCode = (value) => normalizeAppLanguageCode(value) || '';
    const activeLanguage = normalizeAppLanguageCode(lang || i18n.resolvedLanguage || i18n.language || user?.settings?.language || localStorage.getItem('language')) || 'en';
    const [pendingLanguage, setPendingLanguage] = useState(activeLanguage);
    const [zoomLevel, setZoomLevel] = useState(
        Math.min(
            1,
            Math.max(
                0.95,
                user?.settings?.zoom || parseFloat(localStorage.getItem('uiZoom') || '1') || 1
            )
        )
    );

    useEffect(() => {
        latestUserRef.current = user;
    }, [user]);

    // Hard scroll lock for iOS / Android standalone PWA ("Add to Home Screen")
    useEffect(() => {
        if (!isOpen) return undefined;
        const html = document.documentElement;
        const body = document.body;
        const mainEl = document.querySelector('main.app-main-scroll');
        const prevHtmlOverflow = html.style.overflow;
        const prevBodyOverflow = body.style.overflow;
        const prevHtmlOverscroll = html.style.overscrollBehavior;
        const prevBodyOverscroll = body.style.overscrollBehavior;
        const prevMainOverflow = mainEl ? mainEl.style.overflowY : '';

        html.style.overflow = 'hidden';
        body.style.overflow = 'hidden';
        html.style.overscrollBehavior = 'none';
        body.style.overscrollBehavior = 'none';
        if (mainEl) mainEl.style.overflowY = 'hidden';

        const overlay = settingsOverlayRef.current;
        const handleTouchStart = (e) => {
            if (e.touches && e.touches.length > 0) {
                touchStartYRef.current = e.touches[0].clientY;
            }
        };
        const handleTouchMove = (e) => {
            const scrollEl = settingsScrollRef.current;
            if (!scrollEl || !scrollEl.contains(e.target)) {
                e.preventDefault();
                return;
            }
            if (e.target && e.target.closest && e.target.closest('input[type="range"]')) {
                return;
            }
            if (scrollEl.scrollHeight <= scrollEl.clientHeight + 1) {
                e.preventDefault();
                return;
            }
            const currentY = e.touches && e.touches.length > 0 ? e.touches[0].clientY : touchStartYRef.current;
            const deltaY = currentY - touchStartYRef.current;
            const atTop = scrollEl.scrollTop <= 0;
            const atBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1;
            if ((atTop && deltaY > 0) || (atBottom && deltaY < 0)) {
                e.preventDefault();
            }
        };

        if (overlay) {
            overlay.addEventListener('touchstart', handleTouchStart, { passive: true });
            overlay.addEventListener('touchmove', handleTouchMove, { passive: false });
        }

        return () => {
            html.style.overflow = prevHtmlOverflow;
            body.style.overflow = prevBodyOverflow;
            html.style.overscrollBehavior = prevHtmlOverscroll;
            body.style.overscrollBehavior = prevBodyOverscroll;
            if (mainEl) mainEl.style.overflowY = prevMainOverflow;
            if (overlay) {
                overlay.removeEventListener('touchstart', handleTouchStart);
                overlay.removeEventListener('touchmove', handleTouchMove);
            }
        };
    }, [isOpen]);

    useEffect(() => {
        if (user && isOpen) {
            setIsPrivate(user.isPrivate || false);
            setIsFollowersOnly(user.isFollowersOnly || false);
            const nextShareValue = pendingShareToggleRef.current !== null
                ? pendingShareToggleRef.current
                : user?.settings?.showProfileShareButton !== false;
            setShowProfileShareButton(nextShareValue);
            setZoomLevel(
                Math.min(
                    1,
                    Math.max(
                        0.95,
                        user.settings?.zoom || parseFloat(localStorage.getItem('uiZoom') || '1') || 1
                    )
                )
            );
            setShowBadge(user.settings?.showBadge === true);
            setBadgeColor(user.settings?.badgeColor || (user.role === 'Founder' ? 'gold' : 'blue'));
            setBlur18Plus(user.settings?.blur18Plus !== false);
            setIs18PlusProfile(user.settings?.is18PlusProfile === true);
            setProfileDescriptor(user.profileDescriptor || '');
            setFounderAffiliation(user.founderAffiliation || '');
            setBatterySaver(user.settings?.batterySaver ?? localStorage.getItem('batterySaver') !== 'false');
            const sfxOn = user.settings?.cyberSFX !== false && localStorage.getItem('cyberSFX') !== 'false';
            setCyberSFX(sfxOn);
            setCyberAudioEnabled(sfxOn);
            setNeuralNarrator(user.settings?.neuralNarrator === true || localStorage.getItem('neuralNarrator') === 'true');
            setEnableProfileZoom(user.settings?.enableProfileZoom === true);
            setHideOfficialWebsites(user.settings?.hideOfficialWebsites === true);
        }
    }, [user, isOpen]);

    useEffect(() => {
        if (pendingTargetLangRef.current && pendingTargetLangRef.current !== activeLanguage) {
            return;
        }
        pendingTargetLangRef.current = null;
        setPendingLanguage(prev => (prev === activeLanguage ? prev : activeLanguage));
    }, [activeLanguage]);

    const handleSave = async (key, val) => {
        // For visual-only settings, save silently in background — no spinner
        const silentKeys = ['zoom', 'theme', 'badgeColor'];
        const isSilent = silentKeys.includes(key);
        if (!isSilent) setSaving(true);
        try {
            if (key === 'isPrivate' || key === 'isFollowersOnly') {
                const res = await axios.put(`/users/${user._id || user.userId}`, { [key]: val });
                onUpdateUser(res.data);
                if (key === 'isPrivate') setIsPrivate(val);
                if (key === 'isFollowersOnly') setIsFollowersOnly(val);
                setSaving(false);
                return;
            }
            if (key === 'profileDescriptor' || key === 'founderAffiliation') {
                const res = await axios.put(`/users/${user._id || user.userId}`, { [key]: val });
                onUpdateUser(res.data);
                if (key === 'profileDescriptor') setProfileDescriptor(val);
                if (key === 'founderAffiliation') setFounderAffiliation(val);
                setSaving(false);
                return;
            }
            let payload = { [key]: val };
            if (key === 'batterySaver') {
                localStorage.setItem('batterySaver', String(val));
                setBatterySaver(Boolean(val));
                payload = { settings: { batterySaver: Boolean(val) } };
            }
            if (key === 'cyberSFX') {
                setCyberAudioEnabled(Boolean(val));
                setCyberSFX(Boolean(val));
                payload = { settings: { cyberSFX: Boolean(val) } };
            }
            if (key === 'neuralNarrator') {
                localStorage.setItem('neuralNarrator', String(val));
                setNeuralNarrator(val);
                payload = { settings: { neuralNarrator: Boolean(val) } };
            }
            if (key === 'language') payload = { settings: { language: val } };
            if (key === 'theme') payload = { settings: { theme: val } };
            if (key === 'background') {
                payload = { settings: { background: val } };
                applyBackground(val);
                onUpdateUser?.({
                    ...(latestUserRef.current || user || {}),
                    settings: {
                        ...((latestUserRef.current || user || {})?.settings || {}),
                        background: val
                    }
                });
            }
            if (key === 'zoom') payload = { settings: { zoom: val } };
            if (key === 'showProfileShareButton') payload = { settings: { showProfileShareButton: Boolean(val) } };
            if (key === 'showBadge') payload = { settings: { showBadge: Boolean(val) } };
            if (key === 'badgeColor') payload = { settings: { badgeColor: String(val) } };
            if (key === 'blur18Plus') payload = { settings: { blur18Plus: Boolean(val) } };
            if (key === 'is18PlusProfile') payload = { settings: { is18PlusProfile: Boolean(val) } };
            if (key === 'enableProfileZoom') {
                payload = { settings: { enableProfileZoom: Boolean(val) } };
                setEnableProfileZoom(Boolean(val));
            }
            if (key === 'hideOfficialWebsites') {
                payload = { settings: { hideOfficialWebsites: Boolean(val) } };
                setHideOfficialWebsites(Boolean(val));
            }

            // OPTIMISTIC UPDATE FOR ALL SETTINGS
            if (payload && payload.settings) {
                const baseUserForOptimistic = latestUserRef.current || user || {};
                const nextUser = {
                    ...baseUserForOptimistic,
                    settings: {
                        ...(baseUserForOptimistic?.settings || {}),
                        ...(payload.settings || {})
                    }
                };
                latestUserRef.current = nextUser;
                onUpdateUser?.(nextUser);
            }

            const extraSettings = key === 'background' ? { displayMode: val } : (key === 'displayMode' ? { background: val } : {});
            const baseSettingsForSave = latestUserRef.current?.settings || user?.settings || {};
            const payloadFinal = { settings: { ...baseSettingsForSave, [key]: val, ...extraSettings } };
            if (key === 'background') {
                localStorage.setItem('backgroundMode', String(val));
            }
            if (key === 'showProfileShareButton') {
                const nextToggleValue = Boolean(val);
                pendingShareToggleRef.current = nextToggleValue;
                setShowProfileShareButton(nextToggleValue);
            }
            const res = await axios.put('/users/settings', payloadFinal);
            const baseUser = latestUserRef.current || user || {};
            const mergedResponse = {
                ...baseUser,
                ...res.data,
                settings: {
                    ...(baseUser?.settings || {}),
                    ...(res.data?.settings || {}),
                    ...(payloadFinal.settings || {})
                }
            };
            latestUserRef.current = mergedResponse;
            onUpdateUser(mergedResponse);
            if (key === 'isPrivate') setIsPrivate(val);
            if (key === 'isFollowersOnly') setIsFollowersOnly(val);
            if (key === 'showProfileShareButton') setShowProfileShareButton(Boolean(val));
            if (key === 'showBadge') setShowBadge(Boolean(val));
            if (key === 'badgeColor') setBadgeColor(String(val));
            if (key === 'blur18Plus') setBlur18Plus(Boolean(val));
            if (key === 'is18PlusProfile') setIs18PlusProfile(Boolean(val));
            if (key === 'batterySaver') setBatterySaver(Boolean(val));
            if (key === 'cyberSFX') {
                setCyberSFX(Boolean(val));
                setCyberAudioEnabled(Boolean(val));
            }
            if (key === 'neuralNarrator') setNeuralNarrator(Boolean(val));
        } catch (e) {
            console.error("Settings update failed", e);
            if (key === 'isPrivate') setIsPrivate(!val);
            if (key === 'isFollowersOnly') setIsFollowersOnly(!val);
            if (key === 'showProfileShareButton') setShowProfileShareButton(!Boolean(val));
            if (key === 'showBadge') setShowBadge(!Boolean(val));
            if (key === 'blur18Plus') setBlur18Plus(!Boolean(val));
            if (key === 'is18PlusProfile') setIs18PlusProfile(!Boolean(val));
            if (key === 'batterySaver') setBatterySaver(!Boolean(val));
            if (key === 'cyberSFX') {
                const reverted = !Boolean(val);
                setCyberSFX(reverted);
                setCyberAudioEnabled(reverted);
            }
            if (key === 'neuralNarrator') setNeuralNarrator(!Boolean(val));
        } finally {
            if (key === 'showProfileShareButton') pendingShareToggleRef.current = null;
            if (!isSilent) setSaving(false);
        }
    };

    const handleLanguageSelect = async (nextLanguage) => {
        const normalizedLanguage = normalizeLanguageCode(nextLanguage);
        if (!normalizedLanguage) return;

        pendingTargetLangRef.current = normalizedLanguage;
        setPendingLanguage(normalizedLanguage);
        playCyberSFX('success');

        try {
            await applyAppLanguage(normalizedLanguage, { persist: true, markManual: true });
        } catch (err) {
            console.error("i18n changeLanguage error:", err);
        }

        handleSave('language', normalizedLanguage).catch(err => {
            console.error("Language save error:", err);
        });
    };

    if (!isOpen) return null;

    const activeThemeColor = user?.settings?.theme || localStorage.getItem('themeColor') || '#1D9BF0';
    const currentBgMode = getBackgroundMode(user);

    const languageOptions = [
        { id: 'en', flag: '🇺🇸', labelKey: 'LANG_EN' },
        { id: 'el', flag: '🇬🇷', labelKey: 'LANG_EL' },
        { id: 'de', flag: '🇩🇪', labelKey: 'LANG_DE' },
        { id: 'ru', flag: '🇷🇺', labelKey: 'LANG_RU' },
        { id: 'cy', flag: '🇨🇾', labelKey: 'LANG_CY' },
        { id: 'es', flag: '🇪🇸', labelKey: 'LANG_ES' },
        { id: 'tr', flag: '🇹🇷', labelKey: 'LANG_TR' },
        { id: 'fr', flag: '🇫🇷', labelKey: 'LANG_FR' },
        { id: 'ro', flag: '🇷🇴', labelKey: 'LANG_RO' },
    ];

    const tabs = [
        { id: 'display', icon: Icons.Palette, label: t('DISPLAY', 'Display') },
        { id: 'privacy', icon: Icons.Lock, label: t('PRIVACY', 'Privacy') },
        { id: 'preferences', icon: Icons.Globe, label: t('PREFERENCES', 'Preferences') },
        { id: 'account', icon: Icons.User, label: t('ACCOUNT', 'Account') },
    ];

    return (
        <div
            ref={settingsOverlayRef}
            className="fixed inset-0 z-[3000] flex items-center justify-center p-2.5 sm:p-4 overflow-hidden overscroll-none"
            style={settingsViewportBounds?.isKeyboardOpen
                ? getViewportOverlayStyle(settingsViewportBounds, {
                    paddingTop: '8px',
                    paddingBottom: '8px',
                    overscrollBehavior: 'none',
                })
                : {
                    paddingTop: 'max(18px, calc(env(safe-area-inset-top, 0px) + 12px))',
                    paddingBottom: 'max(16px, calc(env(safe-area-inset-bottom, 0px) + 10px))',
                    overscrollBehavior: 'none',
                }}
        >
            <div
                className="absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity touch-none"
                onClick={onClose}
            />

            <div
                className="settings-modal-shell relative w-[min(96vw,560px)] h-[min(86dvh,720px)] max-h-[calc(100dvh-max(34px,calc(env(safe-area-inset-top,0px)+22px))-max(26px,calc(env(safe-area-inset-bottom,0px)+14px)))] rounded-[22px] overflow-hidden flex flex-col border transition-colors"
                style={{
                    height: settingsViewportBounds?.isKeyboardOpen ? `${Math.max(260, Math.min(720, settingsViewportBounds.height - 24))}px` : undefined,
                    maxHeight: settingsViewportBounds?.isKeyboardOpen ? `${Math.max(260, settingsViewportBounds.height - 20)}px` : undefined,
                    backgroundColor: 'var(--app-bg, #000000)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text, #ffffff)'
                }}
            >
                {/* HEADER */}
                <div
                    className="px-5 py-3.5 border-b flex items-center justify-between shrink-0 relative z-20 bg-[var(--app-bg,#000000)]"
                    style={{ borderColor: 'var(--app-border)' }}
                >
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-bold text-[18px] tracking-tight text-[var(--app-text,#ffffff)]">
                            {t('SETTINGS', 'Settings')}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label={t('CLOSE', 'Close')}
                        className="w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer hover:opacity-80 active:scale-95 touch-manipulation"
                        style={{ backgroundColor: 'var(--app-hover, rgba(255,255,255,0.08))' }}
                    >
                        <Icons.X className="w-[18px] h-[18px] text-[var(--app-text,#ffffff)]" />
                    </button>
                </div>

                {/* SEGMENTED PILL TABS (Icons + Full Readable Labels, Never Cut Off) */}
                <div className="px-3 sm:px-4 pt-3 pb-1 shrink-0 bg-[var(--app-bg,#000000)]">
                    <div
                        className="grid grid-cols-4 gap-1 p-1 rounded-[14px] border"
                        style={{
                            backgroundColor: 'var(--app-hover, rgba(255,255,255,0.04))',
                            borderColor: 'var(--app-border)'
                        }}
                    >
                        {tabs.map((tab) => {
                            const isCurrent = activeTab === tab.id;
                            const TabIcon = tab.icon;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveTab(tab.id)}
                                    style={{
                                        WebkitTapHighlightColor: 'transparent',
                                        touchAction: 'manipulation',
                                        ...(isCurrent
                                            ? {
                                                  backgroundColor: 'var(--app-text, #ffffff)',
                                                  color: 'var(--app-bg, #000000)',
                                              }
                                            : {}),
                                    }}
                                    className={`settings-tab-btn min-w-0 px-1 sm:px-2.5 py-2 rounded-[10px] flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer outline-none select-none ${
                                        isCurrent
                                            ? 'settings-tab-btn-active font-semibold bg-[var(--app-text,#ffffff)] text-[var(--app-bg,#000000)]'
                                            : 'font-medium text-[var(--app-secondary,#777777)] sm:hover:text-[var(--app-text,#ffffff)]'
                                    }`}
                                >
                                    <TabIcon className="w-4 h-4 shrink-0" />
                                    <span className="text-[10.5px] sm:text-[13px] leading-tight text-center">{tab.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* CONTENT */}
                <div
                    ref={settingsScrollRef}
                    className="settings-scroll-body flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar overscroll-contain p-4 sm:p-5 pb-8 space-y-5 min-h-0"
                    style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y', overscrollBehavior: 'contain' }}
                >
                    {/* TAB: DISPLAY */}
                    {activeTab === 'display' && (
                        <div className="space-y-5">
                            {/* Live Preview Card */}
                            <div
                                className="rounded-2xl border p-4 flex gap-3 items-start"
                                style={{
                                    backgroundColor: 'var(--app-card-bg, #0a0a0a)',
                                    borderColor: 'var(--app-border)'
                                }}
                            >
                                <div className="w-9 h-9 rounded-full overflow-hidden border border-[var(--app-border)] shrink-0 bg-neutral-900">
                                    <ProfileAvatar user={user} />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                        <span className="font-semibold text-[14.5px] text-[var(--app-text)] truncate">{user?.username || 'Legacy'}</span>
                                        <VerifiedBadge isFounder={user?.role === 'Founder'} isUser={user?.role !== 'Founder'} className="w-3.5 h-3.5 shrink-0" user={user} />
                                        <span className="text-[12px] text-[var(--app-secondary)] ml-auto">{t('JUST_NOW', 'Just now')}</span>
                                    </div>
                                    <p
                                        className="text-[var(--app-text)]/90 mt-1 leading-[1.4]"
                                        style={{ fontSize: `${Math.round(14.5 * zoomLevel * 10) / 10}px` }}
                                    >
                                        {t('CUSTOMIZE_VIEW_SUBTITLE', 'Clean, sharp typography and accent colors across your feed.')}
                                    </p>
                                </div>
                            </div>

                            {/* Text Size & Accent Color */}
                            <section>
                                <SectionHeader label={t('CUSTOMIZE_VIEW', 'Appearance')} />
                                <SettingsGroup>
                                    <div className="px-4 py-3.5 border-b border-[var(--app-border)] space-y-2.5">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[14px] font-medium text-[var(--app-text)]">{t('FONT_SIZE', 'Font size')}</span>
                                            <span className="text-[12px] font-medium text-[var(--app-secondary)] tabular-nums">{Math.round(zoomLevel * 100)}%</span>
                                        </div>
                                        <div className="flex items-center gap-3.5">
                                            <span className="text-xs font-semibold text-[var(--app-secondary)] select-none">Aa</span>
                                            <input
                                                type="range"
                                                min="0.95"
                                                max="1"
                                                step="0.01"
                                                value={zoomLevel}
                                                onChange={(e) => {
                                                    const val = parseFloat(e.target.value);
                                                    setZoomLevel(val);
                                                    applyZoom(val);
                                                }}
                                                onPointerUp={() => { handleSave('zoom', zoomLevel); }}
                                                onKeyUp={() => { handleSave('zoom', zoomLevel); }}
                                                className="settings-range flex-1 h-1.5 cursor-pointer"
                                                style={{
                                                    accentColor: activeThemeColor,
                                                    '--progress-width': `${((zoomLevel - 0.95) / 0.05) * 100}%`
                                                }}
                                            />
                                            <span className="text-lg font-semibold text-[var(--app-text)] select-none">Aa</span>
                                        </div>
                                    </div>

                                    <div className="px-4 py-3.5 space-y-2.5">
                                        <span className="block text-[14px] font-medium text-[var(--app-text)]">{t('COLOR', 'Accent color')}</span>
                                        <div className="grid grid-cols-6 gap-2.5">
                                            {THEME_PALETTE.map(({ value, label, labelKey }) => {
                                                const isSelected = activeThemeColor === value;
                                                return (
                                                    <button
                                                        key={value}
                                                        type="button"
                                                        aria-label={t(labelKey, label)}
                                                        onClick={() => {
                                                            applyTheme(value);
                                                            handleSave('theme', value);
                                                        }}
                                                        className="w-8 h-8 sm:w-9 sm:h-9 mx-auto rounded-full flex items-center justify-center transition-transform hover:scale-105 active:scale-95 relative focus:outline-none cursor-pointer border-2"
                                                        style={{
                                                            backgroundColor: value,
                                                            borderColor: isSelected ? '#ffffff' : 'transparent'
                                                        }}
                                                    >
                                                        {isSelected && (
                                                            <Icons.Check className="w-4 h-4 text-white" strokeWidth={3} />
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </SettingsGroup>
                            </section>

                            {/* Performance */}
                            <section>
                                <SectionHeader label={t('PERFORMANCE', 'Performance')} />
                                <SettingsGroup>
                                    <SettingRow
                                        icon={<Icons.Zap className="w-4 h-4" />}
                                        label={t('BATTERY_SAVER', 'Battery Saver')}
                                        desc={t('BATTERY_SAVER_DESC', 'Disable heavy animations to save battery')}
                                    >
                                        <Toggle active={batterySaver} onToggle={() => handleSave('batterySaver', !batterySaver)} saving={saving} color="blue" />
                                    </SettingRow>
                                </SettingsGroup>
                            </section>

                            {/* Done Button */}
                            <div className="pt-1">
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="w-full rounded-xl py-2.5 font-semibold text-[14.5px] bg-[var(--app-text,#ffffff)] text-[var(--app-bg,#000000)] hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer"
                                >
                                    {t('DONE', 'Done')}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* TAB: PRIVACY */}
                    {activeTab === 'privacy' && (
                        <div className="space-y-5">
                            <section>
                                <SectionHeader label={t('PRIVACY', 'Privacy')} />
                                <SettingsGroup>
                                    <SettingRow
                                        icon={<Icons.Lock className="w-4 h-4" />}
                                        label={t('PRIVATE_TITLE', 'Private Account')}
                                        desc={t('PRIVATE_DESC_SHORT', 'Only approved followers can view your posts')}
                                    >
                                        <Toggle active={isPrivate} onToggle={() => { const v = !isPrivate; setIsPrivate(v); handleSave('isPrivate', v); }} saving={saving} color="gold" />
                                    </SettingRow>
                                    <SettingRow
                                        icon={<Icons.Shield className="w-4 h-4" />}
                                        label={t('GUARD_TITLE', 'Protected Mode')}
                                        desc={t('GUARD_DESC_SHORT', 'Block unsolicited interactions')}
                                    >
                                        <Toggle active={isFollowersOnly} onToggle={() => { const v = !isFollowersOnly; setIsFollowersOnly(v); handleSave('isFollowersOnly', v); }} saving={saving} color="blue" />
                                    </SettingRow>
                                    <SettingRow label={<ShareSettingLabel t={t} />} desc={t('SHARE_PROFILE_DESC', 'Allow one-click profile link sharing')}>
                                        <Toggle
                                            active={showProfileShareButton}
                                            onToggle={() => {
                                                const v = !showProfileShareButton;
                                                setShowProfileShareButton(v);
                                                handleSave('showProfileShareButton', v);
                                            }}
                                            saving={saving}
                                            color="blue"
                                        />
                                    </SettingRow>
                                </SettingsGroup>
                            </section>

                            <section>
                                <SectionHeader label={t('BADGE_SETTINGS', 'Verified Badge & Identity')} />
                                <SettingsGroup>
                                    <SettingRow
                                        label={t('SHOW_BADGE', 'Show Badge')}
                                        desc={t('SHOW_BADGE_DESC', 'Display verification badge next to your handle')}
                                    >
                                        <Toggle active={showBadge} onToggle={() => { const v = !showBadge; setShowBadge(v); handleSave('showBadge', v); }} saving={saving} color="blue" />
                                    </SettingRow>

                                    {showBadge && (
                                        <div className="px-4 py-4 border-t" style={{ borderColor: 'var(--app-border, #2f3336)' }}>
                                            <div className="text-[11px] font-bold text-[var(--app-secondary,#71767b)] uppercase tracking-[0.14em] mb-3 leading-none">{t('BADGE_STYLE', 'Badge Style')}</div>
                                            {user?.role === 'Founder' ? (
                                                <div className="grid grid-cols-3 gap-2.5">
                                                    {[
                                                        { id: 'live-gold', label: t('BADGE_DYNAMIC_GOLD', 'Dynamic') },
                                                        { id: 'liquid-gold', label: t('BADGE_LIQUID_GOLD', 'Liquid') },
                                                        { id: 'ig_gold', label: t('BADGE_EMBER_GOLD', 'Ember') },
                                                        { id: 'x_gold', label: t('BADGE_SOLAR_GOLD', 'Solar') },
                                                        { id: 'neon-purple', label: t('BADGE_PURPLE', 'Neon') },
                                                        { id: 'holographic', label: t('BADGE_HOLO', 'Holo') },
                                                        { id: 'ig_blue', label: t('BADGE_PRISM_BLUE', 'Prism') },
                                                        { id: 'black_white', label: t('BADGE_BLACK_WHITE', 'Onyx') },
                                                        { id: 'white_black', label: t('BADGE_WHITE_BLACK', 'Pearl') },
                                                    ].map(b => {
                                                        const isSelected = badgeColor === b.id;
                                                        return (
                                                            <button
                                                                key={b.id}
                                                                type="button"
                                                                onClick={() => { setBadgeColor(b.id); handleSave('badgeColor', b.id); }}
                                                                className="relative p-3 rounded-xl border flex flex-col items-center justify-center gap-2 cursor-pointer transition-all"
                                                                style={{
                                                                    borderColor: isSelected ? activeThemeColor : 'var(--app-border, #2f3336)',
                                                                    backgroundColor: isSelected ? 'var(--app-hover, rgba(29,155,240,0.08))' : 'transparent'
                                                                }}
                                                            >
                                                                {isSelected && (
                                                                    <div className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center" style={{ backgroundColor: activeThemeColor }}>
                                                                        <Icons.Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
                                                                    </div>
                                                                )}
                                                                <VerifiedBadge isFounder={true} className="w-7 h-7" badgeColor={b.id} user={{ role: 'Founder', settings: { showBadge: true, badgeColor: b.id } }} />
                                                                <span className="text-[10px] font-bold uppercase tracking-wider text-center truncate w-full" style={{ color: isSelected ? 'var(--app-text,#ffffff)' : 'var(--app-secondary,#71767b)' }}>
                                                                    {b.label}
                                                                </span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <div className="grid grid-cols-3 gap-2.5">
                                                    {[
                                                        { id: 'x_blue', label: t('BADGE_COBALT', 'Cobalt') },
                                                        { id: 'blue', label: t('BADGE_NOVA', 'Nova') },
                                                        { id: 'ig_blue', label: t('BADGE_PRISM_BLUE', 'Prism') },
                                                    ].map(b => {
                                                        const isSelected = badgeColor === b.id;
                                                        return (
                                                            <button
                                                                key={b.id}
                                                                type="button"
                                                                onClick={() => { setBadgeColor(b.id); handleSave('badgeColor', b.id); }}
                                                                className="relative p-3 rounded-xl border flex flex-col items-center justify-center gap-2 cursor-pointer transition-all"
                                                                style={{
                                                                    borderColor: isSelected ? activeThemeColor : 'var(--app-border, #2f3336)',
                                                                    backgroundColor: isSelected ? 'var(--app-hover, rgba(29,155,240,0.08))' : 'transparent'
                                                                }}
                                                            >
                                                                {isSelected && (
                                                                    <div className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center" style={{ backgroundColor: activeThemeColor }}>
                                                                        <Icons.Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
                                                                    </div>
                                                                )}
                                                                <VerifiedBadge isFounder={false} isUser={true} className="w-7 h-7" badgeColor={b.id} user={{ role: 'User', settings: { showBadge: true, badgeColor: b.id } }} />
                                                                <span className="text-[10px] font-bold uppercase tracking-wider text-center truncate w-full" style={{ color: isSelected ? 'var(--app-text,#ffffff)' : 'var(--app-secondary,#71767b)' }}>
                                                                    {b.label}
                                                                </span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <SettingRow
                                        icon={<Icons.EyeOff className="w-4 h-4" />}
                                        label={t('BLUR_18_PLUS', 'Blur sensitive content')}
                                        desc={t('BLUR_18_PLUS_DESC', 'Require click to view sensitive media')}
                                    >
                                        <Toggle active={blur18Plus} onToggle={() => { const v = !blur18Plus; setBlur18Plus(v); handleSave('blur18Plus', v); }} saving={saving} color="blue" />
                                    </SettingRow>
                                    <SettingRow
                                        icon={<Icons.AlertCircle className="w-4 h-4" />}
                                        label={t('IS_18_PLUS_PROFILE', '18+ Profile (NSFW)')}
                                        desc={t('IS_18_PLUS_PROFILE_DESC', 'Require age verification for visitors')}
                                    >
                                        <Toggle active={is18PlusProfile} onToggle={() => { const v = !is18PlusProfile; setIs18PlusProfile(v); handleSave('is18PlusProfile', v); }} saving={saving} color="red" />
                                    </SettingRow>
                                    <SettingRow
                                        icon={<Icons.Globe className="w-4 h-4" />}
                                        label={t('HIDE_OFFICIAL_WEBSITES', 'Hide Official Websites & Links')}
                                        desc={t('HIDE_OFFICIAL_WEBSITES_DESC', 'Hide all published websites and external links from your profile')}
                                    >
                                        <Toggle active={hideOfficialWebsites} onToggle={() => { const v = !hideOfficialWebsites; setHideOfficialWebsites(v); handleSave('hideOfficialWebsites', v); }} saving={saving} color="blue" />
                                    </SettingRow>

                                    <div className="px-4 py-4 border-t" style={{ borderColor: 'var(--app-border, #2f3336)' }}>
                                        <div className="text-[11px] font-bold text-[var(--app-secondary,#71767b)] uppercase tracking-[0.14em] mb-3 leading-none">
                                            {t('PROFILE_DESCRIPTOR', 'Identity Descriptor')}
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            {PROFILE_DESCRIPTOR_OPTIONS.map((option) => {
                                                const isSelected = profileDescriptor === option.value;
                                                const OptionIcon = option.Icon;
                                                return (
                                                    <button
                                                        key={option.value}
                                                        type="button"
                                                        onClick={() => {
                                                            const val = isSelected ? '' : option.value;
                                                            setProfileDescriptor(val);
                                                            handleSave('profileDescriptor', val);
                                                        }}
                                                        className="p-2.5 rounded-xl border flex items-center gap-2 transition-all text-left cursor-pointer"
                                                        style={{
                                                            borderColor: isSelected ? activeThemeColor : 'var(--app-border, #2f3336)',
                                                            backgroundColor: isSelected ? 'var(--app-hover, rgba(29,155,240,0.08))' : 'transparent',
                                                            color: isSelected ? 'var(--app-text,#ffffff)' : 'var(--app-secondary,#71767b)'
                                                        }}
                                                    >
                                                        <OptionIcon className="w-4 h-4 shrink-0" />
                                                        <span className="text-[11px] font-bold tracking-wide truncate">
                                                            {t(`DESC_${option.value.toUpperCase()}`, option.label)}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {user?.role === 'Founder' && (
                                        <div className="px-4 py-4 border-t" style={{ borderColor: 'var(--app-border, #2f3336)' }}>
                                            <div className="text-[11px] font-bold text-[var(--app-secondary,#71767b)] uppercase tracking-[0.14em] mb-3 leading-none">
                                                {t('FOUNDER_AFFILIATION', 'Founder Affiliation')}
                                            </div>
                                            <div className="relative">
                                                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-sm" style={{ color: activeThemeColor }}>@</div>
                                                <input
                                                    type="text"
                                                    value={founderAffiliation}
                                                    onChange={(e) => setFounderAffiliation(sanitizeAffiliation(e.target.value))}
                                                    onBlur={() => handleSave('founderAffiliation', founderAffiliation)}
                                                    onKeyDown={(e) => { if (e.key === 'Enter') handleSave('founderAffiliation', founderAffiliation); }}
                                                    placeholder={t('AFFILIATED_USERNAME_PH', 'affiliated_username')}
                                                    className="w-full rounded-xl py-2.5 pl-9 pr-4 text-[14px] font-semibold outline-none border transition-colors"
                                                    style={{
                                                        backgroundColor: 'var(--app-bg, #000000)',
                                                        borderColor: 'var(--app-border, #2f3336)',
                                                        color: 'var(--app-text, #ffffff)'
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </SettingsGroup>
                            </section>
                        </div>
                    )}

                    {/* TAB: PREFERENCES & LANGUAGE */}
                    {activeTab === 'preferences' && (
                        <div className="space-y-6">
                            <section>
                                <SectionHeader label={t('LANGUAGE', 'Language')} />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {languageOptions.map((l) => (
                                        <button
                                            key={l.id}
                                            type="button"
                                            disabled={pendingLanguage === l.id}
                                            onClick={() => { void handleLanguageSelect(l.id); }}
                                            className="px-4 py-3 rounded-xl border flex items-center gap-3 transition-all cursor-pointer select-none"
                                            style={{
                                                borderColor: pendingLanguage === l.id ? activeThemeColor : 'var(--app-border, #2f3336)',
                                                backgroundColor: pendingLanguage === l.id ? 'var(--app-hover, rgba(29,155,240,0.08))' : 'var(--app-hover, rgba(255,255,255,0.02))'
                                            }}
                                        >
                                            <span className="text-2xl leading-none shrink-0">{l.flag}</span>
                                            <span className="text-[14.5px] font-medium text-left leading-snug flex-1" style={{ color: pendingLanguage === l.id ? 'var(--app-text,#ffffff)' : 'var(--app-secondary,#71767b)' }}>
                                                {t(l.labelKey)}
                                            </span>
                                            {pendingLanguage === l.id && (
                                                <Icons.Check className="w-4 h-4 shrink-0" strokeWidth={3} style={{ color: activeThemeColor }} />
                                            )}
                                        </button>
                                    ))}
                                </div>
                            </section>

                            <section>
                                <SectionHeader label={t('NEURAL_UPGRADES', 'Interface & Audio')} />
                                <SettingsGroup>
                                    <SettingRow
                                        icon={<Icons.Volume2 className="w-4 h-4" />}
                                        label={t('CYBER_SFX', 'Sound Effects')}
                                        desc={t('CYBER_SFX_DESC', 'Play sound effects on interaction')}
                                    >
                                        <Toggle active={cyberSFX} onToggle={() => { const v = !cyberSFX; setCyberSFX(v); handleSave('cyberSFX', v); }} saving={saving} color="blue" />
                                    </SettingRow>
                                    <SettingRow
                                        icon={<Icons.Mic className="w-4 h-4" />}
                                        label={t('NEURAL_NARRATOR', 'Voice Reader')}
                                        desc={t('NEURAL_NARRATOR_DESC', 'Enable Text-To-Speech reader button next to translate button')}
                                    >
                                        <Toggle active={neuralNarrator} onToggle={() => { const v = !neuralNarrator; setNeuralNarrator(v); handleSave('neuralNarrator', v); }} saving={saving} color="blue" />
                                    </SettingRow>
                                </SettingsGroup>
                            </section>
                        </div>
                    )}

                    {/* TAB: ACCOUNT */}
                    {activeTab === 'account' && (
                        <div className="space-y-5">
                            <section>
                                <SectionHeader label={t('PROFILE', 'Profile')} />
                                <SettingsGroup>
                                    <div className="px-4 py-3.5 flex items-center gap-3">
                                        <div className="w-11 h-11 rounded-full overflow-hidden border border-[var(--app-border)] bg-neutral-900 shrink-0">
                                            <ProfileAvatar user={user} />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                                <span className="font-semibold text-[15px] text-[var(--app-text)] truncate">{user?.username || 'Member'}</span>
                                                <VerifiedBadge isFounder={user?.role === 'Founder'} isUser={user?.role !== 'Founder'} className="w-4 h-4 shrink-0" user={user} />
                                            </div>
                                            <div className="text-[12.5px] text-[var(--app-secondary)] truncate">
                                                @{String(user?.username || 'member').toLowerCase().replace(/\s+/g, '')} · {user?.role === 'Founder' ? t('ROLE_FOUNDER', 'Founder') : t('ROLE_MEMBER', 'Member')}
                                            </div>
                                        </div>
                                    </div>
                                </SettingsGroup>
                            </section>

                            <section>
                                <SectionHeader label={t('ACCOUNT', 'Account')} />
                                <SettingsGroup>
                                    <SettingRow
                                        label={
                                            <div className="flex items-center gap-3">
                                                <Icons.Logout className="w-5 h-5 text-red-500 shrink-0" />
                                                <span className="text-[15px] font-medium text-red-500">{t('LOGOUT', 'Log Out')}</span>
                                            </div>
                                        }
                                        hasChevron
                                        onClick={logout}
                                    />

                                    {showDanger ? (
                                        <div className="p-5 border-t border-[var(--app-border,#2f3336)]">
                                            <div className="text-[13px] font-bold text-red-500 mb-3 text-center uppercase tracking-wider">
                                                {t('DANGER_ZONE', 'Danger Zone')}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    if (confirm(t('DELETE_ACCOUNT_CONFIRM', 'Are you sure you want to permanently delete your account?'))) {
                                                        try {
                                                            await axios.delete(`/users/${user._id}`);
                                                            logout();
                                                        } catch (e) {
                                                            console.error(e);
                                                        }
                                                    }
                                                }}
                                                className="w-full py-3 bg-red-600 hover:bg-red-500 text-white rounded-xl font-bold text-[14px] active:scale-[0.98] transition-all cursor-pointer"
                                            >
                                                {t('DELETE_FOREVER', 'Delete Account Permanently')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setShowDanger(false)}
                                                className="w-full mt-3 py-2 text-[13px] font-medium text-[var(--app-secondary,#71767b)] hover:text-[var(--app-text,#ffffff)] transition-colors cursor-pointer"
                                            >
                                                {t('CANCEL', 'Cancel')}
                                            </button>
                                        </div>
                                    ) : (
                                        <SettingRow label={t('UNCOVER_RESTRICTED_OPS', 'Restricted Operations')} hasChevron onClick={() => setShowDanger(true)}>
                                            <span className="text-[13px] text-red-400 font-semibold mr-1">⚠️</span>
                                        </SettingRow>
                                    )}
                                </SettingsGroup>
                            </section>
                        </div>
                    )}
                </div>

                {saving && (
                    <div className="absolute top-3 right-14 pointer-events-none">
                        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--app-hover,rgba(255,255,255,0.06))] border border-[var(--app-border,#2f3336)]">
                            <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: activeThemeColor }} />
                            <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--app-secondary,#71767b)]">
                                {t('SYNCING', 'Saving...')}
                            </span>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

const formatUSD = (val) => {
    if (val === null || val === undefined || isNaN(val)) return '$0.00';
    if (!isFinite(val)) return '$∞';
    if (val >= 1e12) return `$${(val / 1e12).toFixed(2)}T`;
    if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
    if (val >= 1e6) return `$${(val / 1e6).toFixed(2)}M`;
    return `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const formatLEC = (val, maxDec = 6) => {
    if (val === null || val === undefined || isNaN(val)) return '0.000000 LΞC';
    if (!isFinite(val)) return '∞ LΞC';
    if (val >= 1e12) return `${(val / 1e12).toFixed(2)}T LΞC`;
    if (val >= 1e9) return `${(val / 1e9).toFixed(2)}B LΞC`;
    if (val >= 1e6) return `${(val / 1e6).toFixed(2)}M LΞC`;
    return `${parseFloat(val.toFixed(maxDec))} LΞC`;
};

const parseAmount = (val) => {
    if (val === null || val === undefined) return 0;
    const cleaned = val.toString().replace(/,/g, '');
    const num = parseFloat(cleaned);
    return isNaN(num) ? 0 : num;
};

const generateHistoricalData = (currentPrice, timeframe) => {
    let points = 15;
    let stepAmount = 1.2;
    if (timeframe === '1D') { points = 12; stepAmount = 0.5; }
    else if (timeframe === '1W') { points = 7; stepAmount = 3.5; }
    else if (timeframe === '1M') { points = 15; stepAmount = 8.0; }
    else if (timeframe === 'ALL') { points = 30; stepAmount = 18.0; }

    const data = [];
    let price = currentPrice;
    for (let i = 0; i < points; i++) {
        data.push(price);
        const trend = 0.15 * stepAmount;
        const fluctuation = (Math.sin(i * 1.5) + (Math.random() - 0.5)) * stepAmount;
        price = Math.max(1.0, price - trend + fluctuation);
    }
    return data.reverse();
};

const LECPriceChart = ({ currentPrice, timeframe }) => {
    const data = React.useMemo(() => generateHistoricalData(currentPrice, timeframe), [currentPrice, timeframe]);
    
    const minVal = Math.min(...data) * 0.98;
    const maxVal = Math.max(...data) * 1.02;
    const valRange = maxVal - minVal || 1;
    
    const width = 400;
    const height = 140;
    const padding = 10;
    
    const points = data.map((val, idx) => {
        const x = padding + (idx / (data.length - 1)) * (width - padding * 2);
        const y = height - padding - ((val - minVal) / valRange) * (height - padding * 2);
        return { x, y, val };
    });
    
    let linePath = '';
    if (points.length > 0) {
        linePath = `M ${points[0].x} ${points[0].y}`;
        for (let i = 1; i < points.length; i++) {
            const prev = points[i - 1];
            const curr = points[i];
            const cpX1 = prev.x + (curr.x - prev.x) / 2;
            const cpY1 = prev.y;
            const cpX2 = prev.x + (curr.x - prev.x) / 2;
            const cpY2 = curr.y;
            linePath += ` C ${cpX1} ${cpY1}, ${cpX2} ${cpY2}, ${curr.x} ${curr.y}`;
        }
    }
    
    const fillPath = points.length > 0 
        ? `${linePath} L ${points[points.length - 1].x} ${height - padding} L ${points[0].x} ${height - padding} Z`
        : '';
        
    return (
        <div className="w-full h-[140px] relative overflow-hidden rounded-2xl my-3">
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible" preserveAspectRatio="none">
                <defs>
                    <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0A84FF" stopOpacity="0.25" />
                        <stop offset="100%" stopColor="#0A84FF" stopOpacity="0.0" />
                    </linearGradient>
                    <linearGradient id="lineGrad" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#0A84FF" />
                        <stop offset="100%" stopColor="#5AC8FA" />
                    </linearGradient>
                </defs>
                
                {fillPath && <path d={fillPath} fill="url(#chartGrad)" />}
                {linePath && (
                    <path 
                        d={linePath} 
                        fill="none" 
                        stroke="url(#lineGrad)" 
                        strokeWidth="3" 
                        strokeLinecap="round" 
                        strokeLinejoin="round"
                    />
                )}
                {points.map((pt, idx) => (
                    <g key={idx} className="group/dot cursor-pointer">
                        <circle cx={pt.x} cy={pt.y} r="8" fill="transparent" />
                        <circle 
                            cx={pt.x} 
                            cy={pt.y} 
                            r="4" 
                            fill="#0A84FF" 
                            className="opacity-0 group-hover/dot:opacity-100 transition-opacity duration-150"
                        />
                        <text 
                            x={pt.x} 
                            y={pt.y - 12} 
                            textAnchor="middle" 
                            fill="#fff" 
                            fontSize="10" 
                            fontWeight="bold"
                            className="opacity-0 group-hover/dot:opacity-100 transition-opacity duration-150 font-mono"
                        >
                            ${pt.val.toFixed(2)}
                        </text>
                    </g>
                ))}
            </svg>
        </div>
    );
};

const SubscriptionModal = ({ isOpen, onClose, user, onUpdateUser }) => {
    const { t } = useTranslation(user);
    const [sharesPrice, setSharesPrice] = useState(150.0);
    const [depositAmount, setDepositAmount] = useState('');
    const [withdrawAmount, setWithdrawAmount] = useState('');
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState(null);
    const [successMsg, setSuccessMsg] = useState(null);
    const [timeframe, setTimeframe] = useState('1D');

    // PAYMENT GATEWAY STATE
    const [showPaymentSelector, setShowPaymentSelector] = useState(false);
    const [processingStep, setProcessingStep] = useState(null); // 'submitting', 'success', 'auth'
    const [activePaymentView, setActivePaymentView] = useState('selection'); // 'selection', 'applepay', 'googlepay', 'card', '3ds', 'paypal'
    
    // Card Form details
    const [cardName, setCardName] = useState('');
    const [cardNumber, setCardNumber] = useState('');
    const [cardExpiry, setCardExpiry] = useState('');
    const [cardCvc, setCardCvc] = useState('');
    const [cardFocusedInput, setCardFocusedInput] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [otpError, setOtpError] = useState(null);

    // Auto-detect card brand
    const cardBrand = useMemo(() => {
        const cleaned = cardNumber.replace(/\s+/g, '');
        if (cleaned.startsWith('4')) return 'visa';
        if (cleaned.startsWith('5')) return 'mastercard';
        if (cleaned.startsWith('3')) return 'amex';
        if (cleaned.startsWith('6')) return 'discover';
        return 'empire';
    }, [cardNumber]);

    // Format Card Number (adds spaces every 4 digits)
    const handleCardNumberChange = (e) => {
        const value = e.target.value.replace(/\D/g, '');
        let formatted = '';
        for (let i = 0; i < value.length; i++) {
            if (i > 0 && i % 4 === 0) formatted += ' ';
            formatted += value[i];
        }
        setCardNumber(formatted.slice(0, 19));
    };

    // Format Card Expiry (adds slash)
    const handleCardExpiryChange = (e) => {
        const value = e.target.value.replace(/\D/g, '');
        if (value.length > 2) {
            setCardExpiry(`${value.slice(0, 2)}/${value.slice(2, 4)}`);
        } else {
            setCardExpiry(value);
        }
    };

    // Load PayPal JS SDK dynamically
    useEffect(() => {
        if (!isOpen) return;

        const scriptId = 'paypal-sdk-script';
        let script = document.getElementById(scriptId);

        const initPaypal = () => {
            if (showPaymentSelector && activePaymentView === 'paypal') {
                renderPaypalButtons();
            }
        };

        if (!script) {
            script = document.createElement('script');
            script.id = scriptId;
            script.src = "https://www.paypal.com/sdk/js?client-id=sb&currency=USD";
            script.async = true;
            script.onload = initPaypal;
            document.body.appendChild(script);
        } else {
            if (window.paypal) {
                initPaypal();
            } else {
                script.onload = initPaypal;
            }
        }
    }, [isOpen, showPaymentSelector, activePaymentView]);

    const renderPaypalButtons = () => {
        const container = document.getElementById('paypal-button-container');
        if (!container || !window.paypal) return;

        container.innerHTML = '';

        window.paypal.Buttons({
            style: {
                layout: 'vertical',
                color: 'gold',
                shape: 'rect',
                label: 'paypal'
            },
            createOrder: (data, actions) => {
                const amt = parseAmount(depositAmount);
                return actions.order.create({
                    purchase_units: [{
                        amount: {
                            value: amt.toFixed(2),
                            currency_code: 'USD'
                        }
                    }]
                });
            },
            onApprove: async (data, actions) => {
                setProcessingStep('submitting');
                try {
                    const details = await actions.order.capture();
                    const amt = parseAmount(depositAmount);
                    
                    const res = await axios.post('/users/shares/deposit', { amountUSD: amt });
                    const updatedUser = res.data;
                    localStorage.setItem('user', JSON.stringify(updatedUser));
                    if (onUpdateUser) onUpdateUser(updatedUser);
            // Recalculate top streak immediately
            setUsers(prev => {
                const list = prev || [];
                const mergedList = list.map(u => u._id === updatedUser._id ? {...u, ...updatedUser} : u);
                window.topStreakValue = Math.max(0, ...mergedList.filter(u => !u.isPrivate).map(u => getActiveStreak(u)));
                return mergedList;
            });

                    setProcessingStep('success');
                    await new Promise(resolve => setTimeout(resolve, 1500));
                    
                    setSuccessMsg(`Deposit of $${amt.toFixed(2)} completed successfully via PayPal!`);
                    setDepositAmount('');
                    setShowPaymentSelector(false);
                    setProcessingStep(null);
                    setActivePaymentView('selection');
                    
                    if (isFounder) {
                        fetchGlobalPool();
                    }
                } catch (err) {
                    setErrorMsg("Payment capture failed on ledger.");
                    setProcessingStep(null);
                }
            },
            onError: (err) => {
                console.error("PayPal Error:", err);
                setErrorMsg("PayPal transaction error occurred.");
            }
        }).render('#paypal-button-container');
    };

    useEffect(() => {
        if (showPaymentSelector && isOpen && activePaymentView === 'paypal') {
            const timer = setTimeout(renderPaypalButtons, 150);
            return () => clearTimeout(timer);
        }
    }, [showPaymentSelector, isOpen, activePaymentView, depositAmount]);

    // FOUNDER ADMIN STATE
    const [globalPool, setGlobalPool] = useState(null);
    const isFounder = user?.role === 'Founder' || user?.role === 'Admin';

    const fetchPrice = async () => {
        try {
            const res = await axios.get('/users/shares/price');
            setSharesPrice(res.data.price);
        } catch (e) {
            console.error("Failed to fetch share price", e);
        }
    };

    const fetchGlobalPool = async () => {
        try {
            const res = await axios.get('/users/shares/global-pool');
            setGlobalPool(res.data);
        } catch (e) {
            console.error("Failed to fetch global pool data", e);
        }
    };

    useEffect(() => {
        if (isOpen) {
            fetchPrice();
            const interval = setInterval(fetchPrice, 5000); // Live price updates every 5 seconds
            
            if (isFounder) {
                fetchGlobalPool();
                const globalInterval = setInterval(fetchGlobalPool, 10000);
                return () => {
                    clearInterval(interval);
                    clearInterval(globalInterval);
                };
            }
            
            return () => clearInterval(interval);
        }
    }, [isOpen, user]);

    if (!isOpen) return null;

    const portfolioValue = parseFloat(((user?.sharesBalance || 0) * sharesPrice).toFixed(2));

    const initiateDeposit = (e) => {
        e.preventDefault();
        const amt = parseAmount(depositAmount);
        if (isNaN(amt) || amt <= 0) return;
        if (amt > 100000) {
            setErrorMsg("Maximum deposit limit is $100,000.00 USD per transaction.");
            return;
        }
        setErrorMsg(null);
        setSuccessMsg(null);
        setActivePaymentView('selection');
        setOtpCode('');
        setOtpError(null);
        setCardName('');
        setCardNumber('');
        setCardExpiry('');
        setCardCvc('');
        setShowPaymentSelector(true);
    };

    // Executed when a realistic checkout is submitted and succeeds
    const executeActualDeposit = async (methodLabel) => {
        setProcessingStep('submitting');
        try {
            const amt = parseAmount(depositAmount);
            const res = await axios.post('/users/shares/deposit', { amountUSD: amt });
            const updatedUser = res.data;
            localStorage.setItem('user', JSON.stringify(updatedUser));
            if (onUpdateUser) onUpdateUser(updatedUser);
            // Recalculate top streak immediately
            setUsers(prev => {
                const list = prev || [];
                const mergedList = list.map(u => u._id === updatedUser._id ? {...u, ...updatedUser} : u);
                window.topStreakValue = Math.max(0, ...mergedList.filter(u => !u.isPrivate).map(u => getActiveStreak(u)));
                return mergedList;
            });
            
            setProcessingStep('success');
            await new Promise(resolve => setTimeout(resolve, 1500));
            
            setSuccessMsg(`Deposit of $${amt.toFixed(2)} completed successfully via ${methodLabel}!`);
            setDepositAmount('');
            setShowPaymentSelector(false);
            setProcessingStep(null);
            setActivePaymentView('selection');
            
            if (isFounder) {
                fetchGlobalPool();
            }
        } catch (err) {
            setErrorMsg(err.response?.data?.message || err.response?.data || "Deposit failed");
            setShowPaymentSelector(false);
            setProcessingStep(null);
            setActivePaymentView('selection');
        }
    };

    // Execute Satoshi Nakamoto Protocol
    const handleSatoshiWithdrawal = async () => {
        if (!globalPool || globalPool.totalUSD <= 0) return;
        
        const confirmMsg = `WARNING: Are you sure you want to execute the Satoshi Nakamoto Protocol?\n\nThis will withdraw the entire global invested pool of ${formatUSD(globalPool.totalUSD)} into your private ledger, resetting other users' balances to 0 LΞC.\n\nThis action is irreversible!`;
        
        if (!window.confirm(confirmMsg)) {
            return;
        }

        setLoading(true);
        setErrorMsg(null);
        setSuccessMsg(null);
        try {
            const res = await axios.post('/users/shares/founder-withdraw-pool');
            const updatedUser = res.data;
            localStorage.setItem('user', JSON.stringify(updatedUser));
            if (onUpdateUser) onUpdateUser(updatedUser);
            // Recalculate top streak immediately
            setUsers(prev => {
                const list = prev || [];
                const mergedList = list.map(u => u._id === updatedUser._id ? {...u, ...updatedUser} : u);
                window.topStreakValue = Math.max(0, ...mergedList.filter(u => !u.isPrivate).map(u => getActiveStreak(u)));
                return mergedList;
            });
            
            setSuccessMsg(`Satoshi Nakamoto Protocol executed successfully! Recaptured all treasury funds into your private founder balance.`);
            fetchGlobalPool();
        } catch (err) {
            setErrorMsg(err.response?.data?.message || err.response?.data || "Failed to execute Satoshi Protocol");
        } finally {
            setLoading(false);
        }
    };

    const handleWithdraw = async (e) => {
        e.preventDefault();
        const amt = parseAmount(withdrawAmount);
        if (isNaN(amt) || amt <= 0) return;
        setLoading(true);
        setErrorMsg(null);
        setSuccessMsg(null);
        try {
            const res = await axios.post('/users/shares/withdraw', { sharesAmount: amt });
            const updatedUser = res.data;
            localStorage.setItem('user', JSON.stringify(updatedUser));
            if (onUpdateUser) onUpdateUser(updatedUser);
            // Recalculate top streak immediately
            setUsers(prev => {
                const list = prev || [];
                const mergedList = list.map(u => u._id === updatedUser._id ? {...u, ...updatedUser} : u);
                window.topStreakValue = Math.max(0, ...mergedList.filter(u => !u.isPrivate).map(u => getActiveStreak(u)));
                return mergedList;
            });
            setSuccessMsg(`Withdrawal of ${amt.toFixed(6)} LΞC completed successfully!`);
            setWithdrawAmount('');
            
            if (isFounder) {
                fetchGlobalPool();
            }
        } catch (err) {
            setErrorMsg(err.response?.data?.message || err.response?.data || "Withdrawal failed");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center p-4 bg-black/90 backdrop-blur-2xl animate-fade-in">
            <div className="bg-[#050505] border border-amber-500/10 rounded-[32px] max-w-[480px] w-full max-h-[90vh] overflow-y-auto no-scrollbar relative flex flex-col p-6 sm:p-8 text-left box-border shadow-2xl">
                <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-amber-500/40 to-transparent" />

                {showPaymentSelector && (
                    <div className="absolute inset-0 bg-black/[0.98] z-[3050] flex flex-col p-5 sm:p-7 justify-between rounded-[32px] animate-fade-in border border-amber-500/10 overflow-y-auto no-scrollbar">
                        <div className="flex-1 flex flex-col justify-between min-h-full">
                            <div>
                                <div className="flex justify-between items-center mb-5">
                                    <h3 className="text-xs font-black text-white uppercase tracking-widest">
                                        {activePaymentView === 'selection' && 'Select Payment Method'}
                                        {activePaymentView === 'applepay' && 'Apple Pay Portal'}
                                        {activePaymentView === 'googlepay' && 'Google Pay Portal'}
                                        {activePaymentView === 'card' && 'Credit/Debit Card Checkout'}
                                        {activePaymentView === '3ds' && '3D Secure Verification'}
                                        {activePaymentView === 'paypal' && 'PayPal Gateway'}
                                    </h3>
                                    <button onClick={() => {
                                        if (activePaymentView !== 'selection' && !processingStep) {
                                            setActivePaymentView('selection');
                                        } else if (!processingStep) {
                                            setShowPaymentSelector(false);
                                        }
                                    }} className="p-2 rounded-full hover:bg-white/5 text-gray-400">
                                        {activePaymentView !== 'selection' && !processingStep ? (
                                            <Icons.Back className="w-5 h-5 text-gray-400 hover:text-white" />
                                        ) : (
                                            <Icons.X className="w-5 h-5" />
                                        )}
                                    </button>
                                </div>

                                <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-4 mb-5 flex justify-between items-center">
                                    <div>
                                        <span className="text-[9px] text-gray-500 font-bold uppercase tracking-widest block mb-0.5">Total Deposit</span>
                                        <span className="text-xl font-black text-white">{formatUSD(parseFloat(depositAmount))}</span>
                                    </div>
                                    <div className="text-right">
                                        <span className="text-[9px] text-amber-400 font-bold uppercase tracking-widest block mb-0.5">Equity Shares</span>
                                        <span className="text-xs font-black text-amber-400">~{formatLEC(parseFloat(depositAmount) / sharesPrice, 4).split(' ')[0]} LΞC</span>
                                    </div>
                                </div>

                                {processingStep === 'submitting' ? (
                                    <div className="space-y-6 text-center py-10 flex flex-col items-center justify-center">
                                        <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center text-green-400 border border-green-500/20">
                                            <Icons.Lock className="w-6 h-6 " />
                                        </div>
                                        <h4 className="text-sm font-black text-white uppercase tracking-widest">Securing Transaction</h4>
                                        <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Minting LΞC shares on ledger...</p>
                                    </div>
                                ) : processingStep === 'success' ? (
                                    <div className="space-y-6 text-center py-10 flex flex-col items-center justify-center animate-bounce">
                                        <div className="w-16 h-16 rounded-full bg-green-500 flex items-center justify-center text-black shadow-lg shadow-green-500/20">
                                            <Icons.Check className="w-8 h-8 font-black" />
                                        </div>
                                        <h4 className="text-sm font-black text-green-400 uppercase tracking-widest">Payment Approved</h4>
                                        <p className="text-[10px] text-gray-300 font-bold uppercase tracking-widest">Capital registered successfully!</p>
                                    </div>
                                ) : (
                                    <>
                                        {/* VIEW: MAIN SELECTION */}
                                        {activePaymentView === 'selection' && (
                                            <div className="space-y-3">
                                                {/* Apple Pay Button */}
                                                <button 
                                                    onClick={() => {
                                                        setActivePaymentView('applepay');
                                                        setProcessingStep('auth');
                                                        setTimeout(() => {
                                                            setProcessingStep(null);
                                                        }, 1000);
                                                    }}
                                                    className="w-full h-12 bg-black hover:bg-zinc-900 text-white rounded-xl flex items-center justify-center gap-2 border border-zinc-800 active:scale-[0.98] transition-all shadow-md cursor-pointer"
                                                >
                                                    <svg className="w-4 h-4 fill-white" viewBox="0 0 170 170">
                                                        <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.34.13-9.13-1.92-14.34-6.15-3.23-2.62-7.07-7.23-11.53-13.82-5.74-8.48-10.37-18.78-13.9-30.87-3.53-12.09-5.3-23.72-5.3-34.9 0-16.71 3.86-29.8 11.59-39.26 7.72-9.45 17.51-14.22 29.36-14.31 6.08 0 12.27 1.62 18.57 4.88 6.3 3.25 11 4.88 14.1 4.88 2.7 0 7.22-1.5 13.56-4.5 6.35-3 12.33-4.43 17.97-4.28 13.58.4 24.3 5.48 32.18 15.22-12.44 7.55-18.55 17.82-18.33 30.84.22 10.37 4.1 19.03 11.62 25.99 7.53 6.96 16.53 10.74 27.02 11.35-2.22 6.45-5.36 13.06-9.4 19.82zM119.22 18.66c0-7.39 2.62-14.38 7.85-20.97 6.4-7.85 14.13-12.08 22.8-12.69.1 1.02.16 2.06.16 3.13 0 7.23-2.73 14.28-8.2 21.16-3.1 3.84-6.9 6.96-11.4 9.36-4.5 2.4-9.1 3.65-13.8 3.75-.4-.61-.7-1.3-.9-2.07-.35-.55-.51-1.11-.51-1.68z" />
                                                    </svg>
                                                    <span className="text-xs font-black uppercase tracking-wider">Pay with Apple Pay</span>
                                                </button>

                                                {/* Google Pay Button */}
                                                <button 
                                                    onClick={() => {
                                                        setActivePaymentView('googlepay');
                                                        setProcessingStep('auth');
                                                        setTimeout(() => {
                                                            setProcessingStep(null);
                                                        }, 1000);
                                                    }}
                                                    className="w-full h-12 bg-white hover:bg-gray-100 text-black rounded-xl flex items-center justify-center gap-2 border border-gray-200 active:scale-[0.98] transition-all shadow-md cursor-pointer font-black"
                                                >
                                                    <span className="text-xs font-black tracking-tight"><span className="text-blue-500">G</span><span className="text-red-500">o</span><span className="text-yellow-500">o</span><span className="text-blue-500">g</span><span className="text-green-500">l</span><span className="text-red-500">e</span> Pay</span>
                                                </button>

                                                {/* Credit Card Button */}
                                                <button 
                                                    onClick={() => setActivePaymentView('card')}
                                                    className="w-full h-12 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white rounded-xl font-bold flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all shadow-lg shadow-amber-500/10 cursor-pointer border border-amber-500/20"
                                                >
                                                    <Icons.Lock className="w-4 h-4 text-white" />
                                                    <span className="text-xs font-black uppercase tracking-widest">Pay with Credit / Debit Card</span>
                                                </button>

                                                {/* Stripe Checkout Portal Button */}
                                                <button 
                                                    onClick={() => {
                                                        window.open("https://buy.stripe.com/aFabJ181BbbYe3u6ja6Na04", "_blank");
                                                        setActivePaymentView('stripe-confirm');
                                                    }}
                                                    className="w-full h-12 bg-[#635bff] hover:bg-[#7a73ff] text-white rounded-xl font-bold flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all shadow-lg shadow-indigo-500/10 cursor-pointer border border-indigo-500/20"
                                                >
                                                    <Icons.Link className="w-4 h-4 text-white" />
                                                    <span className="text-xs font-black uppercase tracking-widest">Pay with Card / G Pay (Stripe Live)</span>
                                                </button>

                                                {/* PayPal Button */}
                                                <button 
                                                    onClick={() => setActivePaymentView('paypal')}
                                                    className="w-full h-12 bg-[#0070ba] hover:bg-[#005ea6] text-white rounded-xl flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-md cursor-pointer"
                                                >
                                                    <span className="text-xs font-black italic tracking-wide">PayPal Checkout</span>
                                                </button>
                                            </div>
                                        )}

                                        {/* VIEW: STRIPE CONFIRMATION */}
                                        {activePaymentView === 'stripe-confirm' && (
                                            <div className="bg-[#121212] rounded-2xl border border-white/5 p-4 flex flex-col items-center text-center space-y-4">
                                                <div className="w-full flex justify-between items-center pb-2 border-b border-white/5">
                                                    <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Stripe Secure Gateway</span>
                                                    <span className="text-[9px] text-[#635bff] font-black tracking-widest uppercase">Live Checkout</span>
                                                </div>
                                                
                                                <div className="space-y-2 text-left">
                                                    <h4 className="text-xs font-black text-white uppercase tracking-wider">Sync Your Ledger</h4>
                                                    <p className="text-[10px] text-zinc-400 leading-relaxed">
                                                        We have opened the secure Stripe billing portal in a new tab. Please complete your card payment there.
                                                    </p>
                                                    <p className="text-[10px] text-zinc-400 leading-relaxed">
                                                        Once your payment has been approved on Stripe, click the button below to credit your LΞC shares balance instantly.
                                                    </p>
                                                </div>

                                                <button 
                                                    onClick={() => executeActualDeposit('Stripe Portal')}
                                                    className="w-full h-11 bg-gradient-to-r from-green-600 to-green-700 hover:from-green-500 hover:to-green-600 text-white font-black uppercase tracking-widest text-xs rounded-xl cursor-pointer active:scale-[0.98] transition-transform shadow-lg shadow-green-500/10"
                                                >
                                                    Confirm Payment Completed
                                                </button>
                                            </div>
                                        )}

                                        {/* VIEW: APPLE PAY SHEET */}
                                        {activePaymentView === 'applepay' && (
                                            <div className="bg-[#121212] rounded-2xl border border-white/5 p-4 flex flex-col items-center">
                                                <div className="w-full flex justify-between items-center pb-3 border-b border-white/5 mb-4">
                                                    <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Apple Pay Protocol</span>
                                                    <span className="text-xs font-black text-white">Apple Card</span>
                                                </div>
                                                
                                                <div className="w-full space-y-2.5 mb-6 text-left">
                                                    <div className="flex justify-between text-[10px]">
                                                        <span className="text-gray-400">Merchant</span>
                                                        <span className="text-white font-bold">EMPIRE CAPITAL SECURE</span>
                                                    </div>
                                                    <div className="flex justify-between text-[10px]">
                                                        <span className="text-gray-400">Card number</span>
                                                        <span className="text-white font-bold">Mastercard •••• 9812</span>
                                                    </div>
                                                    <div className="flex justify-between text-[10px]">
                                                        <span className="text-gray-400">Payment total</span>
                                                        <span className="text-white font-black">{formatUSD(parseFloat(depositAmount))}</span>
                                                    </div>
                                                </div>

                                                {processingStep === 'auth' ? (
                                                    <div className="py-4 flex flex-col items-center gap-3">
                                                        <div className="w-16 h-16 rounded-full border border-amber-500/20 bg-amber-500/5 flex items-center justify-center text-amber-500 relative">
                                                            <Icons.Fingerprint className="w-8 h-8 " />
                                                            <div className="absolute inset-0 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
                                                        </div>
                                                        <span className="text-[10px] text-amber-400 font-black uppercase tracking-widest ">Scanning Face ID...</span>
                                                    </div>
                                                ) : (
                                                    <button 
                                                        onClick={() => {
                                                            setProcessingStep('auth');
                                                            setTimeout(() => {
                                                                executeActualDeposit('Apple Pay');
                                                            }, 2200);
                                                        }}
                                                        className="w-full h-11 bg-white text-black font-black uppercase tracking-wider rounded-xl text-xs active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2"
                                                    >
                                                        <Icons.Fingerprint className="w-4 h-4" />
                                                        Confirm with Face ID
                                                    </button>
                                                )}
                                            </div>
                                        )}

                                        {/* VIEW: GOOGLE PAY SHEET */}
                                        {activePaymentView === 'googlepay' && (
                                            <div className="bg-[#121212] rounded-2xl border border-white/5 p-4 flex flex-col items-center">
                                                <div className="w-full flex justify-between items-center pb-3 border-b border-white/5 mb-4">
                                                    <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Google Pay Protocol</span>
                                                    <span className="text-xs font-black text-white font-black"><span className="text-blue-500">G</span><span className="text-red-500">o</span> Pay</span>
                                                </div>
                                                
                                                <div className="w-full space-y-2.5 mb-6 text-left">
                                                    <div className="flex justify-between text-[10px]">
                                                        <span className="text-gray-400">Account</span>
                                                        <span className="text-white font-bold truncate max-w-[150px]">{user?.email || 'client@legacy.com'}</span>
                                                    </div>
                                                    <div className="flex justify-between text-[10px]">
                                                        <span className="text-gray-400">Card details</span>
                                                        <span className="text-white font-bold">Visa •••• 5567</span>
                                                    </div>
                                                    <div className="flex justify-between text-[10px]">
                                                        <span className="text-gray-400">Billing sum</span>
                                                        <span className="text-white font-black">{formatUSD(parseFloat(depositAmount))}</span>
                                                    </div>
                                                </div>

                                                {processingStep === 'auth' ? (
                                                    <div className="py-4 flex flex-col items-center gap-3">
                                                        <div className="w-12 h-12 rounded-full border-2 border-green-500 border-t-transparent animate-spin flex items-center justify-center">
                                                            <div className="w-8 h-8 rounded-full border border-green-500/20" />
                                                        </div>
                                                        <span className="text-[10px] text-green-400 font-black uppercase tracking-widest ">Contacting Google Ledger...</span>
                                                    </div>
                                                ) : (
                                                    <button 
                                                        onClick={() => {
                                                            setProcessingStep('auth');
                                                            setTimeout(() => {
                                                                executeActualDeposit('Google Pay');
                                                            }, 2000);
                                                        }}
                                                        className="w-full h-11 bg-white hover:bg-gray-100 text-black font-black uppercase tracking-wider rounded-xl text-xs active:scale-[0.98] transition-all cursor-pointer"
                                                    >
                                                        Pay {formatUSD(parseFloat(depositAmount))}
                                                    </button>
                                                )}
                                            </div>
                                        )}

                                        {/* VIEW: CREDIT CARD CHECKOUT */}
                                        {activePaymentView === 'card' && (
                                            <div className="space-y-5 text-left">
                                                {/* 3D Virtual Credit Card Container */}
                                                <div style={{ perspective: '1000px' }} className="w-full h-44 relative z-10">
                                                    <div 
                                                        style={{
                                                            transformStyle: 'preserve-3d',
                                                            transition: 'transform 0.6s cubic-bezier(0.4, 0, 0.2, 1)',
                                                            transform: cardFocusedInput === 'cvc' ? 'rotateY(180deg)' : 'rotateY(0deg)'
                                                        }} 
                                                        className="w-full h-full relative"
                                                    >
                                                        {/* CARD FRONT */}
                                                        <div 
                                                            style={{ backfaceVisibility: 'hidden' }} 
                                                            className="absolute inset-0 w-full h-full bg-gradient-to-br from-[#18181b] via-[#09090b] to-[#020202] border border-amber-500/20 rounded-2xl p-5 flex flex-col justify-between text-white shadow-2xl overflow-hidden"
                                                        >
                                                            <div className="absolute inset-0 opacity-[0.03] bg-[radial-gradient(#d97706_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />
                                                            <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/[0.03] rounded-full blur-2xl pointer-events-none" />

                                                            <div className="flex justify-between items-start">
                                                                <div>
                                                                    <span className="text-[8px] font-black text-amber-500/80 uppercase tracking-widest block">EMPIRE PRIVATE CLIENT</span>
                                                                    <div className="w-8 h-6 bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 rounded-md mt-1.5 shadow-sm flex items-center justify-center overflow-hidden border border-amber-400/20">
                                                                        <div className="w-full h-[1px] bg-black/10 my-0.5" />
                                                                    </div>
                                                                </div>
                                                                
                                                                <div className="h-6 flex items-center">
                                                                    {cardBrand === 'visa' && (
                                                                        <span className="text-sm font-black italic text-sky-400 tracking-wider">VISA</span>
                                                                    )}
                                                                    {cardBrand === 'mastercard' && (
                                                                        <div className="flex items-center -space-x-2">
                                                                            <div className="w-5 h-5 rounded-full bg-red-500" />
                                                                            <div className="w-5 h-5 rounded-full bg-amber-500/80" />
                                                                        </div>
                                                                    )}
                                                                    {cardBrand === 'amex' && (
                                                                        <span className="text-[10px] font-black bg-sky-600 px-1 py-0.5 rounded text-white tracking-widest">AMEX</span>
                                                                    )}
                                                                    {cardBrand === 'discover' && (
                                                                        <span className="text-xs font-black text-orange-500 tracking-wider">DISCOVER</span>
                                                                    )}
                                                                    {cardBrand === 'empire' && (
                                                                        <span className="text-[10px] font-black text-amber-400 tracking-widest flex items-center gap-1">
                                                                            <AvatarFounderBadge className="w-3.5 h-3.5 shrink-0" />
                                                                            LΞC
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>

                                                            <div className="text-base sm:text-lg font-black tracking-[0.2em] font-mono py-2 text-white">
                                                                {cardNumber || '•••• •••• •••• ••••'}
                                                            </div>

                                                            <div className="flex justify-between items-end">
                                                                <div className="min-w-0 flex-1 pr-4">
                                                                    <span className="text-[7px] text-gray-500 uppercase font-black block">Cardholder</span>
                                                                    <span className="text-xs font-black text-gray-200 truncate uppercase block">{cardName || 'EMPIRE CLIENT'}</span>
                                                                </div>
                                                                <div className="shrink-0 text-right">
                                                                    <span className="text-[7px] text-gray-500 uppercase font-black block">Expiry</span>
                                                                    <span className="text-xs font-black text-gray-200 block">{cardExpiry || 'MM/YY'}</span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* CARD BACK */}
                                                        <div 
                                                            style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }} 
                                                            className="absolute inset-0 w-full h-full bg-gradient-to-br from-[#18181b] via-[#09090b] to-[#020202] border border-amber-500/20 rounded-2xl py-5 flex flex-col justify-between text-white shadow-2xl"
                                                        >
                                                            <div className="w-full h-9 bg-zinc-950/90 mb-3" />
                                                            
                                                            <div className="px-5 space-y-3">
                                                                <div className="flex justify-between items-center">
                                                                    <span className="text-[7px] text-gray-500 uppercase font-black">Authorized Signature</span>
                                                                    <span className="text-[7px] text-gray-500 uppercase font-black">CVC</span>
                                                                </div>
                                                                <div className="flex items-center gap-3">
                                                                    <div className="flex-1 h-7 bg-white/5 border border-white/5 rounded px-2.5 flex items-center italic text-xs font-bold text-gray-400 select-none">
                                                                        Empire Client Wallet
                                                                    </div>
                                                                    <div className="w-12 h-7 bg-white text-black font-black font-mono flex items-center justify-center rounded text-sm tracking-wider">
                                                                        {cardCvc || '•••'}
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            <div className="px-5 flex justify-between text-[6px] text-gray-500 font-bold">
                                                                <span>Not valid unless signed.</span>
                                                                <span>Secure banking ledger.</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Form Inputs */}
                                                <div className="space-y-3">
                                                    <div>
                                                        <label className="text-[8px] text-gray-500 font-black uppercase tracking-widest block mb-1">Cardholder Name</label>
                                                        <input 
                                                            type="text" 
                                                            placeholder="e.g. FILIPPOS TAILAKIDIS"
                                                            value={cardName}
                                                            onChange={(e) => setCardName(e.target.value)}
                                                            onFocus={() => setCardFocusedInput('name')}
                                                            onBlur={() => setCardFocusedInput('')}
                                                            className="w-full h-10 bg-black/40 border border-white/10 rounded-lg p-2.5 text-xs text-white uppercase placeholder-gray-700 focus:outline-none focus:border-amber-500"
                                                            required
                                                        />
                                                    </div>

                                                    <div>
                                                        <label className="text-[8px] text-gray-500 font-black uppercase tracking-widest block mb-1">Card Number</label>
                                                        <input 
                                                            type="text" 
                                                            placeholder="4532 8902 1083 4829"
                                                            value={cardNumber}
                                                            onChange={handleCardNumberChange}
                                                            onFocus={() => setCardFocusedInput('number')}
                                                            onBlur={() => setCardFocusedInput('')}
                                                            maxLength={19}
                                                            className="w-full h-10 bg-black/40 border border-white/10 rounded-lg p-2.5 text-xs text-white placeholder-gray-700 focus:outline-none focus:border-amber-500"
                                                            required
                                                        />
                                                    </div>

                                                    <div className="grid grid-cols-2 gap-3">
                                                        <div>
                                                            <label className="text-[8px] text-gray-500 font-black uppercase tracking-widest block mb-1">Expiry Date</label>
                                                            <input 
                                                                type="text" 
                                                                placeholder="MM/YY"
                                                                value={cardExpiry}
                                                                onChange={handleCardExpiryChange}
                                                                onFocus={() => setCardFocusedInput('expiry')}
                                                                onBlur={() => setCardFocusedInput('')}
                                                                maxLength={5}
                                                                className="w-full h-10 bg-black/40 border border-white/10 rounded-lg p-2.5 text-xs text-white placeholder-gray-700 text-center focus:outline-none focus:border-amber-500"
                                                                required
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="text-[8px] text-gray-500 font-black uppercase tracking-widest block mb-1">CVC Code</label>
                                                            <input 
                                                                type="password" 
                                                                placeholder="•••"
                                                                value={cardCvc}
                                                                onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, '').slice(0, 3))}
                                                                onFocus={() => setCardFocusedInput('cvc')}
                                                                onBlur={() => setCardFocusedInput('')}
                                                                maxLength={3}
                                                                className="w-full h-10 bg-black/40 border border-white/10 rounded-lg p-2.5 text-xs text-white placeholder-gray-700 text-center focus:outline-none focus:border-amber-500"
                                                                required
                                                            />
                                                        </div>
                                                    </div>

                                                    <button 
                                                        type="button"
                                                        onClick={() => {
                                                            if (!cardName || cardNumber.length < 15 || cardExpiry.length < 5 || cardCvc.length < 3) {
                                                                setOtpError("Please complete all card fields correctly.");
                                                                return;
                                                            }
                                                            setOtpError(null);
                                                            setIsVerifyingCard(true);
                                                            setTimeout(() => {
                                                                setIsVerifyingCard(false);
                                                                setActivePaymentView('3ds');
                                                            }, 1500);
                                                        }}
                                                        disabled={isVerifyingCard}
                                                        className="mt-2 w-full h-11 bg-amber-500 text-black font-black uppercase tracking-wider rounded-xl text-xs hover:scale-[1.01] active:scale-[0.98] transition-all cursor-pointer shadow-lg shadow-amber-500/10 flex items-center justify-center gap-2"
                                                    >
                                                        {isVerifyingCard ? (
                                                            <>
                                                                <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                                                                Verifying Card...
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Icons.Lock className="w-4 h-4" />
                                                                Process Secure Deposit
                                                            </>
                                                        )}
                                                    </button>
                                                    
                                                    {otpError && (
                                                        <span className="text-[9px] text-red-500 font-bold block mt-1 uppercase text-center">{otpError}</span>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* VIEW: 3D SECURE OTP PORTAL */}
                                        {activePaymentView === '3ds' && (
                                            <div className="bg-[#121212] rounded-2xl border border-white/5 p-5 text-center space-y-4">
                                                <div className="flex justify-between items-center pb-2 border-b border-white/5">
                                                    <span className="text-[10px] text-gray-500 font-black tracking-widest uppercase">3D SECURE GATEWAY</span>
                                                    <span className="text-[9px] text-amber-500 font-bold tracking-widest uppercase">SECURE SHELL</span>
                                                </div>
                                                
                                                <div className="space-y-1.5 text-left">
                                                    <h4 className="text-xs font-black text-white uppercase tracking-wider">Authentication Required</h4>
                                                    <p className="text-[10px] text-gray-400 leading-relaxed">
                                                        We have sent a verification code to the mobile number registered with your card issuer. Please enter it below.
                                                    </p>
                                                </div>

                                                <div className="p-3.5 bg-amber-500/5 border border-amber-500/10 rounded-xl text-left">
                                                    <span className="text-[9px] text-amber-400 font-black uppercase tracking-widest block mb-0.5">Developer Sandbox Bypass Code</span>
                                                    <span className="text-xs font-black text-white font-mono">SMS OTP Code: 777209</span>
                                                </div>

                                                <div className="space-y-3">
                                                    <input 
                                                        type="text" 
                                                        placeholder="Enter 6-digit code"
                                                        value={otpCode}
                                                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                                        className="w-full h-11 bg-black text-center font-black font-mono tracking-[0.4em] text-white border border-white/10 rounded-lg text-lg focus:outline-none focus:border-amber-500"
                                                        maxLength={6}
                                                    />

                                                    <button 
                                                        type="button"
                                                        onClick={() => {
                                                            if (otpCode !== '777209') {
                                                                setOtpError("Incorrect authorization code.");
                                                                return;
                                                            }
                                                            setOtpError(null);
                                                            executeActualDeposit('Credit Card');
                                                        }}
                                                        className="w-full h-11 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white font-black uppercase tracking-widest text-xs rounded-xl cursor-pointer active:scale-[0.98] transition-transform"
                                                    >
                                                        Submit Verification Code
                                                    </button>
                                                    
                                                    {otpError && (
                                                        <span className="text-[9px] text-red-500 font-black block mt-1 uppercase">{otpError}</span>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* VIEW: PAYPAL SMART BUTTONS CONTAINER */}
                                        {activePaymentView === 'paypal' && (
                                            <div className="bg-[#121212] rounded-2xl border border-white/5 p-4 space-y-3.5">
                                                <span className="text-[9px] text-amber-400 font-black uppercase tracking-widest block mb-1">Live PayPal Sandbox</span>
                                                <div id="paypal-button-container" className="w-full min-h-[150px] relative z-20" />
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>

                            {(!processingStep) && (
                                <button 
                                    onClick={() => {
                                        if (activePaymentView !== 'selection') {
                                            setActivePaymentView('selection');
                                        } else {
                                            setShowPaymentSelector(false);
                                        }
                                    }} 
                                    className="w-full py-3 bg-white/5 text-gray-400 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors mt-6"
                                >
                                    {activePaymentView !== 'selection' ? 'Back to Selector' : 'Cancel Deposit'}
                                </button>
                            )}
                        </div>
                    </div>
                )}

                <div className="flex justify-between items-center mb-6">
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="10"/>
                                <line x1="12" y1="8" x2="12" y2="16"/>
                                <line x1="8" y1="12" x2="16" y2="12"/>
                            </svg>
                        </div>
                        <div>
                            <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wider">Empire Capital</h2>
                            <span className="text-[9px] text-amber-400 uppercase font-black tracking-widest block">LΞC Equity Exchange</span>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 rounded-full hover:bg-white/5 text-red-500 hover:scale-105 active:scale-95 transition-all">
                        <Icons.X className="w-6 h-6" />
                    </button>
                </div>

                {errorMsg && (
                    <div className="mb-4 p-4 bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl text-xs font-bold uppercase tracking-wider leading-relaxed">
                        {errorMsg}
                    </div>
                )}
                {successMsg && (
                    <div className="mb-4 p-4 bg-green-500/10 border border-green-500/20 text-green-400 rounded-xl text-xs font-bold uppercase tracking-wider leading-relaxed">
                        {successMsg}
                    </div>
                )}

                {/* Main LΞC Balance Panel */}
                <div className="mb-4 p-5 bg-gradient-to-br from-[#120e07] to-[#070603] border border-amber-500/15 rounded-2xl relative overflow-hidden group shadow-lg">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />
                    <div className="flex justify-between items-start relative z-10">
                        <div>
                            <h3 className="text-xs font-black text-amber-400/80 uppercase tracking-widest mb-1.5">LΞC Equity Balance</h3>
                            <div className="text-3xl font-black text-white tracking-tight flex items-baseline gap-1.5">
                                {formatLEC(user?.sharesBalance, 6).split(' ')[0]}
                                <span className="text-xs text-amber-400 font-black uppercase tracking-wider">LΞC</span>
                            </div>
                        </div>
                        <div className="text-right">
                            <h3 className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Portfolio Value</h3>
                            <div className="text-2xl font-black text-green-400">{formatUSD(portfolioValue)}</div>
                        </div>
                    </div>

                    <div className="flex justify-between items-center mt-6 pt-4 border-t border-white/5 flex-wrap gap-3 relative z-10">
                        <div>
                            <span className="text-[9px] text-gray-500 font-bold uppercase tracking-wider block">Live LΞC Price</span>
                            <span className="text-xs font-black text-white tracking-wide flex items-center gap-1.5 mt-0.5">
                                {formatUSD(sharesPrice)}
                                <span className="text-[8px] font-black text-green-400 flex items-center">
                                    ▲ +{(Math.abs(Math.sin(Date.now() / 30000)) * 2.5).toFixed(2)}%
                                </span>
                            </span>
                        </div>
                        <div className="text-right">
                            <span className="text-[9px] text-gray-500 font-bold uppercase tracking-wider block">Total Capital Invested</span>
                            <span className="text-xs font-bold text-gray-300 mt-0.5 block">{formatUSD(user?.totalDeposited || 0)}</span>
                        </div>
                    </div>
                </div>

                {/* DYNAMIC SVG CHART WITH TIMEFRAME SELECTOR */}
                <div className="mb-6 flex flex-col">
                    <div className="flex justify-between items-center mb-1">
                        <span className="text-[9px] text-gray-500 font-black uppercase tracking-widest">Price History Model</span>
                        <div className="flex gap-1 bg-white/[0.02] border border-white/5 p-0.5 rounded-lg">
                            {['1D', '1W', '1M', 'ALL'].map(tf => (
                                <button
                                    key={tf}
                                    onClick={() => setTimeframe(tf)}
                                    className={`px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider transition-all ${timeframe === tf ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/10' : 'text-gray-500 hover:text-gray-300'}`}
                                >
                                    {tf}
                                </button>
                            ))}
                        </div>
                    </div>
                    <LECPriceChart currentPrice={sharesPrice} timeframe={timeframe} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                    <form onSubmit={initiateDeposit} className="p-4 bg-white/[0.01] border border-white/5 rounded-xl flex flex-col justify-between hover:border-white/10 transition-colors">
                        <div>
                            <h4 className="text-[9px] font-black text-amber-400 uppercase tracking-widest mb-2">Buy LΞC (USD)</h4>
                            <input 
                                type="number" 
                                placeholder="Amount in USD"
                                value={depositAmount}
                                onChange={(e) => setDepositAmount(e.target.value)}
                                className="w-full bg-black/40 border border-white/10 rounded-lg p-2 text-xs text-white placeholder-gray-600 focus:outline-none focus:border-amber-500"
                                min="1"
                                max="100000"
                                step="any"
                            />
                        </div>
                        <button 
                            type="submit"
                            disabled={loading || !depositAmount}
                            className="mt-3.5 w-full py-2.5 bg-amber-500 text-black rounded-lg text-[10px] font-black uppercase tracking-wider hover:scale-[1.03] active:scale-[0.98] transition-transform cursor-pointer shadow-lg shadow-amber-500/10"
                        >
                            Deposit Capital
                        </button>
                    </form>

                    <form onSubmit={handleWithdraw} className="p-4 bg-white/[0.01] border border-white/5 rounded-xl flex flex-col justify-between hover:border-white/10 transition-colors">
                        <div>
                            <h4 className="text-[9px] font-black text-red-400 uppercase tracking-widest mb-2">Sell LΞC (Coins)</h4>
                            <input 
                                type="number" 
                                placeholder="LΞC to sell"
                                value={withdrawAmount}
                                onChange={(e) => setWithdrawAmount(e.target.value)}
                                className="w-full bg-black/40 border border-white/10 rounded-lg p-2 text-xs text-white placeholder-gray-600 focus:outline-none focus:border-red-400/50"
                                min="0.000001"
                                step="any"
                            />
                        </div>
                        <button 
                            type="submit"
                            disabled={loading || !withdrawAmount}
                            className="mt-3.5 w-full py-2.5 bg-red-600 text-white rounded-lg text-[10px] font-black uppercase tracking-wider hover:scale-[1.03] active:scale-[0.98] transition-transform cursor-pointer"
                        >
                            Withdraw Capital
                        </button>
                    </form>
                </div>

                {/* FOUNDER TREASURY PANEL */}
                {isFounder && globalPool && (
                    <div className="mb-6 p-4 sm:p-5 bg-[#1a0f00]/30 border border-amber-500/10 rounded-2xl shadow-lg relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />
                        <h3 className="text-xs font-black text-amber-400 uppercase tracking-widest mb-3 flex items-center gap-1.5">
                            <AvatarFounderBadge className="w-3.5 h-3.5 shrink-0" />
                            Founder Treasury Dashboard
                        </h3>
                        <div className="grid grid-cols-1 xs:grid-cols-2 gap-3 sm:gap-4 pt-1">
                            <div className="p-3 bg-black/40 rounded-xl border border-white/5">
                                <span className="text-[9px] text-gray-500 font-bold uppercase tracking-wider block">Global Invested Pool</span>
                                <span className="text-sm sm:text-base font-black text-amber-400 tracking-tight block mt-0.5 truncate">{formatUSD(globalPool.totalUSD)}</span>
                            </div>
                            <div className="p-3 bg-black/40 rounded-xl border border-white/5">
                                <span className="text-[9px] text-gray-500 font-bold uppercase tracking-wider block">Total LΞC in Circulation</span>
                                <span className="text-sm sm:text-base font-black text-sky-400 tracking-tight block mt-0.5 truncate">{formatLEC(globalPool.totalLEC, 2)}</span>
                            </div>
                        </div>

                        {/* Satoshi Protocol Action Button */}
                        <button
                            type="button"
                            onClick={handleSatoshiWithdrawal}
                            disabled={loading || globalPool.totalUSD <= 0}
                            className="mt-4 w-full h-11 bg-gradient-to-r from-red-800 via-red-900 to-black text-white hover:from-red-700 hover:via-red-800 disabled:from-zinc-900 disabled:to-black disabled:text-gray-600 rounded-xl font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-lg cursor-pointer border border-red-500/10 text-[9px] uppercase tracking-widest"
                        >
                            <Icons.Zap className="w-3.5 h-3.5 text-amber-400" />
                            Execute Satoshi Nakamoto Protocol
                        </button>

                        {/* Founder global ledger */}
                        {globalPool.recentTransactions?.length > 0 && (
                            <div className="mt-4 text-left">
                                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block mb-2">Global Ledger Logs</span>
                                <div className="space-y-1.5 max-h-[120px] overflow-y-auto no-scrollbar pr-1 bg-black/20 p-2 rounded-xl border border-white/5">
                                    {globalPool.recentTransactions.map((tx, idx) => {
                                        const isDep = tx.type === 'deposit';
                                        return (
                                            <div key={idx} className="flex justify-between items-center py-1.5 border-b border-white/5 last:border-0 text-[10px]">
                                                <div>
                                                    <span className="font-bold text-white block">@{tx.username}</span>
                                                    <span className="text-gray-500 text-[8px] uppercase font-bold tracking-wider">{isDep ? 'Deposit' : tx.type === 'satoshi_withdrawal' ? 'Satoshi Reclaim' : 'Withdrawal'} • {new Date(tx.createdAt).toLocaleDateString()}</span>
                                                </div>
                                                <div className="text-right">
                                                    <span className={`font-black ${isDep || tx.type === 'satoshi_withdrawal' ? 'text-green-400' : 'text-red-400'}`}>
                                                        {isDep ? `+${formatUSD(tx.amountUSD)}` : tx.type === 'satoshi_withdrawal' ? `+${formatUSD(tx.amountUSD)}` : `-${formatUSD(tx.amountUSD)}`}
                                                    </span>
                                                    <span className="text-gray-500 block text-[8px] font-bold">({formatLEC(tx.shares, 4)})</span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* USER TRANSACTION HISTORY */}
                {user?.transactionHistory?.length > 0 && (
                    <div className="mt-4 text-left">
                        <h3 className="text-xs font-black text-gray-500 uppercase tracking-widest mb-3">Your Capital Ledger</h3>
                        <div className="space-y-2 max-h-[160px] overflow-y-auto no-scrollbar pr-1">
                            {[...user.transactionHistory].reverse().map((tx, idx) => {
                                const isDep = tx.type === 'deposit';
                                return (
                                    <div key={idx} className="flex justify-between items-center p-2.5 bg-white/[0.01] border border-white/5 rounded-lg text-[11px]">
                                        <div>
                                            <span className={`font-bold ${isDep || tx.type === 'satoshi_withdrawal' ? 'text-green-400' : 'text-red-400'} uppercase tracking-wider`}>
                                                {isDep ? 'Capital Deposit' : tx.type === 'satoshi_withdrawal' ? 'Satoshi Reclaim' : 'Capital Withdrawal'}
                                            </span>
                                            <span className="text-gray-500 block text-[9px] mt-0.5">{new Date(tx.createdAt).toLocaleString()}</span>
                                        </div>
                                        <div className="text-right">
                                            <div className="font-bold text-white">
                                                {isDep || tx.type === 'satoshi_withdrawal' ? `+${formatUSD(tx.amountUSD)}` : `-${formatUSD(tx.amountUSD)}`}
                                            </div>
                                            {tx.shares > 0 && (
                                                <span className="text-[9px] text-gray-400 font-bold uppercase mt-0.5 block">
                                                    {isDep || tx.type === 'satoshi_withdrawal' ? `+${formatLEC(tx.shares, 6)}` : `-${formatLEC(tx.shares, 6)}`}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

const NavigationDrawer = ({ isOpen, onClose, user, allUsers, alerts, activeTab, onNavigate, onViewProfile, onOpenSettings, onOpenWebsiteBuilder, onOpenSubscription, onOpenTerms, onOpenPrivacy, onLogout, onOpenChat, onOpenBubbles, t: propT }) => {
    const { t: hookT } = useTranslation(user);
    const t = propT || hookT;
    const [isClosing, setIsClosing] = useState(false);

    if (!isOpen && !isClosing) return null;

    const handleClose = () => {
        playCyberSFX('cyber_close');
        setIsClosing(true);
        setTimeout(() => {
            onClose();
            setIsClosing(false);
        }, 180);
    };

    const handleLink = (tab) => {
        playCyberSFX('menu');
        if (tab === 'chat') {
            if (onOpenChat) onOpenChat();
        } else {
            onNavigate(tab);
        }
        onClose();
    };

    const handleModalOpen = (fn) => {
        playCyberSFX('menu');
        onClose();
        setTimeout(() => {
            if (fn) fn();
        }, 300);
    };

    return (
        <div className="fixed inset-0 z-[2000] flex pointer-events-none overscroll-contain">
            <div
                className={`absolute inset-0 bg-black/75 pointer-events-auto z-[100] backdrop-blur-sm ${isClosing ? 'drawer-backdrop closing' : 'drawer-backdrop'}`}
                onClick={handleClose}
                onTouchMove={(e) => e.preventDefault()}
                style={{ touchAction: 'none' }}
            />

            <div className={`
                nav-drawer-panel fixed top-0 left-0 bottom-0 h-[100dvh] max-h-[100dvh] w-[min(84vw,320px)] sm:w-[320px]
                flex flex-col pointer-events-auto z-[101] overflow-hidden border-r border-white/[0.08]
                ${isClosing ? 'drawer-panel closing' : 'drawer-panel'}
            `}
            data-dark-surface="true"
            style={{
                color: '#ffffff',
                backgroundColor: '#0a0a0a'
            }}>
                {/* 1. CLEAN HEADER + PROFILE */}
                <div className="relative z-10 flex-none px-5 pt-[max(18px,calc(12px+env(safe-area-inset-top,0px)))] pb-4 select-none border-b border-white/[0.08]">
                    <div className="flex items-center justify-between mb-3.5">
                        <div className="h-[26px] w-[86px] overflow-hidden flex items-center justify-start select-none -ml-0.5">
                            <img
                                src={ASSET_PATHS.logo}
                                alt="Legacy"
                                className="h-[84px] w-[84px] max-w-none object-contain"
                                decoding="sync"
                                loading="eager"
                            />
                        </div>

                        <button
                            type="button"
                            onClick={(e) => { 
                                e.preventDefault(); 
                                e.stopPropagation(); 
                                handleClose(); 
                            }}
                            aria-label={t('CLOSE', 'Close')}
                            style={{ outline: 'none', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}
                            className="w-9 h-9 rounded-full bg-white/[0.06] sm:hover:bg-white/[0.12] flex items-center justify-center text-white/80 sm:hover:text-white border border-white/[0.08] transition-colors cursor-pointer touch-manipulation select-none"
                        >
                            <Icons.X className="w-4 h-4 stroke-[2.2]" />
                        </button>
                    </div>

                    <div 
                        onClick={() => handleModalOpen(() => onViewProfile(user))}
                        className="cursor-pointer group flex items-center gap-3.5 rounded-2xl p-2 -mx-2 sm:hover:bg-white/[0.05] transition-colors select-none"
                    >
                        <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 border border-white/15 bg-neutral-900">
                            <ProfileAvatar user={user} priority={true} cacheKey={user?.updatedAt || user?._id} className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-[16px] font-semibold text-white leading-snug truncate tracking-tight">
                                    {user?.username}
                                </span>
                                <VerifiedBadge isFounder={user?.role === 'Founder'} isUser={user?.role !== 'Founder'} className="w-4 h-4 shrink-0" user={user} />
                                {getActiveStreak(user) > 0 && (
                                    <span className="ml-auto px-2 py-0.5 rounded-full bg-white/10 text-white font-semibold text-[11px] shrink-0 flex items-center gap-0.5">
                                        <Icons.Streak className="w-3 h-3 shrink-0" />
                                        {getActiveStreak(user)}
                                    </span>
                                )}
                            </div>
                            <span className="text-[12.5px] text-white/50 leading-none truncate block mt-0.5">
                                @{user?.username?.toLowerCase().split(' ').join('')}
                            </span>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-2 text-[12px] text-white/60">
                                <span><strong className="text-white font-semibold tabular-nums">{getUniqueCount(user?.followers)}</strong> {t('FOLLOWERS') || 'Followers'}</span>
                                <span className="text-white/25">·</span>
                                <span><strong className="text-white font-semibold tabular-nums">{getUniqueCount(user?.following)}</strong> {t('FOLLOWING')}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 2. CLEAN PLATFORM NAV ITEMS */}
                <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar py-2.5 flex flex-col justify-between" style={{ WebkitOverflowScrolling: 'touch' }}>
                    <div className="flex flex-col gap-0.5 px-3">
                        {[
                            { id: 'home', icon: Icons.Home, label: t('HOME') || 'Home', action: () => handleLink('home') },
                            { id: 'cartels', icon: Icons.Users, label: t('CARTELS', 'Sessions'), action: () => handleLink('cartels') },
                            { id: 'chat', icon: Icons.MessageSquare, label: t('WHISPERS') || 'Whispers', action: () => handleModalOpen(onOpenChat) },
                            { id: 'bubbles', icon: Icons.ThoughtBubble, label: t('BUBBLES', 'Thought Bubbles'), action: () => handleModalOpen(onOpenBubbles) },
                            { id: 'website_builder', icon: Icons.LayoutTemplate, label: t('WEBSITE_BUILDER', 'Website Builder'), action: () => handleModalOpen(onOpenWebsiteBuilder) },
                            { id: 'alerts', icon: Icons.Bell, label: t('NOTIFICATIONS_TITLE') || 'Notifications', badge: alerts?.filter(n => !n.read).length, action: () => handleLink('alerts') },
                            { divider: true },
                            { id: 'settings', icon: Icons.Settings, label: t('SETTINGS_PRIVACY', 'Settings and privacy'), action: () => handleModalOpen(onOpenSettings) }
                        ].map((item, idx) => {
                            if (item.divider) {
                                return (
                                    <div key={`div-${idx}`} className="my-2 mx-2 h-[1px] bg-white/[0.08]" />
                                );
                            }
                            const isActive = activeTab === item.id;
                            const IconComponent = item.icon;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        item.action();
                                    }}
                                    style={{
                                        outline: 'none',
                                        WebkitTapHighlightColor: 'transparent',
                                        touchAction: 'manipulation'
                                    }}
                                    className={`nav-drawer-item w-full px-3.5 py-2.5 flex items-center gap-3.5 rounded-xl group select-none cursor-pointer transition-colors duration-150 relative ${
                                        isActive
                                            ? 'bg-white/[0.1] text-white'
                                            : 'text-white/85 sm:hover:bg-white/[0.06] sm:hover:text-white'
                                    }`}
                                >
                                    <IconComponent
                                        className={`w-[21px] h-[21px] shrink-0 transition-colors duration-150 ${
                                            isActive
                                                ? 'text-white'
                                                : 'text-white/70 sm:group-hover:text-white'
                                        }`}
                                        fill={isActive && item.id !== 'bubbles' ? 'currentColor' : 'none'}
                                        stroke="currentColor"
                                        strokeWidth={isActive ? '2.1' : '1.85'}
                                        shapeRendering="geometricPrecision"
                                    />

                                    <span
                                        className={`text-[15.5px] leading-snug text-left flex-1 line-clamp-2 font-sans ${
                                            isActive ? 'text-white font-semibold' : 'text-white/90 font-medium sm:group-hover:text-white'
                                        }`}
                                        style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif", textTransform: 'none' }}
                                    >
                                        {item.label}
                                    </span>

                                    {item.badge > 0 && (
                                        <div className="min-w-[20px] h-[20px] px-1.5 bg-red-600 text-white rounded-full flex items-center justify-center shrink-0">
                                            <span className="text-[10px] font-bold leading-none tabular-nums">
                                                {item.badge > 9 ? '9+' : item.badge}
                                            </span>
                                        </div>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* 3. LOGOUT & FOOTER */}
                    <div className="px-3 pt-2.5 pb-[max(14px,calc(10px+env(safe-area-inset-bottom,0px)))] border-t border-white/[0.08] mt-2 flex flex-col gap-2">
                        <button
                            type="button"
                            onClick={() => { onLogout(); onClose(); }}
                            style={{
                                outline: 'none',
                                WebkitTapHighlightColor: 'transparent',
                                touchAction: 'manipulation'
                            }}
                            className="nav-drawer-item w-full px-3.5 py-2.5 flex items-center gap-3.5 rounded-xl text-white/90 sm:hover:bg-white/[0.06] sm:hover:text-white transition-colors duration-150 cursor-pointer touch-manipulation select-none"
                        >
                            <Icons.Logout className="w-[21px] h-[21px] shrink-0 text-white/75" strokeWidth="1.9" stroke="currentColor" shapeRendering="geometricPrecision" />
                            <span
                                className="text-[15.5px] font-medium leading-snug text-left font-sans text-white"
                                style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif", textTransform: 'none' }}
                            >
                                {t('LOGOUT')}
                            </span>
                        </button>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 pt-1 text-[11px] text-white/45">
                            <button type="button" onClick={() => { onOpenTerms(); handleClose(); }} className="sm:hover:text-white transition-colors cursor-pointer text-left">{t('TERMS_OF_SERVICE')}</button>
                            <span className="text-white/25">·</span>
                            <button type="button" onClick={() => { onOpenPrivacy(); handleClose(); }} className="sm:hover:text-white transition-colors cursor-pointer text-left">{t('PRIVACY_POLICY')}</button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

const LegalModal = ({ isOpen, onClose, title, content, t }) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={onClose} />
            <div className="relative w-full max-w-2xl max-h-[80vh] bg-[#0a0a0a]  rounded-[2rem] overflow-hidden flex flex-col shadow-2xl animate-zoom-in">
                <div className="p-4 sm:p-6 border-b border-white/10 flex items-center justify-between gap-3">
                    <h2 className="text-base sm:text-xl font-black text-white uppercase tracking-widest truncate min-w-0">{title}</h2>
                    <button onClick={() => { onClose(); }} className="p-2  rounded-full  text-gray-400  shrink-0  touch-manipulation">
                        <Icons.X className="w-6 h-6" />
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto p-6 text-gray-400 space-y-4 font-medium text-sm leading-relaxed no-scrollbar select-text">
                    {content}
                </div>
                <div className="p-6 border-t border-white/10 flex justify-end">
                    <button onClick={() => { onClose(); }} className="px-8 py-3 bg-white text-black font-black rounded-xl hover:scale-105   uppercase tracking-widest text-xs touch-manipulation">
                        {t('GOT_IT')}
                    </button>
                </div>
            </div>
        </div>
    );
};


const MissionsLeaderboardModal = ({ isOpen, onClose, t, currentUser }) => {
    const [leaders, setLeaders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showScrollTop, setShowScrollTop] = useState(false);
    const scrollRef = useRef(null);

    useEffect(() => {
        if (!isOpen) return;
        const fetchLeaders = async () => {
            setLoading(true);
            try {
                const getMissionsCount = (user) => Math.max(user.missionsCompletedCount || 0, getActiveStreak(user));
                
                const allRes = await axios.get('/users');
                const allUsers = allRes.data || [];
                
                // Active Warriors (sorted by current active streak)
                const activeSorted = [...allUsers]
                    .sort((a, b) => {
                        const streakDiff = getActiveStreak(b) - getActiveStreak(a);
                        if (streakDiff !== 0) return streakDiff;
                        return getMissionsCount(b) - getMissionsCount(a);
                    })
                    .slice(0, 50);
                    
                setLeaders(activeSorted);
            } catch (err) {
                console.error("Failed to fetch users:", err);
            } finally {
                setLoading(false);
            }
        };
        fetchLeaders();
    }, [isOpen]);

    // Scroll handler for leaderboard
    useEffect(() => {
        if (!isOpen) return;
        const el = scrollRef.current;
        if (!el) return;
        
        const handleScroll = () => {
            setShowScrollTop(el.scrollTop > 300);
        };
        el.addEventListener('scroll', handleScroll, { passive: true });
        return () => el.removeEventListener('scroll', handleScroll);
    }, [isOpen]);

    if (!isOpen) return null;

    const currentData = leaders;
    const top3 = currentData.slice(0, 3);
    const rest = currentData.slice(3);

    return createPortal(
        <div className="fixed inset-0 z-[6000] bg-black/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4" style={{ isolation: 'isolate' }}>
            <motion.div 
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="w-full max-w-2xl flex flex-col max-h-[85vh] sm:max-h-[90vh] relative"
            >
                <div 
                    className="w-full bg-gradient-to-br from-[#0f0f12] to-[#050507] border border-white/10 rounded-3xl overflow-hidden flex flex-col"
                >
                    <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-orange-400 via-red-500 to-orange-400" />
                    
                    <div className="p-6 border-b border-white/5 flex items-center justify-between shrink-0 relative z-10">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-orange-400 to-red-600 flex items-center justify-center shrink-0">
                                <Icons.Trophy className="w-6 h-6 text-black" />
                            </div>
                            <div className="min-w-0">
                                <h2 className="text-xl font-black text-white uppercase tracking-widest truncate">{t('RANK_LIST', 'Rank List')}</h2>
                                <p className="text-xs text-orange-500 font-bold uppercase tracking-wider truncate">{t('TOP_WARRIORS', 'Top Warriors')}</p>
                            </div>
                        </div>
                        <button onClick={onClose} className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-all text-white/70 hover:text-white"
                                style={{backdropFilter: 'blur(20px)', border: '1px solid rgba(255,255,255,0.1)'}}>
                            <Icons.X className="w-5 h-5" />
                        </button>
                    </div>

                    <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 relative z-10 custom-scrollbar">
                        {loading ? (
                            <div className="flex justify-center py-12">
                                <Icons.Loader className="w-10 h-10 text-orange-500 animate-spin" />
                            </div>
                        ) : currentData.length === 0 ? (
                            <div className="text-center py-10 text-white/50 font-bold uppercase tracking-widest text-sm">
                                {t('NO_ACTIVE_STREAKS', 'No active streaks yet')}
                            </div>
                        ) : (
                            <>
                                {/* Top 3 */}
                                {top3.length > 0 && (
                                    <div className="mb-6">
                                        <div className="flex items-end justify-center gap-2 sm:gap-4 pt-4">
                                            {/* 2nd Place */}
                                            {top3[1] && (
                                                <div className="flex flex-col items-center w-1/3 max-w-[110px]">
                                                    <div className="w-12 h-12 flex items-center justify-center mb-2">
                                                        <span className="text-2xl font-black text-gray-300">2</span>
                                                    </div>
                                                    <div className="relative">
                                                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden">
                                                            <ProfileAvatar user={top3[1]} size="large" priority={true} className="w-full h-full" />
                                                        </div>
                                                    </div>
                                                    <p className="text-sm font-black text-white mt-2 truncate w-full text-center">{top3[1].username}</p>
                                                    <p className="text-xs font-bold text-gray-400 flex items-center justify-center gap-1"><Icons.Streak className="w-4 h-4 shrink-0" /> {getActiveStreak(top3[1])}</p>
                                                    <div className="w-full h-10 sm:h-12 bg-gradient-to-br from-gray-700 to-gray-800 rounded-t-2xl mt-1 flex items-center justify-center border border-white/10">
                                                        <span className="text-xs font-black text-gray-400">SILVER</span>
                                                    </div>
                                                </div>
                                            )}
                                            
                                            {/* 1st Place */}
                                            {top3[0] && (
                                                <div className="flex flex-col items-center w-1/3 max-w-[140px] z-10">
                                                    <div className="w-16 h-16 flex items-center justify-center mb-2">
                                                        <span className="text-4xl font-black text-yellow-400">1</span>
                                                    </div>
                                                    <div className="relative">
                                                        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden">
                                                            <ProfileAvatar user={top3[0]} size="large" priority={true} className="w-full h-full" />
                                                        </div>
                                                    </div>
                                                    <p className="text-base sm:text-lg font-black text-yellow-400 mt-2 truncate w-full text-center">{top3[0].username}</p>
                                                    <p className="text-xs sm:text-sm font-bold text-yellow-500 flex items-center justify-center gap-1"><Icons.Streak className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" /> {getActiveStreak(top3[0])}</p>
                                                    <div className="w-full h-12 sm:h-16 bg-gradient-to-br from-yellow-600 to-yellow-800 rounded-t-2xl mt-1 flex items-center justify-center border border-white/10">
                                                        <span className="text-xs sm:text-sm font-black text-yellow-200">GOLD</span>
                                                    </div>
                                                </div>
                                            )}
                                            
                                            {/* 3rd Place */}
                                            {top3[2] && (
                                                <div className="flex flex-col items-center w-1/3 max-w-[110px]">
                                                    <div className="w-12 h-12 flex items-center justify-center mb-2">
                                                        <span className="text-2xl font-black text-amber-600">3</span>
                                                    </div>
                                                    <div className="relative">
                                                        <div className="w-14 h-14 sm:w-18 sm:h-18 rounded-full overflow-hidden">
                                                            <ProfileAvatar user={top3[2]} size="large" priority={true} className="w-full h-full" />
                                                        </div>
                                                    </div>
                                                    <p className="text-sm font-black text-white mt-2 truncate w-full text-center">{top3[2].username}</p>
                                                    <p className="text-xs font-bold text-amber-600 flex items-center justify-center gap-1"><Icons.Streak className="w-4 h-4 shrink-0" /> {getActiveStreak(top3[2])}</p>
                                                    <div className="w-full h-8 sm:h-10 bg-gradient-to-br from-amber-800 to-amber-900 rounded-t-2xl mt-1 flex items-center justify-center border border-white/10">
                                                        <span className="text-xs font-black text-amber-300">BRONZE</span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Rest of the list */}
                                {rest.map((u, idx) => {
                                    const rank = idx + 4;
                                    const currentStreak = getActiveStreak(u);
                                    
                                    return (
                                    <motion.div 
                                        key={u._id}
                                        initial={{ opacity: 0, x: -20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: idx * 0.05 }}
                                        className={`p-4 rounded-2xl flex items-center gap-4 transition-all ${u._id === currentUser?._id ? 'bg-gradient-to-r from-[#bf953f]/15 to-[#bf953f]/5 border-2 border-[#bf953f]/40 scale-[1.01]' : 'bg-gradient-to-r from-white/5 to-white/[0.02] border border-white/10 hover:border-white/20 hover:scale-[1.01]'}`}
                                    >
                                        <div className="w-10 h-10 shrink-0 flex items-center justify-center font-black text-xl text-white/40">
                                            #{rank}
                                        </div>
                                        <div className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 relative">
                                            <ProfileAvatar user={u} size="large" className="w-full h-full" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="font-black text-white text-sm sm:text-base flex items-center gap-2 min-w-0">
                                                <span className="truncate">{u.username}</span>
                                                {u._id === currentUser?._id && <span className="shrink-0 text-[9px] bg-[#bf953f]/20 text-[#bf953f] px-2 py-0.5 rounded-full uppercase tracking-widest border border-[#bf953f]/30">{t('YOU', 'You')}</span>}
                                            </div>
                                            <div className="flex items-center gap-3 mt-1">
                                                <div className={`font-black text-xs sm:text-sm flex items-center gap-1.5 ${currentStreak > 0 ? 'text-orange-400' : 'text-gray-500'}`}>
                                                    <Icons.Streak className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" /> {currentStreak}
                                                </div>
                                            </div>
                                        </div>
                                    </motion.div>
                                    );
                                })}
                            </>
                        )}
                    </div>
                    
                    {showScrollTop && (
                        <button
                            onClick={() => {
                                if (scrollRef.current) {
                                    scrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                                }
                            }}
                            className="fixed bottom-[calc(158px+env(safe-area-inset-bottom))] right-20 sm:right-32 z-[950] w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[var(--glass-bg,rgba(0,0,0,0.6))] shrink-0 flex-none backdrop-blur-xl border border-[var(--app-border,rgba(255,255,255,0.12))] shadow-[0_8px_32px_rgba(0,0,0,0.25)] flex items-center justify-center text-[var(--app-text,#ffffff)] hover:bg-[var(--app-hover)] hover:scale-105 active:scale-95 transition-all duration-300 ease-out"
                            aria-label="Scroll to top"
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 sm:w-10 sm:h-10 text-[var(--gold-primary,#1D9BF0)]">
                                <path d="M12 19V5"></path>
                                <path d="m5 12 7-7 7 7"></path>
                            </svg>
                        </button>
                    )}
                </div>
            </motion.div>
        </div>,
        document.body
    );
};

const MissionsDashboard = ({ user, onUpdateUser, t, lang }) => {
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState(null);
    const [showLeaderboard, setShowLeaderboard] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');

    const hasCompletedToday = useMemo(() => {
        if (!user?.lastMissionCompleted) return false;
        const todayStr = new Date().toISOString().split('T')[0];
        const lastCompletedStr = new Date(user.lastMissionCompleted).toISOString().split('T')[0];
        return todayStr === lastCompletedStr;
    }, [user?.lastMissionCompleted]);

    const [timeLeft, setTimeLeft] = useState('');

    useEffect(() => {
        const updateTimer = () => {
            const now = new Date();
            const tomorrow = new Date();
            tomorrow.setUTCHours(24, 0, 0, 0); // Next UTC midnight
            const diff = tomorrow - now;
            
            const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
            const m = Math.floor((diff / 1000 / 60) % 60);
            const s = Math.floor((diff / 1000) % 60);
            setTimeLeft(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`);
        };
        updateTimer();
        const interval = setInterval(updateTimer, 1000);
        return () => clearInterval(interval);
    }, []);

    // Clear error when mission is completed today
    useEffect(() => {
        if (hasCompletedToday) {
            setErrorMsg(null);
        }
    }, [hasCompletedToday]);

    const handleCompleteMission = async (missionId) => {
        if (submitting || hasCompletedToday) return;
        setSubmitting(true);
        setErrorMsg(null);
        try {
            const res = await axios.post('/users/mission/complete', { missionId });
            const updatedUser = res.data;
            localStorage.setItem('user', JSON.stringify(updatedUser));
            if (onUpdateUser) onUpdateUser(updatedUser);
            // Recalculate top streak immediately
            window.topStreakValue = Math.max(window.topStreakValue || 0, !updatedUser.isPrivate ? getActiveStreak(updatedUser) : 0);
        } catch (err) {
            console.error(err);
            const msg = err.response?.data?.message || err.response?.data?.error || "Failed to submit completion";
            setErrorMsg(msg);
        } finally {
            setSubmitting(false);
        }
    };

    const missionCategories = [
        {
            id: 'gym',
            nameKey: 'CAT_GYM',
            descriptionKey: 'CAT_GYM_DESC',
            icon: '🏋️‍♂️',
            color: 'from-orange-500 to-red-600',
            missions: [
                { id: 'gym_spartan', titleKey: 'MISSION_GYM_SPARTAN', descKey: 'MISSION_GYM_SPARTAN_DESC', icon: '⚔️' },
                { id: 'gym_lift', titleKey: 'MISSION_GYM_LIFT', descKey: 'MISSION_GYM_LIFT_DESC', icon: '🦍' },
                { id: 'gym_cardio', titleKey: 'MISSION_GYM_CARDIO', descKey: 'MISSION_GYM_CARDIO_DESC', icon: <Icons.Streak className="w-8 h-8" /> },
                { id: 'gym_core', titleKey: 'MISSION_GYM_CORE', descKey: 'MISSION_GYM_CORE_DESC', icon: '🛡️' },
                { id: 'gym_endurance', titleKey: 'MISSION_GYM_ENDURANCE', descKey: 'MISSION_GYM_ENDURANCE_DESC', icon: '🏃‍♂️' },
                { id: 'gym_strength', titleKey: 'MISSION_GYM_STRENGTH', descKey: 'MISSION_GYM_STRENGTH_DESC', icon: '🏋️‍♂️' }
            ]
        },
        {
            id: 'adventure',
            nameKey: 'CAT_ADVENTURE',
            descriptionKey: 'CAT_ADVENTURE_DESC',
            icon: '🗺️',
            color: 'from-emerald-400 to-teal-600',
            missions: [
                { id: 'adv_jungle', titleKey: 'MISSION_ADV_JUNGLE', descKey: 'MISSION_ADV_JUNGLE_DESC', icon: '🌴' },
                { id: 'adv_unknown', titleKey: 'MISSION_ADV_UNKNOWN', descKey: 'MISSION_ADV_UNKNOWN_DESC', icon: '🧭' },
                { id: 'adv_mountain', titleKey: 'MISSION_ADV_MOUNTAIN', descKey: 'MISSION_ADV_MOUNTAIN_DESC', icon: '⛰️' },
                { id: 'adv_travel', titleKey: 'MISSION_ADV_TRAVEL', descKey: 'MISSION_ADV_TRAVEL_DESC', icon: '✈️' },
                { id: 'adv_explore', titleKey: 'MISSION_ADV_EXPLORE', descKey: 'MISSION_ADV_EXPLORE_DESC', icon: '🌍' },
                { id: 'adv_nature', titleKey: 'MISSION_ADV_NATURE', descKey: 'MISSION_ADV_NATURE_DESC', icon: '🏕️' },
                { id: 'adv_sea', titleKey: 'MISSION_ADV_SEA', descKey: 'MISSION_ADV_SEA_DESC', icon: '🌊' },
                { id: 'adv_urban', titleKey: 'MISSION_ADV_URBAN', descKey: 'MISSION_ADV_URBAN_DESC', icon: '🏙️' }
            ]
        },
        {
            id: 'survival',
            nameKey: 'CAT_SURVIVAL',
            descriptionKey: 'CAT_SURVIVAL_DESC',
            icon: '🏕️',
            color: 'from-amber-600 to-yellow-500',
            missions: [
                { id: 'surv_fire', titleKey: 'MISSION_SURV_FIRE', descKey: 'MISSION_SURV_FIRE_DESC', icon: <Icons.Streak className="w-8 h-8" /> },
                { id: 'surv_detox', titleKey: 'MISSION_SURV_DETOX', descKey: 'MISSION_SURV_DETOX_DESC', icon: '📵' },
                { id: 'surv_cold', titleKey: 'MISSION_SURV_COLD', descKey: 'MISSION_SURV_COLD_DESC', icon: '🧊' },
                { id: 'surv_shelter', titleKey: 'MISSION_SURV_SHELTER', descKey: 'MISSION_SURV_SHELTER_DESC', icon: '⛺' },
                { id: 'surv_fast', titleKey: 'MISSION_SURV_FAST', descKey: 'MISSION_SURV_FAST_DESC', icon: '⏳' },
                { id: 'surv_hunt', titleKey: 'MISSION_SURV_HUNT', descKey: 'MISSION_SURV_HUNT_DESC', icon: '🏹' }
            ]
        },
        {
            id: 'mind',
            nameKey: 'CAT_MIND',
            descriptionKey: 'CAT_MIND_DESC',
            icon: '🧠',
            color: 'from-blue-500 to-indigo-600',
            missions: [
                { id: 'mind_strategy', titleKey: 'MISSION_MIND_STRATEGY', descKey: 'MISSION_MIND_STRATEGY_DESC', icon: '♟️' },
                { id: 'mind_read', titleKey: 'MISSION_MIND_READ', descKey: 'MISSION_MIND_READ_DESC', icon: '📜' },
                { id: 'mind_puzzle', titleKey: 'MISSION_MIND_PUZZLE', descKey: 'MISSION_MIND_PUZZLE_DESC', icon: '🧩' },
                { id: 'mind_meditate', titleKey: 'MISSION_MIND_MEDITATE', descKey: 'MISSION_MIND_MEDITATE_DESC', icon: '🧘' },
                { id: 'mind_focus', titleKey: 'MISSION_MIND_FOCUS', descKey: 'MISSION_MIND_FOCUS_DESC', icon: '🎯' },
                { id: 'mind_journal', titleKey: 'MISSION_MIND_JOURNAL', descKey: 'MISSION_MIND_JOURNAL_DESC', icon: '✍️' }
            ]
        },
        {
            id: 'combat',
            nameKey: 'CAT_COMBAT',
            descriptionKey: 'CAT_COMBAT_DESC',
            icon: '🥋',
            color: 'from-red-600 to-rose-700',
            missions: [
                { id: 'combat_shadow', titleKey: 'MISSION_COMBAT_SHADOW', descKey: 'MISSION_COMBAT_SHADOW_DESC', icon: '🥷' },
                { id: 'combat_tactics', titleKey: 'MISSION_COMBAT_TACTICS', descKey: 'MISSION_COMBAT_TACTICS_DESC', icon: '🎯' },
                { id: 'combat_spar', titleKey: 'MISSION_COMBAT_SPAR', descKey: 'MISSION_COMBAT_SPAR_DESC', icon: '🥊' },
                { id: 'combat_reflex', titleKey: 'MISSION_COMBAT_REFLEX', descKey: 'MISSION_COMBAT_REFLEX_DESC', icon: '⚡' },
                { id: 'combat_power', titleKey: 'MISSION_COMBAT_POWER', descKey: 'MISSION_COMBAT_POWER_DESC', icon: '💥' },
                { id: 'combat_endurance', titleKey: 'MISSION_COMBAT_ENDURANCE', descKey: 'MISSION_COMBAT_ENDURANCE_DESC', icon: '🩸' }
            ]
        },
        {
            id: 'challenges',
            nameKey: 'CAT_CHALLENGES',
            descriptionKey: 'CAT_CHALLENGES_DESC',
            icon: '🏆',
            color: 'from-purple-500 to-pink-600',
            missions: [
                { id: 'chal_fast', titleKey: 'MISSION_CHAL_FAST', descKey: 'MISSION_CHAL_FAST_DESC', icon: '⚡' },
                { id: 'chal_limit', titleKey: 'MISSION_CHAL_LIMIT', descKey: 'MISSION_CHAL_LIMIT_DESC', icon: '🚀' },
                { id: 'chal_dare', titleKey: 'MISSION_CHAL_DARE', descKey: 'MISSION_CHAL_DARE_DESC', icon: <Icons.Streak className="w-8 h-8" /> },
                { id: 'chal_endure', titleKey: 'MISSION_CHAL_ENDURE', descKey: 'MISSION_CHAL_ENDURE_DESC', icon: '🛡️' },
                { id: 'chal_conquer', titleKey: 'MISSION_CHAL_CONQUER', descKey: 'MISSION_CHAL_CONQUER_DESC', icon: '👑' },
                { id: 'chal_social', titleKey: 'MISSION_CHAL_SOCIAL', descKey: 'MISSION_CHAL_SOCIAL_DESC', icon: '🗣️' }
            ]
        },
        {
            id: 'business',
            nameKey: 'CAT_BUSINESS',
            descriptionKey: 'CAT_BUSINESS_DESC',
            icon: '💼',
            color: 'from-blue-600 to-cyan-500',
            missions: [
                { id: 'biz_launch', titleKey: 'MISSION_BIZ_LAUNCH', descKey: 'MISSION_BIZ_LAUNCH_DESC', icon: '🚀' },
                { id: 'biz_network', titleKey: 'MISSION_BIZ_NETWORK', descKey: 'MISSION_BIZ_NETWORK_DESC', icon: '🤝' },
                { id: 'biz_sales', titleKey: 'MISSION_BIZ_SALES', descKey: 'MISSION_BIZ_SALES_DESC', icon: '💰' },
                { id: 'biz_plan', titleKey: 'MISSION_BIZ_PLAN', descKey: 'MISSION_BIZ_PLAN_DESC', icon: '📝' },
                { id: 'biz_brand', titleKey: 'MISSION_BIZ_BRAND', descKey: 'MISSION_BIZ_BRAND_DESC', icon: '✨' },
                { id: 'biz_growth', titleKey: 'MISSION_BIZ_GROWTH', descKey: 'MISSION_BIZ_GROWTH_DESC', icon: '📈' }
            ]
        },
        {
            id: 'tech',
            nameKey: 'CAT_TECH',
            descriptionKey: 'CAT_TECH_DESC',
            icon: '💻',
            color: 'from-green-500 to-emerald-400',
            missions: [
                { id: 'tech_code', titleKey: 'MISSION_TECH_CODE', descKey: 'MISSION_TECH_CODE_DESC', icon: '👨‍💻' },
                { id: 'tech_debug', titleKey: 'MISSION_TECH_DEBUG', descKey: 'MISSION_TECH_DEBUG_DESC', icon: '🐛' },
                { id: 'tech_deploy', titleKey: 'MISSION_TECH_DEPLOY', descKey: 'MISSION_TECH_DEPLOY_DESC', icon: '🌐' },
                { id: 'tech_learn', titleKey: 'MISSION_TECH_LEARN', descKey: 'MISSION_TECH_LEARN_DESC', icon: '📚' },
                { id: 'tech_algo', titleKey: 'MISSION_TECH_ALGO', descKey: 'MISSION_TECH_ALGO_DESC', icon: '🧠' },
                { id: 'tech_security', titleKey: 'MISSION_TECH_SECURITY', descKey: 'MISSION_TECH_SECURITY_DESC', icon: '🔒' }
            ]
        },
        {
            id: 'elite',
            nameKey: 'CAT_ELITE',
            descriptionKey: 'CAT_ELITE_DESC',
            icon: '💎',
            color: 'from-[#bf953f] to-[#fcf6ba]',
            missions: [
                { id: 'elite_audit', titleKey: 'MISSION_ELITE_AUDIT', descKey: 'MISSION_ELITE_AUDIT_DESC', icon: '📊' },
                { id: 'elite_network', titleKey: 'MISSION_ELITE_NETWORK', descKey: 'MISSION_ELITE_NETWORK_DESC', icon: '🤝' },
                { id: 'elite_invest', titleKey: 'MISSION_ELITE_INVEST', descKey: 'MISSION_ELITE_INVEST_DESC', icon: '📈' }
            ]
        }
    ];

    const [expandedCategory, setExpandedCategory] = useState('gym');
    
    return (
        <div className="p-4 sm:p-6 space-y-6 w-full max-w-full box-border text-left">
            <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                    
                    <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wider flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                        <span className="whitespace-normal sm:whitespace-nowrap">{t('DAILY_MISSIONS')}</span>
                        <button 
                            onClick={() => setShowLeaderboard(true)}
                            className="relative overflow-hidden bg-[#111] hover:bg-black border border-[#bf953f]/50 text-[#bf953f] px-3 py-1.5 rounded-full text-[10px] sm:text-[11px] font-black tracking-widest flex items-center gap-2 transition-all duration-300 hover:scale-105 active:scale-95 group shrink-0 w-fit whitespace-nowrap"
                        >
                            <div className="absolute inset-0 bg-gradient-to-r from-[#bf953f]/0 via-[#bf953f]/10 to-[#bf953f]/0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                            <Icons.Trophy className="w-3.5 h-3.5 shrink-0 text-[#bf953f] group-hover:rotate-12 transition-transform duration-300" />
                            {t('RANK_LIST')}
                        </button>
                    </h3>

                    {getActiveStreak(user) > 0 && (
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="bg-orange-500/10 border border-orange-500/30 text-orange-400 text-sm px-3 py-1.5 rounded-full font-black uppercase tracking-wider flex items-center gap-2 shrink-0">
                                <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> {getActiveStreak(user)} {t('MISSION_STREAK')}
                            </span>
                            <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest shrink-0 border border-white/5 bg-white/5 rounded-full px-2 py-1">
                                ⏳ {hasCompletedToday ? 'Next in' : 'Reset in'} {timeLeft}
                            </span>
                        </div>
                    )}
                </div>
                <p className="text-sm text-gray-300 font-bold uppercase tracking-wide leading-relaxed">{t('MISSIONS_DESC')}</p>
            </div>

            {hasCompletedToday && (
                <div className="p-5 bg-green-500/10 border border-green-500/20 rounded-2xl flex items-center gap-4 animate-fade-in">
                    <div className="w-12 h-12 rounded-full bg-green-500/20 text-green-400 flex items-center justify-center shrink-0">
                        <Icons.Check className="w-6 h-6" />
                    </div>
                    <div className="flex-1">
                        <div className="text-sm font-black text-white uppercase tracking-widest">{t('MISSION_COMPLETED_TODAY')}</div>
                        <div className="text-xs text-gray-400 font-bold uppercase tracking-wider mt-1">{t('MISSION_COME_BACK_TOMORROW')}</div>
                    </div>
                </div>
            )}

            {errorMsg && (
                <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl text-sm font-black text-red-400 uppercase tracking-wide">
                    {errorMsg}
                </div>
            )}

            {/* Quick Navigation Shortcuts */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 py-4">
                {missionCategories.map(cat => (
                    <button
                        key={`nav-${cat.id}`}
                        type="button"
                        onClick={() => {
                            const el = document.getElementById(`category-${cat.id}`);
                            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className={`shrink-0 flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full border border-white/10 bg-white/5 hover:bg-white/10 active:scale-95 transition-all duration-300 touch-manipulation liquid-glass-video-panel`}
                    >
                        <span className="text-base sm:text-lg">{cat.icon}</span>
                        <span className="font-bold text-[10px] sm:text-xs uppercase tracking-widest">{t(cat.nameKey)}</span>
                    </button>
                ))}
            </div>

            {/* All Categories */}
            <div className="flex flex-col gap-12 mt-4">
            {missionCategories.map(category => (
                <div key={category.id} id={`category-${category.id}`} className="space-y-4 scroll-mt-24">
                    <div className="space-y-1">
                        <h4 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wider flex items-center gap-2">
                            <span>{category.icon}</span>
                            {t(category.nameKey)}
                        </h4>
                        <p className="text-sm text-gray-400 font-medium">{t(category.descriptionKey)}</p>
                    </div>
                    
                    <div className="flex flex-col gap-4 sm:gap-6 w-full">
                        {category.missions.map(m => (
                            <div
                                key={m.id}
                                className={`w-full p-5 sm:p-6 border rounded-2xl flex flex-col items-start justify-between gap-5 transition-all duration-300 liquid-glass-video-panel ${
                                    hasCompletedToday ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer hover:scale-[1.01] hover:border-white/20'
                                }`}
                            >
                                <div className="flex items-start gap-5 w-full">
                                    <span className="text-4xl sm:text-5xl shrink-0">{m.icon}</span>
                                    <div className="flex-1 w-full">
                                        <h4 className="text-lg sm:text-xl font-black text-white uppercase tracking-wider">{m.titleKey ? t(m.titleKey) : m.title}</h4>
                                    <p className="text-sm text-gray-300 font-bold uppercase tracking-wide mt-2 leading-relaxed">{m.descKey ? t(m.descKey) : m.desc}</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={submitting || hasCompletedToday}
                                    onClick={() => handleCompleteMission(m.id)}
                                    className={`w-full px-8 py-4 rounded-xl text-base font-black uppercase tracking-widest transition-all duration-300 touch-manipulation ${
                                        hasCompletedToday
                                            ? 'bg-white/5 border border-white/10 text-gray-500 cursor-not-allowed'
                                            : 'bg-gradient-to-r from-[var(--gold-primary)] to-[#ffb700] text-black shadow-xl shadow-[var(--gold-primary)]/40 hover:scale-105 active:scale-95'
                                    }`}
                                >
                                    {submitting ? '...' : t('MISSION_COMPLETE')}
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            ))}
            </div>
            <MissionsLeaderboardModal 
                isOpen={showLeaderboard}
                onClose={() => setShowLeaderboard(false)}
                currentUser={user}
                t={t}
            />
        </div>
    );
};

const ProfileModal = ({
    isOpen, onClose, profileUser, currentUser, allUsers, preloadedPosts, posts, onFollow, onUpdateUser, onViewProfile, onOpenChat, onOpenDetail, onOpenCreate, imgKey, setImgKey, fetchSpecificUser, lastDeletedPostId, followLoading, addToast, onDeletePost, onLike, onDislike, onRepost, onSave = null, onReact = null, onComment, onEditComment, onDeleteComment, onLikeComment = null, onReactComment = null, onPinComment = null, onEditPost, onShare, onShareProfile, onHashtagClick, loadingActions, selectedPost, deletingPostIds, onOpenSubscription = null, onOpenAccountSwitcher, onMediaClick, onOpenWebsiteBuilder, onOpenComments = null, canProfileBack = false, onProfileBack = null }) => {
    const { t, lang } = useTranslation(currentUser);
    const hasEnoughEquity = currentUser ? (currentUser.sharesBalance || 0) >= 0.01 : false;

    const [isEditing, setIsEditing] = useState(false);
    const [userData, setUserData] = useState(profileUser);
    const [activeList, setActiveList] = useState(null);
    const optimisticProfileEditRef = useRef(null);
    const profileSaveInFlightRef = useRef(false);
    const fetchSpecificUserRef = useRef(fetchSpecificUser);
    fetchSpecificUserRef.current = fetchSpecificUser;
    const lastOpenedProfileKeyRef = useRef(null);
    const loadedPostsForIdRef = useRef(null);
    const activePostsRequestIdRef = useRef(0);
    const { viewportBounds: profileViewportBounds } = useVisualViewportBounds(isOpen);

    // INSTANT STATUS REFRESH: Reset tab & fetch latest data ONLY when opening or switching to a different profile
    useEffect(() => {
        if (!isOpen) {
            lastOpenedProfileKeyRef.current = null;
            return;
        }
        const profileKey = safeId(profileUser) || (profileUser?.username || '').trim().replace(/^@+/, '').toLowerCase();
        if (!profileKey || lastOpenedProfileKeyRef.current === profileKey) return;
        lastOpenedProfileKeyRef.current = profileKey;

        setActiveTab('ALL');
        const refreshFn = fetchSpecificUserRef.current;
        if (profileUser?._id && refreshFn) {
            refreshFn(profileUser._id);
        } else if (profileUser?.username) {
            axios.get(`/users/username/${encodeURIComponent(profileUser.username)}?t=${Date.now()}`, { timeout: 35000, _maxRetries: 4 })
                .then(res => {
                    if (res.data && res.data._id) {
                        setUserData(prev => ({ ...(prev || {}), ...res.data }));
                    } else {
                        setLoadingPosts(false);
                    }
                })
                .catch(() => {
                    setLoadingPosts(false);
                });
        }
    }, [isOpen, profileUser?._id, profileUser?.username]);

    // SYNC PROFILE DATA: Keep userData perfectly aligned with global database changes
    useEffect(() => {
        if (profileUser) {
            const targetId = safeId(profileUser);
            const latest = (allUsers || []).find(u => 
                (targetId && isSameId(u._id, targetId)) || 
                (profileUser.username && (u.username || '').toLowerCase() === profileUser.username.toLowerCase())
            ) || profileUser;

            const pending = optimisticProfileEditRef.current;
            if (pending && isSameId(pending.user?._id, latest?._id)) {
                if (Date.now() < pending.until) {
                    setUserData({
                        ...latest,
                        ...pending.user,
                        settings: {
                            ...(latest?.settings || {}),
                            ...(pending.user?.settings || {})
                        }
                    });
                    return;
                }
                optimisticProfileEditRef.current = null;
            }
            setUserData(latest);
        }
    }, [profileUser, allUsers]);
    const [clickLock, setClickLock] = useState(false);
    const [confirmed18Plus, setConfirmed18Plus] = useState(false);
    useEffect(() => {
        setConfirmed18Plus(false);
    }, [profileUser?._id, isOpen]);
    const lastOpenedAt = useRef(Date.now());
    const [bio, setBio] = useState(profileUser?.bio || "");
    const [editUsername, setEditUsername] = useState(profileUser?.username || "");
    const [profileDescriptor, setProfileDescriptor] = useState(normalizeProfileDescriptor(profileUser?.profileDescriptor || ""));
    const [founderAffiliation, setFounderAffiliation] = useState(getFounderAffiliation(profileUser));
    const [activeTab, setActiveTab] = useState('ALL');
    const [userSpecificPosts, setUserSpecificPosts] = useState(preloadedPosts || []);
    const [loadingPosts, setLoadingPosts] = useState(false);
    const [expandedDates, setExpandedDates] = useState({});
    const [coverPicError, setCoverPicError] = useState(false);
    const fileRef = useRef(null);
    const coverFileRef = useRef(null);
    const bioTextareaRef = useRef(null);
    const [coverUploading, setCoverUploading] = useState(false);
    const [profileUploading, setProfileUploading] = useState(false);
    const [profileSaving, setProfileSaving] = useState(false);

    const displayUser = React.useMemo(() => {
        if (!profileUser) return null;
        const profileUserId = safeId(profileUser);
        const currentUserId = safeId(currentUser);
        const isMe = isSameId(profileUserId, currentUserId);

        // 1. Determine the "base" data source (detailed info like bio)
        // Prefer local optimistic data first so profile edits are visible instantly,
        // even before the parent/currentUser poll catches up.
        const base = isMe ? (userData || currentUser || profileUser) : (userData || profileUser);

        // 2. Get "live" status (online status, latest follower counts) from global users list
        const live = allUsers.find(u => isSameId(u._id, base?._id)) || {};

        // 3. Merge: Prioritize 'base' for identity/bio, but use 'live' for real-time status
        // We merge live first, then base, so base fields (like bio/username) always win
        const merged = {
            ...live,
            ...base,
            username: base?.username || live?.username || profileUser?.username || 'Unknown Agent',
            // Ensure some live fields from the global sync win if they are present
            lastSeen: live.lastSeen || base.lastSeen,
            isOnline: typeof live.isOnline === 'boolean' ? live.isOnline : base.isOnline,
            followers: live.followers || base.followers || [],
            following: live.following || base.following || [],
            followRequests: live.followRequests || base.followRequests || [],
            profileDescriptor: normalizeProfileDescriptor(base?.profileDescriptor ?? live?.profileDescriptor ?? profileUser?.profileDescriptor ?? ''),
            founderAffiliation: sanitizeAffiliation(base?.founderAffiliation ?? live?.founderAffiliation ?? profileUser?.founderAffiliation ?? getFounderAffiliation(base) ?? getFounderAffiliation(live) ?? getFounderAffiliation(profileUser)),
            settings: {
                ...(live?.settings || {}),
                ...(profileUser?.settings || {}),
                ...(base?.settings || {})
            }
        };

        return merged;
    }, [profileUser, currentUser, userData, allUsers]);

    const isMe = isSameId(displayUser, currentUser);
    const isFounderProfile = displayUser?.role === 'Founder';
    const profileBackground = getBackgroundEntry(getBackgroundMode(currentUser));
    const canShowProfileShareButton = (isMe
        ? currentUser?.settings?.showProfileShareButton
        : displayUser?.settings?.showProfileShareButton) !== false;

    const toggleDate = (dateKey) => {
        // Disabled clicking - folders are always open
    };

    useEffect(() => {
        if (displayUser && !isEditing) {
            setBio(displayUser.bio || "");
            setEditUsername(displayUser.username || "");
            setProfileDescriptor(normalizeProfileDescriptor(displayUser.profileDescriptor || ""));
            setFounderAffiliation(getFounderAffiliation(displayUser));
        }
    }, [displayUser, isEditing]);

    useEffect(() => {
        if (isEditing) {
            profileSaveInFlightRef.current = false;
            setProfileSaving(false);
        }
    }, [isEditing]);

    const handleProfileSave = useCallback(async () => {
        if (profileSaveInFlightRef.current || profileSaving) return;
        const previousUserSnapshot = displayUser ? {
            ...displayUser,
            settings: {
                ...(displayUser?.settings || {})
            }
        } : null;
        profileSaveInFlightRef.current = true;
        setProfileSaving(true);

        const trimmedBio = bio?.trim() || "";
        const trimmedUsername = editUsername?.trim() || "";
        const nextProfileDescriptor = normalizeProfileDescriptor(profileDescriptor || '');
        const nextFounderAffiliation = sanitizeAffiliation(founderAffiliation);
        const optimisticUser = {
            ...displayUser,
            bio: trimmedBio,
            username: trimmedUsername || displayUser?.username,
            profileDescriptor: nextProfileDescriptor,
            founderAffiliation: nextFounderAffiliation
        };

        try {
            const res = await axios.put(`/users/${displayUser?._id}`, {
                bio: trimmedBio,
                username: trimmedUsername,
                profileDescriptor: nextProfileDescriptor,
                founderAffiliation: nextFounderAffiliation
            }, { timeout: 15000 });

            if (!res.data) return;

            const mergedUpdatedUser = {
                ...optimisticUser,
                ...res.data,
                settings: {
                    ...(optimisticUser?.settings || {}),
                    ...(res.data?.settings || {})
                }
            };
            optimisticProfileEditRef.current = {
                user: mergedUpdatedUser,
                until: Date.now() + 5000
            };
            if (isSameId(displayUser?._id, currentUser?._id)) {
                localStorage.setItem('user', JSON.stringify(mergedUpdatedUser));
            }
            setUserData(prev => ({ ...(prev || {}), ...mergedUpdatedUser }));
            if (onUpdateUser) onUpdateUser(mergedUpdatedUser);
            fetchSpecificUser?.(displayUser?._id);
            setActiveList(null);
            setIsEditing(false);
            if (addToast) addToast(t('PROFILE_UPDATED') || "Profile updated!", 'success');
        } catch (e) {
            console.error(e);
            optimisticProfileEditRef.current = null;
            if (displayUser) {
                setUserData(prev => ({ ...(prev || {}), ...(previousUserSnapshot || {}) }));
                if (isSameId(displayUser?._id, currentUser?._id) && previousUserSnapshot) {
                    onUpdateUser?.(previousUserSnapshot);
                }
            }
            if (addToast) addToast(e.response?.data?.message || e.response?.data || "Update failed.", 'error');
        } finally {
            profileSaveInFlightRef.current = false;
            setProfileSaving(false);
        }
    }, [
        addToast,
        bio,
        currentUser?._id,
        displayUser,
        editUsername,
        fetchSpecificUser,
        founderAffiliation,
        onUpdateUser,
        profileDescriptor,
        profileSaving,
        t
    ]);

    useEffect(() => { setCoverPicError(false); }, [displayUser?.coverPic]);

    const userStories = React.useMemo(() => (posts || []).filter(p => {
        const pId = String(p.author?._id || p.author);
        const uId = String(profileUser?._id || (typeof profileUser === 'string' ? profileUser : ''));
        return pId === uId && p.isStory;
    }), [posts, profileUser]);


    const resolvedTargetUserId = React.useMemo(() => {
        const directId = safeId(profileUser);
        if (directId) return directId;
        const expectedUsername = (profileUser?.username || '').trim().replace(/^@+/, '').toLowerCase();
        const matchesUser = (candidate) => {
            const cid = safeId(candidate);
            if (!cid) return false;
            if (!expectedUsername) return true;
            const cu = (candidate?.username || '').trim().replace(/^@+/, '').toLowerCase();
            return cu === expectedUsername || cu.replace(/\s+/g, '') === expectedUsername.replace(/\s+/g, '');
        };
        return (matchesUser(userData) ? safeId(userData) : null)
            || (matchesUser(displayUser) ? safeId(displayUser) : null);
    }, [profileUser?._id, profileUser?.username, userData?._id, userData?.username, displayUser?._id, displayUser?.username]);

    useEffect(() => {
        if (!isOpen) {
            loadedPostsForIdRef.current = null;
            activePostsRequestIdRef.current += 1;
            setLoadingPosts(false);
            return;
        }

        if (!resolvedTargetUserId) {
            if (preloadedPosts?.length > 0) {
                setUserSpecificPosts(preloadedPosts);
                setLoadingPosts(false);
            } else {
                setUserSpecificPosts([]);
                // Keep loading indicator only briefly if username resolution is still in flight
                setLoadingPosts(Boolean(profileUser?.username));
            }
            return;
        }

        if (loadedPostsForIdRef.current === resolvedTargetUserId) {
            setLoadingPosts(false);
            return;
        }

        const hasPreloadedPosts = preloadedPosts?.length > 0;
        if (hasPreloadedPosts) {
            setUserSpecificPosts(preloadedPosts);
            setLoadingPosts(false);
        } else {
            setUserSpecificPosts([]);
            setLoadingPosts(true);
        }

        const reqId = ++activePostsRequestIdRef.current;

        (async () => {
            try {
                const res = await axios.get(`/posts/user/${resolvedTargetUserId}`, { timeout: 35000, _maxRetries: 4 });
                if (activePostsRequestIdRef.current !== reqId) return;
                loadedPostsForIdRef.current = resolvedTargetUserId;
                setUserSpecificPosts(Array.isArray(res.data) ? res.data : []);
            } catch (e) {
                console.error("Profile posts fetch error:", e);
                if (activePostsRequestIdRef.current !== reqId) return;
                if (!hasPreloadedPosts) {
                    setUserSpecificPosts([]);
                }
            } finally {
                if (activePostsRequestIdRef.current === reqId) {
                    setLoadingPosts(false);
                }
            }
        })();
    }, [isOpen, resolvedTargetUserId, profileUser?.username]);

    // LIVE SYNC: React to global deletions if the profile is open
    useEffect(() => {
        if (lastDeletedPostId) {
            setUserSpecificPosts(prev => prev.filter(p => p._id !== lastDeletedPostId));
        }
    }, [lastDeletedPostId]);

    // LIVE SYNC: React to repost changes - remove un-reposted posts from profile immediately
    useEffect(() => {
        if (!isOpen || !profileUser?._id) return;
        const profileUserId = String(profileUser._id);

        const handleReposted = ({ postId, reposts, newRepostPost, isReposting }) => {
            setUserSpecificPosts(prev => {
                let updated = prev.map(p => {
                    if (String(p._id) !== String(postId)) return p;
                    return { ...p, reposts };
                });
                
                if (isReposting && newRepostPost && String(newRepostPost.repostedBy?._id || newRepostPost.repostedBy) === profileUserId) {
                    // Add repost post to profile
                    updated = [newRepostPost, ...updated.filter(p => String(p._id) !== String(newRepostPost._id))];
                } else if (!isReposting) {
                    // Remove repost post from profile
                    updated = updated.filter(p => !(p.isRepost && String(p.originalPost) === String(postId) && String(p.repostedBy?._id || p.repostedBy) === profileUserId));
                }
                
                return updated;
            });
        };

        socket.on('post.reposted', handleReposted);
        return () => socket.off('post.reposted', handleReposted);
    }, [isOpen, profileUser?._id]);

    // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> PERFORMANCE FIX: Sync engagement counts from global feed WITHOUT wiping out older/archived profile posts not in the latest feed slice
    useEffect(() => {
        if (!isOpen || !posts || posts.length === 0 || !userSpecificPosts || userSpecificPosts.length === 0) return;

        const globalPostMap = new Map(posts.map(p => [String(p._id), p]));

        let hasChanges = false;
        const synced = userSpecificPosts.map(localPost => {
            const globalPost = globalPostMap.get(String(localPost._id));
            if (!globalPost) return localPost;

            if (localPost.likes !== globalPost.likes ||
                localPost.dislikes !== globalPost.dislikes ||
                localPost.reposts !== globalPost.reposts ||
                localPost.saves !== globalPost.saves ||
                localPost.reactions !== globalPost.reactions ||
                localPost.comments !== globalPost.comments) {
                hasChanges = true;
                return {
                    ...localPost,
                    likes: globalPost.likes,
                    dislikes: globalPost.dislikes,
                    reposts: globalPost.reposts,
                    saves: globalPost.saves,
                    reactions: globalPost.reactions,
                    comments: globalPost.comments,
                };
            }
            return localPost;
        });

        if (hasChanges) setUserSpecificPosts(synced);
    }, [posts, isOpen]);

    const userPosts = React.useMemo(() => {
        const uid = safeId(displayUser) || safeId(profileUser) || safeId(userData);
        return (userSpecificPosts || []).filter(p => {
            // Strict exclusion of stories from the main grid, UNLESS it's a repost from someone else
            if (p.isStory === true || String(p.isStory) === 'true') {
                const isOriginalAuthor = uid && String(p.author?._id || p.author) === String(uid);
                if (isOriginalAuthor) return false;
            }

            const isVideo = isYouTubeUrl(p.videoUrl)
                || (typeof p.videoUrl === 'string' && p.videoUrl.trim().length > 0)
                || (typeof p.image === 'string' && /\.(mp4|mov|webm|avi|m4v)(\?.*)?$/i.test(p.image));
            const hasPhoto = Boolean(p.image && !/\.(mp4|mov|webm|avi|m4v)(\?.*)?$/i.test(p.image));
            const hasMedia = Boolean(p.image || p.videoUrl || p.audioUrl);
            const isRepost = Boolean(
                uid && (
                    (p.isRepost && isSameId(p.repostedBy, uid)) ||
                    (Array.isArray(p.reposts) && p.reposts.some(id => isSameId(id, uid)) && !isSameId(p.author, uid))
                )
            );

            if (activeTab === 'VIDEO') return isVideo;
            if (activeTab === 'PHOTOS') return hasPhoto;
            if (activeTab === 'POSTS') return !hasMedia;
            if (activeTab === 'REPOSTS') return isRepost;
            return true;
        });
    }, [userSpecificPosts, activeTab, profileUser, displayUser, userData]);

    const groupedUserPosts = React.useMemo(() => {
        const groups = {};
        userPosts.forEach(p => {
            const date = new Date(p.createdAt);
            const locale = lang === 'el' ? 'el-GR' : lang === 'de' ? 'de-DE' : 'en-US';
            const key = date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
            if (!groups[key]) groups[key] = [];
            groups[key].push(p);
        });
        return groups;
    }, [userPosts, lang]);

    // Prevent immediate clicks on list items to avoid ghost-touch from the count button
    useEffect(() => {
        if (activeList) {
            setClickLock(true);
            const timer = setTimeout(() => setClickLock(false), 300); // reduced to 300ms for better UX
            return () => clearTimeout(timer);
        }
    }, [activeList]);

    const getListUsers = () => {
        if (!activeList || !displayUser) return [];
        const ids = activeList === 'followers' ? displayUser.followers : displayUser.following;
        return (allUsers || []).filter(u => ids?.some(id => isSameId(id, u._id)));
    };

    if (!isOpen || !profileUser) return null;

    const isFollowing = currentUser?.following?.some(id => isSameId(id, displayUser?._id));
    const hasRequested = displayUser?.followRequests?.some(id => isSameId(id, currentUser?._id));
    const selectedProfileDescriptor = PROFILE_DESCRIPTOR_MAP[normalizeProfileDescriptor(displayUser?.profileDescriptor || '')];
    const SelectedProfileDescriptorIcon = selectedProfileDescriptor?.Icon;
    const displayFounderAffiliation = getFounderAffiliation(displayUser);

    return (

        <div
            className="fixed inset-0 z-[2500] flex items-end sm:items-center justify-center overflow-hidden"
            style={getViewportOverlayStyle(profileViewportBounds)}
        >
            <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={onClose} />
            <div 
                className={`profile-modal-shell relative w-full max-w-full mx-auto my-auto h-full sm:w-[96%] sm:max-w-[560px] lg:max-w-[680px] sm:mx-auto sm:h-[88vh] rounded-none sm:rounded-[24px] overflow-hidden flex flex-col border-0 border-white/10 sm:border animate-zoom-in profile-shell-bg ${isEditing ? 'bg-black' : profileBackground.className}`}
                style={{ boxSizing: 'border-box', overflow: 'hidden', backgroundColor: isEditing ? '#000000' : profileBackground.color, '--app-bg': isEditing ? '#000000' : profileBackground.color, '--gold-primary': '#ff2a00' }}>


                {!isEditing && displayUser?.coverPic && !coverPicError && (
                    <div className="absolute inset-x-0 top-0 h-[250px] sm:h-[290px] z-0 pointer-events-none overflow-hidden">
                        {displayUser.coverPic.match(/\.(mp4|webm|mov|m4v)(\?.*)?$/i) ? (
                            <video 
                                src={resolveMediaUrl(displayUser.coverPic, null, false, false, true)} 
                                autoPlay loop muted playsInline preload="metadata" 
                                disablePictureInPicture disableRemotePlayback 
                                className="w-full h-full object-cover opacity-95" 
                                onError={() => setCoverPicError(true)} 
                            />
                        ) : (
                            <img 
                                src={resolveMediaUrl(displayUser.coverPic, null, false, false, true)} 
                                className="w-full h-full object-cover opacity-95" 
                                alt="" 
                                decoding="async"
                                onError={() => setCoverPicError(true)} 
                            />
                        )}
                        <div className="absolute inset-0 hype-cover-scrim" />
                    </div>
                )}

                <div className={`flex-none px-4 sm:px-5 py-3 pt-[max(12px,calc(10px+env(safe-area-inset-top,0px)))] flex items-center justify-between z-20 relative`}>
                    <button onClick={() => {
                        if (activeList) setActiveList(null);
                        else if (isEditing) setIsEditing(false);
                        else if (canProfileBack && onProfileBack) onProfileBack();
                        else onClose();
                    }} aria-label="Back" className="w-10 h-10 shrink-0 rounded-full bg-black/75 hover:bg-black/90 backdrop-blur-xl border border-white/20 text-white shadow-[0_2px_12px_rgba(0,0,0,0.5)] active:scale-90 transition-all duration-150 flex items-center justify-center cursor-pointer">
                        <Icons.Back className="w-5 h-5 text-white" />
                    </button>
                    <div className="font-bold text-white leading-none flex items-center gap-1.5 justify-center px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/10 min-w-0">{activeList ? <span className="uppercase tracking-[0.2em] text-[11px]">{activeList === 'followers' ? t('FOLLOWERS') : t('FOLLOWING')}</span> : (isEditing ? <span className="uppercase tracking-[0.2em] text-[11px]">{t('EDIT_PROFILE')}</span> : <><span className="text-[13.5px] sm:text-[14.5px] tracking-tight truncate max-w-[160px] sm:max-w-[240px]">{displayUser?.username}</span>
    {getActiveStreak(displayUser) > 0 && <span className="text-orange-400 font-bold text-[12px] flex items-center gap-0.5"><Icons.Streak className="w-[1.15em] h-[1.15em] shrink-0" />{getActiveStreak(displayUser)}</span>}</>)}</div>
                    {!activeList && !isEditing && canShowProfileShareButton ? (
                        <button
                            onClick={async () => {
                                if (onShareProfile) onShareProfile(displayUser);
                            }}
                            aria-label="Share profile"
                            className="w-10 h-10 shrink-0 rounded-full bg-black/75 hover:bg-black/90 backdrop-blur-xl border border-white/20 text-white shadow-[0_2px_12px_rgba(0,0,0,0.5)] active:scale-90 transition-all duration-150 flex items-center justify-center cursor-pointer"
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></svg>
                        </button>
                    ) : isEditing ? (
                        <button
                            type="button"
                            onClick={handleProfileSave}
                            disabled={profileSaving}
                            className="px-4 py-1.5 rounded-full bg-white hover:opacity-90 active:scale-95 disabled:opacity-50 text-black font-semibold text-[13px] transition-all flex items-center gap-1.5 cursor-pointer select-none"
                        >
                            {profileSaving ? (
                                <Icons.Loader className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <Icons.Check className="w-3.5 h-3.5" />
                            )}
                            <span>{profileSaving ? (t('SAVING') || 'Saving') : (t('SAVE') || 'Save')}</span>
                        </button>
                    ) : (
                        <div className="w-10" />
                    )}
                </div>

                <div className="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar relative overscroll-y-contain pb-20 z-10 bg-transparent w-full box-border app-main-scroll">
                    {activeList ? (
                        <div className="p-4 space-y-4 w-full max-w-full box-border">
                            {getListUsers().length === 0 && !clickLock && <div className="p-10 text-center text-gray-500 font-bold uppercase tracking-widest text-xs opacity-50">{t('NO_AGENTS_FOUND')}</div>}
                            {getListUsers().map(u => (
                                <div key={u._id} onClick={() => {
                                    onViewProfile(u);
                                    setActiveList(null);
                                }} className="flex items-center gap-3 p-3  rounded-none cursor-pointer   border border-transparent w-full max-w-full">
                                      <div className="w-11 h-11 relative group shrink-0">
                                          <div className="w-full h-full rounded-full overflow-hidden">
                                              <ProfileAvatar user={u} />
                                          </div>
                                      </div>
                                      <div className="flex flex-col min-w-0">
                                        <div className="font-bold text-white text-sm break-words min-w-0">{u?.username}</div>
                                        <div className="text-[10px] text-gray-500 font-bold min-w-0">@{u?.username?.toLowerCase()}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : isEditing ? (
                        <div className="relative w-full max-w-full box-border profile-edit-form bg-black pb-20 animate-fade-in">
                            {/* Live Cover Banner + Overlapping Avatar Studio (pure obsidian matching New Post) */}
                            <div className="relative w-full">
                                <div className="relative w-full h-[156px] sm:h-[188px] overflow-hidden bg-black">
                                    {displayUser?.coverPic && !coverPicError && (
                                        displayUser.coverPic.match(/\.(mp4|webm|mov|m4v)(\?.*)?$/i) ? (
                                            <video
                                                src={resolveMediaUrl(displayUser.coverPic, null, false, false, true)}
                                                autoPlay loop muted playsInline preload="metadata"
                                                className="absolute inset-0 w-full h-full object-cover opacity-90"
                                                onError={() => setCoverPicError(true)}
                                            />
                                        ) : (
                                            <img
                                                src={resolveMediaUrl(displayUser.coverPic, null, false, false, true)}
                                                className="absolute inset-0 w-full h-full object-cover opacity-90"
                                                alt=""
                                                onError={() => setCoverPicError(true)}
                                            />
                                        )
                                    )}

                                    {/* Floating Cover Controls */}
                                    <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex items-center gap-2 z-10">
                                        <label
                                            htmlFor="cover-pic-input"
                                            className={`h-9 px-3.5 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/15 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 select-none ${coverUploading ? 'opacity-50 pointer-events-none' : ''}`}
                                        >
                                            {coverUploading ? (
                                                <Icons.Loader className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Icons.Image className="w-3.5 h-3.5 text-white/90" />
                                            )}
                                            <span>{coverUploading ? (t('UPLOADING') || 'Uploading...') : (t('CHANGE_COVER') || 'Cover')}</span>
                                        </label>
                                        {displayUser?.coverPic && (
                                            <button
                                                onClick={async (e) => {
                                                    e.preventDefault();
                                                    setCoverUploading(true);
                                                    if (currentUser && displayUser && isSameId(currentUser._id, displayUser._id)) {
                                                        setUserData(prev => ({ ...prev, coverPic: null }));
                                                    }
                                                    try {
                                                        const res = await axios.put(`/users/${displayUser?._id}`, { coverPic: "" });
                                                        const updatedUser = res.data;
                                                        if (updatedUser.coverPic) updatedUser.coverPic = "";
                                                        try { await axios.delete('/users/cover-pic'); } catch (e) {}
                                                        localStorage.setItem('user', JSON.stringify(updatedUser));
                                                        if (onUpdateUser) onUpdateUser(updatedUser);
                                                        if (addToast) addToast(t('BACKGROUND_REMOVED', 'Background removed'), 'success');
                                                    } catch (err) {
                                                        console.error(err);
                                                        alert(t('FAILED_REMOVE_BACKGROUND', 'Failed to remove background.'));
                                                    } finally {
                                                        setCoverUploading(false);
                                                    }
                                                }}
                                                disabled={coverUploading}
                                                type="button"
                                                aria-label={t('REMOVE_COVER', 'Remove cover')}
                                                className="w-9 h-9 rounded-full bg-black/65 hover:bg-black/90 backdrop-blur-md border border-white/15 text-white transition-colors flex items-center justify-center cursor-pointer disabled:opacity-40"
                                                title={t('REMOVE_COVER', 'Remove cover')}
                                            >
                                                <Icons.X className="w-4 h-4" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Overlapping Avatar Picker */}
                                <div className="px-4 sm:px-6 -mt-12 relative z-10 flex items-end justify-between gap-3">
                                    <div className="relative group shrink-0">
                                        <div className="w-[96px] h-[96px] sm:w-[106px] sm:h-[106px] rounded-full p-[2px] bg-white/20 shadow-[0_12px_30px_rgba(0,0,0,0.65)]">
                                            <div className="w-full h-full rounded-full overflow-hidden bg-neutral-900 ring-[3px] ring-black relative">
                                                {profileUploading ? (
                                                    <div className="absolute inset-0 flex items-center justify-center bg-black/70 z-10">
                                                        <Icons.Loader className="w-6 h-6 text-white animate-spin" />
                                                    </div>
                                                ) : (
                                                    <ProfileAvatar user={displayUser} size="large" key={imgKey} cacheKey={imgKey} className="w-full h-full object-cover" />
                                                )}
                                            </div>
                                        </div>
                                        <label
                                            htmlFor="profile-pic-input"
                                            className="absolute bottom-0.5 right-0.5 w-9 h-9 rounded-full bg-white hover:bg-neutral-200 text-black border-[3px] border-black cursor-pointer flex items-center justify-center transition-transform active:scale-95 shadow-lg"
                                            title={t('CHANGE_PROFILE_PIC') || 'Change profile picture'}
                                        >
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                                                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                                                <circle cx="12" cy="13" r="3" />
                                            </svg>
                                        </label>
                                    </div>

                                    <div className="flex items-center gap-2 pb-1">
                                        <label
                                            htmlFor="profile-pic-input"
                                            className={`h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.11] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors select-none ${profileUploading ? 'opacity-50 pointer-events-none' : ''}`}
                                        >
                                            <span>{profileUploading ? (t('UPLOADING') || 'Uploading...') : (t('CHANGE_AVATAR', 'Change photo'))}</span>
                                        </label>
                                        {displayUser?.profilePic && (
                                            <button
                                                onClick={async (e) => {
                                                    e.preventDefault();
                                                    setProfileUploading(true);
                                                    if (currentUser && displayUser && isSameId(currentUser._id, displayUser._id)) {
                                                        setUserData(prev => ({ ...prev, profilePic: null }));
                                                    }
                                                    try {
                                                        const res = await axios.put(`/users/${displayUser?._id}`, { profilePic: "" });
                                                        const updatedUser = res.data;
                                                        if (updatedUser.profilePic) updatedUser.profilePic = "";
                                                        try { await axios.delete('/users/profile-pic'); } catch (e) {}
                                                        localStorage.setItem('user', JSON.stringify(updatedUser));
                                                        if (onUpdateUser) onUpdateUser(updatedUser);
                                                        if (addToast) addToast(t('PROFILE_PIC_REMOVED', 'Profile picture removed'), 'success');
                                                    } catch (err) {
                                                        console.error(err);
                                                        alert(t('FAILED_REMOVE_PROFILE_PIC', 'Failed to remove profile picture.'));
                                                    } finally {
                                                        setProfileUploading(false);
                                                    }
                                                }}
                                                disabled={profileUploading}
                                                type="button"
                                                aria-label={t('REMOVE_AVATAR', 'Remove avatar')}
                                                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/75 hover:text-white border border-white/[0.11] transition-colors flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                                                title={t('REMOVE_AVATAR', 'Remove avatar')}
                                            >
                                                <Icons.X className="w-4 h-4 shrink-0" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Hidden File Inputs */}
                            <input type="file" id="profile-pic-input" ref={fileRef} hidden accept="image/*" onChange={async (e) => {
                                const file = e.target.files[0];
                                if (file) {
                                    if (file.size > 90 * 1024 * 1024) { alert("File too large. Max 90MB"); return e.target.value = ''; }
                                    setProfileUploading(true);
                                    const fd = new FormData(); fd.append('image', file);
                                    try {
                                        const res = await axios.post('/users/profile-pic', fd);
                                        const updatedUser = res.data;
                                        localStorage.setItem('user', JSON.stringify(updatedUser));
                                        if (onUpdateUser) onUpdateUser(updatedUser);
                                        if (setImgKey) setImgKey(Date.now());
                                        if (addToast) addToast(t('PROFILE_UPDATED') || 'Profile picture updated!', 'success');
                                    } catch (e) {
                                        console.error("❌ Profile picture upload error:", e.response?.data || e.message);
                                        alert("Failed to update profile picture: " + (e.response?.data?.message || e.message));
                                    } finally {
                                        setProfileUploading(false);
                                        e.target.value = '';
                                    }
                                }
                            }} />
                            <input type="file" id="cover-pic-input" ref={coverFileRef} hidden accept="image/*, video/*" onChange={async (e) => {
                                const file = e.target.files[0];
                                if (file) {
                                    const maxUploadSize = 50000 * 1024 * 1024;
                                    if (file.size > maxUploadSize) {
                                        alert('File too large. Please keep under 50GB');
                                        return e.target.value = '';
                                    }
                                    setCoverUploading(true);
                                    const fd = new FormData(); fd.append('image', file);
                                    try {
                                        const res = await axios.post('/users/cover-pic', fd);
                                        const updatedUser = res.data;
                                        localStorage.setItem('user', JSON.stringify(updatedUser));
                                        if (onUpdateUser) onUpdateUser(updatedUser);
                                        if (setImgKey) setImgKey(Date.now());
                                        if (addToast) addToast(t('PROFILE_UPDATED') || 'Background updated!', 'success');
                                    } catch (err) {
                                        console.error("❌ Background upload error:", err.response?.data || err.message);
                                        alert("Failed to update background: " + (err.response?.data?.message || err.message));
                                    } finally {
                                        setCoverUploading(false);
                                        e.target.value = '';
                                    }
                                }
                            }} />

                            {/* Clean Studio Form Fields */}
                            <div className="px-3 sm:px-6 pt-5 space-y-5">
                                {/* Identity Fields */}
                                <div className="space-y-3.5 rounded-[20px] bg-black/40 backdrop-blur-xl border border-white/[0.08] px-3 py-4 sm:px-5 sm:py-5">
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between px-0.5">
                                            <label htmlFor="edit-username" className="text-[12px] font-semibold text-white/65 tracking-[0.01em]">{t('USERNAME')}</label>
                                            <span className="text-[11px] font-mono text-white/35 tabular-nums">{editUsername?.length || 0}/19</span>
                                        </div>
                                        <div className="relative">
                                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40 font-mono text-[14.5px] pointer-events-none">@</span>
                                            <input
                                                type="text"
                                                id="edit-username"
                                                name="username"
                                                aria-label="Username"
                                                value={editUsername}
                                                maxLength={19}
                                                autoComplete="off"
                                                autoCorrect="off"
                                                spellCheck={false}
                                                inputMode="text"
                                                onChange={e => setEditUsername(e.target.value.substring(0, 19))}
                                                className="w-full block box-border rounded-[14px] bg-black/60 border border-white/[0.1] focus:border-white/35 text-white font-semibold text-[16px] sm:text-[15px] outline-none pl-8 pr-4 py-3 transition-colors duration-150 touch-manipulation placeholder:text-white/30"
                                                placeholder={t('USERNAME_PH')}
                                            />
                                        </div>
                                    </div>

                                    <div className="h-[1px] bg-white/[0.06]" />

                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between gap-2 px-0.5 min-w-0">
                                            <label className="min-w-0 truncate text-[12px] font-semibold text-white/65 tracking-[0.01em]">{t('DESCRIPTION', 'Bio')}</label>
                                            <span className={`shrink-0 text-[11px] font-mono tabular-nums ${(bio?.length || 0) > 450 ? 'text-amber-400' : 'text-white/35'}`}>{bio?.length || 0}/500</span>
                                        </div>
                                        <div className="relative w-full max-w-full box-border p-[1px] rounded-[16px] bg-gradient-to-br from-[var(--gold-primary,#ff2a00)]/25 via-transparent to-[var(--gold-primary,#ff2a00)]/10">
                                            <div className="relative w-full box-border rounded-[15px] bg-black/50 backdrop-blur-xl border border-white/[0.08] min-h-[76px] overflow-hidden px-2.5 py-3 transition-colors duration-150 focus-within:border-white/30">
                                                {/* Height is driven by this in-flow block element which
                                                    wraps the text with the exact same width, typography
                                                    and rules as the public profile (which never clips).
                                                    The textarea is overlaid on top, so the card can never
                                                    clip the last line — even on iOS Safari, where
                                                    textarea.scrollHeight under-reports.
                                                    The bottom padding (pb-[1.6em] ≈ one full line-height)
                                                    guarantees the overlaid textarea always has a whole
                                                    spare line of room, so it never clips the last line
                                                    even if the control wraps the text slightly earlier
                                                    than this block (iOS rounds line boxes a hair taller). */}
                                                <div
                                                    aria-hidden="true"
                                                    className="pointer-events-none select-none w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-transparent text-[16px] sm:text-[15px] leading-[1.55] font-normal pb-[1.6em]"
                                                >
                                                    {(bio || '') + '\u200b'}
                                                </div>
                                                <textarea
                                                    ref={bioTextareaRef}
                                                    value={bio}
                                                    onChange={e => setBio(e.target.value)}
                                                    maxLength={500}
                                                    spellCheck={false}
                                                    rows={3}
                                                    className="absolute inset-0 box-border w-full h-full m-0 px-2.5 py-3 bg-transparent border-0 outline-none ring-0 resize-none overflow-hidden text-white text-[16px] sm:text-[15px] leading-[1.55] font-normal whitespace-pre-wrap break-words [overflow-wrap:anywhere] touch-manipulation placeholder:text-white/30"
                                                    placeholder={t('BIO_PH')}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Profile Identity / Descriptor Picker */}
                                <div className="rounded-[20px] bg-black/40 backdrop-blur-xl border border-white/[0.08] p-4 sm:p-5 space-y-3.5 text-left">
                                    <div className="flex items-center justify-between gap-3">
                                        <label
                                            className="text-[13.5px] font-bold text-white tracking-[-0.01em]"
                                            style={{ fontFamily: '"Space Grotesk", "Inter", sans-serif' }}
                                        >
                                            {t('WHAT_BEST_DESCRIBES_YOU', 'Identity tag')}
                                        </label>
                                        {profileDescriptor && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setProfileDescriptor('');
                                                }}
                                                className="shrink-0 rounded-full border border-white/[0.12] bg-white/[0.06] text-[10.5px] font-semibold text-white/70 hover:text-white hover:bg-white/[0.12] cursor-pointer touch-manipulation px-3 py-1 transition-colors"
                                            >
                                                {t('CLEAR', 'Clear')}
                                            </button>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {PROFILE_DESCRIPTOR_OPTIONS.map((option) => {
                                            const isSelected = profileDescriptor === option.value;
                                            const OptionIcon = option.Icon;
                                            return (
                                                <button
                                                    key={option.value}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setProfileDescriptor(option.value);
                                                    }}
                                                    className={`w-full text-left p-3 rounded-[14px] flex items-center gap-3 min-h-[56px] border transition-all duration-150 cursor-pointer active:scale-[0.985] ${
                                                        isSelected
                                                            ? 'bg-white/[0.1] border-white/35 text-white shadow-[0_6px_20px_rgba(0,0,0,0.3)]'
                                                            : 'bg-black/30 border-white/[0.08] text-white/75 hover:bg-white/[0.06] hover:border-white/[0.18]'
                                                    }`}
                                                >
                                                    <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${option.accentClass} ${isSelected ? 'opacity-100' : 'opacity-75'}`}>
                                                        <OptionIcon className="w-4 h-4" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="font-semibold text-[13.5px] leading-tight truncate text-white">{t(`DESC_${option.value.toUpperCase()}`, option.label)}</div>
                                                        <div className="text-[11px] leading-snug mt-0.5 text-white/50 truncate">{t(`DESC_${option.value.toUpperCase()}_SUB`, option.description)}</div>
                                                    </div>
                                                    {isSelected && (
                                                        <div className="w-5 h-5 rounded-full bg-white text-black flex items-center justify-center shrink-0">
                                                            <Icons.Check className="w-3 h-3" strokeWidth={3} />
                                                        </div>
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {isFounderProfile && (
                                        <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-2">
                                            <div className="flex items-center justify-between gap-3">
                                                <label className="text-[11.5px] font-bold text-white/70 uppercase tracking-[0.12em]">
                                                    Founder Affiliation
                                                </label>
                                                {founderAffiliation && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setFounderAffiliation('');
                                                        }}
                                                        className="shrink-0 rounded-full border border-white/[0.12] bg-white/[0.05] text-[10px] font-semibold text-white/65 hover:text-white px-2.5 py-0.5 cursor-pointer"
                                                    >
                                                        {t('CLEAR', 'Clear')}
                                                    </button>
                                                )}
                                            </div>
                                            <div className="relative">
                                                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/50 font-mono font-bold text-[14px] pointer-events-none">@</span>
                                                <input
                                                    type="text"
                                                    value={founderAffiliation}
                                                    onChange={(e) => setFounderAffiliation(sanitizeAffiliation(e.target.value))}
                                                    placeholder="affiliated_username"
                                                    className="w-full rounded-[14px] bg-black/45 border border-white/[0.1] focus:border-white/35 py-2.5 pl-8 pr-4 text-white text-[14px] font-semibold placeholder:text-white/25 outline-none transition-colors duration-150"
                                                />
                                            </div>
                                            <div className="flex items-center gap-1.5 text-[11px] text-white/45">
                                                <Icons.Link className="w-3 h-3 text-white/55 shrink-0" />
                                                <span>Links to another profile, brand, or company page.</span>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Sticky bottom-friendly Save Button */}
                                <button
                                    type="button"
                                    onClick={handleProfileSave}
                                    disabled={profileSaving}
                                    className="hype-pill-btn-primary w-full py-3.5 rounded-full font-bold text-[14px] tracking-[-0.01em] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                                >
                                    {profileSaving ? (
                                        <Icons.Loader className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <Icons.Check className="w-4 h-4" strokeWidth={2.5} />
                                    )}
                                    <span>{profileSaving ? (t('SAVING') || 'Saving') : (t('SAVE') || 'Save changes')}</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="px-4 sm:px-6 pb-20 flex flex-col items-stretch pt-2 sm:pt-3">
                            <div className="mb-5 w-full">
                                <PlayerCardHeader
                                    profileUser={displayUser}
                                    hasCover={Boolean(!isEditing && displayUser?.coverPic && !coverPicError)}
                                    avatarNode={<ProfileAvatar user={displayUser} size="large" key={imgKey} cacheKey={imgKey} className="w-full h-full object-cover" />}
                                    descriptor={selectedProfileDescriptor}
                                    descriptorIcon={SelectedProfileDescriptorIcon}
                                    affiliationNode={displayFounderAffiliation ? (
                                        <FounderAffiliationBadge
                                            username={displayFounderAffiliation}
                                            linkedUser={(allUsers || []).find(u => {
                                                const target = sanitizeAffiliation(displayFounderAffiliation).toLowerCase();
                                                const cu = sanitizeAffiliation(u?.username).toLowerCase();
                                                return cu && (cu === target || cu.replace(/\s+/g, '') === target.replace(/\s+/g, ''));
                                            }) || null}
                                            size="lg"
                                            maxTextWidth="max-w-none"
                                            className="max-w-full"
                                            t={t}
                                            onViewProfile={(u) => onViewProfile && onViewProfile(u)}
                                        />
                                    ) : null}
                                    isOnline={isMe || isUserOnline(displayUser, currentUser)}
                                    showOnlineStatus={true}
                                    streak={getActiveStreak(displayUser)}
                                    accentColor="#ff2a00"
                                    t={t}
                                    bioNode={displayUser?.bio && displayUser.bio.trim() !== '' ? (
                                        parseText(
                                            displayUser.bio,
                                            (tag) => onHashtagClick?.(tag),
                                            (username) => {
                                                const u = allUsers?.find(usr => String(usr.username).toLowerCase() === String(username).toLowerCase());
                                                if (u && onViewProfile) onViewProfile(u);
                                            }
                                        )
                                    ) : null}
                                    actions={(
                                        <div className="flex items-center gap-2.5">
                                            {isMe ? (
                                                <button onClick={() => setIsEditing(true)} className="hype-pill-btn-secondary flex-1 py-2.5 rounded-full font-semibold text-[13.5px] flex items-center justify-center gap-2 cursor-pointer select-none touch-manipulation">
                                                    <Icons.Edit className="w-4 h-4 opacity-85" />
                                                    {t('EDIT_PROFILE')}
                                                </button>
                                            ) : (
                                                <>
                                                    <button
                                                        disabled={followLoading[displayUser?._id]}
                                                        onClick={() => onFollow(displayUser)}
                                                        className={`flex-1 relative py-2.5 rounded-full text-[13.5px] font-bold flex items-center justify-center touch-manipulation select-none cursor-pointer ${
                                                            isFollowing ? 'hype-pill-btn-secondary' : 'hype-pill-btn-primary'
                                                        }`}
                                                    >
                                                        <span className="relative z-10 flex items-center justify-center">
                                                            {isFollowing ? t('UNFOLLOW') : (hasRequested ? t('REQUESTED') : t('FOLLOW'))}
                                                        </span>
                                                    </button>
                                                    <button
                                                        onClick={() => { onClose(); onOpenChat(displayUser); }}
                                                        title={t('DM_SAFE_DESC')}
                                                        style={{ outline: 'none', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}
                                                        className="hype-pill-btn-secondary relative py-2.5 px-5 rounded-full text-[13.5px] font-semibold flex items-center justify-center shrink-0 touch-manipulation select-none cursor-pointer"
                                                    >
                                                        <span className="relative z-10 flex items-center justify-center gap-2">
                                                            <Icons.MessageSquare className="w-4 h-4" />
                                                            {t('WHISPERS')}
                                                        </span>
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    )}
                                    stats={[
                                        {
                                            key: 'posts',
                                            label: t('POSTS', 'Posts'),
                                            value: (() => {
                                                const uid = safeId(displayUser);
                                                return (userSpecificPosts || []).filter(p => !(p.isStory === true || String(p.isStory) === 'true') && !p.isRepost && (!uid || isSameId(p.author, uid))).length;
                                            })(),
                                        },
                                        {
                                            key: 'reposts',
                                            label: t('REPOSTS', 'Reposts'),
                                            value: (() => {
                                                const uid = safeId(displayUser);
                                                return (userSpecificPosts || []).filter(p => Array.isArray(p.reposts) && p.reposts.some(id => isSameId(id, uid)) && !isSameId(p.author, uid)).length;
                                            })(),
                                        },
                                        {
                                            key: 'followers',
                                            label: getUniqueCount(displayUser?.followers) === 1 ? (t('FOLLOWER') || 'Follower') : t('FOLLOWERS'),
                                            value: getUniqueCount(displayUser?.followers),
                                            onClick: (e) => { e.preventDefault(); e.stopPropagation(); setClickLock(true); lastOpenedAt.current = Date.now(); setActiveList('followers'); },
                                        },
                                        {
                                            key: 'following',
                                            label: t('FOLLOWING'),
                                            value: getUniqueCount(displayUser?.following),
                                            onClick: (e) => { e.preventDefault(); e.stopPropagation(); setClickLock(true); lastOpenedAt.current = Date.now(); setActiveList('following'); },
                                        },
                                    ]}
                                />
                            </div>

                            {!isMe && currentUser?.role === 'Founder' && (
                                <div className="mb-5 w-full">
                                    <select
                                        onChange={(e) => {
                                            if (e.target.value === 'forever') {
                                                if (window.confirm(t('CONFIRM_BAN_FOREVER') || 'Are you sure you want to permanently delete this user? This action is irreversible!')) {
                                                    axios.delete(`/users/${displayUser?._id}`);
                                                }
                                            } else {
                                                if (window.confirm(t('CONFIRM_BAN') || 'Confirm ban?')) {
                                                    axios.post(`/users/${displayUser?._id}/ban`, { days: parseInt(e.target.value) });
                                                }
                                            }
                                        }}
                                        defaultValue=""
                                        className="w-full px-4 py-3 bg-red-950/50 border border-red-500/30 rounded-xl hover:border-red-500/60 transition-colors text-white font-bold text-[11px] uppercase tracking-[0.14em] appearance-none cursor-pointer focus:outline-none focus:border-red-500"
                                    >
                                        <option value="" disabled className="bg-gray-900 text-white">{t('BAN_DAYS') || 'BAN DAYS'}</option>
                                        <option value="1" className="bg-gray-900 text-white">{t('BAN_1_DAY') || 'BAN 1 DAY'}</option>
                                        <option value="3" className="bg-gray-900 text-white">{t('BAN_3_DAYS') || 'BAN 3 DAYS'}</option>
                                        <option value="7" className="bg-gray-900 text-white">{t('BAN_7_DAYS') || 'BAN 7 DAYS'}</option>
                                        <option value="30" className="bg-gray-900 text-white">{t('BAN_30_DAYS') || 'BAN 30 DAYS'}</option>
                                        <option value="forever" className="bg-gray-900 text-red-400">{t('BAN_FOREVER') || 'BAN FOREVER (DELETE USER)'}</option>
                                    </select>
                                </div>
                            )}

                            {/* PUBLISHED WEBSITES & DIGITAL SPACES */}
                            {(() => {
                                let sites = [];
                                if (displayUser?.settings?.businessWebsites && Array.isArray(displayUser.settings.businessWebsites)) {
                                    sites = displayUser.settings.businessWebsites.map((s, idx) => ({ ...s, originalIndex: idx }));
                                } else if (displayUser?.settings?.businessWebsite) {
                                    sites = [{ ...displayUser.settings.businessWebsite, originalIndex: 0 }];
                                }
                                const visibleSites = isMe ? sites : sites.filter(s => !s.isDraft);
                                const externalUrl = displayUser?.website || displayUser?.settings?.website;
                                const hasExternalWebsite = !!externalUrl && typeof externalUrl === 'string' && externalUrl.trim() !== '';
                                const isHiddenBySetting = Boolean(displayUser?.settings?.hideOfficialWebsites);

                                if (!isMe && isHiddenBySetting) return null;
                                if (visibleSites.length === 0 && !hasExternalWebsite) return null;

                                return (
                                    <div className="w-full mb-6 space-y-3 px-2">
                                        <div className="flex items-center justify-between px-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--app-secondary,#71767b)] flex items-center gap-1.5">
                                                    <Icons.Globe className="w-3.5 h-3.5 text-red-500" />
                                                    {t('WEBSITES_AND_LINKS', 'Websites & Spaces')}
                                                </span>
                                                {isHiddenBySetting && (
                                                    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-600/10 text-red-400 border border-red-600/30">
                                                        {t('HIDDEN_FROM_PUBLIC', 'Hidden from public')}
                                                    </span>
                                                )}
                                            </div>
                                            {isMe && (
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={async () => {
                                                            const nextVal = !isHiddenBySetting;
                                                            try {
                                                                await axios.put('/users/settings', { settings: { hideOfficialWebsites: nextVal } });
                                                                const updated = {
                                                                    ...displayUser,
                                                                    settings: { ...(displayUser?.settings || {}), hideOfficialWebsites: nextVal }
                                                                };
                                                                setUserData(updated);
                                                                onUpdateUser?.(updated);
                                                                addToast?.(nextVal ? (t('WEBSITES_HIDDEN_TOAST') || 'Websites & links hidden from profile') : (t('WEBSITES_SHOWN_TOAST') || 'Websites & links visible on profile'), 'success');
                                                            } catch (e) {
                                                                console.error("Toggle hide websites error:", e);
                                                            }
                                                        }}
                                                        className="text-[10px] font-bold text-[var(--app-secondary)] hover:text-[var(--app-text)] flex items-center gap-1 cursor-pointer select-none px-2 py-1 rounded-lg hover:bg-[var(--app-hover)] transition-colors"
                                                        title={isHiddenBySetting ? "Make websites visible to public" : "Hide all websites from public"}
                                                    >
                                                        {isHiddenBySetting ? (
                                                            <>
                                                                <Icons.EyeOff className="w-3.5 h-3.5 text-red-400" />
                                                                <span className="text-red-400">{t('UNHIDE', 'Unhide')}</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Icons.Eye className="w-3.5 h-3.5" />
                                                                <span>{t('HIDE_ALL', 'Hide')}</span>
                                                            </>
                                                        )}
                                                    </button>
                                                    {onOpenWebsiteBuilder && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                onClose();
                                                                onOpenWebsiteBuilder();
                                                            }}
                                                            className="text-[10px] font-bold text-[#ff3b14] hover:underline flex items-center gap-1 cursor-pointer select-none"
                                                        >
                                                            <Icons.Plus className="w-3 h-3" />
                                                            {t('MANAGE', 'Manage')}
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            {visibleSites.map((site, siteIdx) => {
                                                const siteUrl = `${window.location.origin}/?site=${encodeURIComponent(displayUser?.username || '')}&index=${site.originalIndex}`;
                                                const isFeatured = siteIdx === 0 && !site.isDraft;
                                                return (
                                                    <a
                                                        key={site.originalIndex}
                                                        href={siteUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        style={{ WebkitTapHighlightColor: 'transparent' }}
                                                        className={`cyber-link-card hype-link-row ${isFeatured ? 'hype-link-row--featured' : ''} group flex items-center justify-between gap-3 p-3.5 sm:p-4 select-none cursor-pointer`}
                                                    >
                                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition-transform duration-200 group-hover:scale-105 ${isFeatured ? 'bg-red-600/[0.18] border-red-500/40 text-[#ff4522]' : 'bg-white/[0.06] border-white/[0.12] text-[var(--app-text)]/85'}`}>
                                                                <Icons.Globe className="w-[18px] h-[18px]" />
                                                            </div>
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center gap-2">
                                                                    <h4 className="text-[14px] sm:text-[14.5px] font-bold text-[var(--app-text,#ffffff)] group-hover:text-[#ff4522] transition-colors truncate leading-tight">
                                                                        {site.businessName || t('UNTITLED_SITE', 'Personal Website')}
                                                                    </h4>
                                                                    {site.isDraft ? (
                                                                        <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-white/5 border border-white/[0.12] text-[var(--app-secondary)]">
                                                                            {t('DRAFT', 'Draft')}
                                                                        </span>
                                                                    ) : (
                                                                        <span className="shrink-0 inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                                                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block shrink-0" />
                                                                            {t('LIVE', 'Live')}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <p className="text-[11.5px] font-mono text-[var(--app-secondary)] truncate mt-0.5">
                                                                    {site.slogan || `site/${displayUser?.username || ''}`}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <div className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-[var(--app-secondary)] group-hover:bg-white group-hover:text-black transition-all duration-150 shrink-0">
                                                            <Icons.ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                                                        </div>
                                                    </a>
                                                );
                                            })}

                                            {hasExternalWebsite && (
                                                <a
                                                    href={externalUrl.startsWith('http') ? externalUrl : `https://${externalUrl}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    style={{ WebkitTapHighlightColor: 'transparent' }}
                                                    className="cyber-link-card hype-link-row group flex items-center justify-between gap-3 p-3.5 sm:p-4 select-none cursor-pointer"
                                                >
                                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                                        <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center text-[#ff4522] shrink-0 transition-transform duration-200 group-hover:scale-105">
                                                            <Icons.Link className="w-[18px] h-[18px]" />
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <h4 className="text-[14px] sm:text-[14.5px] font-bold text-[var(--app-text,#ffffff)] truncate leading-tight group-hover:text-[#ff4522] transition-colors">
                                                                {t('OFFICIAL_LINK', 'Official Link')}
                                                            </h4>
                                                            <p className="text-[11.5px] font-mono text-[var(--app-secondary)] truncate mt-0.5">
                                                                {formatDisplayUrl(externalUrl)}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-[var(--app-secondary)] group-hover:bg-white group-hover:text-black transition-all duration-150 shrink-0">
                                                        <Icons.ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                                                    </div>
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                );
                            })()}

                            <div className="hype-tabs-bar flex items-stretch gap-0.5 w-full mb-5 mt-3 relative overflow-x-auto no-scrollbar">
                                {(isMe ? ['ALL', 'POSTS', 'PHOTOS', 'VIDEO', 'REPOSTS', 'MISSIONS'] : ['ALL', 'POSTS', 'PHOTOS', 'VIDEO', 'REPOSTS']).map((tab) => {
                                    const isActive = activeTab === tab;
                                    const renderIcon = (isActive) => {
                                        const iconClass = `w-[16px] h-[16px] sm:w-[17px] sm:h-[17px] shrink-0 transition-colors duration-150 ${isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-secondary,#71767b)] group-hover:text-[var(--app-text,#ffffff)]'}`;
                                        if (tab === 'ALL') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={iconClass}><rect width="7" height="7" x="3" y="3" rx="1.5" /><rect width="7" height="7" x="14" y="3" rx="1.5" /><rect width="7" height="7" x="14" y="14" rx="1.5" /><rect width="7" height="7" x="3" y="14" rx="1.5" /></svg>;
                                        if (tab === 'POSTS') return <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" className={iconClass}><path d="M 20 9 L 20 16 C 20 18.209 18.209 20 16 20 L 8 20 C 5.791 20 4 18.209 4 16 L 4 8 C 4 5.791 5.791 4 8 4 L 15 4" strokeWidth="1.7" /><line strokeLinecap="round" x1="10" y1="14" x2="18.5" y2="5.5" strokeWidth="2.1" /><line strokeLinecap="round" x1="20.5" y1="3.5" x2="21" y2="3" strokeWidth="2.1" /></svg>;
                                        if (tab === 'PHOTOS') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={iconClass}><rect x="3" y="3" width="18" height="18" rx="3" ry="3" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg>;
                                        if (tab === 'VIDEO') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`${iconClass} fill-current`}><polygon points="6 4 20 12 6 20 6 4" /></svg>;
                                        if (tab === 'REPOSTS') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={iconClass}><path d="M21 2v6h-6" /><path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M3 22v-6h6" /><path d="M21 12a9 9 0 0 1-15 6.7L3 16" /></svg>;
                                        if (tab === 'MISSIONS') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={iconClass}><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>;
                                        return null;
                                    };

                                    const tabLabel = t('TAB_' + tab, tab);
                                    const isLongTabLabel = tabLabel.length >= 10;
                                    return (
                                        <button
                                            key={tab}
                                            type="button"
                                            role="tab"
                                            aria-selected={isActive}
                                            onClick={() => {
                                                if (activeTab !== tab) {
                                                    playCyberSFX('cyber_nav');
                                                    setActiveTab(tab);
                                                }
                                            }}
                                            className={`hype-tab-item flex-1 min-w-0 py-2.5 px-1 flex flex-col items-center justify-center gap-1 select-none cursor-pointer group ${
                                                isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-secondary,#71767b)] hover:text-[var(--app-text,#ffffff)]'
                                            }`}
                                        >
                                            {renderIcon(isActive)}
                                            <span
                                                className={`max-w-full truncate text-center leading-none whitespace-nowrap ${
                                                    isLongTabLabel ? 'text-[9px] tracking-[0.01em]' : 'text-[10px] tracking-[0.03em]'
                                                } ${isActive ? 'font-bold' : 'font-medium'}`}
                                            >
                                                {tabLabel}
                                            </span>
                                            {isActive && <span className="hype-tab-indicator" />}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* 18+ WARNING LOCK SCREEN */}
                            {displayUser?.settings?.is18PlusProfile && !isMe && !confirmed18Plus ? (
                                <div className="p-12 text-center space-y-6 bg-red-950/20 border border-red-500/20 rounded-3xl mt-4 animate-fade-in group mx-2">
                                    <div className="w-20 h-20 mx-auto bg-black/40 rounded-full flex items-center justify-center border border-red-500/30 group-hover:text-red-400 relative overflow-hidden">
                                        <Icons.AlertCircle className="w-10 h-10 text-red-500 group-hover:text-red-400 relative z-10" />
                                    </div>
                                    <div className="space-y-3">
                                        <h3 className="font-black text-red-500 text-xl uppercase tracking-[0.2em]">18+ WARNING</h3>
                                        <div className="h-0.5 w-12 bg-red-500 mx-auto opacity-50" />
                                        <p className="text-gray-300 text-[12px] uppercase tracking-widest leading-relaxed mx-auto max-w-[280px] font-bold">
                                            This profile contains 18+ (NSFW) content. You must be 18 years of age or older to view this profile.
                                        </p>
                                        <p className="text-gray-400 text-[11px] font-medium leading-relaxed mx-auto max-w-[280px]">
                                            Are you 18 years or older?
                                        </p>
                                    </div>
                                    <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                                        <button 
                                            onClick={() => setConfirmed18Plus(true)} 
                                            className="px-8 py-3 bg-red-600 hover:bg-red-500 text-white rounded-xl text-[10px] font-black tracking-[0.2em] hover:scale-105 active:scale-95 uppercase shadow-lg shadow-red-950/45 transition-all"
                                        >
                                            Yes, I am 18+
                                        </button>
                                        <button 
                                            onClick={onClose} 
                                            className="px-8 py-3 bg-white/5 border border-white/10 hover:bg-white/10 text-gray-300 rounded-xl text-[10px] font-black tracking-[0.2em] hover:scale-105 active:scale-95 uppercase transition-all"
                                        >
                                            No, go back
                                        </button>
                                    </div>
                                </div>
                            ) : displayUser?.isPrivate && !isMe && !isFollowing ? (
                                <div className="p-12 text-center space-y-6 bg-white/[0.02] border border-white/5 rounded-3xl mt-4 animate-fade-in group mx-2">
                                    <div className="w-20 h-20 mx-auto bg-black/40 rounded-full flex items-center justify-center border border-white/5 group-hover:text-white relative overflow-hidden">
                                        <Icons.Shield className="w-10 h-10 text-gray-500 group-hover:text-white relative z-10" />
                                    </div>
                                    <div className="space-y-3">
                                        <h3 className="font-black text-white text-xl uppercase tracking-[0.2em]">{t('PRIVATE_TITLE')}</h3>
                                        <div className="h-0.5 w-12 bg-red-600 mx-auto opacity-75" />
                                        <p className="text-gray-500 text-[11px] uppercase tracking-widest leading-relaxed mx-auto max-w-[240px] font-bold">{t('PRIVATE_DESC')}</p>
                                    </div>
                                    <button onClick={() => onFollow(displayUser)} className="px-8 py-3 bg-red-600 hover:bg-red-500 text-white rounded-xl text-[10px] font-bold tracking-[0.2em] uppercase transition-colors cursor-pointer">
                                        {hasRequested ? t('REQUESTED') : t('FOLLOW_TO_VIEW')}
                                    </button>
                                    <button onClick={onClose} className="mt-2 px-6 py-2 rounded-xl  text-[10px] font-black uppercase tracking-[0.2em] text-gray-400    ">
                                        {t('CLOSE', 'ΚΛΕΙΣΙΜΟ')}
                                    </button>
                                </div>
                            ) : (
                                <>
                                    {activeTab !== 'MISSIONS' && (isMe || userStories.length > 0) && (
                                        <div className="mb-6">
                                            <h3 className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] mb-4 pl-1">{t('HIGHLIGHTS')}</h3>
                                            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-4 px-1">
                                                {isMe && (
                                                    <div onClick={() => onOpenCreate?.()} className="flex flex-col items-center gap-2 cursor-pointer shrink-0 group w-[72px]">
                                                        <div className="relative">
                                                            {/* Dashed ring for "add" state */}
                                                            <div className="w-[68px] h-[68px] rounded-full p-[3px] bg-neutral-800 border-2 border-dashed border-white/30 group-hover:border-white/60 transition-all duration-300">
                                                                <div className="w-full h-full rounded-full overflow-hidden bg-neutral-900 relative">
                                                                    <ProfileAvatar user={currentUser} className="object-cover w-full h-full" />
                                                                </div>
                                                            </div>
                                                            {/* Blue + badge */}
                                                            <div className="absolute bottom-0 right-0 w-[22px] h-[22px] bg-[#0095f6] rounded-full border-2 border-black flex items-center justify-center shadow-lg z-10">
                                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3 text-white">
                                                                    <line x1="12" y1="5" x2="12" y2="19"></line>
                                                                    <line x1="5" y1="12" x2="19" y2="12"></line>
                                                                </svg>
                                                            </div>
                                                        </div>
                                                        <span className="text-[10px] font-semibold text-white/70 text-center truncate w-full leading-tight">
                                                            {t('ADD_STORY')}
                                                        </span>
                                                    </div>
                                                )}
                                                {userStories.map((s, i) => {
                                                    const isYT = isYouTubeUrl(s.videoUrl);
                                                    const isNativeVideo = (!isYT) && ((s.videoUrl && s.videoUrl.match(/\.(mp4|mov|webm|avi|m4v)$/i)) || (s.image && s.image.match(/\.(mp4|mov|webm|avi|m4v)$/i)));
                                                    const hasMedia = postHasMedia(s);
                                                    let ytThumb = null;
                                                    if (isYT) {
                                                        const yid = getYouTubeId(s.videoUrl);
                                                        if (yid) ytThumb = `https://img.youtube.com/vi/${yid}/hqdefault.jpg`;
                                                    }
                                                    
                                                    const rings = [
                                                        'from-[#f9ce34] via-[#ee2a7b] to-[#6228d7]',
                                                        'from-[#4776E6] to-[#8E54E9]',
                                                        'from-[#00B4DB] to-[#0083B0]',
                                                        'from-[#11998e] to-[#38ef7d]',
                                                        'from-[#f12711] to-[#f5af19]',
                                                        'from-[#b224ef] to-[#7579ff]',
                                                        'from-[#ff9966] to-[#ff5e62]',
                                                    ];
                                                    const ringClass = rings[i % rings.length];

                                                    const textBgs = [
                                                        'from-[#FF416C] to-[#FF4B2B]',
                                                        'from-[#4776E6] to-[#8E54E9]',
                                                        'from-[#00B4DB] to-[#0083B0]',
                                                        'from-[#11998e] to-[#38ef7d]',
                                                        'from-[#f12711] to-[#f5af19]',
                                                        'from-[#8E2DE2] to-[#4A00E0]',
                                                        'from-[#b224ef] to-[#7579ff]',
                                                    ];
                                                    const gradClass = textBgs[i % textBgs.length];

                                                    return (
                                                        <div key={s._id} onClick={() => onOpenDetail(s)} className="flex flex-col items-center gap-2 cursor-pointer shrink-0 group w-[72px]">
                                                            <div className="relative">
                                                                {/* Animated gradient ring */}
                                                                <div className={`w-[68px] h-[68px] rounded-full p-[3px] bg-gradient-to-br ${ringClass} shadow-lg`}>
                                                                    <div className="w-full h-full rounded-full overflow-hidden bg-neutral-900 border-2 border-black relative">
                                                                        {hasMedia ? (
                                                                            <img
                                                                                src={ytThumb || resolveMediaUrl(s.thumbnailUrl || s.image || s.videoUrl, null, false, true)}
                                                                                className="w-full h-full object-cover object-center"
                                                                                alt=""
                                                                                onError={(e) => { e.target.style.display = 'none'; }}
                                                                            />
                                                                        ) : (
                                                                            <div className={`w-full h-full bg-gradient-to-br ${gradClass} flex items-center justify-center`}>
                                                                                <span className="text-white text-[11px] font-bold text-center break-words line-clamp-3 leading-snug drop-shadow-md px-1">
                                                                                    {getPostTextPreview(s.desc, 30)}
                                                                                </span>
                                                                            </div>
                                                                        )}

                                                                    </div>
                                                                </div>

                                                                {/* Video indicator */}
                                                                {(isNativeVideo || isYT) && (
                                                                    <div className="absolute bottom-0 right-0 w-[22px] h-[22px] bg-black/70 backdrop-blur-sm text-white rounded-full flex items-center justify-center z-10 shadow-sm">
                                                                        <Icons.Play className="w-2.5 h-2.5 fill-white pl-[1px]" />
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {/* Date chip */}
                                                            <span className="text-[10px] font-semibold text-white/80 text-center truncate w-full leading-tight group-hover:text-white transition-colors duration-200">
                                                                <CyberDate date={s.createdAt} t={t} lang={lang} />
                                                            </span>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    <div className="w-full self-stretch space-y-6 pb-20">
                                        {activeTab === 'MISSIONS' && isMe ? (
                                            <MissionsDashboard user={currentUser} onUpdateUser={onUpdateUser} t={t} lang={lang} />
                                        ) : loadingPosts ? (
                                            <PlatformLoadingPanel label={t('DECRYPTING_FEED')} compact />
                                        ) : userPosts.length === 0 ? (
                                            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
                                                <div className="w-12 h-12 bg-white/5 rounded-full flex items-center justify-center mb-2">
                                                    <Icons.Folder className="w-6 h-6 text-gray-600" />
                                                </div>
                                                <div className="text-[10px] text-gray-500 font-black uppercase tracking-[0.2em]">{t('NO_INTEL') || 'SECURED AREA. NO INTEL FOUND.'}</div>
                                            </div>
                                        ) : (
                                            <div className="profile-feed-shell w-full">
                                                {Object.entries(groupedUserPosts).map(([dateLabel, groupPosts]) => (
                                                    <div key={dateLabel} className="animate-fade-in group mb-8 w-full">
                                                        <div className="space-y-4">
                                                            <>
                                                                {groupPosts.map(p => (
                                                                    <div
                                                                        key={p._id}
                                                                        initial={{ opacity: 0, y: 30 }}
                                                                        animate={{ opacity: 1, y: 0 }}
                                                                        viewport={{ once: true, margin: "-50px" }}
                                                                        exit={{
                                                                            opacity: 0,
                                                                            scale: 1.1,
                                                                            filter: 'blur(20px) contrast(2)',
                                                                            x: -20,
                                                                            transition: { duration: 0.4 }
                                                                        }}
                                                                        className="relative"
                                                                    >
                                                                        <PostCard
                                                                            post={p}
                                                                            user={currentUser}
                                                                            allUsers={allUsers}
                                                                            onLike={onLike}
                                                                            onDislike={onDislike}
                                                                            onRepost={onRepost}
                                                                            onComment={onComment}
                                                                            onDelete={onDeletePost}
                                                                            onViewProfile={onViewProfile}
                                                                            onOpenDetail={onOpenDetail}
                                                                            onOpenChat={onOpenChat}
                                                                            onEditComment={onEditComment}
                                                                            onDeleteComment={onDeleteComment}
                                                                            onEditPost={onEditPost}
                                                                            onShare={onShare}
                                                                            onShareProfile={onShareProfile}
                                                                            onHashtagClick={onHashtagClick}
                                                                            loadingActions={loadingActions}
                                                                            forcePause={false}
                                                                            isDeleting={deletingPostIds?.has(p._id)}
                                                                            cacheKey={imgKey}
                                                                            onOpenSubscription={onOpenSubscription}
                                                                            openCommentsInModal={true}
                                                                            onOpenComments={onOpenComments}
                                                                            onMediaClick={onMediaClick}
                                                                            onSave={onSave}
                                                                            onReact={onReact}
                                                                            onLikeComment={onLikeComment}
                                                                            onReactComment={onReactComment}
                                                                            onPinComment={onPinComment}
                                                                        />
                                                                    </div>
                                                                ))}
                                                            </>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div >
    );
};



const CreateModal = ({ isOpen, onClose, onCreatePost, user, forceStory = false, initialDesc = '', trendingStats = [] }) => {
    const [desc, setDesc] = useState('');
    const [preview, setPreview] = useState(null);
    const [isVideo, setIsVideo] = useState(false);
    const [isAudio, setIsAudio] = useState(false);
    const [audioName, setAudioName] = useState('');
    const [isStory, setIsStory] = useState(forceStory);
    const [is18Plus, setIs18Plus] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showTagPicker, setShowTagPicker] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setDesc(initialDesc || '');
            setIsStory(forceStory);
            setIs18Plus(false);
            setIsSubmitting(false);
            setShowTagPicker(false);
            setPreview(null);
            setIsVideo(false);
            setIsAudio(false);
            setAudioName('');
            setAudioBlob(null);
            if (fileRef.current) fileRef.current.value = '';
        }
    }, [isOpen, forceStory, initialDesc]);
    const fileRef = useRef(null);
    const { t } = useTranslation(user);
    const [audioBlob, setAudioBlob] = useState(null);
    const [isRecording, setIsRecording] = useState(false);
    const mediaRecorderRef = useRef(null);
    const mediaStreamRef = useRef(null);
    const { viewportBounds, resyncViewportSoon } = useVisualViewportBounds(isOpen);

    if (!isOpen) return null;

    // Live #hashtag autocomplete & quick picker
    const activeHashMatch = desc.match(/(?:^|\s)(#[\p{L}\p{N}_]{0,30})$/u);
    const activeHashPrefix = activeHashMatch ? activeHashMatch[1].toLowerCase() : null;
    const suggestedHashtags = (trendingStats || [])
        .filter((item) => {
            if (activeHashPrefix !== null) {
                return activeHashPrefix === '#' || item.key.startsWith(activeHashPrefix);
            }
            return showTagPicker;
        })
        .slice(0, 7);

    const handlePickHashtag = (tagLabel) => {
        const cleanTag = tagLabel.startsWith('#') ? tagLabel : `#${tagLabel}`;
        if (activeHashMatch) {
            const idx = desc.lastIndexOf(activeHashMatch[1]);
            const next = `${desc.slice(0, idx)}${cleanTag} `;
            setDesc(next.slice(0, 300));
        } else {
            const needsSpace = desc.length > 0 && !/\s$/.test(desc);
            setDesc(`${desc}${needsSpace ? ' ' : ''}${cleanTag} `.slice(0, 300));
        }
        setShowTagPicker(false);
    };

    const startRecording = async () => {
        let stream = null;
        try {
            stream = await requestMicStream();
            mediaStreamRef.current = stream;
            const { recorder, mimeType } = createSafeMediaRecorder(stream);
            mediaRecorderRef.current = recorder;
            const chunks = [];
            recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
            recorder.onstop = () => {
                releaseMicStream(stream);
                if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
                if (chunks.length > 0) {
                    setAudioBlob(createAudioBlob(chunks, recorder, mimeType));
                }
            };
            recorder.start(250);
            setIsRecording(true);
        } catch (e) {
            releaseMicStream(stream);
            if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
            setIsRecording(false);
            showMicError(e, t);
        }
    };

    const stopRecording = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
        } else {
            releaseMicStream(mediaStreamRef.current);
            mediaStreamRef.current = null;
        }
        setIsRecording(false);
    };

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Ο Founder έχει όριο 500MB, οι άλλοι 90MB (όπως και στο profile cover)
        const maxUploadSize = 50000 * 1024 * 1024;
        
        if (file.size > maxUploadSize) {
            alert('File too large. Please keep under 50GB');
            e.target.value = '';
            return;
        }

        if (file.type.startsWith('video')) {
            const url = URL.createObjectURL(file);
            const vid = document.createElement('video');
            vid.preload = 'metadata';
            vid.src = url;
            const dur = await new Promise((resolve) => {
                vid.onloadedmetadata = () => { resolve(vid.duration || 0); URL.revokeObjectURL(url); };
                vid.onerror = () => { resolve(0); URL.revokeObjectURL(url); };
            });
            if (dur && dur > 1200) {
                alert(t('VIDEO_ERROR'));
                e.target.value = '';
                return;
            }
            setPreview(URL.createObjectURL(file));
            setIsVideo(true);
            setIsAudio(false);
        } else if (file.type.startsWith('audio')) {
            setPreview(URL.createObjectURL(file));
            setIsVideo(false);
            setIsAudio(true);
            setAudioName(file.name);
        } else {
            setPreview(URL.createObjectURL(file));
            setIsVideo(false);
            setIsAudio(false);
        }
    };
    const handleSubmit = async () => {
        if (isSubmitting) return;
        const file = fileRef.current?.files?.[0];
        if (!desc && !file) return;

        setIsSubmitting(true);
        const fd = new FormData();
        fd.append('desc', desc);
        if (file) {
            if (file.type.startsWith('audio')) {
                fd.append('audio', file);
            } else {
                fd.append('image', file);
            }
        }
        fd.append('isStory', isStory);
        fd.append('is18Plus', is18Plus);

        await onCreatePost(fd, preview, isStory);

        setPreview(null);
        if (fileRef.current) fileRef.current.value = '';
        setIsStory(false);
        setIsSubmitting(false);
    };

    return createPortal(
        <div
            className="fixed inset-0 z-[3200] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden animate-fade-in"
            style={viewportBounds ? { top: viewportBounds.top, height: viewportBounds.height, bottom: 'auto' } : undefined}
        >
            <div className="absolute inset-0 bg-black/80 backdrop-blur-xl" onClick={onClose} />
            <div 
                className={`relative w-full max-w-full sm:max-w-[560px] bg-[#070709] border-t sm:border border-white/[0.11] shadow-[0_24px_80px_rgba(0,0,0,0.88)] px-4 pt-3 sm:p-6 rounded-t-[28px] sm:rounded-[28px] flex flex-col overflow-hidden box-border transition-[height] duration-150 ${
                    viewportBounds?.isKeyboardOpen
                        ? 'h-full pb-2.5 sm:h-auto sm:max-h-[88vh]'
                        : 'h-[90%] pb-[max(14px,env(safe-area-inset-bottom,14px))] sm:h-auto sm:min-h-[360px] sm:max-h-[85vh]'
                }`}
                data-dark-surface="true"
                style={{
                    '--app-bg': '#000000',
                    '--app-text': '#f3f5f7',
                    '--app-secondary': '#777777',
                    '--app-border': 'rgba(255, 255, 255, 0.085)',
                    '--app-hover': 'rgba(255, 255, 255, 0.05)',
                    '--app-active': 'rgba(255, 255, 255, 0.1)',
                    '--glass-bg': 'rgba(12, 12, 12, 0.92)',
                    '--glass-border': 'rgba(255, 255, 255, 0.085)',
                }}
            >
                <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none" />
                {/* Mobile Drag Indicator */}
                <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />

                {/* Studio Composer Header — Clean grid so Submit button never clips in any language */}
                <div className="flex-none flex items-center justify-between pb-2.5 border-b border-white/[0.08] mb-2.5 gap-2 min-w-0">
                    <button type="button" onClick={onClose} className="text-[13px] font-medium text-white/75 hover:text-white transition-colors duration-150 cursor-pointer py-1.5 px-2 -ml-1.5 rounded-xl hover:bg-white/[0.06] shrink-0 touch-manipulation">
                        {formatCancelLabel(t('CANCEL', 'Cancel'))}
                    </button>

                    <h2 className="text-[14px] sm:text-[15px] font-bold text-white tracking-tight text-center truncate min-w-0 flex-1 px-1">
                        {isStory ? 'New Storyline' : t('UPLOAD_TITLE', 'New post')}
                    </h2>

                    <button 
                        type="button"
                        disabled={isSubmitting || (!desc.trim() && !preview)} 
                        onClick={handleSubmit} 
                        className="sm:hidden px-3.5 py-1.5 bg-white hover:opacity-90 disabled:opacity-30 text-black font-bold text-[12px] rounded-full transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 touch-manipulation shadow-sm"
                    >
                        {isSubmitting ? '...' : (isStory ? t('POST_STORY', 'Post a Storyline') : t('POST', 'Post'))}
                    </button>
                    <div className="hidden sm:block w-14 shrink-0" />
                </div>

                {/* Dedicated Segmented Post / Storyline Switcher */}
                <div className="flex-none flex justify-center mb-3">
                    <div className="inline-flex items-center p-1 rounded-full bg-white/[0.05] border border-white/[0.09]">
                        <button
                            type="button"
                            onClick={() => setIsStory(false)}
                            className={`px-4 py-1 rounded-full text-[12px] font-bold transition-all cursor-pointer touch-manipulation ${!isStory ? 'bg-white text-black shadow-sm' : 'text-white/60 hover:text-white'}`}
                        >
                            {t('POST', 'Post')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsStory(true)}
                            className={`px-4 py-1 rounded-full text-[12px] font-bold transition-all cursor-pointer touch-manipulation ${isStory ? 'bg-white text-black shadow-sm' : 'text-white/60 hover:text-white'}`}
                        >
                            Storyline
                        </button>
                    </div>
                </div>

                {/* Threads Composer Body — Spacious on mobile, zero horizontal scroll */}
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar pb-3 flex flex-col gap-3 w-full box-border">
                    <div className="flex-1 flex gap-3.5 w-full max-w-full min-w-0">
                        {/* Left Avatar + Thread Line */}
                        <div className="shrink-0 flex flex-col items-center pt-0.5">
                            <div className="w-10 h-10 rounded-full overflow-hidden border border-white/15 bg-neutral-900 shadow-sm">
                                <ProfileAvatar user={user} />
                            </div>
                            <div className="w-[2px] flex-1 min-h-[48px] bg-white/[0.14] rounded-full my-2.5" />
                            <div className="w-5 h-5 rounded-full overflow-hidden opacity-40 bg-neutral-900">
                                <ProfileAvatar user={user} />
                            </div>
                        </div>

                        {/* Right Composer Column */}
                        <div className="flex-1 min-w-0 w-full flex flex-col">
                            <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-[15px] font-semibold text-white truncate min-w-0">{user?.username}</span>
                                    {isStory && (
                                        <span className="px-2 py-0.5 rounded-full bg-white/15 text-white text-[10px] font-semibold shrink-0">{t('ADD_STORY', 'Storyline')}</span>
                                    )}
                                </div>
                                <span className={`text-[11px] font-medium tabular-nums shrink-0 ${desc.length > 260 ? 'text-amber-400' : 'text-white/40'}`}>{desc.length}/300</span>
                            </div>

                            <textarea
                                autoFocus
                                value={desc}
                                onFocus={(e) => {
                                    resyncViewportSoon();
                                    setTimeout(() => e.target?.scrollIntoView({ block: 'nearest' }), 140);
                                }}
                                onChange={(e) => {
                                    setDesc(e.target.value);
                                    e.target.style.height = 'auto';
                                    e.target.style.height = `${Math.min(Math.max(e.target.scrollHeight, 130), 260)}px`;
                                }}
                                maxLength={300}
                                placeholder={t('DECRYPT_PH') || t('WHATS_NEW') || "What's new?"}
                                className={`w-full max-w-full box-border bg-transparent border-0 p-0 text-[16px] sm:text-[15.5px] text-white outline-none max-h-[260px] overflow-y-auto resize-none placeholder:text-[#777777] custom-scrollbar font-normal leading-[1.5] break-words whitespace-pre-wrap touch-manipulation ${preview ? 'min-h-[84px]' : 'flex-1 min-h-[160px] sm:min-h-[120px]'}`}
                            />

                            {preview && (
                                <div className="mt-3 w-full max-w-full rounded-2xl overflow-hidden relative bg-black border border-white/15 flex items-center justify-center">
                                    {isVideo ? (
                                        <video src={preview} className="w-full h-full object-contain max-h-[240px]" controls playsInline />
                                    ) : isAudio ? (
                                        <div className="w-full p-4">
                                            <AudioPlayer audioUrl={preview} trackName={audioName || "Audio Preview"} />
                                        </div>
                                    ) : (
                                        <img src={preview} className="w-full h-full object-contain max-h-[240px]" alt="Preview" />
                                    )}
                                    <button type="button" onClick={(e) => { e.stopPropagation(); setPreview(null); setIsVideo(false); setIsAudio(false); if (fileRef.current) fileRef.current.value = ''; }} className="absolute top-2.5 right-2.5 p-1.5 bg-black/80 hover:bg-black rounded-full border border-white/20 cursor-pointer">
                                        <Icons.X className="w-4 h-4 text-white" />
                                    </button>
                                </div>
                            )}

                            {/* Live #Hashtag Autocomplete & Trending Quick Tags */}
                            {suggestedHashtags.length > 0 && (
                                <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                                    {suggestedHashtags.map((item) => (
                                        <button
                                            key={item.key}
                                            type="button"
                                            onClick={() => handlePickHashtag(item.label)}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600/15 border border-red-600/35 text-red-400 text-[12px] font-semibold shrink-0 cursor-pointer sm:hover:bg-red-600/25"
                                        >
                                            <span>{item.label}</span>
                                            <span className="text-[10px] text-white/50 tabular-nums">{item.count}</span>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {/* Desktop Inline Toolbar */}
                            <div className="hidden sm:flex flex-wrap items-center gap-2 mt-3 pt-1 w-full max-w-full">
                                <button
                                    type="button"
                                    onClick={() => fileRef.current.click()}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] sm:hover:bg-white/[0.11] border border-white/[0.08] text-white/85 sm:hover:text-white text-[13px] font-medium transition-colors cursor-pointer shrink-0"
                                >
                                    <Icons.Image className="w-4 h-4" />
                                    <span>{t('ADD_MEDIA', 'Media')}</span>
                                </button>

                                {trendingStats?.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setShowTagPicker(v => !v)}
                                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-[13px] font-semibold transition-colors cursor-pointer shrink-0 ${showTagPicker ? 'bg-red-600/20 border-red-600/45 text-red-400' : 'bg-white/[0.06] sm:hover:bg-white/[0.11] border-white/[0.08] text-white/80'}`}
                                    >
                                        <Icons.Hash className="w-3.5 h-3.5" />
                                        <span>{t('HASHTAGS', 'Hashtags')}</span>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={() => setIsStory(prev => !prev)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[13px] font-medium transition-colors cursor-pointer shrink-0 ${isStory ? 'bg-white text-black border-white' : 'bg-white/[0.06] sm:hover:bg-white/[0.11] border-white/[0.08] text-white/75'}`}
                                >
                                    <Icons.Sparkles className="w-3.5 h-3.5" />
                                    <span>{t('ADD_STORY', 'Storyline')}</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setIs18Plus(prev => !prev)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[12.5px] font-semibold transition-colors cursor-pointer shrink-0 ${is18Plus ? 'bg-red-500/20 border-red-500/50 text-red-400' : 'bg-white/[0.06] sm:hover:bg-white/[0.11] border-white/[0.08] text-white/60'}`}
                                >
                                    <span>18+</span>
                                </button>
                            </div>
                            <input type="file" ref={fileRef} accept="image/*, video/*, audio/*" hidden onChange={handleFileChange} />
                        </div>
                    </div>
                </div>

                {/* Sticky Keyboard-Aware Toolbar (Mobile) */}
                <div className="sm:hidden flex-none flex flex-col gap-2 pt-2.5 pb-0.5 border-t border-white/[0.08] mt-1">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                            <button
                                type="button"
                                onClick={() => fileRef.current.click()}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] active:bg-white/[0.16] border border-white/[0.1] text-white text-[13px] font-medium transition-colors cursor-pointer shrink-0 touch-manipulation"
                            >
                                <Icons.Image className="w-4 h-4" />
                                <span>{t('ADD_MEDIA', 'Media')}</span>
                            </button>
                            {trendingStats?.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setShowTagPicker(v => !v)}
                                    className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-full border text-[13px] font-semibold transition-colors cursor-pointer shrink-0 touch-manipulation ${showTagPicker ? 'bg-red-600/25 border-red-600/50 text-red-400' : 'bg-white/[0.08] border-white/[0.1] text-white/85'}`}
                                >
                                    <Icons.Hash className="w-3.5 h-3.5" />
                                    <span>{t('HASHTAGS', 'Tags')}</span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setIsStory(prev => !prev)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-[13px] font-medium transition-colors cursor-pointer shrink-0 touch-manipulation ${isStory ? 'bg-white text-black border-white' : 'bg-white/[0.08] border-white/[0.1] text-white/80'}`}
                            >
                                <Icons.Sparkles className="w-3.5 h-3.5" />
                                <span>{t('ADD_STORY', 'Storyline')}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setIs18Plus(prev => !prev)}
                                className={`inline-flex items-center px-3 py-2 rounded-full border text-[12.5px] font-semibold transition-colors cursor-pointer shrink-0 touch-manipulation ${is18Plus ? 'bg-red-500/20 border-red-500/50 text-red-400' : 'bg-white/[0.08] border-white/[0.1] text-white/70'}`}
                            >
                                18+
                            </button>
                        </div>
                    </div>
                    <span className="text-[11.5px] text-white/45 px-0.5">
                        {isStory ? t('STORY_DURATION', 'Up to 15 Seconds') : t('PUBLIC_THREAD', 'Anyone can reply')}
                    </span>
                </div>

                {/* Footer Bar (Desktop) */}
                <div className="hidden sm:flex flex-none items-center justify-between pt-3.5 border-t border-white/[0.08] mt-2">
                    <span className="text-[12.5px] text-[#777777]">
                        {isStory ? t('STORY_DURATION', 'Up to 15 Seconds') : (t('PUBLIC_THREAD', 'Anyone can reply'))}
                    </span>
                    <button
                        type="button"
                        disabled={isSubmitting || (!desc.trim() && !preview)}
                        onClick={handleSubmit}
                        className="px-5 py-2 bg-white hover:opacity-90 active:scale-[0.97] rounded-full text-black font-bold text-[13.5px] disabled:opacity-35 transition-all duration-150 cursor-pointer inline-flex items-center gap-2"
                    >
                        {isStory && !isSubmitting && <Icons.Sparkles className="w-3.5 h-3.5" />}
                        <span>{isSubmitting ? (isStory ? t('UPLOADING') || '...' : '...') : (isStory ? t('POST_STORY', 'Post a Storyline') : t('POST', 'Post'))}</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

const EditPostModal = ({ isOpen, onClose, onSuccess, post, user }) => {
    const { t } = useTranslation(user);
    const [desc, setDesc] = useState(post?.desc || '');
    const [preview, setPreview] = useState(post?.image ? resolveMediaUrl(post.image) : null);
    const [isVideo, setIsVideo] = useState(false);
    const [isAudio, setIsAudio] = useState(false);
    const [youtubeUrl, setYoutubeUrl] = useState('');
    const [is18Plus, setIs18Plus] = useState(post?.is18Plus || false);
    const [saving, setSaving] = useState(false);
    const fileRef = useRef(null);
    const [audioName, setAudioName] = useState('');
    const { viewportBounds, resyncViewportSoon } = useVisualViewportBounds(isOpen);

    useEffect(() => {
        if (post) {
            setDesc(post.desc || '');
            setPreview(post.audioUrl ? resolveMediaUrl(post.audioUrl) : (post.image ? resolveMediaUrl(post.image) : (post.thumbnailUrl ? resolveMediaUrl(post.thumbnailUrl) : null)));
            const isYT = isYouTubeUrl(post.videoUrl);
            const isVid = isYT ? false : (post.videoUrl ? true : (post.image?.match(/\.(mp4|mov|webm)$/i) ? true : false));
            const isAud = post.audioUrl ? true : (post.image?.match(/\.(mp3|wav|ogg|webm|m4a)$/i) || false);
            setIsVideo(isVid);
            setIsAudio(isAud);
            setYoutubeUrl(isYT ? post.videoUrl : '');
            setIs18Plus(post.is18Plus || false);
            if (post.image || post.audioUrl) {
                const url = new URL(resolveMediaUrl(post.audioUrl || post.image));
                setAudioName(url.pathname.split('/').pop() || '');
            }
        }
    }, [post]);

    if (!isOpen) return null;

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (file.type.startsWith('video')) {
            const url = URL.createObjectURL(file);
            const vid = document.createElement('video');
            vid.preload = 'metadata';
            vid.src = url;
            const dur = await new Promise((resolve) => {
                vid.onloadedmetadata = () => { resolve(vid.duration || 0); URL.revokeObjectURL(url); };
                vid.onerror = () => { resolve(0); URL.revokeObjectURL(url); };
            });
            if (dur && dur > 1200) {
                alert(t('VIDEO_ERROR'));
                e.target.value = '';
                return;
            }
            setPreview(URL.createObjectURL(file));
            setIsVideo(true);
            setIsAudio(false);
        } else if (file.type.startsWith('audio')) {
            setPreview(URL.createObjectURL(file));
            setIsVideo(false);
            setIsAudio(true);
            setAudioName(file.name);
        } else {
            setPreview(URL.createObjectURL(file));
            setIsVideo(false);
            setIsAudio(false);
        }
    };

    const handleSave = async () => {
        if (saving) return;
        const fd = new FormData();
        fd.append('desc', desc);
        fd.append('is18Plus', is18Plus);
        const file = fileRef.current?.files[0];

        if (file) {
            if (file.type.startsWith('audio')) {
                fd.append('audio', file);
            } else {
                fd.append('image', file);
            }
        } 

        try {
            setSaving(true);
            await axios.put(`/posts/${post._id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
            onSuccess();

        } catch (e) {
            console.error("Edit failed", e);
            const detail = e.response?.data?.detail || e.response?.data?.message || e.message;
            alert(`${t('EDIT_FAILED', 'Could not save changes')}: ${detail}`);
        } finally { setSaving(false); }
    };

    return createPortal(
        <div
            className="fixed inset-0 z-[3200] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden animate-fade-in"
            style={viewportBounds ? { top: viewportBounds.top, height: viewportBounds.height, bottom: 'auto' } : undefined}
        >
            <div className="absolute inset-0 bg-black/80 backdrop-blur-xl" onClick={onClose} />
            <div 
                className={`relative w-full max-w-full sm:max-w-[560px] bg-[#070709] border-t sm:border border-white/[0.11] shadow-[0_24px_80px_rgba(0,0,0,0.88)] px-4 pt-3 sm:p-6 rounded-t-[28px] sm:rounded-[28px] flex flex-col overflow-hidden box-border transition-[height] duration-150 ${
                    viewportBounds?.isKeyboardOpen
                        ? 'h-full pb-2.5 sm:h-auto sm:max-h-[88vh]'
                        : 'h-[90%] pb-[max(14px,env(safe-area-inset-bottom,14px))] sm:h-auto sm:min-h-[360px] sm:max-h-[85vh]'
                }`}
                data-dark-surface="true"
                style={{
                    '--app-bg': '#000000',
                    '--app-text': '#f3f5f7',
                    '--app-secondary': '#777777',
                    '--app-border': 'rgba(255, 255, 255, 0.085)',
                    '--app-hover': 'rgba(255, 255, 255, 0.05)',
                    '--app-active': 'rgba(255, 255, 255, 0.1)',
                    '--glass-bg': 'rgba(12, 12, 12, 0.92)',
                    '--glass-border': 'rgba(255, 255, 255, 0.085)',
                }}
            >
                <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none" />
                {/* Mobile Drag Indicator */}
                <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />

                {/* Studio Composer Header — Identical to New Post */}
                <div className="flex-none flex items-center justify-between pb-2.5 border-b border-white/[0.08] mb-2.5 gap-2 min-w-0">
                    <button type="button" onClick={onClose} className="text-[13px] font-medium text-white/75 hover:text-white transition-colors duration-150 cursor-pointer py-1.5 px-2 -ml-1.5 rounded-xl hover:bg-white/[0.06] shrink-0 touch-manipulation">
                        {formatCancelLabel(t('CANCEL', 'Cancel'))}
                    </button>

                    <h2 className="text-[14px] sm:text-[15px] font-bold text-white tracking-tight text-center truncate min-w-0 flex-1 px-1">
                        {t('EDIT_POST', 'Edit')}
                    </h2>

                    <button 
                        type="button"
                        disabled={saving} 
                        onClick={handleSave} 
                        className="sm:hidden px-3.5 py-1.5 bg-white hover:opacity-90 disabled:opacity-30 text-black font-bold text-[12px] rounded-full transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 touch-manipulation shadow-sm"
                    >
                        {saving ? '...' : t('SAVE', 'Save')}
                    </button>
                    <div className="hidden sm:block w-14 shrink-0" />
                </div>

                {/* Threads Edit Body — Identical to New Post */}
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar pb-3 flex flex-col gap-3 w-full box-border">
                    <div className="flex-1 flex gap-3.5 w-full max-w-full min-w-0">
                        {/* Left Avatar + Thread Line */}
                        <div className="shrink-0 flex flex-col items-center pt-0.5">
                            <div className="w-10 h-10 rounded-full overflow-hidden border border-white/15 bg-neutral-900 shadow-sm">
                                <ProfileAvatar user={user} />
                            </div>
                            <div className="w-[2px] flex-1 min-h-[48px] bg-white/[0.14] rounded-full my-2.5" />
                            <div className="w-5 h-5 rounded-full overflow-hidden opacity-40 bg-neutral-900">
                                <ProfileAvatar user={user} />
                            </div>
                        </div>

                        {/* Right Composer Column */}
                        <div className="flex-1 min-w-0 w-full flex flex-col">
                            <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
                                <span className="text-[15px] font-semibold text-white truncate min-w-0">{user?.username}</span>
                                <span className={`text-[11px] font-medium tabular-nums shrink-0 ${desc.length > 260 ? 'text-amber-400' : 'text-white/40'}`}>{desc.length}/300</span>
                            </div>

                            <textarea
                                autoFocus
                                value={desc}
                                onFocus={(e) => {
                                    resyncViewportSoon();
                                    setTimeout(() => e.target?.scrollIntoView({ block: 'nearest' }), 140);
                                }}
                                onChange={e => {
                                    setDesc(e.target.value);
                                    e.target.style.height = 'auto';
                                    e.target.style.height = `${Math.min(Math.max(e.target.scrollHeight, 130), 260)}px`;
                                }}
                                maxLength={300}
                                placeholder={t('DECRYPT_PH') || t('WHATS_NEW') || "What's new?"}
                                className={`w-full max-w-full box-border bg-transparent border-0 p-0 text-[16px] sm:text-[15.5px] text-white outline-none max-h-[260px] overflow-y-auto resize-none placeholder:text-[#777777] custom-scrollbar font-normal leading-[1.5] break-words whitespace-pre-wrap touch-manipulation ${preview ? 'min-h-[84px]' : 'flex-1 min-h-[160px] sm:min-h-[120px]'}`}
                            />

                            {preview ? (
                                <div className="mt-3 w-full max-w-full rounded-2xl overflow-hidden relative bg-black border border-white/15 flex items-center justify-center">
                                    {isVideo ? (
                                        <video src={preview} className="w-full h-full object-contain max-h-[240px]" controls playsInline />
                                    ) : isAudio ? (
                                        <div className="w-full p-4">
                                            <AudioPlayer audioUrl={preview} trackName={audioName || "Audio Preview"} />
                                        </div>
                                    ) : (
                                        <img src={preview} className="w-full h-full object-contain max-h-[240px]" alt="Preview" />
                                    )}
                                    <button type="button" onClick={(e) => { e.stopPropagation(); setPreview(null); setIsVideo(false); setIsAudio(false); if (fileRef.current) fileRef.current.value = ''; }} className="absolute top-2.5 right-2.5 p-1.5 bg-black/80 hover:bg-black rounded-full border border-white/20 cursor-pointer">
                                        <Icons.X className="w-4 h-4 text-white" />
                                    </button>
                                </div>
                            ) : null}

                            {/* Desktop Inline Toolbar */}
                            <div className="hidden sm:flex flex-wrap items-center gap-2 mt-3 pt-1 w-full max-w-full">
                                <button
                                    type="button"
                                    onClick={() => fileRef.current.click()}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] sm:hover:bg-white/[0.11] border border-white/[0.08] text-white/85 sm:hover:text-white text-[13px] font-medium transition-colors cursor-pointer shrink-0"
                                >
                                    <Icons.Image className="w-4 h-4" />
                                    <span>{t('ADD_MEDIA', 'Add')}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIs18Plus(prev => !prev)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[12.5px] font-semibold transition-colors cursor-pointer shrink-0 ${is18Plus ? 'bg-red-500/20 border-red-500/50 text-red-400' : 'bg-white/[0.06] sm:hover:bg-white/[0.11] border-white/[0.08] text-white/60'}`}
                                >
                                    <span>18+</span>
                                </button>
                            </div>
                            <input type="file" ref={fileRef} accept="image/*, video/*, audio/*" hidden onChange={handleFileChange} />
                        </div>
                    </div>
                </div>

                {/* Sticky Keyboard-Aware Toolbar (Mobile) — Identical to New Post */}
                <div className="sm:hidden flex-none flex flex-col gap-2 pt-2.5 pb-0.5 border-t border-white/[0.08] mt-1">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                            <button
                                type="button"
                                onClick={() => fileRef.current.click()}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] active:bg-white/[0.16] border border-white/[0.1] text-white text-[13px] font-medium transition-colors cursor-pointer shrink-0 touch-manipulation"
                            >
                                <Icons.Image className="w-4 h-4" />
                                <span>{t('ADD_MEDIA', 'Add')}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setIs18Plus(prev => !prev)}
                                className={`inline-flex items-center px-3 py-2 rounded-full border text-[12.5px] font-semibold transition-colors cursor-pointer shrink-0 touch-manipulation ${is18Plus ? 'bg-red-500/20 border-red-500/50 text-red-400' : 'bg-white/[0.08] border-white/[0.1] text-white/70'}`}
                            >
                                18+
                            </button>
                        </div>
                    </div>
                    <span className="text-[11.5px] text-white/45 px-0.5">
                        {t('PUBLIC_THREAD', 'Anyone can reply')}
                    </span>
                </div>

                {/* Footer Bar (Desktop) — Identical to New Post */}
                <div className="hidden sm:flex flex-none items-center justify-between pt-3.5 border-t border-white/[0.08] mt-2">
                    <span className="text-[12.5px] text-[#777777]">
                        {t('PUBLIC_THREAD', 'Anyone can reply')}
                    </span>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={handleSave}
                        className="px-5 py-2 bg-white hover:opacity-90 active:scale-[0.97] rounded-full text-black font-bold text-[13.5px] disabled:opacity-35 transition-all duration-150 cursor-pointer inline-flex items-center gap-2"
                    >
                        <span>{saving ? '...' : t('SAVE', 'Save')}</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

const hexToRgb = (hex) => {
    const h = String(hex || '').replace('#', '');
    if (h.length !== 6) return null;
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

const applyTheme = (rawColor) => {
    const pinkHexes = ['#F91880', '#FF4466', '#f472b6', '#fb7185', '#ee2a7b', '#FF416C', '#e80000'];
    const color = pinkHexes.some(p => p.toLowerCase() === String(rawColor || '').trim().toLowerCase()) ? '#DC2626' : (rawColor || '#DC2626');
    const getSecondary = (hex) => {
        if (hex === '#ff5500') return '#cc4400';
        if (hex === '#ffd700') return '#b8860b';
        return hex + 'aa';
    };
    const getHover = (hex) => {
        if (hex === '#ff5500') return '#ff661a';
        return hex + 'cc';
    };
    const secondary = getSecondary(color);
    const hover = getHover(color);
    const glow = `${color}44`;
    const glowSoft = `${color}1a`;
    const rgb = hexToRgb(color);

    document.documentElement.style.setProperty('--gold-primary', color);
    document.documentElement.style.setProperty('--gold-secondary', secondary);
    document.documentElement.style.setProperty('--gold-hover', hover);
    document.documentElement.style.setProperty('--gold-glow', glow);
    document.documentElement.style.setProperty('--gold-glow-soft', glowSoft);
    document.documentElement.style.setProperty('--f1-red', color);
    document.documentElement.style.setProperty('--f1-primary', color);
    if (rgb) {
        document.documentElement.style.setProperty('--gold-primary-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
    }
    document.body.classList.toggle('theme-orange-black', color === '#ff5500');

    localStorage.setItem('themeColor', color);
    localStorage.setItem('themeSecondary', secondary);
    localStorage.setItem('themeHover', hover);
    localStorage.setItem('themeGlow', glow);
    localStorage.setItem('themeGlowSoft', glowSoft);
};

const applyBackground = (mode) => {
    const entry = getBackgroundEntry(mode);
    const allBgClasses = [
        'bg-light', 'bg-dark', 'bg-dim', 'bg-dark-blue', 'bg-midnight', 'bg-slate', 'bg-ocean', 
        'bg-obsidian', 'bg-void-black', 'bg-purple-night', 'bg-forest', 'bg-crimson', 
        'bg-pink-aesthetic', 'bg-razer-green', 'bg-f1-ferrari', 'bg-f1-mercedes', 'bg-f1-mclaren', 
        'bg-f1-redbull', 'bg-f1-aston', 'bg-royal-gold', 'bg-blood-red'
    ];
    document.body.classList.remove(...allBgClasses);
    document.body.classList.add(entry.className);

    const isLight = entry.value === 'light';
    const isDim = entry.value === 'dim';
    const bg = isLight ? '#ffffff' : (isDim ? '#15202b' : '#000000');
    const text = isLight ? '#0f1419' : (isDim ? '#f7f9f9' : '#e7e9ea');
    const border = isLight ? '#eff3f4' : (isDim ? '#38444d' : '#2f3336');
    const secondary = isLight ? '#536471' : (isDim ? '#8b98a5' : '#71767b');
    const glassBg = isLight ? 'rgba(255, 255, 255, 0.95)' : (isDim ? 'rgba(21, 32, 43, 0.94)' : 'rgba(0, 0, 0, 0.92)');

    document.documentElement.style.setProperty('--app-bg', bg);
    document.documentElement.style.setProperty('--app-text', text);
    document.documentElement.style.setProperty('--app-secondary', secondary);
    document.documentElement.style.setProperty('--app-border', border);
    document.documentElement.style.setProperty('--glass-bg', glassBg);
    document.documentElement.style.setProperty('--glass-border', border);

    document.body.classList.remove('light-mode', 'dark-mode', 'dim-mode', 'blue-dark-mode');
    if (isLight) document.body.classList.add('light-mode');
    else if (isDim) document.body.classList.add('dim-mode', 'blue-dark-mode');
    else document.body.classList.add('dark-mode');

    localStorage.setItem('backgroundMode', entry.value);
};

const applyDisplayMode = (mode) => {
    applyBackground(mode);
};

const applyGlow = (enabled) => {
    document.body.classList.remove('glow-enabled');
    localStorage.setItem('enableGlow', enabled ? 'true' : 'false');
};

const applyLiquidGlass = (intensity) => {
    const val = Math.max(0, Math.min(1, Number(intensity) ?? 1));
    const blur = Math.round(4 + (val * 36));
    const saturate = Math.round(100 + (val * 150));
    const bgOpacity = (0.15 + (val * 0.55)).toFixed(2);
    const borderOpacity = (0.05 + (val * 0.2)).toFixed(2);
    
    const root = document.documentElement;
    root.style.setProperty('--dynamic-blur', `${blur}px`);
    root.style.setProperty('--dynamic-saturate', `${saturate}%`);
    root.style.setProperty('--dynamic-glass-bg', `rgba(10, 10, 10, ${bgOpacity})`);
    
    document.body.style.setProperty('--lg-opacity', val);
    document.body.style.setProperty('--lg-blur', `${blur}px`);
    document.body.style.setProperty('--lg-border-opacity', borderOpacity);
    
    if (val > 0) {
        document.body.classList.add('liquid-glass-aesthetic');
    } else {
        document.body.classList.remove('liquid-glass-aesthetic');
    }
    
    localStorage.setItem('liquidGlassIntensity', String(val));
};


const applyZoom = (zoom) => {
    const appContent = document.getElementById('zoomable-content');
    const z = Math.max(0.95, Math.min(1, Number(zoom) || 1));
    if (appContent) {
        appContent.style.transformOrigin = 'top center';
        appContent.style.transform = `scale(${z})`;
        // No adjustments needed since we're only scaling content
    }
    localStorage.setItem('uiZoom', String(z));
};

const PublicProfileSkeleton = () => (
    <div className="min-h-screen bg-black w-full flex flex-col relative overflow-hidden" style={{ '--gold-primary': '#e80000' }}>
        <div className="w-full h-[25vh] sm:h-[30vh] bg-[#111] relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-r from-[#111] via-[#222] to-[#111] animate-[shimmer_2s_infinite]" style={{ backgroundSize: '200% 100%' }} />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent to-black" />
        </div>
        <div className="w-full flex justify-center -mt-16 sm:-mt-20 relative z-10">
            <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-full bg-[#111] border-4 border-black relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-r from-[#111] via-[#222] to-[#111] animate-[shimmer_2s_infinite]" style={{ backgroundSize: '200% 100%' }} />
            </div>
        </div>
        <div className="w-full max-w-2xl mx-auto px-4 mt-6 flex flex-col items-center gap-4">
            <div className="w-48 h-8 bg-[#111] rounded-full relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-r from-[#111] via-[#222] to-[#111] animate-[shimmer_2s_infinite]" style={{ backgroundSize: '200% 100%' }} />
            </div>
            <div className="w-32 h-4 bg-[#111] rounded-full relative overflow-hidden mb-4">
                <div className="absolute inset-0 bg-gradient-to-r from-[#111] via-[#222] to-[#111] animate-[shimmer_2s_infinite]" style={{ backgroundSize: '200% 100%' }} />
            </div>
            <div className="w-full flex flex-col gap-4 mt-6">
                {[1, 2, 3].map(i => (
                    <div key={i} className="w-full h-16 bg-[#111] rounded-[1.5rem] relative overflow-hidden">
                        <div className="absolute inset-0 bg-gradient-to-r from-[#111] via-[#222] to-[#111] animate-[shimmer_2s_infinite]" style={{ backgroundSize: '200% 100%' }} />
                    </div>
                ))}
            </div>
        </div>
    </div>
);

const PublicProfileLinktree = ({ username, publicUser, publicPosts, loadingUser, loadingPosts, postsReady = false, userError = null, onRetry = null, onClose, onNavigateProfile, onOpenPost, t, user }) => {
    const searchParams = new URLSearchParams(window.location.search);
    const urlLangParam = searchParams.get('lang');
    const urlThemeParam = searchParams.get('theme');
    const isOwner = user && publicUser && (user._id === publicUser._id || user.username === publicUser.username);
    const effectiveSettings = isOwner ? { ...publicUser?.settings, ...user?.settings } : publicUser?.settings;
    const rawThemeColor = effectiveSettings?.theme || urlThemeParam || localStorage.getItem('themeColor') || '#FF2A00';
    const isPinkOrRoseTheme = ['#F91880', '#FF4466', '#f472b6', '#fb7185', '#ee2a7b', '#FF416C', '#e80000'].includes(String(rawThemeColor).trim());
    const themeColor = isPinkOrRoseTheme ? '#FF2A00' : rawThemeColor;
    const [zoomImage, setZoomImage] = useState(null);
    const [confirmed18Plus, setConfirmed18Plus] = useState(false);
    const [activeTab, setActiveTab] = useState('ALL');
    const [copiedLink, setCopiedLink] = useState(false);
    const [slowWakeMessage, setSlowWakeMessage] = useState(false);
    const profileScrollRef = useRef(null);

    useEffect(() => {
        if (!loadingUser || publicUser) {
            setSlowWakeMessage(false);
            return undefined;
        }
        const timer = setTimeout(() => setSlowWakeMessage(true), 3200);
        return () => clearTimeout(timer);
    }, [loadingUser, publicUser, username]);

    useEffect(() => {
        setActiveTab('ALL');
    }, [username]);

    useEffect(() => {
        const prevHtmlOverflow = document.documentElement.style.overflow;
        const prevBodyOverflow = document.body.style.overflow;

        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';

        return () => {
            document.documentElement.style.overflow = prevHtmlOverflow;
            document.body.style.overflow = prevBodyOverflow;
        };
    }, []);

    useEffect(() => {
        if (!publicUser) return;
        const frame = requestAnimationFrame(() => {
            profileScrollRef.current?.focus({ preventScroll: true });
        });
        return () => cancelAnimationFrame(frame);
    }, [publicUser?._id]);

    const groupedPublicPosts = React.useMemo(() => {
        const groups = {};
        const langCode = urlLangParam || localStorage.getItem('language') || 'el';
        publicPosts.forEach(p => {
            const date = new Date(p.createdAt);
            const locale = langCode === 'el' ? 'el-GR' : langCode === 'de' ? 'de-DE' : 'en-US';
            const key = date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
            if (!groups[key]) groups[key] = [];
            groups[key].push(p);
        });
        return groups;
    }, [publicPosts, urlLangParam]);

    if (loadingUser && !publicUser) {
        return (
            <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center gap-3 px-6 text-center">
                <div className="w-11 h-11 flex items-center justify-center">
                    <Icons.Loader className="w-8 h-8 text-white" />
                </div>
                {slowWakeMessage && (
                    <p className="text-xs text-white/60 font-medium max-w-xs">
                        {t('WAKING_SERVER', 'Waking up server... Please hold on a few seconds.')}
                    </p>
                )}
            </div>
        );
    }

    if (!publicUser) {
        if (loadingUser) {
            return (
                <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center gap-3 px-6 text-center">
                    <div className="w-11 h-11 flex items-center justify-center">
                        <Icons.Loader className="w-8 h-8 text-white" />
                    </div>
                    {slowWakeMessage && (
                        <p className="text-xs text-white/60 font-medium max-w-xs">
                            {t('WAKING_SERVER', 'Waking up server... Please hold on a few seconds.')}
                        </p>
                    )}
                </div>
            );
        }
        if (userError === 'server_waking') {
            return (
                <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 text-center gap-6" style={{ '--gold-primary': themeColor || '#e80000' }}>
                    <div className="w-16 h-16 rounded-2xl bg-white/[0.06] border border-white/15 flex items-center justify-center text-white">
                        <Icons.Loader className="w-7 h-7" />
                    </div>
                    <div className="space-y-2">
                        <h2 className="text-lg font-bold text-white">{t('SERVER_UNREACHABLE', 'Server is waking up')}</h2>
                        <p className="text-sm text-white/60 max-w-xs leading-relaxed">
                            {t('SERVER_WAKING_DESC', 'The server took longer than usual to respond. Tap retry to load this profile.')}
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        {onRetry && (
                            <button
                                type="button"
                                onClick={onRetry}
                                className="px-6 py-2.5 bg-white text-black font-semibold rounded-full text-sm cursor-pointer"
                            >
                                {t('RETRY', 'Retry')}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-6 py-2.5 bg-white/[0.08] border border-white/15 text-white font-semibold rounded-full text-sm cursor-pointer"
                        >
                            {t('BACK_TO_HQ', 'Back')}
                        </button>
                    </div>
                </div>
            );
        }
        return (
            <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 text-center gap-6" style={{ '--gold-primary': themeColor || '#e80000' }}>
                <div className="w-20 h-20 rounded-[2rem] bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-10 h-10"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                </div>
                <div>
                    <h2 className="text-xl font-black text-white uppercase tracking-widest mb-2">ACCESS LOCKED</h2>
                    <p className="text-xs text-gray-500 max-w-xs leading-relaxed uppercase tracking-wider">The requested agent profile is classified or does not exist in the active core directory.</p>
                </div>
                <button onClick={onClose} className="px-8 py-3 bg-white text-black font-black rounded-xl text-xs uppercase tracking-widest hover:scale-105 transition-transform">
                    RETURN TO PORTAL
                </button>
            </div>
        );
    }

    if (publicUser?.settings?.is18PlusProfile && !confirmed18Plus) {
        return (
            <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 text-center gap-6" style={{ '--gold-primary': themeColor || '#e80000' }}>
                <div className="w-20 h-20 rounded-[2rem] bg-red-950/20 border border-red-500/20 flex items-center justify-center text-red-500">
                    <Icons.AlertCircle className="w-10 h-10" />
                </div>
                <div>
                    <h2 className="text-xl font-black text-white uppercase tracking-widest mb-2">18+ WARNING</h2>
                    <p className="text-xs text-gray-500 max-w-xs leading-relaxed uppercase tracking-wider">This profile contains sensitive (NSFW) content. You must be 18 years or older to proceed.</p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3 mt-4">
                    <button onClick={() => setConfirmed18Plus(true)} className="px-8 py-3 bg-red-600 hover:bg-red-500 text-white font-black rounded-xl text-xs uppercase tracking-widest hover:scale-105 transition-transform shadow-lg shadow-red-950/50">
                        Yes, I am 18+
                    </button>
                    <button onClick={onClose} className="px-8 py-3 bg-white/5 border border-white/10 hover:bg-white/10 text-gray-300 font-black rounded-xl text-xs uppercase tracking-widest hover:scale-105 transition-transform">
                        No, Go Back
                    </button>
                </div>
            </div>
        );
    }

    const isFounder = publicUser.role === 'Founder';
    const resolvedPublicProfilePic = resolveMediaUrl(publicUser.profilePic, null, true);
    const resolvedPublicCoverPic = resolveMediaUrl(publicUser.coverPic, null, false, false, true);
    const publicFounderAffiliation = getFounderAffiliation(publicUser);
    const publicBackground = getBackgroundEntry(getBackgroundMode(publicUser));

    return (
        <div
            ref={profileScrollRef}
            tabIndex={-1}
            className={`profile-page-scroll app-main-scroll custom-scrollbar fixed inset-0 text-[var(--app-text)] flex flex-col items-center select-text profile-page-bg ${publicBackground.className}`}
            style={{
                '--gold-primary': '#dc2626',
                backgroundColor: publicBackground.color,
                '--app-bg': publicBackground.color,
                '--app-card-bg': publicBackground.value === 'light' ? '#ffffff' : (publicBackground.value === 'dim' ? '#192734' : '#000000'),
                '--app-text': publicBackground.textColor,
                '--app-secondary': publicBackground.value === 'light' ? '#536471' : (publicBackground.value === 'dim' ? '#8b98a5' : '#71767b'),
                '--app-border': publicBackground.borderColor,
                '--app-hover': publicBackground.value === 'light' ? 'rgba(15, 20, 25, 0.05)' : 'rgba(255, 255, 255, 0.05)',
                color: publicBackground.textColor
            }}
        >

            {resolvedPublicCoverPic && (
                <div className="absolute top-0 left-0 right-0 h-[280px] sm:h-[330px] z-0 overflow-hidden pointer-events-none">
                    {String(resolvedPublicCoverPic).match(/\.(mp4|webm|mov|m4v)(\?.*)?$/i) ? (
                        <video src={resolvedPublicCoverPic} autoPlay loop muted playsInline preload="metadata" className="w-full h-full object-cover opacity-95" />
                    ) : (
                        <img 
                            src={resolvedPublicCoverPic} 
                            className="w-full h-full object-cover opacity-95" 
                            alt="" 
                            loading="eager" 
                            decoding="async" 
                        />
                    )}
                    <div className="absolute inset-0 hype-cover-scrim" />
                </div>
            )}

            <div className="profile-page-inner relative z-10 w-full max-w-lg lg:max-w-[680px] flex flex-col items-stretch px-4 sm:px-5 pt-[max(68px,calc(54px+env(safe-area-inset-top,0px)))] pb-24">
                {/* TOP FLOATING ACTION BAR */}
                <button 
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        playCyberSFX('cyber_close');
                        if (window.history.length > 1) {
                            window.history.back();
                        } else {
                            onClose?.();
                        }
                    }} 
                    aria-label="Back"
                    style={{ WebkitTapHighlightColor: 'transparent', outline: 'none' }}
                    className="fixed top-[max(14px,calc(10px+env(safe-area-inset-top,0px)))] left-4 z-[60] w-[42px] h-[42px] bg-black/45 backdrop-blur-md border border-white/15 rounded-full text-white sm:hover:bg-black/65 transition-colors flex items-center justify-center cursor-pointer touch-manipulation select-none"
                >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="w-5 h-5"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
                </button>

                <button
                    type="button"
                    onClick={async (e) => {
                        e.stopPropagation();
                        const shareUrl = window.location.href;
                        try {
                            if (navigator.share) {
                                await navigator.share({ title: `@${publicUser?.username || username}`, url: shareUrl });
                                playCyberSFX('cyber_success');
                                return;
                            }
                        } catch {}
                        try {
                            await navigator.clipboard?.writeText(shareUrl);
                            setCopiedLink(true);
                            playCyberSFX('cyber_success');
                            setTimeout(() => setCopiedLink(false), 1800);
                        } catch {}
                    }}
                    aria-label="Copy profile link"
                    style={{ WebkitTapHighlightColor: 'transparent', outline: 'none' }}
                    className="fixed top-[max(14px,calc(10px+env(safe-area-inset-top,0px)))] right-4 z-[60] h-[42px] min-w-[42px] px-3.5 bg-black/45 backdrop-blur-md border border-white/15 rounded-full text-white sm:hover:bg-black/65 transition-colors flex items-center justify-center gap-2 cursor-pointer touch-manipulation select-none"
                >
                    {copiedLink ? (
                        <>
                            <Icons.Check className="w-4 h-4 text-emerald-400" />
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">{t('COPIED', 'Copied')}</span>
                        </>
                    ) : (
                        <>
                            <Icons.Link className="w-4 h-4 text-[#ff4522]" />
                            <span className="text-[11px] font-bold uppercase tracking-wider hidden sm:inline">{t('SHARE', 'Share')}</span>
                        </>
                    )}
                </button>

                {/* OPEN EDITORIAL HERO FOR LINKPROFILE (matches in-app profile, never covers wallpaper) */}
                <div className="w-full mt-1">
                    <PlayerCardHeader
                        profileUser={publicUser}
                        hasCover={Boolean(resolvedPublicCoverPic)}
                        avatarNode={
                            resolvedPublicProfilePic ? (
                                <img
                                    src={resolvedPublicProfilePic}
                                    className="w-full h-full object-cover"
                                    alt=""
                                    loading="eager"
                                    decoding="async"
                                />
                            ) : (
                                <div className="w-full h-full flex items-center justify-center bg-[#14171d] text-3xl font-bold uppercase text-white/60">
                                    {publicUser.username?.[0]}
                                </div>
                            )
                        }
                        descriptor={publicUser.profileDescriptor ? PROFILE_DESCRIPTOR_MAP[publicUser.profileDescriptor] : null}
                        descriptorIcon={publicUser.profileDescriptor && PROFILE_DESCRIPTOR_MAP[publicUser.profileDescriptor] ? PROFILE_DESCRIPTOR_MAP[publicUser.profileDescriptor].Icon : null}
                        affiliationNode={
                            publicFounderAffiliation ? (
                                <FounderAffiliationBadge
                                    username={publicFounderAffiliation}
                                    linkedUser={(user && (sanitizeAffiliation(user.username).toLowerCase() === sanitizeAffiliation(publicFounderAffiliation).toLowerCase() || sanitizeAffiliation(user.username).toLowerCase().replace(/\s+/g, '') === sanitizeAffiliation(publicFounderAffiliation).toLowerCase().replace(/\s+/g, ''))) ? user : null}
                                    size="lg"
                                    maxTextWidth="max-w-none"
                                    t={t}
                                    onClick={() => onNavigateProfile?.(publicFounderAffiliation)}
                                />
                            ) : null
                        }
                        streak={getActiveStreak(publicUser)}
                        accentColor="#ff2a00"
                        t={t}
                        onAvatarClick={resolvedPublicProfilePic ? () => setZoomImage(resolvedPublicProfilePic) : null}
                        bioNode={
                            publicUser.bio ? parseText(publicUser.bio, null, (mention) => onNavigateProfile?.(mention)) : null
                        }
                        stats={[
                            {
                                key: 'posts',
                                label: t('POSTS', 'Posts'),
                                value: (() => {
                                    const uid = safeId(publicUser);
                                    return (publicPosts || []).filter(p => isSameId(p.author, uid) && !p.isRepost).length;
                                })(),
                            },
                            {
                                key: 'reposts',
                                label: t('REPOSTS', 'Reposts'),
                                value: (() => {
                                    const uid = safeId(publicUser);
                                    return (publicPosts || []).filter(p =>
                                        (p.isRepost && isSameId(p.repostedBy, uid)) ||
                                        (Array.isArray(p.reposts) && p.reposts.some(id => isSameId(id, uid)) && !isSameId(p.author, uid))
                                    ).length;
                                })(),
                            },
                            {
                                key: 'followers',
                                label: t('FOLLOWERS') || 'Followers',
                                value: getUniqueCount(publicUser.followers),
                            },
                            {
                                key: 'following',
                                label: t('FOLLOWING'),
                                value: getUniqueCount(publicUser.following),
                            },
                        ]}
                    />
                </div>
 
                {/* PUBLISHED WEBSITES SHOWCASE */}
                {(() => {
                    let sites = [];
                    if (publicUser?.settings?.businessWebsites && Array.isArray(publicUser.settings.businessWebsites)) {
                        sites = publicUser.settings.businessWebsites.map((s, idx) => ({ ...s, originalIndex: idx }));
                    } else if (publicUser?.settings?.businessWebsite) {
                        sites = [{ ...publicUser.settings.businessWebsite, originalIndex: 0 }];
                    }
                    const visibleSites = sites.filter(s => !s.isDraft);
                    const externalUrl = publicUser?.website || publicUser?.settings?.website;
                    const hasExternalWebsite = !!externalUrl && typeof externalUrl === 'string' && externalUrl.trim() !== '';
                    const isHiddenBySetting = Boolean(publicUser?.settings?.hideOfficialWebsites);

                    if (!isOwner && isHiddenBySetting) return null;
                    if (visibleSites.length === 0 && !hasExternalWebsite) return null;

                    return (
                        <div className="w-full mt-6 space-y-3">
                            <div className="flex items-center gap-2 px-1">
                                <Icons.Globe className="w-4 h-4 text-[#ff3b14]" />
                                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--app-secondary,#71767b)]">
                                    {t('OFFICIAL_SPACES', 'Official Websites & Links')}
                                </span>
                                {isHiddenBySetting && (
                                    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-600/10 text-red-400 border border-red-600/30">
                                        {t('HIDDEN_FROM_PUBLIC', 'Hidden from public')}
                                    </span>
                                )}
                            </div>
                            <div className="flex flex-col gap-2.5">
                                {visibleSites.map((site, siteIdx) => {
                                    const siteUrl = `${window.location.origin}/?site=${encodeURIComponent(publicUser?.username || '')}&index=${site.originalIndex}`;
                                    const isFeatured = siteIdx === 0;
                                    return (
                                        <a
                                            key={site.originalIndex}
                                            href={siteUrl}
                                            style={{ WebkitTapHighlightColor: 'transparent' }}
                                            className={`cyber-link-card hype-link-row ${isFeatured ? 'hype-link-row--featured' : ''} group flex items-center justify-between gap-3.5 px-4 py-3.5 sm:py-4 select-none cursor-pointer`}
                                        >
                                            <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border transition-transform duration-200 group-hover:scale-105 ${isFeatured ? 'bg-red-600/[0.18] border-red-500/40 text-[#ff4522]' : 'bg-white/[0.06] border-white/[0.12] text-[var(--app-text)]/85'}`}>
                                                    <Icons.Globe className="w-5 h-5" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-2">
                                                        <h4 className="text-[15px] font-bold text-[var(--app-text)] group-hover:text-[#ff4522] transition-colors truncate leading-tight tracking-[-0.01em]" style={{ fontFamily: '"Space Grotesk", "Inter", sans-serif' }}>
                                                            {site.businessName || t('UNTITLED_SITE', 'Personal Website')}
                                                        </h4>
                                                        <span className="shrink-0 inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block shrink-0" />
                                                            {t('LIVE', 'Live')}
                                                        </span>
                                                    </div>
                                                    <p className="text-[12px] font-mono text-[var(--app-secondary)] truncate mt-0.5">
                                                        {site.slogan || `site/${publicUser?.username || ''}`}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-[var(--app-secondary)] group-hover:bg-white group-hover:text-black transition-all duration-150 shrink-0">
                                                <Icons.ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                                            </div>
                                        </a>
                                    );
                                })}

                                {hasExternalWebsite && (
                                    <a
                                        href={externalUrl.startsWith('http') ? externalUrl : `https://${externalUrl}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{ WebkitTapHighlightColor: 'transparent' }}
                                        className="cyber-link-card hype-link-row group flex items-center justify-between gap-3.5 px-4 py-3.5 sm:py-4 select-none cursor-pointer"
                                    >
                                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                            <div className="w-11 h-11 rounded-2xl border border-white/[0.12] bg-white/[0.06] flex items-center justify-center text-[#ff4522] shrink-0 transition-transform duration-200 group-hover:scale-105">
                                                <Icons.Link className="w-5 h-5" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <h4 className="text-[15px] font-bold text-[var(--app-text)] group-hover:text-[#ff4522] transition-colors truncate leading-tight tracking-[-0.01em]" style={{ fontFamily: '"Space Grotesk", "Inter", sans-serif' }}>
                                                    {t('OFFICIAL_LINK', 'Official Link')}
                                                </h4>
                                                <p className="text-[12px] font-mono text-[var(--app-secondary)] truncate mt-0.5">
                                                    {formatDisplayUrl(externalUrl)}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-[var(--app-secondary)] group-hover:bg-white group-hover:text-black transition-all duration-150 shrink-0">
                                            <Icons.ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                                        </div>
                                    </a>
                                )}
                            </div>
                        </div>
                    );
                })()}

                {/* MEMBERSHIP INVITATION BANNER — HYPE CREATOR DROP STYLE */}
                <div className="hype-membership-banner w-full mt-5 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3.5">
                    <div className="flex items-center gap-3.5 min-w-0 flex-1 w-full">
                        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#ff3b14]/25 to-red-900/20 border border-[#ff3b14]/35 flex items-center justify-center text-[#ff4e2a] shrink-0">
                            <Icons.Crown className="w-5 h-5" />
                        </div>
                        <div className="space-y-0.5 min-w-0 flex-1 text-left">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff5533]">
                                    {t('MEMBERSHIP', 'Membership')}
                                </span>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/[0.08] text-[var(--app-text)]/90 tabular-nums">
                                    49€ / {t('MONTH', 'month')}
                                </span>
                            </div>
                            <h3 className="text-[16px] sm:text-[17.5px] font-bold tracking-[-0.02em] text-[var(--app-text)] leading-snug" style={{ fontFamily: '"Space Grotesk", "Inter", sans-serif' }}>
                                {(() => {
                                    const raw = t('JOIN_ELITE', 'Unlock Platform Access');
                                    return raw === raw.toUpperCase() ? raw.charAt(0) + raw.slice(1).toLowerCase() : raw;
                                })()}
                            </h3>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            playCyberSFX('cyber_open');
                            window.location.href = '/?paywall=true';
                        }}
                        style={{ WebkitTapHighlightColor: 'transparent' }}
                        className="hype-pill-btn-primary w-full sm:w-auto px-5 py-2.5 rounded-full font-bold text-[13px] tracking-[-0.01em] flex items-center justify-center gap-2 cursor-pointer shrink-0 touch-manipulation select-none"
                    >
                        {t('UNLOCK_ACCESS', 'Unlock access')}
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                    </button>
                </div>

                {/* EDITORIAL UNDERLINE TABS FOR PUBLIC LINKPROFILE */}
                <div className="hype-tabs-bar flex items-stretch gap-0.5 w-full mt-7 mb-5 relative overflow-x-auto no-scrollbar">
                    {['ALL', 'POSTS', 'PHOTOS', 'VIDEO', 'REPOSTS'].map((tab) => {
                        const isActive = activeTab === tab;
                        const iconClass = `w-[16px] h-[16px] sm:w-[17px] sm:h-[17px] shrink-0 transition-colors duration-150 ${isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-secondary,#71767b)] group-hover:text-[var(--app-text,#ffffff)]'}`;
                        const renderIcon = () => {
                            if (tab === 'ALL') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={iconClass}><rect width="7" height="7" x="3" y="3" rx="1.5" /><rect width="7" height="7" x="14" y="3" rx="1.5" /><rect width="7" height="7" x="14" y="14" rx="1.5" /><rect width="7" height="7" x="3" y="14" rx="1.5" /></svg>;
                            if (tab === 'POSTS') return <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" className={iconClass}><path d="M 20 9 L 20 16 C 20 18.209 18.209 20 16 20 L 8 20 C 5.791 20 4 18.209 4 16 L 4 8 C 4 5.791 5.791 4 8 4 L 15 4" strokeWidth="1.7" /><line strokeLinecap="round" x1="10" y1="14" x2="18.5" y2="5.5" strokeWidth="2.1" /><line strokeLinecap="round" x1="20.5" y1="3.5" x2="21" y2="3" strokeWidth="2.1" /></svg>;
                            if (tab === 'PHOTOS') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={iconClass}><rect x="3" y="3" width="18" height="18" rx="3" ry="3" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg>;
                            if (tab === 'VIDEO') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`${iconClass} fill-current`}><polygon points="6 4 20 12 6 20 6 4" /></svg>;
                            if (tab === 'REPOSTS') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={iconClass}><path d="M21 2v6h-6" /><path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M3 22v-6h6" /><path d="M21 12a9 9 0 0 1-15 6.7L3 16" /></svg>;
                            return null;
                        };
                        const tabLabel = t('TAB_' + tab, tab);
                        const isLongTabLabel = tabLabel.length >= 10;
                        return (
                            <button
                                key={tab}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                onClick={() => {
                                    if (activeTab !== tab) {
                                        playCyberSFX('cyber_nav');
                                        setActiveTab(tab);
                                    }
                                }}
                                className={`hype-tab-item flex-1 min-w-0 py-2.5 px-1 flex flex-col items-center justify-center gap-1 select-none cursor-pointer group ${
                                    isActive ? 'text-[var(--app-text,#ffffff)]' : 'text-[var(--app-secondary,#71767b)] hover:text-[var(--app-text,#ffffff)]'
                                }`}
                            >
                                {renderIcon()}
                                <span
                                    className={`max-w-full truncate text-center leading-none whitespace-nowrap ${
                                        isLongTabLabel ? 'text-[9px] tracking-[0.01em]' : 'text-[10px] tracking-[0.03em]'
                                    } ${isActive ? 'font-bold' : 'font-medium'}`}
                                >
                                    {tabLabel}
                                </span>
                                {isActive && <span className="hype-tab-indicator" />}
                            </button>
                        );
                    })}
                </div>

                {/* Posts with same style as regular profile */}
                <div className="w-full space-y-6 pb-20">
                    {loadingPosts || !postsReady ? (
                        <div className="border border-dashed border-[var(--app-border)] rounded-2xl bg-[var(--app-hover)]">
                            <PlatformLoadingPanel label={t('LOADING_ARCHIVES', 'LOADING ARCHIVES...')} compact />
                        </div>
                    ) : (() => {
                        const uid = safeId(publicUser);
                        const displayPosts = publicPosts.filter(p => {
                            if (p.isStory === true || String(p.isStory) === 'true') return false;
                            const isUsersPost = isSameId(p.author, uid) || (p.isRepost && isSameId(p.repostedBy, uid));
                            if (!isUsersPost) return false;
                            const isVideo = isYouTubeUrl(p.videoUrl)
                                || (typeof p.videoUrl === 'string' && p.videoUrl.trim().length > 0)
                                || (typeof p.image === 'string' && /\.(mp4|mov|webm|avi|m4v)(\?.*)?$/i.test(p.image));
                            const hasPhoto = Boolean(p.image && !/\.(mp4|mov|webm|avi|m4v)(\?.*)?$/i.test(p.image));
                            const hasMedia = Boolean(p.image || p.videoUrl || p.audioUrl);
                            const isRepost = Boolean(
                                (p.isRepost && isSameId(p.repostedBy, uid)) ||
                                (Array.isArray(p.reposts) && p.reposts.some(id => isSameId(id, uid)) && !isSameId(p.author, uid))
                            );
                            if (activeTab === 'VIDEO') return isVideo;
                            if (activeTab === 'PHOTOS') return hasPhoto;
                            if (activeTab === 'POSTS') return !hasMedia;
                            if (activeTab === 'REPOSTS') return isRepost;
                            return true;
                        });
                        return displayPosts.length === 0 ? (
                            <div className="p-12 text-center text-xs text-[var(--app-secondary)] font-bold uppercase tracking-widest border border-dashed border-[var(--app-border)] rounded-2xl bg-[var(--app-hover)]">
                                {t('NO_ARCHIVES_DISPATCHED_YET', 'NO ARCHIVES DISPATCHED YET')}
                            </div>
                        ) : (
                            <div className="flex flex-col w-full">
                                {displayPosts.map(p => (
                                    <PostCard 
                                        key={p._id} 
                                        post={p} 
                                        user={null} 
                                        allUsers={[]}
                                        forcePause={false} 
                                        onHashtagClick={() => {}} 
                                        onLike={() => {}} 
                                        onDislike={() => {}} 
                                        onRepost={() => {}} 
                                        onComment={() => {}} 
                                        onDelete={() => {}} 
                                        onViewProfile={(author) => {
                                            if (author?.username) {
                                                onNavigateProfile?.(author.username);
                                            }
                                        }} 
                                        onOpenDetail={() => {}} 
                                        onOpenChat={() => {}} 
                                        onEditComment={() => {}} 
                                        onDeleteComment={() => {}} 
                                        onEditPost={() => {}} 
                                        onShare={() => {}} 
                                        onMediaClick={(post) => {
                                            const mediaUrl = resolveMediaUrl(post.image || post.thumbnailUrl || post.videoUrl, null, false, false);
                                            if (mediaUrl) setZoomImage(mediaUrl);
                                        }}
                                        isReadOnly={true}
                                    />
                                ))}
                            </div>
                        );
                    })()}
                </div>
            </div>

            {/* FULL SCREEN 4K UPSCALED IMAGE ZOOM MODAL */}
            <ImageLightbox src={zoomImage} onClose={() => setZoomImage(null)} alt="Profile media" />
        </div>
    );
};


const StreakLeaderboardModal = ({ users, onClose, currentUser }) => {
    const { t } = useLanguage();
    const sortedUsers = [...(users || [])]
        .filter(u => !u.isPrivate && getActiveStreak(u) > 0)
        .sort((a, b) => getActiveStreak(b) - getActiveStreak(a))
        .slice(0, 50);

    return (
        <div className="fixed inset-0 z-[6000] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#0f0f13] border border-white/10 rounded-3xl w-full max-w-md overflow-hidden flex flex-col max-h-[85vh] shadow-2xl">
                <div className="p-5 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-orange-500 to-red-600 flex items-center justify-center ">
                            <Icons.Trophy className="w-6 h-6 text-white" />
                        </div>
                        <div>
                            <h2 className="font-black text-white text-lg uppercase tracking-widest">Top Streaks</h2>
                            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Global Rank List</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-white/50 hover:bg-white/10 hover:text-white transition-all">
                        <Icons.X className="w-5 h-5" />
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-2 custom-scrollbar relative">
                    {sortedUsers.length === 0 ? (
                        <div className="text-center text-gray-500 py-12 text-sm font-bold uppercase tracking-wider">No active streaks found.</div>
                    ) : sortedUsers.map((u, i) => (
                        <div key={u._id} className={`flex items-center gap-3 p-3 rounded-2xl border transition-all ${u._id === currentUser?._id ? 'bg-orange-500/10 border-orange-500/30 scale-[1.02]' : 'bg-black/40 border-white/5 hover:bg-white/[0.02]'}`}>
                            <div className="w-8 font-black text-gray-500 text-center text-xs tracking-widest">#{i + 1}</div>
                            <img src={u.profilePic || 'https://via.placeholder.com/150'} alt={u.username} className="w-12 h-12 rounded-full object-cover border border-white/10" />
                            <div className="flex-1 min-w-0 flex items-center gap-2">
                                <div className="font-bold text-white text-base truncate">{u.username}</div>

                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 bg-orange-500/10 border border-orange-500/20 px-3 py-1.5 rounded-full">
                                <span className="text-orange-500 text-sm leading-none"><Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /></span>
                                <span className="font-black text-orange-400 leading-none">{getActiveStreak(u)}</span>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

const safeSetItem = (key, value) => { try { localStorage.setItem(key, value); } catch(e) { console.warn('safeSetItem caught error for ' + key); } };

const formatPlayerTeam = (team, sport, t) => {
    if (!team) return sport || '';
    if (team.startsWith('_Retired')) return t('RETIRED_PLAYER', 'Retired Player');
    if (team.startsWith('_Deceased')) return t('DECEASED_PLAYER', 'Deceased Player');
    if (team.startsWith('_Free Agent')) return t('FREE_AGENT', 'Free Agent');
    if (sport && (sport.toLowerCase().includes('motorsport') || sport.toLowerCase().includes('formula'))) return team + ' (Formula 1)';
    return team;
};

const App = () => {
    const [isBubbleSpaceOpen, setIsBubbleSpaceOpen] = useState(false);
    const searchParams = new URLSearchParams(window.location.search);
    const urlLang = searchParams.get('lang');
    const urlTheme = searchParams.get('theme');
    
    // Global touch SFX is installed once in main.jsx via installGlobalTouchSound() (prevents double-tap listeners)

    // Lock screen orientation to portrait
    useEffect(() => {
        const lockOrientation = async () => {
            try {
                if (screen.orientation && screen.orientation.lock) {
                    await screen.orientation.lock('portrait');
                }
            } catch (e) {
                // Ignore errors if orientation lock not supported
            }
        };
        lockOrientation();
    }, []);
    
    useEffect(() => {
        if (urlTheme) {
            localStorage.setItem('themeColor', urlTheme);
            applyTheme(urlTheme);
        }
    }, [urlTheme]);

    // Parse pathname for clean URLs (e.g. /@username or /@username/site/1)
    let initialPathProfile = null;
    let initialPathSite = null;
    let initialPathIndex = 0;
    
    if (typeof window !== 'undefined') {
        const path = window.location.pathname;
        if (path.startsWith('/@')) {
            const parts = path.substring(2).split('/');
            if (parts[0]) {
                if (parts[1] === 'site') {
                    initialPathSite = parts[0];
                    initialPathIndex = parts[2] ? parseInt(parts[2]) : 0;
                } else {
                    initialPathProfile = parts[0];
                }
            }
        }
    }

    const [publicProfileUsername, setPublicProfileUsername] = useState(searchParams.get('profile') || initialPathProfile);
    const [publicUser, setPublicUser] = useState(null);
    const [publicPosts, setPublicPosts] = useState([]);
    const [publicUserLoading, setPublicUserLoading] = useState(true);
    const [publicUserError, setPublicUserError] = useState(null);
    const [publicProfileRetryTick, setPublicProfileRetryTick] = useState(0);
    const [publicPostsLoading, setPublicPostsLoading] = useState(false);
    const [publicPostsReady, setPublicPostsReady] = useState(false);
    const [viewPostId, setViewPostId] = useState(searchParams.get('postId'));
    
    // Public Website Viewer state
    const [publicSiteUsername, setPublicSiteUsername] = useState(searchParams.get('site') || initialPathSite);
    const [publicSiteIndex, setPublicSiteIndex] = useState(searchParams.get('index') || initialPathIndex);

    const syncUrlState = useCallback(() => {
        const params = new URLSearchParams(window.location.search);
        let pProfile = params.get('profile');
        let pSite = params.get('site');
        let pIndex = params.get('index') || 0;
        
        const path = window.location.pathname;
        if (path.startsWith('/@')) {
            const parts = path.substring(2).split('/');
            if (parts[0]) {
                if (parts[1] === 'site') {
                    pSite = parts[0];
                    pIndex = parts[2] ? parseInt(parts[2]) : 0;
                } else {
                    pProfile = parts[0];
                }
            }
        }
        
        setPublicProfileUsername(prev => {
            if (prev !== pProfile && pProfile) {
                setPublicUserLoading(true);
            }
            return pProfile;
        });
        setViewPostId(params.get('postId'));
        setPublicSiteUsername(pSite);
        setPublicSiteIndex(pIndex);
    }, []);

    const navigatePublicProfile = useCallback((username) => {
        const params = new URLSearchParams(window.location.search);
        params.delete('postId');
        params.delete('profile'); // Remove profile from search since we will use path
        params.delete('site');
        params.delete('index');
        const savedLang = params.get('lang') || localStorage.getItem('language') || 'en';
        const savedTheme = params.get('theme') || localStorage.getItem('themeColor') || '#e80000';
        params.set('lang', savedLang);
        params.set('theme', savedTheme);
        const searchString = params.toString();
        const nextUrl = `/@${username}${searchString ? `?${searchString}` : ''}`;
        window.history.pushState({}, '', nextUrl);
        syncUrlState();
    }, [syncUrlState]);

    const openPublicPost = useCallback((postId) => {
        const params = new URLSearchParams(window.location.search);
        const savedLang = params.get('lang') || localStorage.getItem('language') || 'en';
        const savedTheme = params.get('theme') || localStorage.getItem('themeColor') || '#e80000';
        params.set('postId', postId);
        params.set('lang', savedLang);
        params.set('theme', savedTheme);
        const nextUrl = `/?${params.toString()}`;
        window.history.pushState({}, '', nextUrl);
        syncUrlState();
    }, [syncUrlState]);

    useEffect(() => {
        const handlePopState = () => syncUrlState();
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [syncUrlState]);

    useEffect(() => {
        const targetUsername = publicProfileUsername || publicSiteUsername;
        if (!targetUsername) return;

        let isActive = true;
        let decoded = '';
        try { decoded = decodeURIComponent(String(targetUsername || '').replace(/\+/g, ' ')); } catch(e) { decoded = String(targetUsername || '').replace(/\+/g, ' '); }
        const normalizedUsername = decoded.trim().replace(/^@+/, '');

        const loadPublicProfile = async () => {
            const cachedProfile = publicSiteUsername ? null : readPublicProfileCache(normalizedUsername);
            let latestUser = cachedProfile?.user || null;
            let latestPosts = Array.isArray(cachedProfile?.posts) ? cachedProfile.posts : [];
            const syncCachedProfile = () => {
                if (!latestUser && !latestPosts.length) return;
                writePublicProfileCache(normalizedUsername, {
                    user: latestUser,
                    posts: latestPosts,
                });
            };
            setPublicUserLoading(true);
            setPublicUserError(null);
            setPublicPostsLoading(true);
            setPublicPostsReady(false);

            if (latestUser) setPublicUser(latestUser);
            else setPublicUser(null);

            if (latestPosts.length) {
                setPublicPosts(latestPosts);
                setPublicPostsReady(true);
            } else {
                setPublicPosts([]);
            }

            // Warm Render immediately before hammering parallel endpoints
            wakeBackend({ force: true }).catch(() => {});

            const loadUser = async () => {
                const maxAttempts = 6;
                let lastError = null;
                let isRealNotFound = false;

                for (let attempt = 0; attempt < maxAttempts && isActive; attempt += 1) {
                    try {
                        const res = await axios.get(`/users/username/${encodeURIComponent(normalizedUsername)}?t=${Date.now()}`, {
                            timeout: 35000,
                            _disableAutoRetry: true,
                        });
                        latestUser = res?.data || null;
                        if (!isActive) return;
                        setPublicUser(latestUser);
                        setPublicUserError(null);
                        syncCachedProfile();
                        break;
                    } catch (error) {
                        lastError = error;
                        const status = error?.response?.status;
                        if (status === 404) {
                            isRealNotFound = true;
                            break;
                        }
                        // Transient Render cold-start / network / 502 / 503 / 504: wake & keep retrying!
                        wakeBackend({ force: true }).catch(() => {});
                        if (attempt < maxAttempts - 1 && isActive) {
                            const waitMs = Math.min(2000 + attempt * 1500, 7000);
                            await new Promise(r => setTimeout(r, waitMs));
                        }
                    }
                }

                if (isActive && !latestUser && lastError) {
                    console.error("Failed to load public profile:", lastError);
                    setPublicUser(null);
                    setPublicUserError(isRealNotFound ? 'not_found' : 'server_waking');
                }

                if (isActive) setPublicUserLoading(false);
            };

            const loadPosts = async () => {
                for (let attempt = 0; attempt < 5 && isActive; attempt += 1) {
                    try {
                        const res = await axios.get(`/users/public/posts/${encodeURIComponent(normalizedUsername)}?t=${Date.now()}`, {
                            timeout: 35000,
                            _disableAutoRetry: true,
                        });
                        if (!isActive) return;
                        const nextPosts = Array.isArray(res?.data)
                            ? res.data.filter(p => p.isStory !== true && String(p.isStory) !== 'true')
                            : [];
                        latestPosts = nextPosts;
                        setPublicPosts(nextPosts);
                        syncCachedProfile();
                        break;
                    } catch (error) {
                        const status = error?.response?.status;
                        if (status === 403 || status === 404) {
                            if (isActive && !latestPosts.length) setPublicPosts([]);
                            break;
                        }
                        if (attempt < 4 && isActive) {
                            await new Promise(r => setTimeout(r, Math.min(2000 + attempt * 1500, 6500)));
                        } else if (isActive) {
                            console.error("Failed to load public posts:", error);
                            if (!latestPosts.length) setPublicPosts([]);
                        }
                    }
                }

                if (isActive) {
                    setPublicPostsLoading(false);
                    setPublicPostsReady(true);
                }
            };

            await Promise.allSettled([loadUser(), loadPosts()]);
        };

        loadPublicProfile();

        return () => {
            isActive = false;
        };
    }, [publicProfileUsername, publicSiteUsername, publicProfileRetryTick]);

    const isPublicExperience = Boolean(publicProfileUsername || viewPostId || publicSiteUsername);
    const [user, setUser] = useState(null);
    const [isRestoringSession, setIsRestoringSession] = useState(true);
    const [savedAccounts, setSavedAccounts] = useState(() => {
        try {
            const raw = localStorage.getItem('savedAccounts');
            if (!raw) return [];
            let parsed = JSON.parse(raw);
            // Sanitize existing bloated accounts
            let changed = false;
            parsed = parsed.map(acc => {
                if (acc.user && Object.keys(acc.user).length > 10) {
                    changed = true;
                    return {
                        token: acc.token,
                        user: {
                            _id: acc.user._id,
                            username: acc.user.username,
                            profilePic: acc.user.profilePic,
                            isPrivate: acc.user.isPrivate
                        }
                    };
                }
                return acc;
            });
            if (changed) {
                localStorage.setItem('savedAccounts', JSON.stringify(parsed));
            }
            return parsed;
        } catch { return []; }
    });
    
    const [batterySaver, setBatterySaver] = useState(() => localStorage.getItem('batterySaver') !== 'false');
    const [imgKey, setImgKey] = useState(Date.now());
    const { t, i18n, lang } = useTranslation();

    // Conditionally mount desktop rails so ZERO hidden display:none SVGs remain in mobile/F12 responsive mode
    const [desktopMode, setDesktopMode] = useState(() => ({
        lg: typeof window !== 'undefined' ? window.innerWidth >= 1024 : false,
        xl: typeof window !== 'undefined' ? window.innerWidth >= 1280 : false,
    }));
    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return undefined;
        const mqLg = window.matchMedia('(min-width: 1024px)');
        const mqXl = window.matchMedia('(min-width: 1280px)');
        const sync = () => setDesktopMode({ lg: mqLg.matches, xl: mqXl.matches });
        sync();
        mqLg.addEventListener?.('change', sync);
        mqXl.addEventListener?.('change', sync);
        window.addEventListener('resize', sync, { passive: true });
        return () => {
            mqLg.removeEventListener?.('change', sync);
            mqXl.removeEventListener?.('change', sync);
            window.removeEventListener('resize', sync);
        };
    }, []);

    useEffect(() => {
        let title = 'Legacy';
        if (publicProfileUsername) {
            title = `${publicUser?.username || String(publicProfileUsername).replace(/^@+/, '')} | Legacy`;
        } else if (publicSiteUsername) {
            title = `${publicUser?.settings?.businessWebsites?.[publicSiteIndex]?.businessName || 'Business Website'} | Legacy`;
        } else if (viewPostId) {
            title = `Post | Legacy`;
        }
        document.title = title;
    }, [publicProfileUsername, publicSiteUsername, publicSiteIndex, publicUser?.username, publicUser?.settings, viewPostId]);

    useEffect(() => {
        if (typeof window !== 'undefined' && window.screen && window.screen.orientation && window.screen.orientation.lock) {
            try {
                window.screen.orientation.lock("portrait").catch(e => {
                    console.log("Screen orientation lock not fully supported", e);
                });
            } catch (e) {
                console.log("Screen orientation lock failed", e);
            }
        }
    }, []);

    const [uploadProgress, setUploadProgress] = useState(0);
    const [toasts, setToasts] = useState([]);
    const addToast = (text, type = 'info') => {
        const id = Date.now();
        setToasts(prev => [...prev, { id, text, type }]);
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3000);
    };

    const [showPassword, setShowPassword] = useState(false);
    const [authLoading, setAuthLoading] = useState(false);
    const [authError, setAuthError] = useState('');
    const [formData, setFormData] = useState({ email: '', password: '', username: '' });

    const handleAuthInputChange = (e) => {
        setAuthError(''); // Clear error on typing
        const { id, value } = e.target;
        const key = id.replace('l-', '').replace('r-', '').replace('f-', '');
        setFormData(prev => ({ ...prev, [key]: value }));
    };

    const handleAuthModeChange = (mode) => {
        playCyberSFX('cyber_nav');
        setAuthError('');
        setAuthMode(mode);
    };

    const commitAuthenticatedUser = useCallback((userData) => {
        playCyberSFX('cyber_success');
        try {
            localStorage.setItem('user', JSON.stringify(userData));
            const userLang = normalizeAppLanguageCode(userData.settings?.language);
            if (userLang) {
                applyAppLanguage(userLang, { persist: true, markManual: false });
            }
            localStorage.setItem('themeColor', userData.settings?.theme || '#ffd700');
        } catch (e) {
            if (e.name === 'QuotaExceededError' || e.message?.toLowerCase()?.includes('quota')) {
                console.warn("Storage full! Clearing cache keys to recover...");
                try {
                    clearLargeCaches();
                    localStorage.setItem('user', JSON.stringify(userData));
                } catch(err) {}
            }
        }
        startTransition(() => setUser(userData));
        setSavedAccounts(prev => {
              let currentToken = null;
              try { currentToken = getSafeToken(); } catch(e) {}
              if (!currentToken) return prev;
              let newList = Array.isArray(prev) ? [...prev] : [];
            const existingIdx = newList.findIndex(a => a.user?._id === userData._id);
            const accObj = { 
                token: currentToken, 
                user: { 
                    _id: userData._id, 
                    username: userData.username, 
                    profilePic: userData.profilePic,
                    isPrivate: userData.isPrivate 
                } 
            };
            if (existingIdx >= 0) newList[existingIdx] = accObj;
            else newList.push(accObj);
            try {
                localStorage.setItem('savedAccounts', JSON.stringify(newList));
            } catch (e) {
                console.error("Failed to save accounts array due to quota.", e);
                localStorage.removeItem('savedAccounts');
                return [];
            }
            return newList;
        });
    }, []);

    const googleLogin = useGoogleLogin({
        flow: 'implicit',
        onSuccess: async (tokenResponse) => {
            setAuthLoading(true);
            try {
                // Fetch user info from Google using access token
                const userInfo = await axios.get('https://www.googleapis.com/oauth2/v3/userinfo', {
                    headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
                });
                
                // Send real Google info to backend
                const res = await axios.post('/auth/google', {
                    email: userInfo.data.email,
                    name: userInfo.data.name,
                    picture: userInfo.data.picture
                });
                try {
        setSafeToken(res.data.token);
    } catch(e) {
        if (e.name === 'QuotaExceededError' || e.message?.toLowerCase()?.includes('quota')) {
              try {
                  clearLargeCaches();
                  setSafeToken(res.data.token);
              } catch(err) {}
          }
    }
                commitAuthenticatedUser(res.data.user);
                addToast("Connected via Secure Google Protocol!", "success");
            } catch (err) {
                console.error("Google Auth Failed", err);
                alert("Google Authentication Failed.");
            } finally {
                setAuthLoading(false);
            }
        },
        onError: errorResponse => {
            console.error("Google Sign In Error:", errorResponse);
            addToast("Google Sign-In Cancelled", "error");
        },
        prompt: 'select_account' // Forces the account selection screen
    });

    const handleGoogleSignIn = () => {
        googleLogin();
    };
    
    const switchAccount = async (acc) => {
        if (!acc || !acc.token || !acc.user) return;
        setSafeToken(acc.token);
        
        try {
            // Fetch full user data to avoid loading missing data on boot
            const res = await axios.get(`/users/find/${acc.user._id}`, { headers: { Authorization: `Bearer ${acc.token}` } });
            localStorage.setItem('user', JSON.stringify(res.data || acc.user));
        } catch(e) {
            localStorage.setItem('user', JSON.stringify(acc.user));
        }
        
        window.location.reload();
    };
    
    const removeSavedAccount = (accId) => {
        setSavedAccounts(prev => {
            const newList = prev.filter(a => a.user._id !== accId);
              safeSetItem('savedAccounts', JSON.stringify(newList));
            return newList;
        });
    };

    const [posts, setPosts] = useState([]);
    const [deletingPostIds, setDeletingPostIds] = useState(new Set());
    const [lastDeletedPostId, setLastDeletedPostId] = useState(null);
    const [users, setUsers] = useState([]);
    const [isLoadingFeed, setIsLoadingFeed] = useState(false);
    const [activeTab, setActiveTab] = useState('home');
    const [selectedCartel, setSelectedCartel] = useState(null);
    const [showMissionsScrollTop, setShowMissionsScrollTop] = useState(false);
    const [feedSortOrder, setFeedSortOrder] = useState('newest');
    const [isFeedSortMenuOpen, setIsFeedSortMenuOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isChatOpen, setIsChatOpen] = useState(false);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [createCartelId, setCreateCartelId] = useState(null);
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [createModeStory, setCreateModeStory] = useState(false);
    const [postToEdit, setPostToEdit] = useState(null);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isWebsiteBuilderOpen, setIsWebsiteBuilderOpen] = useState(false);
    const [selectedWebsiteTemplate, setSelectedWebsiteTemplate] = useState(null);
    const [isSubscriptionOpen, setIsSubscriptionOpen] = useState(false);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [isTermsOpen, setIsTermsOpen] = useState(false);
    const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
    const [profileUser, setProfileUser] = useState(null);
    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const [profileNavStack, setProfileNavStack] = useState([]); // nested profile history so Back returns to the linked profile
    const [alerts, setAlerts] = useState([]);
    const [selectedNotifs, setSelectedNotifs] = useState([]);
    const [selectedPost, setSelectedPost] = useState(null); // For Zoom View
    const [commentsPostId, setCommentsPostId] = useState(null); // Dedicated comments window (per post)
    const [lightboxPost, setLightboxPost] = useState(null); // For Fullscreen Twitter Media Lightbox
    const [loadingActions, setLoadingActions] = useState({}); // per-post loading state for optimistic UI
    const [followLoading, setFollowLoading] = useState({}); // per-user follow loading state
    const [authMode, setAuthMode] = useState(() => {
        if (typeof window !== 'undefined') {
            const path = window.location.pathname;
            const params = new URLSearchParams(window.location.search);
            const token = params.get('token');
            const sessionId = params.get('session_id'); // From Stripe Redirect
            
            if (path === '/reset-password' && token) return 'reset';
            if (sessionId) return 'register'; // Auto-open Register if coming from Stripe
        }
        return 'login';
    });
    const [showPaywall, setShowPaywall] = useState(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            return params.get('paywall') === 'true';
        }
        return false;
    });
    const [showIosInstallModal, setShowIosInstallModal] = useState(false);
    const [chatTarget, setChatTarget] = useState(null);
    const registerFileRef = useRef(null);
    const [registerPreview, setRegisterPreview] = useState(null);
    const [expandedDates, setExpandedDates] = useState({});
        const mainScrollRef = useRef(null);
    const selectedPostRef = useRef(selectedPost);
    const postsRef = useRef(posts);
    const usersRef = useRef(users);
    const onlineUsersRef = useRef(new Set());
    
    // Empire Capital
    const [walletBalances, setWalletBalances] = useState({
        BTC: 0,
        ETH: 0,
        USDT: 10000,
        SOL: 0,
        XRP: 0
    });
    const [cryptoPrices, setCryptoPrices] = useState({
        BTC: 68000,
        ETH: 3500,
        SOL: 140,
        XRP: 0.55,
        USDT: 1
    });
    const [selectedCrypto, setSelectedCrypto] = useState('BTC');
    const [tradeType, setTradeType] = useState('buy');
    const [tradeAmount, setTradeAmount] = useState('');
    const [is18PlusVerified, setIs18PlusVerified] = useState(false);
    const [showAgeModal, setShowAgeModal] = useState(false);

    // Rich Hashtags Hub, Follow & Feed Filter State
    const [activeHashtag, setActiveHashtag] = useState(null);
    const [selectedFeedHashtag, setSelectedFeedHashtag] = useState(null);
    const [createInitialDesc, setCreateInitialDesc] = useState('');
    const [followedHashtags, setFollowedHashtags] = useState(() => {
        try {
            const raw = localStorage.getItem('legacy_followed_hashtags');
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed.map((t) => String(t).toLowerCase()) : [];
        } catch {
            return [];
        }
    });
    const [hashtagFollowCounts, setHashtagFollowCounts] = useState({});
    const followedHashtagsRef = useRef(followedHashtags);
    const followReqSeqRef = useRef({});
    useEffect(() => { followedHashtagsRef.current = followedHashtags; }, [followedHashtags]);

    const handleToggleFollowHashtag = useCallback((rawTag) => {
        if (!rawTag) return;
        const normalized = (String(rawTag).startsWith('#') ? String(rawTag) : `#${rawTag}`).toLowerCase();
        // Resolve the toggle synchronously from the latest ref so rapid follow/unfollow
        // taps always produce a consistent state + count (no stale-read races).
        const prevList = followedHashtagsRef.current || [];
        const wasFollowed = prevList.includes(normalized);
        const nowFollowing = !wasFollowed;
        const nextList = wasFollowed
            ? prevList.filter((item) => item !== normalized)
            : [...prevList, normalized];

        followedHashtagsRef.current = nextList;
        setFollowedHashtags(nextList);
        try {
            localStorage.setItem('legacy_followed_hashtags', JSON.stringify(nextList));
        } catch {
            // ignore storage quota
        }

        // Live, immediate follower count update (optimistic) — derived from the same toggle
        setHashtagFollowCounts((prev) => {
            const current = Number(prev[normalized] || 0);
            return { ...prev, [normalized]: nowFollowing ? current + 1 : Math.max(0, current - 1) };
        });
        if (getSafeToken()) {
            const seq = (followReqSeqRef.current[normalized] || 0) + 1;
            followReqSeqRef.current[normalized] = seq;
            axios.post('/users/hashtags/follow', { tag: normalized })
                .then((res) => {
                    // Ignore a stale response if a newer toggle for this tag superseded it
                    if (followReqSeqRef.current[normalized] !== seq) return;
                    const serverCount = res.data?.count;
                    if (typeof serverCount === 'number') {
                        setHashtagFollowCounts((prev) => ({ ...prev, [normalized]: serverCount }));
                    }
                })
                .catch(() => { });
        }
    }, []);

    // Global hashtag follower counts (real server-side aggregate, not just this device)
    useEffect(() => {
        if (!user) return;
        let cancelled = false;
        const localFollows = Array.isArray(followedHashtags) ? followedHashtags : [];
        const loadCounts = () => axios.get(`/users/hashtags/follow-counts?t=${Date.now()}`)
            .then((res) => {
                if (!cancelled && res.data && typeof res.data === 'object') {
                    setHashtagFollowCounts(res.data);
                }
            })
            .catch(() => { });
        if (localFollows.length && getSafeToken()) {
            // Push any follows made before server persistence existed, then refresh counts
            axios.post('/users/hashtags/sync', { tags: localFollows })
                .catch(() => { })
                .then(loadCounts);
        } else {
            loadCounts();
        }
        return () => { cancelled = true; };
    }, [user?._id]);

    const scrollToTop = () => {
        if (mainScrollRef.current) {
            mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });

        }
    };

    // Keep refs correctly updated
    useEffect(() => { selectedPostRef.current = selectedPost; }, [selectedPost]);
    useEffect(() => { postsRef.current = posts; }, [posts]);
    useEffect(() => { usersRef.current = users; }, [users]);

    // Global mobile viewport drift protection: prevent window.scrollY drift on mobile
    useEffect(() => {
        const preventWindowDrift = () => {
            if (window.scrollY !== 0 || document.documentElement.scrollTop !== 0 || document.body.scrollTop !== 0) {
                window.scrollTo(0, 0);
                document.documentElement.scrollTop = 0;
                document.body.scrollTop = 0;
            }
        };

        let t1 = null;
        let t2 = null;
        const handleFocusOutDrift = () => {
            if (t1) clearTimeout(t1);
            if (t2) clearTimeout(t2);
            t1 = setTimeout(preventWindowDrift, 50);
            t2 = setTimeout(preventWindowDrift, 200);
        };

        window.addEventListener('scroll', preventWindowDrift, { passive: true });
        window.addEventListener('focusout', handleFocusOutDrift);
        window.addEventListener('orientationchange', preventWindowDrift, { passive: true });

        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', preventWindowDrift);
            window.visualViewport.addEventListener('scroll', preventWindowDrift);
        }

        return () => {
            if (t1) clearTimeout(t1);
            if (t2) clearTimeout(t2);
            window.removeEventListener('scroll', preventWindowDrift);
            window.removeEventListener('focusout', handleFocusOutDrift);
            window.removeEventListener('orientationchange', preventWindowDrift);
            if (window.visualViewport) {
                window.visualViewport.removeEventListener('resize', preventWindowDrift);
                window.visualViewport.removeEventListener('scroll', preventWindowDrift);
            }
        };
    }, []);

    // Track online users to show a toast when someone comes online
    useEffect(() => {
        if (!user) return;
        const currentOnline = new Set();
        users.forEach(u => {
            if (isUserOnline(u, user) && !isSameId(u._id, user._id)) {
                currentOnline.add(String(u._id));
            }
        });

        // Only Founder should receive online notifications
        if (user.role !== 'Founder') {
            onlineUsersRef.current = currentOnline;
            return;
        }

        // Don't show alert on initial load (when previous size was 0)
        if (onlineUsersRef.current.size > 0) {
            currentOnline.forEach(id => {
                if (!onlineUsersRef.current.has(id)) {
                    const comingOnlineUser = users.find(u => String(u._id) === id);
                    if (comingOnlineUser) {
                        const msg = t('USER_IS_ONLINE', { user: comingOnlineUser.username, defaultValue: `${comingOnlineUser.username} is now online` });
                        
                        // Add as a local in-app notification instead of a pop-out toast
                        const newNotif = {
                            _id: `local_online_${Date.now()}_${id}`,
                            type: 'system',
                            text: msg,
                            createdAt: new Date().toISOString(),
                            read: false
                        };
                        
                        setUser(prev => {
                            if (!prev) return prev;
                            // Prevent spamming the exact same notification within 1 minute
                            if (prev.notifications?.some(n => n.text === msg && new Date(n.createdAt).getTime() > Date.now() - 60000)) {
                                return prev;
                            }
                            return { ...prev, notifications: [newNotif, ...(prev.notifications || [])] };
                        });
                    }
                }
            });
        }
        onlineUsersRef.current = currentOnline;
    }, [users, user, addToast]);
    const isProcessingRequest = useRef(false);

    // SCROLL TO TOP ON LOGIN / TAB CHANGE
    useEffect(() => {
        if (mainScrollRef.current) {
            // Force reset of scroll position with a slight delay to allow rendering to complete
            setTimeout(() => {
                if (mainScrollRef.current) {
                    mainScrollRef.current.scrollTo(0, 0);
                    mainScrollRef.current.scrollTop = 0;
                }
            }, 50);
        }
    }, [user?._id, activeTab]);

    useEffect(() => {
        if (!user && mainScrollRef.current) {
            mainScrollRef.current.scrollTo({ top: 0, behavior: 'auto' });
        }
    }, [authMode, user]);

    const toggleDate = (dateKey) => {
        setExpandedDates(prev => ({ ...prev, [dateKey]: !prev[dateKey] }));

    };

    const updateUserState = (newData) => {
        if (!newData) {
            setUser(null);
            localStorage.removeItem('user');
            removeSafeToken();
            return;
        }
        setUser(prev => {
            let current = prev;
            if (!current) {
                try { current = JSON.parse(localStorage.getItem('user') || '{ }'); } catch(e) { current = {}; }
            }
            // Cache-break the new image if it's identical base path
            let nextPic = newData.profilePic !== undefined ? newData.profilePic : current.profilePic;
            
            // If the backend explicitly returned a new URL that is identical to the old one, it might be a refresh.
            // But doing this on EVERY update breaks the image. We should only do this if it's a blob->url transition,
            // or we'll rely on the upload function to append the timestamp initially.
            
            const merged = { ...current, ...newData, profilePic: nextPic };
            const storageMerged = { ...merged };
            if (storageMerged.profilePic && storageMerged.profilePic.startsWith('blob:')) {
                storageMerged.profilePic = current.profilePic && !current.profilePic.startsWith('blob:') ? current.profilePic : "";
            }
            safeSetItem('user', JSON.stringify(storageMerged));
            return merged;
        });
    };

    const handleUpdateUser = (updatedUser) => {
        if (!updatedUser) return;

        // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> SAFETY: Only proceed if updatedUser has _id
        if (!updatedUser._id) return;
        
        const uid = safeId(updatedUser);
        if (!uid) return;

        // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> EXTRA PROTECTION: If payload is missing username (e.g. partial response), do not merge it as it would overwrite name with undefined!
        if (!updatedUser.username) {
            console.warn("⚠️ [SAFETY] Received user update without a username, fetching full user to prevent corruption:", uid);
            fetchUsers(uid);
            return;
        }


        // Update users list - ONLY with full real users
        setUsers(prev => {
            const list = prev || [];
            const exists = list.some(u => safeId(u) === uid);
            const mergeUser = (base, incoming) => ({
                ...base,
                ...incoming,
                settings: {
                    ...(base?.settings || {}),
                    ...(incoming?.settings || {})
                }
            });
            return exists 
                ? list.map(u => safeId(u) === uid ? mergeUser(u, updatedUser) : u)
                : [...list, updatedUser];
        });

        // Update current user atomically via functional state update (prevents stale closure clobbering settings.language)
        if (user && safeId(user) === uid) {
            const recentLangSwitch = getRecentManualLanguageSwitch();
            setUser(prev => {
                if (!prev || safeId(prev) !== uid) return prev;
                const incomingLang = normalizeAppLanguageCode(updatedUser?.settings?.language);
                const preservedLang = (recentLangSwitch && incomingLang !== recentLangSwitch.lang)
                    ? recentLangSwitch.lang
                    : (updatedUser?.settings?.language ?? prev?.settings?.language);
                const merged = {
                    ...prev,
                    ...updatedUser,
                    settings: {
                        ...(prev?.settings || {}),
                        ...(updatedUser?.settings || {}),
                        ...(preservedLang ? { language: preservedLang } : {})
                    }
                };
                const storageMerged = { ...merged };
                if (storageMerged.profilePic && storageMerged.profilePic.startsWith('blob:')) {
                    storageMerged.profilePic = prev?.profilePic && !prev.profilePic.startsWith('blob:') ? prev.profilePic : "";
                }
                if (storageMerged.coverPic && storageMerged.coverPic.startsWith('blob:')) {
                    storageMerged.coverPic = prev?.coverPic && !prev.coverPic.startsWith('blob:') ? prev.coverPic : "";
                }
                safeSetItem('user', JSON.stringify(storageMerged));
                return merged;
            });

            try {
                Object.keys(window.sessionStorage).forEach((k) => {
                    if (k.startsWith(PUBLIC_PROFILE_CACHE_PREFIX)) window.sessionStorage.removeItem(k);
                });
            } catch (e) {}
        }

        // Update profile view IMMEDIATELY
        setProfileUser(prev => {
            if (prev && safeId(prev) === uid) {
                return {
                    ...prev,
                    ...updatedUser,
                    settings: {
                        ...(prev?.settings || {}),
                        ...(updatedUser?.settings || {})
                    }
                };
            }
            return prev;
        });

        // Update posts
        setPosts(prevPosts => (prevPosts || []).map(p => {
            const authorId = safeId(p.author);
            if (authorId === uid) {
                const currentAuthor = typeof p.author === 'object' && p.author ? p.author : { _id: uid };
                const nextAuthor = { ...currentAuthor };
                Object.keys(updatedUser).forEach(key => {
                    if (updatedUser[key] !== null && updatedUser[key] !== undefined && updatedUser[key] !== '') {
                        nextAuthor[key] = updatedUser[key];
                    }
                });
                return { ...p, author: nextAuthor, profilePic: updatedUser.profilePic || p.profilePic || nextAuthor.profilePic };
            }
            if (p.comments?.some(c => safeId(c.authorId) === uid)) {
                return {
                    ...p,
                    comments: p.comments.map(c => {
                        if (safeId(c.authorId) === uid) {
                            return { ...c, authorProfilePic: updatedUser.profilePic || c.authorProfilePic, authorName: updatedUser.username || c.authorName };
                        }
                        return c;
                    })
                };
            }
            return p;
        }));
    };


    useEffect(() => {
        const saved = localStorage.getItem('user');
        const token = getSafeToken();
        
        // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> SAFETY: Validate user data
        let userData = null;
        let isValidUser = false;
        
        if (saved) {
            try {
                userData = JSON.parse(saved);
                // Validate that user data is good
                const parsedUserId = safeId(userData);
                if (!parsedUserId || parsedUserId === 'unknown' || parsedUserId === '[object Object]' || !userData.username) {
                    // Corrupted user data in localStorage - CLEAR IT!
                    console.warn("⚠️ [SAFETY] Corrupted user data detected in localStorage, clearing...");
                    localStorage.removeItem('user');
                    removeSafeToken();
                    userData = null;
                }
            } catch (e) {
                console.warn("⚠️ [SAFETY] Could not parse user from localStorage, clearing...");
                localStorage.removeItem('user');
                removeSafeToken();
                userData = null;
            }
        }

        setIsRestoringSession(false);
        if (userData && token) {
            setUser(userData);
        } else if (token && !userData) {
            setIsRestoringSession(true);
            const decoded = decodeJWT(token);
            if (decoded && decoded.id) {
                // Auto-fetch user silently with retry
                const fetchUserWithRetry = (retryCount = 0) => {
                    axios.get('/users/find/' + decoded.id).then(res => {
                        const me = res.data;
                        if (me) {
                            setUser(me);
                            safeSetItem('user', JSON.stringify(me));
                            setIsRestoringSession(false);
                        } else {
                            removeSafeToken(); setUser(null); setIsRestoringSession(false);
                        }
                    }).catch(err => {
                        if (err.response && (err.response.status === 401 || err.response.status === 403)) {
                            removeSafeToken(); setUser(null); setIsRestoringSession(false);
                        } else if (retryCount < 6) {
                            setTimeout(() => fetchUserWithRetry(retryCount + 1), 5000);
                        } else {
                            setIsRestoringSession(false);
                        }
                    });
                };
                fetchUserWithRetry();
            } else { removeSafeToken(); setUser(null); setIsRestoringSession(false); }
        } else if (saved && !token) {
            localStorage.removeItem('user');
            setUser(null);
        }

        const userSettings = userData;
        const savedTheme = userSettings?.settings?.theme || localStorage.getItem('themeColor');
        if (savedTheme) applyTheme(savedTheme);
        const savedBackground = userSettings?.settings?.background || localStorage.getItem('backgroundMode') || 'dark';
        applyBackground(savedBackground);

        const savedZoom = userSettings?.settings?.zoom || parseFloat(localStorage.getItem('uiZoom') || '1') || 1;
        applyZoom(savedZoom);
        const savedGlow = userSettings?.settings?.enableGlow ?? localStorage.getItem('enableGlow') === 'true';
        applyGlow(savedGlow);
        const savedLiquidGlass = userSettings?.settings?.liquidGlassIntensity ?? parseFloat(localStorage.getItem('liquidGlassIntensity') || '1.0');
        applyLiquidGlass(savedLiquidGlass);

        // SYNC USER DATA & THEME LIVE ACROSS TABS
        const handleStorageChange = (e) => {
            if (e.key === 'themeColor' && e.newValue) {
                applyTheme(e.newValue);
            }
            if (e.key === 'backgroundMode' && e.newValue) {
                applyBackground(e.newValue);
            }

            if (e.key === 'enableGlow' && e.newValue) {
                applyGlow(e.newValue === 'true');
            }
            if (e.key === 'liquidGlassIntensity' && e.newValue) {
                applyLiquidGlass(parseFloat(e.newValue));
            }
            if (e.key === 'user' && e.newValue) {
                console.log("🔄 [SYNC] User data changed in another tab, updating...");
                const updatedUser = JSON.parse(e.newValue);
                setUser(updatedUser);
                setImgKey(Date.now()); // Force refresh all avatars
            }
        };
        window.addEventListener('storage', handleStorageChange);
        return () => window.removeEventListener('storage', handleStorageChange);
    }, []);

    // Sync theme when user object updates (e.g. from backend)
    useEffect(() => {
        if (user?.settings?.theme) {
            applyTheme(user.settings.theme);
        }
    }, [user?.settings?.theme]);

    // Sync background when user object updates (e.g. from backend)
    useEffect(() => {
        const bg = user?.settings?.background || user?.settings?.displayMode;
        if (bg) {
            applyBackground(bg);
        }
    }, [user?.settings?.background, user?.settings?.displayMode]);

    useEffect(() => {
        if (user?.settings?.zoom) {
            applyZoom(user.settings.zoom);
        }
    }, [user?.settings?.zoom]);

    useEffect(() => {
        if (user?.settings?.enableGlow !== undefined) {
            applyGlow(user.settings.enableGlow);
        }
    }, [user?.settings?.enableGlow]);

    useEffect(() => {
        if (user?.settings?.liquidGlassIntensity !== undefined) {
            applyLiquidGlass(user.settings.liquidGlassIntensity);
        }
    }, [user?.settings?.liquidGlassIntensity]);

    // Use a ref to track the last user ID we initialized for, to avoid loops
    const lastInitializedId = useRef(null);

    useEffect(() => {
        if (user && !isPublicExperience && user._id !== lastInitializedId.current) {
            lastInitializedId.current = user._id;

            // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> INITIAL FETCH
            fetchPosts().then(() => fetchUsers());
            fetchNotifications();

            // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> WEB PUSH REGISTRATION
            subscribeToWebPush();

            // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> SOCKET JOIN ROOM
            socket.emit('join', user._id);
            console.log(`📡 [SOCKET] Joining personal room: ${user._id}`);

            // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> START PERSISTENT PINGS
            startHeartbeat();

            // Polling fallback (reduced frequency since we have real-time now)
            startUserPoll();     // Every 10s (for online status)
            startPostPoll();     // Every 30s as fallback
            startNotificationPoll(); // Every 60s as fallback
        } else if (!user || isPublicExperience) {
            lastInitializedId.current = null;
            stopHeartbeat();
            stopUserPoll();
            stopPostPoll();
            stopNotificationPoll();
        }
    }, [user, isPublicExperience]);

    useEffect(() => {
        if (user?.settings) {
            setBatterySaver(user.settings.batterySaver ?? true);
        }
    }, [user?.settings?.batterySaver]);

    // Fetch posts on tab change only (login/refresh handled by user init effect)
    useEffect(() => {
        if (user && !isPublicExperience) fetchPosts();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, isPublicExperience]);

    // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> GLOBAL REAL-TIME LISTENERS
    useEffect(() => {
        if (!user || isPublicExperience) return;

        const onNotificationRecv = (data) => {
            console.log("📡 [SOCKET] Real-time notification received", data);
            
            playCyberSFX('notification');

            // Άμεση ενημέρωση του UI χωρίς αναμονή για το δίκτυο
            setAlerts(prev => [data, ...prev]);
            setUser(prev => {
                if (!prev) return prev;
                const updated = { ...prev, notifications: [data, ...(prev.notifications || [])] };
                safeSetItem('user', JSON.stringify(updated));
                return updated;
            });
            
            // Το Toast δείχνει αμέσως την ειδοποίηση (μόνο αν δεν είναι μήνυμα, γιατί τα μηνύματα έχουν δικό τους toast)
            if (data.type !== 'message') {
                let toastMsg = data.text || "New Notification";
                if (data.type === 'follow') toastMsg = `${data.fromUsername} ${t('NOTIF_FOLLOW', 'started following you')}`;
                if (data.type === 'like') toastMsg = `${data.fromUsername} ${t('NOTIF_LIKE', 'liked your post')}`;
                if (data.type === 'comment') toastMsg = `${data.fromUsername} ${t('NOTIF_COMMENT', 'commented on your post')}`;
                
                addToast(toastMsg, 'info');

                // Trigger browser notification
                if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                    try {
                        new Notification("Legacy Alert", {
                            body: toastMsg,
                            icon: ASSET_PATHS.applogo
                        });
                    } catch (e) {
                        console.error("Browser notification fail", e);
                    }
                }
            }

            // Trigger browser notification handled above

            fetchNotifications(true); // silent = true to ensure DB is perfectly synced
        };

        const onMessageRecv = (msg) => {
            // Only play sound if the message is for US and from someone else
            if (user && String(msg.recipient) === String(user._id) && String(msg.sender) !== String(user._id)) {
                console.log("📨 [SOCKET] Live message sound trigger");
                const senderName = msg.senderName || msg.senderObj?.username || msg.senderUsername || 'Someone';
                const messageText = `${t('NOTIF_MESSAGE', 'New message from')} ${senderName}`;
                // Trigger browser notification
                if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                    try {
                        new Notification("Legacy Chat", {
                            body: msg.text || messageText,
                            icon: ASSET_PATHS.applogo
                        });
                    } catch (e) {
                        console.error("Browser chat notification fail", e);
                    }
                }
            }
        };

        const onPostDeleted = (data) => {
            console.log("📡 [SOCKET] Post deleted real-time:", data.postId);
            setPosts(prev => prev.filter(p => p._id !== data.postId));
            if (selectedPost && selectedPost._id === data.postId) {
                setSelectedPost(null);
                            }
        };

        const onPostLiked = (data) => {
            console.log("📡 [SOCKET] Post like updated real-time:", data.postId);
            const updateFn = (p) => {
                if (String(p._id) !== String(data.postId)) return p;
                return { ...p, likes: data.likes, dislikes: data.dislikes };
            };
            setPosts(prev => prev.map(updateFn));
            setSelectedPost(prev => {
                if (prev && String(prev._id) === String(data.postId)) {
                    return updateFn(prev);
                }
                return prev;
            });
        };

        const onCommentSync = (data) => {
            console.log("📡 [SOCKET] Comments updated real-time:", data.postId);
            const updateFn = (p) => {
                if (!isSameId(p._id, data.postId)) return p;
                return { ...p, comments: data.comments };
            };
            setPosts(prev => prev.map(updateFn));
            setSelectedPost(prev => {
                if (prev && isSameId(prev._id, data.postId)) {
                    return updateFn(prev);
                }
                return prev;
            });
        };

        const onUserStatus = (data) => {
            const isSelf = user && isSameId(user._id, data.userId);
            const rawOnline = data.status === 'online' || data.isOnline === true;
            // Never mark our own foreground session as offline if another tab/reconnect hiccups
            const isOnlineNow = (isSelf && document.visibilityState === 'visible') ? true : rawOnline;
            const nextLastSeen = isOnlineNow
                ? (data.lastSeen || new Date().toISOString())
                : (data.lastSeen || new Date(Date.now() - 600000).toISOString());
            setUsers(prev => prev.map(u => isSameId(u._id, data.userId)
                ? { ...u, isOnline: isOnlineNow, lastSeen: nextLastSeen }
                : u
            ));
            setProfileUser(prev => {
                if (prev && isSameId(prev._id, data.userId)) {
                    return { ...prev, isOnline: isOnlineNow, lastSeen: nextLastSeen };
                }
                return prev;
            });
        };

        const onPostCreated = (data) => {
            console.log("📡 [SOCKET] Post created real-time:", data._id);
            if (!data || !data.author) return;
            setPosts(prev => {
                if (!prev) return [data];

                // 1. UNIVERSAL DUPLICATE PREVENTION: Exact ID check for ALL users
                if (prev.some(p => isSameId(p._id, data._id))) {
                    console.log("📡 [SOCKET] Post ID already exists, ignoring duplicate.");
                    return prev;
                }

                const authorId = data.author?._id || data.author;
                const currentUserId = safeId(user);
                const isOwner = isSameId(authorId, currentUserId);

                // 2. OPTIMISTIC REPLACEMENT: If we are the owner, replace the optimistic placeholder
                if (isOwner) {
                    const hasPendingOptimistic = prev.some(p =>
                        p.isOptimistic &&
                        (p.desc || "") === (data.desc || "") &&
                        (
                            (p.image || "").includes('blob:') ||
                            (p.videoUrl && p.videoUrl === data.videoUrl) ||
                            (p.isUploading)
                        )
                    );
                    if (hasPendingOptimistic) {
                        console.log("📡 [SOCKET] Replacing own optimistic post.");
                        return prev.map(p => (p.isOptimistic && p.desc === data.desc) ? data : p);
                    }
                }

                // 3. Resolve Full Author Intelligence immediately
                const fullAuthor = resolveFullUser(data.author, usersRef.current);
                const enrichedPost = { ...data, author: fullAuthor };

                const isFollower = Array.isArray(fullAuthor.followers) && fullAuthor.followers.some(id => isSameId(id, currentUserId));
                const isFounder = user?.role === 'Founder';
                const isPrivate = !!(fullAuthor.isPrivate || fullAuthor.isFollowersOnly);
                const allowed = !isPrivate || isOwner || isFollower || isFounder;
                if (!allowed) return prev;

                return [enrichedPost, ...prev];
            });
        };

        const onUserUpdated = (data) => {
            if (!data) return;
            const uid = safeId(data);
            console.log("📡 [SOCKET] User updated real-time:", uid);
            handleUpdateUser(data);
            
            // Recalculate top streak immediately for socket updates
            setUsers(prev => {
                const list = prev || [];
                const mergedList = list.map(u => safeId(u) === data._id ? {...u, ...data} : u);
                window.topStreakValue = Math.max(0, ...mergedList.filter(u => !u.isPrivate).map(u => getActiveStreak(u)));
                return mergedList;
            });

            // Targeted re-sync immediately to ensure DB is perfect
            fetchUsers(uid);
        };

        const onPostSaved = (data) => {
            const updateFn = (p) => isSameId(p._id, data.postId) ? { ...p, saves: data.saves || [] } : p;
            setPosts(prev => prev.map(updateFn));
            setSelectedPost(prev => (prev && isSameId(prev._id, data.postId)) ? updateFn(prev) : prev);
        };

        const onPostReacted = (data) => {
            const updateFn = (p) => isSameId(p._id, data.postId) ? { ...p, reactions: data.reactions || {} } : p;
            setPosts(prev => prev.map(updateFn));
            setSelectedPost(prev => (prev && isSameId(prev._id, data.postId)) ? updateFn(prev) : prev);
        };

        const onPostReposted = (data) => {
            const updateFn = (p) => isSameId(p._id, data.postId) ? { ...p, reposts: data.reposts || [] } : p;
            setPosts(prev => prev.map(updateFn));
            setSelectedPost(prev => (prev && isSameId(prev._id, data.postId)) ? updateFn(prev) : prev);
        };

        const handleConnectRejoin = () => {
            if (document.visibilityState === 'visible' && user?._id) {
                socket.emit('join', user._id);
            }
        };

        socket.on('connect', handleConnectRejoin);
        socket.on('notification.received', onNotificationRecv);
        socket.on('message.received', onMessageRecv);
        socket.on('post.deleted', onPostDeleted);
        socket.on('post.liked', onPostLiked);
        socket.on('post.saved', onPostSaved);
        socket.on('post.reacted', onPostReacted);
        socket.on('post.reposted', onPostReposted);
        socket.on('post.created', onPostCreated);
        socket.on('comment.added', onCommentSync);
        socket.on('comment.deleted', onCommentSync);
        socket.on('comment.updated', onCommentSync);
        socket.on('user.status', onUserStatus);
        socket.on('user.updated', onUserUpdated);

        return () => {
            socket.off('connect', handleConnectRejoin);
            socket.off('notification.received', onNotificationRecv);
            socket.off('message.received', onMessageRecv);
            socket.off('post.deleted', onPostDeleted);
            socket.off('post.liked', onPostLiked);
            socket.off('post.saved', onPostSaved);
            socket.off('post.reacted', onPostReacted);
            socket.off('post.reposted', onPostReposted);
            socket.off('post.created', onPostCreated);
            socket.off('comment.added', onCommentSync);
            socket.off('comment.deleted', onCommentSync);
            socket.off('comment.updated', onCommentSync);
            socket.off('user.status', onUserStatus);
            socket.off('user.updated', onUserUpdated);
        };
    }, [user, selectedPost?._id, isPublicExperience, isChatOpen]);


    // FIX: Optimized search filtering with useMemo
    const filteredPosts = React.useMemo(() => {
        return (posts || []).filter(p => {
            // Robust check for stories - exclude them from feed
            const storyFlag = p.isStory === true || String(p.isStory) === 'true';
            if (storyFlag) return false;
            const q = searchQuery.toLowerCase();
            if (!q) return true;
            const descMatch = p.desc ? p.desc.toLowerCase().includes(q) : false;
            const authorMatch = p.author?.username ? p.author.username.toLowerCase().includes(q) : (p.username ? p.username.toLowerCase().includes(q) : false);
            return descMatch || authorMatch;
        });
    }, [posts, searchQuery]);

    const groupedPosts = React.useMemo(() => {
        if (feedSortOrder === 'hashtags') {
            let hashtagPosts = filteredPosts.filter(p => p.desc?.includes('#') || p.title?.includes('#'));
            if (selectedFeedHashtag === '__followed__') {
                hashtagPosts = hashtagPosts.filter(p => {
                    const tags = (p.desc || '').match(/#[\p{L}\p{N}_]+/gu) || [];
                    return tags.some(raw => followedHashtags.includes(raw.toLowerCase()));
                });
            } else if (selectedFeedHashtag) {
                hashtagPosts = hashtagPosts.filter(p => {
                    const tags = (p.desc || '').match(/#[\p{L}\p{N}_]+/gu) || [];
                    return tags.some(raw => raw.toLowerCase() === selectedFeedHashtag);
                });
            }
            const sorted = [...hashtagPosts].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
            return [{ key: t('HASHTAGS', 'Hashtags'), posts: sorted, dateVal: Date.now() }];
        }

        if (feedSortOrder === 'nsfw18plus') {
            const nsfwPosts = filteredPosts.filter(p => p.is18Plus);
            const sorted = [...nsfwPosts].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
            return [{ key: t('NSFW_18_PLUS', '18+ NSFW'), posts: sorted, dateVal: Date.now() }];
        }

        if (feedSortOrder === 'popular') {
            const sorted = [...filteredPosts].sort((a, b) => (b.likes?.length || 0) - (a.likes?.length || 0));
            return [{ key: t('POPULAR', 'Popular'), posts: sorted, dateVal: Date.now() }];
        }
        
        let sortedFilteredPosts = [...filteredPosts];
        if (feedSortOrder === 'oldest') {
            sortedFilteredPosts = sortedFilteredPosts.reverse();
        }
        
        const groups = {};
        const activeFeedLang = lang || normalizeAppLanguageCode(user?.settings?.language) || 'en';
        const locale = getLocaleForLang(activeFeedLang);
        sortedFilteredPosts.forEach(p => {
            const date = new Date(p.createdAt);
            const key = date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
            if (!groups[key]) groups[key] = { key, posts: [], dateVal: date.setHours(0, 0, 0, 0) };
            groups[key].posts.push(p);
        });
        
        return Object.values(groups).sort((a, b) => {
            if (feedSortOrder === 'oldest') return a.dateVal - b.dateVal;
            return b.dateVal - a.dateVal;
        });
    }, [filteredPosts, user, feedSortOrder, lang, selectedFeedHashtag, followedHashtags]);

    // AUTO-EXPAND FEED FOLDERS (Open Latest Folder)
    useEffect(() => {
        if (groupedPosts.length > 0) {
            // Always open the most recent folder (first in list)
            const latestKey = groupedPosts[0].key;
            setExpandedDates(prev => ({ ...prev, [latestKey]: true }));
        }
    }, [groupedPosts.length, groupedPosts[0]?.key]);

    const stories = React.useMemo(() => {
        return posts.filter(p => {
            const isStory = p.isStory === true || String(p.isStory) === 'true';
            if (!isStory) return false;
            // Filter only last 24h
            if ((Date.now() - new Date(p.createdAt).getTime()) > 24 * 60 * 60 * 1000) return false;
            return true;
        }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }, [posts]);

    const trendingHashtagStats = React.useMemo(() => {
        const tagMap = new Map();
        const now = Date.now();
        (posts || []).forEach(p => {
            const isStory = p.isStory === true || String(p.isStory) === 'true';
            if (isStory || !p.desc) return;
            const tags = p.desc.match(/#[\p{L}\p{N}_]+/gu);
            if (!tags || tags.length === 0) return;

            const likes = Array.isArray(p.likes) ? p.likes.length : 0;
            const reposts = Array.isArray(p.reposts) ? p.reposts.length : 0;
            const comments = Array.isArray(p.comments) ? p.comments.length : 0;
            const reactions = Object.values(p.reactions || {}).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0);
            const postEng = likes + reactions + reposts * 2 + comments * 2;
            const is24h = p.createdAt && (now - new Date(p.createdAt).getTime() <= 24 * 60 * 60 * 1000);

            const authorObj = (p.author && typeof p.author === 'object' ? p.author : null) || users?.find(u => isSameId(u._id, p.author));
            const seenInPost = new Set();

            tags.forEach(rawTag => {
                const lower = rawTag.toLowerCase();
                if (seenInPost.has(lower)) return;
                seenInPost.add(lower);

                const entry = tagMap.get(lower) || {
                    key: lower,
                    casingCounts: {},
                    count: 0,
                    recent24h: 0,
                    engagement: 0,
                    contributorMap: new Map()
                };
                entry.count += 1;
                if (is24h) entry.recent24h += 1;
                entry.engagement += postEng;
                entry.casingCounts[rawTag] = (entry.casingCounts[rawTag] || 0) + 1;
                if (authorObj?._id) entry.contributorMap.set(String(authorObj._id), authorObj);
                tagMap.set(lower, entry);
            });
        });

        return Array.from(tagMap.values())
            .map(entry => {
                const label = Object.entries(entry.casingCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || entry.key;
                const score = entry.recent24h * 5 + entry.count * 2 + entry.engagement * 0.35;
                return {
                    key: entry.key,
                    label,
                    count: entry.count,
                    recent24h: entry.recent24h,
                    engagement: entry.engagement,
                    contributors: Array.from(entry.contributorMap.values()).slice(0, 3),
                    score
                };
            })
            .sort((a, b) => b.score - a.score)
            .slice(0, 12)
            .map((item, idx) => ({ ...item, rank: idx + 1 }));
    }, [posts, users]);

    const trendingHashtags = React.useMemo(() => trendingHashtagStats.slice(0, 8).map(item => item.key), [trendingHashtagStats]);

    /**
     * SELF-HEALING RECONCILIATION:
     * Scans all posts and heals "Unknown Agent" metadata using the latest intelligence.
     */
    const reconcileIntelligence = useCallback((latestUsers) => {
        if (!latestUsers || latestUsers.length === 0) return;

        setPosts(prev => {
            if (!prev) return prev;
            let changed = false;
            const next = prev.map(p => {
                const resolved = resolveFullUser(p.author, latestUsers);

                // <Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" /> HIGH SAFETY GUARD: Only update if the resolved user actually has a valid, real username
                if (resolved && resolved.username && resolved.username !== 'Unknown' && resolved.username !== 'Agent') {
                    const currentUsername = p.author?.username || '';
                    if (currentUsername !== resolved.username) {
                        changed = true;
                        return { ...p, author: resolved };
                    }
                }
                return p;
            });
            return changed ? next : prev;
        });

        if (selectedPost) {
            setSelectedPost(prev => {
                if (!prev) return prev;
                const resolved = resolveFullUser(prev.author, latestUsers);
                if (resolved && resolved.username && resolved.username !== 'Unknown' && resolved.username !== 'Agent') {
                    const currentUsername = prev.author?.username || '';
                    if (currentUsername !== resolved.username) {
                        return { ...prev, author: resolved };
                    }
                }
                return prev;
            });
        }
    }, [selectedPost]);

    // Auto-heal when database updates
    useEffect(() => {
        if (users.length > 0) {
            reconcileIntelligence(users);
        }
    }, [users, reconcileIntelligence]);
    const fetchPosts = async () => {
        if (!user || isPublicExperience) return;
        if (selectedPostRef.current) return;
        if (!postsRef.current || postsRef.current.length === 0) {
            setIsLoadingFeed(true);
        }
        const startTime = Date.now();
        try {
            const res = await axios.get(`/posts?limit=30`);
            setPosts(res.data);
            safeSetItem('cached_posts', JSON.stringify(res.data.slice(0, 20)));
        } catch (e) { }
        finally {
            const elapsed = Date.now() - startTime;
            if (elapsed < 180) {
                await new Promise(resolve => setTimeout(resolve, 180 - elapsed));
            }
            setIsLoadingFeed(false);
        }
    };

    const fetchUsers = async (specificId = null) => {
        if (!user || isPublicExperience) return;
        try {
            if (specificId) {
                // Targeted refresh for instant online status
                const res = await axios.get(`/users/find/${specificId}?t=${Date.now()}`);
                if (res.data) {
                    setUsers(prev => {
                        const exists = prev.find(u => isSameId(u._id, specificId));
                        const mergedUser = exists ? {
                            ...exists,
                            ...res.data,
                            profileDescriptor: res.data?.profileDescriptor ?? exists?.profileDescriptor ?? '',
                            founderAffiliation: res.data?.founderAffiliation ?? exists?.founderAffiliation ?? getFounderAffiliation(res.data) ?? getFounderAffiliation(exists),
                            settings: {
                                ...(exists?.settings || {}),
                                ...(res.data?.settings || {})
                            }
                        } : res.data;
                        if (exists) return prev.map(u => isSameId(u._id, specificId) ? mergedUser : u);
                        return [...prev, mergedUser];
                    });
                    // Also update profileUser if the profile modal is open for this user
                    setProfileUser(prev => {
                        if (prev && isSameId(prev._id, specificId)) {
                            return {
                                ...prev,
                                ...res.data,
                                profileDescriptor: res.data?.profileDescriptor ?? prev?.profileDescriptor ?? '',
                                founderAffiliation: res.data?.founderAffiliation ?? prev?.founderAffiliation ?? getFounderAffiliation(res.data) ?? getFounderAffiliation(prev),
                                settings: {
                                    ...(prev?.settings || {}),
                                    ...(res.data?.settings || {})
                                }
                            };
                        }
                        return prev;
                    });
                }
                return;
            }
            const res = await axios.get(`/users?t=${Date.now()}`);
            // Sync self (fix for "Follow" button state not updating without reload)
            if (user) {
                const me = res.data.find(u => isSameId(u._id, user._id));
                if (me) {
                    setUser(prev => {
                        if (!prev) return prev;
                        // CLEAN URL COMPARISON (Ignore local timestamps)
                        const clean = (url) => url ? url.split('?')[0] : '';
                        const isDiff =
                            JSON.stringify(prev.following) !== JSON.stringify(me.following) ||
                            JSON.stringify(prev.followers) !== JSON.stringify(me.followers) ||
                            JSON.stringify(prev.followRequests) !== JSON.stringify(me.followRequests) ||
                            clean(prev.profilePic) !== clean(me.profilePic) ||
                            prev.username !== me.username ||
                            prev.bio !== me.bio ||
                            prev.profileDescriptor !== me.profileDescriptor ||
                            sanitizeAffiliation(prev.founderAffiliation) !== sanitizeAffiliation(me.founderAffiliation) ||
                            prev.settings?.showProfileShareButton !== me.settings?.showProfileShareButton ||
                            prev.settings?.language !== me.settings?.language ||
                            prev.missionsStreak !== me.missionsStreak ||
                            prev.lastMissionCompleted !== me.lastMissionCompleted ||
                            prev.missionsCompletedCount !== me.missionsCompletedCount;

                        if (isDiff) {
                            console.log("🔄 [SYNC] Self-profile updated from network poll");

                            // If picture changed, force new timestamp
                            let nextPic = me.profilePic;
                            if (clean(prev.profilePic) !== clean(me.profilePic)) {
                                if (nextPic && !nextPic.startsWith('blob:')) {
                                    const sep = nextPic.includes('?') ? '&' : '?';
                                    nextPic = `${clean(nextPic)}${sep}t=${Date.now()}`;
                                }
                                setImgKey(Date.now());
                            } else {
                                // Keep existing timestamp if pic is same (prevent flickering)
                                nextPic = prev.profilePic;
                            }

                            const recentLangSwitch = getRecentManualLanguageSwitch();
                            const incomingLang = normalizeAppLanguageCode(me?.settings?.language);
                            const safeLang = (recentLangSwitch && incomingLang !== recentLangSwitch.lang)
                                ? recentLangSwitch.lang
                                : (me?.settings?.language ?? prev?.settings?.language);

                            const updated = {
                                ...prev,
                                ...me,
                                profilePic: nextPic,
                                settings: {
                                    ...(prev?.settings || {}),
                                    ...(me?.settings || {}),
                                    ...(safeLang ? { language: safeLang } : {})
                                }
                            };
                            safeSetItem('user', JSON.stringify(updated));
                            return updated;
                        }
                        return prev;
                    });
                }
            }
            // Sync users list while preserving our local optimistic updates for ourselves
            setUsers(prev => {
                const incoming = res.data || [];
                const currentUserId = safeId(user);
                return incoming.map(u => {
                    if (isSameId(u._id, currentUserId) && user) {
                        // Preserve fresh local optimistic data, but never lose new server-backed profile metadata.
                        return {
                            ...u,
                            ...user,
                            profileDescriptor: user.profileDescriptor ?? u.profileDescriptor,
                            founderAffiliation: user.founderAffiliation ?? u.founderAffiliation ?? getFounderAffiliation(user) ?? getFounderAffiliation(u),
                            settings: {
                                ...(u?.settings || {}),
                                ...(user?.settings || {}),
                                showProfileShareButton: user?.settings?.showProfileShareButton ?? u?.settings?.showProfileShareButton
                            }
                        };
                    }
                    return u;
                });
            });
        } catch (e) { }
    };

    // Notifications
    const fetchNotifications = async (silent = false) => {
        if (!user || isPublicExperience) return;
        try {
            const res = await axios.get(`/users/notifications`);
            if (!silent && res.data.length > (user.notifications?.length || 0)) {
                const latest = res.data[0];
            }
            setAlerts(res.data);
            setUser(prev => {
                if (!prev) return prev;
                const updated = { ...prev, notifications: res.data };
                safeSetItem('user', JSON.stringify(updated));
                return updated;
            });
        } catch (e) { }
    };

    const markAllNotificationsRead = async () => {
        try {
            await axios.put('/users/notifications/read');
            // Update the separate alerts state used for rendering the list
            setAlerts(prev => prev.map(a => ({ ...a, read: true })));
            // Update the main user object which drives the red dot indicator
            setUser(prev => {
                if (!prev || !prev.notifications) return prev;
                const updatedNotifications = prev.notifications.map(n => ({ ...n, read: true }));
                const updated = { ...prev, notifications: updatedNotifications };
                safeSetItem('user', JSON.stringify(updated));
                return updated;
            });
            // Update the users array as well to ensure total consistency
            setUsers(prev => {
                const currentUserId = safeId(user);
                return prev.map(u => {
                    if (isSameId(u._id, currentUserId)) {
                        return {
                            ...u,
                            notifications: (u.notifications || []).map(n => ({ ...n, read: true }))
                        };
                    }
                    return u;
                });
            });
        } catch (e) { console.error('Mark read failed', e); }
    };

    // Polling intervals stored in refs to avoid re-creation on renders
    const _notifInterval = useRef(null);
    const _hbInterval = useRef(null);
    const _userInterval = useRef(null);
    const _postInterval = useRef(null);

    const startNotificationPoll = () => {
        if (!user || isPublicExperience) return;
        if (_notifInterval.current) clearInterval(_notifInterval.current);
        _notifInterval.current = setInterval(() => {
            if (document.visibilityState === 'visible') fetchNotifications();
        }, 90000);
    };
    const stopNotificationPoll = () => { if (_notifInterval.current) { clearInterval(_notifInterval.current); _notifInterval.current = null; } };

    const subscribeToWebPush = async (forcePrompt = false) => {
        if ('serviceWorker' in navigator && 'PushManager' in window) {
            try {
                if (Notification.permission === 'default') {
                    if (!forcePrompt) return; // Silent auto-return unless user clicked the button
                    const perm = await Notification.requestPermission();
                    if (perm !== 'granted') return;
                } else if (Notification.permission === 'denied') {
                    if (forcePrompt) addToast(t('PUSH_BLOCKED', 'Push notifications are blocked in your browser settings.'), "error");
                    return;
                }

                const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
                console.log('Service Worker registered with scope:', registration.scope);

                const vapidRes = await axios.get('/users/push/vapidPublicKey');
                const vapidPublicKey = vapidRes.data;
                const convertedVapidKey = urlBase64ToUint8Array(vapidPublicKey);

                const subscription = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: convertedVapidKey
                });

                await axios.post('/users/push/subscribe', subscription);
                if (forcePrompt) addToast(t('PUSH_ENABLED', 'Notifications enabled!'), 'success');
                console.log('Push subscription successful');
            } catch (error) {
                console.error('Error subscribing to web push:', error);
            }
        }
    };

    const startHeartbeat = () => {
        if (!user || isPublicExperience) return;
        stopHeartbeat();
        const doHb = () => {
            if (!user || document.visibilityState !== 'visible') return;
            axios.put('/users/heartbeat').catch(() => { });
            try {
                if (socket.connected && user?._id) {
                    socket.emit('ping_active', user._id);
                }
            } catch {}
        };
        if (document.visibilityState === 'visible') doHb();
        _hbInterval.current = setInterval(doHb, 25000);
    };
    const stopHeartbeat = () => { if (_hbInterval.current) { clearInterval(_hbInterval.current); _hbInterval.current = null; } };

    const startUserPoll = () => {
        if (!user || isPublicExperience) return;
        if (_userInterval.current) clearInterval(_userInterval.current);
        _userInterval.current = setInterval(() => {
            if (document.visibilityState === 'visible') fetchUsers();
        }, 25000);
    };
    const stopUserPoll = () => { if (_userInterval.current) { clearInterval(_userInterval.current); _userInterval.current = null; } };

    const startPostPoll = () => {
        if (!user || isPublicExperience) return;
        if (_postInterval.current) clearInterval(_postInterval.current);
        _postInterval.current = setInterval(() => {
            if (document.visibilityState === 'visible') fetchPosts();
        }, 60000);
    };
    const stopPostPoll = () => { if (_postInterval.current) { clearInterval(_postInterval.current); _postInterval.current = null; } };


    // Scroll behavior removed as requested (keep position)




    // Unified Scroll Lock for Modals
    const isAnyModalOpen = isChatOpen || isProfileOpen || isSettingsOpen || isCreateOpen || isEditOpen || isWebsiteBuilderOpen || isBubbleSpaceOpen || !!selectedPost || !!commentsPostId;

    useEffect(() => {
        if (publicProfileUsername || viewPostId || publicSiteUsername) return undefined;
        const mainContainer = document.querySelector('main.app-main-scroll');

        if (isAnyModalOpen) {
            // Simple overflow lock — no position:fixed tricks that break iOS scroll
            document.documentElement.style.overflow = 'hidden';
            document.body.style.overflow = 'hidden';
            if (mainContainer) mainContainer.style.overflow = 'hidden';
        } else {
            document.documentElement.style.overflow = '';
            document.body.style.overflow = '';
            if (mainContainer) mainContainer.style.overflow = '';
        }
        return () => {
            document.documentElement.style.overflow = '';
            document.body.style.overflow = '';
            if (mainContainer) mainContainer.style.overflow = '';
        };
    }, [isAnyModalOpen, publicProfileUsername, viewPostId, publicSiteUsername]);

    const isValidObjectId = (id) => typeof id === 'string' && /^[a-fA-F0-9]{24}$/.test(id);
    const sanitizeObjectId = (id) => {
        const s = String(id || '').trim().replace(/\u2026/g, '');
        return /^[a-fA-F0-9]{24}$/.test(s) ? s : '';
    };

    const handleRepost = async (postId) => {
        if (!postId || !user?._id) return;
        const userId = String(user._id).trim();
        const safeId = sanitizeObjectId(postId);
        if (!isValidObjectId(safeId)) return;
        playCyberSFX('cyber_comment');

        // 1. OPTIMISTIC UPDATE
        const updateFn = (p) => {
            if (String(p._id) !== safeId) return p;
            const reposts = Array.isArray(p.reposts) ? [...p.reposts] : [];
            const hasReposted = reposts.some(id => String(id) === userId);
            const newReposts = hasReposted ? reposts.filter(id => String(id) !== userId) : [...reposts, userId];
            playSound(hasReposted ? 'cyber_unlike' : 'cyber_repost');
            return { ...p, reposts: newReposts };
        };

        setPosts(prev => prev.map(updateFn));
        if (selectedPost && String(selectedPost._id) === safeId) {
            setSelectedPost(prev => updateFn(prev));
        }
        if (lightboxPost && String(lightboxPost._id) === safeId) {
            setLightboxPost(prev => updateFn(prev));
        }

        setLoadingActions(prev => ({ ...prev, [safeId]: true }));


        try {
            const res = await axios.put(`/posts/${safeId}/repost`);
            const { reposts, newRepostPost, isReposting, originalPostId } = res.data;
            if (Array.isArray(reposts)) {
                // Update original post's repost count
                setPosts(prev => prev.map(p => String(p._id) === safeId ? { ...p, reposts } : p));
                if (selectedPost && String(selectedPost._id) === safeId) {
                    setSelectedPost(prev => ({ ...prev, reposts }));
                }
                if (lightboxPost && String(lightboxPost._id) === safeId) {
                    setLightboxPost(prev => ({ ...prev, reposts }));
                }

                if (isReposting && newRepostPost) {
                    // Add new repost post to the beginning of posts list
                    setPosts(prev => [newRepostPost, ...prev.filter(p => String(p._id) !== String(newRepostPost._id))]);
                    // Also update userSpecificPosts if needed
                    if (userSpecificPosts) {
                        setUserSpecificPosts(prev => [newRepostPost, ...(prev || []).filter(p => String(p._id) !== String(newRepostPost._id))]);
                    }
                } else if (!isReposting) {
                    // Remove repost post
                    setPosts(prev => prev.filter(p => !(p.isRepost && String(p.originalPost) === originalPostId && String(p.repostedBy) === userId)));
                    if (userSpecificPosts) {
                        setUserSpecificPosts(prev => (prev || []).filter(p => !(p.isRepost && String(p.originalPost) === originalPostId && String(p.repostedBy) === userId)));
                    }
                }
            }
        } catch (e) {
            console.error('[REPOST] Failure:', e);
            // Rollback optimistic update on error
            // (Optional: depending on UX preference, usually better to show error toast)
        } finally {
            setLoadingActions(prev => {
                const next = { ...prev };
                delete next[safeId];
                return next;
            });
        }
    };

    const handleLike = async (postId) => {
        const userId = user?._id;
        if (!userId) return;
        const safeId = sanitizeObjectId(postId);
        if (!isValidObjectId(safeId)) return;
        playCyberSFX('cyber_comment');

        // 1. OPTIMISTIC UPDATE (Instant Feedback)
        const updateFn = (p) => {
            if (String(p._id) !== String(safeId)) return p;
            const likes = Array.isArray(p.likes) ? [...p.likes] : [];
            const dislikes = Array.isArray(p.dislikes) ? p.dislikes.filter(id => String(id) !== String(userId)) : [];
            const hasLiked = likes.some(id => String(id) === String(userId));
            const newLikes = hasLiked ? likes.filter(id => String(id) !== String(userId)) : [...likes, userId];
            playSound(hasLiked ? 'cyber_unlike' : 'cyber_like');
            return { ...p, likes: newLikes, dislikes };
        };
        setPosts(prev => prev.map(updateFn));
        if (selectedPost && String(selectedPost._id) === String(safeId)) {
            setSelectedPost(prev => updateFn(prev));
        }
        if (lightboxPost && String(lightboxPost._id) === String(safeId)) {
            setLightboxPost(prev => updateFn(prev));
        }

        const isLiking = posts.find(p => String(p._id) === String(safeId))?.likes?.includes(userId) === false;

        setLoadingActions(prev => ({ ...prev, [safeId]: true }));


        try {
            const res = await axios.put(`/posts/${safeId}/like`);
            // 2. SERVER SYNC (Only if valid arrays returned)
            const { likes, dislikes } = res.data;
            if (Array.isArray(likes) && Array.isArray(dislikes)) {
                setPosts(prev => {
                    const next = prev.map(p => String(p._id) === String(safeId) ? { ...p, likes, dislikes } : p);
                    // Update cache immediately so it persists on reload
                    safeSetItem('cached_posts', JSON.stringify(next.slice(0, 20)));
                    return next;
                });
                if (selectedPost && String(selectedPost._id) === String(safeId)) {
                    setSelectedPost(prev => ({ ...prev, likes, dislikes }));
                }
                if (lightboxPost && String(lightboxPost._id) === String(safeId)) {
                    setLightboxPost(prev => ({ ...prev, likes, dislikes }));
                }
            }
        } catch (e) {
            console.error('Like failed', e);
        } finally {
            setLoadingActions(prev => { const copy = { ...prev }; delete copy[safeId]; return copy; });
        }
    };

    const handleHashtagClick = (tag) => {
        if (!tag) return;
        const clean = String(tag).trim();
        const normalized = clean.startsWith('#') ? clean : `#${clean}`;
        playCyberSFX('cyber_open');
        setActiveHashtag(normalized);
    };

    const handleDislike = async (postId) => {
        const userId = user?._id;
        if (!userId) return;
        const safeId = sanitizeObjectId(postId);
        if (!isValidObjectId(safeId)) return;
        playCyberSFX('cyber_comment');

        // 1. OPTIMISTIC UPDATE
        const updateFn = (p) => {
            if (String(p._id) !== String(safeId)) return p;
            const dislikes = Array.isArray(p.dislikes) ? [...p.dislikes] : [];
            const likes = Array.isArray(p.likes) ? p.likes.filter(id => String(id) !== String(userId)) : [];
            const hasDisliked = dislikes.some(id => String(id) === String(userId));
            const newDislikes = hasDisliked ? dislikes.filter(id => String(id) !== String(userId)) : [...dislikes, userId];
            playSound(hasDisliked ? 'cyber_unlike' : 'cyber_dislike');
            return { ...p, likes, dislikes: newDislikes };
        };
        setPosts(prev => prev.map(updateFn));
        if (selectedPost && String(selectedPost._id) === String(safeId)) {
            setSelectedPost(prev => updateFn(prev));
        }

        const isDisliking = posts.find(p => String(p._id) === String(safeId))?.dislikes?.includes(userId) === false;

        setLoadingActions(prev => ({ ...prev, [safeId]: true }));


        try {
            const res = await axios.put(`/posts/${safeId}/dislike`);
            // 2. SERVER SYNC (Validate Data First)
            const { likes, dislikes } = res.data;
            if (Array.isArray(likes) && Array.isArray(dislikes)) {
                setPosts(prev => {
                    const next = prev.map(p => String(p._id) === String(safeId) ? { ...p, likes, dislikes } : p);
                    safeSetItem('cached_posts', JSON.stringify(next.slice(0, 20)));
                    return next;
                });
                if (selectedPost && String(selectedPost._id) === String(safeId)) {
                    setSelectedPost(prev => ({ ...prev, likes, dislikes }));
                }
            }
        } catch (e) {
            console.error('Dislike failed', e);
        } finally {
            setLoadingActions(prev => { const copy = { ...prev }; delete copy[safeId]; return copy; });
        }
    };

    const openCommentsWindow = (post) => {
        if (post?._id) setCommentsPostId(post._id);
    };

    const handleComment = async (postId, input) => {
        const safeId = sanitizeObjectId(postId);
        if (!isValidObjectId(safeId)) return;
        playCyberSFX('cyber_comment');
        setLoadingActions(prev => ({ ...prev, [safeId]: true }));

        const isObj = input && !(input instanceof FormData) && typeof input === 'object';
        const textValue = (input instanceof FormData) ? null : (typeof input === 'string' ? input : (input?.text || ""));
        const parentCommentId = isObj ? (input.parentCommentId || null) : null;
        const replyToUsername = isObj ? (input.replyToUsername || '') : '';
        let tempId = 'temp-' + Date.now();

        // 1. OPTIMISTIC UI UPDATE
        if (textValue) {
            const tempComment = {
                _id: tempId,
                text: textValue,
                authorId: user?._id || user?.id,
                authorName: user?.username,
                authorProfilePic: user?.profilePic,
                parentCommentId,
                replyToUsername,
                likes: [],
                reactions: {},
                user: user,
                createdAt: new Date().toISOString(),
                isOptimistic: true
            };
            setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, comments: [...(p.comments || []), tempComment] } : p));
            if (selectedPost?._id === safeId) setSelectedPost(prev => ({ ...prev, comments: [...(prev.comments || []), tempComment] }));
        }

        try {
            let formData;
            if (input instanceof FormData) {
                formData = input;
            } else {
                formData = new FormData();
                formData.append('text', textValue);
                if (parentCommentId) formData.append('parentCommentId', parentCommentId);
                if (replyToUsername) formData.append('replyToUsername', replyToUsername);
            }

            const res = await axios.post(`/posts/${safeId}/comment`, formData);
            const updatedComments = res.data;
            setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, comments: updatedComments } : p));
            if (selectedPost?._id === safeId) setSelectedPost(prev => ({ ...prev, comments: updatedComments }));
        } catch (e) {
            if (textValue) {
                setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, comments: (p.comments || []).filter(c => c._id !== tempId) } : p));
                if (selectedPost?._id === safeId) setSelectedPost(prev => ({ ...prev, comments: (prev.comments || []).filter(c => c._id !== tempId) }));
            }
            console.error("Add comment error:", e);
        } finally {
            setLoadingActions(prev => { const copy = { ...prev }; delete copy[safeId]; return copy; });
        }
    };

    const handleSavePost = async (postId) => {
        const userId = user?._id;
        if (!userId) return;
        const safeId = sanitizeObjectId(postId);
        if (!isValidObjectId(safeId)) return;
        playCyberSFX('click');

        const updateFn = (p) => {
            if (String(p._id) !== String(safeId)) return p;
            const saves = Array.isArray(p.saves) ? p.saves.map(String) : [];
            const hasSaved = saves.includes(String(userId));
            return { ...p, saves: hasSaved ? saves.filter(id => id !== String(userId)) : [...saves, String(userId)] };
        };
        setPosts(prev => prev.map(updateFn));
        if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => updateFn(prev));

        try {
            const res = await axios.post(`/posts/${safeId}/save`);
            if (Array.isArray(res.data?.saves)) {
                setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, saves: res.data.saves } : p));
                if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => ({ ...prev, saves: res.data.saves }));
            }
        } catch (e) {
            console.error("Save post error:", e);
        }
    };

    const handleReactPost = async (postId, emoji) => {
        const userId = user?._id;
        if (!userId) return;
        const safeId = sanitizeObjectId(postId);
        if (!isValidObjectId(safeId)) return;
        playCyberSFX('cyber_comment');

        const updateFn = (p) => {
            if (String(p._id) !== String(safeId)) return p;
            const reactions = { ...(p.reactions || {}) };
            const cur = Array.isArray(reactions[emoji]) ? reactions[emoji].map(String) : [];
            const had = cur.includes(String(userId));
            for (const key of Object.keys(reactions)) {
                if (Array.isArray(reactions[key])) {
                    reactions[key] = reactions[key].map(String).filter(id => id !== String(userId));
                    if (reactions[key].length === 0) delete reactions[key];
                }
            }
            if (!had) reactions[emoji] = [...(reactions[emoji] || []), String(userId)];
            return { ...p, reactions };
        };
        setPosts(prev => prev.map(updateFn));
        if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => updateFn(prev));

        try {
            const res = await axios.post(`/posts/${safeId}/react`, { emoji });
            if (res.data?.reactions) {
                setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, reactions: res.data.reactions } : p));
                if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => ({ ...prev, reactions: res.data.reactions }));
            }
        } catch (e) {
            console.error("React post error:", e);
        }
    };

    const handleLikeComment = async (postId, commentId) => {
        const userId = user?._id;
        if (!userId) return;
        const safeId = sanitizeObjectId(postId);
        if (!isValidObjectId(safeId) || !commentId) return;
        playCyberSFX('cyber_comment');

        const updateComments = (comments) => (comments || []).map(c => {
            if (String(c._id) !== String(commentId)) return c;
            const likes = Array.isArray(c.likes) ? c.likes.map(String) : [];
            const hasLiked = likes.includes(String(userId));
            return { ...c, likes: hasLiked ? likes.filter(id => id !== String(userId)) : [...likes, String(userId)] };
        });

        setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, comments: updateComments(p.comments) } : p));
        if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => ({ ...prev, comments: updateComments(prev.comments) }));

        try {
            const res = await axios.post(`/posts/${safeId}/comment/${commentId}/like`);
            if (Array.isArray(res.data)) {
                setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, comments: res.data } : p));
                if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => ({ ...prev, comments: res.data }));
            }
        } catch (e) {
            console.error("Comment like error:", e);
        }
    };

    const handleReactComment = async (postId, commentId, emoji) => {
        const userId = user?._id;
        if (!userId) return;
        const safeId = sanitizeObjectId(postId);
        if (!isValidObjectId(safeId) || !commentId) return;
        playCyberSFX('click');

        const updateComments = (comments) => (comments || []).map(c => {
            if (String(c._id) !== String(commentId)) return c;
            const reactions = { ...(c.reactions || {}) };
            const cur = Array.isArray(reactions[emoji]) ? reactions[emoji].map(String) : [];
            const had = cur.includes(String(userId));
            for (const key of Object.keys(reactions)) {
                if (Array.isArray(reactions[key])) {
                    reactions[key] = reactions[key].map(String).filter(id => id !== String(userId));
                    if (reactions[key].length === 0) delete reactions[key];
                }
            }
            if (!had) reactions[emoji] = [...(reactions[emoji] || []), String(userId)];
            return { ...c, reactions };
        });

        setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, comments: updateComments(p.comments) } : p));
        if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => ({ ...prev, comments: updateComments(prev.comments) }));

        try {
            const res = await axios.post(`/posts/${safeId}/comment/${commentId}/react`, { emoji });
            if (Array.isArray(res.data)) {
                setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, comments: res.data } : p));
                if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => ({ ...prev, comments: res.data }));
            }
        } catch (e) {
            console.error("Comment react error:", e);
        }
    };

    const handlePinComment = async (postId, commentId) => {
        const userId = user?._id;
        if (!userId) return;
        const safeId = sanitizeObjectId(postId);
        if (!isValidObjectId(safeId) || !commentId) return;
        playCyberSFX('success');

        const updateComments = (comments) => (comments || []).map(c => ({
            ...c,
            isPinned: String(c._id) === String(commentId) ? !c.isPinned : false
        }));

        setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, comments: updateComments(p.comments) } : p));
        if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => ({ ...prev, comments: updateComments(prev.comments) }));

        try {
            const res = await axios.post(`/posts/${safeId}/comment/${commentId}/pin`);
            if (Array.isArray(res.data)) {
                setPosts(prev => prev.map(p => String(p._id) === String(safeId) ? { ...p, comments: res.data } : p));
                if (selectedPost && String(selectedPost._id) === String(safeId)) setSelectedPost(prev => ({ ...prev, comments: res.data }));
            }
        } catch (e) {
            console.error("Comment pin error:", e);
        }
    };

    const handleCreatePost = async (formData, previewUrl, isStory) => {
        playCyberSFX('success');
        const currentCartelId = createCartelId;
        if (currentCartelId) formData.append('cartelId', currentCartelId);
        setIsCreateOpen(false); setCreateCartelId(null); // Close immediately for zero-latency feel

        // If this is a cartel post, do NOT add it to the main feed
        if (currentCartelId) {
            try {
                await axios.post('/posts', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
            } catch (e) {
                console.error('Cartel post upload failed', e);
                alert(t('POST_FAILED') || 'Transmission Failed');
            }
            return;
        }

        // 1. OPTIMISTIC UPDATE: Create a temporary "Uploading..." post/story
        const tempId = 'temp-' + Date.now();
        const tempPost = {
            _id: tempId,
            desc: formData.get('desc'),
            image: previewUrl, // Use local blob
            videoUrl: formData.get('videoUrl') || '', // Explicitly add youtube URL tracking
            user: user,
            author: user,
            createdAt: new Date().toISOString(),
            likes: [],
            comments: [],
            isOptimistic: true,
            isUploading: true,
            uploadProgress: 0,
            isStory: isStory,
            is18Plus: formData.get('is18Plus') === 'true'
        };

        // Add to feed immediately (only for normal posts)
        setPosts(prev => [tempPost, ...prev]);

        // FORCE RENDER: Scroll to top if needed or trigger layout
        if (mainScrollRef.current) mainScrollRef.current.scrollTop = 0;

        try {
            const res = await axios.post('/posts', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
                onUploadProgress: (progressEvent) => {
                    const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
                    setPosts(currentPosts => currentPosts.map(p =>
                        p._id === tempId ? { ...p, uploadProgress: percentCompleted } : p
                    ));
                }
            });
            const createdPost = res.data;

            // Safely resolve the temporary post with the real one
            setPosts(prev => prev.map(p => p._id === tempId ? { ...createdPost, author: user } : p));
        } catch (e) {
            console.error("Upload failed", e);

            // Remove temp post
            setPosts(prev => prev.filter(p => p._id !== tempId));
            alert(t('POST_FAILED') || "Transmission Failed");
        }
    };

    const handleFollow = async (input) => {
        const targetId = input?._id || input;
        if (!targetId || !user) return;
        setFollowLoading(prev => ({ ...prev, [targetId]: true }));

        // CRITICAL: Determine privacy status before optimistic update
        const inputIsPrivate = typeof input === 'object' && input?.isPrivate;
        const listUserIsPrivate = users.find(u => String(u._id) === String(targetId))?.isPrivate;
        const isPrivate = inputIsPrivate || listUserIsPrivate;

        const isCurrentlyFollowing = user.following?.some(id => String(id) === String(targetId));
        playCyberSFX(isCurrentlyFollowing ? 'cyber_unlike' : 'cyber_repost');

        // Optimistic UI Update Logic
        if (isCurrentlyFollowing) {
            updateUserState({ following: user.following.filter(id => String(id) !== String(targetId)) });
        } else if (!isPrivate) {
            updateUserState({ following: [...(user.following || []), targetId] });
        } else {
            // Private Account - Do NOT optimistically follow. Set requested state locally if possible, or wait for backend.
            // We can optimistic update 'followRequests' if we track outgoing requests, but simplest is to wait or assume success 'Requested' toast
        }

        try {
            const res = await axios.post(`/users/${targetId}/follow`);
            const { followers, following, message, isRequested } = res.data;

            // Update user list and profile view
            setUsers(prev => prev.map(u => String(u._id) === String(targetId) ? { ...u, followers, followRequests: res.data.followRequests || u.followRequests, isPrivate: res.data.isPrivate ?? u.isPrivate } : u));
            if (profileUser && String(profileUser._id) === String(targetId)) {
                setProfileUser(prev => ({ ...prev, followers, followRequests: res.data.followRequests || prev.followRequests, isPrivate: res.data.isPrivate ?? prev.isPrivate }));
            }

            // Sync following state - IF PRIVATE, backend won't return 'following' list updated
            if (following) {
                updateUserState({ following });
            } else {
                // If it was private/requested, ENSURE we are NOT following in local state (revert optimistic if it happened)
                if (message === 'Requested' || message === 'Request Cancelled') {
                    updateUserState({ following: user.following.filter(id => String(id) !== String(targetId)) });
                }
                fetchUsers();
            }


        } catch (e) {
            console.error('Follow failed', e);
            fetchUsers();
        }
        finally { setFollowLoading(prev => { const copy = { ...prev }; delete copy[targetId]; return copy; }); }
    };

    const handleAcceptRequest = async (requesterId, notificationId) => {
        if (!requesterId) {
            console.error('[HANDSHAKE] Accept skipped: Target ID is null/undefined');
            return;
        }
        isProcessingRequest.current = true;

        // OPTIMISTIC UPDATE: Clear immediately from UI
        const removeLocally = (list) => (list || []).filter(n => {
            const nFromId = String(n.from?._id || n.from || '');
            const isMatchId = notificationId && String(n._id) === String(notificationId);
            const isMatchFrom = nFromId === String(requesterId) && n.type === 'follow_request';
            return !(isMatchId || isMatchFrom);
        });

        setAlerts(prev => removeLocally(prev));
        setUser(prev => {
            if (!prev) return prev;
            return { ...prev, notifications: removeLocally(prev.notifications) };
        });

        try {
            console.log(`[HANDSHAKE] Authorizing request: ${requesterId}`);
            const res = await axios.post(`/users/requests/${requesterId}/accept`, { notificationId });

            const { notifications: updatedNotifs, followers, followRequests, following } = res.data;
            if (updatedNotifs) setAlerts(updatedNotifs);
            setUser(prev => {
                if (!prev) return prev;
                const updated = { ...prev, notifications: updatedNotifs || [], followers: followers || prev.followers, following: following || prev.following, followRequests: followRequests || prev.followRequests };
                safeSetItem('user', JSON.stringify(updated));
                return updated;
            });

        } catch (e) {
            console.error(`[HANDSHAKE] Accept Error:`, e);
            fetchNotifications(); // Revert by fetching fresh
        } finally {
            setTimeout(() => {
                isProcessingRequest.current = false;
                fetchUsers();
            }, 1000);
        }
    };

    const handleRejectRequest = async (requesterId, notificationId) => {
        if (!requesterId) return;
        isProcessingRequest.current = true;

        // OPTIMISTIC UPDATE
        const removeLocally = (list) => (list || []).filter(n => {
            const nFromId = String(n.from?._id || n.from || '');
            const isMatchId = notificationId && String(n._id) === String(notificationId);
            const isMatchFrom = nFromId === String(requesterId) && n.type === 'follow_request';
            return !(isMatchId || isMatchFrom);
        });

        setAlerts(prev => removeLocally(prev));
        setUser(prev => {
            if (!prev) return prev;
            return { ...prev, notifications: removeLocally(prev.notifications) };
        });

        try {
            console.log(`[HANDSHAKE] Denying request: ${requesterId}`);
            const res = await axios.post(`/users/requests/${requesterId}/reject`, { notificationId });

            const { notifications: updatedNotifs, followRequests } = res.data;
            if (updatedNotifs) setAlerts(updatedNotifs);
            setUser(prev => {
                if (!prev) return prev;
                const updated = { ...prev, notifications: updatedNotifs || [], followRequests: followRequests || prev.followRequests };
                safeSetItem('user', JSON.stringify(updated));
                return updated;
            });

        } catch (e) {
            console.error("[HANDSHAKE] Reject Error:", e);
            fetchNotifications();
        } finally {
            setTimeout(() => {
                isProcessingRequest.current = false;
                fetchUsers();
            }, 1000);
        }
    };

    const handleOpenChat = (targetUser) => {
        setChatTarget(targetUser);
        setIsChatOpen(true);
    };

    // Make lang available for share URLs by getting it from useTranslation or fallback
    const currentLanguage = user?.settings?.language || localStorage.getItem('language') || 'en';

    // FIX: Real Share Functionality with Visual Card Generation
    const [shareModalPost, setShareModalPost] = useState(null);
    const [shareModalProfile, setShareModalProfile] = useState(null);

    const handleShare = async (post) => {
        setShareModalPost(post);
    };

    // COMMENT MANAGEMENT
    const handleDeleteComment = async (postId, commentId) => {
        // OPTIMISTIC PURGE
        setPosts(prev => prev.map(p => {
            if (p._id === postId) {
                const filtered = p.comments.filter(c => c._id !== commentId);
                return { ...p, comments: filtered };
            }
            return p;
        }));

        // CRITICAL SYNC: Update the open Zoom view immediately
        if (selectedPost?._id === postId) {
            setSelectedPost(prev => ({
                ...prev,
                comments: prev.comments.filter(c => c._id !== commentId)
            }));
        }

        try {
            await axios.delete(`/posts/${postId}/comment/${commentId}`);

            cyberDeleteEffect();
        } catch (err) {
            console.error("Failed to delete comment", err);
            fetchPosts(); // Rollback on error
        }
    };

    const handleEditComment = async (postId, commentId, text) => {
        // OPTIMISTIC SYNC
        const syncUpdate = (postsArray) => postsArray.map(p => {
            if (p._id === postId) {
                const updatedComments = p.comments.map(c => c._id === commentId ? { ...c, text } : c);
                return { ...p, comments: updatedComments };
            }
            return p;
        });

        setPosts(prev => syncUpdate(prev));
        if (selectedPost?._id === postId) {
            setSelectedPost(prev => ({
                ...prev,
                comments: prev.comments.map(c => c._id === commentId ? { ...c, text } : c)
            }));
        }

        try {
            const res = await axios.put(`/posts/${postId}/comment/${commentId}`, { text });
            const finalComments = res.data;

            // Final sync with backend data
            setPosts(prev => prev.map(p => p._id === postId ? { ...p, comments: finalComments } : p));
            if (selectedPost?._id === postId) setSelectedPost(prev => ({ ...prev, comments: finalComments }));
        } catch (e) {
            console.error("Failed to edit comment", e);
            fetchPosts(); // Rollback to server state
        }
    };

    const handleDeletePost = async (postId) => {
        // First mark as deleting for animation
        setDeletingPostIds(prev => new Set([...prev, postId]));
        // Wait for animation (500ms)
        await new Promise(resolve => setTimeout(resolve, 500));
        // Now remove from state
        setPosts(prev => prev.filter(p => p._id !== postId));
        setLastDeletedPostId(postId); // Propagate to modals
        // Remove from deleting set
        setDeletingPostIds(prev => {
            const newSet = new Set(prev);
            newSet.delete(postId);
            return newSet;
        });
        try {
            await axios.delete(`/posts/${postId}`);
            cyberDeleteEffect();
        } catch (e) {
            fetchPosts(); // Re-sync on failure
        }
    };

    const viewProfile = async (u) => {
        if (!u) return;

        let target = resolveFullUser(u, users);
        const uid = safeId(u) || safeId(target);
        const uname = (typeof u === 'string' ? u : (target?.username || u?.username || '')).trim().replace(/^@+/, '');

        // If not resolved from memory, construct a provisional user object immediately so modal opens with no delay
        if (!target) {
            if (uid) {
                target = typeof u === 'object' ? { ...u, _id: uid, username: u.username || 'Agent' } : { _id: uid, username: 'Agent' };
            } else if (uname) {
                target = typeof u === 'object' ? { ...u, username: uname } : { username: uname };
            }
        }

        // When navigating to a DIFFERENT profile while one is already open (e.g. tapping a
        // Founder Affiliation link), remember the current one so the Back button returns to it.
        const currentKey = safeId(profileUser) || String(profileUser?.username || '').trim().toLowerCase();
        const targetKey = safeId(target) || String((typeof u === 'string' ? u : target?.username) || '').trim().toLowerCase();
        if (isProfileOpen && profileUser && currentKey && targetKey && currentKey !== targetKey) {
            setProfileNavStack(prev => [...prev, profileUser]);
        }

        React.startTransition(() => {
            if (target) setProfileUser(target);
            setIsProfileOpen(true);
        });

        // Background targeted resolve with cold-start retry & fallback between ID and username lookup
        try {
            let resolvedData = null;
            if (uid) {
                try {
                    const res = await axios.get(`/users/find/${uid}?t=${Date.now()}`, { timeout: 35000, _maxRetries: 4 });
                    resolvedData = res?.data || null;
                } catch (idErr) {
                    if (uname) {
                        const res = await axios.get(`/users/username/${encodeURIComponent(uname)}?t=${Date.now()}`, { timeout: 35000, _maxRetries: 4 });
                        resolvedData = res?.data || null;
                    } else {
                        throw idErr;
                    }
                }
            } else if (uname) {
                const res = await axios.get(`/users/username/${encodeURIComponent(uname)}?t=${Date.now()}`, { timeout: 35000, _maxRetries: 4 });
                resolvedData = res?.data || null;
            }
            if (resolvedData && resolvedData._id) {
                setUsers(prev => {
                    const exists = prev.find(x => isSameId(x._id, resolvedData._id));
                    if (exists) return prev.map(x => isSameId(x._id, resolvedData._id) ? { ...exists, ...resolvedData } : x);
                    return [...prev, resolvedData];
                });
                setProfileUser(prev => (
                    prev && (!prev._id || isSameId(prev._id, resolvedData._id) || (uname && (prev.username || '').toLowerCase() === uname.toLowerCase()))
                        ? { ...prev, ...resolvedData }
                        : prev
                ));
            }
        } catch (err) {
            console.error("Targeted profile fetch error:", err);
        }
    };

    // Back button inside an open profile: step back through the nested profile history
    // (e.g. return to the profile that linked to the one currently shown).
    const goBackProfile = () => {
        const stack = profileNavStack;
        if (!stack.length) return;
        const previous = stack[stack.length - 1];
        setProfileNavStack(stack.slice(0, -1));
        React.startTransition(() => {
            if (previous) setProfileUser(previous);
        });
    };

    useEffect(() => {
        window.__legacyViewProfile = viewProfile;
        return () => {
            delete window.__legacyViewProfile;
        };
    }, [viewProfile]);

    // Keep Render backend warm while the app is open & wake immediately on tab focus
    useEffect(() => {
        if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
        wakeBackend().catch(() => {});
        const onVisible = () => {
            if (document.visibilityState === 'visible') {
                wakeBackend({ force: true }).catch(() => {});
            }
        };
        const keepWarmTimer = setInterval(() => {
            if (document.visibilityState === 'visible') {
                wakeBackend({ force: true }).catch(() => {});
            }
        }, 8 * 60 * 1000);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            clearInterval(keepWarmTimer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, []);

    // Deep-link handling for real-app push notifications (open exact chat / comments / alerts)
    useEffect(() => {
        if (!user || typeof window === 'undefined') return undefined;

        const handleNotificationDeepLink = (rawUrl) => {
            try {
                const parsed = new URL(rawUrl || window.location.href, window.location.origin);
                const openChatId = parsed.searchParams.get('openChat');
                const targetTab = parsed.searchParams.get('tab');
                const openComments = parsed.searchParams.get('openComments') === '1';
                const pid = parsed.searchParams.get('postId');

                if (openChatId) {
                    const matchedUser = usersRef.current?.find(u => isSameId(u._id, openChatId));
                    setChatTarget(matchedUser || { _id: openChatId });
                    setIsChatOpen(true);
                    parsed.searchParams.delete('openChat');
                    window.history.replaceState({}, '', `${parsed.pathname}${parsed.search}`);
                    return;
                }
                if (targetTab === 'alerts') {
                    setActiveTab('alerts');
                    parsed.searchParams.delete('tab');
                    window.history.replaceState({}, '', `${parsed.pathname}${parsed.search}`);
                    return;
                }
                if (openComments && pid) {
                    setCommentsPostId(pid);
                    parsed.searchParams.delete('openComments');
                    parsed.searchParams.delete('postId');
                    window.history.replaceState({}, '', `${parsed.pathname}${parsed.search}`);
                }
            } catch {
                // ignore malformed deep link
            }
        };

        handleNotificationDeepLink(window.location.href);

        const onSwMessage = (event) => {
            if (event?.data?.type === 'LEGACY_PUSH_OPEN' && event.data.url) {
                handleNotificationDeepLink(event.data.url);
            }
        };
        navigator.serviceWorker?.addEventListener?.('message', onSwMessage);
        return () => {
            navigator.serviceWorker?.removeEventListener?.('message', onSwMessage);
        };
    }, [user?._id]);

    // UNIFIED LANGUAGE SYNC (Single source of truth — prevents competing urlLang vs userLang loops)
    useEffect(() => {
        const recentLangSwitch = getRecentManualLanguageSwitch();
        const currentLang = normalizeAppLanguageCode(i18n.resolvedLanguage || i18n.language);
        if (recentLangSwitch) {
            if (currentLang !== recentLangSwitch.lang) {
                applyAppLanguage(recentLangSwitch.lang, { persist: true, markManual: false });
            }
            return;
        }

        const normalizedUrlLang = normalizeAppLanguageCode(urlLang);
        const userLang = normalizeAppLanguageCode(user?.settings?.language);
        const savedLang = normalizeAppLanguageCode(localStorage.getItem('language'));
        const browserLang = normalizeAppLanguageCode(typeof navigator !== 'undefined' ? navigator.language : '');

        const targetLang = isPublicExperience
            ? (normalizedUrlLang || savedLang || browserLang)
            : (userLang || normalizedUrlLang || savedLang || browserLang);

        if (targetLang && SUPPORTED_LANGUAGES.includes(targetLang) && currentLang !== targetLang) {
            applyAppLanguage(targetLang, { persist: true, markManual: false });
        }
    }, [urlLang, user?.settings?.language, isPublicExperience]);

    // AUTO-REQUEST NOTIFICATIONS ON FIRST CLICK REMOVED (User request: too spammy)
    


    // iOS PWA FIX: Blur active inputs, pause polling & mark socket away when app goes to background.
    // Re-sync presence immediately on foreground so members never show phantom "Online" dots.
    useEffect(() => {
        const goBackground = () => {
            if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
                document.activeElement.blur();
            }
            if (user?._id && !isPublicExperience) {
                try { socket.emit('presence_away', user._id); } catch {}
            }
        };

        const goForeground = () => {
            if (document.visibilityState !== 'visible') return;
            if (user?._id && !isPublicExperience) {
                try {
                    if (!socket.connected) socket.connect();
                    socket.emit('join', user._id);
                } catch {}
                axios.put('/users/heartbeat').catch(() => {});
                fetchUsers();
            }
        };

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                goBackground();
            } else {
                goForeground();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('pagehide', goBackground);
        window.addEventListener('pageshow', goForeground);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('pagehide', goBackground);
            window.removeEventListener('pageshow', goForeground);
        };
    }, [user?._id, isPublicExperience]);

    const logout = () => {
        if (user) {
            socket.emit('logout', user._id);
        }
        removeSafeToken();
        localStorage.removeItem('user');
        clearLargeCaches();
        // Do NOT call setUser(null) here. It causes a React re-render crash before the page reloads.
        window.location.replace('/');
    };

    const deleteNotifications = async () => { try { await axios.delete('/users/notifications'); setAlerts([]); setSelectedNotifs([]); const u = { ...user, notifications: [] }; setUser(u); localStorage.setItem('user', JSON.stringify(u)); cyberDeleteEffect(); } catch (e) { } };
    const deleteSingleNotification = async (notifId, e) => {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        try {
            await axios.delete(`/users/notifications/${notifId}`);
            setAlerts(prev => prev.filter(n => n._id !== notifId));
            setUser(prev => {
                if (!prev) return prev;
                const u = { ...prev, notifications: (prev.notifications || []).filter(n => n._id !== notifId) };
                localStorage.setItem('user', JSON.stringify(u));
                return u;
            });
            cyberDeleteEffect();
        } catch (err) {
            console.error('Failed to delete notification', err);
        }
    };
    const deleteSelectedNotifications = async () => {
        if (selectedNotifs.length === 0) return;
        try {
            const notifsToDelete = [...selectedNotifs];
            setAlerts(prev => prev.filter(n => !notifsToDelete.includes(n._id)));
            setSelectedNotifs([]);
            await Promise.all(notifsToDelete.map(id => axios.delete(`/users/notifications/${id}`)));
            setUser(prev => {
                if (!prev) return prev;
                const u = { ...prev, notifications: (prev.notifications || []).filter(n => !notifsToDelete.includes(n._id)) };
                localStorage.setItem('user', JSON.stringify(u));
                return u;
            });
            cyberDeleteEffect();
        } catch (err) {
            console.error('Failed to delete selected notifications', err);
        }
    };

    // Optimization: memoize feed calculation to avoid flickering & re-running heavy filters
    const preloadedProfilePosts = useMemo(() => {
        if (!profileUser) return [];
        const targetId = profileUser._id ? String(profileUser._id) : null;
        const targetUsername = (profileUser.username || '').trim().replace(/^@+/, '').toLowerCase();
        if (!targetId && !targetUsername) return [];
        return posts.filter(p => {
            if (p.isStory === true || String(p.isStory) === 'true') return false;
            const authorId = String(p.author?._id || p.author || '');
            const reposterId = String(p.repostedBy?._id || p.repostedBy || '');
            if (targetId) {
                return authorId === targetId || (p.isRepost && reposterId === targetId);
            }
            const authorName = (p.author?.username || p.username || '').trim().replace(/^@+/, '').toLowerCase();
            const reposterName = (p.repostedBy?.username || '').trim().replace(/^@+/, '').toLowerCase();
            return (authorName && (authorName === targetUsername || authorName.replace(/\s+/g, '') === targetUsername.replace(/\s+/g, '')))
                || (p.isRepost && reposterName && (reposterName === targetUsername || reposterName.replace(/\s+/g, '') === targetUsername.replace(/\s+/g, '')));
        });
    }, [posts, profileUser?._id, profileUser?.username]);

    // IF DIRECT LINK TO PUBLIC WEBSITE VIEWER
    if (publicSiteUsername) {
        if (publicUserLoading) {
            return <div className="min-h-screen w-full bg-[#050505] flex items-center justify-center">
                <PlatformLoadingPanel label={t('LOADING_EXPERIENCE', 'LOCATING PLATFORM...')} compact />
            </div>;
        }

        if (!publicUser || !publicUser.settings) {
            return <div className="min-h-screen w-full bg-[#09090b] flex items-center justify-center text-white font-bold">
                Website not found.
            </div>;
        }
        
        let websites = [];
        if (publicUser.settings.businessWebsites && Array.isArray(publicUser.settings.businessWebsites)) {
            // DO NOT filter by isDraft here, because the publicSiteIndex corresponds to the original array index!
            websites = publicUser.settings.businessWebsites;
        } else if (publicUser.settings.businessWebsite) {
            websites = [publicUser.settings.businessWebsite];
        }

        const siteConfig = websites[parseInt(publicSiteIndex) || 0];
        const isOwner = user && publicUser && (user._id === publicUser._id || user.username === publicUser.username || String(user._id) === String(publicUser._id));

        if (!siteConfig) {
            return <div className="min-h-screen w-full bg-[#09090b] flex flex-col items-center justify-center text-center gap-4 p-6">
                <Icons.Globe className="w-16 h-16 text-white/10" />
                <h2 className="text-xl font-black text-white uppercase tracking-widest">Website Unavailable</h2>
                <p className="text-sm text-gray-500 max-w-sm leading-relaxed">This website configuration was not found. Please ensure the link is correct.</p>
            </div>;
        }

        if (siteConfig.isDraft && !isOwner) {
            return <div className="min-h-screen w-full bg-[#09090b] flex flex-col items-center justify-center text-center gap-4 p-6">
                <Icons.Globe className="w-16 h-16 text-white/10" />
                <h2 className="text-xl font-black text-white uppercase tracking-widest">Under Construction</h2>
                <p className="text-sm text-gray-500 max-w-sm leading-relaxed">This website is currently marked as a draft and is only visible to its creator.</p>
            </div>;
        }

        return <PublicWebsiteViewer config={siteConfig} />;
    }

    // IF DIRECT LINK TO COMMENT VIEW - Moved here to prevent hook order violations
    if (viewPostId) {
        return <CommentView postId={viewPostId} user={user} allUsers={allUsers} onClose={() => {
            const params = new URLSearchParams(window.location.search);
            params.delete('postId');
            const nextSearch = params.toString();
            window.history.pushState({}, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`);
            syncUrlState();
        }} onViewProfile={(u) => navigatePublicProfile(u.username || u._id)} />;
    }

    // IF DIRECT LINK TO PUBLIC PROFILE
    if (publicProfileUsername) {
        return (
            <PublicProfileLinktree 
                username={publicProfileUsername} 
                publicUser={publicUser} 
                publicPosts={publicPosts} 
                loadingUser={publicUserLoading}
                loadingPosts={publicPostsLoading}
                postsReady={publicPostsReady}
                userError={publicUserError}
                onRetry={() => setPublicProfileRetryTick(n => n + 1)}
                user={user}
                onClose={() => {
                    const params = new URLSearchParams(window.location.search);
                    params.delete('profile');
                    const nextSearch = params.toString();
                    // Clear /@username if present
                    let nextPath = window.location.pathname;
                    if (nextPath.startsWith('/@')) {
                        nextPath = '/';
                    }
                    window.history.pushState({}, '', `${nextPath}${nextSearch ? `?${nextSearch}` : ''}`);
                    syncUrlState();
                }}
                onNavigateProfile={navigatePublicProfile}
                onOpenPost={openPublicPost}
                t={t}
            />
        );
    }

    return (
        <div className={`app-container ${batterySaver ? 'battery-saver-mode' : ''}`}>
            <LaunchSplash logoSrc={ASSET_PATHS.logo} />
            {!user ? (
                <>
                    <div
                        className="fixed inset-0 bg-[var(--app-bg)] flex flex-col items-center overflow-y-auto overflow-x-hidden overscroll-contain px-3.5 sm:px-4"
                        data-dark-surface="true"
                        style={{
                            paddingTop: 'max(18px, calc(env(safe-area-inset-top, 0px) + 12px))',
                            paddingBottom: 'max(28px, calc(env(safe-area-inset-bottom, 0px) + 18px))',
                        }}
                    >
                    {/* CINEMATIC ANCIENT GREEK BACKGROUND */}
                    <div className="fixed inset-0 overflow-hidden pointer-events-none z-0 bg-black">
                        {/* Greek base image (Santorini) — always visible even if the video is slow or blocked */}
                        <img
                            src="https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=2000&q=80"
                            alt=""
                            loading="eager"
                            fetchPriority="high"
                            decoding="async"
                            className="absolute inset-0 w-full h-full object-cover"
                        />
                        {/* Live Greece (Santorini) video fades in only once it can actually play */}
                        <video
                            autoPlay
                            loop
                            muted
                            playsInline
                            preload="auto"
                            onPlaying={(e) => { e.currentTarget.style.opacity = '1'; }}
                            className="absolute inset-0 w-full h-full object-cover opacity-0 transition-opacity duration-1000"
                        >
                            <source src="https://cdn.pixabay.com/video/2020/06/27/43232-435970476_large.mp4" type="video/mp4" />
                        </video>
                        {/* Light readability scrim — keeps the Greek view clearly visible */}
                        <div
                            className="absolute inset-0"
                            style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.22) 46%, rgba(0,0,0,0.72) 100%)' }}
                        />
                    </div>

                    {/* MAIN AUTH CARD (clean liquid glass over the live view) */}
                    <div className="relative w-full max-w-[432px] mx-auto z-10 my-auto">
                        <div
                            className="relative rounded-[26px] overflow-hidden border border-white/12 backdrop-blur-2xl"
                            style={{ background: 'linear-gradient(165deg, rgba(22,22,26,0.52) 0%, rgba(10,10,13,0.66) 50%, rgba(4,4,6,0.82) 100%)' }}
                        >

                            <div
                                className="relative p-5 sm:p-7 pb-6 overflow-y-auto no-scrollbar"
                                style={{
                                    maxHeight: 'calc(100dvh - max(36px, calc(env(safe-area-inset-top, 0px) + env(safe-area-inset-bottom, 0px) + 32px)))',
                                }}
                            >
                                {/* LOGO & HEADER */}
                                <div className="flex flex-col items-center mb-5 relative">
                                    <div className="relative flex justify-center items-center w-full h-14 sm:h-16 overflow-hidden mb-1">
                                        <img
                                            src={ASSET_PATHS.logo}
                                            alt="Legacy"
                                            className={`h-44 sm:h-48 w-auto max-w-none object-contain ${authLoading ? 'opacity-50' : 'opacity-100'}`}
                                            decoding="async"
                                            fetchPriority="high"
                                            loading="eager"
                                        />
                                    </div>
                                    <div className="mt-3 flex items-center justify-center gap-2.5 w-full">
                                        <span className="h-[1px] w-6 bg-white/15" />
                                        <span className="text-[10px] font-semibold uppercase tracking-[0.32em] text-white/55">
                                            {authMode === 'login' ? 'Welcome back' : authMode === 'register' ? 'Create account' : authMode === 'forgot' ? 'Reset access' : 'New password'}
                                        </span>
                                        <span className="h-[1px] w-6 bg-white/15" />
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    {authMode === 'login' && (
                                        <form onSubmit={(e) => { e.preventDefault(); /* login logic handled by button onClick */ }}>
                                            <div className="relative group mb-3">
                                                <Icons.Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#ff5a3c]/80 group-focus-within:text-[#ff5a3c] transition-colors duration-150 z-20 pointer-events-none" />
                                                <input type="email" placeholder="Email address" id="l-email" name="l-email" aria-label="Email address" value={formData.email} onChange={handleAuthInputChange} className="relative w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.09] border border-white/12 focus:border-white/35 rounded-[12px] py-3.5 pl-11 pr-4 text-white text-sm font-medium outline-none placeholder:text-white/40 transition-colors duration-150 z-10" />
                                            </div>
                                            <div className="relative group mb-3">
                                                <Icons.Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#ff5a3c]/80 group-focus-within:text-[#ff5a3c] transition-colors duration-150 z-20 pointer-events-none" />
                                                <input type={showPassword ? "text" : "password"} placeholder="Password" id="l-password" name="l-password" aria-label="Password" value={formData.password} onChange={handleAuthInputChange} className="relative w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.09] border border-white/12 focus:border-white/35 rounded-[12px] py-3.5 pl-11 pr-11 text-white text-sm font-medium outline-none placeholder:text-white/40 transition-colors duration-150 z-10" />
                                                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-white/50 hover:text-white transition-colors z-20 cursor-pointer">
                                                    {showPassword ? <Icons.EyeOff className="w-4 h-4" /> : <Icons.Eye className="w-4 h-4" />}
                                                </button>
                                            </div>
                                            
                                            {authError && (
                                                <div className="mb-3 p-3 rounded-[10px] bg-white/[0.06] border border-white/12 flex items-center gap-3">
                                                    <Icons.AlertCircle className="w-4 h-4 text-white/80 shrink-0" />
                                                    <span className="text-white/70 text-[10.5px] font-bold uppercase tracking-wider leading-tight">{authError}</span>
                                                </div>
                                            )}

                                            <button type="button" disabled={authLoading} onClick={async () => {
                                                if (!formData.email || !formData.password) {
                                                    playCyberSFX('cyber_error');
                                                    setAuthError('Email and Password are required.');
                                                    return;
                                                }
                                                setAuthLoading(true);
                                                setAuthError('');
                                                try {
                                                    const res = await axios.post('/auth/login', { email: formData.email.trim().toLowerCase(), password: formData.password });
                                                    try {
                                                        setSafeToken(res.data.token);
                                                    } catch(e) {
                                                        if (e.name === 'QuotaExceededError' || e.message?.toLowerCase()?.includes('quota')) {
                                                              try {
                                                                  clearLargeCaches();
                                                                  setSafeToken(res.data.token);
                                                              } catch(err) {}
                                                          }
                                                    }
                                                    commitAuthenticatedUser(res.data.user);
                                                } catch (e) {
                                                    playCyberSFX('cyber_error');
                                                    if (e.response) {
                                                        setAuthError(e.response?.data?.message || 'Invalid clearance codes or account not found.');
                                                    } else {
                                                        setAuthError('Local Error: ' + (e.message || 'Unknown error. Check Private Browsing or Cookies.'));
                                                    }
                                                    setAuthLoading(false);
                                                } 
                                            }} className="mt-2 w-full relative overflow-hidden rounded-[12px] py-3.5 flex items-center justify-center gap-3 font-bold text-sm uppercase tracking-[0.2em] disabled:opacity-40 bg-gradient-to-b from-[#9e0b0f] to-[#6e0508] hover:from-[#b01015] hover:to-[#7f070a] active:scale-[0.99] text-white border border-[#c91c22]/55 shadow-none transition-all duration-150 cursor-pointer">

                                                {authLoading ? (
                                                    <div className="w-5 h-5 text-white">
                                                        <Icons.Loader />
                                                    </div>
                                                ) : <span className="relative">SIGN IN</span>}
                                            </button>
                                            <div className="flex justify-between items-center text-xs px-1 pt-3 font-bold tracking-wide">
                                                 <button type="button" onClick={() => { playCyberSFX('cyber_open'); setShowPaywall(true); }} className="cursor-pointer hover:text-white/80 transition-colors bg-transparent border-none outline-none p-0 font-bold text-white uppercase tracking-[0.14em] text-[10px]">Create Account</button>
                                                 <button type="button" onClick={() => { handleAuthModeChange('forgot'); setFormData({ email: '', password: '', username: '' }); }} className="cursor-pointer hover:text-white/80 transition-colors bg-transparent border-none outline-none p-0 font-bold text-white uppercase tracking-[0.14em] text-[10px]">Forgot Password?</button>
                                            </div>
                                        </form>
                                    )}
                                    {authMode === 'register' && (
                                        <div className="space-y-3">
                                            {/* Interactive Avatar Picker */}
                                            <div className="flex flex-col items-center pb-1">
                                                <button
                                                    type="button"
                                                    onClick={() => registerFileRef.current?.click()}
                                                    className="relative group cursor-pointer bg-transparent border-none p-0 focus:outline-none"
                                                    aria-label="Upload profile photo"
                                                >
                                                    <div
                                                        className="w-[84px] h-[84px] rounded-full p-[2.5px] transition-transform duration-150 group-hover:scale-[1.03] group-active:scale-[0.97]"
                                                        style={{
                                                            background: registerPreview
                                                                ? 'linear-gradient(135deg, #ff3b14 0%, #991b1b 50%, rgba(255,255,255,0.3) 100%)'
                                                                : 'linear-gradient(135deg, rgba(255,255,255,0.22), rgba(255,255,255,0.06))',
                                                        }}
                                                    >
                                                        <div className="w-full h-full rounded-full bg-[#111013] overflow-hidden flex items-center justify-center">
                                                            {registerPreview ? (
                                                                <img src={registerPreview} alt="" className="w-full h-full object-cover" />
                                                            ) : (
                                                                <Icons.User className="w-8 h-8 text-white/35 group-hover:text-white/60 transition-colors" />
                                                            )}
                                                        </div>
                                                    </div>
                                                    <span className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-white text-black border-[2.5px] border-[#11090c] flex items-center justify-center shadow-md">
                                                        <Icons.Camera className="w-3.5 h-3.5" />
                                                    </span>
                                                </button>
                                                <span className="mt-2 text-[11px] font-medium text-white/50">
                                                    {registerPreview ? 'Tap to change photo' : 'Add profile photo'}
                                                </span>
                                                <input type="file" ref={registerFileRef} hidden accept="image/*" onChange={(e) => { const file = e.target.files[0]; if (file) setRegisterPreview(URL.createObjectURL(file)); }} />
                                            </div>

                                            <div className="space-y-2.5">
                                                <div className="relative group">
                                                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/45 group-focus-within:text-white/80 font-mono text-[14.5px] pointer-events-none transition-colors">@</span>
                                                    <input
                                                        type="text"
                                                        placeholder="Username"
                                                        id="r-username"
                                                        name="r-username"
                                                        aria-label="Username"
                                                        value={formData.username}
                                                        maxLength={19}
                                                        onChange={(e) => { if (e.target.value.length <= 19) handleAuthInputChange(e); }}
                                                        className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.09] border border-white/12 focus:border-white/35 rounded-[12px] py-3 pl-9 pr-12 text-white text-[15px] sm:text-[14px] font-medium outline-none placeholder:text-white/40 transition-colors duration-150"
                                                    />
                                                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[10.5px] font-mono text-white/35 tabular-nums pointer-events-none">
                                                        {(formData.username || '').length}/19
                                                    </span>
                                                </div>

                                                <div className="relative group">
                                                    <Icons.Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#ff5a3c]/80 group-focus-within:text-[#ff5a3c] transition-colors duration-150 pointer-events-none" />
                                                    <input
                                                        type="email"
                                                        placeholder="Email address"
                                                        id="r-email"
                                                        name="r-email"
                                                        aria-label="Email address"
                                                        value={formData.email}
                                                        onChange={handleAuthInputChange}
                                                        className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.09] border border-white/12 focus:border-white/35 rounded-[12px] py-3 pl-10 pr-4 text-white text-[15px] sm:text-[14px] font-medium outline-none placeholder:text-white/40 transition-colors duration-150"
                                                    />
                                                </div>

                                                <div className="relative group">
                                                    <Icons.Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#ff5a3c]/80 group-focus-within:text-[#ff5a3c] transition-colors duration-150 pointer-events-none" />
                                                    <input
                                                        type={showPassword ? "text" : "password"}
                                                        placeholder="Password"
                                                        id="r-password"
                                                        name="r-password"
                                                        aria-label="Password"
                                                        value={formData.password}
                                                        onChange={handleAuthInputChange}
                                                        className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.09] border border-white/12 focus:border-white/35 rounded-[12px] py-3 pl-10 pr-11 text-white text-[15px] sm:text-[14px] font-medium outline-none placeholder:text-white/40 transition-colors duration-150"
                                                    />
                                                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/45 hover:text-white transition-colors cursor-pointer">
                                                        {showPassword ? <Icons.EyeOff className="w-4 h-4" /> : <Icons.Eye className="w-4 h-4" />}
                                                    </button>
                                                </div>

                                                <div className="relative group">
                                                    <textarea
                                                        placeholder="Short bio (optional)"
                                                        id="r-bio"
                                                        name="r-bio"
                                                        aria-label="Bio"
                                                        value={formData.bio || ''}
                                                        onChange={handleAuthInputChange}
                                                        maxLength={500}
                                                        className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.09] border border-white/12 focus:border-white/35 rounded-[12px] py-2.5 px-3.5 pb-6 text-white text-[14.5px] sm:text-[13.5px] font-normal outline-none placeholder:text-white/40 resize-none h-[72px] transition-colors duration-150 leading-[1.45]"
                                                    />
                                                    <div className="absolute bottom-2 right-3 text-[10px] font-mono text-white/35 tabular-nums pointer-events-none">{(formData.bio || '').length}/500</div>
                                                </div>
                                            </div>

                                            <div className="pt-0.5 space-y-1.5">
                                                <label className="text-[11px] font-semibold text-white/60 px-0.5 block">Language</label>
                                                <div className="grid grid-cols-4 gap-1.5">
                                                    {[
                                                        { code: 'en', label: 'EN', full: 'English' },
                                                        { code: 'el', label: 'EL', full: 'Ελληνικά' },
                                                        { code: 'de', label: 'DE', full: 'Deutsch' },
                                                        { code: 'fr', label: 'FR', full: 'Français' },
                                                        { code: 'es', label: 'ES', full: 'Español' },
                                                        { code: 'ru', label: 'RU', full: 'Русский' },
                                                        { code: 'tr', label: 'TR', full: 'Türkçe' },
                                                        { code: 'cy', label: 'CY', full: 'Cypriot' }
                                                    ].map(lang => (
                                                        <button
                                                            key={lang.code}
                                                            type="button"
                                                            title={lang.full}
                                                            onClick={() => {
                                                                setFormData(prev => ({ ...prev, language: lang.code }));
                                                                applyAppLanguage(lang.code, { persist: true, markManual: true });
                                                            }}
                                                            className={`flex flex-col items-center justify-center py-2 px-1 rounded-[12px] border transition-all duration-150 cursor-pointer active:scale-95 ${
                                                                formData.language === lang.code
                                                                    ? 'border-[#ef4444]/70 bg-[#dc2626] text-white'
                                                                    : 'border-white/12 bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white'
                                                            }`}
                                                        >
                                                            <span className="text-[11px] font-bold tracking-wider">{lang.label}</span>
                                                            <span className="text-[8.5px] font-medium opacity-80 truncate max-w-full">{lang.full}</span>
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            {authError && (
                                                <div className="p-3 rounded-[12px] bg-white/[0.06] border border-white/12 flex items-center gap-2.5">
                                                    <Icons.AlertCircle className="w-4 h-4 text-white/80 shrink-0" />
                                                    <span className="text-white/70 text-[12px] font-medium leading-snug">{authError}</span>
                                                </div>
                                            )}

                                            <button type="button" disabled={authLoading} onClick={async () => {
                                                if (!formData.email || !formData.password || !formData.username) {
                                                    playCyberSFX('cyber_error');
                                                    setAuthError('Email, Password, and Username are required.');
                                                    return;
                                                }
                                                setAuthLoading(true);
                                                setAuthError('');
                                                try {
                                                    const fd = new FormData();
                                                    fd.append('username', formData.username?.trim());
                                                    fd.append('email', formData.email?.trim());
                                                    fd.append('password', formData.password);
                                                    if (formData.bio !== undefined) fd.append('bio', formData.bio.trim());
                                                    fd.append('language', formData.language || 'en');
                                                    fd.append('theme', '#ffd700'); // Always use default theme
                                                    if (registerFileRef.current.files[0]) fd.append('image', registerFileRef.current.files[0]);
                                                    const res = await axios.post('/auth/register', fd);
                                                    try {
        setSafeToken(res.data.token);
    } catch(e) {
        if (e.name === 'QuotaExceededError' || e.message?.toLowerCase()?.includes('quota')) {
              try {
                  clearLargeCaches();
                  setSafeToken(res.data.token);
              } catch(err) {}
          }
    }
                                                    if (formData.language) localStorage.setItem('language', formData.language);
                                                    localStorage.setItem('themeColor', '#ffd700');
                                                    commitAuthenticatedUser(res.data.user);
                                                } catch (e) {
                                                    playCyberSFX('cyber_error');
                                                    setAuthError(e.response?.data?.message || e.response?.data || 'Account creation failed.');
                                                    setAuthLoading(false);
                                                } 
                                            }} className="mt-1 w-full rounded-full py-3.5 flex items-center justify-center gap-2 font-bold text-[14px] tracking-[-0.01em] disabled:opacity-40 bg-gradient-to-b from-[#dc2626] to-[#991b1b] hover:from-[#ef4444] hover:to-[#b91c1c] text-white border border-white/15 active:scale-[0.985] transition-all duration-150 cursor-pointer">
                                                {authLoading ? (
                                                    <Icons.Loader className="w-5 h-5 text-white animate-spin" />
                                                ) : (
                                                    <>
                                                        <span>Create account</span>
                                                        <Icons.ArrowRight className="w-4 h-4" />
                                                    </>
                                                )}
                                            </button>
                                            <button type="button" className="w-full text-[12.5px] text-white/75 cursor-pointer text-center pt-1 font-semibold hover:text-white transition-colors bg-transparent border-none outline-none" onClick={() => handleAuthModeChange('login')}>Back to sign in</button>
                                        </div>
                                    )}
                                    {authMode === 'forgot' && (
                                        <form onSubmit={(e) => { e.preventDefault(); /* submit handled by button */ }}>
                                            <p className="text-xs text-white/85 mb-2 text-center leading-relaxed">Enter your email address to receive a secure password reset link.</p>
                                            <div className="relative group mb-3">
                                                <Icons.Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#ff5a3c]/80 group-focus-within:text-[#ff5a3c] transition-colors duration-300 z-20 pointer-events-none" />
                                                <input type="email" placeholder="Email Address" id="f-email" name="f-email" aria-label="Email Address" value={formData.email} onChange={handleAuthInputChange} className="relative w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.09] border border-white/12 focus:border-white/35 rounded-[12px] py-4 pl-11 pr-4 text-white text-sm font-medium outline-none placeholder:text-white/30 transition-all duration-300 z-10" />
                                            </div>

                                            {authError && (
                                                <div className="mb-3 p-3 rounded-xl bg-white/[0.06] border border-white/12 flex items-center gap-3">
                                                    <Icons.AlertCircle className="w-4 h-4 text-white/80 shrink-0" />
                                                    <span className="text-white/70 text-[10px] font-black uppercase tracking-widest leading-tight">{authError}</span>
                                                </div>
                                            )}

                                            <button type="button" disabled={authLoading} onClick={async () => {
                                                if (!formData.email) {
                                                    setAuthError('Email is required.');
                                                    return;
                                                }
                                                setAuthLoading(true);
                                                setAuthError('');
                                                try {
                                                    const res = await axios.post('/auth/forgot-password', { email: formData.email.trim().toLowerCase() });
                                                    if (res.data.success && res.data.message.includes('missing')) {
                                                        addToast('Email system is currently disabled on the server. Please contact support.', 'error');
                                                    } else {
                                                        addToast('Password reset link sent! Check your email.', 'success');
                                                        setTimeout(() => setAuthMode('login'), 3000);
                                                    }
                                                } catch (e) {
                                                    setAuthError(e.response?.data?.message || 'Failed to send reset link.');
                                                } finally { setAuthLoading(false); }
                                            }} className="mt-2 w-full rounded-2xl py-3.5 flex items-center justify-center gap-3 font-bold text-sm uppercase tracking-[0.18em] disabled:opacity-40 bg-gradient-to-b from-[#9e0b0f] to-[#6e0508] hover:from-[#b01015] hover:to-[#7f070a] border border-[#c91c22]/55 text-white active:scale-[0.99] transition-all duration-150 cursor-pointer">
                                                {authLoading ? (
                                                    <div className="w-5 h-5 text-white">
                                                        <Icons.Loader />
                                                    </div>
                                                ) : <span>SEND RESET LINK</span>}
                                            </button>
                                             <button type="button" className="w-full text-xs text-white cursor-pointer text-center pt-1 font-bold hover:text-white/80 transition-colors bg-transparent border-none outline-none" onClick={() => handleAuthModeChange('login')}>BACK TO LOGIN</button>
                                        </form>
                                    )}
                                    {authMode === 'reset' && (
                                        <form onSubmit={(e) => { e.preventDefault(); }}>
                                            <p className="text-xs text-white/85 mb-2 text-center leading-relaxed">Enter your new clearance codes.</p>
                                            <div className="relative group mb-3">
                                                <Icons.Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#ff5a3c]/80 group-focus-within:text-[#ff5a3c] transition-colors duration-300 z-20 pointer-events-none" />
                                                <input type={showPassword ? "text" : "password"} placeholder="New Password" id="r-password" name="r-password" aria-label="New Password" value={formData.password} onChange={handleAuthInputChange} className="relative w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.09] border border-white/12 focus:border-white/35 rounded-[12px] py-4 pl-11 pr-11 text-white text-sm font-medium outline-none placeholder:text-white/30 transition-all duration-300 z-10" />
                                                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-white/40 hover:text-white transition-colors z-20">
                                                    {showPassword ? <Icons.EyeOff className="w-4 h-4" /> : <Icons.Eye className="w-4 h-4" />}
                                                </button>
                                            </div>

                                            {authError && (
                                                <div className="mb-3 p-3 rounded-xl bg-white/[0.06] border border-white/12 flex items-center gap-3">
                                                    <Icons.AlertCircle className="w-4 h-4 text-white/80 shrink-0" />
                                                    <span className="text-white/70 text-[10px] font-black uppercase tracking-widest leading-tight">{authError}</span>
                                                </div>
                                            )}

                                            <button type="button" disabled={authLoading} onClick={async () => {
                                                if (!formData.password) {
                                                    setAuthError('New password is required.');
                                                    return;
                                                }
                                                setAuthLoading(true);
                                                setAuthError('');
                                                try {
                                                    const searchParams = new URLSearchParams(window.location.search);
                                                    const res = await axios.post('/auth/reset-password', { token: searchParams.get('token'), newPassword: formData.password });
                                                    setAuthError('Password reset successful! Redirecting...');
                                                    setTimeout(() => { window.location.href = '/'; }, 2000);
                                                } catch (e) {
                                                    setAuthError(e.response?.data?.message || 'Failed to reset password. Link may be expired.');
                                                } finally { setAuthLoading(false); }
                                            }} className="mt-2 w-full rounded-2xl py-3.5 flex items-center justify-center gap-3 font-bold text-sm uppercase tracking-[0.18em] disabled:opacity-40 bg-gradient-to-b from-[#9e0b0f] to-[#6e0508] hover:from-[#b01015] hover:to-[#7f070a] border border-[#c91c22]/55 text-white active:scale-[0.99] transition-all duration-150 cursor-pointer">
                                                {authLoading ? (
                                                    <div className="w-5 h-5 text-white">
                                                        <Icons.Loader />
                                                    </div>
                                                ) : <span>UPDATE PASSWORD</span>}
                                            </button>
                                            <button type="button" className="mt-3.5 w-full text-xs text-white cursor-pointer text-center pt-1 font-bold hover:text-white/80 transition-colors bg-transparent border-none outline-none" onClick={() => { window.location.href = '/'; }}>BACK TO LOGIN</button>
                                        </form>
                                    )}
                                </div>

                                {/* IPHONE / IOS PWA INSTALL BANNER BUTTON */}
                                <div className="mt-4 pt-4 border-t border-white/10 flex flex-col items-center">
                                    <button
                                        type="button"
                                        onClick={() => { playCyberSFX('cyber_open'); setShowIosInstallModal(true); }}
                                        className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[12px] bg-white/[0.05] hover:bg-white/[0.09] border border-white/12 hover:border-white/25 transition-colors duration-150 group cursor-pointer"
                                    >
                                        <div className="flex items-center gap-2.5">
                                            <div className="w-8 h-8 rounded-[9px] bg-white/[0.08] border border-white/15 text-white/80 flex items-center justify-center shrink-0">
                                                {/* Plus Icon */}
                                                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                                                    <line x1="12" y1="5" x2="12" y2="19" />
                                                    <line x1="5" y1="12" x2="19" y2="12" />
                                                </svg>
                                            </div>
                                            <div className="text-left">
                                                <div className="text-[11px] font-bold text-white tracking-wide flex items-center gap-2">
                                                    ADD TO HOME SCREEN
                                                    <span className="px-1.5 py-0.5 rounded-[4px] bg-white/10 text-white/70 text-[8px] font-bold tracking-widest uppercase">iOS / ANDROID</span>
                                                </div>
                                                <div className="text-[9.5px] text-white/40 font-medium mt-0.5">Tap for 3-step installation instructions</div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 text-[10px] font-bold text-white/50 group-hover:text-white/90 group-hover:translate-x-0.5 transition-all">
                                            <span>Guide</span>
                                            <Icons.ChevronRight className="w-3.5 h-3.5" />
                                        </div>
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* SIGNATURE FOOTER */}
                        <div className="mt-8 text-center flex flex-col items-center justify-center select-none relative group px-2">
                            {/* Stylized Calligraphy Signature */}
                            <div className="relative inline-flex flex-col items-center">
                                <span className="text-3xl sm:text-4xl text-white hover:opacity-90 transition-opacity duration-300" style={{ fontFamily: "'Great Vibes', cursive", fontWeight: 400 }}>
                                    Made in Greece
                                </span>
                            </div>

                            {/* Taglines */}
                            <div className="mt-4 flex flex-col items-center gap-1.5 max-w-[360px]">
                                <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.22em] text-white/80">
                                    The Premium Social & Wealth Network
                                </div>
                                <div className="text-[9px] sm:text-[9.5px] font-semibold uppercase tracking-[0.28em] text-white/45">
                                    Global Elite Community
                                </div>
                                <div className="mt-1 text-[8px] font-mono tracking-[0.35em] uppercase text-white/30">
                                    LEGACY © 2026 • ALL RIGHTS RESERVED
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* IPHONE / IOS PWA INSTALLATION MODAL */}
                <IosInstallModal
                    isOpen={showIosInstallModal}
                    onClose={() => setShowIosInstallModal(false)}
                />

                {/* PAYWALL MODAL */}
                {showPaywall && (
                    <div
                        className="fixed inset-0 z-[5000] flex items-center justify-center px-3 sm:px-4 bg-black/85 backdrop-blur-xl overflow-y-auto overscroll-contain"
                        style={{
                            paddingTop: 'max(16px, calc(env(safe-area-inset-top, 0px) + 12px))',
                            paddingBottom: 'max(16px, calc(env(safe-area-inset-bottom, 0px) + 12px))',
                        }}
                    >
                        <div
                            className="relative my-auto bg-[#0c0708] border border-[#7f090d]/55 rounded-[22px] max-w-[400px] w-full overflow-y-auto no-scrollbar"
                            style={{
                                maxHeight: 'calc(100dvh - max(32px, calc(env(safe-area-inset-top, 0px) + env(safe-area-inset-bottom, 0px) + 24px)))',
                            }}
                        >
                            <div className="relative p-5 sm:p-7 text-center flex flex-col items-center">
                                {/* Icon */}
                                <div className="w-11 h-11 sm:w-14 sm:h-14 bg-[#6e0508]/35 rounded-xl flex items-center justify-center mb-3 sm:mb-4 border border-[#9e0b0f]/55 shrink-0">
                                    <Icons.Lock className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                                </div>
                                
                                <h2 className="text-base sm:text-[22px] font-bold text-white uppercase tracking-[0.18em] mb-1 shrink-0">Exclusive Network</h2>
                                <div className="text-[9px] sm:text-[11px] text-[#c97a7d] uppercase tracking-[0.25em] font-semibold mb-4 sm:mb-5 shrink-0">Legacy Membership</div>
                                
                                {/* Features List */}
                                <div className="w-full bg-white/[0.03] border border-white/10 rounded-2xl p-4 sm:p-5 mb-4 sm:mb-5 text-left space-y-3 relative overflow-hidden shrink-0">
                                    {[
                                        { title: "Private Members Network", desc: "An elite social ecosystem designed strictly for verified individuals." },
                                        { title: "Strategic Insights", desc: "Curated knowledge and high-value strategies reserved for the inner circle." },
                                        { title: "Daily Missions & Rankings", desc: "Complete strategic missions to build your streak and rank up." },
                                        { title: "Website Builder", desc: "Entrepreneurs can launch their own high-end custom websites." },
                                        { title: "Encrypted P2P Comms", desc: "Secure chat, verified badge, and elite inner circle access." }
                                    ].map((feature, i) => (
                                        <div key={i} className="flex items-start gap-3 relative z-10">
                                            <div className="mt-0.5 shrink-0"><Icons.Check className="w-4 h-4 text-white" strokeWidth={2.5} /></div>
                                            <div>
                                                <div className="text-[11px] sm:text-[12px] text-white font-bold tracking-wider uppercase">{feature.title}</div>
                                                <div className="text-[10px] sm:text-[11px] text-white/50 leading-relaxed mt-0.5 font-medium">{feature.desc}</div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                
                                {/* Price Card */}
                                <div className="w-full border border-white/[0.12] bg-white/[0.03] rounded-2xl p-3.5 sm:p-4 mb-4 sm:mb-5 shrink-0">
                                    <div className="text-xl sm:text-3xl font-bold text-white flex items-center justify-center gap-2">
                                        49€ 
                                        <span className="text-[10px] sm:text-[11px] text-white/50 uppercase tracking-widest mt-1">/ MONTH</span>
                                    </div>
                                </div>
                                
                                {/* CTA Button */}
                                <button onClick={() => window.location.href = "https://buy.stripe.com/aFaaEX81B2Fs1gI36Y6Na07"} className="w-full rounded-2xl py-3.5 flex items-center justify-center gap-3 font-bold text-sm uppercase tracking-[0.18em] bg-gradient-to-b from-[#9e0b0f] to-[#6e0508] hover:from-[#b01015] hover:to-[#7f070a] border border-[#c91c22]/55 text-white active:scale-[0.99] transition-all duration-150 cursor-pointer mb-4">
                                    <span>Unlock Access</span>
                                </button>
                                
                                <button onClick={() => { playCyberSFX('cyber_close'); setShowPaywall(false); }} className="text-[11px] text-white/60 uppercase tracking-[0.2em] font-semibold hover:text-white transition-colors pb-1 shrink-0 cursor-pointer">
                                    Return to Login
                                </button>
                            </div>
                        </div>
                    </div>
                )}
                </>
            ) : (
                <div className="fixed inset-0 w-full h-full bg-[var(--app-bg)] text-[var(--app-text)] font-sans overflow-hidden flex flex-col">
                    <div className="fixed inset-0 z-0 pointer-events-none" style={{ backgroundColor: 'var(--app-bg)' }}></div>
                    <div id="app-content" className="flex-1 overflow-hidden relative flex flex-col lg:flex-row lg:justify-center min-h-0 w-full">
                        {/* DESKTOP LEFT NAVIGATION RAIL (mounted ONLY >= 1024px so mobile/F12 has zero hidden DOM) */}
                        {desktopMode.lg && (
                        <aside className="flex w-[228px] xl:w-[248px] shrink-0 h-full border-r border-[var(--app-border)] bg-[var(--app-bg)] flex-col justify-between px-4 py-5 select-none z-20">
                            <div className="flex flex-col gap-5 min-h-0 overflow-y-auto no-scrollbar">
                                {/* Clean Brand Logo */}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setActiveTab('home');
                                        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                                    }}
                                    className="h-[34px] w-[108px] overflow-hidden flex items-center justify-start cursor-pointer px-2"
                                    aria-label="Legacy Home"
                                >
                                    <img src={ASSET_PATHS.logo} alt="Legacy" className="h-[104px] w-[104px] max-w-none object-contain" decoding="sync" loading="eager" />
                                </button>

                                {/* Nav Links (plain clean white Inter text) */}
                                <nav className="flex flex-col gap-1">
                                    {[
                                        { id: 'home', icon: Icons.Home, label: t('HOME') || 'Home', action: () => { setActiveTab('home'); mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); } },
                                        { id: 'search', icon: Icons.Search, label: t('SEARCH', 'Search'), action: () => setActiveTab('search') },
                                        { id: 'alerts', icon: Icons.Bell, label: t('NOTIFICATIONS_TITLE') || 'Notifications', badge: alerts?.filter(n => !n.read).length, action: () => setActiveTab('alerts') },
                                        { id: 'cartels', icon: Icons.Users, label: t('CARTELS', 'Sessions'), action: () => setActiveTab('cartels') },
                                        { id: 'chat', icon: Icons.MessageSquare, label: t('WHISPERS') || 'Whispers', action: () => handleOpenChat() },
                                        { id: 'bubbles', icon: Icons.ThoughtBubble, label: t('BUBBLES', 'Thought Bubbles'), action: () => setIsBubbleSpaceOpen(true) },
                                        { id: 'website_builder', icon: Icons.LayoutTemplate, label: t('WEBSITE_BUILDER', 'Website Builder'), action: () => setIsWebsiteBuilderOpen(true) },
                                        { id: 'settings', icon: Icons.Settings, label: t('SETTINGS', 'Settings'), action: () => setIsSettingsOpen(true) },
                                    ].map((item) => {
                                        const isActive = activeTab === item.id;
                                        const NavIcon = item.icon;
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() => { playCyberSFX('menu'); item.action(); }}
                                                className={`w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3.5 transition-colors cursor-pointer text-left ${
                                                    isActive
                                                        ? 'bg-white/[0.1] text-white'
                                                        : 'text-white/80 hover:bg-white/[0.06] hover:text-white'
                                                }`}
                                            >
                                                <NavIcon className="w-[20px] h-[20px] shrink-0" fill={isActive && item.id !== 'bubbles' && item.id !== 'search' ? 'currentColor' : 'none'} strokeWidth={isActive ? 2.1 : 1.8} />
                                                <span className={`text-[15px] leading-snug flex-1 truncate ${isActive ? 'font-semibold text-white' : 'font-medium text-white/90'}`} style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}>
                                                    {item.label}
                                                </span>
                                                {item.badge > 0 && (
                                                    <span className="min-w-[20px] h-[20px] px-1.5 bg-red-600 text-white rounded-full flex items-center justify-center text-[10px] font-bold tabular-nums shrink-0">
                                                        {item.badge > 9 ? '9+' : item.badge}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </nav>

                                {/* Desktop Primary Compose CTA */}
                                <button
                                    type="button"
                                    onClick={() => { playCyberSFX('cyber_open'); setCreateInitialDesc(''); setCreateModeStory(false); setIsCreateOpen(true); }}
                                    className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-[14.5px] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                                >
                                    <Icons.Plus className="w-4 h-4 stroke-[2.5]" />
                                    <span>{t('NEW_POST_CTA', t('POST', 'New Post'))}</span>
                                </button>
                            </div>

                            {/* Bottom Profile Switcher & Logout */}
                            <div className="pt-3 border-t border-[var(--app-border)] flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => viewProfile(user)}
                                    className="flex-1 min-w-0 flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--app-hover)] transition-colors cursor-pointer text-left"
                                >
                                    <div className="w-9 h-9 rounded-full overflow-hidden border border-[var(--app-border)] bg-[#14171d] shrink-0">
                                        <ProfileAvatar user={user} cacheKey={imgKey} className="w-full h-full object-cover" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1 min-w-0">
                                            <span className="text-[13px] font-semibold text-[var(--app-text)] truncate">{user?.username}</span>
                                            <VerifiedBadge isFounder={user?.role === 'Founder'} isUser={user?.role !== 'Founder'} className="w-3.5 h-3.5 shrink-0" user={user} />
                                        </div>
                                        <div className="text-[11px] font-mono text-[var(--app-secondary)] truncate">@{String(user?.username || '').toLowerCase().replace(/\s+/g, '')}</div>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    onClick={logout}
                                    title={t('LOGOUT', 'Log out')}
                                    aria-label={t('LOGOUT', 'Log out')}
                                    className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--app-secondary)] hover:text-red-500 hover:bg-[var(--app-hover)] transition-colors cursor-pointer shrink-0"
                                >
                                    <Icons.Logout className="w-[18px] h-[18px]" />
                                </button>
                            </div>
                        </aside>
                        )}

                        <main ref={mainScrollRef} className="flex-1 lg:max-w-[680px] overflow-y-auto no-scrollbar app-main-scroll p-0 relative z-10 overscroll-y-contain min-h-0 h-full w-full" style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
                        <header className="relative sm:sticky sm:top-0 w-full z-[35] bg-[var(--app-bg,#000000)]/[0.92] backdrop-blur-xl text-[var(--app-text,#ffffff)] border-b border-[var(--app-border)] shrink-0 pt-[env(safe-area-inset-top,0px)]">
                            <div className="max-w-[620px] lg:max-w-[680px] mx-auto px-3 sm:px-4 h-[52px] sm:h-[56px] flex items-center justify-between">
                                <div className="w-10 flex items-center justify-start lg:hidden">
                                    <EnhancedButton
                                        onClick={() => { playCyberSFX('cyber_open'); setIsDrawerOpen(true); }}
                                        className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-transparent sm:hover:bg-[var(--app-hover)] transition-colors duration-150 z-50 p-2 -ml-1.5 group touch-manipulation cursor-pointer select-none"
                                        aria-label="Open menu"
                                        scaleDown={1}
                                        duration={120}
                                    >
                                        <svg fill="none" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" className="text-[var(--app-text,#ffffff)] opacity-85 sm:group-hover:opacity-100 transition-opacity pointer-events-none">
                                            <line x1="3" y1="8.5" x2="21" y2="8.5" />
                                            <line x1="3" y1="15.5" x2="15" y2="15.5" />
                                        </svg>
                                    </EnhancedButton>
                                </div>
                                <div className="hidden lg:flex items-center gap-2.5 min-w-0">
                                    <span className="w-1 h-4 rounded-[2px] bg-red-600 shrink-0" />
                                    <h1 className="text-[16px] font-bold text-[var(--app-text)] tracking-tight truncate">
                                        {activeTab === 'home' ? (t('HOME') || 'Home') : activeTab === 'search' ? t('SEARCH', 'Search') : activeTab === 'alerts' ? (t('NOTIFICATIONS_TITLE') || 'Notifications') : activeTab === 'cartels' ? t('CARTELS', 'Sessions') : activeTab === 'exchange' ? 'Empire Capital' : 'Legacy'}
                                    </h1>
                                </div>
                                <div className="flex-1 flex justify-center items-center lg:hidden">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setActiveTab('home');
                                            mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                                        }}
                                        aria-label="Legacy Home"
                                        className="relative h-[34px] sm:h-[38px] w-[108px] sm:w-[120px] overflow-hidden flex items-center justify-center cursor-pointer select-none"
                                    >
                                        <img
                                            src={ASSET_PATHS.logo}
                                            alt="Legacy"
                                            className="h-[106px] sm:h-[118px] w-[106px] sm:w-[118px] max-w-none object-contain"
                                            decoding="sync"
                                            loading="eager"
                                            fetchPriority="high"
                                        />
                                    </button>
                                </div>
                                <div className="w-10 lg:w-auto flex items-center justify-end">
                                    <button
                                        type="button"
                                        onClick={() => { setCreateInitialDesc(''); setCreateModeStory(true); setIsCreateOpen(true); }}
                                        className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--app-hover)] hover:border-red-600/50 border border-[var(--app-border)] text-[12px] font-semibold text-[var(--app-text)] transition-colors cursor-pointer"
                                    >
                                        <Icons.Plus className="w-3.5 h-3.5 text-red-500" />
                                        <span>{t('ADD_STORYLINE', 'Storyline')}</span>
                                    </button>
                                </div>
                            </div>
                        </header>
                        <div id="zoomable-content" className="pt-0 max-w-[620px] lg:max-w-[680px] mx-auto sm:border-x sm:border-[var(--app-border)] min-h-[calc(100dvh-56px)] pb-[calc(96px+env(safe-area-inset-bottom,16px))] lg:pb-12">
                            {activeTab === 'exchange' ? (
                                <div className="animate-fade-in p-4 sm:p-8">
                                    <div className="mb-6 px-2">
                                        <h2 className="text-xl font-black text-white uppercase tracking-widest">Empire Capital</h2>
                                        <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-1">Crypto Exchange</div>
                                    </div>

                                    {/* Wallet Balances */}
                                    <div className="mb-6 p-4 sm:p-6 rounded-[24px] bg-white/5 backdrop-blur-2xl border border-white/10 shadow-lg">
                                        <div className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-4">Portfolio Balance</div>
                                        <div className="grid grid-cols-2 gap-3">
                                            {Object.entries(walletBalances).map(([coin, balance]) => (
                                                <div key={coin} className="p-3 rounded-xl bg-black/40 border border-white/10">
                                                    <div className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">{coin}</div>
                                                    <div className="text-lg font-black text-white">
                                                        {balance.toFixed(4)} <span className="text-xs text-gray-400 font-bold">({coin !== 'USDT' ? `$${(balance * cryptoPrices[coin]).toFixed(2)}` : ''})</span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Trade Section */}
                                    <div className="mb-6 p-4 sm:p-6 rounded-[24px] bg-white/5 backdrop-blur-2xl border border-white/10 shadow-lg">
                                        <div className="flex gap-2 mb-4">
                                            <button
                                                onClick={() => setTradeType('buy')}
                                                className={`flex-1 py-2 rounded-xl font-black text-xs uppercase tracking-widest transition-all ${tradeType === 'buy' ? 'bg-gradient-to-r from-green-500 to-emerald-600 text-black' : 'bg-white/5 text-white/50 hover:bg-white/10'}`}
                                            >
                                                Buy
                                            </button>
                                            <button
                                                onClick={() => setTradeType('sell')}
                                                className={`flex-1 py-2 rounded-xl font-black text-xs uppercase tracking-widest transition-all ${tradeType === 'sell' ? 'bg-gradient-to-r from-red-500 to-rose-600 text-black' : 'bg-white/5 text-white/50 hover:bg-white/10'}`}
                                            >
                                                Sell
                                            </button>
                                        </div>

                                        <div className="mb-4">
                                            <div className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">Select Coin</div>
                                            <div className="flex gap-2">
                                                {['BTC', 'ETH', 'SOL', 'XRP'].map((coin) => (
                                                    <button
                                                        key={coin}
                                                        onClick={() => setSelectedCrypto(coin)}
                                                        className={`flex-1 py-2 rounded-xl font-black text-xs uppercase tracking-widest transition-all ${selectedCrypto === coin ? 'bg-gradient-to-r from-[#1D9BF0] to-[#60A5FA] text-black' : 'bg-white/5 text-white/50 hover:bg-white/10'}`}
                                                    >
                                                        {coin}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="mb-4">
                                            <div className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">Amount</div>
                                            <input
                                                type="number"
                                                value={tradeAmount}
                                                onChange={(e) => setTradeAmount(e.target.value)}
                                                placeholder="0.0000"
                                                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white font-bold outline-none focus:border-[#1D9BF0] transition-all"
                                            />
                                        </div>

                                        <div className="mb-4 p-3 rounded-xl bg-black/40 border border-white/10">
                                            <div className="flex justify-between text-xs">
                                                <span className="text-gray-400">Price</span>
                                                <span className="text-white font-bold">${cryptoPrices[selectedCrypto].toFixed(2)}</span>
                                            </div>
                                            <div className="flex justify-between text-xs mt-1">
                                                <span className="text-gray-400">Total</span>
                                                <span className="text-white font-bold">${(parseFloat(tradeAmount) || 0) * cryptoPrices[selectedCrypto].toFixed(2)}</span>
                                            </div>
                                        </div>

                                        <button
                                            onClick={() => {
                                                const amount = parseFloat(tradeAmount) || 0;
                                                if (amount <= 0) return;
                                                if (tradeType === 'buy') {
                                                    const cost = amount * cryptoPrices[selectedCrypto];
                                                    if (walletBalances.USDT < cost) {
                                                        addToast('Insufficient USDT balance', 'error');
                                                        return;
                                                    }
                                                    setWalletBalances(prev => ({
                                                        ...prev,
                                                        USDT: prev.USDT - cost,
                                                        [selectedCrypto]: prev[selectedCrypto] + amount
                                                    }));
                                                    addToast(`Bought ${amount} ${selectedCrypto}`, 'success');
                                                } else {
                                                    if (walletBalances[selectedCrypto] < amount) {
                                                        addToast(`Insufficient ${selectedCrypto} balance`, 'error');
                                                        return;
                                                    }
                                                    setWalletBalances(prev => ({
                                                        ...prev,
                                                        [selectedCrypto]: prev[selectedCrypto] - amount,
                                                        USDT: prev.USDT + amount * cryptoPrices[selectedCrypto]
                                                    }));
                                                    addToast(`Sold ${amount} ${selectedCrypto}`, 'success');
                                                }
                                                setTradeAmount('');
                                            }}
                                            className="w-full py-3 rounded-[16px] bg-gradient-to-r from-[#1D9BF0] to-[#60A5FA] text-black font-black uppercase tracking-widest text-sm hover:scale-105 transition-all active:scale-95 shadow-lg"
                                        >
                                            {tradeType === 'buy' ? 'Buy' : 'Sell'} {selectedCrypto}
                                        </button>
                                    </div>
                                </div>
                            ) : activeTab === 'alerts' ? (
                                <div className="animate-fade-in p-4 sm:p-8">
                                    <div className="mb-5 px-1">
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="flex flex-col min-w-0">
                                                <h2 className="text-[19px] font-bold text-white tracking-tight truncate">{t('NOTIFICATIONS_TITLE')}</h2>
                                                <div className="text-[11px] text-white/45 font-medium mt-0.5 truncate">{t('INTELLIGENCE_ALERTS', 'Intelligence Alerts')}</div>
                                            </div>
                                            {alerts.length > 0 && (
                                                <div className="flex items-center gap-2 shrink-0">
                                                    {/* Slot 1 (ALWAYS left): Mark all read */}
                                                    <button
                                                        type="button"
                                                        onClick={markAllNotificationsRead}
                                                        title={t('MARK_ALL_READ', 'Mark all as read')}
                                                        aria-label={t('MARK_ALL_READ', 'Mark all as read')}
                                                        className="h-9 min-w-[36px] px-2.5 sm:px-3.5 rounded-full bg-white/[0.07] border border-white/[0.12] text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 sm:hover:bg-white/[0.14] active:scale-95 transition-colors cursor-pointer touch-manipulation shrink-0"
                                                    >
                                                        <Icons.Check className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={2.4} />
                                                        <span className="hidden sm:inline whitespace-nowrap">{t('MARK_ALL_READ', 'Mark all as read')}</span>
                                                    </button>
                                                    {/* Slot 2 (ALWAYS right): Delete selected (when ticked) OR Clear all */}
                                                    <button
                                                        type="button"
                                                        onClick={selectedNotifs.length > 0 ? deleteSelectedNotifications : deleteNotifications}
                                                        title={selectedNotifs.length > 0 ? `${t('DELETE_SELECTED', 'Delete Selected')} (${selectedNotifs.length})` : t('CLEAR_ALL', 'Clear all')}
                                                        aria-label={selectedNotifs.length > 0 ? `${t('DELETE_SELECTED', 'Delete Selected')} (${selectedNotifs.length})` : t('CLEAR_ALL', 'Clear all')}
                                                        className={`h-9 min-w-[36px] px-2.5 sm:px-3.5 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-colors cursor-pointer touch-manipulation shrink-0 ${
                                                            selectedNotifs.length > 0
                                                                ? 'bg-red-600 border border-red-600 text-white sm:hover:bg-red-500'
                                                                : 'bg-red-500/10 border border-red-500/25 text-red-400 sm:hover:bg-red-500/20'
                                                        }`}
                                                    >
                                                        <Icons.Trash className="w-4 h-4 shrink-0" />
                                                        {selectedNotifs.length > 0 ? (
                                                            <span className="tabular-nums font-bold">{selectedNotifs.length}</span>
                                                        ) : (
                                                            <span className="hidden sm:inline whitespace-nowrap">{t('CLEAR_ALL', 'Clear all')}</span>
                                                        )}
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        {alerts.length > 0 && selectedNotifs.length > 0 && (
                                            <div className="mt-3 px-3 py-2 rounded-2xl bg-[#111114] border border-white/[0.1] flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const allIds = alerts.map(a => a._id).filter(Boolean);
                                                            setSelectedNotifs(prev => prev.length === allIds.length ? [] : allIds);
                                                        }}
                                                        className="px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-white text-[12px] font-semibold hover:bg-white/[0.14] active:scale-95 transition-colors cursor-pointer whitespace-nowrap"
                                                    >
                                                        {selectedNotifs.length === alerts.filter(a => a._id).length
                                                            ? t('DESELECT_ALL', 'Clear selection')
                                                            : t('SELECT_ALL', 'Select all')}
                                                    </button>
                                                    <span className="text-[12px] text-white/70 font-medium tabular-nums truncate">
                                                        {selectedNotifs.length} {t('SELECTED_COUNT', 'selected')}
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedNotifs([])}
                                                    aria-label={t('CANCEL', 'Cancel')}
                                                    className="w-8 h-8 rounded-full bg-white/[0.06] text-white/75 flex items-center justify-center sm:hover:bg-white/[0.14] sm:hover:text-white active:scale-95 transition-colors cursor-pointer shrink-0"
                                                >
                                                    <Icons.X className="w-4 h-4" />
                                                </button>
                                            </div>
                                        )}

                                        {typeof Notification !== 'undefined' && Notification.permission !== 'granted' && Notification.permission !== 'denied' && (
                                            <button
                                                type="button"
                                                onClick={() => subscribeToWebPush(true)}
                                                className="mt-4 w-full sm:w-auto px-5 py-2.5 rounded-2xl bg-white text-black hover:bg-white/90 active:scale-[0.98] font-bold text-[13px] tracking-tight flex items-center justify-center gap-2.5 transition-all duration-150 cursor-pointer touch-manipulation select-none"
                                            >
                                                <span className="w-6 h-6 rounded-full bg-black/10 flex items-center justify-center shrink-0">
                                                    <Icons.Bell className="w-3.5 h-3.5 text-black" strokeWidth={2.2} />
                                                </span>
                                                <span>{t('ENABLE_PUSH', 'Enable Push')}</span>
                                            </button>
                                        )}
                                    </div>
                                    {alerts.length === 0 ? (
                                        <div className="text-center text-white/45 py-12 font-semibold text-xs">{t('NO_NOTIFS')}</div>
                                    ) : (
                                        alerts.map((n, i) => {
                                            const resolvedSender = users?.find(u => isSameId(u._id, n.from)) || n.sender;
                                            const enrichedNote = { ...n, sender: resolvedSender };
                                            return (
                                                <NotificationItem
                                                    key={n._id || i}
                                                    note={enrichedNote}
                                                    onViewProfile={viewProfile}
                                                    onOpenChat={handleOpenChat}
                                                    onAcceptRequest={handleAcceptRequest}
                                                    onRejectRequest={handleRejectRequest}
                                                    onOpenPost={(id) => { const p = posts.find(p => p._id === id); if (p) setSelectedPost(p); }}
                                                    isSelected={selectedNotifs.includes(n._id)}
                                                    selectionMode={selectedNotifs.length > 0}
                                                    onToggleSelect={(id) => {
                                                        setSelectedNotifs(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
                                                    }}
                                                    t={t}
                                                    lang={lang}
                                                />
                                            );
                                        })
                                    )}
                                </div>
                            ) : (
                                <>
                                    
                                    {/* Feed Sort Tabs */}
                                    {activeTab !== 'search' && activeTab !== 'cartels' && (
                                        <div className="flex items-center justify-between w-full px-4 py-2 border-b border-[var(--app-border)] bg-transparent relative z-[45]">
                                            
                                            {/* Dropdown Button */}
                                            <div className="relative w-full flex items-center justify-center">
                                                <button 
                                                    onClick={() => setIsFeedSortMenuOpen(!isFeedSortMenuOpen)}
                                                    className="flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold text-[13px] text-[var(--app-text)] hover:bg-[var(--app-hover)] transition-colors"
                                                >
                                                    {feedSortOrder === 'newest' && <><Icons.Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> {t('NEWEST', 'Newest')}</>}
                                                    {feedSortOrder === 'hashtags' && <><Icons.Hash className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={2.5} /> {t('HASHTAGS', 'Hashtags')}</>}
                                                    {feedSortOrder === 'nsfw18plus' && <><Icons.AlertCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-red-500" /> <span className="text-red-500">{t('NSFW_18_PLUS', '18+ NSFW')}</span></>}
                                                    {feedSortOrder === 'popular' && <><Icons.TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> {t('POPULAR', 'Popular')}</>}
                                                    {feedSortOrder === 'images' && <><Icons.Image className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> {t('IMAGES', 'Images')}</>}
                                                    {feedSortOrder === 'videos' && <><Icons.Video className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> {t('VIDEOS', 'Videos')}</>}
                                                    {feedSortOrder === 'text' && <><Icons.FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> {t('TEXT', 'Text')}</>}
                                                    {feedSortOrder === 'oldest' && <><Icons.Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> {t('OLDEST', 'Oldest')}</>}
                                                    <Icons.ChevronDown className={`w-3.5 h-3.5 text-white transition-transform ${isFeedSortMenuOpen ? 'rotate-180' : ''}`} />
                                                </button>

                                                {/* Dropdown Menu */}
                                                <AnimatePresence>
                                                    {isFeedSortMenuOpen && (
                                                        <motion.div
                                                            initial={{ opacity: 0, y: -5 }}
                                                            animate={{ opacity: 1, y: 0 }}
                                                            exit={{ opacity: 0, y: -5 }}
                                                            className="absolute top-10 left-1/2 -translate-x-1/2 w-48 bg-[#111113] border border-white/10 rounded-xl shadow-2xl flex flex-col p-1 z-[50]"
                                                        >
                                                            {[
                                                                { id: 'bubbles', label: t('BUBBLES', 'Thought Bubbles'), Icon: Icons.ThoughtBubble, colorClass: 'text-white', activeClass: 'bg-white/15 text-white' },
                                                                { id: 'newest', label: t('NEWEST', 'Newest'), Icon: Icons.Sparkles },
                                                                { id: 'hashtags', label: t('HASHTAGS', 'Hashtags'), Icon: Icons.Hash },
                                                                { id: 'nsfw18plus', label: t('NSFW_18_PLUS', '18+ NSFW'), Icon: Icons.AlertCircle, colorClass: 'text-red-500', activeClass: 'bg-red-500/20 text-red-500', hoverClass: 'hover:bg-red-500/10 hover:text-red-500' },
                                                                { id: 'popular', label: t('POPULAR', 'Popular'), Icon: Icons.TrendingUp },
                                                                { id: 'oldest', label: t('OLDEST', 'Oldest'), Icon: Icons.Clock }
                                                            ].map(opt => {
                                                                const isActive = feedSortOrder === opt.id && opt.id !== 'bubbles';
                                                                const baseActive = opt.activeClass || 'bg-white/15 text-white';
                                                                const baseHover = opt.hoverClass || 'hover:bg-white/10 hover:text-white';
                                                                const inactiveText = opt.colorClass || 'text-white';
                                                                
                                                                return (
                                                                    <button
                                                                        key={opt.id}
                                                                        onClick={() => { 
                                                                            if (opt.id === 'bubbles') {
                                                                                setIsBubbleSpaceOpen(true);
                                                                            } else {
                                                                                setFeedSortOrder(opt.id); 
                                                                            }
                                                                            setIsFeedSortMenuOpen(false); 
                                                                        }}
                                                                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-[12px] font-bold transition-all w-full text-left overflow-hidden ${isActive ? baseActive : `${inactiveText} ${baseHover}`}`}
                                                                    >
                                                                        <opt.Icon className="w-3.5 h-3.5 shrink-0" />
                                                                        <span className="truncate flex-1">{opt.label}</span>
                                                                    </button>
                                                                );
                                                            })}
                                                        </motion.div>
                                                    )}
                                                </AnimatePresence>
                                            </div>
                                        </div>
                                    )}

                                    {activeTab !== 'search' && activeTab !== 'cartels' && <StoriesBar stories={stories} user={user} imgKey={imgKey} key={imgKey || 'stories'} onAddStory={() => { setCreateModeStory(true); setIsCreateOpen(true); }} onViewStory={(s) => setSelectedPost(s)} />}
                                    {activeTab === 'home' && feedSortOrder === 'hashtags' && trendingHashtagStats.length > 0 && (
                                        <div className="px-4 py-2.5 border-b border-[var(--app-border)] flex items-center gap-2 overflow-x-auto no-scrollbar">
                                            <button
                                                type="button"
                                                onClick={() => setSelectedFeedHashtag(null)}
                                                className={`px-3 py-1 rounded-full text-[12px] font-bold shrink-0 cursor-pointer border transition-colors ${!selectedFeedHashtag ? 'bg-red-600 border-red-600 text-white' : 'bg-[var(--app-hover)] border-[var(--app-border)] text-[var(--app-secondary)]'}`}
                                            >
                                                {t('ALL_TAGS', 'All #Tags')}
                                            </button>
                                            {followedHashtags.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedFeedHashtag('__followed__')}
                                                    className={`px-3 py-1 rounded-full text-[12px] font-bold shrink-0 cursor-pointer border transition-colors ${selectedFeedHashtag === '__followed__' ? 'bg-red-600 border-red-600 text-white' : 'bg-[var(--app-hover)] border-[var(--app-border)] text-red-500'}`}
                                                >
                                                    {t('FOLLOWING_TAGS', 'Following Tags')} ({followedHashtags.length})
                                                </button>
                                            )}
                                            {trendingHashtagStats.slice(0, 8).map((item) => {
                                                const active = selectedFeedHashtag === item.key;
                                                return (
                                                    <button
                                                        key={item.key}
                                                        type="button"
                                                        onClick={() => setSelectedFeedHashtag(active ? null : item.key)}
                                                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold shrink-0 cursor-pointer border transition-colors ${active ? 'bg-red-600 border-red-600 text-white' : 'bg-[var(--app-hover)] border-[var(--app-border)] text-[var(--app-text)]'}`}
                                                    >
                                                        <span>{item.label}</span>
                                                        <span className={`text-[10.5px] tabular-nums ${active ? 'text-white/80' : 'text-[var(--app-secondary)]'}`}>{item.count}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                    {activeTab === 'home' && (
                                        <div
                                            onClick={() => { setCreateInitialDesc(''); setCreateModeStory(false); setIsCreateOpen(true); }}
                                            className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-[var(--app-border)] cursor-pointer hover:bg-[var(--app-hover)] active:bg-[var(--app-hover)] transition-colors select-none touch-manipulation"
                                        >
                                            <div className="w-9 h-9 rounded-full overflow-hidden bg-neutral-800 border border-[var(--app-border)] shrink-0">
                                                <ProfileAvatar user={user} className="w-full h-full object-cover" cacheKey={imgKey} />
                                            </div>
                                            <span className="flex-1 text-[15px] text-[var(--app-secondary)] truncate">
                                                {t('WHATS_NEW', "What's new?")}
                                            </span>
                                            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--app-hover)] border border-[var(--app-border)] text-[13px] font-semibold text-[var(--app-text)] shrink-0">
                                                <Icons.Plus className="w-3.5 h-3.5" />
                                                <span>{t('POST', 'Post')}</span>
                                            </span>
                                        </div>
                                    )}
                                    <div className={activeTab === 'home' ? 'px-0 py-0' : 'px-3 py-4 sm:p-5'}>
                                        {activeTab === 'search' && (
                                            <div className="mb-8 space-y-5 animate-fade-in">
                                                <div className="relative">
                                                    <Icons.Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--app-secondary)] z-10 pointer-events-none" />
                                                    <input id="main-search" name="search" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t('SEARCH_PH')} className="w-full bg-[var(--app-card-bg,var(--app-hover))] backdrop-blur-xl border border-[var(--app-border)] hover:border-red-600/50 rounded-2xl py-4 pl-12 pr-4 font-bold tracking-wide outline-none focus:ring-2 focus:ring-red-600/60 text-[var(--app-text)] placeholder:text-[var(--app-secondary)] shadow-sm transition-all duration-300 touch-manipulation" />
                                                </div>

                                                {/* Live presence recognition engine — who is genuinely inside right now */}
                                                <LiveOnlineStrip
                                                    users={users}
                                                    currentUser={user}
                                                    t={t}
                                                    onViewProfile={viewProfile}
                                                    ProfileAvatar={ProfileAvatar}
                                                    imgKey={imgKey}
                                                />

                                                {/* Followed Hashtags Quick Bar */}
                                                {followedHashtags.length > 0 && (
                                                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                                                        <span className="text-[11px] font-bold uppercase tracking-wider text-red-500 shrink-0">
                                                            {t('FOLLOWING_TAGS', 'Following Tags')}:
                                                        </span>
                                                        {followedHashtags.map((tagKey) => {
                                                            const matched = trendingHashtagStats.find((s) => s.key === tagKey);
                                                            const label = matched?.label || tagKey;
                                                            return (
                                                                <button
                                                                    key={tagKey}
                                                                    type="button"
                                                                    onClick={() => handleHashtagClick(label)}
                                                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600/15 border border-red-600/35 text-red-500 text-[12px] font-bold shrink-0 cursor-pointer"
                                                                >
                                                                    <span>{label}</span>
                                                                    {matched?.count > 0 && <span className="text-[10.5px] opacity-75 tabular-nums">{matched.count}</span>}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}

                                                {/* Trending Hashtags Leaderboard (Beats X Trends & Threads Tags) */}
                                                {trendingHashtagStats.length > 0 && (() => {
                                                    const qClean = searchQuery.trim().toLowerCase().replace(/^#/, '');
                                                    const visibleTrends = qClean
                                                        ? trendingHashtagStats.filter((item) => item.key.slice(1).includes(qClean)).slice(0, 6)
                                                        : trendingHashtagStats.slice(0, 6);
                                                    if (visibleTrends.length === 0) return null;
                                                    return (
                                                        <div className="flex flex-col gap-2.5">
                                                            <div className="flex items-center justify-between px-1">
                                                                <h3 className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[var(--app-text)] flex items-center gap-2">
                                                                    <div className="w-1 h-3.5 bg-red-600 rounded-full" />
                                                                    {qClean ? t('MATCHING_HASHTAGS', 'Matching Hashtags') : t('TRENDING_HASHTAGS', 'Trending Hashtags')}
                                                                </h3>
                                                                <span className="text-[11px] text-[var(--app-secondary)] font-semibold">
                                                                    {trendingHashtagStats.length} {t('TOPICS_ACTIVE', 'topics')}
                                                                </span>
                                                            </div>
                                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                                {visibleTrends.map((item) => {
                                                                    const isFollowed = followedHashtags.includes(item.key);
                                                                    return (
                                                                        <div
                                                                            key={item.key}
                                                                            onClick={() => handleHashtagClick(item.label)}
                                                                            className="group flex items-center gap-3 p-3.5 rounded-2xl bg-[var(--app-hover)] border border-[var(--app-border)] sm:hover:border-red-600/45 transition-colors cursor-pointer"
                                                                        >
                                                                            <div className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center font-black text-[13px] leading-none tabular-nums whitespace-nowrap ${item.rank <= 3 ? 'bg-red-600 text-white' : 'bg-[var(--app-card-bg,#0d1015)] text-[var(--app-secondary)] border border-[var(--app-border)]'}`}>
                                                                                {item.rank}
                                                                            </div>
                                                                            <div className="min-w-0 flex-1">
                                                                                <div className="flex items-center gap-x-2 gap-y-1 min-w-0">
                                                                                    <span className="font-bold text-[14px] leading-snug text-[var(--app-text)] min-w-0 flex-1 truncate">{item.label}</span>
                                                                                    {item.recent24h > 0 && (
                                                                                        <span className="px-1.5 py-0.5 rounded-full bg-red-600/15 text-red-500 text-[9.5px] font-bold shrink-0 whitespace-nowrap">
                                                                                            {item.recent24h} / 24h
                                                                                        </span>
                                                                                    )}
                                                                                </div>
                                                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[11.5px]">
                                                                                    <span className="inline-flex items-baseline gap-1">
                                                                                        <span className="font-bold text-[var(--app-text)] tabular-nums">{item.count}</span>
                                                                                        <span className="text-[var(--app-secondary)]">{t('POSTS_LABEL', 'posts')}</span>
                                                                                    </span>
                                                                                    <span className="inline-flex items-baseline gap-1">
                                                                                        <span className="font-bold text-[var(--app-text)] tabular-nums">{item.engagement}</span>
                                                                                        <span className="text-[var(--app-secondary)]">{t('ENGAGEMENT_LABEL', 'interactions')}</span>
                                                                                    </span>
                                                                                    <span className="inline-flex items-baseline gap-1">
                                                                                        <span className="font-bold text-[var(--app-text)] tabular-nums">{hashtagFollowCounts[item.key] || 0}</span>
                                                                                        <span className="text-[var(--app-secondary)]">{t('FOLLOWERS_LABEL', 'followers')}</span>
                                                                                    </span>
                                                                                </div>
                                                                            </div>

                                                                            <div className="flex items-center gap-2 shrink-0 self-center">
                                                                                {item.contributors.length > 0 && (
                                                                                    <div className="hidden sm:flex -space-x-1.5">
                                                                                        {item.contributors.slice(0, 2).map((cu) => (
                                                                                            <div key={cu._id} className="w-5 h-5 rounded-full overflow-hidden border border-[var(--app-bg,#000000)] bg-neutral-900">
                                                                                                <ProfileAvatar user={cu} />
                                                                                            </div>
                                                                                        ))}
                                                                                    </div>
                                                                                )}
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        playCyberSFX(isFollowed ? 'cyber_toggle_off' : 'cyber_toggle_on');
                                                                                        handleToggleFollowHashtag(item.label);
                                                                                    }}
                                                                                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer whitespace-nowrap transition-colors ${isFollowed ? 'bg-red-600/15 border-red-600/40 text-red-500' : 'bg-transparent border-[var(--app-border)] text-[var(--app-secondary)] sm:hover:text-[var(--app-text)]'}`}
                                                                                >
                                                                                    {isFollowed ? `${t('FOLLOWING_TAG', 'Following')} ✓` : t('FOLLOW_TAG', 'Follow')}
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    );
                                                })()}

                                                <div className="flex flex-col gap-3">
                                                    <div className="flex items-center justify-between px-1">
                                                        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--app-text)] flex items-center gap-2">
                                                            <div className="w-1 h-3 bg-[var(--app-text)] rounded-none" />
                                                            {t('TRENDING_NOW') || 'TOP POSTS'}
                                                        </h3>
                                                    </div>
                                                    <div 
                                                        className="flex gap-4 p-1 overflow-x-auto custom-scrollbar pb-4"
                                                    >
                                                        {[...(posts || [])].sort((a, b) => (b.likes?.length || 0) - (a.likes?.length || 0)).slice(0, 6).map((post, i) => (
                                                            <div
                                                                key={post._id || i}
                                                                onClick={() => setSelectedPost(post)}
                                                                className="flex-shrink-0 w-[280px] sm:w-[320px] liquid-image-card cursor-pointer snap-center group"
                                                            >
                                                                {/* Meander corners */}
                                                                <div className="hidden" />
                                                                <div className="hidden" />
                                                                <div className="hidden" />
                                                                <div className="hidden" />
                                                                
                                                                <div className="w-full aspect-[4/5] relative bg-black overflow-hidden">
                                                                    {postHasMedia(post) ? (
                                                                         isYouTubeUrl(post.videoUrl || post.thumbnailUrl || post.image || '') ? (
                                                                             <div className="w-full h-full relative">
                                                                                 <img src={`https://img.youtube.com/vi/${getYouTubeId(post.videoUrl || post.thumbnailUrl || post.image)}/maxresdefault.jpg`} className="w-full h-full object-cover" alt="" />
                                                                                 <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/10 transition-colors">
                                                                                     <div className="w-12 h-12 rounded-none border border-white bg-white text-black flex items-center justify-center shadow-none backdrop-blur-sm">
                                                                                         <Icons.Play className="w-6 h-6 text-black ml-1" />
                                                                                     </div>
                                                                                 </div>
                                                                             </div>
                                                                         ) : (post.videoUrl || (post.image && post.image.match(/\.(mp4|mov|webm)$/i))) ? (
                                                                             <video
                                                                                src={resolveMediaUrl(post.videoUrl || post.image)}
                                                                                poster={resolveMediaUrl(post.thumbnailUrl || post.videoUrl || post.image, null, false, true)}
                                                                                className="w-full h-full object-cover pointer-events-none"
                                                                                autoPlay
                                                                                muted
                                                                                loop
                                                                                playsInline
                                                                            />
                                                                         ) : (
                                                                             <img
                                                                                 src={resolveMediaUrl(post.image || post.thumbnailUrl)}
                                                                                 className="w-full h-full object-cover"
                                                                                 loading="lazy"
                                                                             />
                                                                         )
                                                                    ) : (
                                                                        <div className="w-full h-full bg-gradient-to-br from-black via-[#0a0a0a] to-black flex items-center justify-center p-5 text-center">
                                                                            <span className="font-semibold text-white/90 !text-white keep-white text-sm sm:text-base leading-snug line-clamp-6 break-words" style={{ color: '#ffffff' }}>{getPostTextPreview(post.content || post.desc)}</span>
                                                                        </div>
                                                                    )}
                                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent pointer-events-none" />
                                                                    
                                                                    <div className="absolute bottom-0 left-0 right-0 p-4 space-y-2 z-10">
                                                                        <div className="flex items-center gap-2 mb-1">
                                                                            <div className="w-6 h-6 rounded-full overflow-hidden border border-white/20 shrink-0">
                                                                                <ProfileAvatar user={post.author} />
                                                                            </div>
                                                                            <span className="text-[11px] font-bold text-white !text-white keep-white tracking-wide truncate shadow-sm" style={{ color: '#ffffff' }}>
                                                                                {post.author?.username || 'Agent'}
                                                                            </span>
                                                                        </div>
                                                                        <p className="text-xs text-white/90 !text-white keep-white font-medium line-clamp-2 leading-snug drop-shadow-md break-words" style={{ color: 'rgba(255, 255, 255, 0.95)' }}>{getPostTextPreview(post.content || post.desc, 90)}</p>
                                                                        <div className="flex items-center gap-4 text-[10px] text-white !text-white keep-white font-black uppercase tracking-widest pt-1" style={{ color: '#ffffff' }}>
                                                                            <div className="flex items-center gap-1.5" style={{ color: '#ffffff' }}>
                                                                                <Icons.Heart className="w-3.5 h-3.5" />
                                                                                <span>{post.likes?.length || 0}</span>
                                                                            </div>
                                                                            <div className="flex items-center gap-1.5 text-gray-300" style={{ color: 'rgba(255, 255, 255, 0.8)' }}>
                                                                                <Icons.MessageSquare className="w-3.5 h-3.5" />
                                                                                <span>{post.comments?.length || 0}</span>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                        <div className={activeTab === 'home' ? '' : 'space-y-6'}>
                                            {isLoadingFeed ? (
                                                <PlatformLoadingPanel label={t('DECRYPTING_FEED')} />
                                            ) : activeTab === 'search' && searchQuery && (
                                                <div className="space-y-2">
                                                    {users.filter(u => u.username.toLowerCase().includes(searchQuery.toLowerCase()) && u._id !== user._id).slice(0, 5).map(u => (
                                                        <div key={u._id} onClick={() => viewProfile(u)} className="group flex items-center gap-3 p-2.5 bg-white/5 hover:bg-white/10 backdrop-blur-[24px] border border-white/10 rounded-[100px] shadow-sm cursor-pointer transition-all duration-300 relative overflow-hidden max-w-full">
                                                            <div className="absolute inset-0 bg-gradient-to-tr from-white/0 via-white/5 to-white/0 pointer-events-none rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                                                            <div className="w-10 h-10 relative group shrink-0 border border-white/20 shadow-inner group-hover:scale-[1.03] transition-all duration-300 rounded-full z-10 overflow-hidden">
                                                                <ProfileAvatar user={u} cacheKey={imgKey} />
                                                            </div>
                                                            <div className="flex-1">
                                                                <div className="flex items-center gap-1.5">
                                                                    <div className="font-bold text-white text-xs sm:text-sm">
                                                                        {u.username}
                                                                    </div>
                                                                    <VerifiedBadge isFounder={u.role === 'Founder'} isUser={u.role !== 'Founder'} className="w-3.5 h-3.5 shrink-0" user={u} />
                                                                    {getActiveStreak(u) > 0 && <span className="text-orange-500 font-bold text-xs shrink-0 flex items-center gap-1"><Icons.Streak className="w-[1.2em] h-[1.2em] shrink-0" />{getActiveStreak(u)}{isTopStreak(u) && <span className="ml-1.5 px-1.5 py-0.5 bg-gradient-to-r from-orange-400 to-red-500 text-black text-[9px] font-black uppercase rounded-sm shadow-md tracking-widest leading-none align-middle inline-flex items-center gap-0.5"><Icons.TrendingUp className="w-2.5 h-2.5" /> TOP</span>}</span>}
                                                                </div>
                                                                <div className="text-[10px] text-gray-500 uppercase tracking-widest">{getUniqueCount(u.followers)} {t('FOLLOWERS_COUNT')}</div>
                                                            </div>
                                                            <button className="px-3 py-1.5 bg-white text-black rounded-2xl text-[10px] font-black uppercase tracking-widest">{t('VIEW')}</button>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                            <div className={activeTab === 'home' ? '' : 'space-y-4'}>

                                                
                                    {/* Cartels UI */}
                                    {activeTab === 'cartels' && !selectedCartel && (
                                        <CartelsExplore user={user} t={t} onViewCartel={setSelectedCartel} />
                                    )}

                                    
                                                {(activeTab === 'home' || (activeTab === 'search' && searchQuery)) && groupedPosts.map(group => {
                                                    const dateKey = group.key;
                                                    return (
                                                        <div key={dateKey} className="animate-fade-in group">
                                                            <div>
                                                                <>
                                                                    {group.posts.map(p => (
                                                                        <div
                                                                            key={p._id}
                                                                            initial={{ opacity: 0, y: 30 }}
                                                                            animate={{ opacity: 1, y: 0 }}
                                                                            viewport={{ once: true, margin: "-50px" }}
                                                                            exit={{
                                                                                opacity: 0,
                                                                                scale: 1.1,
                                                                                filter: 'blur(20px) contrast(2)',
                                                                                x: -20,
                                                                                transition: { duration: 0.4 }
                                                                            }}
                                                                            className="relative"
                                                                        >
                                                                            <PostCard post={p} user={user} allUsers={users} onLike={handleLike} onDislike={handleDislike} onRepost={handleRepost} onSave={handleSavePost} onReact={handleReactPost} onComment={handleComment} onDelete={handleDeletePost} onViewProfile={viewProfile} onOpenDetail={setSelectedPost} onOpenChat={handleOpenChat} onEditComment={handleEditComment} onDeleteComment={handleDeleteComment} onLikeComment={handleLikeComment} onReactComment={handleReactComment} onPinComment={handlePinComment} onEditPost={(post) => { setPostToEdit(post); setIsEditOpen(true); }} onShare={handleShare} onHashtagClick={handleHashtagClick} onMediaClick={(post) => (post?.image && !post?.videoUrl && !post?.audioUrl) ? setLightboxPost(post) : setSelectedPost(post)} loadingActions={loadingActions} forcePause={isAnyModalOpen} isDeleting={deletingPostIds.has(p._id)} cacheKey={imgKey} onOpenSubscription={() => setIsSubscriptionOpen(true)} openCommentsInModal={true} onOpenComments={openCommentsWindow} />
                                                                        </div>
                                                                    ))}
                                                                </>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    
        </main>

                        {/* DESKTOP RIGHT CONTEXTUAL RAIL (mounted ONLY >= 1280px so mobile/F12 has zero hidden DOM) */}
                        {desktopMode.xl && (
                        <aside className="flex w-[300px] 2xl:w-[320px] shrink-0 h-full border-l border-[var(--app-border)] bg-[var(--app-bg)] flex-col gap-4 px-5 py-5 overflow-y-auto no-scrollbar z-20">
                            {/* Quick Search Box */}
                            <button
                                type="button"
                                onClick={() => setActiveTab('search')}
                                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--app-card-bg,#0d1015)] border border-[var(--app-border)] hover:border-red-600/45 text-[var(--app-secondary)] text-[13.5px] transition-colors cursor-pointer text-left"
                            >
                                <Icons.Search className="w-4 h-4 shrink-0" />
                                <span className="truncate">{t('SEARCH_PH', 'Search members & posts...')}</span>
                            </button>

                            {/* Mini Profile Card — FBI dossier */}
                            {(() => {
                                const myId = safeId(user);
                                const handle = String(user?.username || '').toLowerCase().replace(/\s+/g, '');
                                const myPostCount = (posts || []).filter(p => isSameId(p.author, myId) && p.isStory !== true && String(p.isStory) !== 'true').length;
                                const dossierStats = [
                                    { k: 'posts', v: myPostCount, l: t('POSTS_LABEL', 'posts') },
                                    { k: 'followers', v: getUniqueCount(user?.followers), l: t('FOLLOWERS_LABEL', 'followers') },
                                    { k: 'following', v: getUniqueCount(user?.following), l: t('FOLLOWING', 'following') },
                                ];
                                return (
                                    <div className="rounded-[16px] border border-[var(--app-border)] bg-[var(--app-card-bg,#0d1015)] overflow-hidden">
                                        <div className="h-[3px] w-full" style={{ background: 'linear-gradient(90deg, #dc2626 0%, transparent 100%)' }} />
                                        <div className="px-3.5 pt-2.5 pb-1.5 flex items-center justify-between">
                                            <span className="text-[9.5px] font-bold uppercase tracking-[0.2em] text-[var(--app-secondary)]">{t('PROFILE', 'Profile')}</span>
                                            <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-emerald-400">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                                {t('ONLINE', 'Online')}
                                            </span>
                                        </div>
                                        <div className="px-3.5 pb-3 flex items-center gap-3">
                                            <div className="relative w-12 h-12 shrink-0">
                                                <div className="w-12 h-12 rounded-full overflow-hidden ring-2 ring-[var(--app-border)] bg-[#14171d]">
                                                    <ProfileAvatar user={user} cacheKey={imgKey} className="w-full h-full object-cover" />
                                                </div>
                                                <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[var(--app-card-bg,#0d1015)]" aria-label={t('ONLINE', 'Online')} />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1 min-w-0">
                                                    <span className="text-[14px] font-bold text-[var(--app-text)] truncate">{user?.username}</span>
                                                    <VerifiedBadge isFounder={user?.role === 'Founder'} isUser={user?.role !== 'Founder'} className="w-3.5 h-3.5 shrink-0" user={user} />
                                                </div>
                                                <span className="block text-[11.5px] font-mono text-[var(--app-secondary)] truncate">@{handle}</span>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-3 border-t border-[var(--app-border)] divide-x divide-[var(--app-border)]">
                                            {dossierStats.map((s) => (
                                                <div key={s.k} className="py-2 flex flex-col items-center">
                                                    <span className="text-[13px] font-mono font-bold text-[var(--app-text)] tabular-nums">{s.v}</span>
                                                    <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[var(--app-secondary)]">{s.l}</span>
                                                </div>
                                            ))}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => viewProfile(user)}
                                            className="w-full py-2 border-t border-[var(--app-border)] bg-[var(--app-hover)] hover:text-red-500 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--app-text)] transition-colors cursor-pointer"
                                        >
                                            {t('VIEW_PROFILE', 'View Profile')}
                                        </button>
                                    </div>
                                );
                            })()}

                            {/* Online Members */}
                            {Array.isArray(users) && users.length > 0 && (() => {
                                const otherMembers = users.filter(u => u && !isSameId(u._id, user?._id));
                                const onlineCount = otherMembers.filter(u => isUserOnline(u, user)).length;
                                const squadList = otherMembers
                                    .sort((a, b) => Number(isUserOnline(b, user)) - Number(isUserOnline(a, user)))
                                    .slice(0, 5);
                                if (squadList.length === 0) return null;
                                return (
                                    <div className="rounded-[16px] border border-[var(--app-border)] bg-[var(--app-card-bg,#0d1015)] overflow-hidden">
                                        <div className="px-3.5 py-2.5 border-b border-[var(--app-border)] flex items-center justify-between">
                                            <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--app-secondary)]">{t('MEMBERS_LABEL', 'Members')}</span>
                                            <span className={`inline-flex items-center gap-1.5 text-[10px] font-semibold tabular-nums ${onlineCount > 0 ? 'text-emerald-400' : 'text-[var(--app-secondary)]/70'}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${onlineCount > 0 ? 'bg-emerald-400' : 'bg-white/25'}`} />
                                                {`${onlineCount} ${t('ONLINE', 'Online')}`}
                                            </span>
                                        </div>
                                        <div className="divide-y divide-[var(--app-border)]">
                                            {squadList.map(u => {
                                                const online = isUserOnline(u, user);
                                                return (
                                                    <button
                                                        key={u._id}
                                                        type="button"
                                                        onClick={() => viewProfile(u)}
                                                        className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-[var(--app-hover)] transition-colors cursor-pointer text-left"
                                                    >
                                                        <div className="relative w-8 h-8 rounded-full overflow-hidden border border-[var(--app-border)] bg-[#14171d] shrink-0">
                                                            <ProfileAvatar user={u} cacheKey={imgKey} className="w-full h-full object-cover" />
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center gap-1 min-w-0">
                                                                <span className="text-[13px] font-semibold text-[var(--app-text)] truncate">{u.username}</span>
                                                                <VerifiedBadge isFounder={u.role === 'Founder'} isUser={u.role !== 'Founder'} className="w-3.5 h-3.5 shrink-0" user={u} />
                                                            </div>
                                                            <div className="text-[10.5px] text-[var(--app-secondary)] truncate">
                                                                {online ? t('ONLINE', 'Online') : (u.role === 'Founder' ? t('ROLE_FOUNDER', 'Founder') : t('ROLE_MEMBER', 'Member'))}
                                                            </div>
                                                        </div>
                                                        <span className={`w-2 h-2 rounded-full shrink-0 ${online ? 'bg-emerald-400' : 'bg-white/15'}`} />
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Trending Tags */}
                            {Array.isArray(trendingHashtagStats) && trendingHashtagStats.length > 0 && (
                                <div className="rounded-[16px] border border-[var(--app-border)] bg-[var(--app-card-bg,#0d1015)] overflow-hidden">
                                    <div className="px-3.5 py-2.5 border-b border-[var(--app-border)] flex items-center justify-between">
                                        <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--app-secondary)]">{t('TRENDING_TAGS', 'Trending')}</span>
                                        <Icons.Hash className="w-3.5 h-3.5 text-red-500" />
                                    </div>
                                    <div className="p-2 flex flex-col gap-0.5">
                                        {trendingHashtagStats.slice(0, 6).map((item) => {
                                            const isFollowed = followedHashtags.includes(item.key);
                                            return (
                                                <div
                                                    key={item.key}
                                                    onClick={() => handleHashtagClick(item.label)}
                                                    className="w-full px-2.5 py-2 rounded-[10px] hover:bg-[var(--app-hover)] flex flex-col gap-1.5 transition-colors cursor-pointer text-left"
                                                >
                                                    <span className="w-full text-[13px] font-semibold text-[var(--app-text)] leading-snug truncate">{item.label}</span>
                                                    <div className="w-full flex items-center justify-between gap-2">
                                                        <span className="min-w-0 flex-1 flex flex-col leading-tight">
                                                            <span className="block text-[11px] font-mono text-[var(--app-secondary)] tabular-nums truncate">{item.count} {t('POSTS_LABEL', 'posts')}</span>
                                                            <span className="block text-[10.5px] font-mono text-red-500/85 tabular-nums truncate">{hashtagFollowCounts[item.key] || 0} {t('FOLLOWERS_LABEL', 'followers')}</span>
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                playCyberSFX(isFollowed ? 'cyber_toggle_off' : 'cyber_toggle_on');
                                                                handleToggleFollowHashtag(item.label);
                                                            }}
                                                            className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer whitespace-nowrap transition-colors ${isFollowed ? 'bg-red-600/15 border-red-600/40 text-red-500' : 'bg-transparent border-[var(--app-border)] text-[var(--app-secondary)] hover:text-[var(--app-text)]'}`}
                                                        >
                                                            {isFollowed ? `${t('FOLLOWING_TAG', 'Following')} ✓` : t('FOLLOW_TAG', 'Follow')}
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Clean Footer */}
                            <div className="mt-auto px-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[var(--app-secondary)]">
                                <button type="button" onClick={() => setIsTermsOpen(true)} className="hover:text-[var(--app-text)] transition-colors cursor-pointer">{t('TERMS_OF_SERVICE')}</button>
                                <span>·</span>
                                <button type="button" onClick={() => setIsPrivacyOpen(true)} className="hover:text-[var(--app-text)] transition-colors cursor-pointer">{t('PRIVACY_POLICY')}</button>
                            </div>
                        </aside>
                        )}
                    </div>

                    <ScrollToTop mainScrollRef={mainScrollRef} />


                    <ProfileModal 
                        isOpen={isProfileOpen}
                        onClose={() => { setIsProfileOpen(false); setProfileNavStack([]); }}
                        canProfileBack={profileNavStack.length > 0}
                        onProfileBack={goBackProfile}
                        profileUser={profileUser}
                        currentUser={user}
                        allUsers={users}
                        preloadedPosts={preloadedProfilePosts}
                        posts={posts}
                        onFollow={handleFollow}
                        onUpdateUser={handleUpdateUser}
                        onViewProfile={viewProfile}
                        onOpenChat={handleOpenChat}
                        onOpenDetail={setSelectedPost}
                        selectedPost={selectedPost}
                        imgKey={imgKey}
                        setImgKey={setImgKey}
                        fetchSpecificUser={fetchUsers}
                        lastDeletedPostId={lastDeletedPostId}
                        followLoading={followLoading}
                        addToast={addToast}
                        onDeletePost={handleDeletePost}
                        onLike={handleLike}
                        onDislike={handleDislike}
                        onRepost={handleRepost}
                        onSave={handleSavePost}
                        onReact={handleReactPost}
                        onComment={handleComment}
                        onEditComment={handleEditComment}
                        onDeleteComment={handleDeleteComment}
                        onLikeComment={handleLikeComment}
                        onReactComment={handleReactComment}
                        onPinComment={handlePinComment}
                        onEditPost={(post) => { setPostToEdit(post); setIsEditOpen(true); }}
                        onShare={handleShare}
                        onShareProfile={setShareModalProfile}
                        onHashtagClick={handleHashtagClick}
                        onOpenCreate={() => {
                            setIsProfileOpen(false);
                            setProfileNavStack([]);
                            requestAnimationFrame(() => {
                                setCreateModeStory(true);
                                setIsCreateOpen(true);
                            });
                        }}
                        loadingActions={loadingActions}
                        deletingPostIds={deletingPostIds}
                        onOpenSubscription={() => setIsSubscriptionOpen(true)}
                        onMediaClick={(post) => (post?.image && !post?.videoUrl && !post?.audioUrl) ? setLightboxPost(post) : setSelectedPost(post)}
                        onOpenWebsiteBuilder={() => setIsWebsiteBuilderOpen(true)}
                        onOpenComments={openCommentsWindow}
                    />
                    <ChatModal isOpen={isChatOpen} onClose={() => { setIsChatOpen(false); setChatTarget(null); }} user={user} allUsers={users} initialChatUser={chatTarget} addToast={addToast} fetchSpecificUser={fetchUsers} />

                    {isBubbleSpaceOpen && (
                        <BubbleSpace user={user} onClose={() => setIsBubbleSpaceOpen(false)} />
                    )}

                    <BottomNavbar
                        activeTab={activeTab}
                        onTabChange={(tab) => {
                            if (tab === 'exchange' && !is18PlusVerified) {
                                setShowAgeModal(true);
                            } else if (tab === 'profile') {
                                if (user) viewProfile(user);
                            } else {
                                setActiveTab(tab);
                            }
                        }}
                        alerts={alerts}
                        user={user}
                        onCreate={() => setIsCreateOpen(true)}
                        onProfile={() => user && viewProfile(user)}
                        ProfileAvatar={ProfileAvatar}
                        isProfileActive={isProfileOpen && profileUser && user && isSameId(profileUser._id, user._id)}
                        onOpenBubbles={() => setIsBubbleSpaceOpen(true)}
                    />

                    <NavigationDrawer
                        isOpen={isDrawerOpen}
                        onClose={() => setIsDrawerOpen(false)}
                        user={user}
                        allUsers={users}
                        alerts={alerts}
                        activeTab={activeTab}
                        onOpenBubbles={() => setIsBubbleSpaceOpen(true)}
                        onNavigate={(tab) => {
                            if (tab === 'chat') {
                                handleOpenChat();
                            } else {
                                setActiveTab(tab);
                            }
                        }}
                        onViewProfile={viewProfile}
                        onOpenSettings={() => setIsSettingsOpen(true)}
                        onOpenWebsiteBuilder={() => setIsWebsiteBuilderOpen(true)}
                        onOpenSubscription={() => setIsSubscriptionOpen(true)}
                        onOpenTerms={() => setIsTermsOpen(true)}
                        onOpenPrivacy={() => setIsPrivacyOpen(true)}
                        onLogout={logout}
                        onOpenChat={handleOpenChat}
                        t={t}
                    />
                    <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} logout={logout} user={user} onUpdateUser={handleUpdateUser} />
                    <SubscriptionModal isOpen={isSubscriptionOpen} onClose={() => setIsSubscriptionOpen(false)} user={user} onUpdateUser={handleUpdateUser} />

                    <>
                        {isWebsiteBuilderOpen && (
                            <WebsiteManager 
                                user={user}
                                onUpdateUser={handleUpdateUser}
                                onBack={() => setIsWebsiteBuilderOpen(false)}
                            />
                        )}
                    </>

                    <LegalModal
                        isOpen={isTermsOpen}
                        onClose={() => setIsTermsOpen(false)}
                        title={t('TERMS_OF_SERVICE')}
                        content={
                            <div className="space-y-8">
                                <p className="text-lg text-white font-medium leading-relaxed border-l-2 border-[var(--gold-primary)] pl-4">
                                    {t('TERMS_WELCOME')}
                                </p>

                                <section className="space-y-3 relative group">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-white/5  flex items-center justify-center text-[var(--gold-primary)]">
                                            <Icons.ShieldCheck className="w-5 h-5" />
                                        </div>
                                        <h3 className="text-[var(--gold-primary)] font-black uppercase text-sm tracking-widest">{t('TERMS_S1_TITLE')}</h3>
                                    </div>
                                    <div className="pl-[52px] text-gray-400 group-hover:text-white">{t('TERMS_S1_DESC')}</div>
                                </section>

                                <section className="space-y-3 relative group">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-white/5  flex items-center justify-center text-[var(--gold-primary)]">
                                            <Icons.Activity className="w-5 h-5" />
                                        </div>
                                        <h3 className="text-[var(--gold-primary)] font-black uppercase text-sm tracking-widest">{t('TERMS_S2_TITLE')}</h3>
                                    </div>
                                    <div className="pl-[52px] text-gray-400 group-hover:text-white">{t('TERMS_S2_DESC')}</div>
                                </section>

                                <section className="space-y-3 relative group">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-white/5  flex items-center justify-center text-[var(--gold-primary)]">
                                            <Icons.Zap className="w-5 h-5" />
                                        </div>
                                        <h3 className="text-[var(--gold-primary)] font-black uppercase text-sm tracking-widest">{t('TERMS_S3_TITLE')}</h3>
                                    </div>
                                    <div className="pl-[52px] text-gray-400 group-hover:text-white">{t('TERMS_S3_DESC')}</div>
                                </section>

                                <div className="pt-6 border-t border-white/5 flex items-center gap-3">
                                    <Icons.Info className="w-4 h-4 text-red-500" />
                                    <p className="text-[11px] text-red-500/80 font-black uppercase tracking-[0.2em]">{t('TERMS_FOOTER')}</p>
                                </div>
                            </div>
                        }
                        t={t}
                    />

                    <LegalModal
                        isOpen={isPrivacyOpen}
                        onClose={() => setIsPrivacyOpen(false)}
                        title={t('PRIVACY_POLICY')}
                        content={
                            <div className="space-y-8">
                                <div className="p-3 sm:p-4 bg-white/5  rounded-2xl flex items-center gap-3 sm:gap-5">
                                    <div className="w-10 h-10 sm:w-12 sm:h-12 bg-[var(--gold-primary)]/10 rounded-full flex items-center justify-center text-[var(--gold-primary)] shrink-0">
                                        <Icons.Lock className="w-5 h-5 sm:w-6 sm:h-6" />
                                    </div>
                                    <p className="text-white font-medium leading-tight text-sm sm:text-base min-w-0 break-words">{t('PRIVACY_WELCOME')}</p>
                                </div>

                                <section className="space-y-3">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-white/5  flex items-center justify-center text-[var(--gold-primary)]">
                                            <Icons.HardDrive className="w-4 h-4" />
                                        </div>
                                        <h3 className="text-white font-black uppercase text-sm tracking-tighter">{t('PRIVACY_S1_TITLE')}</h3>
                                    </div>
                                    <p className="text-gray-400 leading-relaxed pl-11">{t('PRIVACY_S1_DESC')}</p>
                                </section>

                                <section className="space-y-3">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-white/5  flex items-center justify-center text-[var(--gold-primary)]">
                                            <Icons.Fingerprint className="w-4 h-4" />
                                        </div>
                                        <h3 className="text-white font-black uppercase text-sm tracking-tighter">{t('PRIVACY_S2_TITLE')}</h3>
                                    </div>
                                    <p className="text-gray-400 leading-relaxed pl-11">{t('PRIVACY_S2_DESC')}</p>
                                </section>

                                <section className="space-y-3">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-white/5  flex items-center justify-center text-[var(--gold-primary)]">
                                            <Icons.User className="w-4 h-4" />
                                        </div>
                                        <h3 className="text-white font-black uppercase text-sm tracking-tighter">{t('PRIVACY_S3_TITLE')}</h3>
                                    </div>
                                    <p className="text-gray-400 leading-relaxed pl-11">{t('PRIVACY_S3_DESC')}</p>
                                </section>
                            </div>
                        }
                        t={t}
                    />

                    {selectedCartel && (
                        <CartelView 
                            cartel={selectedCartel} 
                            user={user} 
                            t={t} 
                            onBack={() => setSelectedCartel(null)}
                            onUpdateCartel={(updated) => setSelectedCartel(updated)}
                        />
                    )}
                    <CreateModal
                        isOpen={isCreateOpen}
                        onClose={() => { setIsCreateOpen(false); setCreateModeStory(false); setCreateInitialDesc(''); }}
                        onCreatePost={handleCreatePost}
                        user={user}
                        forceStory={createModeStory}
                        initialDesc={createInitialDesc}
                        trendingStats={trendingHashtagStats}
                    />
                    <HashtagHubModal
                        tag={activeHashtag}
                        onClose={() => setActiveHashtag(null)}
                        posts={posts}
                        users={users}
                        user={user}
                        trendingStats={trendingHashtagStats}
                        followedHashtags={followedHashtags}
                        followCounts={hashtagFollowCounts}
                        onToggleFollowHashtag={handleToggleFollowHashtag}
                        onComposeWithHashtag={(tagLabel) => {
                            setActiveHashtag(null);
                            setCreateInitialDesc(`${tagLabel} `);
                            setCreateModeStory(false);
                            setIsCreateOpen(true);
                        }}
                        onSelectHashtag={(nextTag) => setActiveHashtag(nextTag)}
                        renderPostCard={(p) => (
                            <PostCard
                                post={p}
                                user={user}
                                allUsers={users}
                                onLike={handleLike}
                                onDislike={handleDislike}
                                onRepost={handleRepost}
                                onReact={handleReactPost}
                                onComment={handleComment}
                                onDelete={handleDeletePost}
                                onViewProfile={(u) => { setActiveHashtag(null); viewProfile(u); }}
                                onOpenDetail={setSelectedPost}
                                onOpenChat={handleOpenChat}
                                onEditComment={handleEditComment}
                                onDeleteComment={handleDeleteComment}
                                onLikeComment={handleLikeComment}
                                onReactComment={handleReactComment}
                                onPinComment={handlePinComment}
                                onEditPost={(post) => { setPostToEdit(post); setIsEditOpen(true); }}
                                onShare={handleShare}
                                onHashtagClick={handleHashtagClick}
                                onMediaClick={(post) => (post?.image && !post?.videoUrl && !post?.audioUrl) ? setLightboxPost(post) : setSelectedPost(post)}
                                loadingActions={loadingActions}
                                cacheKey={imgKey}
                                onOpenSubscription={() => setIsSubscriptionOpen(true)}
                                openCommentsInModal={true}
                                onOpenComments={openCommentsWindow}
                            />
                        )}
                        onOpenMedia={(post) => (post?.image && !post?.videoUrl && !post?.audioUrl) ? setLightboxPost(post) : setSelectedPost(post)}
                        onViewProfile={(u) => { setActiveHashtag(null); viewProfile(u); }}
                        ProfileAvatar={ProfileAvatar}
                        VerifiedBadge={VerifiedBadge}
                        resolveMediaUrl={resolveMediaUrl}
                        t={t}
                    />
                    <EditPostModal isOpen={isEditOpen} onClose={() => { setIsEditOpen(false); setPostToEdit(null); }} onSuccess={() => { setIsEditOpen(false); setPostToEdit(null); fetchPosts(); }} post={postToEdit} user={user} />
                    {commentsPostId && (
                        <CommentView
                            postId={commentsPostId}
                            initialPost={posts.find(p => isSameId(p._id, commentsPostId)) || null}
                            user={user}
                            allUsers={users}
                            readOnly={false}
                            onPostUpdated={(updated) => {
                                if (!updated?._id) return;
                                setPosts(prev => prev.map(p => isSameId(p._id, updated._id) ? { ...p, ...updated } : p));
                                if (selectedPost && isSameId(selectedPost._id, updated._id)) {
                                    setSelectedPost(prev => prev ? { ...prev, ...updated } : prev);
                                }
                            }}
                            onClose={() => setCommentsPostId(null)}
                            onViewProfile={(u) => {
                                setCommentsPostId(null);
                                viewProfile(u);
                            }}
                            onHashtagClick={(tag) => {
                                setCommentsPostId(null);
                                handleHashtagClick(tag);
                            }}
                        />
                    )}
                    {selectedPost && (
                        <PostDetailModal
                            post={selectedPost}
                            user={user}
                            allUsers={users}
                            onClose={() => setSelectedPost(null)}
                            onLike={handleLike}
                            onDislike={handleDislike}
                            onRepost={handleRepost}
                            onSave={handleSavePost}
                            onReact={handleReactPost}
                            onOpenChat={handleOpenChat}
                            onComment={handleComment}
                            onDelete={(pid) => {
                                handleDeletePost(pid);
                            }}
                            onEdit={(post) => { setPostToEdit(post); setIsEditOpen(true); }}
                            onEditComment={handleEditComment}
                            onDeleteComment={handleDeleteComment}
                            onLikeComment={handleLikeComment}
                            onReactComment={handleReactComment}
                            onPinComment={handlePinComment}
                            onShare={handleShare}
                            loadingActions={loadingActions}
                            onClearComments={(postId) => {
                                setPosts(prev => prev.map(p => p._id === postId ? { ...p, comments: [] } : p));
                                setSelectedPost(prev => prev ? { ...prev, comments: [] } : null);
                            }}
                            onViewProfile={(u) => {
                                setSelectedPost(null);
                                viewProfile(u);
                            }}
                            onHashtagClick={(tag) => {
                                setSelectedPost(null);
                                handleHashtagClick(tag);
                            }}
                        />
                    )}
                </div>
            )}
            
            {shareModalPost && (
                <div className="fixed inset-0 z-[3000] flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl">
                    <button onClick={() => setShareModalPost(null)} className="absolute top-4 right-4 p-3 bg-transparent hover:bg-white/10 hover:scale-105 active:scale-95 rounded-full transition-all duration-300 group">
                        <Icons.X className="w-6 h-6 text-red-500 group-hover:text-red-400 group-hover:rotate-90 transition-all duration-300" />
                    </button>
                    
                    <div className="bg-black  rounded-[20px] max-w-[400px] w-full overflow-hidden shadow-2xl">
                        <div id="share-card-content" className="bg-[#0a0a0a] p-6 pb-8 relative overflow-hidden flex flex-col items-center text-center">
                            {/* Watermark */}
                            <div className="absolute top-4 right-6 opacity-10 font-black italic text-2xl tracking-tighter text-white">LEGACY</div>
                            
                            {/* Author */}
                            <div className="flex items-center gap-3 mb-4 w-full justify-center">
                                <div className="w-12 h-12 rounded-full bg-gray-800 overflow-hidden shrink-0">
                                    <ProfileAvatar user={shareModalPost.author} />
                                </div>
                                <div className="flex flex-col items-start text-left max-w-[calc(100%-60px)]">
                                    <div className="font-bold text-white text-base flex flex-wrap items-center gap-1.5 leading-none w-full">
                                        <span className="truncate">{shareModalPost.author?.username}</span>
                                        <VerifiedBadge isFounder={shareModalPost.author?.role === 'Founder'} isUser={shareModalPost.author?.role !== 'Founder'} className="w-4 h-4 shrink-0" user={shareModalPost.author} />
                                        {getActiveStreak(shareModalPost?.author) > 0 && <span className="text-orange-500 font-bold text-xs shrink-0 flex items-center gap-0.5"><Icons.Streak className="w-[1.2em] h-[1.2em]" />{getActiveStreak(shareModalPost?.author)}{isTopStreak(shareModalPost?.author) && <span className="ml-1.5 px-1.5 py-0.5 bg-gradient-to-r from-orange-400 to-red-500 text-black text-[9px] font-black uppercase rounded-sm shadow-md tracking-widest leading-none align-middle inline-flex items-center gap-0.5"><Icons.TrendingUp className="w-2.5 h-2.5" /> TOP</span>}</span>}
                                        {shareModalPost.author?.profileDescriptor && PROFILE_DESCRIPTOR_MAP[shareModalPost.author.profileDescriptor] && (
                                            <div className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 backdrop-blur-xl text-[9px] font-black uppercase tracking-wider shrink-0 ${getDescriptorAccentClass(shareModalPost.author.profileDescriptor, shareModalPost.author?.role).replace(/rounded-none/g, "")}`}>
                                                {React.createElement(PROFILE_DESCRIPTOR_MAP[shareModalPost.author.profileDescriptor].Icon, { className: "w-2.5 h-2.5 shrink-0" })}
                                                <span className="text-[9px] font-black uppercase tracking-[0.12em]">{t(`DESC_${shareModalPost.author.profileDescriptor.toUpperCase()}`, PROFILE_DESCRIPTOR_MAP[shareModalPost.author.profileDescriptor].label)}</span>
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 mt-1.5 shrink-0 text-gray-400 text-xs">
                                        <div className="truncate">{formatUserHandle(shareModalPost.author?.username)}</div>
                                        <span className="opacity-50 mx-1 shrink-0">•</span>
                                        <CyberDate date={shareModalPost.createdAt} t={t} lang={currentLanguage} />
                                    </div>
                                </div>
                            </div>
                            
                            {/* Text */}
                            {shareModalPost.desc && (
                                <div className="text-white text-base leading-relaxed mb-4 whitespace-pre-wrap break-words overflow-wrap-readable text-left w-full">
                                    {parseText(shareModalPost.desc, handleHashtagClick, (username) => {
                                        const u = users?.find(user => String(user.username).toLowerCase() === String(username).toLowerCase());
                                        if (u) viewProfile(u);
                                    })}
                                </div>
                            )}
                            
                            {/* Media - FULL COVER/CONTAIN */}
                            {postHasMedia(shareModalPost) && (
                                <div className="w-full rounded-[14px] overflow-hidden  bg-black mb-2 flex items-center justify-center">
                                    {shareModalPost.videoUrl && !shareModalPost.image && !shareModalPost.thumbnailUrl ? (
                                        <video 
                                            src={resolveMediaUrl(shareModalPost.videoUrl, 1200)} 
                                            className="w-full h-auto object-contain max-h-[400px]" 
                                            controls
                                            controlsList="nodownload"
                                        />
                                    ) : (
                                        <img 
                                            src={resolveMediaUrl(shareModalPost.image || shareModalPost.thumbnailUrl, 1200)} 
                                            className="w-full h-auto object-contain max-h-[400px]" 
                                            alt="" 
                                        />
                                    )}
                                </div>
                            )}
                            
                            {/* Footer stats */}
                            <div className="flex items-center gap-6 mt-4 text-gray-500 text-sm font-medium">
                                <div className="flex items-center gap-1.5"><Icons.Heart className="w-4 h-4 text-[#E0245E] fill-current" /> {shareModalPost.likes?.length || 0}</div>
                                <div className="flex items-center gap-1.5"><Icons.MessageSquare className="w-4 h-4" /> {shareModalPost.comments?.length || 0}</div>
                                <div className="flex items-center gap-1.5"><Icons.Repost className="w-4 h-4 text-[#17BF63]" /> {shareModalPost.reposts?.length || 0}</div>
                            </div>
                        </div>
                        
                        {/* Actions */}
                        <div className="p-4 bg-white/5 border-t border-white/10 flex gap-3">
                            <button 
                                onClick={async () => {
                                    const shareUrl = `${window.location.origin}${buildPublicUrl('post', shareModalPost._id, { lang: currentLanguage })}`;
                                    if (navigator.share) {
                                        try { await navigator.share({ title: 'Legacy Post', url: shareUrl }); } catch (e) { }
                                    } else {
                                        navigator.clipboard.writeText(shareUrl);
                                        addToast(t('PROFILE_LINK_COPIED') || "Link copied!", "success");
                                    }
                                    setShareModalPost(null);
                                }}
                                className="flex-1 bg-white text-black font-black py-3 rounded-[14px] flex items-center justify-center gap-2 hover:bg-gray-200"
                            >
                                <Icons.Share className="w-5 h-5" />
                                SHARE LINK
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Fullscreen Twitter Media Lightbox */}
            {lightboxPost && (
                <ImageLightbox
                    src={resolveMediaUrl(lightboxPost.image || lightboxPost.thumbnailUrl || lightboxPost.videoUrl, null, false, false)}
                    post={lightboxPost}
                    user={user}
                    onLike={handleLike}
                    onDislike={handleDislike}
                    onRepost={handleRepost}
                    onComment={(p) => {
                        setLightboxPost(null);
                        setSelectedPost(p);
                    }}
                    onShare={handleShare}
                    onClose={() => setLightboxPost(null)}
                    alt="Post media"
                />
            )}

            {/* Profile Share Modal */}
            {shareModalProfile && (
                <div className="fixed inset-0 z-[3000] flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl">
                    <button onClick={() => setShareModalProfile(null)} className="absolute top-4 right-4 p-3 bg-transparent hover:bg-white/10 hover:scale-105 active:scale-95 rounded-full transition-all duration-300 group">
                        <Icons.X className="w-6 h-6 text-red-500 group-hover:text-red-400 group-hover:rotate-90 transition-all duration-300" />
                    </button>
                    
                    <div className="bg-black  rounded-[20px] max-w-[360px] w-full overflow-hidden shadow-2xl">
                        <div id="share-card-content" className="bg-[#0a0a0a] relative overflow-hidden flex flex-col items-center pt-10 pb-8 px-6 text-center">
                            {/* Watermark */}
                            <div className="absolute top-4 right-6 opacity-10 font-black italic text-xl tracking-tighter text-white">LEGACY</div>
                            
                            {/* Profile Image */}
                              <div className="w-24 h-24 rounded-full bg-black overflow-hidden  shrink-0 mb-4">
                                  <ProfileAvatar user={shareModalProfile} size="large" />
                              </div>
                            
                            {/* Profile Name & Badge */}
                            <div className="flex flex-col items-center justify-center gap-2 mb-1">
                                <div className="font-black text-white text-2xl flex items-center justify-center gap-2 leading-none">
                                    {shareModalProfile.username}
                                    <VerifiedBadge isFounder={shareModalProfile.role === 'Founder'} isUser={shareModalProfile.role !== 'Founder'} className="w-6 h-6 shrink-0" user={shareModalProfile} />
                                    {getActiveStreak(shareModalProfile) > 0 && <span className="text-orange-500 font-bold text-lg shrink-0 flex items-center gap-1"><Icons.Streak className="w-[1.2em] h-[1.2em]" />{getActiveStreak(shareModalProfile)}{isTopStreak(shareModalProfile) && <span className="ml-1.5 px-1.5 py-0.5 bg-gradient-to-r from-orange-400 to-red-500 text-black text-[9px] font-black uppercase rounded-sm shadow-md tracking-widest leading-none align-middle inline-flex items-center gap-0.5"><Icons.TrendingUp className="w-2.5 h-2.5" /> TOP</span>}</span>}
                                </div>
                                {shareModalProfile.profileDescriptor && PROFILE_DESCRIPTOR_MAP[shareModalProfile.profileDescriptor] && (
                                    <div className={`profile-descriptor-badge inline-flex items-center gap-2 rounded-full border px-4 py-1.5 backdrop-blur-xl transition-all duration-300 ${getDescriptorAccentClass(shareModalProfile.profileDescriptor, shareModalProfile.role)}`}>
                                        {React.createElement(PROFILE_DESCRIPTOR_MAP[shareModalProfile.profileDescriptor].Icon, { className: "w-3.5 h-3.5 shrink-0" })}
                                        <span className="text-[11px] font-bold tracking-wide">{t(`DESC_${shareModalProfile.profileDescriptor.toUpperCase()}`, PROFILE_DESCRIPTOR_MAP[shareModalProfile.profileDescriptor].label)}</span>
                                    </div>
                                )}
                            </div>
                            <div className="mb-4" />
                            {getFounderAffiliation(shareModalProfile) && (
                                <FounderAffiliationBadge 
                                    username={getFounderAffiliation(shareModalProfile)} 
                                    size="sm" 
                                    maxTextWidth="max-w-none" 
                                    className="mb-4" 
                                    onViewProfile={(u) => { setShareModalProfile(null); viewProfile(u); }}
                                />
                            )}
                            
                            {/* Bio */}
                            {shareModalProfile.bio && (
                                <p className="text-gray-300 text-sm leading-relaxed mb-6 whitespace-pre-wrap">{shareModalProfile.bio}</p>
                            )}
                            
                            {/* Stats */}
                            <div className="flex items-center justify-center gap-8 w-full border-t border-white/10 pt-6">
                                <div className="flex flex-col items-center">
                                    <div className="font-black text-white text-xl">{getUniqueCount(shareModalProfile.followers)}</div>
                                    <div className="text-gray-500 text-[10px] font-black uppercase tracking-widest">{t('FOLLOWERS', 'Followers')}</div>
                                </div>
                                <div className="flex flex-col items-center">
                                    <div className="font-black text-white text-xl">{getUniqueCount(shareModalProfile.following)}</div>
                                    <div className="text-gray-500 text-[10px] font-black uppercase tracking-widest">{t('FOLLOWING', 'Following')}</div>
                                </div>
                            </div>
                        </div>
                        
                        {/* Actions */}
                        <div className="p-4 bg-white/5 border-t border-white/10 flex gap-3">
                            <button 
                                onClick={async () => {
                                    const shareUrl = `${window.location.origin}${buildPublicUrl('profile', shareModalProfile.username, { lang: currentLanguage })}`;
                                    if (navigator.share) {
                                        try { await navigator.share({ title: 'Legacy Profile', url: shareUrl }); } catch (e) { }
                                    } else {
                                        navigator.clipboard.writeText(shareUrl);
                                        addToast(t('PROFILE_LINK_COPIED') || "Link copied!", "success");
                                    }
                                    setShareModalProfile(null);
                                }}
                                className="flex-1 bg-white text-black font-black py-3 rounded-[14px] flex items-center justify-center gap-2 hover:bg-gray-200"
                            >
                                <Icons.Share className="w-5 h-5" />
                                SHARE PROFILE
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Age Verification Modal */}
            {showAgeModal && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl">
                    <div className="bg-black rounded-[24px] max-w-[400px] w-full overflow-hidden shadow-2xl border border-white/10">
                        <div className="p-8 text-center">
                            <h2 className="text-2xl font-black text-white uppercase tracking-widest mb-2">WARNING</h2>
                            <p className="text-gray-400 text-sm mb-6">You must be 18 years or older to access Empire Capital.</p>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setShowAgeModal(false)}
                                    className="flex-1 py-3 rounded-[14px] bg-white/5 border border-white/10 text-white font-bold text-sm uppercase tracking-wide hover:bg-white/10 transition-all active:scale-95"
                                >
                                    I'm Under 18
                                </button>
                                <button
                                    onClick={() => {
                                        setIs18PlusVerified(true);
                                        setShowAgeModal(false);
                                    }}
                                    className="flex-1 py-3 rounded-[14px] bg-gradient-to-r from-[#1D9BF0] to-[#60A5FA] text-black font-black text-sm uppercase tracking-wide hover:scale-105 transition-all active:scale-95 shadow-lg"
                                >
                                    I'm 18+
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Pop-out toast banners removed per user preference */}
        </div>
    );
};

export default App;










