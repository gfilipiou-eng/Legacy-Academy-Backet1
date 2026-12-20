import React, { useState, useEffect, useRef, useCallback } from 'react';
import './bubbles.css';
import { useTranslation } from '../../translations';
import { Icons } from '../Icons';
import Bubble from './Bubble';
import { fetchBubbles, createBubble, deleteBubble } from '../../api';
import { unlockBubbleAudio, playBubbleKeySound, playBubbleBlowSound, playBubblePopSound } from './bubbleAudio';

const BubbleInputForm = ({ onBlow, isBlowing, t, onInputFocus, user }) => {
  const [newBubbleText, setNewBubbleText] = useState('');
  const [selectedImage, setSelectedImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const fileInputRef = useRef(null);
  const inputRef = useRef(null);

  // Create & clean up object URL ONLY when selectedImage changes (fixes lag on every keystroke!)
  useEffect(() => {
    if (!selectedImage) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(selectedImage);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedImage]);

  const handleSubmit = useCallback((e) => {
    e.preventDefault();
    const trimmed = newBubbleText.trim();
    if (!trimmed && !selectedImage) return;
    if (isBlowing) return;
    onBlow(trimmed, selectedImage, previewUrl, () => {
      setNewBubbleText('');
      setSelectedImage(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    });
    // Keep keyboard smooth on desktop/mobile
    inputRef.current?.focus({ preventScroll: true });
  }, [newBubbleText, selectedImage, previewUrl, isBlowing, onBlow]);

  const charLen = newBubbleText.length;
  const inflateScale = Math.min(1.06, 0.72 + (charLen / 100) * 0.34);

  return (
    <div className="bubble-input-container">
      {/* Live inflating soap-bubble preview while typing */}
      {(charLen > 0 || previewUrl) && (
        <div className="bubble-live-preview-row" aria-hidden="true">
          <div
            className="bubble-live-orb"
            style={{ transform: `scale(${inflateScale})` }}
          >
            <span className="bubble-live-orb-glare" />
            {previewUrl ? (
              <img src={previewUrl} alt="" className="bubble-live-orb-img" />
            ) : (
              <span className="bubble-live-orb-text">{newBubbleText}</span>
            )}
          </div>
          <span className="bubble-live-hint">
            {charLen}/100
          </span>
        </div>
      )}

      {previewUrl && (
        <div className="bubble-image-preview">
          <img src={previewUrl} alt="Preview" />
          <button onClick={() => setSelectedImage(null)} type="button" aria-label="Remove image">
            <Icons.X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bubble-form">
        <input
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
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
          title={t('ADD_PHOTO', 'Add Image')}
          aria-label={t('ADD_PHOTO', 'Add Image')}
        >
          <Icons.Image className="w-5 h-5 text-white/80" />
        </button>

        <input
          ref={inputRef}
          type="text"
          placeholder={t('BUBBLES_PLACEHOLDER', "What's in your bubble?")}
          value={newBubbleText}
          onChange={(e) => {
            const nextVal = e.target.value;
            const isDelete = nextVal.length < newBubbleText.length;
            setNewBubbleText(nextVal);
            playBubbleKeySound(nextVal.length, isDelete);
          }}
          onFocus={() => {
            unlockBubbleAudio();
            onInputFocus?.();
          }}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="send"
          className="bubble-input"
        />

        <button
          type="submit"
          className="bubble-blow-btn"
          disabled={(!newBubbleText.trim() && !selectedImage) || isBlowing}
          aria-label={t('BUBBLES_BLOW_BTN', 'Blow Bubble')}
        >
          {isBlowing ? (
            <span className="bubble-btn-dot" />
          ) : (
            <>
              <span className="hidden sm:inline">{t('BUBBLES_BLOW_BTN', 'Blow Bubble')}</span>
              <Icons.Send className="w-4 h-4 sm:hidden" />
            </>
          )}
        </button>
      </form>
    </div>
  );
};

const computeBubbleSize = (text = '', hasImage = false, seed = 0) => {
  const len = String(text || '').length;
  const jitter = ((seed * 19) % 22);
  if (hasImage) return Math.min(204, 168 + jitter);
  if (len > 62) return Math.min(188, 162 + jitter);
  if (len > 28) return Math.min(168, 144 + jitter);
  return Math.min(150, 126 + jitter);
};

const BubbleSpace = ({ user: currentUser, onClose }) => {
  const { t } = useTranslation(currentUser);
  const [bubbles, setBubbles] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBlowing, setIsBlowing] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);
  const canvasRef = useRef(null);

  // Track visualViewport cleanly only when mobile keyboard opens
  const [viewportBounds, setViewportBounds] = useState(null);
  const viewportFrameRef = useRef(null);
  const baselineHeightRef = useRef(typeof window !== 'undefined' ? window.innerHeight : 0);

  const syncViewport = useCallback(() => {
    const vp = window.visualViewport;
    if (!vp) return;
    if (vp.height > baselineHeightRef.current) baselineHeightRef.current = vp.height;
    const isKb = (baselineHeightRef.current - vp.height) > 110;
    if (viewportFrameRef.current) cancelAnimationFrame(viewportFrameRef.current);
    viewportFrameRef.current = requestAnimationFrame(() => {
      setViewportBounds(isKb ? { top: vp.offsetTop, height: vp.height } : null);
    });
  }, []);

  const resyncViewportSoon = useCallback(() => {
    syncViewport();
    [80, 180, 320, 500].forEach((delay) => setTimeout(syncViewport, delay));
  }, [syncViewport]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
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
        const positioned = (Array.isArray(data) ? data : []).map((b, i) => ({
          ...b,
          clientKey: String(b._id || `srv-${i}`),
          isJustBlown: false,
          size: computeBubbleSize(b.text, Boolean(b.image), i + 1),
        }));
        setBubbles(positioned);
      } catch (err) {
        console.error('Error loading bubbles:', err);
      } finally {
        setIsLoading(false);
      }
    };

    loadBubbles();

    return () => {
      document.body.style.overflow = prevOverflow;
      if (viewportFrameRef.current) cancelAnimationFrame(viewportFrameRef.current);
      if (vp) {
        vp.removeEventListener('resize', syncViewport);
        vp.removeEventListener('scroll', syncViewport);
      }
      window.removeEventListener('resize', syncViewport);
    };
  }, [syncViewport]);

  const handleDeleteBubble = useCallback(async (id) => {
    setBubbles(prev => prev.filter(b => b._id !== id));
    try {
      await deleteBubble(id);
    } catch (err) {
      console.error('Error deleting bubble:', err);
    }
  }, []);

  const handleBlowBubble = useCallback(async (text, image, existingPreviewUrl, resetForm) => {
    if ((!text && !image) || isBlowing) return;

    playBubbleBlowSound();
    setIsBlowing(true);

    const clientKey = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticPreview = image ? (existingPreviewUrl || URL.createObjectURL(image)) : '';
    const bubbleSize = computeBubbleSize(text, Boolean(image), Math.floor(Math.random() * 100));

    const optimisticBubble = {
      _id: clientKey,
      clientKey, // STABLE React key so bubble NEVER remounts/flickers when server replies!
      text,
      image: optimisticPreview,
      fromUsername: currentUser?.username || 'user',
      fromProfilePic: currentUser?.profilePic || '',
      creator: currentUser?._id,
      isOptimistic: true,
      isJustBlown: true,
      createdAt: new Date().toISOString(),
      size: bubbleSize,
    };

    setBubbles(prev => [...prev, optimisticBubble]);
    resetForm();

    // Smooth scroll to reveal newly blown bubble
    requestAnimationFrame(() => {
      const el = canvasRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });

    try {
      const newB = await createBubble(text, image);
      setBubbles(prev => prev.map(b => (b.clientKey === clientKey ? {
        ...b,
        ...newB,
        _id: newB._id,
        image: newB.image || b.image,
        clientKey, // KEEP stable key!
        isOptimistic: false,
        isJustBlown: true,
        size: bubbleSize,
      } : b)));
    } catch (err) {
      console.error('Error blowing bubble:', err);
      setBubbles(prev => prev.filter(b => b.clientKey !== clientKey));
    } finally {
      setIsBlowing(false);
    }
  }, [isBlowing, currentUser]);

  const handleBubbleClick = useCallback((bubble) => {
    playBubblePopSound();
    const isOwner = String(bubble.creator?._id || bubble.creator) === String(currentUser?._id);

    if (deleteMode) {
      if (isOwner) {
        setTimeout(() => handleDeleteBubble(bubble._id), 240);
      }
      return;
    }

    setTimeout(() => {
      setBubbles(prev => prev.filter(b => (b.clientKey || b._id) !== (bubble.clientKey || bubble._id)));
    }, 300);
  }, [deleteMode, currentUser, handleDeleteBubble]);

  return (
    <div
      className="fixed inset-0 z-[9999] bubble-space-overlay"
      style={viewportBounds ? { top: viewportBounds.top, height: viewportBounds.height, bottom: 'auto' } : undefined}
    >
      {/* Clean top bar */}
      <header
        className="bubble-header"
        style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 12px))' }}
      >
        <div className="bubble-header-left">
          <div className="bubble-header-icon">
            <Icons.ThoughtBubble className="w-[18px] h-[18px] text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="bubble-header-title">{t('BUBBLES', 'Thought Bubbles')}</h2>
            <span className="bubble-header-sub tabular-nums">
              {bubbles.length} {bubbles.length === 1 ? 'bubble' : 'bubbles'}
            </span>
          </div>
        </div>

        <div className="bubble-header-actions">
          <button
            type="button"
            className={`bubble-action-btn ${deleteMode ? 'bubble-action-btn-danger' : ''}`}
            onClick={() => setDeleteMode(v => !v)}
            title={t('DELETE', 'Delete Mode')}
            aria-label={t('DELETE', 'Delete Mode')}
          >
            <Icons.Trash className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            className="bubble-action-btn"
            onClick={onClose}
            title={t('CLOSE', 'Close')}
            aria-label={t('CLOSE', 'Close')}
          >
            <Icons.X className="w-[19px] h-[19px]" />
          </button>
        </div>
      </header>

      {/* Atmospheric Floating Bubbles Canvas */}
      <div ref={canvasRef} className="bubble-space-canvas">
        {isLoading ? (
          <div className="bubble-empty-state">
            <Icons.Loader className="w-7 h-7 text-white/70" />
          </div>
        ) : bubbles.length === 0 ? (
          <div className="bubble-empty-state">
            <div className="bubble-empty-orb" aria-hidden="true" />
            <p className="bubble-empty-title">{t('BUBBLES_EMPTY', 'Blow the first bubble')}</p>
            <p className="bubble-empty-sub">{t('BUBBLES_PLACEHOLDER', "What's in your bubble?")}</p>
          </div>
        ) : (
          bubbles.map((bubble, idx) => (
            <Bubble
              key={bubble.clientKey || bubble._id}
              bubble={bubble}
              index={idx}
              currentUser={currentUser}
              size={bubble.size}
              isDeleteMode={deleteMode}
              onClick={handleBubbleClick}
            />
          ))
        )}
      </div>

      {/* Bottom Composer with Live Inflating Preview */}
      <BubbleInputForm
        onBlow={handleBlowBubble}
        isBlowing={isBlowing}
        t={t}
        onInputFocus={resyncViewportSoon}
        user={currentUser}
      />
    </div>
  );
};

export default BubbleSpace;
