import React, { useState } from 'react';
import * as Icons from 'lucide-react';
import i18n from '../../i18n';
import { getContrastInk, getTemplateFont, isLightPalette } from './themePresets';

const wt = (key, defaultValue) => i18n.t(key, defaultValue);
const isTransparentAsset = (src) => typeof src === 'string' && /^data:image\/(png|webp|svg\+xml|gif)|\.png(\?|$)|\.webp(\?|$)|\.svg(\?|$)/i.test(src);

const scrollToWebsiteTarget = (anchorId, originEl) => {
    const cleanId = (anchorId || '').replace(/^#/, '').trim();
    const candidates = cleanId ? [cleanId] : ['services', 'shop', 'about', 'contact', 'showcase'];
    for (const id of candidates) {
        const el = document.getElementById(id);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }
    }
    let scroller = originEl?.parentElement;
    while (scroller && scroller !== document.body) {
        const style = window.getComputedStyle(scroller);
        if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && scroller.scrollHeight > scroller.clientHeight) {
            scroller.scrollBy({ top: Math.round(scroller.clientHeight * 0.75), behavior: 'smooth' });
            return;
        }
        scroller = scroller.parentElement;
    }
    window.scrollBy({ top: Math.round(window.innerHeight * 0.75), behavior: 'smooth' });
};

const getCtaProps = (ctaLink, fallbackHash = '#services') => {
    const raw = (ctaLink || '').trim();
    if (!raw || raw === '#') {
        return {
            href: fallbackHash || '#services',
            onClick: (e) => {
                e.preventDefault();
                scrollToWebsiteTarget('', e.currentTarget);
            }
        };
    }
    if (raw.startsWith('#')) {
        return {
            href: raw,
            onClick: (e) => {
                e.preventDefault();
                scrollToWebsiteTarget(raw, e.currentTarget);
            }
        };
    }
    if (raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('/')) {
        return { href: raw };
    }
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return {
        href: normalized,
        target: '_blank',
        rel: 'noopener noreferrer'
    };
};

const renderFeatures = (features, activeTheme, setZoomImage, resolvedPalette) => {
    if (!features || features.length === 0) return null;
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
            {features.map((feat, idx) => (
                <div 
                    key={idx} 
                    className="p-6 md:p-7 rounded-[24px] flex flex-col gap-4 transition-all duration-500 hover:-translate-y-1.5 overflow-hidden relative group backdrop-blur-xl" 
                    style={{ 
                        backgroundColor: activeTheme.card,
                        boxShadow: isLight
                            ? `0 0 0 1px rgba(15,23,42,0.08), 0 10px 30px -12px rgba(15,23,42,0.12)`
                            : `0 0 0 1px ${activeTheme.primary}18, 0 4px 32px -8px rgba(0,0,0,0.55), 0 1px 0 rgba(255,255,255,0.06) inset`
                    }}
                >
                    {feat.badge && (
                        <div className="absolute top-4 right-4 z-20 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest backdrop-blur-xl"
                            style={{ 
                                backgroundColor: `${activeTheme.primary}22`, 
                                color: activeTheme.primary
                            }}>
                            {feat.badge}
                        </div>
                    )}
                    {feat.image && (() => {
                        const transparentFeat = isTransparentAsset(feat.image);
                        return (
                        <div 
                            className={`-mx-6 md:-mx-7 -mt-6 md:-mt-7 mb-3 h-52 sm:h-60 flex justify-center items-center overflow-hidden cursor-pointer relative group/img ${transparentFeat ? (isLight ? 'bg-black/[0.04] p-4' : 'bg-white/[0.05] p-4') : ''}`}
                            onClick={() => setZoomImage && setZoomImage(feat.image)}
                        >
                            {!transparentFeat && (
                                <div className="absolute inset-0 z-10 transition-opacity duration-500 group-hover/img:opacity-100 opacity-80"
                                    style={{ backgroundImage: `linear-gradient(to top, ${activeTheme.card} 0%, transparent 55%)` }}
                                />
                            )}
                            {!transparentFeat && (
                                <img src={feat.image} className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-30 scale-125 z-0" alt="ambient" />
                            )}
                            <img src={feat.image} alt={feat.title} className={`relative z-10 w-full h-full transition-transform duration-1000 group-hover/img:scale-105 ${transparentFeat ? 'object-contain' : 'object-cover'}`} loading="lazy" decoding="async" />
                        </div>
                        );
                    })()}
                    <div className="relative z-10 flex flex-col gap-2.5">
                        <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-xl shrink-0 flex items-center justify-center text-[14px]"
                                style={{ backgroundColor: `${activeTheme.primary}22`, color: activeTheme.primary }}>
                            ✦
                            </span>
                            <h4 className="text-[18px] md:text-[19px] font-black tracking-tight leading-tight break-words">{feat.title}</h4>
                        </div>
                        <p className="opacity-65 text-[14px] leading-relaxed pl-[38px] break-words">{feat.desc}</p>
                    </div>
                    {feat.link && feat.link.trim() !== '' && (
                        <a 
                            href={feat.link.startsWith('http') ? feat.link : `https://${feat.link}`} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="relative z-10 mt-1 group/btn px-5 py-3 rounded-[16px] font-black text-[12px] md:text-[13px] uppercase tracking-[0.14em] text-center transition-all duration-300 hover:-translate-y-0.5 flex items-center justify-center gap-2.5 self-start w-full sm:w-auto" 
                            style={{ 
                                backgroundColor: activeTheme.primary, 
                                color: ctaInk
                            }}
                        >
                            <span>{feat.linkText || wt('wb_learnMore', 'Learn More')}</span>
                            <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover/btn:translate-x-1" />
                        </a>
                    )}
                </div>
            ))}
        </div>
    );
};

