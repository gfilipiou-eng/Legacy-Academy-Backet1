import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';

const Bubble = ({ bubble, index = 0, currentUser, onClick, size = 132, isDeleteMode = false }) => {
  const isOwner = (bubble.creator?._id || bubble.creator) === currentUser?._id;
  const [isNew] = useState(() => Date.now() - new Date(bubble.createdAt).getTime() < 5000);
  const [isPopping, setIsPopping] = useState(false);

  // Subtle deterministic organic drift & stagger so bubbles float naturally instead of sitting in a stiff grid
  const floatStyle = useMemo(() => {
    const seed = (index * 37 + (String(bubble._id || '').charCodeAt(0) || 13)) % 100;
    const duration = 5.4 + (seed % 26) / 10; // 5.4s .. 7.9s
    const delay = -((seed % 40) / 10);
    const staggerY = ((index % 3) - 1) * 10;
    return {
      '--float-duration': `${duration}s`,
      '--float-delay': `${delay}s`,
      marginTop: `${Math.max(0, staggerY + 6)}px`,
    };
  }, [bubble._id, index]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.72 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.25, transition: { duration: 0.2 } }}
      style={{ width: size, height: size, ...floatStyle }}
      className="bubble-float-wrapper"
    >
      <div
        className={`bubble-container ${isNew ? 'new-bubble-effect' : ''} ${isPopping ? 'bubble-popping' : ''} ${isDeleteMode && isOwner ? 'ring-2 ring-red-500' : ''} active:scale-95`}
        style={{
          width: '100%',
          height: '100%',
          cursor: 'pointer'
        }}
        onClick={() => {
          if (isPopping) return;
          if (!isDeleteMode) setIsPopping(true);
          onClick(bubble);
        }}
      >
        <div className="bubble-film-swirl" />
        <div className={`bubble-content ${bubble.image ? 'bubble-has-image' : ''}`}>
          <p className="bubble-text">{bubble.text}</p>
          {bubble.creator && (
            <div className="bubble-creator">
              {bubble.fromProfilePic || (bubble.creator && bubble.creator.profilePic) ? (
                <img src={bubble.fromProfilePic || bubble.creator.profilePic} alt="creator" className="bubble-avatar" />
              ) : (
                <div className="bubble-avatar" style={{ background: '#333' }} />
              )}
              <span className="bubble-username">@{bubble.fromUsername || (bubble.creator && bubble.creator.username) || 'user'}</span>
            </div>
          )}
          {bubble.image && (
            <div className="mt-1 w-[74%] flex items-center justify-center">
              <img src={bubble.image} alt="bubble" className="max-w-full max-h-[54px] object-contain rounded-lg" />
            </div>
          )}
        </div>
        <div className="bubble-glare" />
        <div className="bubble-glare-dot" />
      </div>
    </motion.div>
  );
};

export default Bubble;
