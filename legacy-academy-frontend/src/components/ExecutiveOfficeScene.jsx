import React, { useId } from 'react';

/**
 * Pure SVG + CSS 3D architectural executive office backdrop.
 * Zero raster images — razor-sharp on mobile through 4K/8K displays.
 */
export const ExecutiveOfficeScene = ({ variant = 'lobby' }) => {
    const uid = useId().replace(/:/g, '');
    const ceilingBeamId = `eoCeilingBeam_${uid}`;
    const wallLeftId = `eoWallLeft_${uid}`;
    const wallRightId = `eoWallRight_${uid}`;
    const deskSurfaceId = `eoDeskSurface_${uid}`;
    const floorGlowId = `eoFloorGlow_${uid}`;
    const lightStripId = `eoLightStrip_${uid}`;
    const skyGlassId = `eoSkyGlass_${uid}`;
    const isBanner = variant === 'banner';
    const isBoardroom = variant === 'boardroom';

    return (
        <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 overflow-hidden bg-[#000000]"
        >
            {/* Soft overhead architectural spotlight & floor horizon gradient */}
            <div
                className="absolute inset-0"
                style={{
                    background: isBanner
                        ? 'radial-gradient(ellipse 90% 80% at 50% 8%, rgba(255,255,255,0.065) 0%, rgba(16,18,24,0.45) 45%, rgba(0,0,0,0.96) 100%)'
                        : 'radial-gradient(ellipse 75% 48% at 50% 6%, rgba(255,255,255,0.05) 0%, rgba(12,14,19,0.5) 44%, rgba(0,0,0,0.98) 100%)'
                }}
            />

            {/* Crisp 1-point perspective 3D executive office architecture */}
            <svg
                viewBox="0 0 1600 900"
                preserveAspectRatio="xMidYMid slice"
                className="absolute inset-0 w-full h-full"
            >
                <defs>
                    <linearGradient id={ceilingBeamId} x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="rgba(255,255,255,0.12)" />
                        <stop offset="60%" stopColor="rgba(255,255,255,0.04)" />
                        <stop offset="100%" stopColor="rgba(255,255,255,0)" />
                    </linearGradient>
                    <linearGradient id={wallLeftId} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#07080b" />
                        <stop offset="70%" stopColor="#040507" />
                        <stop offset="100%" stopColor="#010102" />
                    </linearGradient>
                    <linearGradient id={wallRightId} x1="100%" y1="0%" x2="0%" y2="0%">
                        <stop offset="0%" stopColor="#07080b" />
                        <stop offset="70%" stopColor="#040507" />
                        <stop offset="100%" stopColor="#010102" />
                    </linearGradient>
                    <linearGradient id={deskSurfaceId} x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="rgba(255,255,255,0.06)" />
                        <stop offset="14%" stopColor="rgba(18,21,28,0.86)" />
                        <stop offset="100%" stopColor="rgba(0,0,0,0.98)" />
                    </linearGradient>
                    <linearGradient id={floorGlowId} x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="rgba(255,255,255,0.05)" />
                        <stop offset="40%" stopColor="rgba(255,255,255,0.015)" />
                        <stop offset="100%" stopColor="rgba(0,0,0,0)" />
                    </linearGradient>
                    <linearGradient id={lightStripId} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                        <stop offset="50%" stopColor="rgba(255,255,255,0.22)" />
                        <stop offset="100%" stopColor="rgba(255,255,255,0)" />
                    </linearGradient>
                    <linearGradient id={skyGlassId} x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#05070b" />
                        <stop offset="65%" stopColor="#090c12" />
                        <stop offset="100%" stopColor="#030406" />
                    </linearGradient>
                </defs>

                {/* Panoramic Smoked-Glass Skyline Bay (recessed back plane) */}
                <rect x="260" y="135" width="1080" height="390" fill={`url(#${skyGlassId})`} opacity="0.9" />

                {/* Ultra-clean distant architectural skyline silhouettes (vector, no pixel noise) */}
                <g fill="#0d1118" opacity="0.85">
                    <rect x="310" y="295" width="52" height="230" />
                    <rect x="372" y="235" width="66" height="290" />
                    <rect x="454" y="270" width="48" height="255" />
                    <rect x="520" y="195" width="76" height="330" />
                    <rect x="615" y="255" width="56" height="270" />
                    <rect x="688" y="220" width="68" height="305" />
                    <rect x="772" y="175" width="58" height="350" />
                    <rect x="846" y="242" width="74" height="283" />
                    <rect x="938" y="205" width="60" height="320" />
                    <rect x="1014" y="260" width="72" height="265" />
                    <rect x="1102" y="218" width="64" height="307" />
                    <rect x="1182" y="278" width="54" height="247" />
                    <rect x="1248" y="250" width="62" height="275" />
                </g>

                {/* Subtle crisp skyline window pinpoints */}
                <g fill="rgba(255,255,255,0.16)">
                    <rect x="536" y="214" width="18" height="2" />
                    <rect x="536" y="230" width="26" height="2" />
                    <rect x="536" y="246" width="12" height="2" />
                    <rect x="786" y="192" width="24" height="2" />
                    <rect x="786" y="210" width="14" height="2" />
                    <rect x="794" y="228" width="18" height="2" />
                    <rect x="952" y="222" width="20" height="2" />
                    <rect x="952" y="244" width="14" height="2" />
                    <rect x="1118" y="238" width="22" height="2" />
                    <rect x="390" y="256" width="18" height="2" />
                </g>

                {/* Back glass curtain-wall mullions */}
                <g stroke="rgba(255,255,255,0.08)" strokeWidth="1.2">
                    <line x1="260" y1="135" x2="1340" y2="135" />
                    <line x1="260" y1="525" x2="1340" y2="525" />
                    <line x1="440" y1="135" x2="440" y2="525" />
                    <line x1="620" y1="135" x2="620" y2="525" />
                    <line x1="800" y1="135" x2="800" y2="525" />
                    <line x1="980" y1="135" x2="980" y2="525" />
                    <line x1="1160" y1="135" x2="1160" y2="525" />
                    <line x1="260" y1="330" x2="1340" y2="330" stroke="rgba(255,255,255,0.045)" />
                </g>

                {/* Left & Right 3D Angled Side Acoustic Walls */}
                <polygon points="0,0 260,135 260,525 0,720" fill={`url(#${wallLeftId})`} />
                <polygon points="1600,0 1340,135 1340,525 1600,720" fill={`url(#${wallRightId})`} />

                {/* 3D Side Wall Architectural Ribbing */}
                <g stroke="rgba(255,255,255,0.065)" strokeWidth="1">
                    <line x1="65" y1="34" x2="65" y2="672" />
                    <line x1="145" y1="75" x2="145" y2="612" />
                    <line x1="210" y1="109" x2="210" y2="562" />
                    <line x1="1535" y1="34" x2="1535" y2="672" />
                    <line x1="1455" y1="75" x2="1455" y2="612" />
                    <line x1="1390" y1="109" x2="1390" y2="562" />
                    {/* Horizontal perspective dado rail */}
                    <line x1="0" y1="430" x2="260" y2="388" stroke="rgba(255,255,255,0.09)" />
                    <line x1="1600" y1="430" x2="1340" y2="388" stroke="rgba(255,255,255,0.09)" />
                </g>

                {/* 3D Perspective Coffered Ceiling Planes */}
                <polygon points="0,0 1600,0 1340,135 260,135" fill="#030406" opacity="0.92" />
                <g stroke={`url(#${ceilingBeamId})`} strokeWidth="1.2">
                    <line x1="0" y1="0" x2="260" y2="135" />
                    <line x1="280" y1="0" x2="440" y2="135" />
                    <line x1="560" y1="0" x2="620" y2="135" />
                    <line x1="800" y1="0" x2="800" y2="135" />
                    <line x1="1040" y1="0" x2="980" y2="135" />
                    <line x1="1320" y1="0" x2="1160" y2="135" />
                    <line x1="1600" y1="0" x2="1340" y2="135" />
                </g>

                {/* Recessed Architectural Linear Light Coves */}
                <rect x="260" y="133" width="1080" height="2" fill={`url(#${lightStripId})`} />
                <rect x="115" y="54" width="1370" height="1.5" fill={`url(#${lightStripId})`} opacity="0.45" />

                {/* 3D Floor Reflection & Perspective Seams */}
                <polygon points="0,720 260,525 1340,525 1600,720 1600,900 0,900" fill={`url(#${floorGlowId})`} />
                <g stroke="rgba(255,255,255,0.05)" strokeWidth="1">
                    <line x1="260" y1="525" x2="0" y2="720" />
                    <line x1="440" y1="525" x2="230" y2="900" />
                    <line x1="620" y1="525" x2="530" y2="900" />
                    <line x1="800" y1="525" x2="800" y2="900" />
                    <line x1="980" y1="525" x2="1070" y2="900" />
                    <line x1="1160" y1="525" x2="1370" y2="900" />
                    <line x1="1340" y1="525" x2="1600" y2="720" />
                </g>

                {/* Foreground 3D Executive Boardroom / Director Desk Plane */}
                {!isBanner && (
                    <g opacity={isBoardroom ? 0.85 : 0.96}>
                        <polygon
                            points="220,635 1380,635 1540,900 60,900"
                            fill={`url(#${deskSurfaceId})`}
                        />
                        {/* Razor-sharp chamfered front table lip */}
                        <line x1="220" y1="635" x2="1380" y2="635" stroke="rgba(255,255,255,0.16)" strokeWidth="1.2" />
                        <line x1="220" y1="635" x2="60" y2="900" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                        <line x1="1380" y1="635" x2="1540" y2="900" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                        {/* Center inlaid executive conference pad */}
                        <polygon
                            points="520,672 1080,672 1140,815 460,815"
                            fill="rgba(255,255,255,0.02)"
                            stroke="rgba(255,255,255,0.07)"
                            strokeWidth="1"
                        />
                    </g>
                )}
            </svg>

            {/* OLED edge vignette so center cards stand out crisply without glare */}
            <div
                className="absolute inset-0"
                style={{
                    background: 'radial-gradient(ellipse 85% 75% at 50% 42%, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.72) 78%, rgba(0,0,0,0.95) 100%)'
                }}
            />
        </div>
    );
};

export default ExecutiveOfficeScene;
