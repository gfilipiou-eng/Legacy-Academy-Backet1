import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import './bubbles.css';
import { useTranslation } from '../../translations';
import { Icons } from '../Icons';
import Bubble from './Bubble';
import { fetchBubbles, createBubble, deleteBubble } from '../../api';
import { unlockBubbleAudio, playBubbleKeySound, playBubbleBlowSound, playBubblePopSound } from './bubbleAudio';

const BubbleInputForm = ({ onBlow, isBlowing, t, onInputFocus }) => {
  const [newBubbleText, setNewBubbleText] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const fileInputRef = useRef(null);

  const handleSubmit = (e) => {
    e.preventDefault();
    onBlow(newBubbleText, selectedImage, () => {
      setNewBubbleText("");
      setSelectedImage(null);
    });
  };

  return (
    <div className="bubble-input-container">
      {selectedImage && (
        <div className="bubble-image-preview">
          <img src={URL.createObjectURL(selectedImage)} alt="Preview" />
          <button onClick={() => setSelectedImage(null)} type="button">
            <Icons.X className="w-4 h-4" />
          </button>
        </div>
      )}
      <form onSubmit={handleSubmit} className="bubble-form">
        <input
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          ref={fileInputRef}
          onChange={(e) => {
            if (e.target.files && e.target.files[0]) {
              setSelectedImage(e.target.files[0]);
            }
          }}
        />
        <button
          type="button"
          className="bubble-img-btn"
          onClick={() => fileInputRef.current?.click()}
          title="Add Image"
        >
          <Icons.Image className="w-5 h-5 text-white/75" />
        </button>
        <input
          type="text"
          placeholder={t('BUBBLES_PLACEHOLDER', "What's in your bubble?")}
          value={newBubbleText}
          onChange={(e) => {
            const nextVal = e.target.value;
            const isDelete = nextVal.length < newBubbleText.length;
            setNewBubbleText(nextVal);
            playBubbleKeySound(nextVal.length, isDelete);
          }}
          onFocus={(e) => {
            unlockBubbleAudio();
            onInputFocus?.();
            setTimeout(() => e.target?.scrollIntoView({ block: 'nearest' }), 120);
          }}
          maxLength={100}
          className="bubble-input"
        />
        <button
          type="submit"
          className="bubble-blow-btn"
          disabled={!newBubbleText.trim() || isBlowing}
        >
          {isBlowing ? '...' : (
            <>
              <span className="hidden sm:inline">{t('BUBBLES_BLOW_BTN', "Blow Bubble")}</span>
              <Icons.Send className="w-4 h-4 sm:hidden" />
            </>
          )}
        </button>
      </form>
      <div className="bubble-character-count">
        {newBubbleText.length}/100
      </div>
    </div>
  );
};

