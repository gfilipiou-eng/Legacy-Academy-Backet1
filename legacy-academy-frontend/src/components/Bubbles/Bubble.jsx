import React, { memo, useState, useMemo, useCallback } from 'react';

const DROPLET_ANGLES = [0, 52, 108, 162, 214, 268, 318];

const Bubble = memo(({ bubble, index = 0, currentUser, onClick, size = 138, isDeleteMode = false }) => {
  const creatorId = bubble.creator?._id || bubble.creator;
  const isOwner = Boolean(creatorId && currentUser?._id && String(creatorId) === String(currentUser._id));
  const [isPopping, setIsPopping] = useState(false);

  // Pure GPU-friendly organic timing (no layout thrashing or border-radius repaints)
  const floatStyle = useMemo(() => {
    const rawKey = String(bubble.clientKey || bubble._id || index);
    let hash = index * 31;
    for (let i = 0; i < rawKey.length; i++) {
      hash = (hash * 33 + rawKey.charCodeAt(i)) % 997;
    }
    const duration = 6.2 + (hash % 34) / 10; // 6.2s – 9.5s
    const delay = -((hash % 55) / 10);
    const shimmerDur = 11 + (hash % 7);
    const offsetY = ((index % 3) - 1) * 10;
    const driftX = ((hash % 11) - 5) * 1.4; // -7px .. +7px
    const hueShift = (hash % 60) - 30;
    return {
      width: size,
      height: size,
      marginTop: `${Math.max(0, offsetY + 8)}px`,
      '--float-duration': `${duration}s`,
      '--float-delay': `${delay}s`,
      '--drift-x': `${driftX}px`,
      '--shimmer-dur': `${shimmerDur}s`,
      '--hue-shift': `${hueShift}deg`,
    };
  }, [bubble.clientKey, bubble._id, index, size]);

  const handleTap = useCallback(() => {
    if (isPopping) return;
    if (!isDeleteMode || isOwner) {
      setIsPopping(true);
    }
    onClick(bubble);
  }, [isPopping, isDeleteMode, isOwner, onClick, bubble]);

  const avatarSrc = bubble.fromProfilePic || (bubble.creator && bubble.creator.profilePic);
  const username = bubble.fromUsername || (bubble.creator && bubble.creator.username) || 'user';
  const showDeleteRing = isDeleteMode && isOwner;

  return (
    <div style={floatStyle} className="bubble-float-wrapper">
      <div
        role="button"
        tabIndex={0}
        onClick={handleTap}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleTap(); } }}
        className={`bubble-sphere ${bubble.isJustBlown ? 'bubble-launch' : 'bubble-enter'} ${isPopping ? 'bubble-popping' : ''} ${showDeleteRing ? 'bubble-delete-target' : ''}`}
      >
        {/* GPU-composited iridescent thin-film meniscus ring */}
        <div className="bubble-iridescence" aria-hidden="true" />
        <div className="bubble-sheen-inner" aria-hidden="true" />

        {/* Bubble interior content */}
        <div className={`bubble-content ${bubble.image ? 'bubble-has-image' : ''}`}>
          {bubble.image && (
            <div className="bubble-media-frame">
              <img src={bubble.image} alt="" loading="lazy" decoding="async" draggable={false} />
            </div>
          )}
          <p className="bubble-text">{bubble.text}</p>
          <div className="bubble-creator">
            {avatarSrc ? (
              <img src={avatarSrc} alt="" className="bubble-avatar" loading="lazy" decoding="async" />
            ) : (
              <div className="bubble-avatar bubble-avatar-fallback">
                {String(username).charAt(0).toUpperCase()}
              </div>
            )}
            <span className="bubble-username">@{username}</span>
          </div>
        </div>

        {/* Realistic specular highlights & caustic bounce */}
        <div className="bubble-glare-primary" aria-hidden="true" />
        <div className="bubble-glare-dot" aria-hidden="true" />
        <div className="bubble-caustic-bottom" aria-hidden="true" />

        {/* Realistic burst ring & micro droplets when popped */}
        {isPopping && (
          <div className="bubble-burst-layer" aria-hidden="true">
            <span className="bubble-burst-ring" />
            {DROPLET_ANGLES.map((deg, idx) => (
              <span
                key={deg}
                className="bubble-droplet"
                style={{
                  '--angle': `${deg}deg`,
                  '--dist': `${Math.round(size * (0.62 + (idx % 2) * 0.12))}px`,
                  '--dot-size': `${idx % 2 === 0 ? 6 : 4}px`,
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

Bubble.displayName = 'Bubble';

export default Bubble;
