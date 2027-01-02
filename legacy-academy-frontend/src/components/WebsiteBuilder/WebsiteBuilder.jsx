import React, { useState, useEffect, useRef, useMemo, useDeferredValue } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import * as Icons from 'lucide-react';
import { useTranslation } from '../../translations';
import axios from '../../api';
import { simulateAIGeneration } from './aiSimulator';
import { WebsiteTemplateRenderer } from './WebsiteTemplates';
import {
    THEME_COLORS,
    TYPOGRAPHY_OPTIONS,
    TYPOGRAPHY_CATEGORIES,
    TYPOGRAPHY_PAIRINGS,
    TEMPLATE_CATALOG,
    TEMPLATE_CATEGORIES,
    getContrastInk,
    ensureGoogleFontLoaded,
    ensureTypographyCatalogLoaded,
    ensureTypographyCategoryLoaded,
    isLightPalette,
    isScriptFont,
    isSingleWeightFont,
    isScriptOrSingleWeightFont
} from './themePresets';
import { useVisualViewportBounds, getViewportOverlayStyle } from '../../utils/visualViewport';
import { playCyberSFX } from '../../utils/sounds';

const XIcon = ({ className }) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
    </svg>
);

const TiktokIcon = ({ className }) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.85.12V9.36a6.34 6.34 0 0 0-5.74 2.8 6.34 6.34 0 0 0 .89 7.9 6.34 6.34 0 0 0 8.04-.3 6.33 6.33 0 0 0 2.35-4.83V9.12a8.28 8.28 0 0 0 4.57 1.34V7.01a4.83 4.83 0 0 1-.85-.32z"/>
    </svg>
);

