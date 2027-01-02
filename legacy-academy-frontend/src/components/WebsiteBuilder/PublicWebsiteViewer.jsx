import React, { useState, useEffect, useLayoutEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import * as Icons from 'lucide-react';
import { WebsiteTemplateRenderer } from './WebsiteTemplates';
import { THEME_COLORS, getContrastInk, ensureGoogleFontLoaded, isLightPalette, isScriptFont, isSingleWeightFont, isScriptOrSingleWeightFont } from './themePresets';
import { useVisualViewportBounds, getViewportOverlayStyle } from '../../utils/visualViewport';
import { playCyberSFX } from '../../utils/sounds';
import { useTranslation } from '../../translations';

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

export const PublicWebsiteViewer = ({ config }) => {
    const { t } = useTranslation();
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [selectedSize, setSelectedSize] = useState(null);
    const [zoomImage, setZoomImage] = useState(null);
    const [buyerEmail, setBuyerEmail] = useState('');
    const [buyerPhone, setBuyerPhone] = useState('');
    const [orderComplete, setOrderComplete] = useState(false);
    // Bumped once the configured webfonts are actually downloaded + decoded, so
    // the published page repaints with the real faces instead of the fallback.
    const [fontsTick, setFontsTick] = useState(0);
    const { viewportBounds } = useVisualViewportBounds(!!selectedProduct || !!zoomImage);

    if (!config) return <div className="min-h-screen bg-black flex items-center justify-center text-white">{t('wb_websiteNotFound', 'Website not found')}</div>;

    // Ensure palette is valid, fallback to gold if invalid
    const resolvedPalette = THEME_COLORS[config.palette] ? config.palette : 'gold';
    const activeTheme = THEME_COLORS[resolvedPalette];
    const buttonInk = getContrastInk(activeTheme.primary);

    // Normalize products: same logic as WebsiteBuilder
    const normalizedProducts = (config.products || []).map(p => {
        let canonicalSizes;
        if (p.sizes !== undefined && p.sizes !== null) {
            canonicalSizes = Array.isArray(p.sizes) ? p.sizes.filter(Boolean) : [];
        } else if (p.clothingSizes && Array.isArray(p.clothingSizes) && p.clothingSizes.length) {
            canonicalSizes = p.clothingSizes;
        } else if (p.shoeSizes && Array.isArray(p.shoeSizes) && p.shoeSizes.length) {
            canonicalSizes = p.shoeSizes;
        } else {
            canonicalSizes = [];
        }
        const cleanLinks = {};
        canonicalSizes.forEach(sz => {
            if (p.sizeLinks && (sz in p.sizeLinks)) cleanLinks[sz] = p.sizeLinks[sz];
        });
        return { ...p, sizes: canonicalSizes, sizeLinks: cleanLinks };
    });
    // Use normalized config
    const normalizedConfig = { ...config, products: normalizedProducts };

    useEffect(() => {
        const siteName = config.businessName || config.slogan || 'My Website';
        document.title = `${siteName}`;

        const setMeta = (selector, attr, content) => {
            let el = document.head.querySelector(selector);
            if (!el) {
                el = document.createElement('meta');
                if (selector.startsWith('meta[property=')) {
                    el.setAttribute('property', selector.match(/property="([^"]+)"/)?.[1] || '');
                } else if (selector.startsWith('meta[name=')) {
                    el.setAttribute('name', selector.match(/name="([^"]+)"/)?.[1] || '');
                }
                document.head.appendChild(el);
            }
            el.setAttribute(attr, content);
        };

        const desc = config.description || config.slogan || siteName;
        const logo = config.logoImage || 'https://legacy-academy.vercel.app/og-image.png?v=20261228a';
        const fullUrl = window.location.href;

        setMeta('meta[property="og:title"]', 'content', siteName);
        setMeta('meta[property="og:description"]', 'content', desc);
        setMeta('meta[property="og:image"]', 'content', logo);
        setMeta('meta[property="og:url"]', 'content', fullUrl);
        setMeta('meta[property="og:site_name"]', 'content', siteName);
        setMeta('meta[name="twitter:title"]', 'content', siteName);
        setMeta('meta[name="twitter:description"]', 'content', desc);
        setMeta('meta[name="twitter:image"]', 'content', logo);
        setMeta('meta[name="description"]', 'content', desc);
    }, [config.businessName, config.slogan, config.description, config.logoImage]);

    // Inject the configured Google Font stylesheets before the first paint so
    // the browser starts fetching them as early as possible (combined with the
    // <link rel="preconnect"> hints in index.html this removes most of the
    // "text breaks then snaps to normal" font-swap flash).
    useLayoutEffect(() => {
        let cancelled = false;
        const jobs = [ensureGoogleFontLoaded(config?.font || 'Playfair Display')];
        if (config?.bodyFont) jobs.push(ensureGoogleFontLoaded(config.bodyFont));
        Promise.all(jobs).then(() => {
            if (!cancelled) setFontsTick((t) => t + 1);
        });
        return () => { cancelled = true; };
    }, [config?.font, config?.bodyFont]);

    const handleOpenProduct = (product) => {
        playCyberSFX('cyber_open');
        setSelectedProduct(product);
        const sizes = product.sizes || [];
        setSelectedSize(sizes.length > 0 ? sizes[0] : null);
        setOrderComplete(false);
    };

    const handleStripeCheckout = (product) => {
        playCyberSFX('cyber_success');
        let stripeUrl = product.stripeLink || product.buyLink;
        if (selectedSize && product.sizeLinks && product.sizeLinks[selectedSize]) {
            stripeUrl = product.sizeLinks[selectedSize];
        }
        if (stripeUrl) {
            const finalUrl = stripeUrl.startsWith('http') ? stripeUrl : `https://${stripeUrl}`;
            window.open(finalUrl, '_blank', 'noopener,noreferrer');
        }
    };

    const headingIsScript = isScriptFont(config?.font);
    const headingIsSingleWeight = isSingleWeightFont(config?.font);
    const effectiveHeadingWeight = headingIsSingleWeight ? '400' : (config.headingWeight || (isScriptOrSingleWeightFont(config?.font) ? '400' : ''));
    const isTransparentImg = (src) => typeof src === 'string' && /^data:image\/(png|webp|svg\+xml|gif)|\.png(\?|$)|\.webp(\?|$)|\.svg(\?|$)/i.test(src);

    return (
        <div 
            data-website-builder="true"
            data-fonts-tick={fontsTick}
            data-wb-script={headingIsScript ? 'true' : undefined}
            data-wb-single-weight={headingIsSingleWeight ? 'true' : undefined}
            className="wb-typography-root h-[100dvh] w-full flex flex-col font-sans overflow-y-auto overflow-x-hidden relative"
            style={{ 
                fontFamily: (config.bodyFont || config.font) ? `"${config.bodyFont || config.font}", sans-serif` : 'Inter, sans-serif',
                '--wb-heading-font': config.font ? `"${config.font}", sans-serif` : '"Inter", sans-serif',
                '--wb-body-font': (config.bodyFont || config.font) ? `"${config.bodyFont || config.font}", sans-serif` : '"Inter", sans-serif',
                '--wb-heading-tracking': config.headingTracking || (headingIsScript ? '0em' : 'normal'),
                '--wb-heading-weight': effectiveHeadingWeight,
                backgroundColor: activeTheme.bg,
                color: activeTheme.text || (isLightPalette(resolvedPalette) ? '#000' : '#fff'),
                '--builder-primary': activeTheme?.primary || '#C1121F'
            }}
        >
            <div className="w-full md:max-w-7xl md:mx-auto flex-1 flex flex-col relative">
            {/* Global Navbar — in-flow so it never collides with or breaks template headers; hidden when no logo is set. */}
            {config.logo && (
            <nav
                className={`relative z-40 w-full shrink-0 px-4 sm:px-6 md:px-12 py-3 sm:py-4 flex items-center justify-between gap-4 ${isLightPalette(resolvedPalette) ? 'border-b border-black/10' : 'border-b border-white/10'}`}
                style={{ backgroundColor: activeTheme.bg }}
            >
                <div className="flex items-center gap-3 shrink-0 min-w-0">
                    <img src={config.logo} alt="Logo" className="h-24 sm:h-32 md:h-36 w-auto max-w-[260px] sm:max-w-[380px] object-contain shrink-0" />
                </div>
                <div className="flex items-center gap-4 sm:gap-8 text-xs sm:text-sm font-bold opacity-80 min-w-0">
                    {config.hasStore && normalizedProducts?.length > 0 && (
                        <a href="#shop" className="hover:opacity-100 transition-opacity flex items-center gap-1.5 font-black uppercase text-[11px] tracking-wider shrink-0" style={{ color: activeTheme.primary }}>
                            <Icons.ShoppingBag className="w-3.5 h-3.5" />
                            <span>{t('wb_storeNav', 'Store')}</span>
                        </a>
                    )}
                    <div className="hidden md:flex gap-6 sm:gap-8">
                        {config.navLink1 !== '' && <a href="#services" className="hover:opacity-100 transition-opacity whitespace-nowrap">{config.navLink1 || t('wb_defaultNavServices', 'Services')}</a>}
                        {config.navLink2 !== '' && <a href="#about" className="hover:opacity-100 transition-opacity whitespace-nowrap">{config.navLink2 || t('wb_defaultNavAbout', 'About')}</a>}
                        {config.navLink3 !== '' && <a href="#contact" className="hover:opacity-100 transition-opacity whitespace-nowrap">{config.navLink3 || t('wb_defaultNavContact', 'Contact')}</a>}
                    </div>
                </div>
            </nav>
            )}

            {/* Render Template Body based on config.template */}
            <div className={`wb-template-stage w-full ${config.logo ? 'wb-has-navbar' : ''}`}>
                <WebsiteTemplateRenderer config={normalizedConfig} activeTheme={activeTheme} setZoomImage={setZoomImage} resolvedPalette={resolvedPalette} t={t} />
            </div>

            {/* Shop Section is globally available below any template if products exist */}
            {config.hasStore && normalizedProducts && normalizedProducts.length > 0 && (
                <div id="shop" className={`w-full px-4 sm:px-6 md:px-12 py-16 sm:py-24 border-t ${isLightPalette(resolvedPalette) ? 'border-black/5' : 'border-white/5'}`}>
                    <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
                        <span className={`px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-widest mb-3 inline-block border ${isLightPalette(resolvedPalette) ? 'bg-black/5 border-black/10' : 'bg-white/10 border-white/15'}`} style={{ color: activeTheme.primary }}>
                            ★ {t('wb_officialCatalog', 'Official Catalog')} ★
                        </span>
                        <h3 className="break-words hyphens-auto text-3xl sm:text-5xl font-black tracking-tight mb-3">{t('wb_ourProducts', 'Our Products')}</h3>
                        <p className="break-words hyphens-auto opacity-70 text-sm sm:text-base">{t('wb_ourProductsLiveDesc', 'Premium selection available with instant online checkout.')}</p>
                    </div>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 md:gap-8 max-w-7xl mx-auto">
                        {normalizedProducts.map(product => {
                            const sizes = product.sizes || [];
                            const hasStripe = !!(product.stripeLink || product.buyLink);
                            const transparentProd = isTransparentImg(product.image);

                            return (
                                <div 
                                    key={product.id || product.name} 
                                    className={`group rounded-3xl overflow-hidden shadow-2xl transition-all duration-300 hover:-translate-y-2 flex flex-col ${isLightPalette(resolvedPalette) ? 'border border-black/10' : 'border border-white/10'}`}
                                    style={{ backgroundColor: activeTheme.card }}
                                >
                                    <div 
                                        className={`w-full aspect-square overflow-hidden relative cursor-pointer flex items-center justify-center ${transparentProd ? (isLightPalette(resolvedPalette) ? 'bg-black/[0.04] p-4' : 'bg-white/[0.06] p-4') : (isLightPalette(resolvedPalette) ? 'bg-black/5' : 'bg-black/40')}`}
                                        onClick={() => product.image && setZoomImage(product.image)}
                                    >
                                        {product.image ? (
                                            <img src={product.image} alt={product.name} className={`w-full h-full transition-transform duration-700 group-hover:scale-105 ${transparentProd ? 'object-contain' : 'object-cover'}`} />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center">
                                                <Icons.ShoppingBag className={`w-12 h-12 ${isLightPalette(resolvedPalette) ? 'opacity-10' : 'opacity-20'}`} />
                                            </div>
                                        )}
                                        <div className={`absolute top-3 sm:top-3.5 right-3 sm:right-3.5 backdrop-blur-md px-3 sm:px-3.5 py-1 sm:py-1.5 rounded-full shadow-lg ${isLightPalette(resolvedPalette) ? 'bg-black/80 border border-black/10' : 'bg-black/80 border border-white/15'}`}>
                                            <span className="text-white font-black text-sm sm:text-base">€{product.price}</span>
                                        </div>
                                        {product.badge && (
                                            <div className="absolute top-3 sm:top-3.5 left-3 sm:left-3.5 bg-[var(--builder-primary)] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full font-black text-[10px] uppercase tracking-wider shadow-md" style={{ color: buttonInk }}>
                                                {product.badge}
                                            </div>
                                        )}
                                    </div>
                                    <div className="p-4 sm:p-5 md:p-6 flex-1 flex flex-col">
                                        <h4 className="text-base sm:text-lg md:text-xl font-bold mb-1 sm:mb-1.5 tracking-tight">{product.name}</h4>
                                        {product.desc && (
                                            <p className={`text-xs mb-2 sm:mb-3 line-clamp-2 ${isLightPalette(resolvedPalette) ? 'text-black/60' : 'text-white/60'}`}>{product.desc}</p>
                                        )}
                                        
                                        {/* Available Sizes Pill Tags */}
                                        {sizes.length > 0 && (
                                            <div className="mb-3 sm:mb-4">
                                                <div className={`text-[10px] uppercase tracking-wider font-bold mb-1.5 ${isLightPalette(resolvedPalette) ? 'text-black/40' : 'text-white/40'}`}>{t('wb_sizesLabel', 'Sizes')}:</div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {sizes.map((s, idx) => (
                                                        <span key={idx} className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${isLightPalette(resolvedPalette) ? 'bg-black/5 border border-black/10 text-black/80' : 'bg-white/5 border border-white/10 text-white/80'}`}>
                                                            {s}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        <div className="flex-1"></div>
                                        
                                        <div className="flex gap-2 mt-auto pt-2">
                                            <button 
                                                onClick={() => handleOpenProduct(product)}
                                                className="flex-1 py-3 sm:py-3.5 rounded-2xl font-black uppercase tracking-wider text-xs transition-all hover:scale-102 flex items-center justify-center gap-1.5 shadow-lg active:scale-95"
                                                style={{ 
                                                    backgroundColor: activeTheme.primary, 
                                                    color: buttonInk 
                                                }}
                                            >
                                                <Icons.ShoppingBag className="w-3.5 h-3.5" />
                                                <span>{hasStripe ? t('wb_buyStripe', 'Buy (Stripe)') : t('wb_orderNow', 'Order Now')}</span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* About and Contact Sections */}
            {config.aboutText && (
                <div id="about" className={`w-full px-4 sm:px-6 md:px-12 py-16 ${isLightPalette(resolvedPalette) ? 'bg-white' : 'bg-transparent'}`}>
                    {config.navLink2 !== '' && <h3 className="text-3xl sm:text-4xl font-black mb-6 text-center tracking-tight">{config.navLink2 || t('wb_defaultNavAbout', 'About')}</h3>}
                    <p className="text-center max-w-2xl mx-auto opacity-75 leading-relaxed text-base sm:text-lg break-words hyphens-auto">
                        {config.aboutText}
                    </p>
                </div>
            )}

            {(config.contactEmail || config.contactPhone) && (
                <div id="contact" className={`w-full px-4 sm:px-6 md:px-12 py-16 ${isLightPalette(resolvedPalette) ? 'bg-black/5' : 'bg-white/[0.02]'}`}>
                    {config.navLink3 !== '' && <h3 className="text-3xl sm:text-4xl font-black mb-10 text-center tracking-tight">{config.navLink3 || t('wb_defaultNavContact', 'Contact')}</h3>}
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8 max-w-2xl mx-auto">
                        {config.contactEmail && (
                            <a href={`mailto:${config.contactEmail}`} className={`w-full sm:w-auto flex items-center gap-3 p-4 rounded-2xl transition-colors ${isLightPalette(resolvedPalette) ? 'border border-black/10 hover:border-black/25 hover:bg-black/5' : 'border border-white/10 hover:border-white/25 hover:bg-white/5'}`} style={{ backgroundColor: activeTheme.card }}>
                                <Icons.Mail className="w-5 h-5 opacity-60" style={{ color: activeTheme.primary }} />
                                <span className="font-bold text-sm sm:text-base truncate">{config.contactEmail}</span>
                            </a>
                        )}
                        {config.contactPhone && (
                            <a href={`tel:${config.contactPhone}`} className={`w-full sm:w-auto flex items-center gap-3 p-4 rounded-2xl transition-colors ${isLightPalette(resolvedPalette) ? 'border border-black/10 hover:border-black/25 hover:bg-black/5' : 'border border-white/10 hover:border-white/25 hover:bg-white/5'}`} style={{ backgroundColor: activeTheme.card }}>
                                <Icons.Phone className="w-5 h-5 opacity-60" style={{ color: activeTheme.primary }} />
                                <span className="font-bold text-sm sm:text-base">{config.contactPhone}</span>
                            </a>
                        )}
                    </div>
                </div>
            )}

            {/* Footer with TikTok and all social icons */}
            <footer className={`w-full px-4 sm:px-6 md:px-12 py-10 sm:py-12 flex flex-col md:flex-row items-center justify-between gap-6 ${isLightPalette(resolvedPalette) ? 'border-t border-black/5' : 'border-t border-white/10'}`}>
                <div className="text-xs sm:text-sm font-bold opacity-60 text-center md:text-left">
                    © {new Date().getFullYear()} {config.businessName}. {t('wb_allRightsReserved', 'All rights reserved.')}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4 md:gap-6 opacity-75">
                    {config.socialX && (
                        <a href={config.socialX} target="_blank" rel="noopener noreferrer" className={`hover:opacity-100 hover:scale-110 transition-all p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`} title="X / Twitter">
                            <XIcon className="w-5 h-5" />
                        </a>
                    )}
                    {config.socialInstagram && (
                        <a href={config.socialInstagram} target="_blank" rel="noopener noreferrer" className={`hover:opacity-100 hover:scale-110 transition-all p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`} title="Instagram">
                            <Icons.Instagram className="w-5 h-5" />
                        </a>
                    )}
                    {config.socialTiktok && (
                        <a href={config.socialTiktok} target="_blank" rel="noopener noreferrer" className={`hover:opacity-100 hover:scale-110 transition-all p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`} title="TikTok">
                            <TiktokIcon className="w-5 h-5" />
                        </a>
                    )}
                    {config.socialLinkedin && (
                        <a href={config.socialLinkedin} target="_blank" rel="noopener noreferrer" className={`hover:opacity-100 hover:scale-110 transition-all p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`} title="LinkedIn">
                            <Icons.Linkedin className="w-5 h-5" />
                        </a>
                    )}
                    {config.socialYoutube && (
                        <a href={config.socialYoutube} target="_blank" rel="noopener noreferrer" className={`hover:opacity-100 hover:scale-110 transition-all p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`} title="YouTube">
                            <Icons.Youtube className="w-5 h-5" />
                        </a>
                    )}
                    {config.socialFacebook && (
                        <a href={config.socialFacebook} target="_blank" rel="noopener noreferrer" className={`hover:opacity-100 hover:scale-110 transition-all p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`} title="Facebook">
                            <Icons.Facebook className="w-5 h-5" />
                        </a>
                    )}
                    {config.socialWhatsapp && (
                        <a href={config.socialWhatsapp.startsWith('http') ? config.socialWhatsapp : `https://wa.me/${config.socialWhatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" className={`hover:opacity-100 hover:scale-110 transition-all p-2 rounded-full ${isLightPalette(resolvedPalette) ? 'bg-black/5 hover:bg-black/10' : 'bg-white/5 hover:bg-white/10'}`} title="WhatsApp">
                            <Icons.MessageCircle className="w-5 h-5" />
                        </a>
                    )}
                </div>
            </footer>

            {/* Buy Modal with Size Selector and Stripe Link Integration */}
            <AnimatePresence>
                {selectedProduct && (
                    <div
                        className="fixed inset-0 z-[5000] flex items-center justify-center p-3 sm:p-4 overflow-hidden"
                        style={getViewportOverlayStyle(viewportBounds)}
                    >
                        <motion.div 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setSelectedProduct(null)}
                            className="absolute inset-0 bg-black/85 backdrop-blur-xl"
                        />
                        <motion.div 
                            initial={{ opacity: 0, scale: 0.92, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.92, y: 20 }}
                            className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border border-white/15 flex flex-col max-h-[92dvh] overflow-y-auto no-scrollbar"
                            style={{ backgroundColor: activeTheme.card, color: isLightPalette(resolvedPalette) ? '#000' : '#fff' }}
                        >
                            {!orderComplete ? (
                                <div className="p-6 sm:p-8">
                                    <div className="flex justify-between items-start mb-5">
                                        <div>
                                            <span className="text-[10px] font-black uppercase tracking-widest text-white/50 block">{t('wb_checkout', 'Checkout')}</span>
                                            <h3 className="text-xl sm:text-2xl font-black tracking-tight">{t('wb_completeOrder', 'Complete Order')}</h3>
                                        </div>
                                        <button onClick={() => { playCyberSFX('cyber_close'); setSelectedProduct(null); }} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center opacity-70 hover:opacity-100 transition-opacity">
                                            <Icons.X className="w-4 h-4" />
                                        </button>
                                    </div>
                                    
                                    <div className="flex items-center gap-4 mb-6 p-3.5 rounded-2xl bg-white/[0.04] border border-white/10">
                                        {selectedProduct.image && (
                                            <img src={selectedProduct.image} alt="Product" className="w-16 h-16 rounded-xl object-cover" />
                                        )}
                                        <div className="flex-1 min-w-0">
                                            <h4 className="font-bold text-base truncate">{selectedProduct.name}</h4>
                                            <p className="opacity-80 font-mono font-bold text-sm text-[var(--builder-primary)]">€{selectedProduct.price}</p>
                                        </div>
                                    </div>

                                    {/* Size Selector if product has sizes */}
                                    {(selectedProduct.sizes || selectedProduct.clothingSizes || selectedProduct.shoeSizes)?.length > 0 && (
                                        <div className="mb-6">
                                            <label className="text-xs font-black uppercase tracking-wider text-white/70 mb-2.5 block flex items-center justify-between">
                                                <span>{t('wb_selectSize', 'Select Size')}:</span>
                                                <span className="text-[var(--builder-primary)] font-bold">{selectedSize || t('wb_required', 'Required')}</span>
                                            </label>
                                            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                                                {(selectedProduct.sizes || selectedProduct.clothingSizes || selectedProduct.shoeSizes).map((sz, idx) => (
                                                    <button
                                                        key={idx}
                                                        type="button"
                                                        onClick={() => setSelectedSize(sz)}
                                                        style={selectedSize === sz ? { color: buttonInk } : undefined}
                                                        className={`py-2 rounded-xl text-xs font-black transition-all border ${
                                                            selectedSize === sz 
                                                                ? 'bg-[var(--builder-primary)] border-transparent shadow-lg scale-105' 
                                                                : 'bg-white/5 border-white/10 hover:border-white/30 text-white/80'
                                                        }`}
                                                    >
                                                        {sz}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Stripe Direct Link Button if configured (general or per-size) */}
                                    {(() => {
                                        const hasGeneralLink = !!(selectedProduct.stripeLink || selectedProduct.buyLink);
                                        const hasSizeLink = !!(selectedSize && selectedProduct.sizeLinks && selectedProduct.sizeLinks[selectedSize]);
                                        return hasGeneralLink || hasSizeLink ? (
                                        <div className="space-y-4 mb-4">
                                            <button
                                                type="button"
                                                onClick={() => handleStripeCheckout(selectedProduct)}
                                                className="w-full py-4 rounded-2xl font-black uppercase tracking-widest text-xs sm:text-sm transition-all hover:scale-102 flex items-center justify-center gap-2 shadow-xl"
                                                style={{ 
                                                    backgroundColor: activeTheme.primary, 
                                                    color: buttonInk 
                                                }}
                                            >
                                                <Icons.CreditCard className="w-4 h-4" />
                                                <span>{t('wb_payWithStripe', 'Pay With Stripe')} (€{selectedProduct.price})</span>
                                            </button>
                                            <div className="text-center text-[10px] text-white/40 uppercase tracking-widest font-mono">
                                                {t('wb_securedByStripe', 'Secured by Stripe Official Payment Protocol')}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-4 mb-6">
                                            <div>
                                                <label className="text-xs font-bold uppercase tracking-wider opacity-70 mb-1.5 block">{t('wb_yourEmail', 'Your Email')}</label>
                                                <input 
                                                    type="email" 
                                                    value={buyerEmail}
                                                    onChange={(e) => setBuyerEmail(e.target.value)}
                                                    placeholder="john@example.com"
                                                    className="w-full min-w-0 box-border bg-black/30 border border-white/10 rounded-xl px-4 py-3 text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] text-white"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-xs font-bold uppercase tracking-wider opacity-70 mb-1.5 block">{t('wb_phoneOptional', 'Phone Number (Optional)')}</label>
                                                <input 
                                                    type="text" 
                                                    value={buyerPhone}
                                                    onChange={(e) => setBuyerPhone(e.target.value)}
                                                    placeholder="+30 69..."
                                                    className="w-full min-w-0 box-border bg-black/30 border border-white/10 rounded-xl px-4 py-3 text-base sm:text-sm outline-none focus:border-[var(--builder-primary)] text-white"
                                                />
                                            </div>
                                            <button 
                                                onClick={() => {
                                                    if (!buyerEmail.includes('@')) return;
                                                    setOrderComplete(true);
                                                    setTimeout(() => {
                                                        setSelectedProduct(null);
                                                        setOrderComplete(false);
                                                        setBuyerEmail('');
                                                        setBuyerPhone('');
                                                    }, 3500);
                                                }}
                                                disabled={!buyerEmail}
                                                className="w-full py-4 rounded-2xl font-black uppercase tracking-widest text-xs transition-all disabled:opacity-40 shadow-lg mt-2"
                                                style={{ 
                                                    backgroundColor: activeTheme.primary, 
                                                    color: buttonInk 
                                                }}
                                            >
                                                {t('wb_confirmOrder', 'Confirm Order')} (€{selectedProduct.price})
                                            </button>
                                        </div>
                                        );
                                    })()}
                                </div>
                            ) : (
                                <div className="p-8 sm:p-12 text-center flex flex-col items-center">
                                    <div className="w-20 h-20 rounded-full flex items-center justify-center mb-6" style={{ backgroundColor: `${activeTheme.primary}20`, color: activeTheme.primary }}>
                                        <Icons.Check className="w-10 h-10" />
                                    </div>
                                    <h3 className="break-words hyphens-auto text-2xl font-black mb-2">{t('wb_orderConfirmed', 'Order Confirmed!')}</h3>
                                    <p className="opacity-70 text-sm leading-relaxed max-w-xs">
                                        {t('wb_receiptSentTo', 'Receipt sent to')} {buyerEmail}. {selectedSize && `${t('wb_size', 'Size')}: ${selectedSize}.`} {t('wb_orderFulfillNote', 'The store manager will fulfill your order shortly.')}
                                    </p>
                                </div>
                            )}
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* FULL SCREEN IMAGE ZOOM MODAL */}
            {zoomImage && (
                <div 
                    className="fixed inset-0 z-[9999] bg-black/95 backdrop-blur-md flex items-center justify-center p-4 cursor-zoom-out"
                    style={getViewportOverlayStyle(viewportBounds)}
                    onClick={() => setZoomImage(null)}
                >
                    <button 
                        onClick={() => setZoomImage(null)} 
                        aria-label="Close image"
                        className="absolute z-[10000] flex items-center justify-center w-12 h-12 rounded-full bg-black/60 hover:bg-black/75 active:scale-90 border border-white/20 backdrop-blur-xl text-white transition-all duration-300 top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))]"
                    >
                        <Icons.X className="w-6 h-6" />
                    </button>
                    <img 
                        src={zoomImage} 
                        className="max-w-full max-h-full object-contain shadow-2xl rounded-2xl"
                        alt="Zoomed"
                    />
                </div>
            )}
            </div>
        </div>
    );
};