const BubbleSpace = ({ user: currentUser, onClose }) => {
  const { t } = useTranslation();
  const [bubbles, setBubbles] = useState([]);
  const [isBlowing, setIsBlowing] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);
  const containerRef = useRef(null);

  // Track visualViewport so the bottom input stays directly above the mobile keyboard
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

  const resyncViewportSoon = useCallback(() => {
    syncViewport();
    [80, 180, 320, 520].forEach((delay) => setTimeout(syncViewport, delay));
  }, [syncViewport]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';

    const vp = window.visualViewport;
    if (vp) {
      syncViewport();
      vp.addEventListener('resize', syncViewport);
      vp.addEventListener('scroll', syncViewport);
    }
    window.addEventListener('resize', syncViewport);

    const loadBubbles = async () => {
      try {
        const data = await fetchBubbles();
        const positionedBubbles = data.map(b => ({
          ...b,
          size: b.image ? (168 + Math.random() * 34) : (124 + Math.random() * 44)
        }));
        setBubbles(positionedBubbles);
      } catch (err) {
        console.error("Error loading bubbles:", err);
      }
    };

    loadBubbles();

    return () => {
      document.body.style.overflow = '';
      if (viewportFrameRef.current) cancelAnimationFrame(viewportFrameRef.current);
      if (vp) {
        vp.removeEventListener('resize', syncViewport);
        vp.removeEventListener('scroll', syncViewport);
      }
      window.removeEventListener('resize', syncViewport);
    };
  }, [syncViewport]);

  const handleDeleteBubble = async (id) => {
    setBubbles(prev => prev.filter(b => b._id !== id));
    try {
      await deleteBubble(id);
    } catch (err) {
      console.error("Error deleting bubble:", err);
    }
  };

  const handleBlowBubble = async (text, image, resetForm) => {
    if (!text.trim() || isBlowing) return;

    playBubbleBlowSound();
    setIsBlowing(true);

    const tempId = Date.now().toString();
    const bubbleSize = image ? (168 + Math.random() * 34) : (124 + Math.random() * 44);

    const optimisticBubble = {
      _id: tempId,
      text: text,
      image: image ? URL.createObjectURL(image) : "",
      fromUsername: currentUser?.username || "user",
      fromProfilePic: currentUser?.profilePic || "",
      creator: currentUser?._id,
      isOptimistic: true,
      size: bubbleSize
    };

    setBubbles(prev => [...prev, optimisticBubble]);
    resetForm();

    try {
      const newB = await createBubble(text, image);

      setBubbles(prev => prev.map(b => b._id === tempId ? {
        ...b,
        ...newB,
        _id: newB._id,
        isOptimistic: false
      } : b));
    } catch (err) {
      console.error("Error blowing bubble:", err);
      setBubbles(prev => prev.filter(b => b._id !== tempId));
    } finally {
      setIsBlowing(false);
    }
  };

  const handleBubbleClick = (bubble) => {
    playBubblePopSound();
    if (deleteMode) {
      if ((bubble.creator?._id || bubble.creator) === currentUser?._id) {
        handleDeleteBubble(bubble._id);
      }
      return;
    }

    setTimeout(() => {
      setBubbles(prev => prev.filter(b => b._id !== bubble._id));
    }, 240);
  };

  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/95 backdrop-blur-md bubble-space-overlay"
      ref={containerRef}
      style={viewportBounds ? { top: viewportBounds.top, height: viewportBounds.height, bottom: 'auto' } : undefined}
    >
      <div
        className="absolute right-4 sm:right-6 z-[60] flex flex-col gap-2.5"
        style={{ top: 'max(14px, env(safe-area-inset-top, 14px))' }}
      >
        <button
          className="bubble-close-btn min-w-[42px] min-h-[42px] touch-manipulation active:scale-95 transition-transform"
          style={{ position: 'static' }}
          onClick={onClose}
          title="Close"
          aria-label="Close"
        >
          <Icons.X className="w-5 h-5 text-white" />
        </button>
        <button
          className="bubble-close-btn min-w-[42px] min-h-[42px] touch-manipulation active:scale-95 transition-transform"
          style={{
            position: 'static',
            background: deleteMode ? '#dc2626' : 'rgba(255, 255, 255, 0.08)',
            border: deleteMode ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: 'none',
            color: 'white'
          }}
          onClick={() => setDeleteMode(!deleteMode)}
          title="Delete Mode"
          aria-label="Delete Mode"
        >
          <Icons.Trash className="w-5 h-5" />
        </button>
      </div>

      <div className="bubble-space-canvas" style={{ paddingTop: 'max(64px, calc(env(safe-area-inset-top, 0px) + 58px))' }}>
        <AnimatePresence>
          {bubbles.map((bubble, idx) => (
            <Bubble
              key={bubble._id}
              bubble={bubble}
              index={idx}
              currentUser={currentUser}
              size={bubble.size}
              isDeleteMode={deleteMode}
              onClick={() => handleBubbleClick(bubble)}
            />
          ))}
        </AnimatePresence>
      </div>

      <BubbleInputForm
        onBlow={handleBlowBubble}
        isBlowing={isBlowing}
        t={t}
        onInputFocus={resyncViewportSoon}
      />
    </div>
  );
};

export default BubbleSpace;