export const WebsiteBuilder = ({ initialConfig, websiteIndex, onExit, user, onUpdateUser, websitesArray }) => {
    const { t } = useTranslation();
    const [zoomImage, setZoomImage] = useState(null);
    const [saving, setSaving] = useState(false);
    const [published, setPublished] = useState(false);
    const [activeTab, setActiveTab] = useState('newest'); // desktop, mobile

    // Mobile specific tab (form vs preview)
    const [mobileTab, setMobileTab] = useState('form');
    
    // Preview: always desktop (full size) by default - mobile frame removed from desktop
    const [previewMode, setPreviewMode] = useState('desktop');

    // AI Generator State
    const [aiPrompt, setAiPrompt] = useState('');
    const [isGeneratingAI, setIsGeneratingAI] = useState(false);
    const [templateCategory, setTemplateCategory] = useState('all');
    const [fontCategory, setFontCategory] = useState('all');
    const [fontTarget, setFontTarget] = useState('heading'); // 'heading' | 'body'
    const [fontSearch, setFontSearch] = useState('');
    // Increments whenever a webfont finishes loading → forces a repaint so the
    // preview/list never keep showing the fallback face after a font swap.
    const [fontsTick, setFontsTick] = useState(0);
    const { viewportBounds } = useVisualViewportBounds(true);

    useEffect(() => {
        let cancelled = false;
        ensureTypographyCatalogLoaded().then(() => {
            if (!cancelled) setFontsTick((t) => t + 1);
        });
        return () => { cancelled = true; };
    }, []);
    
    // Publish success state
    const [showPublishSuccess, setShowPublishSuccess] = useState(false);
    const [showSaveSuccess, setShowSaveSuccess] = useState(false);
    const [publishError, setPublishError] = useState('');
    const [copyToast, setCopyToast] = useState(false);
    const autoSaveTimerRef = useRef(null);
    const pendingExplicitActionRef = useRef(false);
    const configRef = useRef(null);
    const saveSeqRef = useRef(0);
    const saveChainRef = useRef(Promise.resolve());
    const isInitialMountRef = useRef(true);

    const targetSiteIndex = websiteIndex !== undefined && websiteIndex !== null ? websiteIndex : (websitesArray?.length || 0);
    const getLiveSiteUrl = (withCacheBust = false) => {
        const base = `${window.location.origin}/?site=${encodeURIComponent(user?.username || '')}&index=${targetSiteIndex}`;
        return withCacheBust ? `${base}&v=${Date.now()}` : base;
    };

    const handleCopyUrl = (e) => {
        if (e) e.preventDefault();
        const url = getLiveSiteUrl(false);
        try {
            navigator.clipboard.writeText(url);
        } catch (err) {
            try {
                const textArea = document.createElement("textarea");
                textArea.value = url;
                document.body.appendChild(textArea);
                textArea.focus();
                textArea.select();
                document.execCommand('copy');
                document.body.removeChild(textArea);
            } catch(e2){}
        }
        setCopyToast(true);
        setTimeout(() => setCopyToast(false), 2000);
    };

    const existingWebsite = initialConfig || {};
    
    const [config, setConfig] = useState(() => {
        const base = existingWebsite || {};
        const normalizedProducts = (base.products || []).map(p => {
            // Use p.sizes if it is explicitly defined (even as empty array = user deleted sizes)
            // Only fall back to clothingSizes/shoeSizes if p.sizes is completely undefined/null
            let canonicalSizes;
            if (p.sizes !== undefined && p.sizes !== null) {
                canonicalSizes = Array.isArray(p.sizes) ? p.sizes : [];
            } else if (p.clothingSizes && Array.isArray(p.clothingSizes) && p.clothingSizes.length) {
                canonicalSizes = p.clothingSizes;
            } else if (p.shoeSizes && Array.isArray(p.shoeSizes) && p.shoeSizes.length) {
                canonicalSizes = p.shoeSizes;
            } else {
                canonicalSizes = [];
            }
            // Only keep sizeLinks that correspond to existing canonicalSizes
            const cleanLinks = {};
            canonicalSizes.forEach(sz => {
                if (p.sizeLinks && (sz in p.sizeLinks)) cleanLinks[sz] = p.sizeLinks[sz];
            });
            const { clothingSizes: _c, shoeSizes: _sh, sizes: _sz, sizeLinks: _sl, ...rest } = p;
            return { ...rest, sizes: canonicalSizes, sizeLinks: cleanLinks };
        });
        return {
            template: base.template || 'classic',
            businessName: base.businessName || '',
            slogan: base.slogan || '',
            description: base.description || '',
            logo: base.logo || '',
            coverImage: base.coverImage || '',
            palette: base.palette || 'gold',
            font: base.font || 'Inter',
            bodyFont: base.bodyFont || '',
            headingTracking: base.headingTracking || '',
            headingWeight: base.headingWeight || '',
            fontScale: base.fontScale || 1,
            ctaText: base.ctaText || '',
            ctaLink: base.ctaLink || '',
            navLink1: base.navLink1 || '',
            navLink2: base.navLink2 || '',
            navLink3: base.navLink3 || '',
            featuresTitle: base.featuresTitle || '',
            features: base.features || [],
            aboutText: base.aboutText || '',
            contactEmail: base.contactEmail || '',
            contactPhone: base.contactPhone || '',
            socialX: base.socialX || '',
            socialInstagram: base.socialInstagram || '',
            socialLinkedin: base.socialLinkedin || '',
            socialTiktok: base.socialTiktok || '',
            socialYoutube: base.socialYoutube || '',
            socialFacebook: base.socialFacebook || '',
            socialWhatsapp: base.socialWhatsapp || '',
            hasStore: base.hasStore !== undefined ? base.hasStore : false,
            showAgencyStats: base.showAgencyStats !== undefined ? base.showAgencyStats : true,
            agencyStats: base.agencyStats || [],
            products: normalizedProducts,
            isDraft: base.isDraft !== undefined ? base.isDraft : false
        };
    });

    const updateConfig = (key, value) => setConfig(prev => ({ ...prev, [key]: value }));

    // Preload the selected heading/body fonts as soon as they change so the
    // live preview never renders with a missing font (avoids broken/reflowed text).
    useEffect(() => {
        let cancelled = false;
        if (config.font) {
            ensureGoogleFontLoaded(config.font).then(() => {
                if (!cancelled) setFontsTick((t) => t + 1);
            });
        }
        if (config.bodyFont) {
            ensureGoogleFontLoaded(config.bodyFont).then(() => {
                if (!cancelled) setFontsTick((t) => t + 1);
            });
        }
        return () => { cancelled = true; };
    }, [config.font, config.bodyFont]);

    // Load only the active font category lazily in batched stylesheets so we never
    // saturate the browser with 100+ simultaneous font requests on open/publish.
    useEffect(() => {
        let cancelled = false;
        const cat = fontCategory || 'script';
        const delay = cat === 'script' || cat === 'greek' ? 0 : 80;
        const timer = setTimeout(() => {
            ensureTypographyCategoryLoaded(cat).then(() => {
                if (!cancelled) setFontsTick((t) => t + 1);
            });
        }, delay);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [fontCategory]);

    const updateProduct = (pIdx, updater) => setConfig(prev => {
        const next = { ...prev, products: [...(prev.products || [])] };
        next.products[pIdx] = updater({ ...(next.products[pIdx] || {}) });
        if ('clothingSizes' in next.products[pIdx]) delete next.products[pIdx].clothingSizes;
        if ('shoeSizes' in next.products[pIdx]) delete next.products[pIdx].shoeSizes;
        return next;
    });

    // Shared image compression helper — converts a File to a compressed data URL.
    // Non-JPEG formats (PNG/WebP/GIF/SVG/AVIF/HEIC/BMP) preserve alpha transparency;
    // logos auto-trim outer transparent margins so they never look tiny inside the navbar.
    const compressImageFile = (file, maxWidth = 800, quality = 0.8, { trimAlpha = false } = {}) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = (event) => {
            const rawDataUrl = event.target?.result;
            if (!rawDataUrl || typeof rawDataUrl !== 'string') {
                reject(new Error('Invalid file'));
                return;
            }
            const mime = String(file.type || '').toLowerCase();
            const name = String(file.name || '').toLowerCase();
            const isSvg = mime.includes('svg') || /\.svg$/i.test(name);
            if (isSvg && file.size <= 512 * 1024) {
                resolve(rawDataUrl);
                return;
            }
            const isOpaqueJpeg = /^image\/jpe?g$/.test(mime) || /\.jpe?g$/i.test(name);
            const mayHaveAlpha = !isOpaqueJpeg;

            const img = new Image();
            img.onerror = () => resolve(rawDataUrl);
            img.onload = () => {
                try {
                    const natW = img.naturalWidth || img.width || 0;
                    const natH = img.naturalHeight || img.height || 0;
                    if (!natW || !natH) {
                        resolve(rawDataUrl);
                        return;
                    }
                    let srcX = 0, srcY = 0, srcW = natW, srcH = natH;
                    if (trimAlpha && mayHaveAlpha && natW <= 2400 && natH <= 2400) {
                        try {
                            const probe = document.createElement('canvas');
                            probe.width = natW;
                            probe.height = natH;
                            const pCtx = probe.getContext('2d', { alpha: true, willReadFrequently: true });
                            pCtx.clearRect(0, 0, natW, natH);
                            pCtx.drawImage(img, 0, 0, natW, natH);
                            const { data } = pCtx.getImageData(0, 0, natW, natH);
                            let minX = natW, minY = natH, maxX = -1, maxY = -1;
                            const step = natW * natH > 900000 ? 2 : 1;
                            for (let y = 0; y < natH; y += step) {
                                for (let x = 0; x < natW; x += step) {
                                    if (data[(y * natW + x) * 4 + 3] > 10) {
                                        if (x < minX) minX = x;
                                        if (x > maxX) maxX = x;
                                        if (y < minY) minY = y;
                                        if (y > maxY) maxY = y;
                                    }
                                }
                            }
                            if (maxX >= minX && maxY >= minY) {
                                const pad = Math.max(2, Math.round(Math.min(natW, natH) * 0.015));
                                srcX = Math.max(0, minX - pad);
                                srcY = Math.max(0, minY - pad);
                                srcW = Math.min(natW - srcX, (maxX - minX + 1) + pad * 2);
                                srcH = Math.min(natH - srcY, (maxY - minY + 1) + pad * 2);
                            }
                        } catch (_) {}
                    }

                    let width = srcW;
                    let height = srcH;
                    if (width > maxWidth) {
                        height = Math.max(1, Math.round((height * maxWidth) / width));
                        width = maxWidth;
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d', { alpha: mayHaveAlpha });
                    if (mayHaveAlpha) ctx.clearRect(0, 0, width, height);
                    ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, width, height);
                    if (mayHaveAlpha) {
                        const webp = canvas.toDataURL('image/webp', quality);
                        if (webp && webp.startsWith('data:image/webp')) {
                            resolve(webp);
                            return;
                        }
                        const png = canvas.toDataURL('image/png');
                        resolve(png && png.startsWith('data:image/png') ? png : rawDataUrl);
                        return;
                    }
                    const jpg = canvas.toDataURL('image/jpeg', quality);
                    resolve(jpg && jpg.startsWith('data:image/jpeg') ? jpg : rawDataUrl);
                } catch (_) {
                    resolve(rawDataUrl);
                }
            };
            img.src = rawDataUrl;
        };
        reader.readAsDataURL(file);
    });

    const pendingImagesRef = useRef({});
    configRef.current = config;

    const handleImageUpload = (e, key, maxWidth) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // Immediately show a local object-URL preview (fast, no memory overhead)
        const objectUrl = URL.createObjectURL(file);
        updateConfig(key, objectUrl);

        const compressionPromise = compressImageFile(file, Math.min(maxWidth || 1000, 1200), 0.82, {
            trimAlpha: key === 'logo',
        }).then(dataUrl => {
            updateConfig(key, dataUrl);
            if (e && e.target) e.target.value = '';
            delete pendingImagesRef.current[key];
            setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
            return dataUrl;
        }).catch(() => {
            delete pendingImagesRef.current[key];
            return objectUrl;
        });

        pendingImagesRef.current[key] = compressionPromise;
    };

    const handleFeatureImageUpload = (e, idx) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const objectUrl = URL.createObjectURL(file);
        setConfig(prev => {
            const updated = [...(prev.features || [])];
            if (updated[idx]) updated[idx] = { ...updated[idx], image: objectUrl };
            return { ...prev, features: updated };
        });
        const pendingKey = `feature:${idx}`;
        const p = compressImageFile(file, 800, 0.8).then(dataUrl => {
            setConfig(prev => {
                const updated = [...(prev.features || [])];
                if (updated[idx]) updated[idx] = { ...updated[idx], image: dataUrl };
                return { ...prev, features: updated };
            });
            if (e && e.target) e.target.value = '';
            delete pendingImagesRef.current[pendingKey];
            setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
            return dataUrl;
        }).catch(() => {
            delete pendingImagesRef.current[pendingKey];
            return objectUrl;
        });
        pendingImagesRef.current[pendingKey] = p;
    };

    const handleProductImageUpload = (e, pIdx) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const objectUrl = URL.createObjectURL(file);
        setConfig(prev => {
            const updated = [...(prev.products || [])];
            if (updated[pIdx]) updated[pIdx] = { ...updated[pIdx], image: objectUrl };
            return { ...prev, products: updated };
        });
        const pendingKey = `product:${pIdx}`;
        const p = compressImageFile(file, 900, 0.8).then(dataUrl => {
            setConfig(prev => {
                const updated = [...(prev.products || [])];
                if (updated[pIdx]) updated[pIdx] = { ...updated[pIdx], image: dataUrl };
                return { ...prev, products: updated };
            });
            if (e && e.target) e.target.value = '';
            delete pendingImagesRef.current[pendingKey];
            setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
            return dataUrl;
        }).catch(() => {
            delete pendingImagesRef.current[pendingKey];
            return objectUrl;
        });
        pendingImagesRef.current[pendingKey] = p;
    };

    const handlePublish = (isDraftParam, quiet = false) => {
        if (!user?._id && !user?.userId && !user?.id) return Promise.resolve();
        if (!quiet && saving) return Promise.resolve();

        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current);
            autoSaveTimerRef.current = null;
        }

        const mySeq = ++saveSeqRef.current;

        if (!quiet) {
            setSaving(true);
            setPublishError('');
            pendingExplicitActionRef.current = true;
        }

        const runSave = async () => {
            // If a newer save was triggered while this quiet auto-save was queued, skip this stale write
            if (quiet && mySeq !== saveSeqRef.current) return;

            try {
                const latestConfig = configRef.current || config;

                // Ensure any in-flight image compression finishes before persisting (never save ephemeral blob: URLs)
                const resolvedOverrides = {};
                const nestedFeatureImages = {};
                const nestedProductImages = {};
                const pendingKeys = Object.keys(pendingImagesRef.current);
                if (pendingKeys.length > 0) {
                    for (const key of pendingKeys) {
                        const dataUrl = await pendingImagesRef.current[key];
                        if (dataUrl && !String(dataUrl).startsWith('blob:')) {
                            if (key.startsWith('feature:')) {
                                nestedFeatureImages[Number(key.split(':')[1])] = dataUrl;
                            } else if (key.startsWith('product:')) {
                                nestedProductImages[Number(key.split(':')[1])] = dataUrl;
                            } else {
                                resolvedOverrides[key] = dataUrl;
                            }
                        }
                    }
                }

                // Use passed isDraftParam, or fallback to current config.isDraft, or default to false (live)
                const currentIsDraft = latestConfig.isDraft !== undefined ? latestConfig.isDraft : false;
                const finalIsDraft = isDraftParam !== undefined ? isDraftParam : currentIsDraft;
                
                const sourceWebsites = (Array.isArray(user?.settings?.businessWebsites) && user.settings.businessWebsites.length >= (websitesArray?.length || 0))
                    ? user.settings.businessWebsites
                    : (websitesArray || []);
                const newWebsites = [...sourceWebsites];

                const resolvedFeatures = (latestConfig.features || []).map((f, idx) => {
                    const img = nestedFeatureImages[idx] || f.image;
                    return {
                        ...f,
                        image: (typeof img === 'string' && img.startsWith('blob:')) ? (initialConfig?.features?.[idx]?.image || '') : img,
                    };
                });

                // Sanitize products: clean up old clothingSizes/shoeSizes and keep only sizes array + valid sizeLinks
                const sanitizedProducts = (latestConfig.products || []).map((p, pIdx) => {
                    const sizesArray = Array.isArray(p.sizes) ? p.sizes.filter(Boolean) : [];
                    const cleanSizeLinks = {};
                    sizesArray.forEach(sz => {
                        if (p.sizeLinks && (sz in p.sizeLinks)) cleanSizeLinks[sz] = p.sizeLinks[sz];
                    });
                    const rawImg = nestedProductImages[pIdx] || p.image;
                    const safeImg = (typeof rawImg === 'string' && rawImg.startsWith('blob:')) ? (initialConfig?.products?.[pIdx]?.image || '') : rawImg;
                    const { clothingSizes: _c, shoeSizes: _sh, sizes: _sz, sizeLinks: _sl, ...rest } = p;
                    return { ...rest, image: safeImg, sizes: sizesArray, sizeLinks: cleanSizeLinks };
                });
                const effectiveConfig = { ...latestConfig, ...resolvedOverrides, features: resolvedFeatures };
                // Strip dead blob: URLs if compression failed so live site never stores broken blob: refs
                if (typeof effectiveConfig.coverImage === 'string' && effectiveConfig.coverImage.startsWith('blob:')) {
                    effectiveConfig.coverImage = initialConfig?.coverImage || '';
                }
                if (typeof effectiveConfig.logo === 'string' && effectiveConfig.logo.startsWith('blob:')) {
                    effectiveConfig.logo = initialConfig?.logo || '';
                }
                const updatedConfig = { 
                    ...effectiveConfig, 
                    products: sanitizedProducts,
                    lastUpdated: new Date().toISOString(), 
                    isDraft: finalIsDraft 
                };
                
                if (websiteIndex !== undefined && websiteIndex !== null && websiteIndex < newWebsites.length) {
                    newWebsites[websiteIndex] = updatedConfig;
                } else {
                    newWebsites.push(updatedConfig);
                }

                const payload = { settings: { businessWebsites: newWebsites } };
                const res = await axios.put('/users/settings', payload, { timeout: 45000 });
                
                // Update local config to remember the draft status so auto-save doesn't overwrite it
                setConfig(prev => ({ ...prev, ...resolvedOverrides, lastUpdated: updatedConfig.lastUpdated, isDraft: finalIsDraft, products: sanitizedProducts }));
                
                // Clear any cached public profile snapshots so live site loads latest changes immediately
                try {
                    Object.keys(window.sessionStorage).forEach((k) => {
                        if (k.startsWith('public-profile-cache-v3:')) {
                            window.sessionStorage.removeItem(k);
                        }
                    });
                } catch (_) {}

                if (onUpdateUser) {
                    const authoritativeUser = res?.data?._id ? res.data : {
                        ...user,
                        settings: {
                            ...(user.settings || {}),
                            businessWebsites: newWebsites
                        }
                    };
                    onUpdateUser(authoritativeUser);
                }
                
                if (!quiet) {
                    playCyberSFX('cyber_success');
                    setPublished(true);
                    if (finalIsDraft) {
                        setShowSaveSuccess(true);
                        setTimeout(() => setShowSaveSuccess(false), 3000);
                    } else {
                        setShowPublishSuccess(true);
                    }
                    setTimeout(() => setPublished(false), 3000);
                }
            } catch (e) {
                if (!quiet) {
                    playCyberSFX('cyber_error');
                    setPublishError(e?.response?.data?.message || e?.message || 'Failed to publish. Please try again.');
                    setTimeout(() => setPublishError(''), 4500);
                }
            } finally {
                if (!quiet) setSaving(false);
            }
        };

        // Serialize saves strictly in order so background auto-save can never overwrite Publish Live
        const chained = saveChainRef.current.then(runSave, runSave);
        saveChainRef.current = chained;
        return chained;
    };

    // Auto-save debounced (skip initial mount)
    useEffect(() => {
        if (!config || Object.keys(config).length === 0) return;
        if (isInitialMountRef.current) {
            isInitialMountRef.current = false;
            return;
        }
        // Protect Save/Publish race: skip auto-save tick after explicit Save Draft / Publish Live
        if (pendingExplicitActionRef.current === true) {
            pendingExplicitActionRef.current = false;
            return;
        }
        if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = setTimeout(() => {
            handlePublish(undefined, true);
        }, 3000);
        return () => {
            if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
        };
    }, [config]);

    const handleAIGenerate = () => {
        if (!aiPrompt.trim()) return;
        playCyberSFX('cyber_open');
        setIsGeneratingAI(true);
        // Simulate network delay for AI thinking
        setTimeout(() => {
            const aiData = simulateAIGeneration(aiPrompt);
            setConfig(prev => ({ ...prev, ...aiData }));
            setIsGeneratingAI(false);
            playCyberSFX('cyber_success');
            // On mobile, auto-switch to preview so they see the magic
            if (window.innerWidth < 768) {
                setMobileTab('preview');
            }
        }, 2000);
    };

    // Ensure palette is valid, fallback to gold if invalid
    const resolvedPalette = THEME_COLORS[config.palette] ? config.palette : 'gold';
    const activeTheme = THEME_COLORS[resolvedPalette];
    const buttonInk = getContrastInk(activeTheme.primary);
    const activeTemplateMeta = TEMPLATE_CATALOG.find(item => item.id === (config.template || 'classic')) || TEMPLATE_CATALOG[1];

    // Defer the heavy live-preview rendering so typing in the form stays instant
    // (prevents the "stuck / stale text then snaps" freeze while editing).
    const deferredConfig = useDeferredValue(config);
    const previewPalette = THEME_COLORS[deferredConfig.palette] ? deferredConfig.palette : 'gold';
    const previewTheme = THEME_COLORS[previewPalette];

    const filteredTemplates = templateCategory === 'all'
        ? TEMPLATE_CATALOG
        : TEMPLATE_CATALOG.filter(item => item.category === templateCategory);

    return (
        <>
        <div
            data-website-builder="true"
            data-fonts-tick={fontsTick}
            className={`fixed inset-0 z-[5000] bg-black flex flex-col md:flex-row font-sans w-full overscroll-none ${viewportBounds ? 'h-full' : 'h-[100dvh] sm:h-screen'}`}
            style={getViewportOverlayStyle(viewportBounds, { '--builder-primary': activeTheme?.primary || '#E5B842' })}
        >
            
            {/* MOBILE TOP BAR (With Back Button and Tabs, visible on small screens) */}
            <div className="md:hidden flex items-center border-b border-white/10 shrink-0 bg-[#09090b] z-30 shadow-lg px-2"
                 style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
            >
                <button 
                    onClick={onExit}
                    aria-label={t('wb_exitBuilder', 'Exit website builder')}
                    className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-white/10 active:scale-95 transition-all cursor-pointer touch-manipulation shrink-0"
                >
                    <Icons.ArrowLeft className="w-5 h-5 text-white/90" />
                </button>
                <div className="flex-1 flex">
                    <button 
                        onClick={() => setMobileTab('form')}
                        className={`flex-1 py-3.5 text-[12px] font-bold uppercase tracking-wider transition-colors cursor-pointer touch-manipulation ${mobileTab === 'form' ? 'text-[var(--builder-primary)] border-b-2 border-[var(--builder-primary)] bg-white/5' : 'text-gray-500'}`}
                    >
                        {t('wb_editDetails', 'Edit Details')}
                    </button>
                    <button 
                        onClick={() => setMobileTab('preview')}
                        className={`flex-1 py-3.5 text-[12px] font-bold uppercase tracking-wider transition-colors cursor-pointer touch-manipulation ${mobileTab === 'preview' ? 'text-[var(--builder-primary)] border-b-2 border-[var(--builder-primary)] bg-white/5' : 'text-gray-500'}`}
                    >
                        {t('wb_livePreview', 'Live Preview')}
                    </button>
                </div>
            </div>

            {/* ACTION BAR (Sleek Floating Glass Pill Dock) */}
            <div className={`fixed bottom-0 left-0 w-full md:w-[400px] px-3.5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom,12px))] z-40 items-center gap-2.5 ${viewportBounds?.isKeyboardOpen ? 'hidden md:flex' : 'flex'}`}
                 style={{
                     background: 'linear-gradient(180deg, rgba(10,10,14,0.65) 0%, rgba(7,7,10,0.96) 100%)',
                     backdropFilter: 'blur(28px) saturate(180%)',
                     WebkitBackdropFilter: 'blur(28px) saturate(180%)',
                     borderTop: '1px solid rgba(255,255,255,0.1)',
                     boxShadow: '0 -12px 40px rgba(0,0,0,0.75)'
                 }}
            >
                <button
                    type="button"
                    onClick={() => handlePublish(true)}
                    disabled={saving}
                    className="flex-1 min-w-0 h-11 px-3.5 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] active:scale-[0.98] text-white/90 font-semibold text-[12px] tracking-wide transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 touch-manipulation cursor-pointer whitespace-nowrap truncate shadow-inner"
                >
                    <Icons.Save className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span className="truncate">{t('wb_saveDraft', 'Save Draft')}</span>
                </button>
                <button
                    type="button"
                    onClick={() => handlePublish(false)}
                    disabled={saving}
                    style={{
                        backgroundColor: activeTheme.primary,
                        color: buttonInk,
                        boxShadow: `0 8px 26px -6px ${activeTheme.primary}88, inset 0 1px 0 rgba(255,255,255,0.28)`
                    }}
                    className="flex-[1.2] min-w-0 h-11 px-4 rounded-full font-bold text-[12.5px] tracking-wide hover:brightness-110 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 disabled:opacity-60 touch-manipulation cursor-pointer whitespace-nowrap truncate"
                >
                    {saving ? (
                        <Icons.Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : published ? (
                        <Icons.Check className="w-4 h-4 shrink-0" />
                    ) : (
                        <Icons.Globe className="w-4 h-4 shrink-0" />
                    )}
                    <span className="truncate">
                        {saving ? t('wb_publishing', 'Publishing...') : t('wb_publishLive', 'Publish Live')}
                    </span>
                </button>
            </div>

            {/* LEFT SIDEBAR - Form Inputs */}
            <div className={`website-builder-panel w-full md:w-[400px] flex-1 min-h-0 flex-col z-20 shadow-[10px_0_30px_rgba(0,0,0,0.5)] shrink-0 ${mobileTab === 'preview' ? 'hidden md:flex' : 'flex'}`}
                 style={{
                     background: 'linear-gradient(135deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%), rgba(9,9,11,0.95)',
                     backdropFilter: 'blur(28px) saturate(180%)',
                     WebkitBackdropFilter: 'blur(28px) saturate(180%)',
                     borderRight: '1px solid rgba(255,255,255,0.12)'
                 }}
            >
                {/* Header */}
                <div className="h-16 border-b border-white/10 flex items-center justify-between px-6 shrink-0"
                     style={{
                         background: 'rgba(255,255,255,0.03)',
                         boxShadow: 'inset 0 -1px 0 rgba(255,255,255,0.05)'
                     }}
                >
                    <div className="flex items-center gap-3">
                        <button onClick={onExit} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors -ml-2">
                            <Icons.ArrowLeft className="w-5 h-5 text-white/70" />
                        </button>
                        <span className="text-[var(--builder-primary)] font-black uppercase tracking-widest text-[11px]">
                            {t('wb_setupTitle', 'Website Setup')}
                        </span>
                    </div>
                </div>

                <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain p-6 ${viewportBounds?.isKeyboardOpen ? 'pb-12' : 'pb-40'} custom-scrollbar space-y-8 touch-pan-y`} style={{ WebkitOverflowScrolling: 'touch' }}>
                    
                    {/* AI Generator */}
                    <div className="bg-[var(--builder-primary)]/10 border border-[var(--builder-primary)]/30 p-5 rounded-2xl relative overflow-hidden">
                        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[var(--builder-primary)] to-transparent" />
                        <div className="flex items-center gap-2 mb-3">
                            <Icons.Sparkles className="w-4 h-4 text-[var(--builder-primary)]" />
                            <h3 className="text-[12px] font-black uppercase tracking-wider text-[var(--builder-primary)]">{t('wb_aiGenerator', 'AI Website Generator')}</h3>
                        </div>
                        <p className="text-xs text-white/60 mb-3 leading-relaxed">
                            {t('AI_BUILDER_DESC', 'Describe your business in any language, and our AI will build your website instantly.')}
                        </p>
                        <textarea 
                            value={aiPrompt}
                            onChange={(e) => setAiPrompt(e.target.value)}
                            placeholder={t('wb_aiPromptPlaceholder', 'e.g. A premium fitness gym in Athens, Greece')}
                            rows="2"
                            className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md resize-none mb-3"
                        />
                        <button 
                            onClick={handleAIGenerate}
                            disabled={isGeneratingAI || !aiPrompt.trim()}
                            style={{ color: buttonInk }}
                            className="w-full py-3 rounded-xl bg-[var(--builder-primary)] font-black text-[11px] uppercase tracking-wider hover:opacity-90 transition-opacity flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                            {isGeneratingAI ? (
                                <>
                                    <Icons.Loader className="w-4 h-4 animate-spin" /> 
                                    {t('AI_GENERATING', 'Generating Magic...')}
                                </>
                            ) : (
                                <>
                                    <Icons.Zap className="w-4 h-4" /> 
                                    {t('GENERATE_NOW', 'Generate Now')}
                                </>
                            )}
                        </button>
                    </div>

                    {/* Template & Style Selector */}
                    <div className="space-y-3.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest flex items-center gap-2">
                                <Icons.LayoutTemplate className="w-3.5 h-3.5 text-[var(--builder-primary)]" />
                                <span>{t('wb_templates', 'Templates & Styles')}</span>
                            </div>
                            <span className="text-[10px] font-black text-[var(--builder-primary)] bg-[var(--builder-primary)]/10 border border-[var(--builder-primary)]/25 px-2.5 py-0.5 rounded-full">
                                {TEMPLATE_CATALOG.length} {t('wb_stylesLabel', 'Styles')}
                            </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                            {TEMPLATE_CATEGORIES.map((cat) => {
                                const isCatActive = templateCategory === cat.id;
                                return (
                                    <button
                                        key={cat.id}
                                        type="button"
                                        onClick={() => setTemplateCategory(cat.id)}
                                        style={isCatActive ? { backgroundColor: activeTheme.primary, color: buttonInk, borderColor: activeTheme.primary } : undefined}
                                        className={`px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold transition-all border cursor-pointer touch-manipulation ${
                                            isCatActive
                                                ? 'shadow-sm'
                                                : 'bg-white/[0.04] border-white/10 text-white/65 hover:text-white hover:border-white/25'
                                        }`}
                                    >
                                        {t(`wb_cat_${cat.id}`, cat.label)}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="grid grid-cols-2 gap-2 max-h-[320px] overflow-y-auto overscroll-contain pr-1 custom-scrollbar touch-pan-y">
                            {filteredTemplates.map((tmpl) => {
                                const TmplIcon = Icons[tmpl.icon] || Icons.Layout;
                                const isSelected = (config.template || 'classic') === tmpl.id;
                                const recTheme = THEME_COLORS[tmpl.recommendedPalette];
                                return (
                                    <button
                                        key={tmpl.id}
                                        type="button"
                                        onClick={() => updateConfig('template', tmpl.id)}
                                        className={`p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1.5 cursor-pointer touch-manipulation ${
                                            isSelected
                                                ? 'border-[var(--builder-primary)] bg-[var(--builder-primary)]/12 shadow-md'
                                                : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-1.5 w-full">
                                            <span className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${isSelected ? 'bg-[var(--builder-primary)]/20 text-[var(--builder-primary)]' : 'bg-white/10 text-white/75'}`}>
                                                <TmplIcon className="w-3.5 h-3.5" />
                                            </span>
                                            {recTheme && (
                                                <span
                                                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                                                    style={{ backgroundColor: recTheme.primary }}
                                                    title={recTheme.label}
                                                />
                                            )}
                                        </div>
                                        <div className={`text-[11.5px] font-bold leading-tight line-clamp-1 ${isSelected ? 'text-white' : 'text-white/85'}`}>
                                            {tmpl.name}
                                        </div>
                                        <div className="text-[10px] text-white/45 leading-snug line-clamp-2">
                                            {tmpl.tagline}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        {activeTemplateMeta?.recommendedPalette && activeTemplateMeta.recommendedPalette !== resolvedPalette && THEME_COLORS[activeTemplateMeta.recommendedPalette] && (
                            <button
                                type="button"
                                onClick={() => updateConfig('palette', activeTemplateMeta.recommendedPalette)}
                                className="w-full py-2 px-3 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-bold text-white/80 flex items-center justify-center gap-2 transition-colors cursor-pointer touch-manipulation"
                            >
                                <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: THEME_COLORS[activeTemplateMeta.recommendedPalette].primary }}
                                />
                                <span>{t('wb_matchPalette', 'Match {{name}} Palette ({{palette}})').replace('{{name}}', activeTemplateMeta.name).replace('{{palette}}', THEME_COLORS[activeTemplateMeta.recommendedPalette].label)}</span>
                            </button>
                        )}
                    </div>

                    {/* Basic Info */}
                    <div className="space-y-4">
                        <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest flex items-center gap-2"><Icons.Building className="w-3 h-3" /> {t('wb_basicInfo', 'Basic Info')}</div>
                        <div>
                            <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 block">{t('wb_businessName', 'Business Name')}</label>
                            <input 
                                type="text" 
                                value={config.businessName || ''}
                                onChange={(e) => updateConfig('businessName', e.target.value)}
                                placeholder={t('wb_businessNamePlaceholder', 'e.g. Acme Corp')}
                                className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 block">{t('wb_slogan', 'Catchy Slogan')}</label>
                            <input 
                                type="text" 
                                value={config.slogan || ''}
                                onChange={(e) => updateConfig('slogan', e.target.value)}
                                placeholder={t('wb_sloganPlaceholder', 'e.g. Building the future.')}
                                className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 block">{t('wb_description', 'Description')}</label>
                            <textarea 
                                value={config.description || ''}
                                onChange={(e) => updateConfig('description', e.target.value)}
                                placeholder={t('wb_descriptionPlaceholder', 'e.g. We provide premium services...')}
                                rows="3"
                                className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md resize-none"
                            />
                        </div>
                        <div className="pt-2 border-t border-white/5">
                            <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 block">{t('wb_navLinks', 'Navigation Links')}</label>
                            <div className="flex gap-2">
                                <input type="text" value={config.navLink1 || ''} onChange={(e) => updateConfig('navLink1', e.target.value)} className="w-1/3 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-3 py-2.5 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder={t('wb_link1', 'Link 1')} />
                                <input type="text" value={config.navLink2 || ''} onChange={(e) => updateConfig('navLink2', e.target.value)} className="w-1/3 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-3 py-2.5 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder={t('wb_link2', 'Link 2')} />
                                <input type="text" value={config.navLink3 || ''} onChange={(e) => updateConfig('navLink3', e.target.value)} className="w-1/3 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-3 py-2.5 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder={t('wb_link3', 'Link 3')} />
                            </div>
                        </div>
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide block">{t('wb_featuresPosts', 'Features / Posts')}</label>
                                <button 
                                    onClick={() => updateConfig('features', [...(config.features || []), { title: 'New Post', desc: '', image: '' }])}
                                    className="text-[10px] bg-white/10 hover:bg-white/20 text-white px-3 py-1 rounded-full uppercase tracking-widest font-bold transition-colors"
                                >
                                    {t('wb_addPost', '+ Add Post')}
                                </button>
                            </div>
                            <input 
                                type="text" 
                                value={config.featuresTitle || ''}
                                onChange={(e) => updateConfig('featuresTitle', e.target.value)}
                                className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md mb-3"
                                placeholder={t('wb_featuresTitlePlaceholder', 'Section Title (e.g. Why Choose Us)')}
                            />
                            <div className="space-y-3">
                                {config.features?.map((feat, idx) => (
                                    <div key={idx} className="bg-black/50 p-3 rounded-lg border border-white/5 space-y-2 relative group">
                                        <button 
                                            onClick={() => {
                                                const updated = [...config.features];
                                                updated.splice(idx, 1);
                                                updateConfig('features', updated);
                                            }}
                                            className="absolute -top-2 -right-2 w-6 h-6 bg-red-500/20 text-red-500 hover:bg-red-500 hover:text-white rounded-full flex items-center justify-center transition-colors opacity-0 group-hover:opacity-100 z-10"
                                        >
                                            <Icons.X className="w-3 h-3" />
                                        </button>
                                        <input 
                                            type="text" 
                                            value={feat.title}
                                            onChange={(e) => {
                                                const updated = [...config.features];
                                                updated[idx].title = e.target.value;
                                                updateConfig('features', updated);
                                            }}
                                            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] transition-colors" 
                                            placeholder={t('wb_ph_title', 'Title')} 
                                        />
                                        <textarea 
                                            value={feat.desc}
                                            onChange={(e) => {
                                                const updated = [...config.features];
                                                updated[idx].desc = e.target.value;
                                                updateConfig('features', updated);
                                            }}
                                            rows="2"
                                            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] transition-colors resize-none" 
                                            placeholder={t('wb_ph_description', 'Description')} 
                                        />
                                        <div className="flex items-center justify-between mt-1">
                                            <span className="text-[10px] text-white/40 uppercase font-bold">{t('wb_imageOptional', 'Image (Optional)')}</span>
                                            <label className="cursor-pointer text-[10px] text-[var(--builder-primary)] hover:underline flex items-center gap-1 font-bold uppercase tracking-wider">
                                                <Icons.Upload className="w-3 h-3" /> {t('wb_upload', 'Upload')}
                                                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFeatureImageUpload(e, idx)} />
                                            </label>
                                        </div>
                                        <div className="flex gap-2 mt-2">
                                            <input 
                                                type="text" 
                                                value={feat.linkText || ''}
                                                onChange={(e) => {
                                                    const updated = [...config.features];
                                                    updated[idx].linkText = e.target.value;
                                                    updateConfig('features', updated);
                                                }}
                                                className="w-1/3 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] transition-colors" 
                                                placeholder={t('wb_btnTextPlaceholder', 'Btn Text')} 
                                            />
                                            <input 
                                                type="text" 
                                                value={feat.link || ''}
                                                onChange={(e) => {
                                                    const updated = [...config.features];
                                                    updated[idx].link = e.target.value;
                                                    updateConfig('features', updated);
                                                }}
                                                className="w-2/3 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] transition-colors"  
                                                placeholder={t('wb_btnUrlPlaceholder', 'Btn URL (https://...)')} 
                                            />
                                        </div>
                                        {feat.image && (
                                            <div
                                                className="w-full h-20 rounded-lg overflow-hidden mt-1 relative group/img border border-white/10 p-1"
                                                style={{ backgroundImage: 'linear-gradient(45deg, rgba(255,255,255,0.07) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.07) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.07) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.07) 75%)', backgroundSize: '12px 12px', backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0' }}
                                            >
                                                <img src={feat.image} alt={t('wb_featureImageAlt', 'Feature')} className="w-full h-full object-contain" />
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="pt-2 border-t border-white/5">
                            <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 block">{t('wb_aboutSectionText', 'About Section Text')}</label>
                            <textarea 
                                value={config.aboutText || ''}
                                onChange={(e) => updateConfig('aboutText', e.target.value)}
                                rows="3"
                                className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md resize-none"
                            />
                        </div>
                    </div>

                    {/* Media */}
                    <div className="space-y-4">
                        <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest flex items-center gap-2 pt-4 border-t border-white/10"><Icons.Image className="w-3 h-3" /> {t('wb_mediaImages', 'Media & Images')}</div>
                        <div>
                            <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 flex items-center justify-between">
                                {t('wb_logo', 'Logo')}
                                <div className="flex items-center gap-3">
                                    {config.logo && (
                                        <button onClick={() => updateConfig('logo', '')} className="text-red-400 hover:underline text-[10px] font-bold uppercase">{t('wb_remove', 'Remove')}</button>
                                    )}
                                    <label className="cursor-pointer text-[var(--builder-primary)] hover:underline flex items-center gap-1">
                                        <Icons.Upload className="w-3 h-3" /> {t('wb_upload', 'Upload')}
                                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, 'logo', 800)} />
                                    </label>
                                </div>
                            </label>
                            {config.logo && (config.logo.startsWith('data:image') || config.logo.startsWith('blob:')) ? (
                                <div className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl px-4 py-2.5 text-white/60 text-sm italic flex items-center justify-between gap-3">
                                    <span>{t('wb_uploadedImage', 'Uploaded Image')}</span>
                                    <div
                                        className="h-14 min-w-[56px] max-w-[140px] px-2 rounded-lg border border-white/10 flex items-center justify-center shrink-0"
                                        style={{ backgroundImage: 'linear-gradient(45deg, rgba(255,255,255,0.08) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.08) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.08) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.08) 75%)', backgroundSize: '12px 12px', backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0' }}
                                    >
                                        <img src={config.logo} alt={t('wb_previewAlt', 'Preview')} className="h-11 w-auto max-w-full object-contain" />
                                    </div>
                                </div>
                            ) : (
                                <input 
                                    type="text" 
                                    value={config.logo || ''}
                                    onChange={(e) => updateConfig('logo', e.target.value)}
                                    placeholder={t('wb_urlPlaceholder', 'https:// or Base64')}
                                    className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md"
                                />
                            )}
                        </div>
                        <div>
                            <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 flex items-center justify-between">
                                {t('wb_coverHeroImage', 'Cover / Hero Image')}
                                <div className="flex items-center gap-3">
                                    {config.coverImage && (
                                        <button onClick={() => updateConfig('coverImage', '')} className="text-red-400 hover:underline text-[10px] font-bold uppercase">{t('wb_remove', 'Remove')}</button>
                                    )}
                                    <label className="cursor-pointer text-[var(--builder-primary)] hover:underline flex items-center gap-1">
                                        <Icons.Upload className="w-3 h-3" /> {t('wb_upload', 'Upload')}
                                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, 'coverImage', 1400)} />
                                    </label>
                                </div>
                            </label>
                            {config.coverImage && (config.coverImage.startsWith('data:image') || config.coverImage.startsWith('blob:')) ? (
                                <div className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl px-4 py-2.5 text-white/60 text-sm italic flex items-center justify-between gap-3">
                                    <span>{t('wb_uploadedImage', 'Uploaded Image')}</span>
                                    <div
                                        className="h-14 w-24 rounded-lg border border-white/10 overflow-hidden flex items-center justify-center shrink-0"
                                        style={{ backgroundImage: 'linear-gradient(45deg, rgba(255,255,255,0.08) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.08) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.08) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.08) 75%)', backgroundSize: '12px 12px', backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0' }}
                                    >
                                        <img src={config.coverImage} alt={t('wb_previewAlt', 'Preview')} className="w-full h-full object-contain" />
                                    </div>
                                </div>
                            ) : (
                                <input 
                                    type="text" 
                                    value={config.coverImage || ''}
                                    onChange={(e) => updateConfig('coverImage', e.target.value)}
                                    placeholder={t('wb_urlPlaceholder', 'https:// or Base64')}
                                    className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md"
                                />
                            )}
                        </div>
                    </div>

                    {/* Action Button */}
                    <div className="space-y-4">
                        <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest flex items-center gap-2 pt-4 border-t border-white/10"><Icons.MousePointerClick className="w-3 h-3" /> {t('wb_actionButton', 'Action Button')}</div>
                        <div className="flex gap-3">
                            <div className="flex-1">
                                <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 block">{t('wb_buttonText', 'Button Text')}</label>
                                <input 
                                    type="text" 
                                    value={config.ctaText || ''}
                                    onChange={(e) => updateConfig('ctaText', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md"
                                />
                            </div>
                            <div className="flex-1">
                                <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 block">{t('wb_buttonLink', 'Button Link')}</label>
                                <input 
                                    type="text" 
                                    value={config.ctaLink || ''}
                                    onChange={(e) => updateConfig('ctaLink', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Agency Stats Section (Agency template only) */}
                    {config.template === 'agency' && (
                        <div className="space-y-4 pt-4 border-t border-white/10">
                            <div className="flex items-center justify-between">
                                <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest flex items-center gap-2">
                                    <Icons.TrendingUp className="w-3.5 h-3.5 text-[var(--builder-primary)]" />
                                    <span>{t('wb_agencyStats', 'Agency Stats (Revenue / Reach / Satisfaction / ROI)')}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => updateConfig('showAgencyStats', !(config.showAgencyStats !== false ? true : false))}
                                    className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider transition-all border ${
                                        config.showAgencyStats !== false
                                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                                            : 'bg-white/5 border-white/10 text-white/50'
                                    }`}
                                >
                                    {config.showAgencyStats !== false ? t('wb_statsVisible', 'Stats Visible') : t('wb_statsHidden', 'Stats Hidden')}
                                </button>
                            </div>

                            {config.showAgencyStats !== false && (
                                <div className="space-y-3 pt-1">
                                    {[
                                        { key: 'statRevenue', label: 'Client Revenue', defaultLabel: 'Client Revenue', defaultVal: '$50M+' },
                                        { key: 'statCountries', label: 'Global Reach', defaultLabel: 'Global Reach', defaultVal: '48+ Countries' },
                                        { key: 'statSatisfaction', label: 'Client Satisfaction', defaultLabel: 'Client Satisfaction', defaultVal: '99.8%' },
                                        { key: 'statRoi', label: 'ROI Guarantee', defaultLabel: 'ROI Guarantee', defaultVal: '3.5x Avg' }
                                    ].map((s) => {
                                        const arr = config.agencyStats || [];
                                        const defaults = [
                                            { label: 'Client Revenue', val: '$50M+' },
                                            { label: 'Global Reach', val: '48+ Countries' },
                                            { label: 'Client Satisfaction', val: '99.8%' },
                                            { label: 'ROI Guarantee', val: '3.5x Avg' }
                                        ];
                                        const idx = ['statRevenue', 'statCountries', 'statSatisfaction', 'statRoi'].indexOf(s.key);
                                        const cur = arr[idx] || defaults[idx];
                                        return (
                                            <div key={s.key} className="flex flex-col sm:flex-row gap-2 p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                                                <div className="flex-1">
                                                    <label className="text-[10px] text-white/40 font-bold uppercase tracking-wider mb-1 block">Label · {s.label}</label>
                                                    <input
                                                        type="text"
                                                        value={cur.label}
                                                        onChange={(e) => {
                                                            const next = [...(config.agencyStats || defaults)];
                                                            next[idx] = { ...next[idx], label: e.target.value };
                                                            updateConfig('agencyStats', next);
                                                        }}
                                                        className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] transition-all"
                                                    />
                                                </div>
                                                <div className="flex-1">
                                                    <label className="text-[10px] text-white/40 font-bold uppercase tracking-wider mb-1 block">Value</label>
                                                    <input
                                                        type="text"
                                                        value={cur.val}
                                                        onChange={(e) => {
                                                            const next = [...(config.agencyStats || defaults)];
                                                            next[idx] = { ...next[idx], val: e.target.value };
                                                            updateConfig('agencyStats', next);
                                                        }}
                                                        className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] transition-all font-black"
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Store & Products Section (Shopify / Stripe Links & Size Selectors) */}
                    <div className="space-y-4 pt-4 border-t border-white/10">
                        <div className="flex items-center justify-between">
                            <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest flex items-center gap-2">
                                <Icons.ShoppingBag className="w-3.5 h-3.5 text-[var(--builder-primary)]" />
                                <span>{t('wb_storeProducts', 'Store & Products (Shopify / Stripe)')}</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => updateConfig('hasStore', !config.hasStore)}
                                className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider transition-all border ${
                                    config.hasStore 
                                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400' 
                                        : 'bg-white/5 border-white/10 text-white/50'
                                }`}
                            >
                                {config.hasStore ? t('wb_storeActive', 'Store Active') : t('wb_storeDisabled', 'Store Disabled')}
                            </button>
                        </div>

                        {config.hasStore && (
                            <div className="space-y-4 pt-1">
                                <p className="text-[11px] text-white/50 leading-relaxed">
                                    {t('wb_storeDesc', 'Add products, clothing/shoe sizes, and Stripe payment links (e.g.')}{' '}<span className="text-[var(--builder-primary)] font-mono">https://buy.stripe.com/...</span>{t('wb_storeDescEnd', ') for direct checkout.')}
                                </p>

                                <div className="space-y-3">
                                    {(config.products || []).map((prod, pIdx) => (
                                        <div key={prod.id || pIdx} className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3 relative group">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11px] font-black uppercase text-[var(--builder-primary)]">{t('wb_productNumber', 'Product #{{n}}').replace('{{n}}', pIdx + 1)}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const updated = (config.products || []).filter((_, i) => i !== pIdx);
                                                        updateConfig('products', updated);
                                                    }}
                                                    className="text-red-400 hover:text-red-300 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
                                                >
                                                    <Icons.Trash2 className="w-3 h-3" /> {t('wb_remove', 'Remove')}
                                                </button>
                                            </div>

                                            <div className="flex flex-col sm:flex-row gap-2">
                                                <input
                                                    type="text"
                                                    value={prod.name || ''}
                                                    onChange={(e) => {
                                                        const updated = [...(config.products || [])];
                                                        updated[pIdx].name = e.target.value;
                                                        updateConfig('products', updated);
                                                    }}
                                                    placeholder={t('wb_productNamePlaceholder', 'Product Name (e.g. Oversized Tee)')}
                                                    className="sm:flex-[2] w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)]"
                                                />
                                                <div className="flex gap-2 items-center">
                                                    <span className="text-[var(--builder-primary)] font-black text-sm">€</span>
                                                    <input
                                                        type="number"
                                                        value={prod.price || ''}
                                                        onChange={(e) => {
                                                            const updated = [...(config.products || [])];
                                                            updated[pIdx].price = Number(e.target.value);
                                                            updateConfig('products', updated);
                                                        }}
                                                        placeholder={t('wb_pricePlaceholder', 'Price')}
                                                        className="sm:flex-1 w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)]"
                                                    />
                                                </div>
                                            </div>

                                            {/* Stripe Checkout Link */}
                                            <div className="space-y-1">
                                                <label className="text-[10px] uppercase font-bold text-white/50 flex items-center gap-1">
                                                    <Icons.CreditCard className="w-3 h-3 text-[var(--builder-primary)]" /> {t('wb_stripeLinkLabel', 'Stripe Payment / Checkout Link')}
                                                </label>
                                                <input
                                                    type="text"
                                                    value={prod.stripeLink || prod.buyLink || ''}
                                                    onChange={(e) => {
                                                        const updated = [...(config.products || [])];
                                                        updated[pIdx].stripeLink = e.target.value;
                                                        updateConfig('products', updated);
                                                    }}
                                                    placeholder="https://buy.stripe.com/..."
                                                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] font-mono"
                                                />
                                            </div>

                                            {/* Image URL / Upload */}
                                            <div className="space-y-1">
                                                <label className="text-[10px] uppercase font-bold text-white/50 flex items-center justify-between">
                                                    <span>{t('wb_productImage', 'Product Image')}</span>
                                                    <div className="flex items-center gap-3">
                                                        {prod.image && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const updated = [...(config.products || [])];
                                                                    updated[pIdx] = { ...updated[pIdx], image: '' };
                                                                    updateConfig('products', updated);
                                                                }}
                                                                className="text-red-400 hover:underline text-[10px] font-bold uppercase cursor-pointer"
                                                            >
                                                                {t('wb_remove', 'Remove')}
                                                            </button>
                                                        )}
                                                        <label className="cursor-pointer text-[var(--builder-primary)] text-[10px] font-bold uppercase flex items-center gap-1">
                                                            <Icons.Upload className="w-3 h-3" /> {t('wb_upload', 'Upload')}
                                                            <input
                                                                type="file"
                                                                accept="image/*"
                                                                className="hidden"
                                                                onChange={(e) => handleProductImageUpload(e, pIdx)}
                                                            />
                                                        </label>
                                                    </div>
                                                </label>
                                                {prod.image && (prod.image.startsWith('data:image') || prod.image.startsWith('blob:')) ? (
                                                    <div className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white/60 text-xs italic flex items-center justify-between gap-3">
                                                        <span>{t('wb_uploadedImage', 'Uploaded Image')}</span>
                                                        <div
                                                            className="h-12 w-16 rounded-lg border border-white/10 overflow-hidden flex items-center justify-center shrink-0"
                                                            style={{ backgroundImage: 'linear-gradient(45deg, rgba(255,255,255,0.08) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.08) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.08) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.08) 75%)', backgroundSize: '12px 12px', backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0' }}
                                                        >
                                                            <img src={prod.image} alt={prod.name || t('wb_previewAlt', 'Preview')} className="w-full h-full object-contain" />
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <input
                                                        type="text"
                                                        value={prod.image || ''}
                                                        onChange={(e) => {
                                                            const updated = [...(config.products || [])];
                                                            updated[pIdx].image = e.target.value;
                                                            updateConfig('products', updated);
                                                        }}
                                                        placeholder={t('wb_imageUrlPlaceholder', 'Image URL (https://...)')}
                                                        className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)]"
                                                    />
                                                )}
                                            </div>

                                            {/* Size Options (Clothing / Shoes / Custom) */}
                                            <div className="space-y-1.5 pt-1">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-[10px] uppercase font-bold text-white/50">{t('wb_sizeOptions', 'Size Options')}</label>
                                                    <div className="flex gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                            updateProduct(pIdx, (p) => {
                                                                const newSizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
                                                                const oldSizes = (p.sizes || []).concat(p.clothingSizes || [], p.shoeSizes || []);
                                                                const newSizeLinks = {};
                                                                newSizes.forEach(sz => { newSizeLinks[sz] = (p.sizeLinks || {})[sz] || ''; });
                                                                const out = { ...p, sizes: newSizes, sizeLinks: newSizeLinks };
                                                                delete out.clothingSizes;
                                                                delete out.shoeSizes;
                                                                return out;
                                                            });
                                                        }}
                                                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-white/70 cursor-pointer"
                                                        >
                                                            {t('wb_clothesSizes', '+ Clothes (XS-XXL)')}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                updateProduct(pIdx, (p) => {
                                                                    const newSizes = ['EU 39', 'EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44', 'EU 45'];
                                                                    const newSizeLinks = {};
                                                                    newSizes.forEach(sz => { newSizeLinks[sz] = (p.sizeLinks || {})[sz] || ''; });
                                                                    const out = { ...p, sizes: newSizes, sizeLinks: newSizeLinks };
                                                                    delete out.clothingSizes;
                                                                    delete out.shoeSizes;
                                                                    return out;
                                                                });
                                                            }}
                                                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-white/70 cursor-pointer"
                                                        >
                                                            {t('wb_shoesSizes', '+ Shoes (39-45)')}
                                                        </button>
                                                    </div>
                                                </div>
                                                <input
                                                    type="text"
                                                    value={(prod.sizes || []).join(', ')}
                                                    onChange={(e) => {
                                                        const newSizes = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
                                                        updateProduct(pIdx, (p) => {
                                                            const newSizeLinks = {};
                                                            newSizes.forEach(sz => { newSizeLinks[sz] = (p.sizeLinks || {})[sz] || ''; });
                                                            const out = { ...p, sizes: newSizes, sizeLinks: newSizeLinks };
                                                            delete out.clothingSizes;
                                                            delete out.shoeSizes;
                                                            return out;
                                                        });
                                                    }}
                                                    placeholder="S, M, L or 42, 43, 44"
                                                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)]"
                                                />
                                            </div>

                                            {/* Size-Specific Links */}
                                            {prod.sizes && prod.sizes.length > 0 && (
                                                <div className="space-y-2 mt-3 pt-3 border-t border-white/10">
                                                    <label className="text-[10px] uppercase font-bold text-white/50">{t('wb_stripeLinkPerSize', 'Stripe Link Per Size (Overrides general link)')}</label>
                                                    {prod.sizes.map((s, sIdx) => (
                                                        <div key={sIdx} className="flex items-center gap-2">
                                                            <div className="w-16 shrink-0 text-center px-2 py-1.5 bg-white/10 rounded-lg font-bold text-[10px] text-white/80 overflow-hidden truncate">
                                                                {s}
                                                            </div>
                                                            <input
                                                                type="text"
                                                                value={(prod.sizeLinks && prod.sizeLinks[s]) || ''}
                                                                onChange={(e) => {
                                                                    const updated = [...(config.products || [])];
                                                                    if (!updated[pIdx].sizeLinks) updated[pIdx].sizeLinks = {};
                                                                    updated[pIdx].sizeLinks[s] = e.target.value;
                                                                    updateConfig('products', updated);
                                                                }}
                                                                placeholder={`${t('wb_linkForSize', 'Link for size')} ${s}`}
                                                                className="flex-1 min-w-0 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)] font-mono"
                                                            />
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            {/* Badge */}
                                            <div className="flex gap-2">
                                                <input
                                                    type="text"
                                                    value={prod.badge || ''}
                                                    onChange={(e) => {
                                                        const updated = [...(config.products || [])];
                                                        updated[pIdx].badge = e.target.value;
                                                        updateConfig('products', updated);
                                                    }}
                                                    placeholder={t('wb_badgePlaceholder', 'Badge (e.g. Best Seller / New Drop)')}
                                                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-base sm:text-xs outline-none focus:border-[var(--builder-primary)]"
                                                />
                                            </div>
                                        </div>
                                    ))}

                                    <button
                                        type="button"
                                        onClick={() => {
                                            const newProd = {
                                                id: Date.now().toString(),
                                                name: t('wb_defaultProductName', 'New Product Item'),
                                                price: 49,
                                                stripeLink: '',
                                                image: '',
                                                sizes: [],
                                                badge: 'NEW'
                                            };
                                            updateConfig('products', [...(config.products || []), newProd]);
                                        }}
                                        className="w-full py-3 rounded-xl border border-dashed border-white/20 hover:border-[var(--builder-primary)] text-white/70 hover:text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all bg-white/[0.02] cursor-pointer"
                                    >
                                        <Icons.Plus className="w-4 h-4" /> {t('wb_addProduct', 'Add Product')}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Contact Information (moved below Products for better mobile layout) */}
                    <div className="space-y-4 pt-4 border-t border-white/10">
                        <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest flex items-center gap-2">
                            <Icons.Mail className="w-3.5 h-3.5 text-[var(--builder-primary)]" />
                            <span>{t('wb_contactSocialInfo', 'Contact & Social Information')}</span>
                        </div>
                        <div className="space-y-3 pt-1">
                            <div>
                                <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 block">{t('wb_contactInfo', 'Contact Information')}</label>
                                <div className="flex flex-col gap-2">
                                    <input 
                                        type="text" 
                                        value={config.contactEmail || ''}
                                        onChange={(e) => updateConfig('contactEmail', e.target.value)}
                                        className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" 
                                        placeholder={t('wb_emailPlaceholder', 'Email Address')} 
                                    />
                                    <input 
                                        type="text" 
                                        value={config.contactPhone || ''}
                                        onChange={(e) => updateConfig('contactPhone', e.target.value)}
                                        className="w-full bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" 
                                        placeholder={t('wb_phonePlaceholder', 'Phone Number')} 
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-1.5 block">{t('wb_socialLinksHint', 'Social Links (Leave empty to hide)')}</label>
                                <div className="space-y-2">
                                    <div className="flex items-center gap-2">
                                        <XIcon className="w-4 h-4 text-white/50 shrink-0" />
                                        <input type="text" value={config.socialX || ''} onChange={(e) => updateConfig('socialX', e.target.value)} className="flex-1 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder="X (Twitter) URL" />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Icons.Instagram className="w-4 h-4 text-white/50 shrink-0" />
                                        <input type="text" value={config.socialInstagram || ''} onChange={(e) => updateConfig('socialInstagram', e.target.value)} className="flex-1 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder="Instagram URL" />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Icons.Linkedin className="w-4 h-4 text-white/50 shrink-0" />
                                        <input type="text" value={config.socialLinkedin || ''} onChange={(e) => updateConfig('socialLinkedin', e.target.value)} className="flex-1 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder="LinkedIn URL" />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <TiktokIcon className="w-4 h-4 text-white/50 shrink-0" />
                                        <input type="text" value={config.socialTiktok || ''} onChange={(e) => updateConfig('socialTiktok', e.target.value)} className="flex-1 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder="TikTok URL" />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Icons.Youtube className="w-4 h-4 text-white/50 shrink-0" />
                                        <input type="text" value={config.socialYoutube || ''} onChange={(e) => updateConfig('socialYoutube', e.target.value)} className="flex-1 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder="YouTube URL" />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Icons.Facebook className="w-4 h-4 text-white/50 shrink-0" />
                                        <input type="text" value={config.socialFacebook || ''} onChange={(e) => updateConfig('socialFacebook', e.target.value)} className="flex-1 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder="Facebook URL" />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Icons.MessageCircle className="w-4 h-4 text-white/50 shrink-0" />
                                        <input type="text" value={config.socialWhatsapp || ''} onChange={(e) => updateConfig('socialWhatsapp', e.target.value)} className="flex-1 bg-white/5 border border-white/10 shadow-sm rounded-xl focus:ring-2 focus:ring-[var(--builder-primary)]/20 hover:bg-white/10 hover:border-white/20 px-4 py-3 text-white text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] transition-all backdrop-blur-md" placeholder="WhatsApp Number/URL" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Design */}
                    <div className="space-y-6">
                        <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest flex items-center gap-2 pt-4 border-t border-white/10"><Icons.Palette className="w-3 h-3" /> {t('wb_aesthetics', 'Aesthetics')}</div>
                        

                        
                        <div>
                            <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide mb-3 block">{t('wb_colorTheme', 'Color Theme')}</label>
                            <div className="grid grid-cols-2 gap-2">
                                {Object.keys(THEME_COLORS).map(c => {
                                    const th = THEME_COLORS[c];
                                    const active = config.palette === c;
                                    return (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => updateConfig('palette', c)}
                                            className={`px-3 py-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${active ? 'border-[var(--builder-primary)] bg-white/10 shadow-md' : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]'}`}
                                        >
                                            <div
                                                className="w-6 h-6 rounded-full shrink-0 border border-white/20 flex items-center justify-center shadow-inner"
                                                style={{ background: `linear-gradient(135deg, ${th.bg} 45%, ${th.primary} 100%)` }}
                                            >
                                                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: th.primary }} />
                                            </div>
                                            <span className={`text-[11px] font-bold truncate ${active ? 'text-white' : 'text-white/70'}`}>
                                                {th.label || (c.charAt(0).toUpperCase() + c.slice(1))}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="space-y-4">
                            <div className="flex items-center justify-between gap-2">
                                <label className="text-[11px] text-white/60 font-bold uppercase tracking-wide block">{t('wb_typography', 'Typography')}</label>
                                <span className="text-[10px] font-mono text-white/40">{TYPOGRAPHY_OPTIONS.length} {t('wb_fontsCountLabel', 'fonts')}</span>
                            </div>

                            {/* Quick Designer Pairings */}
                            <div>
                                <div className="text-[10px] font-bold uppercase tracking-wider text-white/45 mb-2">{t('wb_designerPairings', 'Designer Pairings')}</div>
                                <div className="grid grid-cols-2 gap-1.5">
                                    {TYPOGRAPHY_PAIRINGS.map((pair) => {
                                        const isPairActive = config.font === pair.font && (config.bodyFont || config.font) === pair.bodyFont;
                                        return (
                                            <button
                                                key={pair.id}
                                                type="button"
                                                onClick={() => {
                                                    ensureGoogleFontLoaded(pair.font).then(() => setFontsTick(t => t + 1));
                                                    ensureGoogleFontLoaded(pair.bodyFont).then(() => setFontsTick(t => t + 1));
                                                    setConfig(prev => ({
                                                        ...prev,
                                                        font: pair.font,
                                                        bodyFont: pair.bodyFont,
                                                        headingTracking: pair.headingTracking,
                                                        headingWeight: isSingleWeightFont(pair.font) ? '400' : (isScriptFont(pair.font) ? '' : prev.headingWeight)
                                                    }));
                                                }}
                                                className={`text-left px-2.5 py-2 rounded-xl border transition-all cursor-pointer ${
                                                    isPairActive
                                                        ? 'border-[var(--builder-primary)] bg-[var(--builder-primary)]/12 text-white'
                                                        : 'border-white/10 bg-white/[0.04] text-white/75 hover:border-white/25'
                                                }`}
                                            >
                                                <div
                                                    className={`truncate leading-snug ${isScriptFont(pair.font) ? 'text-[15.5px] font-normal py-0.5' : 'text-[12.5px] font-bold'}`}
                                                    style={{ fontFamily: `"${pair.font}", sans-serif` }}
                                                >
                                                    {pair.label}
                                                </div>
                                                <div className="text-[9.5px] text-white/45 truncate mt-0.5">
                                                    {pair.font} + {pair.bodyFont}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Heading vs Body Font Switcher */}
                            <div className="flex gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
                                <button
                                    type="button"
                                    onClick={() => setFontTarget('heading')}
                                    className={`flex-1 py-1.5 px-2 rounded-lg text-[10.5px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                                        fontTarget === 'heading' ? 'bg-white text-black' : 'text-white/60 hover:text-white'
                                    }`}
                                >
                                    {t('wb_headingLabel', 'Heading')}: {(config.font || 'Inter').split(' ')[0]}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFontTarget('body')}
                                    className={`flex-1 py-1.5 px-2 rounded-lg text-[10.5px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                                        fontTarget === 'body' ? 'bg-white text-black' : 'text-white/60 hover:text-white'
                                    }`}
                                >
                                    {t('wb_bodyLabel', 'Body')}: {(config.bodyFont || config.font || 'Inter').split(' ')[0]}
                                </button>
                            </div>

                            {/* Search + Category Pills */}
                            <input
                                type="text"
                                value={fontSearch}
                                onChange={(e) => setFontSearch(e.target.value)}
                                placeholder={t('wb_searchFontsPlaceholder', 'Search fonts (e.g. Syne, Playfair, Manrope)...')}
                                className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-xs outline-none focus:border-[var(--builder-primary)] placeholder:text-white/35"
                            />
                            <div className="flex flex-wrap gap-1.5">
                                {TYPOGRAPHY_CATEGORIES.map((cat) => (
                                    <button
                                        key={cat.id}
                                        type="button"
                                        onClick={() => setFontCategory(cat.id)}
                                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border transition-all cursor-pointer ${
                                            fontCategory === cat.id
                                                ? 'bg-[var(--builder-primary)] text-black border-[var(--builder-primary)]'
                                                : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                                        }`}
                                    >
                                        {t(`wb_fontCat_${cat.id}`, cat.label)}
                                    </button>
                                ))}
                            </div>

                            {/* Font List */}
                            <div className="space-y-1.5 max-h-[300px] overflow-y-auto custom-scrollbar pr-1">
                                {TYPOGRAPHY_OPTIONS.filter((f) => {
                                    const matchCat = fontCategory === 'all'
                                        || (fontCategory === 'greek' ? Boolean(f.greek) : f.category === fontCategory);
                                    const q = fontSearch.trim().toLowerCase();
                                    const matchQuery = !q || f.name.toLowerCase().includes(q) || f.tag.toLowerCase().includes(q);
                                    return matchCat && matchQuery;
                                }).map((f) => {
                                    const selectedValue = fontTarget === 'body' ? (config.bodyFont || config.font) : config.font;
                                    const isSelected = selectedValue === f.name;
                                    return (
                                        <button
                                            key={f.name}
                                            type="button"
                                            onClick={() => {
                                                ensureGoogleFontLoaded(f.name).then(() => setFontsTick(t => t + 1));
                                                setConfig(prev => {
                                                    if (fontTarget === 'body') {
                                                        return { ...prev, bodyFont: f.name };
                                                    }
                                                    return {
                                                        ...prev,
                                                        font: f.name,
                                                        headingWeight: isSingleWeightFont(f.name) ? '400' : (isScriptFont(f.name) ? '' : prev.headingWeight),
                                                        headingTracking: isScriptFont(f.name) ? '0em' : prev.headingTracking
                                                    };
                                                });
                                            }}
                                            className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                                                isSelected
                                                    ? 'border-[var(--builder-primary)] bg-[var(--builder-primary)]/10 text-white'
                                                    : 'border-white/10 bg-white/[0.03] hover:border-white/30 text-white/70 hover:bg-white/[0.06]'
                                            }`}
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span
                                                        className={`truncate leading-snug ${f.category === 'script' ? 'text-[17px] font-normal py-0.5' : 'text-[14px] font-bold'}`}
                                                        style={{ fontFamily: `"${f.name}", sans-serif`, fontWeight: f.category === 'script' ? 400 : undefined }}
                                                    >
                                                        {f.name}
                                                    </span>
                                                    {f.greek && (
                                                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-white/10 text-[8.5px] font-bold text-white/80 tracking-wider">
                                                            ΕΛ
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-[9.5px] text-white/40 font-semibold uppercase tracking-wider mt-0.5 truncate">
                                                    {f.tag}
                                                </div>
                                            </div>
                                            <span
                                                className={`text-white/85 shrink-0 ${f.category === 'script' ? 'text-[18px] font-normal' : 'text-[15px]'}`}
                                                style={{ fontFamily: `"${f.name}", sans-serif`, fontWeight: f.category === 'script' ? 400 : undefined }}
                                            >
                                                {f.greek ? 'Αα Aa' : 'Aa Bb'}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Fine-Tuning Controls: Letter Spacing, Heading Weight & Scale */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                <div>
                                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-white/45 mb-1.5">{t('wb_headingTracking', 'Heading Tracking')}</div>
                                    <div className="flex gap-1">
                                        {[
                                            { label: t('wb_trackTight', 'Tight'), value: '-0.035em' },
                                            { label: t('wb_trackNormal', 'Normal'), value: '0em' },
                                            { label: t('wb_trackWide', 'Wide'), value: '0.06em' },
                                            { label: t('wb_trackPoster', 'Poster'), value: '0.12em' },
                                        ].map((opt) => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => updateConfig('headingTracking', opt.value)}
                                                className={`flex-1 py-1.5 rounded-lg text-[9.5px] font-bold border transition-all cursor-pointer ${
                                                    (config.headingTracking || '0em') === opt.value
                                                        ? 'bg-white text-black border-white'
                                                        : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-white/45 mb-1.5">{t('wb_headingWeight', 'Heading Weight')}</div>
                                    <div className="flex gap-1">
                                        {[
                                            { label: t('wb_weightReg', 'Reg'), value: '400' },
                                            { label: t('wb_weightMed', 'Med'), value: '600' },
                                            { label: t('wb_weightBold', 'Bold'), value: '700' },
                                            { label: t('wb_weightHeavy', 'Heavy'), value: '900' },
                                        ].map((opt) => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => updateConfig('headingWeight', opt.value)}
                                                className={`flex-1 py-1.5 rounded-lg text-[9.5px] font-bold border transition-all cursor-pointer ${
                                                    String(config.headingWeight || '') === opt.value
                                                        ? 'bg-white text-black border-white'
                                                        : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="h-10" /> {/* Bottom Padding */}
                </div>
            </div>

            {/* MAIN CANVAS - Live Preview */}
            <div className={`flex-1 bg-[#121214] flex flex-col relative overflow-hidden ${mobileTab === 'form' ? 'hidden md:flex' : 'flex'}`}>
                {/* Desktop Top Bar: simple title, no mobile switcher */}
                <div className="hidden md:flex items-center justify-between px-6 py-2.5 bg-[#0a0a0c] border-b border-white/10 z-20 shrink-0 shadow-sm">
                    <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                        <span className="text-[11px] font-black uppercase tracking-widest text-gray-400">{t('wb_livePreview', 'Live Preview')}:</span>
                        {config.businessName && (
                            <span className="text-xs font-bold text-white max-w-[300px] truncate">{config.businessName}</span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--builder-primary)] px-3 py-1 rounded-full bg-white/5 border border-white/10">
                            {activeTemplateMeta?.name || 'Classic'}
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-widest text-gray-500 px-3 py-1 rounded-full bg-white/5 border border-white/10">
                            {t('wb_desktopFullView', 'Desktop Full View')}
                        </span>
                    </div>
                </div>

                {/* Workspace / Live Preview - Always full size, no phone frame */}
                <div className="flex-1 overflow-y-auto overscroll-contain custom-scrollbar relative pb-32 w-full touch-pan-y bg-[#0c0c0e] select-none" style={{ WebkitOverflowScrolling: 'touch' }}>
                    {/* The Website Preview Container - Full width always on desktop, natural full width on mobile */}
                    <div 
                        data-fonts-tick={fontsTick}
                        data-wb-script={isScriptFont(config?.font) ? 'true' : undefined}
                        data-wb-single-weight={isSingleWeightFont(config?.font) ? 'true' : undefined}
                        className={`wb-typography-root w-full md:max-w-7xl md:mx-auto md:my-6 md:rounded-2xl md:border md:border-white/10 relative z-10 flex flex-col shadow-2xl overflow-x-hidden select-none touch-manipulation ${isLightPalette(resolvedPalette) ? 'shadow-white/5' : ''}`}
                        style={{ 
                            fontFamily: (config.bodyFont || config.font) ? `"${config.bodyFont || config.font}", sans-serif` : 'Inter, sans-serif',
                            '--wb-heading-font': config.font ? `"${config.font}", sans-serif` : '"Inter", sans-serif',
                            '--wb-body-font': (config.bodyFont || config.font) ? `"${config.bodyFont || config.font}", sans-serif` : '"Inter", sans-serif',
                            '--wb-heading-tracking': config.headingTracking || (isScriptFont(config?.font) ? '0em' : 'normal'),
                            '--wb-heading-weight': isSingleWeightFont(config?.font) ? '400' : (config.headingWeight || (isScriptOrSingleWeightFont(config?.font) ? '400' : '')),
                            backgroundColor: activeTheme.bg,
                            color: activeTheme.text || (isLightPalette(resolvedPalette) ? '#000' : '#fff'),
                            minHeight: 'calc(100vh - 140px)'
                        }}
                    >
                        <div className="flex-1 flex flex-col w-full overflow-x-hidden relative">
                            {/* Global Navbar — in-flow so it never breaks/overlaps the hero below; hidden when no logo is set */}
                            {config.logo && (
                            <nav
                                className={`relative z-40 w-full shrink-0 px-4 sm:px-6 md:px-12 py-3 sm:py-4 flex items-center justify-between gap-4 ${isLightPalette(resolvedPalette) ? 'border-b border-black/10' : 'border-b border-white/10'}`}
                                style={{ backgroundColor: activeTheme.bg }}
                            >
                            <div className="flex items-center gap-3 shrink-0 min-w-0">
                                <img src={config.logo} alt="Logo" className="h-24 sm:h-32 md:h-36 w-auto max-w-[260px] sm:max-w-[380px] object-contain shrink-0" />
                            </div>
                            <div className="flex items-center gap-4 sm:gap-8 text-xs sm:text-sm font-bold opacity-80 min-w-0">
                                {config.hasStore && config.products?.length > 0 && (
                                    <a href="#shop" onClick={(e) => { e.preventDefault(); document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' }); }} className="hover:opacity-100 transition-opacity flex items-center gap-1.5 font-black uppercase text-[11px] tracking-wider shrink-0" style={{ color: activeTheme.primary }}>
                                        <Icons.ShoppingBag className="w-3.5 h-3.5" />
                                        <span>{t('wb_storeNav', 'Store')}</span>
                                    </a>
                                )}
                                <div className="hidden md:flex gap-6 sm:gap-8">
                                    {config.navLink1 !== '' && <a href="#services" onClick={(e) => { e.preventDefault(); document.getElementById('services')?.scrollIntoView({ behavior: 'smooth' }); }} className="hover:opacity-100 transition-opacity whitespace-nowrap">{config.navLink1 || t('wb_defaultNavServices', 'Services')}</a>}
                                    {config.navLink2 !== '' && <a href="#about" onClick={(e) => { e.preventDefault(); document.getElementById('about')?.scrollIntoView({ behavior: 'smooth' }); }} className="hover:opacity-100 transition-opacity whitespace-nowrap">{config.navLink2 || t('wb_defaultNavAbout', 'About')}</a>}
                                    {config.navLink3 !== '' && <a href="#contact" onClick={(e) => { e.preventDefault(); document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' }); }} className="hover:opacity-100 transition-opacity whitespace-nowrap">{config.navLink3 || t('wb_defaultNavContact', 'Contact')}</a>}
                                </div>
                            </div>
                        </nav>
                            )}

                        {/* Dynamic Template Renderer (Matches PublicWebsiteViewer) */}
                        <div className={`wb-template-stage w-full ${config.logo ? 'wb-has-navbar' : ''}`}>
                            <WebsiteTemplateRenderer
                                config={deferredConfig}
                                activeTheme={previewTheme}
                                resolvedPalette={previewPalette}
                                setZoomImage={setZoomImage}
                                t={t}
                            />
                        </div>

                        {/* Shop Section is globally available below any template if products exist */}
                        {config.hasStore && config.products && config.products.length > 0 && (
                            <div id="shop" className={`w-full px-4 sm:px-6 md:px-12 py-12 sm:py-16 md:py-24 border-t ${isLightPalette(resolvedPalette) ? 'border-black/5' : 'border-white/5'}`}>
                                <h3 className="break-words hyphens-auto text-2xl sm:text-3xl md:text-4xl font-black mb-2 sm:mb-3 text-center tracking-tight">{t('wb_ourProducts', 'Our Products')}</h3>
                                <p className="break-words hyphens-auto text-center opacity-60 max-w-2xl mx-auto mb-8 sm:mb-12 text-xs sm:text-sm">{t('wb_ourProductsSubtitle', 'Premium selection of our best items.')}</p>
                                
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 md:gap-8 max-w-7xl mx-auto">
                                    {config.products.map(product => {
                                        const sizes = product.sizes || product.clothingSizes || product.shoeSizes || [];
                                        const hasStripe = !!(product.stripeLink || product.buyLink);
                                        const transparentProd = typeof product.image === 'string' && /^data:image\/(png|webp|svg\+xml|gif)|\.png(\?|$)|\.webp(\?|$)|\.svg(\?|$)/i.test(product.image);

                                        return (
                                            <div key={product.id} className={`group rounded-3xl overflow-hidden shadow-2xl transition-all hover:-translate-y-2 flex flex-col ${isLightPalette(resolvedPalette) ? 'border border-black/10' : 'border border-white/10'}`} style={{ backgroundColor: activeTheme.card }}>
                                                <div className={`w-full aspect-square overflow-hidden relative flex items-center justify-center ${transparentProd ? (isLightPalette(resolvedPalette) ? 'bg-black/[0.04] p-4' : 'bg-white/[0.06] p-4') : (isLightPalette(resolvedPalette) ? 'bg-black/5' : 'bg-black/20')}`}>
                                                    {product.image ? (
                                                        <img src={product.image} alt={product.name} className={`w-full h-full transition-transform duration-700 group-hover:scale-105 ${transparentProd ? 'object-contain' : 'object-cover'}`} />
                                                    ) : (
                                                        <div className="w-full h-full flex items-center justify-center">
                                                            <Icons.ShoppingBag className={`w-12 h-12 ${isLightPalette(resolvedPalette) ? 'opacity-10' : 'opacity-20'}`} />
                                                        </div>
                                                    )}
                                                    <div className={`absolute top-3 sm:top-4 right-3 sm:right-4 ${isLightPalette(resolvedPalette) ? 'bg-black/80' : 'bg-black/60'} backdrop-blur-md px-2.5 sm:px-3 py-1 rounded-full ${isLightPalette(resolvedPalette) ? 'border border-black/10' : 'border border-white/10'}`}>
                                                        <span className="break-words hyphens-auto text-white font-black text-[11px] sm:text-sm">€{product.price}</span>
                                                    </div>
                                                    {product.badge && (
                                                        <div className="absolute top-3 sm:top-4 left-3 sm:left-4 bg-[var(--builder-primary)] px-2 py-0.5 rounded-full font-black text-[9px] uppercase tracking-wider shadow-sm" style={{ color: buttonInk }}>
                                                            {product.badge}
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="p-4 sm:p-5 flex-1 flex flex-col">
                                                    <h4 className="text-sm sm:text-base md:text-lg font-bold mb-1">{product.name}</h4>
                                                    {sizes.length > 0 && (
                                                        <div className="flex flex-wrap gap-1 mb-2 sm:mb-3">
                                                            {sizes.slice(0, 4).map((s, idx) => (
                                                                <span key={idx} className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${isLightPalette(resolvedPalette) ? 'bg-black/5 border border-black/10 text-black/60' : 'bg-white/5 border border-white/10 text-white/60'}`}>
                                                                    {s}
                                                                </span>
                                                            ))}
                                                            {sizes.length > 4 && <span className={`text-[9px] font-bold self-center ${isLightPalette(resolvedPalette) ? 'text-black/40' : 'text-white/40'}`}>+{sizes.length - 4}</span>}
                                                        </div>
                                                    )}
                                                    <div className="flex-1"></div>
                                                    <button 
                                                        onClick={e=>e.preventDefault()}
                                                        className="w-full py-2.5 sm:py-3 rounded-xl font-black uppercase tracking-widest text-[10px] sm:text-[11px] transition-all mt-auto flex items-center justify-center gap-1.5 shadow-md active:scale-95"
                                                        style={{ backgroundColor: activeTheme.primary, color: buttonInk }}
                                                    >
                                                        <Icons.ShoppingBag className="w-3.5 h-3.5" />
                                                        <span>{hasStripe ? t('wb_buyStripe', 'Buy (Stripe)') : t('wb_buyNow', 'Buy Now')}</span>
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* About and Contact Sections appended globally if defined */}
                        {config.aboutText && (
                            <div id="about" className={`w-full px-4 sm:px-6 md:px-12 py-12 sm:py-16 ${isLightPalette(resolvedPalette) ? 'bg-white' : 'bg-transparent'}`}>
                                {config.navLink2 !== '' && <h3 className="text-2xl sm:text-3xl md:text-4xl font-black mb-6 sm:mb-8 text-center tracking-tight">{config.navLink2 || t('wb_defaultNavAbout', 'About')}</h3>}
                                <p className="text-center max-w-2xl mx-auto opacity-70 leading-relaxed text-base sm:text-lg break-words hyphens-auto">
                                    {config.aboutText}
                                </p>
                            </div>
                        )}

                        {(config.contactEmail || config.contactPhone) && (
                            <div id="contact" className={`w-full px-4 sm:px-6 md:px-12 py-12 sm:py-16 ${isLightPalette(resolvedPalette) ? 'bg-black/5' : 'bg-white/[0.02]'}`}>
                                {config.navLink3 !== '' && <h3 className="text-2xl sm:text-3xl md:text-4xl font-black mb-8 sm:mb-12 text-center tracking-tight">{config.navLink3 || t('wb_defaultNavContact', 'Contact')}</h3>}
                                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8 max-w-2xl mx-auto w-full">
                                    {config.contactEmail && (
                                        <a href={`mailto:${config.contactEmail}`} className={`w-full sm:w-auto flex items-center gap-3 p-4 rounded-2xl transition-colors ${isLightPalette(resolvedPalette) ? 'hover:bg-black/5' : 'hover:bg-white/5'}`} style={{ backgroundColor: activeTheme.card }}>
                                            <Icons.Mail className="w-5 h-5 opacity-50" />
                                            <span className="font-bold text-sm sm:text-base truncate max-w-[240px]">{config.contactEmail}</span>
                                        </a>
                                    )}
                                    {config.contactPhone && (
                                        <a href={`tel:${config.contactPhone}`} className={`w-full sm:w-auto flex items-center gap-3 p-4 rounded-2xl transition-colors ${isLightPalette(resolvedPalette) ? 'hover:bg-black/5' : 'hover:bg-white/5'}`} style={{ backgroundColor: activeTheme.card }}>
                                            <Icons.Phone className="w-5 h-5 opacity-50" />
                                            <span className="font-bold text-sm sm:text-base">{config.contactPhone}</span>
                                        </a>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Footer */}
                        <footer className={`relative z-10 w-full px-4 sm:px-6 md:px-12 py-8 sm:py-12 flex flex-col md:flex-row items-center justify-between gap-4 ${isLightPalette(resolvedPalette) ? 'border-t border-black/5' : 'border-t border-white/5'}`}>
                            <div className={`text-xs sm:text-sm font-bold opacity-50 text-center md:text-left`}>© {new Date().getFullYear()} {config.businessName}. {t('wb_allRightsReserved', 'All rights reserved.')}</div>
                            <div className={`flex flex-wrap items-center justify-center gap-2 sm:gap-4 opacity-75`}>
                                {config.socialX && (
                                    <a href={config.socialX} onClick={e=>e.preventDefault()} className={`hover:opacity-100 transition-opacity p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`}>
                                        <XIcon className="w-4 h-4" />
                                    </a>
                                )}
                                {config.socialInstagram && (
                                    <a href={config.socialInstagram} onClick={e=>e.preventDefault()} className={`hover:opacity-100 transition-opacity p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`}>
                                        <Icons.Instagram className="w-4 h-4" />
                                    </a>
                                )}
                                {config.socialTiktok && (
                                    <a href={config.socialTiktok} onClick={e=>e.preventDefault()} className={`hover:opacity-100 transition-opacity p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`}>
                                        <TiktokIcon className="w-4 h-4" />
                                    </a>
                                )}
                                {config.socialLinkedin && (
                                    <a href={config.socialLinkedin} onClick={e=>e.preventDefault()} className={`hover:opacity-100 transition-opacity p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`}>
                                        <Icons.Linkedin className="w-4 h-4" />
                                    </a>
                                )}
                                {config.socialYoutube && (
                                    <a href={config.socialYoutube} onClick={e=>e.preventDefault()} className={`hover:opacity-100 transition-opacity p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`}>
                                        <Icons.Youtube className="w-4 h-4" />
                                    </a>
                                )}
                                {config.socialFacebook && (
                                    <a href={config.socialFacebook} onClick={e=>e.preventDefault()} className={`hover:opacity-100 transition-opacity p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`}>
                                        <Icons.Facebook className="w-4 h-4" />
                                    </a>
                                )}
                                {config.socialWhatsapp && (
                                    <a href={config.socialWhatsapp} onClick={e=>e.preventDefault()} className={`hover:opacity-100 transition-opacity p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`}>
                                        <Icons.MessageCircle className="w-4 h-4" />
                                    </a>
                                )}
                            </div>
                        </footer>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        
            {/* Save / Error Toasts */}
            {showSaveSuccess && (
                <div className="fixed top-4 right-4 z-[6500] bg-emerald-500/20 border border-emerald-500/40 backdrop-blur-xl text-emerald-300 px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 animate-fade-in">
                    <Icons.CheckCircle className="w-5 h-5 shrink-0" />
                    <div>
                        <div className="font-bold text-sm">{t('wb_draftSaved', 'Draft Saved')}</div>
                        <div className="text-xs opacity-80">{t('wb_draftSavedDesc', 'Changes stored safely.')}</div>
                    </div>
                </div>
            )}
            {publishError && (
                <div className="fixed top-4 right-4 z-[6500] bg-red-500/20 border border-red-500/45 backdrop-blur-xl text-red-300 px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 animate-fade-in">
                    <Icons.AlertCircle className="w-5 h-5 shrink-0" />
                    <div className="text-xs font-bold">{publishError}</div>
                </div>
            )}

            {/* Publish Success Modal */}
        <AnimatePresence>
            {showPublishSuccess && (
                <div className="fixed inset-0 z-[6000] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
                    <motion.div 
                        initial={{ opacity: 0, scale: 0.92 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.92 }}
                        className="bg-[#111113] border border-[var(--builder-primary)]/50 rounded-3xl p-6 sm:p-8 max-w-md w-full text-center relative overflow-hidden shadow-2xl"
                    >
                        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[var(--builder-primary)] to-transparent" />
                        <div className="w-16 h-16 mx-auto bg-[var(--builder-primary)]/15 rounded-full flex items-center justify-center mb-5">
                            <Icons.CheckCircle className="w-9 h-9 text-[var(--builder-primary)]" />
                        </div>
                        <h2 className="text-2xl font-black text-white mb-2">{t('wb_websitePublished', 'Website Published!')}</h2>
                        <p className="text-gray-400 text-sm mb-6">{t('wb_websitePublishedDesc', 'Your website is now live with the latest template & changes.')}</p>
                        
                        <div className="bg-black border border-white/10 rounded-2xl p-3.5 flex items-center justify-between mb-6 relative">
                            {copyToast && (
                                <div className="absolute -top-9 left-1/2 -translate-x-1/2 bg-white text-black px-4 py-1 rounded-full font-black text-[10px] uppercase tracking-wider shadow-xl animate-fade-in whitespace-nowrap">
                                    {t('LINK_COPIED', 'Copied to clipboard!')}
                                </div>
                            )}
                            <span className="text-xs text-white/80 font-mono truncate mr-3">
                                {getLiveSiteUrl(false)}
                            </span>
                            <button 
                                type="button"
                                onClick={handleCopyUrl}
                                className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center transition-all cursor-pointer touch-manipulation ${copyToast ? 'bg-green-500/20 text-green-400' : 'bg-white/10 hover:bg-white/20 text-white'}`}
                            >
                                {copyToast ? <Icons.Check className="w-4 h-4" /> : <Icons.Copy className="w-4 h-4" />}
                            </button>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2.5">
                            <a
                                href={getLiveSiteUrl(true)}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ backgroundColor: activeTheme.primary, color: buttonInk }}
                                className="flex-1 py-3.5 px-4 rounded-full font-bold text-xs uppercase tracking-wider hover:brightness-110 transition-all flex items-center justify-center gap-2 touch-manipulation"
                            >
                                <Icons.ExternalLink className="w-4 h-4" />
                                <span>{t('wb_openLive', 'Open Live')}</span>
                            </a>
                            <button 
                                type="button"
                                onClick={() => setShowPublishSuccess(false)}
                                className="flex-1 py-3.5 px-4 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs uppercase tracking-wider transition-all touch-manipulation cursor-pointer"
                            >
                                {t('CONTINUE_EDITING', 'Continue Editing')}
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}
            {/* FULL SCREEN IMAGE ZOOM MODAL FOR BUILDER */}
            {zoomImage && (
                <div 
                    className="fixed inset-0 z-[9999] bg-black/95 backdrop-blur-md flex items-center justify-center p-4 cursor-zoom-out"
                    onClick={() => setZoomImage(null)}
                >
                    <button 
                        onClick={() => setZoomImage(null)} 
                        className="absolute top-4 right-4 p-3 bg-transparent hover:bg-white/10 hover:scale-105 active:scale-95 rounded-full transition-all duration-300 z-50 group"
                    >
                        <Icons.X className="w-6 h-6 text-red-500 group-hover:text-red-400 group-hover:rotate-90 transition-all duration-300" />
                    </button>
                    <img 
                        src={zoomImage} 
                        className="max-w-full max-h-full object-contain shadow-2xl rounded-sm"
                        alt="Zoomed"
                    />
                </div>
            )}
        </AnimatePresence>
        </>
    );
};