// ==========================================
// 1. CLASSIC TEMPLATE
// ==========================================
export const ClassicTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const transparentCover = isTransparentAsset(config.coverImage);
    return (
    <div className="w-full flex flex-col max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-16 pb-10 md:pt-24 md:pb-20">
        <div className="flex-1 flex flex-col md:flex-row items-center justify-center py-10 md:py-24 gap-10 md:gap-16 relative">
            <div className="flex-1 flex flex-col items-start z-10 text-left relative">
                <h1 className="text-4xl sm:text-6xl md:text-8xl font-black leading-[1.02] tracking-tight mb-7 break-words hyphens-auto w-full">
                    {config.slogan || ''}
                </h1>
                <div className="w-16 h-1 rounded-full mb-7" style={{ backgroundColor: activeTheme.primary }} />
                <p className="text-[17px] sm:text-lg md:text-xl mb-9 leading-relaxed max-w-xl opacity-75 break-words hyphens-auto w-full">
                    {config.description}
                </p>
                {config.ctaText && (
                    <div className="flex flex-wrap items-center gap-3.5">
                        <a 
                            href={config.ctaLink || '#'} 
                            target={config.ctaLink?.startsWith('http') ? '_blank' : '_self'}
                            rel="noopener noreferrer"
                            className="group px-8 py-4 sm:px-11 sm:py-5 rounded-[18px] font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-3 border" 
                            style={{
                                backgroundColor: activeTheme.primary,
                                color: ctaInk,
                                borderColor: `${activeTheme.primary}aa`
                            }}
                        >
                            <span>{config.ctaText}</span>
                            <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
                        </a>
                    </div>
                )}
            </div>
            {config.coverImage && (
                <div className="flex-1 w-full flex justify-center mt-4 md:mt-0 relative z-10 group">
                    <div className="relative w-full max-w-lg aspect-[4/3] md:aspect-square cursor-pointer" onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                        <div className="absolute inset-0 rounded-[2rem] opacity-60 border"
                            style={{ borderColor: `${activeTheme.primary}40`, transform: 'translate(14px, 14px)' }}
                        />
                        <div className={`relative w-full h-full rounded-[2rem] border shadow-2xl overflow-hidden flex items-center justify-center ${transparentCover ? (isLight ? 'bg-black/[0.04] p-5' : 'bg-white/[0.06] p-5') : ''}`} style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
                            <img src={config.coverImage} className={`w-full h-full transition-all duration-700 group-hover:scale-[1.015] ${transparentCover ? 'object-contain' : 'object-cover'}`} alt="Cover" decoding="async" />
                        </div>
                    </div>
                </div>
            )}
        </div>
        {config.features?.length > 0 && (
            <div id="services" className="pt-20 pb-14 md:pt-28 md:pb-24 border-t border-white/5 relative">
                <div className="max-w-3xl mx-auto text-center mb-14 md:mb-20">
                    {config.featuresTitle && (
                        <div className="flex flex-col items-center gap-4">
                            <h3 className="text-[32px] md:text-[56px] font-black text-center tracking-tight leading-[1.05]">{config.featuresTitle}</h3>
                            <div className="w-14 h-1 rounded-full" style={{ backgroundColor: activeTheme.primary }} />
                        </div>
                    )}
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 2. E-COMMERCE / STORE TEMPLATE (Apparel, Sneakers, Products with Sizes)
// ==========================================
export const EcommerceTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette, t = (k, d) => d || k }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const transparentCover = isTransparentAsset(config.coverImage);
    return (
    <div className="w-full flex flex-col max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-14 pb-8 md:pt-20 md:pb-14 relative overflow-hidden">
        {/* Banner Hero */}
        <div className="relative w-full rounded-[2.5rem] overflow-hidden border shadow-2xl p-6 sm:p-10 md:p-16 flex flex-col md:flex-row items-center justify-between gap-8 mb-14 md:mb-20 z-10"
            style={{
                backgroundImage: `linear-gradient(135deg, ${activeTheme.bg} 0%, ${activeTheme.card} 55%, ${activeTheme.bg} 100%)`,
                borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)',
                boxShadow: `0 20px 60px -25px rgba(0,0,0,0.6), 0 1px 0 rgba(255,255,255,0.06) inset`
            }}
        >
            <div className="absolute inset-0 pointer-events-none opacity-60"
                style={{ backgroundImage: `radial-gradient(circle at 12% 20%, ${activeTheme.primary}1f 0%, transparent 55%)` }}
            />
            <div className="relative z-10 flex-1 flex flex-col items-start text-left max-w-2xl">
                <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tight leading-[1.02] mb-5 break-words">
                    {config.slogan || ''}
                </h1>
                <div className="w-14 h-1 rounded-full mb-5" style={{ backgroundColor: activeTheme.primary }} />
                <p className="text-sm sm:text-base md:text-lg opacity-75 mb-8 leading-relaxed max-w-xl break-words">
                    {config.description || ''}
                </p>
                {config.ctaText && (
                    <a 
                        href={config.ctaLink || '#shop'} 
                        className="group px-8 py-4 rounded-[18px] font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-2.5 border"
                        style={{
                            backgroundColor: activeTheme.primary,
                            color: ctaInk,
                            borderColor: `${activeTheme.primary}aa`
                        }}
                    >
                        <Icons.Zap className="w-4 h-4" />
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
                    </a>
                )}
            </div>
            {config.coverImage && (
                <div className={`relative z-10 w-full md:w-[44%] max-w-md aspect-square rounded-3xl overflow-hidden shadow-2xl border group cursor-pointer flex items-center justify-center ${transparentCover ? (isLight ? 'bg-black/[0.04] p-5' : 'bg-white/[0.06] p-5') : ''}`}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.12)' }}
                >
                    <img src={config.coverImage} className={`relative z-10 w-full h-full transition-transform duration-1000 group-hover:scale-105 ${transparentCover ? 'object-contain' : 'object-cover'}`} alt="Store Spotlight" decoding="async" />
                </div>
            )}
        </div>

        {/* Features / Highlights */}
        {config.features?.length > 0 && (
            <div id="services" className="pt-16 pb-10 md:pt-24 md:pb-16 relative z-10">
                <div className="flex items-end justify-between mb-10 md:mb-14 pb-5 border-b" style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.07)' }}>
                    <div className="flex flex-col gap-2.5">
                        <h3 className="text-[28px] sm:text-4xl md:text-5xl font-black uppercase tracking-tight leading-none">{config.featuresTitle || t('wb_collections', wt('wb_collections', 'Collections'))}</h3>
                        <p className="text-xs sm:text-sm opacity-60 tracking-wide">{t('wb_collectionsSubtitle', wt('wb_collectionsSubtitle', 'Handpicked favorites & signature drops'))}</p>
                    </div>
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 3. AGENCY & BUSINESS TEMPLATE
// ==========================================
export const AgencyTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        <div className="text-center max-w-4xl mx-auto mb-16 md:mb-24 flex flex-col items-center relative z-10">
            <h1 className="text-4xl sm:text-6xl md:text-[88px] font-black tracking-tight leading-[1.02] mb-7 break-words w-full">
                {config.slogan || ''}
            </h1>
            <div className="w-20 h-[3px] rounded-full mb-8" style={{ background: `linear-gradient(90deg, transparent, ${activeTheme.primary}, transparent)` }} />
            <p className="text-[17px] sm:text-xl opacity-75 max-w-2xl leading-relaxed mb-11 break-words">
                {config.description}
            </p>
            {config.ctaText && (
                <div className="flex flex-wrap items-center justify-center gap-4">
                    <a 
                        href={config.ctaLink || '#contact'} 
                        className="group px-10 py-4.5 sm:px-11 sm:py-5 rounded-[18px] font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-2.5 border"
                        style={{
                            backgroundColor: activeTheme.primary,
                            color: ctaInk,
                            borderColor: `${activeTheme.primary}cc`
                        }}
                    >
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
                    </a>
                </div>
            )}
        </div>

        {/* Stats Grid */}
        {config.showAgencyStats !== false && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mb-16 md:mb-24 relative z-10">
                {(config.agencyStats && config.agencyStats.length === 4
                    ? config.agencyStats
                    : [
                        { label: 'Client Revenue', val: '$50M+' },
                        { label: 'Global Reach', val: '48+ Countries' },
                        { label: 'Client Satisfaction', val: '99.8%' },
                        { label: 'ROI Guarantee', val: '3.5x Avg' }
                    ]
                ).map((stat, i) => (
                    <div key={i}
                        className="p-6 md:p-7 rounded-[24px] text-center backdrop-blur-2xl border relative overflow-hidden group transition-all duration-500 hover:-translate-y-1"
                        style={{
                            backgroundColor: `${activeTheme.card}`,
                            borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)',
                            boxShadow: '0 1px 0 rgba(255,255,255,0.05) inset, 0 8px 24px -10px rgba(0,0,0,0.4)'
                        }}
                    >
                        <div className="relative z-10 flex flex-col gap-1.5">
                            <div className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight leading-none mb-1" style={{ color: activeTheme.primary }}>{stat.val}</div>
                            <div className="w-10 h-[2px] rounded-full mx-auto my-1.5" style={{ backgroundColor: `${activeTheme.primary}66` }} />
                            <div className="text-[11px] sm:text-xs uppercase tracking-[0.16em] opacity-70 font-bold leading-snug">{stat.label}</div>
                        </div>
                    </div>
                ))}
            </div>
        )}

        {config.coverImage && (
            <div className="w-full h-72 sm:h-96 md:h-[520px] rounded-[32px] overflow-hidden border shadow-2xl mb-20 md:mb-28 relative group cursor-pointer z-10"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}
            >
                <div className="absolute inset-0 z-10 pointer-events-none"
                    style={{ backgroundImage: `linear-gradient(to top, ${activeTheme.bg}cc 0%, transparent 55%), radial-gradient(circle at 20% 20%, ${activeTheme.primary}1a 0%, transparent 60%)` }}
                />
                <img src={config.coverImage} className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" alt="Agency Hero" decoding="async" />
            </div>
        )}

        {config.features?.length > 0 && (
            <div id="services" className="py-12 relative z-10">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl md:text-6xl font-black text-center tracking-tight mb-5 leading-[1.05]">{config.featuresTitle}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 4. LUXURY VIP GOODS TEMPLATE (Gold / Primary Accents, Editorial)
// ==========================================
export const LuxuryTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ACCENT = activeTheme.primary || '#C1121F';
    const ACCENT_SOFT = `${ACCENT}38`;
    const ACCENT_EDGE = `${ACCENT}78`;
    const ACCENT_GLOW = `${ACCENT}28`;
    const titleFont = getTemplateFont(config, '"Playfair Display", Georgia, serif');
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-32 pb-14 md:pt-40 md:pb-28 relative overflow-hidden" style={{ fontFamily: titleFont }}>
        <div className="flex flex-col items-center text-center max-w-4xl mx-auto mb-20 md:mb-28 relative z-10">
            <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-[0.08em] mb-8 leading-[1.04] break-words w-full" style={{ color: isLight ? '#0f172a' : (activeTheme.text || '#ffffff') }}>
                {config.slogan || ''}
            </h1>
            <div className="w-16 md:w-20 h-[1px] mb-8" style={{ backgroundColor: ACCENT }} />
            <p className="text-[17px] sm:text-xl max-w-2xl leading-[1.85] mb-11 font-sans font-light opacity-80 tracking-wide break-words">
                {config.description}
            </p>
            {config.ctaText && (
                <a 
                    {...getCtaProps(config.ctaLink, '#services')}
                    className="group relative z-20 inline-flex items-center justify-between gap-5 pl-7 pr-2.5 py-2.5 sm:pl-8 sm:pr-3 sm:py-3 rounded-full uppercase tracking-[0.2em] text-[11px] sm:text-xs font-bold transition-all duration-300 font-sans cursor-pointer touch-manipulation select-none active:scale-[0.97] hover:-translate-y-0.5 backdrop-blur-2xl"
                    style={{
                        background: isLight
                            ? 'linear-gradient(180deg, rgba(255,255,255,0.92) 0%, rgba(248,250,252,0.88) 100%)'
                            : 'linear-gradient(180deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.03) 100%)',
                        border: `1px solid ${ACCENT_EDGE}`,
                        color: isLight ? '#0f172a' : (activeTheme.text || '#ffffff')
                    }}
                >
                    <span className="relative z-10 tracking-[0.22em]">{config.ctaText}</span>
                    <span
                        className="relative z-10 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105"
                        style={{
                            backgroundColor: ACCENT,
                            color: getContrastInk(ACCENT)
                        }}
                    >
                        <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                    </span>
                </a>
            )}
        </div>

        {config.coverImage && (
            <div id="showcase" className="w-full h-80 sm:h-[520px] md:h-[620px] rounded-[2.5rem] overflow-hidden relative group cursor-pointer mb-24 md:mb-28 z-10"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{
                    border: `1px solid ${ACCENT_EDGE}`,
                    boxShadow: '0 20px 60px -25px rgba(0,0,0,0.6)'
                }}
            >
                <div className="absolute inset-0 z-10 pointer-events-none"
                    style={{
                        backgroundImage: `
                            linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.3) 40%, transparent 65%),
                            radial-gradient(circle at 80% 20%, ${ACCENT_SOFT} 0%, transparent 55%),
                            radial-gradient(circle at 10% 80%, ${ACCENT_GLOW} 0%, transparent 55%)
                        `
                    }}
                />
                <img src={config.coverImage} className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" alt="Luxury Showcase" decoding="async" />
            </div>
        )}

        {config.features?.length > 0 && (
            <div id="services" className="py-16 relative z-10" style={{ borderTop: `1px solid ${ACCENT_SOFT}` }}>
                {config.featuresTitle && (
                    <div className="flex flex-col items-center gap-5 mb-14 md:mb-20">
                        <h3 className="text-2xl sm:text-4xl md:text-5xl font-black uppercase tracking-[0.18em] text-center" style={{ fontFamily: titleFont }}>{config.featuresTitle}</h3>
                        <div className="w-14 h-[1px]" style={{ backgroundColor: ACCENT }} />
                    </div>
                )}
                <div className="font-sans">{renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}</div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 5. SAAS & AI TECH TEMPLATE
// ==========================================
export const SaasTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        <div className="text-center max-w-4xl mx-auto mb-16 md:mb-24 flex flex-col items-center relative z-10">
            {config.businessName && (
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black tracking-[0.16em] mb-7 border backdrop-blur-2xl"
                style={{
                    backgroundColor: `${activeTheme.primary}12`,
                    borderColor: `${activeTheme.primary}38`,
                    color: activeTheme.primary
                }}
            >
                <Icons.Zap className="w-3.5 h-3.5" />
                {config.businessName}
            </div>
            )}
            <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tight leading-[1.02] mb-7 max-w-5xl w-full break-words"
                style={{
                    background: isLight
                        ? `linear-gradient(180deg, #0f172a 0%, #334155 75%, ${activeTheme.primary} 100%)`
                        : `linear-gradient(180deg, #fff 0%, #fff 55%, rgba(255,255,255,0.68) 100%)`,
                    WebkitBackgroundClip: 'text',
                    backgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    color: 'transparent'
                }}
            >
                {config.slogan || ''}
            </h1>
            <div className="w-14 h-[3px] rounded-full mb-7" style={{ background: `linear-gradient(90deg, transparent, ${activeTheme.primary}, transparent)` }} />
            <p className="text-[17px] sm:text-xl opacity-75 max-w-2xl leading-relaxed mb-10 px-2 break-words">
                {config.description}
            </p>
            {config.ctaText && (
                <div className="flex flex-wrap items-center justify-center gap-4">
                    <a 
                        href={config.ctaLink || '#'} 
                        className="group px-9 py-4 sm:px-11 sm:py-5 rounded-[18px] font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-2.5 border"
                        style={{
                            backgroundColor: activeTheme.primary,
                            color: ctaInk,
                            borderColor: `${activeTheme.primary}c8`
                        }}
                    >
                        <Icons.Zap className="w-4 h-4" />
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
                    </a>
                </div>
            )}
        </div>

        {config.coverImage && (
            <div className="w-full max-w-5xl mx-auto h-64 sm:h-96 md:h-[540px] rounded-[28px] sm:rounded-[36px] overflow-hidden relative group cursor-pointer mb-16 sm:mb-24 z-10 border shadow-2xl"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.12)' }}
            >
                <div className="absolute top-4 left-4 z-20 flex items-center gap-2.5 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-[0.16em] border backdrop-blur-2xl"
                    style={{
                        backgroundColor: 'rgba(0,0,0,0.48)',
                        borderColor: 'rgba(255,255,255,0.12)',
                        color: '#fff'
                    }}
                >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0 animate-pulse" style={{ backgroundColor: activeTheme.primary }} />
                    Live
                </div>
                <div className="absolute inset-0 z-10 pointer-events-none"
                    style={{ backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.18) 45%, transparent 65%), radial-gradient(circle at 20% 10%, ${activeTheme.primary}1a 0%, transparent 55%)` }}
                />
                <img src={config.coverImage} className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" alt="SaaS Dashboard" decoding="async" />
            </div>
        )}

        {config.features?.length > 0 && (
            <div id="services" className="py-10 relative z-10">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl md:text-6xl font-black text-center mb-5 tracking-tight leading-[1.05]">{config.featuresTitle}</h3>
                    <div className="w-14 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 6. NEWSPAPER TEMPLATE
// ==========================================
export const NewspaperTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ink = isLight ? '#0a0a0a' : '#f3f3f3';
    const inkSoft = isLight ? '#2a2a2a' : '#dcdcdc';
    const lineColor = isLight ? 'rgba(0,0,0,0.82)' : 'rgba(255,255,255,0.78)';
    const lineSoft = isLight ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.2)';
    const sectionBg = isLight ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.025)';
    return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 md:px-10 pt-24 pb-10 md:pt-32 md:pb-16 relative" style={{ color: ink }}>
        {/* Masthead date strip */}
        <div className="flex items-center justify-between py-2 mb-3 text-[11px] uppercase tracking-[0.2em] font-bold opacity-70 border-y" style={{ borderColor: lineSoft }}>
            <span className="hidden sm:block">Vol. I · No. 1</span>
            <span>{new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span>
            <span className="hidden sm:block" style={{ color: activeTheme.primary }}>PRICE $0.00</span>
        </div>

        {/* Masthead */}
        <div className="flex flex-col items-center text-center pt-5 pb-8 mb-6 border-b-4 relative" style={{ borderColor: lineColor }}>
            {false && (
                <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-[10px] px-4 py-0.5 text-[10px] font-black tracking-[0.28em]"
                    style={{ backgroundColor: activeTheme.primary, color: isLight ? '#fff' : '#000' }}
                >
                    {config.businessName}
                </div>
            )}
            <h1 className="text-5xl sm:text-7xl md:text-[96px] font-black leading-none tracking-tighter w-full break-words hyphens-auto mt-4" style={{ fontFamily: getTemplateFont(config, '"Times New Roman", "Playfair Display", Georgia, serif') }}>{config.slogan || ''}</h1>
            <div className="mt-5 text-sm sm:text-lg font-bold uppercase tracking-[0.18em] py-2.5 w-full border-y" style={{ color: inkSoft, borderColor: lineColor }}>
                <span className="break-words hyphens-auto">{config.description}</span>
            </div>
        </div>

        <div className="flex flex-col md:flex-row gap-8 md:gap-12">
            <div className="flex-[2] md:border-r md:pr-10 md:pb-2" style={{ borderColor: lineSoft }}>
                {config.coverImage && (
                    <div className="relative mb-7 group cursor-pointer overflow-hidden rounded-sm" onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                        <img src={config.coverImage} className={`w-full h-auto transition-all duration-500 ${isLight ? '' : ''}`} style={{ filter: isLight ? 'contrast(1.04) saturate(0.05)' : 'contrast(1.04) saturate(0.08) brightness(1.02)' }} alt="Headline" decoding="async" />
                        <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300" style={{ mixBlendMode: 'multiply', backgroundColor: `${activeTheme.primary}16` }} />
                        <div className="absolute bottom-3 left-3 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.2em] z-10" style={{ backgroundColor: lineColor, color: isLight ? '#fff' : '#0a0a0a' }}>Front Page</div>
                    </div>
                )}
                {config.features?.slice(0,1).map((feat, i) => {
                    const readMins = Math.max(2, Math.min(9, Math.round((feat.desc?.length || 120) / 45)));
                    return (
                    <article key={i} className="mb-2">
                        <div className="text-[11px] uppercase tracking-[0.2em] font-black mb-2" style={{ color: activeTheme.primary }}>Exclusive</div>
                        <h2 className="text-2xl sm:text-4xl md:text-5xl font-black mb-4 leading-[1.08] w-full break-words hyphens-auto tracking-tight" style={{ fontFamily: getTemplateFont(config, '"Times New Roman", Georgia, serif') }}>{feat.title}</h2>
                        <div className="flex items-center gap-3 mb-5 pb-5 border-b text-[11px] uppercase tracking-[0.18em] font-bold opacity-70" style={{ borderColor: lineSoft }}>
                            <span>By Staff Report</span>
                            <span>·</span>
                            <span>{readMins} min read</span>
                        </div>
                        <p className="text-[17px] leading-[1.95] text-justify w-full break-words hyphens-auto" style={{ color: inkSoft, fontFamily: 'Georgia, serif' }}>{feat.desc}</p>
                    </article>
                    );
                })}
            </div>
            <div className="flex-1 flex flex-col gap-6 md:gap-7">
                {config.features?.slice(1).map((feat, i) => (
                    <article key={i} className="border-b pb-6 last:border-0 last:pb-0 group" style={{ borderColor: lineSoft }}>
                        {feat.image && (
                            <div className="w-full overflow-hidden mb-3 cursor-pointer relative" onClick={() => setZoomImage && setZoomImage(feat.image)}>
                                <img src={feat.image} className="w-full h-36 sm:h-44 object-cover transition-all duration-500 group-hover:scale-[1.03]" style={{ filter: isLight ? 'saturate(0.04) contrast(1.03)' : 'saturate(0.08) contrast(1.03) brightness(1.02)' }} alt="Thumb" loading="lazy" decoding="async" />
                            </div>
                        )}
                        <div className="text-[10px] uppercase tracking-[0.22em] font-black mb-1.5 opacity-70" style={{ color: activeTheme.primary }}>
                            {['World', 'Business', 'Politics', 'Culture', 'Sports'][i % 5]}
                        </div>
                        <h4 className="text-lg sm:text-2xl font-bold mb-2 leading-[1.2] w-full break-words hyphens-auto" style={{ fontFamily: '"Times New Roman", Georgia, serif' }}>{feat.title}</h4>
                        <p className="text-[14.5px] leading-[1.8] text-justify w-full break-words hyphens-auto" style={{ color: inkSoft, fontFamily: 'Georgia, serif' }}>{feat.desc}</p>
                    </article>
                ))}
            </div>
        </div>
    </div>
    );
};

// ==========================================
// 7. RESTAURANT & HOSPITALITY TEMPLATE
// ==========================================
export const RestaurantTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const warmGold = isLight ? '#b0864f' : '#d9b17a';
    return (
    <div className="w-full relative overflow-hidden">
        <div className="relative min-h-[56vh] sm:min-h-[68vh] flex items-center justify-center text-center px-4 sm:px-6 pt-28 pb-16 overflow-hidden">
            <div className="absolute inset-0 bg-black/50 z-10" style={{ backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0.62) 100%)` }} />
            {config.coverImage && <img src={config.coverImage} className="absolute inset-0 w-full h-full object-cover z-0" alt="Restaurant Cover" decoding="async" />}
            <div className="absolute inset-0 z-0 opacity-50 pointer-events-none"
                style={{ backgroundImage: `radial-gradient(circle at 30% 20%, ${activeTheme.primary}1f 0%, transparent 55%), radial-gradient(circle at 70% 80%, ${warmGold}2a 0%, transparent 55%)` }}
            />
            <div className="relative z-20 flex flex-col items-center max-w-4xl mx-auto">
                <div className="flex items-center gap-4 mb-7 opacity-90">
                    <span className="w-12 md:w-20 h-[1px]" style={{ background: `linear-gradient(to right, transparent, ${warmGold})` }} />
                    {false && <span className="text-[11px] sm:text-xs tracking-[0.42em] font-black" style={{ color: warmGold }}>{config.businessName}</span>}
                    <span className="w-12 md:w-20 h-[1px]" style={{ background: `linear-gradient(to left, transparent, ${warmGold})` }} />
                </div>
                <h1 className="text-4xl sm:text-6xl md:text-8xl font-light tracking-widest mb-6 text-white w-full break-words hyphens-auto leading-[1.06]" style={{ fontFamily: getTemplateFont(config, '"Playfair Display", Georgia, serif') }}>{config.slogan || ''}</h1>
                <div className="w-20 h-1 mb-7" style={{ backgroundColor: warmGold }} />
                <p className="text-base sm:text-xl md:text-[22px] text-white/85 max-w-2xl font-light italic w-full break-words hyphens-auto leading-relaxed" style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>{config.description}</p>
                {config.ctaText && (
                    <a href={config.ctaLink || '#'}
                        className="group mt-10 px-10 py-4.5 uppercase tracking-[0.24em] text-[11px] sm:text-xs font-black transition-all duration-500 border backdrop-blur-sm rounded-none"
                        style={{
                            backgroundColor: 'transparent',
                            borderColor: `${warmGold}aa`,
                            color: warmGold,
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = warmGold; e.currentTarget.style.color = '#0a0a0a'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = warmGold; }}
                    >
                        {config.ctaText}
                    </a>
                )}
            </div>
        </div>
        {config.coverImage && (
            <div className="max-w-5xl mx-auto px-4 sm:px-6 -mt-8 sm:-mt-12 relative z-20 mb-4">
                <div className="rounded-[24px] overflow-hidden border shadow-2xl cursor-pointer aspect-[16/9]" style={{ borderColor: `${warmGold}55` }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <img src={config.coverImage} className="w-full h-full object-cover hover:scale-105 transition-transform duration-700" alt="Culinary Showcase" decoding="async" />
                </div>
            </div>
        )}
        {config.features?.length > 0 && (
            <div className="py-20 md:py-28 max-w-6xl mx-auto px-4 sm:px-6 text-center relative">
                <div className="absolute top-20 left-1/4 w-[20rem] h-[20rem] rounded-full opacity-[0.07] blur-[130px] pointer-events-none" style={{ backgroundColor: warmGold }} />
                <div className="flex flex-col items-center gap-4 mb-14 md:mb-20 relative z-10">
                    <div className="text-[11px] uppercase tracking-[0.3em] font-black opacity-80" style={{ color: warmGold }}>{wt('wb_ourSelection', 'Our Selection')}</div>
                    <h3 className="text-3xl sm:text-5xl md:text-6xl tracking-widest uppercase w-full break-words hyphens-auto leading-[1.05]" style={{ fontFamily: getTemplateFont(config, '"Playfair Display", Georgia, serif') }}>{config.featuresTitle}</h3>
                    <div className="w-16 h-1" style={{ backgroundColor: warmGold }} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-8 md:gap-y-10 relative z-10">
                    {config.features.map((feat, i) => (
                        <div key={i} className="flex flex-col items-center text-center p-7 md:p-9 rounded-[2rem] border backdrop-blur-xl group relative overflow-hidden transition-all duration-500 hover:-translate-y-1"
                            style={{
                                backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.025)',
                                borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)',
                                boxShadow: '0 18px 45px -28px rgba(0,0,0,0.6)'
                            }}
                        >
                            <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full opacity-[0.15] blur-3xl pointer-events-none group-hover:opacity-[0.3] transition-opacity duration-500" style={{ backgroundColor: warmGold }} />
                            {feat.image && (
                                <div className="relative mb-5">
                                    <div className="absolute inset-0 rounded-full opacity-50 blur-xl pointer-events-none" style={{ backgroundColor: warmGold }} />
                                    <img src={feat.image} className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover shadow-xl border-2 cursor-pointer z-10 transition-transform duration-700 group-hover:scale-105"
                                        onClick={() => setZoomImage && setZoomImage(feat.image)}
                                        style={{ borderColor: warmGold }}
                                        alt={feat.title}
                                        loading="lazy" decoding="async"
                                    />
                                </div>
                            )}
                            <h4 className="text-xl sm:text-2xl font-bold mb-2 uppercase tracking-wide w-full break-words hyphens-auto" style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>{feat.title}</h4>
                            <div className="w-10 h-[1.5px] mb-3" style={{ backgroundColor: warmGold }} />
                            <p className="text-sm sm:text-base opacity-80 italic leading-relaxed w-full break-words hyphens-auto max-w-sm">{feat.desc}</p>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 8. TECHNOLOGY TEMPLATE
// ==========================================
export const TechnologyTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        {/* Ambient tech glow */}
        <div className="absolute top-10 left-1/4 w-[34rem] h-[34rem] rounded-full opacity-[0.1] blur-[140px] pointer-events-none" style={{ background: `linear-gradient(180deg, ${activeTheme.primary}, transparent)` }} />
        <div className="absolute bottom-0 right-1/4 w-[28rem] h-[28rem] rounded-full opacity-[0.07] blur-[130px] pointer-events-none" style={{ background: `linear-gradient(0deg, ${activeTheme.primary}, transparent)` }} />

        <div className="flex flex-col items-center text-center mb-16 md:mb-24 relative z-10">
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full text-[11px] font-black uppercase tracking-[0.18em] mb-7 border backdrop-blur-xl"
                style={{
                    backgroundColor: `${activeTheme.primary}0e`,
                    borderColor: `${activeTheme.primary}35`,
                    color: activeTheme.primary,
                    fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace'
                }}
            >
                <span className="w-1.5 h-1.5 rounded-full shrink-0 animate-pulse" style={{ backgroundColor: activeTheme.primary }} />
                {config.businessName || 'system://init'}
            </div>
            <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tighter mb-7 leading-[1.02] w-full break-words hyphens-auto max-w-5xl"
                style={{
                    background: `linear-gradient(180deg, ${isLight ? '#0a0a0a' : '#ffffff'} 0%, ${isLight ? '#0a0a0a' : '#ffffff'} 50%, ${activeTheme.primary} 100%)`,
                    WebkitBackgroundClip: 'text',
                    backgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    color: 'transparent'
                }}
            >
                {config.slogan || ''}
            </h1>
            <div className="w-14 h-[3px] rounded-full mb-7" style={{ background: `linear-gradient(90deg, transparent, ${activeTheme.primary}, transparent)` }} />
            {config.description && (
                <div className="max-w-3xl w-full">
                    <div className="flex w-full gap-4 items-start">
                        <span className="block w-[3px] shrink-0 rounded-full mt-1 self-stretch" style={{ background: `linear-gradient(180deg, ${activeTheme.primary}, transparent)`, width: '3px' }} />
                        <p className="text-[17px] sm:text-lg opacity-80 leading-relaxed text-left w-full break-words hyphens-auto" style={{ fontFamily: 'ui-sans-serif, system-ui' }}>{config.description}</p>
                    </div>
                </div>
            )}
            {config.ctaText && (
                <a href={config.ctaLink || '#'}
                    className="group mt-10 px-10 py-5 font-black uppercase tracking-[0.18em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-3 border backdrop-blur-xl"
                    style={{
                        backgroundColor: activeTheme.primary,
                        color: getContrastInk(activeTheme.primary),
                        borderColor: `${activeTheme.primary}cc`,
                        clipPath: 'polygon(8px 0, 100% 0, calc(100% - 8px) 100%, 0 100%)'
                    }}
                >
                    <Icons.Terminal className="w-4 h-4 shrink-0" />
                    <span className="tracking-[0.18em]">[ {config.ctaText} ]</span>
                </a>
            )}
        </div>
        {config.coverImage && (
            <div className="w-full h-64 md:h-[500px] rounded-[28px] relative overflow-hidden mb-16 md:mb-24 group cursor-pointer z-10 border shadow-2xl"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{ borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.12)' }}
            >
                <div className="absolute top-0 left-0 right-0 h-11 flex items-center gap-2 px-4 z-20 border-b backdrop-blur-xl"
                    style={{ backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.42)', borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}
                >
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#ef4444' }} />
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#f59e0b' }} />
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#10b981' }} />
                    <div className="ml-3 text-[11px] font-mono opacity-70 truncate">/production/stack.run</div>
                </div>
                <div className="absolute inset-0 z-10 pointer-events-none transition-opacity duration-500"
                    style={{
                        background: `
                            linear-gradient(to top, rgba(0,0,0,0.4) 0%, transparent 55%),
                            repeating-linear-gradient(90deg, ${activeTheme.primary}12 0px, ${activeTheme.primary}12 1px, transparent 1px, transparent 60px),
                            repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 60px)
                        `,
                        opacity: 0.7,
                        mixBlendMode: 'overlay'
                    }}
                />
                <img src={config.coverImage} className="w-full h-full object-cover pt-11 transition-transform duration-[1200ms] group-hover:scale-105" alt="Tech Base" decoding="async" />
            </div>
        )}
        {config.features?.length > 0 && (
            <div className="relative z-10">
                <div className="flex items-center gap-4 mb-10 md:mb-14 pb-4 border-b" style={{ borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)' }}>
                    <h3 className="text-2xl sm:text-4xl font-black uppercase tracking-tight w-full break-words hyphens-auto flex items-center gap-3" style={{ fontFamily: 'ui-monospace, Menlo, monospace' }}>
                        <span className="text-[13px] md:text-sm opacity-60 shrink-0">►</span>
                        {config.featuresTitle}
                    </h3>
                    <div className="flex-1 h-px border-t border-dashed" style={{ borderColor: activeTheme.primary }} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
                    {config.features.map((feat, i) => (
                        <div key={i} className="p-6 md:p-7 rounded-[22px] relative group transition-all duration-500 hover:-translate-y-1 border backdrop-blur-2xl overflow-hidden"
                            style={{
                                backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.03)',
                                borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'
                            }}
                        >
                            <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full opacity-[0.14] blur-3xl pointer-events-none group-hover:opacity-[0.3] transition-opacity duration-500" style={{ backgroundColor: activeTheme.primary }} />
                            <div className="text-[10px] md:text-[11px] mb-3 font-black tracking-[0.18em] uppercase flex items-center gap-2" style={{ color: activeTheme.primary, fontFamily: 'ui-monospace, Menlo, monospace' }}>
                                <span>0x{i.toString(16).padStart(4, '0')}</span>
                            </div>
                            <h4 className="text-xl md:text-2xl font-black mb-3 w-full break-words hyphens-auto tracking-tight leading-tight">{feat.title}</h4>
                            <p className="text-sm opacity-75 leading-relaxed w-full break-words hyphens-auto">{feat.desc}</p>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 9. FOOTBALL & SPORTS TEMPLATE
// ==========================================
export const FootballTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    return (
    <div className="w-full max-w-7xl mx-auto relative overflow-hidden">
        {/* Stadium Hero */}
        <div className="relative w-full min-h-[55vh] sm:min-h-[65vh] md:h-[68vh] overflow-hidden flex flex-col justify-end p-6 sm:p-10 md:p-16 z-10" style={{ backgroundColor: activeTheme.bg }}>
            {/* Scanline atmosphere */}
            <div className="absolute inset-0 z-10 pointer-events-none" style={{
                backgroundImage: `
                    linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0.75) 100%),
                    repeating-linear-gradient(0deg, rgba(255,255,255,0.02) 0px, rgba(255,255,255,0.02) 1px, transparent 1px, transparent 3px)
                `
            }} />
            {config.coverImage && <img src={config.coverImage} className="absolute inset-0 w-full h-full object-cover z-0 scale-100" alt="Stadium" decoding="async" />}
            <div className="absolute top-0 left-0 right-0 z-10 p-6 sm:p-10 md:px-16 md:pt-14 flex items-center justify-between">
                {false && (
                    <div className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full text-[11px] font-black tracking-[0.18em] border backdrop-blur-xl"
                        style={{
                            backgroundColor: `${activeTheme.primary}22`,
                            borderColor: `${activeTheme.primary}55`,
                            color: '#fff'
                        }}
                    >
                        <Icons.Trophy className="w-3.5 h-3.5 shrink-0" />
                        {config.businessName}
                    </div>
                )}
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-[0.16em] backdrop-blur-xl border"
                    style={{ backgroundColor: 'rgba(0,0,0,0.4)', borderColor: 'rgba(255,255,255,0.1)', color: '#fff' }}
                >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0 animate-pulse" style={{ backgroundColor: activeTheme.primary }} />
                    Live
                </div>
            </div>
            <div className="relative z-20 w-full flex flex-col items-start">
                <div className="flex items-center gap-3 mb-4">
                    <span className="block w-1.5 h-16 md:h-24 rounded-full shrink-0" style={{ backgroundColor: activeTheme.primary }} />
                    <div>
                        <div className="text-[11px] font-black uppercase tracking-[0.2em] mb-2 opacity-90" style={{ color: '#fff' }}>Match Day</div>
                        <h1 className="text-4xl sm:text-6xl md:text-8xl font-black italic tracking-tighter text-white leading-[1.02] mb-2 w-full break-words hyphens-auto" style={{ textShadow: '0 4px 30px rgba(0,0,0,0.6)' }}>{config.slogan || ''}</h1>
                        <p className="text-base sm:text-xl md:text-2xl font-bold text-white/90 uppercase tracking-wide w-full break-words hyphens-auto mt-3">{config.description}</p>
                        {config.ctaText && (
                            <a href={config.ctaLink || '#services'}
                                className="inline-flex items-center gap-2.5 mt-6 px-7 py-3.5 rounded-xl font-black uppercase tracking-[0.16em] text-xs sm:text-sm transition-transform hover:-translate-y-0.5"
                                style={{ backgroundColor: activeTheme.primary, color: getContrastInk(activeTheme.primary) }}>
                                <span>{config.ctaText}</span>
                                <Icons.ArrowRight className="w-4 h-4" />
                            </a>
                        )}
                    </div>
                </div>
            </div>
        </div>
        {config.features?.length > 0 && (
            <div className="pt-28 pb-14 md:pt-32 md:pb-20 px-4 sm:px-6 md:px-8 relative">
                <div className="w-full flex justify-between items-end border-b-4 pb-3 mb-10 md:mb-14" style={{ borderColor: activeTheme.primary }}>
                    <div className="flex flex-col items-start gap-2">
                        <div className="text-[11px] font-black uppercase tracking-[0.22em] opacity-65">Latest Squad</div>
                        <h3 className="text-2xl sm:text-4xl md:text-5xl font-black uppercase italic w-full break-words hyphens-auto leading-none">{config.featuresTitle}</h3>
                    </div>
                    <span className="hidden sm:block text-[11px] font-black uppercase tracking-[0.22em] opacity-60">Season 2025</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-5 md:gap-6">
                    {config.features.map((feat, i) => (
                        <div key={i} className="group cursor-pointer rounded-[20px] relative overflow-hidden border backdrop-blur-xl transition-all duration-500 hover:-translate-y-1"
                            style={{
                                backgroundColor: activeTheme.card,
                                borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)',
                                boxShadow: '0 16px 40px -22px rgba(0,0,0,0.6)'
                            }}
                            onClick={() => setZoomImage && setZoomImage(feat.image)}
                        >
                            <div className="absolute -top-12 -right-12 w-28 h-28 rounded-full opacity-[0.18] blur-3xl pointer-events-none group-hover:opacity-[0.35] transition-opacity duration-500" style={{ backgroundColor: activeTheme.primary }} />
                            {feat.image && (
                                <div className="relative overflow-hidden">
                                    <div className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-[0.18em]"
                                        style={{ backgroundColor: activeTheme.primary, color: getContrastInk(activeTheme.primary) }}
                                    >#{String(i+1).padStart(2,'0')}</div>
                                    <img src={feat.image} className="w-full h-52 sm:h-56 object-cover transition-transform duration-[900ms] group-hover:scale-105" alt="Player/News" loading="lazy" decoding="async" />
                                </div>
                            )}
                            <div className="p-5 md:p-6 relative z-10">
                                <h4 className="font-black uppercase italic text-lg sm:text-xl mb-1.5 w-full break-words hyphens-auto leading-tight">{feat.title}</h4>
                                <div className="w-8 h-[2px] rounded-full mb-2.5" style={{ backgroundColor: activeTheme.primary }} />
                                <p className="text-xs sm:text-[13px] opacity-70 w-full break-words hyphens-auto leading-relaxed">{feat.desc}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 10. BETTING & SPORTSBOOK TEMPLATE
// ==========================================
export const BettingTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const [selectedOdds, setSelectedOdds] = useState({});
    const cardBg = activeTheme.card;
    const headerBg = isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)';
    const borderColor = isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)';
    const divideColor = isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
    const btnBg = isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.07)';
    const ctaInk = getContrastInk(activeTheme.primary);
    return (
    <div className="w-full max-w-6xl mx-auto px-4 pt-24 pb-10 md:pt-32 md:pb-16 relative overflow-hidden" style={{ fontFamily: getTemplateFont(config, '"Inter", Roboto, system-ui, sans-serif') }}>
        <div className="absolute top-10 left-1/4 w-[22rem] h-[22rem] rounded-full opacity-[0.13] blur-[130px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />

        {/* Hero Promo Card */}
        <div className="rounded-[28px] overflow-hidden mb-10 border relative z-10 shadow-2xl backdrop-blur-xl" style={{ backgroundColor: cardBg, borderColor }}>
            {/* Striped header accent */}
            <div className="h-1.5 w-full" style={{ background: `linear-gradient(90deg, ${activeTheme.primary} 0%, ${activeTheme.primary}cc 50%, ${activeTheme.primary} 100%)` }} />
            <div className="p-5 sm:p-7 border-b flex flex-col sm:flex-row justify-between items-start sm:items-center gap-5" style={{ borderColor, backgroundColor: headerBg }}>
                <div className="flex-1 flex flex-col gap-2 min-w-0">
                    <h1 className="text-xl sm:text-3xl font-black flex items-center gap-3 w-full break-words hyphens-auto leading-tight tracking-tight">
                        <span className="relative flex items-center justify-center shrink-0">
                            <span className="absolute w-5 h-5 rounded-full animate-ping opacity-40" style={{ backgroundColor: activeTheme.primary }} />
                            <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: activeTheme.primary }} />
                        </span>
                        <span>{config.slogan || ''}</span>
                    </h1>
                </div>
                {config.ctaText && (
                    <a href={config.ctaLink || '#'} className="w-full sm:w-auto px-8 py-3.5 text-center rounded-[14px] font-black uppercase text-[12px] tracking-[0.14em] shrink-0 transition-all duration-300 hover:-translate-y-0.5 flex items-center justify-center gap-2.5 border"
                        style={{
                            backgroundColor: activeTheme.primary,
                            color: ctaInk,
                            borderColor: `${activeTheme.primary}c0`
                        }}
                    >
                        <Icons.Zap className="w-4 h-4" /> {config.ctaText}
                    </a>
                )}
            </div>
            <div className="p-6 md:p-8 flex flex-col md:flex-row items-center gap-8 md:gap-10">
                <div className="flex-1 flex flex-col gap-3">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-[0.2em] w-max backdrop-blur-xl border"
                        style={{
                            backgroundColor: `${activeTheme.primary}18`,
                            borderColor: `${activeTheme.primary}35`,
                            color: activeTheme.primary
                        }}
                    >
                        Welcome Bonus
                    </div>
                    <p className="text-[17px] sm:text-xl flex-1 w-full break-words hyphens-auto opacity-85 leading-relaxed">{config.description}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        {['Live Odds', 'Fast Payout', '24/7 Support', 'SSL Secured'].map(tag=>(<span key={tag} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-[0.18em] border" style={{ backgroundColor: btnBg, borderColor, opacity: 0.75 }}><span className="w-1 h-1 rounded-full" style={{ backgroundColor: activeTheme.primary }} />{tag}</span>))}
                    </div>
                </div>
                {config.coverImage && (
                    <div className="w-full md:w-[38%] max-w-sm aspect-[4/3] rounded-[18px] overflow-hidden border group cursor-pointer relative"
                        style={{ borderColor, boxShadow: '0 16px 50px -20px rgba(0,0,0,0.6)' }}
                        onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                    >
                        <img src={config.coverImage} className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" alt="Promo" decoding="async" />
                    </div>
                )}
            </div>
        </div>

        {/* Match Odds Grid */}
        {config.features?.length > 0 && (
            <div className="rounded-[28px] border overflow-hidden relative z-10 shadow-2xl backdrop-blur-xl" style={{ backgroundColor: cardBg, borderColor }}>
                <div className="p-5 sm:p-7 border-b flex flex-wrap items-center justify-between gap-3" style={{ borderColor, backgroundColor: headerBg }}>
                    <div className="flex flex-wrap items-center gap-3 min-w-0">
                        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-[0.18em] shrink-0"
                            style={{ backgroundColor: `${activeTheme.primary}1a`, color: activeTheme.primary }}>
                        <Icons.Swords className="w-3 h-3" /> Today's Matches
                    </span>
                    <h3 className="font-black uppercase break-words hyphens-auto tracking-wide text-lg sm:text-xl leading-tight">{config.featuresTitle}</h3>
                    </div>
                </div>
                <div>
                    {config.features.map((feat, i) => (
                        <div key={i} className="p-4 sm:p-6 flex flex-col md:flex-row items-center md:items-center justify-between gap-5 border-t transition-colors"
                             style={{ borderColor: divideColor }}
                        >
                            <div className="flex-1 w-full flex flex-col gap-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-[10px] font-black uppercase tracking-[0.18em] opacity-60">Match {String(i+1).padStart(2,'0')}</span>
                                    <span className="w-1 h-1 rounded-full opacity-40" style={{ backgroundColor: divideColor }} />
                                    <span className="text-[10px] font-black uppercase tracking-[0.18em] opacity-70 flex items-center gap-1">
                                        <Icons.Clock className="w-3 h-3" style={{ color: activeTheme.primary }} /> 90'
                                    </span>
                                </div>
                                <h4 className="font-black text-lg sm:text-2xl w-full break-words hyphens-auto leading-tight tracking-tight">{feat.title}</h4>
                                <p className="text-sm w-full break-words hyphens-auto opacity-65 leading-relaxed">{feat.desc}</p>
                            </div>
                            <div className="flex gap-2 w-full md:w-auto shrink-0 md:ml-2">
                                {[
                                    {k: '1', label: 'Home' },
                                    {k: 'X', label: 'Draw' },
                                    {k: '2', label: 'Away' },
                                ].map((o) => {
                                    const isSelected = selectedOdds[i] === o.k;
                                    return (
                                    <button
                                        key={o.k}
                                        type="button"
                                        onClick={() => setSelectedOdds(prev => ({ ...prev, [i]: prev[i] === o.k ? null : o.k }))}
                                        className="group flex-1 md:w-20 py-3.5 rounded-[12px] font-black transition-all duration-200 border text-center relative overflow-hidden hover:-translate-y-0.5 cursor-pointer touch-manipulation"
                                        style={{
                                            backgroundColor: isSelected ? activeTheme.primary : btnBg,
                                            color: isSelected ? ctaInk : undefined,
                                            borderColor: isSelected ? activeTheme.primary : 'transparent'
                                        }}
                                    >
                                        <div className="flex flex-col items-center leading-tight">
                                            <span className="text-[17px] sm:text-xl font-black tracking-tight">{o.k}</span>
                                            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.14em] opacity-70 mt-0.5">{o.label}</span>
                                        </div>
                                    </button>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 11. CORPORATE TEMPLATE
// ==========================================
export const CorporateTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    return (
    <div className="w-full rounded-[32px] overflow-hidden my-2 md:my-5 relative shadow-2xl" style={{ backgroundColor: activeTheme.bg, color: isLight ? '#0f172a' : (activeTheme.text || '#fff') }}>
        {/* Ambient inside */}
        <div className="w-full py-20 md:py-32 px-6 md:px-14 text-center flex flex-col items-center relative overflow-hidden" style={{ backgroundColor: isLight ? '#0f172a' : '#111827' }}>
            <div className="absolute top-10 left-1/4 w-[22rem] h-[22rem] rounded-full opacity-[0.18] blur-[120px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
            <div className="absolute bottom-0 right-1/4 w-[24rem] h-[24rem] rounded-full opacity-[0.12] blur-[130px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
            {false && (
                <div className="relative z-10 inline-flex items-center gap-2.5 px-4.5 py-2 rounded-full text-[11px] font-black tracking-[0.18em] mb-7 border backdrop-blur-xl"
                    style={{
                        backgroundColor: `${activeTheme.primary}18`,
                        borderColor: `${activeTheme.primary}45`,
                        color: activeTheme.primary
                    }}
                >
                    <Icons.Building2 className="w-3.5 h-3.5 shrink-0" />
                    {config.businessName}
                </div>
            )}
            <h1 className="relative z-10 text-3xl sm:text-6xl md:text-7xl font-extrabold tracking-tight mb-7 max-w-5xl leading-[1.05] text-white">{config.slogan || ''}</h1>
            <div className="relative z-10 w-16 h-[3px] rounded-full mb-7" style={{ background: `linear-gradient(90deg, transparent, ${activeTheme.primary}, transparent)` }} />
            <p className="relative z-10 text-[17px] sm:text-xl opacity-85 max-w-2xl mb-11 text-white/90 leading-relaxed">{config.description}</p>
            {config.ctaText && (
                <a href={config.ctaLink || '#'}
                    className="relative z-10 group px-9 py-4 rounded-[16px] text-sm font-black uppercase tracking-[0.14em] transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-2.5 border"
                    style={{
                        backgroundColor: activeTheme.primary,
                        color: getContrastInk(activeTheme.primary),
                        borderColor: `${activeTheme.primary}cc`
                    }}
                >
                    <span>{config.ctaText}</span>
                    <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
                </a>
            )}
        </div>
        {config.coverImage && (
            <div className="-mt-14 md:-mt-20 max-w-5xl mx-auto px-4 sm:px-6 relative z-20">
                <div className="absolute inset-0 blur-2xl opacity-40 rounded-[1.7rem] max-w-5xl mx-auto pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
                <div className="relative rounded-[28px] overflow-hidden border shadow-2xl group cursor-pointer" style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                >
                    <img src={config.coverImage} className="w-full h-64 sm:h-80 md:h-[420px] object-cover transition-transform duration-[1200ms] group-hover:scale-105" alt="Corporate Hero" decoding="async" />
                </div>
            </div>
        )}
        {config.features?.length > 0 && (
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-20 md:py-32 relative z-10">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-2xl sm:text-4xl md:text-5xl font-black mb-5 text-center leading-[1.05] tracking-tight" style={{ color: isLight ? '#0f172a' : undefined }}>{config.featuresTitle}</h3>
                    <div className="w-14 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5 md:gap-7">
                    {config.features.map((feat, i) => (
                        <div key={i} className="p-6 md:p-8 rounded-[24px] hover:shadow-2xl transition-all duration-500 hover:-translate-y-1 border backdrop-blur-xl group relative overflow-hidden"
                            style={{
                                backgroundColor: activeTheme.card,
                                borderColor: isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.08)'
                            }}
                        >
                            <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full opacity-[0.14] blur-3xl pointer-events-none group-hover:opacity-[0.32] transition-opacity duration-500" style={{ backgroundColor: activeTheme.primary }} />
                            {feat.image && (
                                <div className="relative mb-7">
                                    <img src={feat.image} className="w-16 h-16 object-cover rounded-[18px] cursor-pointer relative z-10 transition-transform duration-500 group-hover:scale-105 shadow-lg border"
                                        onClick={() => setZoomImage && setZoomImage(feat.image)}
                                        alt={feat.title}
                                        style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}
                                        loading="lazy" decoding="async"
                                    />
                                </div>
                            )}
                            <h4 className="relative z-10 text-xl md:text-2xl font-black mb-3 tracking-tight leading-tight" style={{ color: isLight ? '#0f172a' : undefined }}>{feat.title}</h4>
                            <p className="relative z-10 leading-relaxed text-sm md:text-base" style={{ color: isLight ? '#475569' : undefined, opacity: isLight ? 1 : 0.72 }}>{feat.desc}</p>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 12. CREATIVE TEMPLATE
// ==========================================
export const CreativeTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const textColor = isLight ? '#000' : (activeTheme.text || '#fff');
    return (
    <div className="w-full min-h-[100dvh] relative overflow-hidden" style={{ backgroundColor: activeTheme.bg, color: textColor }}>
        <div className="flex flex-col md:flex-row min-h-[70vh] md:min-h-[82vh]">
            <div className="flex-1 flex flex-col justify-center p-6 sm:p-12 md:p-24 z-10 relative">
                <div className="absolute top-10 left-10 w-52 h-52 opacity-[0.22] rounded-full blur-3xl pointer-events-none" style={{ backgroundColor: activeTheme.primary }}></div>
                <div className="absolute bottom-0 left-10 w-72 h-72 opacity-[0.14] rounded-full blur-3xl pointer-events-none" style={{ backgroundColor: activeTheme.primary }}></div>
                <div className="max-w-xl relative z-10">
                    <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full text-[11px] font-black tracking-[0.2em] mb-8 border backdrop-blur-xl w-max"
                        style={{
                            backgroundColor: `${activeTheme.primary}10`,
                            borderColor: `${activeTheme.primary}38`,
                            color: activeTheme.primary
                        }}
                    >
                        <Icons.Sparkles className="w-3.5 h-3.5 shrink-0" />
                        {config.businessName || 'Creative Studio'}
                    </div>
                    <h1 className="text-4xl sm:text-6xl md:text-8xl font-black mb-7 md:mb-9 leading-[0.96] tracking-tighter" style={{ color: textColor }}>{config.slogan || ''}</h1>
                    <div className="w-14 h-1 rounded-full mb-7" style={{ backgroundColor: activeTheme.primary }} />
                    <p className="text-lg sm:text-xl md:text-2xl font-light opacity-80 max-w-md mb-9 md:mb-12 leading-relaxed">{config.description}</p>
                    {config.ctaText && (
                        <div className="flex flex-wrap items-center gap-3">
                            <a href={config.ctaLink || '#'} className="group w-max px-9 py-4.5 sm:px-11 sm:py-5 rounded-full text-[11px] sm:text-xs font-black uppercase tracking-[0.2em] transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-2.5 border backdrop-blur-xl"
                                style={{
                                    backgroundColor: isLight ? '#0a0a0a' : textColor,
                                    color: isLight ? textColor : activeTheme.bg,
                                    borderColor: isLight ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.12)'
                                }}
                            >
                                <span>{config.ctaText}</span>
                                <Icons.ArrowUpRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                            </a>
                        </div>
                    )}
                </div>
            </div>
            {config.coverImage && (
                <div className="flex-1 relative overflow-hidden min-h-[340px] md:min-h-[600px] cursor-pointer group" onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <div className="absolute -top-0 right-0 w-64 h-64 opacity-[0.25] blur-3xl rounded-full pointer-events-none z-10" style={{ backgroundColor: activeTheme.primary, top: '-40px', right: '-20px' }} />
                    <img src={config.coverImage} className="absolute inset-0 w-full h-full object-cover transition-all duration-[1200ms]" alt="Creative" decoding="async"
                        style={{ filter: isLight ? 'saturate(0.85) contrast(1.03)' : 'saturate(0.88) contrast(1.02) brightness(1.01)' }}
                    />
                </div>
            )}
        </div>
        {config.features?.length > 0 && (
            <div className="py-20 md:py-32 px-4 sm:px-6 md:px-12 max-w-7xl mx-auto relative">
                <div className="flex items-end justify-between mb-14 md:mb-20 pb-5 border-b" style={{ borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)' }}>
                    <div className="flex flex-col gap-3">
                        <div className="text-[11px] font-black uppercase tracking-[0.24em] opacity-60">{wt('wb_selectedWorks', 'Selected Works')}</div>
                        <h3 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-none" style={{ color: textColor }}>{config.featuresTitle}</h3>
                    </div>
                    <span className="hidden sm:block text-[11px] font-black uppercase tracking-[0.22em] opacity-60">{String(config.features.length).padStart(2,'0')} Projects</span>
                </div>
                <div className="flex flex-col gap-10 md:gap-16">
                    {config.features.map((feat, i) => (
                        <div key={i} className={`flex flex-col ${i % 2 === 0 ? 'md:flex-row' : 'md:flex-row-reverse'} gap-7 md:gap-12 items-start md:items-center group relative`}>
                            <div className="flex-1 w-full relative">
                                <div className="text-[11px] font-black uppercase tracking-[0.24em] mb-4" style={{ color: activeTheme.primary }}>
                                    Project · {String(i + 1).padStart(2, '0')}
                                </div>
                                <h4 className="text-2xl sm:text-4xl md:text-5xl font-black mb-4 leading-[1.06] tracking-tight" style={{ color: activeTheme.primary }}>{feat.title}</h4>
                                <p className="text-base sm:text-lg opacity-75 max-w-xl leading-relaxed mb-6">{feat.desc}</p>
                                <a
                                    href={feat.link ? (feat.link.startsWith('http') ? feat.link : `https://${feat.link}`) : '#contact'}
                                    target={feat.link ? '_blank' : '_self'}
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] group/btn border-b pb-1 transition-colors"
                                    style={{ borderColor: activeTheme.primary, color: activeTheme.primary }}
                                >
                                    {feat.linkText || 'View Case'}
                                    <Icons.ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" />
                                </a>
                            </div>
                            {feat.image && (
                                <div className="flex-1 w-full overflow-hidden rounded-[28px] cursor-pointer relative border shadow-2xl group/img"
                                    onClick={() => setZoomImage && setZoomImage(feat.image)}
                                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}
                                >
                                    <img src={feat.image} className="w-full h-52 sm:h-72 md:h-80 object-cover transition-transform duration-[1000ms]" alt={feat.title} loading="lazy" decoding="async" />
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 13. FITNESS TEMPLATE
// ==========================================
export const FitnessTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const transparentCover = isTransparentAsset(config.coverImage);
    return (
    <div className="w-full uppercase relative overflow-hidden" style={{ backgroundColor: activeTheme.bg, color: isLight ? '#000' : (activeTheme.text || '#fff') }}>
        <div className="relative min-h-[72vh] md:min-h-[100dvh] flex flex-col justify-center items-center text-center px-4 sm:px-6 py-28 overflow-hidden">
            {config.coverImage && <img src={config.coverImage} className={`absolute inset-0 w-full h-full opacity-75 ${transparentCover ? 'object-contain' : 'object-cover'}`} alt="Fitness Hero" decoding="async" />}
            <div className="absolute inset-0" style={{ backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0.2) 0%, rgba(0,0,0,0.45) 100%), linear-gradient(0deg, ${activeTheme.bg} 0%, rgba(0,0,0,0.05) 60%)` }}></div>
            <div className="absolute top-10 left-1/4 w-[22rem] h-[22rem] rounded-full opacity-[0.2] blur-[130px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
            <div className="relative z-10 max-w-5xl flex flex-col items-center">
                {false && (
                    <div className="inline-flex items-center gap-2.5 px-5 py-2 rounded-full text-[11px] font-black tracking-[0.22em] mb-8 border backdrop-blur-xl"
                        style={{
                            backgroundColor: `${activeTheme.primary}1c`,
                            borderColor: `${activeTheme.primary}55`,
                            color: activeTheme.primary
                        }}
                    >
                        <Icons.Dumbbell className="w-4 h-4 shrink-0" /> {config.businessName}
                    </div>
                )}
                <h1 className={`text-4xl sm:text-7xl md:text-9xl font-black italic tracking-tighter mb-5 text-transparent bg-clip-text leading-[0.95] ${isLight ? 'bg-gradient-to-r from-black to-gray-600' : 'bg-gradient-to-r from-white via-white to-gray-400'}`}
                    style={{
                        textShadow: isLight ? '0 10px 40px rgba(0,0,0,0.15)' : '0 10px 50px rgba(0,0,0,0.4)'
                    }}
                >{config.slogan || ''}</h1>
                <div className="w-20 h-[3px] rounded-full mb-5" style={{ background: `linear-gradient(90deg, transparent, ${activeTheme.primary}, transparent)` }} />
                <p className="text-base sm:text-xl md:text-2xl font-black tracking-widest mb-10 md:mb-12" style={{ color: activeTheme.primary }}>{config.description}</p>
                {config.ctaText && (
                    <a href={config.ctaLink || '#'}
                        className="group inline-block px-10 sm:px-14 py-5 sm:py-6 font-black text-base sm:text-2xl tracking-widest skew-x-[-10deg] transition-all duration-300 hover:scale-105 rounded-none border relative overflow-hidden"
                        style={{
                            backgroundColor: activeTheme.primary,
                            color: getContrastInk(activeTheme.primary),
                            borderColor: `${activeTheme.primary}cc`
                        }}
                    >
                        <div className="skew-x-[10deg] flex items-center gap-3">
                            <Icons.Flame className="w-5 h-5 shrink-0" />
                            {config.ctaText}
                        </div>
                    </a>
                )}
            </div>
        </div>
        {config.coverImage && (
            <div className="max-w-5xl mx-auto px-4 sm:px-6 -mt-8 relative z-20 mb-4">
                <div className={`rounded-[20px] overflow-hidden border shadow-2xl cursor-pointer aspect-[16/9] flex items-center justify-center ${transparentCover ? (isLight ? 'bg-black/[0.04] p-4' : 'bg-white/[0.06] p-4') : ''}`} style={{ borderColor: `${activeTheme.primary}45` }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <img src={config.coverImage} className={`w-full h-full ${transparentCover ? 'object-contain' : 'object-cover'}`} alt="Gym Showcase" decoding="async" />
                </div>
            </div>
        )}
        {config.features?.length > 0 && (
            <div className="py-20 md:py-32 px-4 sm:px-6 max-w-7xl mx-auto relative z-10">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <div className="text-[11px] font-black uppercase tracking-[0.24em] mb-5 opacity-70">{wt('wb_trainingPrograms', 'Training Programs')}</div>
                    <h3 className="text-3xl sm:text-5xl md:text-6xl font-black italic tracking-tighter mb-5 text-center leading-[1.02]">{config.featuresTitle}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-7">
                    {config.features.map((feat, i) => (
                        <div key={i} className="relative h-80 sm:h-96 group overflow-hidden rounded-[24px] cursor-pointer border transition-all duration-500 hover:-translate-y-1 shadow-2xl"
                            style={{
                                backgroundColor: activeTheme.card,
                                borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'
                            }}
                            onClick={() => setZoomImage && setZoomImage(feat.image)}
                        >
                            {feat.image && <img src={feat.image} className={`absolute inset-0 w-full h-full opacity-75 group-hover:opacity-35 transition-opacity duration-600 ${isTransparentAsset(feat.image) ? 'object-contain p-4' : 'object-cover'}`} alt={feat.title} loading="lazy" decoding="async" />}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent z-0"></div>
                            <div className="absolute top-4 left-4 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded text-[10px] font-black uppercase tracking-[0.2em]"
                                style={{ backgroundColor: activeTheme.primary, color: getContrastInk(activeTheme.primary) }}>
                                <span>{String(i+1).padStart(2,'0')}</span>
                            </div>
                            <div className="absolute inset-0 p-6 sm:p-8 flex flex-col justify-end z-10 transform group-hover:translate-y-0 translate-y-10 transition-transform duration-600">
                                <div className="w-12 h-[3px] rounded-full mb-4" style={{ backgroundColor: activeTheme.primary }} />
                                <h4 className="text-2xl sm:text-4xl font-black italic mb-2.5 tracking-tight" style={{ color: activeTheme.primary, textShadow: '0 4px 20px rgba(0,0,0,0.5)' }}>{feat.title}</h4>
                                <p className="text-xs sm:text-sm font-medium tracking-wide opacity-0 group-hover:opacity-100 transition-opacity duration-500 delay-100 leading-relaxed text-white/90">{feat.desc}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 14. PORTFOLIO TEMPLATE
// ==========================================
export const PortfolioTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const textColor = isLight ? '#0a0a0a' : (activeTheme.text || '#ffffff');
    return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 md:px-8 pt-28 pb-16 md:pt-36 md:pb-28 relative overflow-hidden" style={{ color: textColor }}>
        {/* Background orbs */}
        <div className="absolute -top-10 -left-10 w-[26rem] h-[26rem] rounded-full opacity-[0.14] blur-[130px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
        <div className="absolute bottom-0 right-0 w-[24rem] h-[24rem] rounded-full opacity-[0.1] blur-[120px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />

        <div className="flex flex-col mb-16 md:mb-32 relative z-10">
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full text-[11px] font-black tracking-[0.2em] mb-8 border backdrop-blur-xl w-max"
                style={{
                    backgroundColor: `${activeTheme.primary}0e`,
                    borderColor: `${activeTheme.primary}3a`,
                    color: activeTheme.primary
                }}
            >
                <Icons.User className="w-3.5 h-3.5 shrink-0" />
                {config.businessName || 'Portfolio'}
            </div>
            <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tight mb-7 md:mb-9 max-w-4xl leading-[1.03]" style={{ color: textColor }}>{config.slogan || ''}</h1>
            <div className="w-16 h-1 rounded-full mb-7 md:mb-9" style={{ backgroundColor: activeTheme.primary }} />
            <p className="text-lg sm:text-2xl font-light opacity-75 max-w-2xl mb-9 md:mb-11 leading-relaxed">{config.description}</p>
            <div className="flex flex-wrap items-center gap-4 sm:gap-5">
                {config.coverImage && (
                    <div className="relative">
                        <div className="absolute inset-0 rounded-full blur-xl opacity-60 pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
                        <img src={config.coverImage}
                            className="relative w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-full object-cover shadow-2xl border-2 cursor-pointer transition-transform duration-500 hover:scale-105"
                            onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                            alt="Profile"
                            style={{ borderColor: isLight ? '#fff' : 'rgba(255,255,255,0.28)' }}
                            decoding="async"
                        />
                    </div>
                )}
                {config.ctaText && (
                    <a href={config.ctaLink || '#'}
                        className="group px-8 py-4 sm:px-10 sm:py-4 rounded-full text-[11px] sm:text-xs font-black uppercase tracking-[0.18em] transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-2.5 border backdrop-blur-xl"
                        style={{
                            backgroundColor: activeTheme.primary,
                            color: getContrastInk(activeTheme.primary),
                            borderColor: `${activeTheme.primary}c0`
                        }}
                    >
                        <span>{config.ctaText}</span>
                        <Icons.ArrowUpRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </a>
                )}
            </div>
            {config.coverImage && (
                <div className="mt-10 rounded-[28px] overflow-hidden border shadow-2xl cursor-pointer aspect-[16/9]"
                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.12)' }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <img src={config.coverImage} className="w-full h-full object-cover" alt="Featured Cover" decoding="async" />
                </div>
            )}
        </div>
        {config.features?.length > 0 && (
            <div className="relative z-10">
                <div className="flex items-end justify-between mb-12 md:mb-16 pb-5 border-b" style={{ borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)' }}>
                    <div className="flex flex-col gap-2">
                        <div className="text-[11px] font-black uppercase tracking-[0.24em] opacity-60">{wt('wb_selectedWork', 'Selected Work')}</div>
                        <h3 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight leading-none" style={{ color: textColor }}>{config.featuresTitle}</h3>
                    </div>
                    <span className="hidden sm:block text-[11px] font-black uppercase tracking-[0.2em] opacity-60">{String(config.features.length).padStart(2,'0')} / ∞</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-7 md:gap-10">
                    {config.features.map((feat, i) => (
                        <div key={i} className="group cursor-pointer relative flex flex-col" onClick={() => setZoomImage && setZoomImage(feat.image)}>
                            {feat.image && (
                                <div className="overflow-hidden rounded-[26px] mb-5 border shadow-2xl bg-gray-100 dark:bg-gray-800 aspect-[4/3] relative"
                                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}
                                >
                                    <div className="absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-[0.18em] backdrop-blur-xl border"
                                        style={{
                                            backgroundColor: 'rgba(0,0,0,0.45)',
                                            borderColor: 'rgba(255,255,255,0.14)',
                                            color: '#fff'
                                        }}
                                    >
                                        <span>№</span>
                                        <span>{String(i+1).padStart(2,'0')}</span>
                                    </div>
                                    <img src={feat.image} className="w-full h-full object-cover transition-transform duration-[1000ms]" alt={feat.title} loading="lazy" decoding="async" />
                                </div>
                            )}
                            <div className="flex items-start justify-between gap-4">
                                <div className="flex-1">
                                    <h4 className="text-xl sm:text-2xl md:text-3xl font-black mb-2 group-hover:underline decoration-2 underline-offset-[6px] tracking-tight leading-tight"
                                        style={{
                                            textDecorationColor: activeTheme.primary,
                                            textUnderlineOffset: '6px'
                                        }}
                                    >{feat.title}</h4>
                                    <p className="opacity-75 text-sm sm:text-base leading-relaxed max-w-xl">{feat.desc}</p>
                                </div>
                                <span className="shrink-0 mt-1 w-10 h-10 rounded-full border flex items-center justify-center transition-all duration-300 group-hover:-translate-y-0.5 group-hover:scale-110 backdrop-blur-xl"
                                    style={{
                                        backgroundColor: `${activeTheme.primary}14`,
                                        borderColor: `${activeTheme.primary}45`,
                                        color: activeTheme.primary
                                    }}
                                >
                                    <Icons.ArrowUpRight className="w-4 h-4" />
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 15. REAL ESTATE TEMPLATE
// ==========================================
export const RealEstateTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const soft = isLight ? '#0f172a' : '#ffffff';
    return (
    <div className="w-full rounded-[32px] overflow-hidden my-2 md:my-5 relative shadow-2xl" style={{ backgroundColor: activeTheme.bg, color: isLight ? '#0f172a' : (activeTheme.text || '#fff') }}>
        <div className="relative min-h-[60vh] sm:min-h-[78vh] flex items-center justify-center overflow-hidden">
            <div className="absolute -top-20 -left-20 w-[30rem] h-[30rem] rounded-full opacity-[0.22] blur-[140px] pointer-events-none z-20" style={{ backgroundColor: activeTheme.primary }} />
            {config.coverImage && (
                <img src={config.coverImage}
                    className="absolute inset-0 w-full h-full object-cover brightness-75"
                    alt="Property Hero"
                    decoding="async"
                />
            )}
            <div className="absolute inset-0 z-10 pointer-events-none" style={{
                backgroundImage: `
                    linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0.55) 100%),
                    radial-gradient(circle at 10% 20%, ${activeTheme.primary}22 0%, transparent 55%),
                    radial-gradient(circle at 80% 80%, ${activeTheme.primary}1a 0%, transparent 55%)
                `
            }} />
            <div className="relative z-10 text-center px-4 sm:px-6 max-w-5xl py-16 flex flex-col items-center">
                {false && (
                    <div className="inline-flex items-center gap-2.5 px-4.5 py-2 rounded-full text-[11px] font-black tracking-[0.2em] mb-8 border backdrop-blur-xl"
                        style={{
                            backgroundColor: `${activeTheme.primary}1c`,
                            borderColor: `${activeTheme.primary}55`,
                            color: activeTheme.primary
                        }}
                    >
                        <Icons.Home className="w-3.5 h-3.5 shrink-0" />
                        {config.businessName}
                    </div>
                )}
                <h1 className="text-4xl sm:text-6xl md:text-8xl font-black mb-7 leading-[1.04] tracking-tight drop-shadow-lg text-white" style={{ fontFamily: getTemplateFont(config, '"Playfair Display", Georgia, serif') }}>{config.slogan || ''}</h1>
                <div className="w-16 h-1 rounded-full mb-7" style={{ backgroundColor: activeTheme.primary }} />
                <p className="text-base sm:text-xl md:text-2xl text-white/92 mb-10 md:mb-12 font-light leading-relaxed max-w-3xl drop-shadow">{config.description}</p>
                {config.ctaText && (
                    <a href={config.ctaLink || '#'}
                        className="group inline-flex px-9 sm:px-11 py-4 sm:py-5 font-black uppercase tracking-[0.16em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5 rounded-[18px] items-center gap-3 border backdrop-blur-xl"
                        style={{
                            backgroundColor: activeTheme.primary,
                            color: getContrastInk(activeTheme.primary),
                            borderColor: `${activeTheme.primary}cc`
                        }}
                    >
                        <Icons.MapPin className="w-4 h-4 shrink-0" />
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
                    </a>
                )}
            </div>
        </div>
        {config.features?.length > 0 && (
            <div className="py-20 md:py-32 px-4 sm:px-6 md:px-12 max-w-7xl mx-auto relative">
                <div className="absolute top-20 right-1/4 w-[22rem] h-[22rem] rounded-full opacity-[0.1] blur-[130px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
                <div className="text-center mb-14 md:mb-20 relative z-10">
                    <div className="text-[11px] font-black uppercase tracking-[0.24em] mb-4 opacity-70">Featured Listings</div>
                    <h3 className="text-2xl sm:text-4xl md:text-6xl font-black mb-5 tracking-tight leading-[1.04]" style={{ color: isLight ? '#0f172a' : undefined, fontFamily: getTemplateFont(config, '"Playfair Display", Georgia, serif') }}>{config.featuresTitle}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: isLight ? '#0f172a' : activeTheme.primary }}></div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8 relative z-10">
                    {config.features.map((feat, i) => (
                        <div key={i} className="rounded-[28px] overflow-hidden shadow-xl group transition-all duration-500 hover:shadow-2xl hover:-translate-y-1 border backdrop-blur-xl relative"
                            style={{
                                backgroundColor: activeTheme.card,
                                borderColor: isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.1)'
                            }}
                        >
                            <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full opacity-[0.16] blur-3xl pointer-events-none group-hover:opacity-[0.3] transition-opacity duration-500" style={{ backgroundColor: activeTheme.primary }} />
                            {feat.image && (
                                <div className="relative h-56 sm:h-64 md:h-72 overflow-hidden cursor-pointer" onClick={() => setZoomImage && setZoomImage(feat.image)}>
                                    <div className="absolute top-4 right-4 z-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] rounded-full shadow-xl"
                                        style={{ backgroundColor: activeTheme.primary, color: getContrastInk(activeTheme.primary) }}
                                    >
                                        <Icons.Star className="w-3 h-3" />
                                        Featured
                                    </div>
                                    <div className="absolute top-4 left-4 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] rounded-full backdrop-blur-xl border shadow-xl"
                                        style={{
                                            backgroundColor: 'rgba(0,0,0,0.5)',
                                            borderColor: 'rgba(255,255,255,0.12)',
                                            color: '#fff'
                                        }}
                                    >№ {String(i+1).padStart(2,'0')}</div>
                                    <img src={feat.image} className="w-full h-full object-cover transition-transform duration-[1000ms]" alt={feat.title} loading="lazy" decoding="async" />
                                </div>
                            )}
                            <div className="p-6 md:p-7 relative z-10">
                                <div className="w-10 h-[2px] rounded-full mb-4" style={{ backgroundColor: activeTheme.primary }} />
                                <h4 className="text-xl md:text-2xl font-black mb-3 tracking-tight leading-tight" style={{ color: isLight ? '#0f172a' : undefined }}>{feat.title}</h4>
                                <p className="text-sm md:text-[15px] leading-relaxed mb-5 line-clamp-3" style={{ color: isLight ? '#475569' : undefined, opacity: isLight ? 1 : 0.75 }}>{feat.desc}</p>
                                <a
                                    href={feat.link ? (feat.link.startsWith('http') ? feat.link : `https://${feat.link}`) : '#contact'}
                                    target={feat.link ? '_blank' : '_self'}
                                    rel="noopener noreferrer"
                                    className="group/cta inline-flex items-center gap-2 text-sm font-black uppercase tracking-[0.16em] transition-colors"
                                    style={{ color: activeTheme.primary }}
                                >
                                    {feat.linkText || 'View Details'}
                                    <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover/cta:translate-x-1" />
                                </a>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 16. GAMING TEMPLATE
// ==========================================
export const GamingTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const textColor = isLight ? '#0a0a0a' : (activeTheme.text || '#ffffff');
    const transparentCover = isTransparentAsset(config.coverImage);
    return (
    <div className="w-full font-sans overflow-hidden relative" style={{ backgroundColor: activeTheme.bg, color: textColor }}>
        <div className="relative min-h-[72vh] md:min-h-[100dvh] flex items-center justify-center py-20 overflow-hidden">
            {config.coverImage && (
                <>
                    <img src={config.coverImage} className={`absolute inset-0 w-full h-full opacity-75 ${transparentCover ? 'object-contain' : 'object-cover'}`} alt="Game Hero" decoding="async" />
                    <div className="absolute inset-0" style={{ backgroundImage: `linear-gradient(180deg, ${activeTheme.bg}88 0%, ${activeTheme.bg}45 45%, transparent 70%, ${activeTheme.bg} 100%)` }}></div>
                </>
            )}
            <div className="absolute inset-0 z-0 pointer-events-none opacity-80" style={{
                backgroundImage: `
                    repeating-linear-gradient(0deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 1px, transparent 1px, transparent 5px),
                    repeating-linear-gradient(90deg, ${activeTheme.primary}08 0px, ${activeTheme.primary}08 1px, transparent 1px, transparent 5px)
                `
            }} />
            <div className="absolute top-10 left-1/4 w-[26rem] h-[26rem] rounded-full opacity-[0.18] blur-[140px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
            <div className="absolute bottom-10 right-1/4 w-[22rem] h-[22rem] rounded-full opacity-[0.14] blur-[130px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
            <div className="absolute inset-x-0 top-0 h-1 z-10" style={{
                background: `linear-gradient(90deg, transparent 0%, ${activeTheme.primary} 50%, transparent 100%)`
            }} />

            <div className="relative z-10 text-center px-4 sm:px-6 flex flex-col items-center max-w-5xl">
                {false && (
                    <div className="mb-8 px-5 py-2 border-[1.5px] text-[11px] font-black tracking-[0.28em] backdrop-blur-xl rounded-full flex items-center gap-2.5"
                        style={{
                            borderColor: `${activeTheme.primary}80`,
                            backgroundColor: `${activeTheme.primary}15`,
                            color: activeTheme.primary
                        }}
                    >
                        <Icons.Gamepad2 className="w-4 h-4 shrink-0" />
                        {config.businessName}
                    </div>
                )}
                <h1 className="text-4xl sm:text-7xl md:text-9xl font-black italic tracking-tighter mb-7 leading-[0.95]"
                    style={{
                        color: textColor,
                        textShadow: `0 0 24px ${activeTheme.primary}66, 0 4px 40px rgba(0,0,0,0.35)`
                    }}
                >{config.slogan || ''}</h1>
                <div className="w-16 h-[3px] rounded-full mb-7" style={{ background: `linear-gradient(90deg, transparent, ${activeTheme.primary}, transparent)` }} />
                <p className="text-base sm:text-xl md:text-2xl max-w-2xl mb-10 md:mb-12 opacity-80 leading-relaxed">{config.description}</p>
                {config.ctaText && (
                    <a href={config.ctaLink || '#'}
                        className="group relative px-11 sm:px-14 py-5 font-black uppercase tracking-[0.18em] overflow-hidden rounded-[16px] transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-3 border backdrop-blur-xl"
                        style={{
                            backgroundColor: activeTheme.primary,
                            color: getContrastInk(activeTheme.primary),
                            borderColor: `${activeTheme.primary}d0`,
                            clipPath: 'polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)'
                        }}
                    >
                        <Icons.Play className="w-5 h-5 fill-current shrink-0" />
                        <span className="relative z-10 tracking-[0.2em]">{config.ctaText}</span>
                    </a>
                )}
            </div>
        </div>
        {config.coverImage && (
            <div className="max-w-5xl mx-auto px-4 sm:px-6 -mt-8 relative z-20 mb-4">
                <div className={`rounded-[24px] overflow-hidden border shadow-2xl cursor-pointer aspect-[16/9] flex items-center justify-center ${transparentCover ? (isLight ? 'bg-black/[0.04] p-4' : 'bg-white/[0.06] p-4') : ''}`} style={{ borderColor: `${activeTheme.primary}55` }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <img src={config.coverImage} className={`w-full h-full ${transparentCover ? 'object-contain' : 'object-cover'}`} alt="Arena Showcase" decoding="async" />
                </div>
            </div>
        )}
        {config.features?.length > 0 && (
            <div className="py-20 md:py-32 px-4 sm:px-6 max-w-7xl mx-auto relative">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full max-w-2xl max-h-2xl opacity-20 blur-[120px] rounded-full pointer-events-none" style={{ backgroundColor: activeTheme.primary }}></div>
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20 relative z-10">
                    <div className="text-[11px] font-black uppercase tracking-[0.24em] mb-5 opacity-70">{wt('wb_latestDrops', 'Latest Drops')}</div>
                    <h3 className="text-3xl sm:text-5xl md:text-6xl font-black uppercase italic tracking-tighter mb-5 text-center leading-[1.03]">{config.featuresTitle}</h3>
                    <div className="w-14 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 md:gap-8 relative z-10">
                    {config.features.map((feat, i) => (
                        <div key={i} className="border-[1.5px] p-5 md:p-7 rounded-[26px] backdrop-blur-2xl transition-all duration-500 hover:-translate-y-1 group relative overflow-hidden"
                            style={{
                                backgroundColor: activeTheme.card,
                                borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.12)'
                            }}
                        >
                            <div className="absolute -top-12 -right-12 w-36 h-36 rounded-full opacity-[0.16] blur-3xl pointer-events-none group-hover:opacity-[0.35] transition-opacity duration-500" style={{ backgroundColor: activeTheme.primary }} />
                            <div className="absolute top-4 right-4 text-[11px] font-black uppercase tracking-[0.24em] opacity-60" style={{ color: activeTheme.primary }}>Lv.{String(i+1).padStart(2,'0')}</div>
                            {feat.image && (
                                <div className="relative w-full overflow-hidden rounded-[18px] border shadow-2xl group/img cursor-pointer mb-6"
                                    onClick={() => setZoomImage && setZoomImage(feat.image)}
                                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}
                                >
                                    <img src={feat.image} className="w-full h-48 sm:h-56 md:h-64 object-cover transition-transform duration-[900ms]" alt={feat.title} loading="lazy" decoding="async" />
                                </div>
                            )}
                            <div className="w-10 h-[2px] rounded-full mb-4 relative z-10" style={{ backgroundColor: activeTheme.primary }} />
                            <h4 className="text-xl sm:text-2xl md:text-3xl font-black uppercase tracking-[0.06em] mb-3 relative z-10 leading-tight" style={{ color: activeTheme.primary }}>{feat.title}</h4>
                            <p className="leading-relaxed text-sm md:text-base opacity-75 relative z-10">{feat.desc}</p>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// MAFIA / GTA THEME (Gangster Los Santos Style)
// ==========================================
export const MafiaTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const textColor = isLight ? '#0a0a0a' : (activeTheme.text || '#ffffff');
    return (
    <div className="w-full font-sans overflow-hidden relative" style={{ backgroundColor: activeTheme.bg, color: textColor }}>
        <div className="relative min-h-[78vh] md:min-h-[100dvh] flex items-center justify-center py-24 px-4 sm:px-6 overflow-hidden">
            {config.coverImage && (
                <>
                    <img src={config.coverImage} className={`absolute inset-0 w-full h-full opacity-75 ${isTransparentAsset(config.coverImage) ? 'object-contain' : 'object-cover'}`} alt="" decoding="async" />
                    <div className="absolute inset-0" style={{ backgroundImage: `linear-gradient(180deg, ${activeTheme.bg}99 0%, ${activeTheme.bg}55 50%, ${activeTheme.bg} 100%)` }}></div>
                </>
            )}
            <div className="absolute inset-0 pointer-events-none" style={{ background: `radial-gradient(ellipse at top, ${activeTheme.primary}2a 0%, transparent 60%)` }} />
            <div className="absolute inset-x-0 top-0 h-1 z-10" style={{ background: `linear-gradient(to right, ${activeTheme.primary}88, ${activeTheme.primary}, ${activeTheme.primary}88)` }} />
            <div className="absolute inset-0 z-0 pointer-events-none opacity-70" style={{
                backgroundImage: `
                    repeating-linear-gradient(90deg, rgba(255,255,255,0.02) 0px, rgba(255,255,255,0.02) 1px, transparent 1px, transparent 80px),
                    repeating-linear-gradient(0deg, rgba(255,255,255,0.02) 0px, rgba(255,255,255,0.02) 1px, transparent 1px, transparent 80px)
                `
            }} />
            <div className="absolute top-10 left-1/4 w-[28rem] h-[28rem] rounded-full opacity-[0.2] blur-[140px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
            <div className="absolute bottom-10 right-1/4 w-[24rem] h-[24rem] rounded-full opacity-[0.14] blur-[130px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />

            <div className="relative z-10 flex flex-col items-center text-center max-w-5xl">
                {false && (
                    <div className="mb-10 px-6 py-2 rounded-full backdrop-blur-xl text-[11px] sm:text-xs font-black tracking-[0.32em] border flex items-center gap-2.5"
                        style={{
                            borderColor: `${activeTheme.primary}70`,
                            backgroundColor: `${activeTheme.primary}18`,
                            color: activeTheme.primary
                        }}
                    >
                        <Icons.Shield className="w-4 h-4 shrink-0" />
                        {config.businessName}
                    </div>
                )}

                <h1 className="text-5xl sm:text-7xl md:text-[128px] font-black leading-[0.9] tracking-tighter mb-7 break-words hyphens-auto max-w-6xl"
                    style={{
                        fontFamily: getTemplateFont(config, "'Syne', 'Impact', 'Oswald', sans-serif"),
                        textShadow: `6px 6px 0 rgba(0,0,0,0.7), 0 0 50px ${activeTheme.primary}66`,
                        color: textColor
                    }}>
                    {config.slogan || ''}
                </h1>
                <div className="w-20 h-[3px] rounded-full mb-8" style={{ background: `linear-gradient(90deg, transparent, ${activeTheme.primary}, transparent)` }} />

                <p className="text-base sm:text-lg md:text-2xl max-w-3xl mb-11 leading-relaxed tracking-wide opacity-80">
                    {config.description}
                </p>

                {config.ctaText && (
                    <div className="flex flex-col sm:flex-row items-center gap-4">
                        <a href={config.ctaLink || '#'}
                           className="group relative px-10 sm:px-12 py-5 rounded-none border-[1.5px] font-black uppercase text-sm tracking-[0.22em] overflow-hidden transition-all duration-300 hover:-translate-y-0.5"
                           style={{
                               borderColor: activeTheme.primary,
                               backgroundColor: activeTheme.primary,
                               color: getContrastInk(activeTheme.primary),
                               clipPath: 'polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%)'
                           }}
                        >
                            <span className="relative z-10 flex items-center gap-2.5 tracking-[0.24em]">
                                <Icons.Key className="w-4 h-4 shrink-0" />
                                {config.ctaText}
                            </span>
                            <div className="absolute inset-0 bg-black opacity-0 group-hover:opacity-20 transition-opacity duration-300" />
                        </a>
                    </div>
                )}
            </div>
        </div>

        {config.coverImage && (
            <div className="max-w-5xl mx-auto px-4 sm:px-6 -mt-8 relative z-20 mb-4">
                <div className="overflow-hidden border shadow-2xl cursor-pointer aspect-[16/9]"
                    style={{
                        borderColor: `${activeTheme.primary}60`,
                        clipPath: 'polygon(18px 0, 100% 0, 100% calc(100% - 18px), calc(100% - 18px) 100%, 0 100%, 0 18px)'
                    }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <img src={config.coverImage} className="w-full h-full object-cover" alt="Syndicate Cover" decoding="async" />
                </div>
            </div>
        )}

        {config.features?.length > 0 && (
            <div className="py-20 md:py-32 px-4 sm:px-6 max-w-7xl mx-auto relative">
                <div className="flex items-center gap-4 mb-10 md:mb-14 pb-5 border-b" style={{ borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)' }}>
                    <div className="h-[2px] w-16 sm:w-28 rounded-full" style={{ backgroundColor: activeTheme.primary }} />
                    <div className="flex flex-col gap-1.5 flex-1">
                        <span className="text-[11px] font-black uppercase tracking-[0.36em] opacity-60">Operations</span>
                        <h3 className="text-lg sm:text-3xl md:text-4xl font-black tracking-tight leading-none" style={{ fontFamily: getTemplateFont(config, "'Syne', 'Impact', sans-serif") }}>
                            {config.featuresTitle}
                        </h3>
                    </div>
                    <span className="hidden sm:block text-[11px] font-black uppercase tracking-[0.22em] opacity-60">{String(config.features.length).padStart(2,'0')} Cases</span>
                    <div className="h-[2px] w-16 sm:w-28 rounded-full opacity-40" style={{ backgroundColor: isLight ? '#000' : '#fff' }} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-7">
                    {config.features.map((feat, i) => (
                        <div key={i}
                             className="relative group border-[1.5px] p-6 sm:p-7 overflow-hidden transition-all duration-500 hover:-translate-y-1 backdrop-blur-xl"
                             style={{
                                 backgroundColor: activeTheme.card,
                                 borderColor: isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)',
                                 clipPath: i % 2 === 0
                                    ? 'polygon(18px 0, 100% 0, 100% calc(100% - 18px), calc(100% - 18px) 100%, 0 100%, 0 18px)'
                                    : 'polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 18px 100%, 0 calc(100% - 18px))',
                                 boxShadow: '0 18px 50px -30px rgba(0,0,0,0.6)'
                             }}
                        >
                            <div className="absolute top-4 right-5 text-6xl md:text-7xl font-black select-none opacity-[0.06]"
                                 style={{ fontFamily: getTemplateFont(config, "'Syne', sans-serif") }}>
                                {String(i + 1).padStart(2, '0')}
                            </div>
                            <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full opacity-[0.15] blur-3xl pointer-events-none group-hover:opacity-[0.3] transition-opacity duration-500" style={{ backgroundColor: activeTheme.primary }} />
                            {feat.image && (
                                <div className="relative overflow-hidden rounded-[18px] mb-6 border cursor-pointer shadow-xl group/img"
                                    onClick={() => setZoomImage && setZoomImage(feat.image)}
                                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.12)' }}
                                >
                                    <img src={feat.image}
                                         className="w-full h-48 sm:h-56 md:h-60 object-cover transition-all duration-500"
                                         style={{ filter: 'saturate(0.75) contrast(1.04)' }}
                                         onClick={() => setZoomImage && setZoomImage(feat.image)}
                                         alt={feat.title}
                                         loading="lazy" decoding="async"
                                    />
                                </div>
                            )}
                            <div className="mb-4 w-11 h-[2.5px] rounded-full relative z-10" style={{ backgroundColor: activeTheme.primary }} />
                            <h4 className="text-xl sm:text-2xl md:text-3xl font-black uppercase tracking-[0.08em] mb-3 relative z-10 leading-tight"
                                style={{ fontFamily: getTemplateFont(config, "'Syne', 'Impact', sans-serif") }}>
                                {feat.title}
                            </h4>
                            <p className="leading-relaxed text-sm sm:text-[15px] opacity-75 relative z-10">
                                {feat.desc}
                            </p>
                        </div>
                    ))}
                </div>
            </div>
        )}

        <div className="w-full h-1" style={{ background: `linear-gradient(to right, transparent, ${activeTheme.primary}88, transparent)` }} />
    </div>
    );
};

// ==========================================
// 18. GOTHAM NOIR TEMPLATE (Dark Cathedral & Searchlight)
// ==========================================
export const GothamTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const textColor = isLight ? '#0a0a0a' : (activeTheme.text || '#f8fafc');
    const ctaInk = getContrastInk(activeTheme.primary);
    const displayFont = getTemplateFont(config, "'Syne', 'Oswald', sans-serif");
    return (
    <div className="w-full relative overflow-hidden" style={{ backgroundColor: activeTheme.bg, color: textColor }}>
        {/* Architectural Vertical Pillars & Searchlight Beam */}
        <div className="relative min-h-[78vh] md:min-h-[92vh] flex items-center justify-center pt-28 pb-20 px-4 sm:px-8 overflow-hidden">
            {config.coverImage && (
                <>
                    <img src={config.coverImage} className={`absolute inset-0 w-full h-full opacity-75 ${isTransparentAsset(config.coverImage) ? 'object-contain' : 'object-cover'}`} alt="" decoding="async" />
                    <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${activeTheme.bg}99 0%, ${activeTheme.bg}50 45%, ${activeTheme.bg} 100%)` }} />
                </>
            )}
            <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[560px] rounded-full opacity-20 blur-[140px] pointer-events-none" style={{ backgroundColor: activeTheme.primary }} />
            <div className="absolute inset-0 pointer-events-none opacity-40" style={{
                backgroundImage: `repeating-linear-gradient(90deg, transparent 0px, transparent 118px, ${activeTheme.primary}12 118px, ${activeTheme.primary}12 120px)`
            }} />

            <div className="relative z-10 max-w-5xl w-full flex flex-col items-center text-center">
                <div className="inline-flex items-center gap-3 px-4 py-1.5 border mb-8 text-[10px] sm:text-[11px] font-black tracking-[0.34em]"
                    style={{ borderColor: `${activeTheme.primary}60`, backgroundColor: `${activeTheme.primary}12`, color: activeTheme.primary }}>
                    <Icons.Moon className="w-3.5 h-3.5" />
                    <span>{config.businessName || 'GOTHAM ARCHIVE'}</span>
                </div>

                <h1 className="text-5xl sm:text-7xl md:text-[116px] font-black leading-[0.92] tracking-[0.04em] mb-7 break-words w-full"
                    style={{ fontFamily: displayFont, textShadow: `0 12px 45px rgba(0,0,0,0.85)` }}>
                    {config.slogan || ''}
                </h1>

                <div className="flex items-center justify-center gap-3 mb-7 w-full max-w-xs">
                    <span className="flex-1 h-[1px]" style={{ background: `linear-gradient(90deg, transparent, ${activeTheme.primary})` }} />
                    <span className="w-2 h-2 rotate-45" style={{ backgroundColor: activeTheme.primary }} />
                    <span className="flex-1 h-[1px]" style={{ background: `linear-gradient(90deg, ${activeTheme.primary}, transparent)` }} />
                </div>

                <p className="text-base sm:text-xl max-w-2xl leading-relaxed opacity-80 mb-10 break-words">
                    {config.description}
                </p>

                {config.ctaText && (
                    <a href={config.ctaLink || '#'}
                        className="group px-10 py-4.5 font-black uppercase tracking-[0.22em] text-xs sm:text-sm transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-3 border"
                        style={{
                            backgroundColor: activeTheme.primary,
                            color: ctaInk,
                            borderColor: activeTheme.primary
                        }}
                    >
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
                    </a>
                )}
            </div>
        </div>

        {config.coverImage && (
            <div className="max-w-5xl mx-auto px-4 sm:px-8 -mt-6 mb-10 relative z-20">
                <div className="overflow-hidden border shadow-2xl cursor-pointer aspect-[16/9]"
                    style={{ borderColor: `${activeTheme.primary}50` }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <img src={config.coverImage} className="w-full h-full object-cover" alt="Gotham Cover" decoding="async" />
                </div>
            </div>
        )}

        {config.features?.length > 0 && (
            <div id="services" className="max-w-7xl mx-auto px-4 sm:px-8 py-16 md:py-24 border-t" style={{ borderColor: `${activeTheme.primary}22` }}>
                <div className="flex items-end justify-between gap-4 mb-12 pb-4 border-b" style={{ borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)' }}>
                    <div>
                        <div className="text-[10px] font-black uppercase tracking-[0.34em] mb-2" style={{ color: activeTheme.primary }}>NOIR DOSSIER</div>
                        <h3 className="text-3xl sm:text-5xl font-black uppercase tracking-wide" style={{ fontFamily: displayFont }}>{config.featuresTitle || 'Key Chapters'}</h3>
                    </div>
                    <span className="text-xs font-mono opacity-50">{String(config.features.length).padStart(2, '0')} FILES</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {config.features.map((feat, i) => (
                        <div key={i} className="group border p-6 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1 relative overflow-hidden"
                            style={{ backgroundColor: activeTheme.card, borderColor: `${activeTheme.primary}30` }}>
                            <div className="absolute top-0 left-0 right-0 h-[2px]" style={{ backgroundColor: activeTheme.primary }} />
                            <div>
                                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.24em] mb-4 opacity-60">
                                    <span>FILE #{String(i + 1).padStart(2, '0')}</span>
                                    {feat.badge && <span style={{ color: activeTheme.primary }}>{feat.badge}</span>}
                                </div>
                                {feat.image && (
                                    <div className="mb-5 overflow-hidden border cursor-pointer aspect-[16/10]" style={{ borderColor: `${activeTheme.primary}22` }}
                                        onClick={() => setZoomImage && setZoomImage(feat.image)}>
                                        <img src={feat.image} alt={feat.title} className="w-full h-full object-cover grayscale-[35%] group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700" loading="lazy" />
                                    </div>
                                )}
                                <h4 className="text-2xl font-black uppercase tracking-wider mb-2.5" style={{ fontFamily: displayFont, color: activeTheme.primary }}>{feat.title}</h4>
                                <p className="text-sm opacity-75 leading-relaxed">{feat.desc}</p>
                            </div>
                            {feat.link && (
                                <a href={feat.link.startsWith('http') ? feat.link : `https://${feat.link}`} target="_blank" rel="noopener noreferrer"
                                    className="mt-5 inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em]" style={{ color: activeTheme.primary }}>
                                    <span>{feat.linkText || 'Inspect'}</span>
                                    <Icons.ArrowUpRight className="w-3.5 h-3.5" />
                                </a>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 19. STREETWEAR / DRIP LOOKBOOK TEMPLATE
// ==========================================
export const StreetwearTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const displayFont = getTemplateFont(config, "'Oswald', 'Syne', sans-serif");
    const transparentCover = isTransparentAsset(config.coverImage);
    return (
    <div className="w-full relative overflow-hidden pt-4 md:pt-6">
        {/* Drop Ticker Strip */}
        <div className="w-full py-2.5 px-4 border-y flex items-center justify-center gap-6 overflow-hidden text-[11px] font-black tracking-[0.28em]"
            style={{ backgroundColor: activeTheme.primary, color: ctaInk, borderColor: activeTheme.primary }}>
            <span>NEW SEASON DROP</span>
            <span>✦</span>
            <span>{config.businessName || 'LIMITED EDITION'}</span>
            <span className="hidden sm:inline">✦</span>
            <span className="hidden sm:inline">WORLDWIDE SHIPPING</span>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 md:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 flex flex-col items-start text-left">
                <span className="text-[11px] font-black uppercase tracking-[0.3em] mb-4 px-3 py-1 rounded border"
                    style={{ borderColor: `${activeTheme.primary}50`, color: activeTheme.primary }}>
                    ARCHIVE // COLLECTION
                </span>
                <h1 className="text-5xl sm:text-7xl md:text-[102px] font-black leading-[0.9] tracking-tight mb-6 break-words w-full"
                    style={{ fontFamily: displayFont }}>
                    {config.slogan || ''}
                </h1>
                <p className="text-base sm:text-lg opacity-80 max-w-xl leading-relaxed mb-8">{config.description}</p>
                {config.ctaText && (
                    <a href={config.ctaLink || '#shop'}
                        className="px-9 py-4 font-black uppercase tracking-[0.2em] text-xs sm:text-sm inline-flex items-center gap-3 transition-transform hover:-translate-y-0.5"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <span>{config.ctaText}</span>
                        <Icons.ArrowUpRight className="w-4 h-4" />
                    </a>
                )}
            </div>
            {config.coverImage && (
                <div className="lg:col-span-5 relative cursor-pointer group" onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <div className={`aspect-[4/5] w-full overflow-hidden border-2 relative shadow-2xl flex items-center justify-center ${transparentCover ? (isLight ? 'bg-black/[0.04] p-5' : 'bg-white/[0.06] p-5') : ''}`} style={{ borderColor: activeTheme.primary }}>
                        <img src={config.coverImage} alt="Lookbook" className={`w-full h-full group-hover:scale-105 transition-transform duration-700 ${transparentCover ? 'object-contain' : 'object-cover'}`} />
                        <div className="absolute bottom-3 left-3 px-3 py-1 text-[10px] font-black uppercase tracking-widest"
                            style={{ backgroundColor: activeTheme.bg, color: activeTheme.primary }}>
                            LOOK 01
                        </div>
                    </div>
                </div>
            )}
        </div>

        {config.features?.length > 0 && (
            <div id="services" className="max-w-7xl mx-auto px-4 sm:px-8 py-14 border-t" style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
                <h3 className="text-3xl sm:text-5xl font-black uppercase tracking-tight mb-10" style={{ fontFamily: displayFont }}>{config.featuresTitle || 'Lookbook Highlights'}</h3>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 20. BARBERSHOP / GENTLEMAN'S CLUB TEMPLATE
// ==========================================
export const BarberTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const serifFont = getTemplateFont(config, "'Playfair Display', Georgia, serif");
    return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 pt-28 pb-16 relative">
        <div className="border-2 p-6 sm:p-12 md:p-16 text-center relative" style={{ borderColor: `${activeTheme.primary}65`, backgroundColor: activeTheme.card }}>
            <div className="inline-flex items-center gap-2 text-[11px] font-black tracking-[0.35em] mb-5" style={{ color: activeTheme.primary }}>
                <Icons.Scissors className="w-4 h-4" />
                <span>{config.businessName || 'MASTER GROOMING'}</span>
            </div>
            <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-wider mb-6 leading-[1.02]" style={{ fontFamily: serifFont }}>
                {config.slogan || ''}
            </h1>
            <p className="text-base sm:text-lg opacity-80 max-w-2xl mx-auto leading-relaxed mb-8">{config.description}</p>
            {config.ctaText && (
                <a href={config.ctaLink || '#contact'}
                    className="inline-flex items-center gap-2.5 px-9 py-4 font-black uppercase tracking-[0.22em] text-xs transition-all hover:opacity-90"
                    style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                    <Icons.Calendar className="w-4 h-4" />
                    <span>{config.ctaText}</span>
                </a>
            )}
            {config.coverImage && (
                <div className="mt-10 aspect-[16/9] w-full overflow-hidden border cursor-pointer" style={{ borderColor: `${activeTheme.primary}40` }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <img src={config.coverImage} alt="Barber Atelier" className="w-full h-full object-cover" />
                </div>
            )}
        </div>

        {config.features?.length > 0 && (
            <div id="services" className="mt-16">
                <div className="text-center mb-10">
                    <h3 className="text-3xl sm:text-4xl font-black uppercase tracking-[0.14em]" style={{ fontFamily: serifFont }}>{config.featuresTitle || 'Service Menu'}</h3>
                    <div className="w-16 h-[2px] mx-auto mt-3" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {config.features.map((feat, i) => (
                        <div key={i} className="p-6 border flex items-start justify-between gap-4 transition-colors"
                            style={{ backgroundColor: activeTheme.card, borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-xs font-mono opacity-50">{String(i + 1).padStart(2, '0')}</span>
                                    <h4 className="text-lg sm:text-xl font-black uppercase tracking-wide" style={{ fontFamily: serifFont }}>{feat.title}</h4>
                                </div>
                                <p className="text-sm opacity-75 leading-relaxed">{feat.desc}</p>
                            </div>
                            {feat.badge && (
                                <span className="px-3 py-1 text-xs font-black shrink-0 border" style={{ borderColor: activeTheme.primary, color: activeTheme.primary }}>
                                    {feat.badge}
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 21. MUSIC / ARTIST / RECORD LABEL TEMPLATE
// ==========================================
export const MusicTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const displayFont = getTemplateFont(config, "'Syne', 'Montserrat', sans-serif");
    return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 pt-28 pb-16 relative">
        <div className="flex flex-col md:flex-row items-center gap-10 md:gap-14 mb-16">
            {config.coverImage && (
                <div className="w-64 h-64 sm:w-80 sm:h-80 shrink-0 relative cursor-pointer group" onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <div className="absolute -right-6 top-1/2 -translate-y-1/2 w-52 h-52 sm:w-64 sm:h-64 rounded-full bg-black border-4 border-white/10 hidden sm:flex items-center justify-center shadow-2xl group-hover:rotate-45 transition-transform duration-700">
                        <div className="w-16 h-16 rounded-full border-4" style={{ backgroundColor: activeTheme.primary, borderColor: '#000' }} />
                    </div>
                    <img src={config.coverImage} alt="Album Artwork" className="relative z-10 w-full h-full object-cover rounded-2xl shadow-2xl border border-white/15" />
                </div>
            )}
            <div className="flex-1 text-center md:text-left">
                <div className="inline-flex items-center gap-2 text-[11px] font-black tracking-[0.26em] mb-4" style={{ color: activeTheme.primary }}>
                    <Icons.Disc className="w-4 h-4 animate-spin" style={{ animationDuration: '6s' }} />
                    <span>{config.businessName || 'LATEST RELEASE'}</span>
                </div>
                <h1 className="text-4xl sm:text-6xl font-black tracking-tight mb-5 leading-[1.02]" style={{ fontFamily: displayFont }}>
                    {config.slogan || ''}
                </h1>
                <p className="text-base sm:text-lg opacity-75 leading-relaxed mb-7 max-w-xl">{config.description}</p>
                {config.ctaText && (
                    <a href={config.ctaLink || '#'}
                        className="inline-flex items-center gap-2.5 px-8 py-4 rounded-full font-black uppercase tracking-[0.16em] text-xs transition-transform hover:scale-105"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <Icons.Play className="w-4 h-4 fill-current" />
                        <span>{config.ctaText}</span>
                    </a>
                )}
            </div>
        </div>

        {config.features?.length > 0 && (
            <div id="services" className="pt-10 border-t" style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
                <h3 className="text-2xl sm:text-4xl font-black mb-8" style={{ fontFamily: displayFont }}>{config.featuresTitle || 'Tracklist & Tour'}</h3>
                <div className="space-y-3">
                    {config.features.map((feat, i) => (
                        <div key={i} className="p-4 sm:p-5 rounded-2xl border flex items-center justify-between gap-4 hover:translate-x-1 transition-all"
                            style={{ backgroundColor: activeTheme.card, borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
                            <div className="flex items-center gap-4 min-w-0">
                                <span className="w-9 h-9 rounded-full flex items-center justify-center font-black text-xs shrink-0"
                                    style={{ backgroundColor: `${activeTheme.primary}20`, color: activeTheme.primary }}>
                                    {String(i + 1).padStart(2, '0')}
                                </span>
                                <div className="min-w-0">
                                    <h4 className="font-bold text-base sm:text-lg truncate">{feat.title}</h4>
                                    <p className="text-xs sm:text-sm opacity-65 truncate">{feat.desc}</p>
                                </div>
                            </div>
                            {feat.link && (
                                <a href={feat.link.startsWith('http') ? feat.link : `https://${feat.link}`} target="_blank" rel="noopener noreferrer"
                                    className="px-4 py-2 rounded-full text-xs font-black uppercase shrink-0"
                                    style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                                    {feat.linkText || 'Listen'}
                                </a>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 22. CRYPTO / WEB3 PROTOCOL TEMPLATE
// ==========================================
export const CryptoTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const techFont = getTemplateFont(config, "'Space Grotesk', 'Rajdhani', sans-serif");
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 pt-28 pb-16 relative overflow-hidden" style={{ fontFamily: techFont }}>
        <div className="text-center max-w-4xl mx-auto mb-14">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-[11px] font-mono tracking-widest mb-6"
                style={{ borderColor: `${activeTheme.primary}45`, backgroundColor: `${activeTheme.primary}12`, color: activeTheme.primary }}>
                <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: activeTheme.primary }} />
                <span>MAINNET LIVE · {config.businessName || 'PROTOCOL'}</span>
            </div>
            <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tight leading-[1.02] mb-6">{config.slogan || ''}</h1>
            <p className="text-base sm:text-xl opacity-75 max-w-2xl mx-auto leading-relaxed mb-9">{config.description}</p>
            {config.ctaText && (
                <a href={config.ctaLink || '#'}
                    className="inline-flex items-center gap-2.5 px-9 py-4 rounded-2xl font-black uppercase tracking-[0.16em] text-xs sm:text-sm transition-transform hover:-translate-y-0.5"
                    style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                    <Icons.Cpu className="w-4 h-4" />
                    <span>{config.ctaText}</span>
                </a>
            )}
        </div>

        {config.coverImage && (
            <div className="max-w-5xl mx-auto rounded-3xl overflow-hidden border mb-14 cursor-pointer shadow-2xl"
                style={{ borderColor: `${activeTheme.primary}35` }}
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                <img src={config.coverImage} alt="Protocol" className="w-full max-h-[480px] object-cover" />
            </div>
        )}

        {config.features?.length > 0 && (
            <div id="services" className="pt-8">
                <h3 className="text-2xl sm:text-4xl font-black text-center mb-10">{config.featuresTitle || 'Protocol Architecture'}</h3>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 23. NIGHTLIFE / VIP EVENTS TEMPLATE
// ==========================================
export const NightlifeTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const ctaInk = getContrastInk(activeTheme.primary);
    const displayFont = getTemplateFont(config, "'Syne', 'Oswald', sans-serif");
    return (
    <div className="w-full relative overflow-hidden">
        <div className="relative min-h-[75vh] flex flex-col items-center justify-center text-center px-4 sm:px-8 pt-28 pb-16">
            {config.coverImage && (
                <>
                    <img src={config.coverImage} alt="Event" className={`absolute inset-0 w-full h-full opacity-75 ${isTransparentAsset(config.coverImage) ? 'object-contain' : 'object-cover'}`} />
                    <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/25 to-[var(--bg)]" style={{ '--bg': activeTheme.bg }} />
                </>
            )}
            <div className="relative z-10 max-w-4xl" style={{ color: config.coverImage ? '#ffffff' : undefined }}>
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.28em] mb-6 border"
                    style={{ borderColor: `${activeTheme.primary}60`, color: activeTheme.primary, backgroundColor: `${activeTheme.primary}18` }}>
                    <Icons.Sparkles className="w-3.5 h-3.5" /> {wt('wb_vipAccess', 'VIP ACCESS')}
                </div>
                <h1 className="text-5xl sm:text-7xl md:text-[110px] font-black leading-[0.94] tracking-wider mb-6" style={{ fontFamily: displayFont }}>
                    {config.slogan || ''}
                </h1>
                <p className="text-base sm:text-xl opacity-80 max-w-2xl mx-auto mb-9 leading-relaxed">{config.description}</p>
                {config.ctaText && (
                    <a href={config.ctaLink || '#'}
                        className="inline-flex items-center gap-2.5 px-10 py-4 rounded-full font-black uppercase tracking-[0.22em] text-xs sm:text-sm"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4" />
                    </a>
                )}
            </div>
        </div>
        {config.coverImage && (
            <div className="max-w-5xl mx-auto px-4 sm:px-8 -mt-6 mb-10 relative z-20">
                <div className="rounded-3xl overflow-hidden border shadow-2xl cursor-pointer aspect-[16/9]"
                    style={{ borderColor: `${activeTheme.primary}50` }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <img src={config.coverImage} className="w-full h-full object-cover" alt="Nightlife Showcase" decoding="async" />
                </div>
            </div>
        )}
        {config.features?.length > 0 && (
            <div id="services" className="max-w-7xl mx-auto px-4 sm:px-8 py-14">
                <h3 className="text-3xl sm:text-5xl font-black uppercase tracking-wider text-center mb-10" style={{ fontFamily: displayFont }}>{config.featuresTitle || 'Upcoming Nights & Tables'}</h3>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 24. MEDICAL / AESTHETICS CLINIC TEMPLATE
// ==========================================
export const MedicalTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 pt-28 pb-16 relative">
        <div className="rounded-[2rem] border p-8 sm:p-14 flex flex-col md:flex-row items-center gap-10 mb-14"
            style={{ backgroundColor: activeTheme.card, borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
            <div className="flex-1 text-left">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-bold tracking-wider mb-5"
                    style={{ backgroundColor: `${activeTheme.primary}18`, color: activeTheme.primary }}>
                    <Icons.HeartPulse className="w-3.5 h-3.5" />
                    <span>{config.businessName || 'CLINIC & WELLNESS'}</span>
                </div>
                <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.06] mb-5">{config.slogan || ''}</h1>
                <p className="text-base sm:text-lg opacity-75 leading-relaxed mb-8">{config.description}</p>
                {config.ctaText && (
                    <a href={config.ctaLink || '#contact'}
                        className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl font-bold text-xs sm:text-sm uppercase tracking-wider"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <Icons.Calendar className="w-4 h-4" />
                        <span>{config.ctaText}</span>
                    </a>
                )}
            </div>
            {config.coverImage && (
                <div className="w-full md:w-[44%] aspect-[4/3] rounded-2xl overflow-hidden cursor-pointer border"
                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}>
                    <img src={config.coverImage} alt="Clinic" className="w-full h-full object-cover" />
                </div>
            )}
        </div>
        {config.features?.length > 0 && (
            <div id="services">
                <h3 className="text-2xl sm:text-4xl font-black text-center mb-10">{config.featuresTitle || 'Treatments & Care'}</h3>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 25. PHOTOGRAPHY STUDIO TEMPLATE
// ==========================================
export const PhotographyTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const headingFont = getTemplateFont(config);
    return (
    <div className="w-full flex flex-col" style={{ fontFamily: headingFont }}>
        <div className="relative w-full h-[68vh] min-h-[420px] overflow-hidden">
            {config.coverImage && (
                <img src={config.coverImage} alt="Cover" className="absolute inset-0 w-full h-full object-cover" />
            )}
            <div className="absolute inset-0" style={{ backgroundImage: `linear-gradient(to top, ${activeTheme.bg} 0%, ${activeTheme.bg}cc 32%, transparent 85%)` }} />
            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 md:px-12 h-full flex flex-col justify-end pb-16 md:pb-24">
                <div className="flex items-center gap-3 mb-5">
                    <Icons.Camera className="w-5 h-5" style={{ color: activeTheme.primary }} />
                    <span className="text-[11px] font-black uppercase tracking-[0.24em] opacity-70">{config.businessName || 'Photography Studio'}</span>
                </div>
                <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tight leading-[1.02] mb-6 max-w-4xl break-words">{config.slogan || ''}</h1>
                <p className="text-base sm:text-lg opacity-75 max-w-2xl leading-relaxed mb-9 break-words">{config.description}</p>
                {config.ctaText && (
                    <a {...getCtaProps(config.ctaLink, '#showcase')}
                        className="self-start inline-flex items-center gap-3 px-9 py-4 rounded-[18px] font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4" />
                    </a>
                )}
            </div>
        </div>
        {config.features?.length > 0 && (
            <div id="showcase" className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-20 pb-16 md:pt-28 md:pb-24">
                <div className="flex items-end justify-between mb-12 md:mb-16">
                    <h3 className="text-3xl sm:text-5xl font-black tracking-tight break-words">{config.featuresTitle || wt('wb_selectedWork', 'Selected Work')}</h3>
                    <div className="w-20 h-1 rounded-full mb-3 shrink-0" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 26. TRAVEL & TOURS TEMPLATE
// ==========================================
export const TravelTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        <div className="rounded-[2.5rem] overflow-hidden relative mb-16 md:mb-24 border" style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
            <div className="relative h-72 sm:h-96 md:h-[460px]">
                {config.coverImage && <img src={config.coverImage} alt="Destination" className="absolute inset-0 w-full h-full object-cover" />}
                <div className="absolute inset-0" style={{ backgroundImage: `linear-gradient(to top, ${activeTheme.bg}f2 0%, transparent 70%)` }} />
            </div>
            <div className="relative z-10 px-6 sm:px-12 pb-12">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.18em] mb-6"
                    style={{ backgroundColor: `${activeTheme.primary}22`, color: activeTheme.primary }}>
                    <Icons.Plane className="w-3.5 h-3.5" />
                    <span>{config.businessName || 'Travel & Tours'}</span>
                </div>
                <h1 className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight leading-[1.04] mb-6 max-w-3xl break-words">{config.slogan || ''}</h1>
                <p className="text-base sm:text-lg opacity-75 max-w-2xl leading-relaxed mb-9 break-words">{config.description}</p>
                {config.ctaText && (
                    <a {...getCtaProps(config.ctaLink, '#services')}
                        className="inline-flex items-center gap-3 px-9 py-4 rounded-full font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <Icons.MapPin className="w-4 h-4" />
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4" />
                    </a>
                )}
            </div>
        </div>
        {config.features?.length > 0 && (
            <div id="services" className="py-10 md:py-16">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl font-black text-center tracking-tight mb-5">{config.featuresTitle || 'Popular Destinations'}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 27. FASHION BOUTIQUE TEMPLATE
// ==========================================
export const FashionTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const headingFont = getTemplateFont(config, '"Playfair Display", Georgia, serif');
    const products = config.products && config.products.length > 0 ? config.products : null;
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24" style={{ fontFamily: headingFont }}>
        <div className="text-center max-w-4xl mx-auto mb-16 md:mb-24">
            <span className="text-[11px] font-black uppercase tracking-[0.32em] opacity-60">{config.businessName || 'Fashion Boutique'}</span>
            <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tight leading-[1.02] mt-6 mb-7 break-words">{config.slogan || ''}</h1>
            <p className="text-base sm:text-lg opacity-70 max-w-2xl mx-auto leading-relaxed mb-10 break-words">{config.description}</p>
            {config.ctaText && (
                <a {...getCtaProps(config.ctaLink, '#shop')}
                    className="inline-flex items-center gap-3 px-9 py-4 font-black uppercase tracking-[0.2em] text-[11px] sm:text-xs transition-all duration-300 hover:-translate-y-0.5"
                    style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                    <span>{config.ctaText}</span>
                    <Icons.ArrowRight className="w-4 h-4" />
                </a>
            )}
        </div>
        {config.coverImage && (
            <div className="w-full h-80 sm:h-[520px] rounded-[2rem] overflow-hidden mb-16 md:mb-24 cursor-pointer group relative border"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
                <img src={config.coverImage} alt="Lookbook" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
            </div>
        )}
        {(products || config.features?.length > 0) && (
            <div id="shop" className="pt-4">
                <div className="flex items-center gap-4 mb-10">
                    <Icons.Shirt className="w-5 h-5" style={{ color: activeTheme.primary }} />
                    <h3 className="text-2xl sm:text-4xl font-black uppercase tracking-[0.08em] break-words">{config.featuresTitle || 'New Arrivals'}</h3>
                    <div className="flex-1 h-px" style={{ backgroundColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)' }} />
                </div>
                {products ? (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-5 md:gap-6">
                        {products.map((p, i) => {
                            const transparentProd = isTransparentAsset(p.image);
                            return (
                            <div key={p.id || i} className="flex flex-col group">
                                <div className={`relative aspect-[3/4] rounded-[18px] overflow-hidden mb-4 cursor-pointer border flex items-center justify-center ${transparentProd ? 'p-3' : ''}`}
                                    onClick={() => setZoomImage && setZoomImage(p.image)}
                                    style={{ backgroundColor: transparentProd ? (isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)') : activeTheme.card, borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
                                    {p.image && <img src={p.image} alt={p.name} className={`w-full h-full transition-transform duration-700 group-hover:scale-105 ${transparentProd ? 'object-contain' : 'object-cover'}`} />}
                                    {p.badge && (
                                        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest"
                                            style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>{p.badge}</span>
                                    )}
                                </div>
                                <h4 className="text-[15px] font-black tracking-tight break-words">{p.name}</h4>
                                {p.price && <span className="text-[13px] opacity-70 mt-1">{p.price}</span>}
                            </div>
                            );
                        })}
                    </div>
                ) : (
                    renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)
                )}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 28. ACADEMY & COURSES TEMPLATE
// ==========================================
export const EducationTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        <div className="flex flex-col md:flex-row items-center gap-10 md:gap-16 mb-16 md:mb-24">
            <div className="flex-1 text-left">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.18em] mb-6"
                    style={{ backgroundColor: `${activeTheme.primary}18`, color: activeTheme.primary }}>
                    <Icons.GraduationCap className="w-3.5 h-3.5" />
                    <span>{config.businessName || 'Academy & Courses'}</span>
                </div>
                <h1 className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight leading-[1.04] mb-6 break-words">{config.slogan || ''}</h1>
                <p className="text-base sm:text-lg opacity-75 leading-relaxed mb-9 max-w-xl break-words">{config.description}</p>
                {config.ctaText && (
                    <a {...getCtaProps(config.ctaLink, '#services')}
                        className="inline-flex items-center gap-3 px-9 py-4 rounded-[18px] font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <Icons.BookOpen className="w-4 h-4" />
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4" />
                    </a>
                )}
            </div>
            {config.coverImage && (
                <div className="flex-1 w-full max-w-md aspect-[4/3] rounded-[2rem] overflow-hidden cursor-pointer group border"
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
                    <img src={config.coverImage} alt="Academy" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
                </div>
            )}
        </div>
        {config.features?.length > 0 && (
            <div id="services" className="py-10 md:py-16">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl font-black text-center tracking-tight mb-5">{config.featuresTitle || wt('wb_courseModules', 'Course Modules')}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 29. COFFEE & BAKERY TEMPLATE
// ==========================================
export const CafeTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const headingFont = getTemplateFont(config, '"Playfair Display", Georgia, serif');
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden" style={{ fontFamily: headingFont }}>
        <div className="rounded-[2.5rem] border p-8 sm:p-14 mb-16 md:mb-24 text-center flex flex-col items-center"
            style={{ backgroundColor: activeTheme.card, borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.18em] mb-7"
                style={{ backgroundColor: `${activeTheme.primary}22`, color: activeTheme.primary }}>
                <Icons.Coffee className="w-3.5 h-3.5" />
                <span>{config.businessName || 'Coffee & Bakery'}</span>
            </div>
            <h1 className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight leading-[1.04] mb-6 break-words">{config.slogan || ''}</h1>
            <p className="text-base sm:text-lg opacity-75 max-w-2xl leading-relaxed mb-9 break-words">{config.description}</p>
            {config.ctaText && (
                <a {...getCtaProps(config.ctaLink, '#services')}
                    className="inline-flex items-center gap-3 px-9 py-4 rounded-full font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                    style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                    <Icons.Coffee className="w-4 h-4" />
                    <span>{config.ctaText}</span>
                    <Icons.ArrowRight className="w-4 h-4" />
                </a>
            )}
        </div>
        {config.coverImage && (
            <div className="w-full h-72 sm:h-96 rounded-[2rem] overflow-hidden mb-16 md:mb-24 cursor-pointer group border"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
                <img src={config.coverImage} alt="Cafe" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
            </div>
        )}
        {config.features?.length > 0 && (
            <div id="services" className="py-10 md:py-16">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl font-black text-center tracking-tight mb-5">{config.featuresTitle || wt('wb_ourMenu', 'Our Menu')}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 30. PODCAST & MEDIA TEMPLATE
// ==========================================
export const PodcastTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const borderColor = isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
    return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        <div className="text-center max-w-3xl mx-auto mb-16 md:mb-24">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.2em] mb-7"
                style={{ backgroundColor: `${activeTheme.primary}18`, color: activeTheme.primary }}>
                <Icons.Mic className="w-3.5 h-3.5" />
                <span>{config.businessName || 'Podcast & Media'}</span>
            </div>
            <h1 className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight leading-[1.04] mb-6 break-words">{config.slogan || ''}</h1>
            <p className="text-base sm:text-lg opacity-75 leading-relaxed mb-9 break-words">{config.description}</p>
            {config.ctaText && (
                <a {...getCtaProps(config.ctaLink, '#services')}
                    className="inline-flex items-center gap-3 px-9 py-4 rounded-full font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                    style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                    <Icons.Play className="w-4 h-4" />
                    <span>{config.ctaText}</span>
                </a>
            )}
        </div>
        {config.features?.length > 0 && (
            <div id="services" className="py-4 md:py-10">
                <h3 className="text-2xl sm:text-4xl font-black tracking-tight mb-10 break-words">{config.featuresTitle || wt('wb_latestEpisodes', 'Latest Episodes')}</h3>
                <div className="flex flex-col gap-4">
                    {config.features.map((feat, i) => (
                        <div key={i} className="flex items-center gap-5 p-5 md:p-6 rounded-[20px] border transition-all duration-500 hover:-translate-y-0.5"
                            style={{ backgroundColor: activeTheme.card, borderColor }}>
                            <div className="w-12 h-12 md:w-14 md:h-14 rounded-full shrink-0 flex items-center justify-center"
                                style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                                <Icons.Play className="w-5 h-5 md:w-6 md:h-6" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <h4 className="text-base md:text-lg font-black tracking-tight break-words">{feat.title}</h4>
                                <p className="text-[13px] md:text-sm opacity-65 leading-relaxed mt-1 break-words">{feat.desc}</p>
                            </div>
                            {feat.badge && (
                                <span className="hidden sm:inline-block shrink-0 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest"
                                    style={{ backgroundColor: `${activeTheme.primary}22`, color: activeTheme.primary }}>{feat.badge}</span>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
    );
};

// ==========================================
// 31. LAW & CONSULTING TEMPLATE
// ==========================================
export const LawFirmTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const stats = config.agencyStats && config.agencyStats.length > 0 ? config.agencyStats : [];
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        <div className="flex flex-col md:flex-row items-center gap-10 md:gap-16 mb-16 md:mb-24">
            <div className="flex-1 text-left">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.18em] mb-6"
                    style={{ backgroundColor: `${activeTheme.primary}18`, color: activeTheme.primary }}>
                    <Icons.Scale className="w-3.5 h-3.5" />
                    <span>{config.businessName || 'Law & Consulting'}</span>
                </div>
                <h1 className="text-4xl sm:text-5xl md:text-7xl font-black tracking-tight leading-[1.05] mb-6 break-words">{config.slogan || ''}</h1>
                <p className="text-base sm:text-lg opacity-75 leading-relaxed mb-9 max-w-xl break-words">{config.description}</p>
                {config.ctaText && (
                    <a {...getCtaProps(config.ctaLink, '#services')}
                        className="inline-flex items-center gap-3 px-9 py-4 rounded-[18px] font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <Icons.Shield className="w-4 h-4" />
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4" />
                    </a>
                )}
            </div>
            {config.coverImage && (
                <div className="flex-1 w-full max-w-md aspect-[4/3] rounded-[2rem] overflow-hidden cursor-pointer group border"
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
                    <img src={config.coverImage} alt="Firm" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
                </div>
            )}
        </div>
        {stats.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mb-16 md:mb-24">
                {stats.map((stat, i) => (
                    <div key={i} className="p-6 md:p-7 rounded-[22px] text-center border"
                        style={{ backgroundColor: activeTheme.card, borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
                        <div className="text-2xl sm:text-4xl font-black tracking-tight leading-none mb-2" style={{ color: activeTheme.primary }}>{stat.value}</div>
                        <div className="text-[11px] sm:text-xs uppercase tracking-[0.16em] opacity-70 font-bold leading-snug break-words">{stat.label}</div>
                    </div>
                ))}
            </div>
        )}
        {config.features?.length > 0 && (
            <div id="services" className="py-10 md:py-16">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl font-black text-center tracking-tight mb-5">{config.featuresTitle || wt('wb_practiceAreas', 'Practice Areas')}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 32. WEDDING & EVENTS TEMPLATE
// ==========================================
export const WeddingTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const headingFont = getTemplateFont(config, '"Playfair Display", Georgia, serif');
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden" style={{ fontFamily: headingFont }}>
        <div className="flex flex-col items-center text-center max-w-3xl mx-auto mb-16 md:mb-24">
            <Icons.Heart className="w-7 h-7 mb-6" style={{ color: activeTheme.primary }} />
            <span className="text-[11px] font-black uppercase tracking-[0.32em] opacity-60 mb-6">{config.businessName || 'Wedding & Events'}</span>
            <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tight leading-[1.02] mb-7 break-words w-full">{config.slogan || ''}</h1>
            <div className="w-24 h-[2px] mb-7" style={{ backgroundColor: activeTheme.primary }} />
            <p className="text-base sm:text-lg opacity-75 leading-relaxed mb-10 break-words">{config.description}</p>
            {config.ctaText && (
                <a {...getCtaProps(config.ctaLink, '#services')}
                    className="inline-flex items-center gap-3 px-10 py-4 rounded-full font-black uppercase tracking-[0.2em] text-[11px] sm:text-xs transition-all duration-300 hover:-translate-y-0.5"
                    style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                    <Icons.Calendar className="w-4 h-4" />
                    <span>{config.ctaText}</span>
                </a>
            )}
        </div>
        {config.coverImage && (
            <div className="w-full h-80 sm:h-[540px] rounded-[2.5rem] overflow-hidden mb-16 md:mb-24 cursor-pointer group border"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
                <img src={config.coverImage} alt="Wedding" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
            </div>
        )}
        {config.features?.length > 0 && (
            <div id="services" className="py-10 md:py-16">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl font-black text-center tracking-tight mb-5">{config.featuresTitle || wt('wb_ourJourney', 'Our Journey')}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 33. BEAUTY & SPA TEMPLATE
// ==========================================
export const BeautyTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        <div className="rounded-[2.5rem] border p-8 sm:p-14 mb-16 md:mb-24 flex flex-col md:flex-row items-center gap-10"
            style={{ backgroundColor: activeTheme.card, borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
            <div className="flex-1 text-left">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.18em] mb-6"
                    style={{ backgroundColor: `${activeTheme.primary}22`, color: activeTheme.primary }}>
                    <Icons.Sparkles className="w-3.5 h-3.5" />
                    <span>{config.businessName || 'Beauty & Spa'}</span>
                </div>
                <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.06] mb-6 break-words">{config.slogan || ''}</h1>
                <p className="text-base sm:text-lg opacity-75 leading-relaxed mb-9 max-w-xl break-words">{config.description}</p>
                {config.ctaText && (
                    <a {...getCtaProps(config.ctaLink, '#services')}
                        className="inline-flex items-center gap-3 px-9 py-4 rounded-full font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <Icons.Calendar className="w-4 h-4" />
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4" />
                    </a>
                )}
            </div>
            {config.coverImage && (
                <div className="flex-1 w-full max-w-sm aspect-square rounded-[2rem] overflow-hidden cursor-pointer group border"
                    onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                    style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
                    <img src={config.coverImage} alt="Spa" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
                </div>
            )}
        </div>
        {config.features?.length > 0 && (
            <div id="services" className="py-10 md:py-16">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl font-black text-center tracking-tight mb-5">{config.featuresTitle || wt('wb_treatmentsRituals', 'Treatments & Rituals')}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 34. NGO & CHARITY TEMPLATE
// ==========================================
export const CharityTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const stats = config.agencyStats && config.agencyStats.length > 0 ? config.agencyStats : [];
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        <div className="text-center max-w-4xl mx-auto mb-16 md:mb-24 flex flex-col items-center">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.18em] mb-7"
                style={{ backgroundColor: `${activeTheme.primary}18`, color: activeTheme.primary }}>
                <Icons.HeartHandshake className="w-3.5 h-3.5" />
                <span>{config.businessName || 'NGO & Charity'}</span>
            </div>
            <h1 className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight leading-[1.04] mb-7 break-words w-full">{config.slogan || ''}</h1>
            <p className="text-base sm:text-lg opacity-75 max-w-2xl leading-relaxed mb-10 break-words">{config.description}</p>
            {config.ctaText && (
                <a {...getCtaProps(config.ctaLink, '#services')}
                    className="inline-flex items-center gap-3 px-10 py-4 rounded-full font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                    style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                    <Icons.Heart className="w-4 h-4" />
                    <span>{config.ctaText}</span>
                    <Icons.ArrowRight className="w-4 h-4" />
                </a>
            )}
        </div>
        {stats.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mb-16 md:mb-24">
                {stats.map((stat, i) => (
                    <div key={i} className="p-6 md:p-7 rounded-[22px] text-center border"
                        style={{ backgroundColor: activeTheme.card, borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}>
                        <div className="text-2xl sm:text-4xl font-black tracking-tight leading-none mb-2" style={{ color: activeTheme.primary }}>{stat.value}</div>
                        <div className="text-[11px] sm:text-xs uppercase tracking-[0.16em] opacity-70 font-bold leading-snug break-words">{stat.label}</div>
                    </div>
                ))}
            </div>
        )}
        {config.coverImage && (
            <div className="w-full h-72 sm:h-96 rounded-[2rem] overflow-hidden mb-16 md:mb-24 cursor-pointer group border"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
                <img src={config.coverImage} alt="Impact" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
            </div>
        )}
        {config.features?.length > 0 && (
            <div id="services" className="py-10 md:py-16">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl font-black text-center tracking-tight mb-5">{config.featuresTitle || wt('wb_ourPrograms', 'Our Programs')}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 35. STARTUP LAUNCH TEMPLATE
// ==========================================
export const StartupTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24 relative overflow-hidden">
        <div className="text-center max-w-4xl mx-auto mb-16 md:mb-24 flex flex-col items-center relative z-10">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.18em] mb-7"
                style={{ backgroundColor: `${activeTheme.primary}18`, color: activeTheme.primary }}>
                <Icons.Rocket className="w-3.5 h-3.5" />
                <span>{config.businessName || 'Coming Soon'}</span>
            </div>
            <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tighter leading-[1.02] mb-7 break-words w-full">{config.slogan || ''}</h1>
            <p className="text-base sm:text-xl opacity-75 max-w-2xl leading-relaxed mb-10 break-words">{config.description}</p>
            {config.ctaText && (
                <a {...getCtaProps(config.ctaLink, '#services')}
                    className="inline-flex items-center gap-3 px-10 py-5 rounded-[18px] font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                    style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                    <Icons.Rocket className="w-4 h-4" />
                    <span>{config.ctaText}</span>
                    <Icons.ArrowRight className="w-4 h-4" />
                </a>
            )}
        </div>
        {config.coverImage && (
            <div className="w-full h-72 sm:h-[480px] rounded-[2rem] overflow-hidden mb-16 md:mb-24 cursor-pointer group border"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
                <img src={config.coverImage} alt="Product" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
            </div>
        )}
        {config.features?.length > 0 && (
            <div id="services" className="py-10 md:py-16">
                <div className="text-center max-w-2xl mx-auto mb-14 md:mb-20">
                    <h3 className="text-3xl sm:text-5xl font-black text-center tracking-tight mb-5">{config.featuresTitle || wt('wb_whyUs', 'Why Us')}</h3>
                    <div className="w-16 h-1 rounded-full mx-auto" style={{ backgroundColor: activeTheme.primary }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// 36. ARCHITECTURE STUDIO TEMPLATE
// ==========================================
export const ArchitectTemplate = ({ config, activeTheme, setZoomImage, resolvedPalette }) => {
    const isLight = isLightPalette(resolvedPalette);
    const ctaInk = getContrastInk(activeTheme.primary);
    const headingFont = getTemplateFont(config);
    return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-28 pb-14 md:pt-36 md:pb-24" style={{ fontFamily: headingFont }}>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16 md:mb-24">
            <div className="max-w-2xl">
                <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.28em] mb-6 opacity-60">
                    <Icons.Ruler className="w-4 h-4" style={{ color: activeTheme.primary }} />
                    <span>{config.businessName || 'Architecture Studio'}</span>
                </div>
                <h1 className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight leading-[1.04] break-words">{config.slogan || ''}</h1>
            </div>
            <div className="max-w-md">
                <p className="text-base sm:text-lg opacity-75 leading-relaxed mb-7 break-words">{config.description}</p>
                {config.ctaText && (
                    <a {...getCtaProps(config.ctaLink, '#showcase')}
                        className="inline-flex items-center gap-3 px-8 py-4 rounded-[16px] font-black uppercase tracking-[0.14em] text-[12px] sm:text-sm transition-all duration-300 hover:-translate-y-0.5"
                        style={{ backgroundColor: activeTheme.primary, color: ctaInk }}>
                        <span>{config.ctaText}</span>
                        <Icons.ArrowRight className="w-4 h-4" />
                    </a>
                )}
            </div>
        </div>
        {config.coverImage && (
            <div className="w-full h-80 sm:h-[560px] rounded-[2rem] overflow-hidden mb-16 md:mb-24 cursor-pointer group border"
                onClick={() => setZoomImage && setZoomImage(config.coverImage)}
                style={{ borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)' }}>
                <img src={config.coverImage} alt="Architecture" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
            </div>
        )}
        {config.features?.length > 0 && (
            <div id="showcase" className="py-10 md:py-16">
                <div className="flex items-center gap-4 mb-10 md:mb-14">
                    <h3 className="text-2xl sm:text-4xl font-black uppercase tracking-[0.12em] break-words">{config.featuresTitle || wt('wb_projects', 'Projects')}</h3>
                    <div className="flex-1 h-px" style={{ backgroundColor: isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)' }} />
                </div>
                {renderFeatures(config.features, activeTheme, setZoomImage, resolvedPalette)}
            </div>
        )}
    </div>
    );
};

// ==========================================
// UNIFIED TEMPLATE RENDERER (Preview + Live Site)
// ==========================================
export const WebsiteTemplateRenderer = React.memo((tmplProps) => {
    switch (tmplProps?.config?.template) {
        case 'gotham': return <GothamTemplate {...tmplProps} />;
        case 'ecommerce': return <EcommerceTemplate {...tmplProps} />;
        case 'streetwear': return <StreetwearTemplate {...tmplProps} />;
        case 'agency': return <AgencyTemplate {...tmplProps} />;
        case 'luxury': return <LuxuryTemplate {...tmplProps} />;
        case 'saas': return <SaasTemplate {...tmplProps} />;
        case 'crypto': return <CryptoTemplate {...tmplProps} />;
        case 'newspaper': return <NewspaperTemplate {...tmplProps} />;
        case 'restaurant': return <RestaurantTemplate {...tmplProps} />;
        case 'barber': return <BarberTemplate {...tmplProps} />;
        case 'nightlife': return <NightlifeTemplate {...tmplProps} />;
        case 'music': return <MusicTemplate {...tmplProps} />;
        case 'medical': return <MedicalTemplate {...tmplProps} />;
        case 'technology': return <TechnologyTemplate {...tmplProps} />;
        case 'football': return <FootballTemplate {...tmplProps} />;
        case 'betting': return <BettingTemplate {...tmplProps} />;
        case 'corporate': return <CorporateTemplate {...tmplProps} />;
        case 'creative': return <CreativeTemplate {...tmplProps} />;
        case 'fitness': return <FitnessTemplate {...tmplProps} />;
        case 'portfolio': return <PortfolioTemplate {...tmplProps} />;
        case 'realestate': return <RealEstateTemplate {...tmplProps} />;
        case 'gaming': return <GamingTemplate {...tmplProps} />;
        case 'mafia': return <MafiaTemplate {...tmplProps} />;
        case 'photography': return <PhotographyTemplate {...tmplProps} />;
        case 'travel': return <TravelTemplate {...tmplProps} />;
        case 'fashion': return <FashionTemplate {...tmplProps} />;
        case 'education': return <EducationTemplate {...tmplProps} />;
        case 'cafe': return <CafeTemplate {...tmplProps} />;
        case 'podcast': return <PodcastTemplate {...tmplProps} />;
        case 'lawfirm': return <LawFirmTemplate {...tmplProps} />;
        case 'wedding': return <WeddingTemplate {...tmplProps} />;
        case 'beauty': return <BeautyTemplate {...tmplProps} />;
        case 'charity': return <CharityTemplate {...tmplProps} />;
        case 'startup': return <StartupTemplate {...tmplProps} />;
        case 'architect': return <ArchitectTemplate {...tmplProps} />;
        case 'classic':
        default:
            return <ClassicTemplate {...tmplProps} />;
    }
});

export const WebsiteTemplates = WebsiteTemplateRenderer;


