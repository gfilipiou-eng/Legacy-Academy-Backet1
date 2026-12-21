import { useState, useCallback, useRef, useEffect } from 'react';
import { playSound } from '../utils/sounds';

export const useTouchFeedback = (options = {}) => {
  const {
    sound = null,
    scaleDown = 0.95,
    duration = 150,
    onClick,
    disabled = false
  } = options;

  const [isPressed, setIsPressed] = useState(false);
  const isTouchRef = useRef(false);
  const timeoutRef = useRef(null);

  const cleanup = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const handleMouseDown = useCallback(() => {
    if (disabled) return;
    setIsPressed(true);
    isTouchRef.current = false;
    cleanup();
  }, [disabled, cleanup]);

  const handleMouseUp = useCallback(() => {
    setIsPressed(false);
  }, []);

  const handleMouseLeave = useCallback(() => {
    setIsPressed(false);
  }, []);

  const handleTouchStart = useCallback(() => {
    if (disabled) return;
    setIsPressed(true);
    isTouchRef.current = true;
    cleanup();

    if (sound) {
      playSound(sound);
    }
  }, [disabled, sound, cleanup]);

  const handleTouchEnd = useCallback(() => {
    setIsPressed(false);
    cleanup();
    timeoutRef.current = setTimeout(() => {
      isTouchRef.current = false;
      timeoutRef.current = null;
    }, 350);
  }, [cleanup]);

  const handleClick = useCallback((e) => {
    if (disabled) return;

    if (!isTouchRef.current && sound) {
      playSound(sound);
    }

    if (onClick) {
      onClick(e);
    }
  }, [disabled, sound, onClick]);

  const transform = isPressed ? `scale(${scaleDown})` : undefined;
  const transition = `transform ${duration}ms cubic-bezier(0.4, 0, 0.2, 1)`;

  return {
    handlers: {
      onMouseDown: handleMouseDown,
      onMouseUp: handleMouseUp,
      onMouseLeave: handleMouseLeave,
      onTouchStart: handleTouchStart,
      onTouchEnd: handleTouchEnd,
      onClick: handleClick,
    },
    styles: {
      WebkitTapHighlightColor: 'transparent',
      WebkitTouchCallout: 'none',
      WebkitUserSelect: 'none',
      userSelect: 'none',
      transform,
      transition,
    },
    isPressed,
    isTouch: isTouchRef.current,
    cleanup
  };
};

export default useTouchFeedback;
