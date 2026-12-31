import React, { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
import { createPortal } from 'react-dom';
import axios from './api';
import socket from './socket';
import { Icons } from './components/Icons';
import { VoiceNotePlayer } from './components/VoiceNotePlayer';
import { useTranslation } from './translations';
import ImageLightbox from './components/ImageLightbox';
import VerifiedBadge from './components/VerifiedBadge';
import EmojiReactionTray from './components/EmojiReactionTray';
import { playCyberSFX } from './utils/sounds';
import {
  requestMicStream,
  createSafeMediaRecorder,
  createAudioBlob,
  getAudioFilename,
  releaseMicStream,
  showMicError,
} from './utils/mic';

const BASE_URL = axios.defaults.baseURL.replace('/api', '');
const REACTION_EMOJIS = ['❤️', '🔥', '😂', '😮', '👏', '💯'];
const QUICK_EMOJIS = ['🔥', '💯', '❤️', '👏', '😂', '😮', '⚡', '🙌'];

const isSameId = (a, b) => {
  if (!a || !b) return false;
  const sA = typeof a === 'object' ? (a._id || a.id) : a;
  const sB = typeof b === 'object' ? (b._id || b.id) : b;
  if (!sA || !sB) return false;
  return String(sA) === String(sB);
};

const resolveMediaUrl = (path, width = null, isAvatar = false) => {
  if (!path) return '';
  let url = path;
  if (!path.startsWith('http') && !path.startsWith('blob:')) {
    url = `${BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
  }

  if (url.includes('cloudinary.com') && url.includes('/upload/')) {
    const parts = url.split('/upload/');
    if (!parts[1].startsWith('c_') && !parts[1].startsWith('w_')) {
      const isVideo = url.includes('/video/upload/');
      let transform = '';

      if (isAvatar && isVideo) {
        transform = `w_320,h_320,c_fill,so_0,eo_3,q_auto:good,f_webp,fl_animated`;
        parts[1] = parts[1].replace(/\.(mp4|mov|webm|m4v)$/i, '.webp');
      } else if (isAvatar) {
        transform = `w_320,h_320,c_fill,g_face,q_auto:good,f_auto`;
      } else if (width && !isNaN(width)) {
        transform = `w_${width},c_limit,q_auto:good,${isVideo ? 'vc_auto' : 'f_auto'}`;
      } else {
        transform = isVideo
          ? `c_limit,w_1920,q_auto:good,vc_auto`
          : `c_limit,w_2560,q_auto:good,f_auto`;
      }
      url = `${parts[0]}/upload/${transform}/${parts[1]}`;
    }
  }
  return url;
};

const formatDate = (dateString, t, lang) => {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffInSeconds = Math.floor((now - date) / 1000);
    const isGreek = lang === 'el' || lang === 'cy';

    if (diffInSeconds < 60) return isGreek ? 'Τώρα' : 'now';
    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) return isGreek ? `${diffInMinutes}λ` : `${diffInMinutes}m`;
    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return isGreek ? `${diffInHours}ώ` : `${diffInHours}h`;
    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays < 7) return isGreek ? `${diffInDays}μ` : `${diffInDays}d`;

    const locale = isGreek ? 'el-GR' : (lang === 'de' ? 'de-DE' : 'en-US');
    return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  } catch (e) {
    return '';
  }
};

const renderRichText = (text, onMentionClick, onHashtagClick) => {
  if (!text) return null;
  const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+)/g;
  const parts = String(text).split(urlRegex);
  return parts.map((part, i) => {
    if (part.match(urlRegex)) {
      const href = part.startsWith('http') ? part : `https://${part}`;
      const cleanDisplay = part.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42) + (part.length > 48 ? '…' : '');
      return (
        <a
          key={`u-${i}`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-[#d4af37] hover:underline break-all"
        >
          {cleanDisplay}
        </a>
      );
    }
    const tagRegex = /([#@][\p{L}\p{N}_.]+)/gu;
    return part.split(tagRegex).map((sub, j) => {
      if (sub.startsWith('@')) {
        const uname = sub.slice(1);
        return (
          <button
            key={`m-${i}-${j}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMentionClick?.(uname);
            }}
            className="text-[#d4af37] font-semibold hover:underline cursor-pointer inline"
          >
            {sub}
          </button>
        );
      }
      if (sub.startsWith('#')) {
        return (
          <button
            key={`h-${i}-${j}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onHashtagClick?.(sub);
            }}
            className="text-[#d4af37] font-normal sm:hover:underline cursor-pointer inline"
          >
            {sub}
          </button>
        );
      }
      return <React.Fragment key={`t-${i}-${j}`}>{sub}</React.Fragment>;
    });
  });
};

const ProfileAvatarBase = ({ user }) => {
  if (!user) return <div className="w-full h-full rounded-full bg-neutral-800" />;
  const url = user.profilePic || user.authorProfilePic;
  const name = user.username || user.authorName || 'Agent';

  const rawIsVideo = url && (url.match(/\.(mp4|mov|webm)($|\?)/i) || url.includes('/video/upload/'));
  const mediaUrl = url ? resolveMediaUrl(url, 256, true) : null;

  if (rawIsVideo && mediaUrl) {
    return (
      <video
        src={mediaUrl}
        className="w-full h-full object-cover"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
      />
    );
  }
  return (
    <img
      src={mediaUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=222&color=fff`}
      className="w-full h-full object-cover"
      alt={name}
      onError={(e) => {
        e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=222&color=fff`;
      }}
    />
  );
};

const ProfileAvatar = memo(ProfileAvatarBase);

const getReactionTotal = (reactions) => {
  if (!reactions || typeof reactions !== 'object') return 0;
  return Object.values(reactions).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
};

const getUserReaction = (reactions, userId) => {
  if (!reactions || typeof reactions !== 'object' || !userId) return null;
  for (const [emoji, list] of Object.entries(reactions)) {
    if (Array.isArray(list) && list.some(id => String(id) === String(userId))) return emoji;
  }
  return null;
};

const CommentView = ({
  postId,
  initialPost = null,
  focusCommentId = null,
  user: currentUser,
  onClose,
  onViewProfile,
  onHashtagClick,
  onPostUpdated,
  allUsers,
  readOnly = true
}) => {
  const { t, lang } = useTranslation(currentUser);
  const [post, setPost] = useState(initialPost);
  const [loading, setLoading] = useState(!initialPost);
  const [errorMsg, setErrorMsg] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editText, setEditText] = useState('');
  const [activeMenuId, setActiveMenuId] = useState(null);
  const [zoomImage, setZoomImage] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const [highlightCommentId, setHighlightCommentId] = useState(null);
  const focusedCommentRef = useRef(null);
  const scrollRef = useRef(null);

  // Enhanced IG / FB / Threads states
  const [sortMode, setSortMode] = useState('top'); // 'top' | 'newest' | 'oldest' | 'author' | 'voice'
  const [replyTarget, setReplyTarget] = useState(null); // { rootId, commentId, username }
  const [expandedThreads, setExpandedThreads] = useState({});
  const [reactPicker, setReactPicker] = useState({ id: null, anchorEl: null }); // { id: 'post' | commentId, anchorEl }
  const [translatedMap, setTranslatedMap] = useState({});
  const [translatingMap, setTranslatingMap] = useState({});
  const [heartBurstId, setHeartBurstId] = useState(null);
  const [showEmojiBar, setShowEmojiBar] = useState(true);
  const lastTapRef = useRef({});

  // Comment composer state
  const [commentText, setCommentText] = useState('');
  const [commentAudio, setCommentAudio] = useState(null);
  const [isRecordingComment, setIsRecordingComment] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const commentStreamRef = useRef(null);
  const commentRecorderRef = useRef(null);
  const discardRef = useRef(false);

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

  const resyncViewportSoon = useCallback(() => {
    syncViewport();
    [80, 180, 320, 520].forEach((delay) => setTimeout(syncViewport, delay));
  }, [syncViewport]);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(prev => (prev === msg ? '' : prev)), 2200);
  }, []);

  const postRef = useRef(post);
  useEffect(() => { postRef.current = post; }, [post]);

  const updateLocalAndParentPost = useCallback((updater) => {
    const prev = postRef.current;
    if (!prev) return;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    if (!next) return;
    postRef.current = next;
    setPost(next);
    if (onPostUpdated) onPostUpdated(next);
  }, [onPostUpdated]);

  const fetchPost = useCallback(async () => {
    try {
      setErrorMsg(null);
      let res;
      try {
        res = await axios.get(`/posts/find/${postId}`);
      } catch (firstErr) {
        if (firstErr?.response?.status === 404) {
          res = await axios.get(`/posts/${postId}`);
        } else {
          throw firstErr;
        }
      }
      if (res?.data) {
        setPost(res.data);
        onPostUpdated?.(res.data);
      }
    } catch (e) {
      console.error('Failed to fetch post for comments', e);
      if (!initialPost) setErrorMsg(t('POST_NOT_FOUND') || 'Post unavailable');
    } finally {
      setLoading(false);
    }
  }, [postId, initialPost, onPostUpdated, t]);

  useEffect(() => {
    if (!postId) return undefined;
    if (!initialPost) {
      setLoading(true);
      setPost(null);
    } else {
      setPost(initialPost);
      setLoading(false);
    }
    fetchPost();

    socket.emit('join', postId);

    const handleCommentsSync = (data) => {
      if (String(data.postId) === String(postId)) {
        updateLocalAndParentPost(prev => (prev ? { ...prev, comments: data.comments } : prev));
      }
    };
    const handlePostLiked = (data) => {
      if (String(data.postId) === String(postId)) {
        updateLocalAndParentPost(prev => (prev ? { ...prev, likes: data.likes, dislikes: data.dislikes } : prev));
      }
    };
    const handlePostReacted = (data) => {
      if (String(data.postId) === String(postId)) {
        updateLocalAndParentPost(prev => (prev ? { ...prev, reactions: data.reactions } : prev));
      }
    };
    const handlePostSaved = (data) => {
      if (String(data.postId) === String(postId)) {
        updateLocalAndParentPost(prev => (prev ? { ...prev, saves: data.saves } : prev));
      }
    };
    const handlePostReposted = (data) => {
      if (String(data.postId) === String(postId)) {
        updateLocalAndParentPost(prev => (prev ? { ...prev, reposts: data.reposts } : prev));
      }
    };

    socket.on('comment.added', handleCommentsSync);
    socket.on('comment.updated', handleCommentsSync);
    socket.on('comment.deleted', handleCommentsSync);
    socket.on('post.liked', handlePostLiked);
    socket.on('post.reacted', handlePostReacted);
    socket.on('post.saved', handlePostSaved);
    socket.on('post.reposted', handlePostReposted);

    return () => {
      socket.off('comment.added', handleCommentsSync);
      socket.off('comment.updated', handleCommentsSync);
      socket.off('comment.deleted', handleCommentsSync);
      socket.off('post.liked', handlePostLiked);
      socket.off('post.reacted', handlePostReacted);
      socket.off('post.saved', handlePostSaved);
      socket.off('post.reposted', handlePostReposted);
    };
  }, [postId]);

  // Notification deep-link: jump straight to the exact comment and highlight it.
  useEffect(() => {
    if (!focusCommentId || !post) return undefined;
    const wanted = String(focusCommentId);
    if (focusedCommentRef.current === wanted) return undefined;
    const list = Array.isArray(post.comments) ? post.comments : [];
    const target = list.find(c => String(c._id) === wanted);
    if (!target) return undefined;
    focusedCommentRef.current = wanted;
    const rootId = target.parentCommentId ? String(target.parentCommentId) : String(target._id);
    setExpandedThreads(prev => (prev[rootId] ? prev : { ...prev, [rootId]: true }));
    setHighlightCommentId(wanted);

    let raf = 0;
    const timers = [];
    const tryScroll = (attempt) => {
      const el = document.getElementById(`comment-${wanted}`);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (attempt < 10) timers.push(setTimeout(() => tryScroll(attempt + 1), 150));
    };
    raf = requestAnimationFrame(() => tryScroll(0));
    const clearHighlight = setTimeout(() => setHighlightCommentId(null), 3600);
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      clearTimeout(clearHighlight);
    };
  }, [focusCommentId, post]);

  const handleTogglePostLike = async () => {
    if (readOnly || !currentUser?._id || !post) return;
    const uid = String(currentUser._id);
    const hasLiked = (post.likes || []).some(id => String(id) === uid);
    playCyberSFX?.(hasLiked ? 'click' : 'cyber_comment');

    updateLocalAndParentPost(prev => {
      const likes = Array.isArray(prev.likes) ? prev.likes.map(String) : [];
      const nextLikes = hasLiked ? likes.filter(id => id !== uid) : [...likes, uid];
      const nextDislikes = (prev.dislikes || []).filter(id => String(id) !== uid);
      return { ...prev, likes: nextLikes, dislikes: nextDislikes };
    });

    try {
      const res = await axios.put(`/posts/${postId}/like`);
      if (Array.isArray(res.data?.likes)) {
        updateLocalAndParentPost(prev => ({ ...prev, likes: res.data.likes, dislikes: res.data.dislikes || prev.dislikes }));
      }
    } catch (e) {
      console.error('Like error', e);
    }
  };

  const handleTogglePostDislike = async () => {
    if (readOnly || !currentUser?._id || !post) return;
    const uid = String(currentUser._id);
    const hasDisliked = (post.dislikes || []).some(id => String(id) === uid);
    playCyberSFX?.(hasDisliked ? 'click' : 'cyber_dislike');

    updateLocalAndParentPost(prev => {
      const dislikes = Array.isArray(prev.dislikes) ? prev.dislikes.map(String) : [];
      const nextDislikes = hasDisliked ? dislikes.filter(id => id !== uid) : [...dislikes, uid];
      const nextLikes = (prev.likes || []).filter(id => String(id) !== uid);
      return { ...prev, likes: nextLikes, dislikes: nextDislikes };
    });

    try {
      const res = await axios.put(`/posts/${postId}/dislike`);
      if (Array.isArray(res.data?.dislikes)) {
        updateLocalAndParentPost(prev => ({ ...prev, likes: res.data.likes || prev.likes, dislikes: res.data.dislikes }));
      }
    } catch (e) {
      console.error('Dislike error', e);
    }
  };

  const handleTogglePostReaction = async (emoji) => {
    if (readOnly || !currentUser?._id || !post) return;
    setReactPicker({ id: null, anchorEl: null });
    playCyberSFX?.('cyber_comment');
    const uid = String(currentUser._id);

    updateLocalAndParentPost(prev => {
      const reactions = { ...(prev.reactions || {}) };
      const currentList = Array.isArray(reactions[emoji]) ? reactions[emoji].map(String) : [];
      const had = currentList.includes(uid);
      for (const key of Object.keys(reactions)) {
        if (Array.isArray(reactions[key])) {
          reactions[key] = reactions[key].map(String).filter(id => id !== uid);
          if (reactions[key].length === 0) delete reactions[key];
        }
      }
      if (!had) reactions[emoji] = [...(reactions[emoji] || []), uid];
      return { ...prev, reactions };
    });

    try {
      const res = await axios.post(`/posts/${postId}/react`, { emoji });
      if (res.data?.reactions) {
        updateLocalAndParentPost(prev => ({ ...prev, reactions: res.data.reactions }));
      }
    } catch (e) {
      console.error('Post react error', e);
    }
  };

  const handleTogglePostSave = async () => {
    if (readOnly || !currentUser?._id || !post) return;
    const uid = String(currentUser._id);
    const hasSaved = (post.saves || []).some(id => String(id) === uid);
    playCyberSFX?.('click');

    updateLocalAndParentPost(prev => {
      const saves = Array.isArray(prev.saves) ? prev.saves.map(String) : [];
      return { ...prev, saves: hasSaved ? saves.filter(id => id !== uid) : [...saves, uid] };
    });
    showToast(hasSaved ? t('REMOVED_SAVED', 'Removed from saved') : t('SAVED_POST', 'Saved'));

    try {
      const res = await axios.post(`/posts/${postId}/save`);
      if (Array.isArray(res.data?.saves)) {
        updateLocalAndParentPost(prev => ({ ...prev, saves: res.data.saves }));
      }
    } catch (e) {
      console.error('Save error', e);
    }
  };

  const handleTogglePostRepost = async () => {
    if (readOnly || !currentUser?._id || !post) return;
    const uid = String(currentUser._id);
    const hasReposted = (post.reposts || []).some(id => String(id) === uid);
    playCyberSFX?.('cyber_comment');

    updateLocalAndParentPost(prev => {
      const reposts = Array.isArray(prev.reposts) ? prev.reposts.map(String) : [];
      return { ...prev, reposts: hasReposted ? reposts.filter(id => id !== uid) : [...reposts, uid] };
    });

    try {
      const res = await axios.post(`/posts/${postId}/repost`);
      if (Array.isArray(res.data?.reposts)) {
        updateLocalAndParentPost(prev => ({ ...prev, reposts: res.data.reposts }));
      }
    } catch (e) {
      console.error('Repost error', e);
    }
  };

  const handleSharePost = async () => {
    const shareUrl = `${window.location.origin}/?postId=${postId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post?.author?.username || 'Legacy', text: post?.desc || '', url: shareUrl });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showToast(t('COPIED', 'Link copied'));
      }
      if (!readOnly && currentUser?._id) {
        axios.post(`/posts/${postId}/share`).catch(() => {});
      }
    } catch (e) {
      if (e?.name !== 'AbortError' && navigator.clipboard) {
        navigator.clipboard.writeText(shareUrl).then(() => showToast(t('COPIED', 'Link copied'))).catch(() => {});
      }
    }
  };

  const handleToggleCommentLike = async (commentId) => {
    if (readOnly || !currentUser?._id) return;
    const uid = String(currentUser._id);
    playCyberSFX?.('cyber_comment');

    updateLocalAndParentPost(prev => ({
      ...prev,
      comments: (prev.comments || []).map(c => {
        if (String(c._id) !== String(commentId)) return c;
        const likes = Array.isArray(c.likes) ? c.likes.map(String) : [];
        const hasLiked = likes.includes(uid);
        return { ...c, likes: hasLiked ? likes.filter(id => id !== uid) : [...likes, uid] };
      })
    }));

    try {
      const res = await axios.post(`/posts/${postId}/comment/${commentId}/like`);
      if (Array.isArray(res.data)) {
        updateLocalAndParentPost(prev => ({ ...prev, comments: res.data }));
      }
    } catch (e) {
      console.error('Comment like failed', e);
    }
  };

  const handleToggleCommentReaction = async (commentId, emoji) => {
    if (readOnly || !currentUser?._id) return;
    setReactPicker({ id: null, anchorEl: null });
    const uid = String(currentUser._id);
    playCyberSFX?.('click');

    updateLocalAndParentPost(prev => ({
      ...prev,
      comments: (prev.comments || []).map(c => {
        if (String(c._id) !== String(commentId)) return c;
        const reactions = { ...(c.reactions || {}) };
        const currentList = Array.isArray(reactions[emoji]) ? reactions[emoji].map(String) : [];
        const had = currentList.includes(uid);
        for (const key of Object.keys(reactions)) {
          if (Array.isArray(reactions[key])) {
            reactions[key] = reactions[key].map(String).filter(id => id !== uid);
            if (reactions[key].length === 0) delete reactions[key];
          }
        }
        if (!had) reactions[emoji] = [...(reactions[emoji] || []), uid];
        return { ...c, reactions };
      })
    }));

    try {
      const res = await axios.post(`/posts/${postId}/comment/${commentId}/react`, { emoji });
      if (Array.isArray(res.data)) {
        updateLocalAndParentPost(prev => ({ ...prev, comments: res.data }));
      }
    } catch (e) {
      console.error('Comment react failed', e);
    }
  };

  const handleToggleCommentPin = async (commentId) => {
    if (readOnly || !currentUser?._id) return;
    playCyberSFX?.('success');

    updateLocalAndParentPost(prev => ({
      ...prev,
      comments: (prev.comments || []).map(c => {
        if (String(c._id) === String(commentId)) return { ...c, isPinned: !c.isPinned };
        return { ...c, isPinned: false };
      })
    }));

    try {
      const res = await axios.post(`/posts/${postId}/comment/${commentId}/pin`);
      if (Array.isArray(res.data)) {
        updateLocalAndParentPost(prev => ({ ...prev, comments: res.data }));
      }
    } catch (e) {
      console.error('Comment pin failed', e);
    }
  };

  const handleTranslateComment = async (commentId, text) => {
    if (!text || translatingMap[commentId]) return;
    if (translatedMap[commentId]) {
      setTranslatedMap(prev => {
        const copy = { ...prev };
        delete copy[commentId];
        return copy;
      });
      return;
    }
    setTranslatingMap(prev => ({ ...prev, [commentId]: true }));
    try {
      const res = await axios.post('/posts/translate', { text, lang });
      if (res.data?.translatedText) {
        setTranslatedMap(prev => ({ ...prev, [commentId]: res.data.translatedText }));
      }
    } catch (e) {
      console.error('Comment translate failed', e);
    } finally {
      setTranslatingMap(prev => ({ ...prev, [commentId]: false }));
    }
  };

  const handleEdit = async (commentId, newText) => {
    if (!newText.trim()) return;
    updateLocalAndParentPost(prev => ({
      ...prev,
      comments: (prev.comments || []).map(c =>
        String(c._id) === String(commentId) ? { ...c, text: newText.trim(), editedAt: new Date().toISOString() } : c
      )
    }));
    setEditingCommentId(null);
    try {
      const res = await axios.put(`/posts/${postId}/comment/${commentId}`, { text: newText.trim() });
      if (Array.isArray(res.data)) {
        updateLocalAndParentPost(prev => ({ ...prev, comments: res.data }));
      }
    } catch (e) {
      alert(t('ERROR_UPDATING') || 'Update failed.');
      fetchPost();
    }
  };

  const handleDelete = async (commentId) => {
    updateLocalAndParentPost(prev => ({
      ...prev,
      comments: (prev.comments || []).filter(c => String(c._id) !== String(commentId) && String(c.parentCommentId) !== String(commentId))
    }));
    try {
      await axios.delete(`/posts/${postId}/comment/${commentId}`);
      showToast(t('DELETED', 'Deleted'));
    } catch (e) {
      alert(t('ERROR_DELETING') || 'Deletion failed.');
      fetchPost();
    }
  };

  const submitComment = async (formData) => {
    if (isSending) return;
    playCyberSFX?.('cyber_comment');
    if (replyTarget?.rootId) {
      formData.append('parentCommentId', replyTarget.rootId);
      if (replyTarget.username) formData.append('replyToUsername', replyTarget.username);
      setExpandedThreads(prev => ({ ...prev, [replyTarget.rootId]: true }));
    }

    try {
      setIsSending(true);
      const res = await axios.post(`/posts/${postId}/comment`, formData);
      setCommentText('');
      setCommentAudio(null);
      setReplyTarget(null);
      if (Array.isArray(res.data)) {
        updateLocalAndParentPost(prev => ({ ...prev, comments: res.data }));
      } else {
        await fetchPost();
      }
    } catch (e) {
      console.error('Failed to send comment', e);
      alert(t('POST_FAILED') || 'Failed to send comment');
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (!commentText.trim()) return;
    const fd = new FormData();
    fd.append('text', commentText.trim());
    submitComment(fd);
  };

  const handleAudioSubmit = () => {
    if (!commentAudio) return;
    const fd = new FormData();
    fd.append('file', commentAudio, getAudioFilename(commentAudio));
    if (commentText.trim()) fd.append('text', commentText.trim());
    submitComment(fd);
  };

  const stopRecording = (shouldDiscard = false) => {
    discardRef.current = shouldDiscard;
    if (commentRecorderRef.current && commentRecorderRef.current.state === 'recording') {
      commentRecorderRef.current.stop();
    } else {
      if (commentStreamRef.current) {
        releaseMicStream(commentStreamRef.current);
        commentStreamRef.current = null;
      } else {
        releaseMicStream(null);
      }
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
      recorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        releaseMicStream(stream);
        if (commentStreamRef.current === stream) commentStreamRef.current = null;
        if (discardRef.current || chunks.length === 0) {
          setCommentAudio(null);
        } else {
          setCommentAudio(createAudioBlob(chunks, recorder, mimeType));
        }
        setIsRecordingComment(false);
      };
      recorder.start(250);
      setIsRecordingComment(true);
      setTimeout(() => {
        if (commentRecorderRef.current?.state === 'recording') stopRecording();
      }, 60000);
    } catch (e) {
      releaseMicStream(stream);
      if (commentStreamRef.current === stream) commentStreamRef.current = null;
      setIsRecordingComment(false);
      showMicError(e, t);
    }
  };

  const toggleCommentRecording = () => {
    if (isRecordingComment) stopRecording();
    else startCommentRecording();
  };

  const triggerDoubleTapLike = (key, onLikeAction) => {
    const now = Date.now();
    const prevTap = lastTapRef.current[key] || 0;
    lastTapRef.current[key] = now;
    if (now - prevTap < 280) {
      lastTapRef.current[key] = 0;
      setHeartBurstId(key);
      setTimeout(() => setHeartBurstId(curr => (curr === key ? null : curr)), 650);
      onLikeAction();
    }
  };

  // Build threaded structure (IG / Threads / FB style)
  const { rootComments, repliesByParent, hasAuthorReplies, hasVoiceNotes } = useMemo(() => {
    const all = Array.isArray(post?.comments) ? post.comments : [];
    const postAuthId = String(post?.author?._id || post?.authorId || post?.author || '');
    const commentIds = new Set(all.map(c => String(c._id)));
    const roots = [];
    const byParent = {};

    all.forEach(c => {
      const pId = c.parentCommentId ? String(c.parentCommentId) : null;
      if (pId && commentIds.has(pId)) {
        if (!byParent[pId]) byParent[pId] = [];
        byParent[pId].push(c);
      } else {
        roots.push(c);
      }
    });

    Object.keys(byParent).forEach(k => {
      byParent[k].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    });

    const authorPresent = all.some(c => String(c.authorId || c.user?._id || c.userId) === postAuthId);
    const voicePresent = all.some(c => !!c.audioUrl);

    let filteredRoots = [...roots];
    if (sortMode === 'author') {
      filteredRoots = roots.filter(r =>
        String(r.authorId || r.user?._id || r.userId) === postAuthId ||
        (byParent[String(r._id)] || []).some(rep => String(rep.authorId || rep.user?._id || rep.userId) === postAuthId)
      );
    } else if (sortMode === 'voice') {
      filteredRoots = roots.filter(r =>
        !!r.audioUrl || (byParent[String(r._id)] || []).some(rep => !!rep.audioUrl)
      );
    }

    const scoreComment = (c) => {
      const likesCnt = Array.isArray(c.likes) ? c.likes.length : 0;
      const reactCnt = getReactionTotal(c.reactions);
      const replyCnt = (byParent[String(c._id)] || []).length;
      return likesCnt * 2 + reactCnt * 2 + replyCnt * 3;
    };

    filteredRoots.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      if (sortMode === 'newest') return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      if (sortMode === 'oldest') return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
      const diff = scoreComment(b) - scoreComment(a);
      if (diff !== 0) return diff;
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

    return {
      rootComments: filteredRoots,
      repliesByParent: byParent,
      hasAuthorReplies: authorPresent,
      hasVoiceNotes: voicePresent
    };
  }, [post?.comments, post?.author, sortMode]);

  const shell = (content) => createPortal(
    <div
      className="comment-view fixed inset-0 z-[9999] flex flex-col bg-[var(--app-bg,#000000)] text-[var(--app-text,#f3f5f7)] touch-manipulation overscroll-contain"
      style={{
        isolation: 'isolate',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        ...(viewportBounds ? { top: viewportBounds.top, height: viewportBounds.height, bottom: 'auto' } : {})
      }}
      onClick={() => setReactPicker({ id: null, anchorEl: null })}
    >
      {content}
      <ImageLightbox src={zoomImage} onClose={() => setZoomImage(null)} alt="Post media" />
    </div>,
    document.body
  );

  if (loading) {
    return shell(
      <div className="flex-1 flex items-center justify-center px-6">
        <div className="flex items-center gap-2.5 text-[var(--app-secondary,#777777)] font-medium text-sm">
          <Icons.Loader className="w-5 h-5 text-[#d4af37]" />
          <span>{t('LOADING', 'Loading...')}</span>
        </div>
      </div>
    );
  }

  if (!post) {
    return shell(
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <Icons.XCircle className="w-14 h-14 text-red-500 mb-4" />
        <h2 className="text-[var(--app-text,#ffffff)] font-bold text-lg mb-2">{t('POST_NOT_FOUND', 'Post not found')}</h2>
        <p className="text-[var(--app-secondary,#777777)] text-sm max-w-xs">{errorMsg || t('POST_NOT_FOUND')}</p>
        <button type="button" onClick={onClose} className="mt-6 px-6 py-2.5 rounded-full bg-[var(--app-text,#ffffff)] text-[var(--app-bg,#000000)] font-semibold text-sm touch-manipulation">
          {t('BACK_TO_HQ', 'Back')}
        </button>
      </div>
    );
  }

  const postAuthorId = String(post.author?._id || post.authorId || post.author || post.user || '');
  const foundPostAuthorInAllUsers = (allUsers || []).find(u => String(u._id) === postAuthorId);
  const mergedPostAuthor = foundPostAuthorInAllUsers
    ? {
        ...(post.author || {}),
        username: post.author?.username || foundPostAuthorInAllUsers.username,
        profilePic: post.author?.profilePic || foundPostAuthorInAllUsers.profilePic,
        settings: { ...(post.author?.settings || {}), ...(foundPostAuthorInAllUsers.settings || {}) },
        role: foundPostAuthorInAllUsers.role || post.author?.role || post.authorRole
      }
    : (post.author || { username: post.authorName, profilePic: post.authorProfilePic, settings: post.authorSettings, role: post.authorRole });
  const mergedPostFounder = (mergedPostAuthor?.role || post.authorRole) === 'Founder';
  const postShowBadge = mergedPostFounder ? true : (mergedPostAuthor?.settings?.showBadge !== false);
  const isPostOwner = currentUser?._id && String(currentUser._id) === postAuthorId;
  const canPinComments = isPostOwner || currentUser?.role === 'Founder';

  const hasLikedPost = (post.likes || []).some(id => String(id) === String(currentUser?._id));
  const hasDislikedPost = (post.dislikes || []).some(id => String(id) === String(currentUser?._id));
  const hasRepostedPost = (post.reposts || []).some(id => String(id) === String(currentUser?._id));
  const hasSavedPost = (post.saves || []).some(id => String(id) === String(currentUser?._id));
  const userPostReaction = getUserReaction(post.reactions, currentUser?._id);
  const postReactionEntries = Object.entries(post.reactions || {}).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
  const totalPostReactions = postReactionEntries.reduce((sum, [, arr]) => sum + arr.length, 0);

  const resolveCommentAuthor = (c) => {
    const cAuthId = String(c.user?._id || c.userId || c.authorId || '');
    const isSelf = currentUser?._id && cAuthId === String(currentUser._id);
    const found = (allUsers || []).find(u => String(u._id) === cAuthId);
    const baseUser = isSelf ? currentUser : (found || c.user || {});
    const merged = {
      ...(c.user || {}),
      ...baseUser,
      _id: found?._id || baseUser._id || cAuthId,
      username: found?.username || baseUser?.username || c.authorName,
      profilePic: found?.profilePic || baseUser?.profilePic || c.authorProfilePic,
      settings: {
        ...(c.user?.settings || {}),
        ...(found?.settings || {}),
        ...(isSelf ? (currentUser?.settings || {}) : {}),
      },
      role: (isSelf ? currentUser?.role : null) || found?.role || c.user?.role || c.authorRole
    };
    const isFounder = String(merged?.role || '').toLowerCase() === 'founder';
    return {
      commentAuthorId: cAuthId,
      mergedCommentAuthor: merged,
      isFounder,
      showBadge: isFounder ? true : (merged?.settings?.showBadge !== false),
      isPostAuthor: cAuthId && cAuthId === postAuthorId
    };
  };

  const renderCommentNode = (c, { isReply = false, rootId = null, hasConnectorBelow = false } = {}) => {
    const { commentAuthorId, mergedCommentAuthor, isFounder, showBadge, isPostAuthor } = resolveCommentAuthor(c);
    const isCommentAuthor = String(commentAuthorId) === String(currentUser?._id);
    const canEdit = isCommentAuthor || currentUser?.role === 'Founder';
    const canDelete = isCommentAuthor || isPostOwner || currentUser?.role === 'Founder';
    const authorName = mergedCommentAuthor.username || c.authorName || 'Agent';
    const likedByMe = Array.isArray(c.likes) && c.likes.some(id => String(id) === String(currentUser?._id));
    const likesCount = Array.isArray(c.likes) ? c.likes.length : 0;
    const commentReactionEntries = Object.entries(c.reactions || {}).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
    const myReaction = getUserReaction(c.reactions, currentUser?._id);
    const effectiveRootId = rootId || String(c._id);

    return (
      <div
        key={c._id}
        id={`comment-${c._id}`}
        className={`comment-view__item ${isReply ? 'comment-view__item--reply pt-2.5 pb-1' : 'comment-view__item--root py-3.5 px-4 sm:px-5'} relative flex gap-2.5 sm:gap-3 transition-colors duration-500 ${activeMenuId === c._id || reactPicker.id === c._id ? 'z-30' : 'z-10'} ${highlightCommentId === String(c._id) ? 'bg-[#d4af37]/12 ring-1 ring-inset ring-[#d4af37]/45 rounded-xl' : ''}`}
        onClick={() => {
          if (!readOnly && editingCommentId !== c._id) {
            triggerDoubleTapLike(`c-${c._id}`, () => {
              if (!likedByMe) handleToggleCommentLike(c._id);
            });
          }
        }}
      >
        {/* Double-tap heart pop feedback */}
        {heartBurstId === `c-${c._id}` && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-40">
            <Icons.Heart className="w-10 h-10 text-[#d4af37] fill-current animate-ping" />
          </div>
        )}

        {/* Avatar column */}
        <div className="shrink-0 flex flex-col items-center">
          <div
            className={`${isReply ? 'w-7 h-7' : 'w-9 h-9'} rounded-full overflow-hidden border border-[var(--app-border)] bg-[#14171d] cursor-pointer`}
            onClick={(e) => {
              e.stopPropagation();
              onViewProfile?.(mergedCommentAuthor);
            }}
          >
            <ProfileAvatar user={mergedCommentAuthor} />
          </div>
          {hasConnectorBelow && (
            <div className="w-[1.5px] flex-1 min-h-[14px] bg-gradient-to-b from-[#d4af37]/45 via-[var(--app-border)] to-[var(--app-border)] rounded-full mt-1.5" />
          )}
        </div>

        {/* Content column */}
        <div className="flex-1 min-w-0">
          {c.isPinned && !isReply && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[#d4af37]/12 border border-[#d4af37]/30 text-[10px] font-bold uppercase tracking-[0.08em] text-[#d4af37] mb-1.5">
              <Icons.Sparkles className="w-3 h-3" />
              <span>{t('PINNED_COMMENT', 'Pinned by author')}</span>
            </div>
          )}

          {/* Header row */}
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <button
                type="button"
                className="font-semibold text-[14px] text-[var(--app-text)] truncate hover:underline touch-manipulation cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onViewProfile?.(mergedCommentAuthor);
                }}
              >
                {authorName}
              </button>
              <VerifiedBadge
                isFounder={isFounder}
                isUser={!isFounder && showBadge}
                className="w-[14px] h-[14px] shrink-0"
                user={mergedCommentAuthor}
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[12px] text-[var(--app-secondary)] whitespace-nowrap">
                {formatDate(c.createdAt, t, lang)}
                {c.editedAt ? ` · ${t('EDITED', 'Edited')}` : ''}
              </span>
              {!readOnly && editingCommentId !== c._id && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveMenuId(activeMenuId === c._id ? null : c._id);
                  }}
                  className="p-1 -mr-1 rounded-full text-[var(--app-secondary)] hover:text-[var(--app-text)] hover:bg-[var(--app-hover)] touch-manipulation cursor-pointer"
                  aria-label={t('COMMENT_ACTIONS', 'Comment actions')}
                >
                  <Icons.MoreHorizontal className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Body or Edit Box */}
          {editingCommentId === c._id ? (
            <div className="mt-2 flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
              <textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                className="w-full bg-[var(--app-hover)] border border-[var(--app-border)] focus:border-[#d4af37] rounded-xl px-3 py-2 text-[15px] text-[var(--app-text)] outline-none min-h-[76px] resize-none leading-relaxed"
                autoFocus
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setEditingCommentId(null)}
                  className="px-4 py-1.5 rounded-full border border-[var(--app-border)] text-[12px] font-semibold text-[var(--app-secondary)] touch-manipulation cursor-pointer"
                >
                  {t('CANCEL') || 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => handleEdit(c._id, editText)}
                  className="px-4 py-1.5 rounded-full bg-[#d4af37] text-black text-[12px] font-semibold touch-manipulation cursor-pointer"
                >
                  {t('SAVE') || 'Save'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {c.replyToUsername && isReply && (
                <div className="text-[12px] text-[var(--app-secondary)] mb-0.5">
                  {t('REPLYING_TO', 'Replying to')}{' '}
                  <span className="text-[#d4af37] font-semibold">@{c.replyToUsername}</span>
                </div>
              )}

              {c.text && (
                <p className="text-[14.5px] leading-[1.45] text-[var(--app-text)] whitespace-pre-wrap break-words">
                  {renderRichText(
                    translatedMap[c._id] || c.text,
                    (uname) => {
                      const target = allUsers?.find(u => String(u.username).toLowerCase() === String(uname).toLowerCase());
                      if (target) onViewProfile?.(target);
                    },
                    (tag) => onHashtagClick?.(tag)
                  )}
                </p>
              )}

              {c.audioUrl && (
                <div className="mt-2 w-full max-w-xs" onClick={(e) => e.stopPropagation()}>
                  <VoiceNotePlayer src={resolveMediaUrl(c.audioUrl)} t={t} />
                </div>
              )}

              {/* Reaction Summary Pills (Facebook style) */}
              {commentReactionEntries.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5" onClick={(e) => e.stopPropagation()}>
                  {commentReactionEntries.map(([emoji, usersArr]) => {
                    const isMine = myReaction === emoji;
                    return (
                      <button
                        key={emoji}
                        type="button"
                        disabled={readOnly}
                        onClick={() => handleToggleCommentReaction(c._id, emoji)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                          isMine
                            ? 'bg-[#d4af37]/15 border-[#d4af37]/40 text-[#d4af37]'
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

              {/* IG / FB / Threads Action Row */}
              <div className="flex items-center gap-4 mt-2 text-[var(--app-secondary)] relative" onClick={(e) => e.stopPropagation()}>
                {/* Like Heart */}
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => handleToggleCommentLike(c._id)}
                  className={`flex items-center gap-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                    likedByMe ? 'text-[#d4af37]' : 'hover:text-[#d4af37]'
                  }`}
                >
                  <Icons.Heart className={`w-4 h-4 transition-transform active:scale-125 ${likedByMe ? 'fill-current' : ''}`} />
                  {likesCount > 0 && <span className="tabular-nums">{likesCount}</span>}
                </button>

                {/* Reply */}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTarget({
                        rootId: effectiveRootId,
                        commentId: c._id,
                        username: authorName
                      });
                      setExpandedThreads(prev => ({ ...prev, [effectiveRootId]: true }));
                      setTimeout(() => document.getElementById(`comment-input-${postId}`)?.focus(), 40);
                    }}
                    className="flex items-center gap-1 text-[12px] font-semibold hover:text-[var(--app-text)] transition-colors cursor-pointer"
                  >
                    <Icons.Comment className="w-4 h-4" />
                    <span>{t('REPLY', 'Reply')}</span>
                  </button>
                )}

                {/* Facebook-style Reaction Picker Trigger */}
                {!readOnly && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const targetEl = e.currentTarget;
                        setReactPicker(prev => (prev.id === c._id ? { id: null, anchorEl: null } : { id: c._id, anchorEl: targetEl }));
                      }}
                      className={`text-[12px] font-semibold px-1.5 py-0.5 rounded-full transition-colors cursor-pointer ${
                        myReaction ? 'text-[#d4af37] bg-[#d4af37]/10' : 'sm:hover:text-[var(--app-text)] sm:hover:bg-[var(--app-hover)]'
                      }`}
                      title={t('REACT', 'React')}
                    >
                      {myReaction || '🔥+'}
                    </button>

                    <EmojiReactionTray
                      isOpen={reactPicker.id === c._id}
                      anchorEl={reactPicker.anchorEl}
                      onClose={() => setReactPicker({ id: null, anchorEl: null })}
                      emojis={REACTION_EMOJIS}
                      activeEmoji={myReaction}
                      onSelect={(emoji) => handleToggleCommentReaction(c._id, emoji)}
                    />
                  </div>
                )}

                {/* Translate */}
                {c.text && c.text.length > 3 && (
                  <button
                    type="button"
                    onClick={() => handleTranslateComment(c._id, c.text)}
                    disabled={translatingMap[c._id]}
                    className="text-[11.5px] font-semibold hover:text-[var(--app-text)] transition-colors cursor-pointer ml-auto"
                  >
                    {translatingMap[c._id]
                      ? '...'
                      : translatedMap[c._id]
                        ? t('SHOW_ORIGINAL', 'Original')
                        : t('SEE_TRANSLATION', 'Translate')}
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Bottom Sheet Action Menu */}
        {activeMenuId === c._id && createPortal(
          <>
            <div className="fixed inset-0 z-[30000] bg-black/70 touch-manipulation" onClick={() => setActiveMenuId(null)} />
            <div className="fixed inset-x-0 bottom-0 z-[30001] flex justify-center pointer-events-none">
              <div
                className="w-full max-w-[620px] pointer-events-auto bg-[var(--app-bg,#121214)] border-t border-[var(--app-border)] rounded-t-3xl py-3 animate-in slide-in-from-bottom duration-200"
                style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}
              >
                <div className="w-10 h-1 bg-[var(--app-secondary)]/30 rounded-full mx-auto mb-3" />

                {canPinComments && !isReply && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMenuId(null);
                      handleToggleCommentPin(c._id);
                    }}
                    className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-[#d4af37] hover:bg-[var(--app-hover)] flex items-center gap-3 touch-manipulation cursor-pointer"
                  >
                    <Icons.Sparkles className="w-5 h-5" />
                    <span>{c.isPinned ? t('UNPIN_COMMENT', 'Unpin comment') : t('PIN_COMMENT', 'Pin comment')}</span>
                  </button>
                )}

                {c.text && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(c.text);
                      setActiveMenuId(null);
                      showToast(t('COPIED', 'Copied'));
                    }}
                    className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-[var(--app-text)] hover:bg-[var(--app-hover)] flex items-center gap-3 border-t border-[var(--app-border)]/50 touch-manipulation cursor-pointer"
                  >
                    <Icons.FileText className="w-5 h-5 text-[var(--app-secondary)]" />
                    <span>{t('COPY_TEXT', 'Copy text')}</span>
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMenuId(null);
                      setEditingCommentId(c._id);
                      setEditText(c.text || '');
                    }}
                    className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-[var(--app-text)] hover:bg-[var(--app-hover)] flex items-center gap-3 border-t border-[var(--app-border)]/50 touch-manipulation cursor-pointer"
                  >
                    <Icons.Edit className="w-5 h-5 text-[var(--app-secondary)]" />
                    <span>{t('EDIT') || 'Edit'}</span>
                  </button>
                )}

                {canDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMenuId(null);
                      handleDelete(c._id);
                    }}
                    className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-red-500 hover:bg-red-500/10 flex items-center gap-3 border-t border-[var(--app-border)] touch-manipulation cursor-pointer"
                  >
                    <Icons.Trash className="w-5 h-5" />
                    <span>{t('DELETE') || 'Delete'}</span>
                  </button>
                )}
              </div>
            </div>
          </>,
          document.body
        )}
      </div>
    );
  };

  return shell(
    <>
      {/* Editorial Threads Header */}
      <header className="shrink-0 border-b border-[var(--app-border)] bg-[var(--app-bg,#000000)]/95 backdrop-blur-xl z-50">
        <div className="max-w-[620px] lg:max-w-[680px] mx-auto px-3 sm:px-4 h-[52px] flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 -ml-1 rounded-full hover:bg-[var(--app-hover)] active:scale-95 transition-all flex items-center justify-center touch-manipulation cursor-pointer"
            aria-label={t('BACK_TO_HQ', 'Back')}
          >
            <Icons.Back className="w-5 h-5 text-[var(--app-text)]" />
          </button>
          <div className="flex flex-col items-center">
            <h1 className="text-[16px] font-bold text-[var(--app-text)] tracking-tight leading-none">{t('COMMENTS', 'Comments')}</h1>
            <span className="text-[11px] text-[var(--app-secondary)] font-medium mt-0.5 tabular-nums">
              {post.comments?.length || 0} {(post.comments?.length || 0) === 1 ? t('COMMENT_SINGULAR', 'comment') : t('COMMENTS_PLURAL', 'comments')}
            </span>
          </div>
          <div className="w-9 h-9 -mr-1" aria-hidden="true" />
        </div>
      </header>

      <div
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar"
        style={{ WebkitOverflowScrolling: 'touch', paddingBottom: 'max(7rem, calc(env(safe-area-inset-bottom, 0px) + 6rem))' }}
      >
        <div className="max-w-[620px] lg:max-w-[680px] mx-auto w-full sm:border-x sm:border-[var(--app-border)] min-h-full">
          {/* Original Post (Editorial Parent Row) */}
          <div className="px-4 sm:px-5 pt-4 pb-3.5 border-b border-[var(--app-border)] bg-[var(--app-hover)]/[0.16]">
            <div className="flex gap-3">
              <div className="shrink-0 flex flex-col items-center">
                <div
                  className="relative w-10 h-10 cursor-pointer rounded-full overflow-hidden border border-[var(--app-border)] bg-[#14171d]"
                  onClick={() => onViewProfile && onViewProfile(mergedPostAuthor)}
                >
                  <ProfileAvatar user={mergedPostAuthor} />
                </div>
                {(post.comments?.length || 0) > 0 && (
                  <div className="w-[1.5px] flex-1 min-h-[16px] bg-gradient-to-b from-[#d4af37]/50 via-[var(--app-border)] to-[var(--app-border)] rounded-full mt-2" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      className="font-semibold text-[var(--app-text)] text-[15px] text-left hover:underline truncate touch-manipulation cursor-pointer"
                      onClick={() => onViewProfile && onViewProfile(mergedPostAuthor)}
                    >
                      {mergedPostAuthor.username || post.authorName}
                    </button>
                    <VerifiedBadge
                      isFounder={mergedPostFounder}
                      isUser={!mergedPostFounder && postShowBadge}
                      className="w-[15px] h-[15px] shrink-0"
                      user={mergedPostAuthor}
                    />
                  </div>
                  <span className="text-[13px] text-[var(--app-secondary)] whitespace-nowrap shrink-0">{formatDate(post.createdAt, t, lang)}</span>
                </div>

                {post.desc && (
                  <p className="text-[var(--app-text)] text-[15px] font-normal leading-[1.45] whitespace-pre-wrap break-words">
                    {renderRichText(
                      post.desc,
                      (uname) => {
                        const target = allUsers?.find(u => String(u.username).toLowerCase() === String(uname).toLowerCase());
                        if (target) onViewProfile?.(target);
                      },
                      (tag) => onHashtagClick?.(tag)
                    )}
                  </p>
                )}

                {(post.image || post.videoUrl) && (
                  <div
                    className="mt-2.5 rounded-xl overflow-hidden border border-[var(--app-border)] bg-black relative"
                    onClick={() => {
                      if (!readOnly) {
                        triggerDoubleTapLike('post-media', () => {
                          if (!hasLikedPost) handleTogglePostLike();
                        });
                      }
                    }}
                  >
                    {heartBurstId === 'post-media' && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-30">
                        <Icons.Heart className="w-16 h-16 text-[#d4af37] fill-current animate-ping" />
                      </div>
                    )}
                    {post.videoUrl ? (
                      <video src={resolveMediaUrl(post.videoUrl)} controls playsInline className="w-full h-auto bg-black" />
                    ) : (
                      <button
                        type="button"
                        className="w-full block touch-manipulation"
                        onClick={() => setZoomImage(resolveMediaUrl(post.image))}
                      >
                        <img src={resolveMediaUrl(post.image)} alt="Post media" className="w-full h-auto max-h-[48vh] object-contain bg-black" />
                      </button>
                    )}
                  </div>
                )}

                {/* Post Reactions Summary (Facebook style) */}
                {(totalPostReactions > 0 || (post.likes?.length || 0) > 0) && (
                  <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-[var(--app-border)]/50 text-[12px] text-[var(--app-secondary)]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {postReactionEntries.slice(0, 4).map(([emoji, arr]) => (
                        <button
                          key={emoji}
                          type="button"
                          disabled={readOnly}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTogglePostReaction(emoji);
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11.5px] font-semibold cursor-pointer ${
                            userPostReaction === emoji
                              ? 'bg-[#d4af37]/15 border-[#d4af37]/40 text-[#d4af37]'
                              : 'bg-[var(--app-hover)] border-[var(--app-border)] text-[var(--app-secondary)]'
                          }`}
                        >
                          <span>{emoji}</span>
                          <span className="tabular-nums">{arr.length}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Interactive Post Action Bar — identical to the Home feed (same order + style) */}
                {!readOnly && (
                  <div className="flex items-center justify-between mt-2 pt-1 -ml-1.5 text-[var(--app-secondary)] relative">
                    <div className="flex items-center gap-2.5 sm:gap-4">
                      {/* REPOST */}
                      <button
                        type="button"
                        onClick={handleTogglePostRepost}
                        title={t('REPOST', 'Repost')}
                        aria-label={t('REPOST', 'Repost')}
                        className={`group flex items-center gap-1 text-[13px] font-normal transition-colors select-none pointer-events-auto cursor-pointer ${
                          hasRepostedPost ? 'text-[#00BA7C]' : 'text-[var(--app-secondary)] hover:text-[#00BA7C]'
                        }`}
                      >
                        <div className="p-1.5 rounded-full">
                          <Icons.Repost className="w-[18px] h-[18px] transition-transform duration-200" />
                        </div>
                        <span className="tabular-nums">{post.reposts?.length || 0}</span>
                      </button>

                      {/* LIKE */}
                      <button
                        type="button"
                        onClick={handleTogglePostLike}
                        title={t('LIKE', 'Like')}
                        aria-label={t('LIKE', 'Like')}
                        className={`group flex items-center gap-1 text-[13px] font-normal transition-colors select-none pointer-events-auto cursor-pointer ${
                          hasLikedPost ? 'text-[#d4af37]' : 'text-[var(--app-secondary)] hover:text-[#d4af37]'
                        }`}
                      >
                        <div className="p-1.5 rounded-full">
                          <Icons.Heart className={`w-[18px] h-[18px] ${hasLikedPost ? 'fill-current' : ''}`} />
                        </div>
                        <span className="tabular-nums">{post.likes?.length || 0}</span>
                      </button>

                      {/* REACT */}
                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const targetEl = e.currentTarget;
                            setReactPicker(prev => (prev.id === 'post' ? { id: null, anchorEl: null } : { id: 'post', anchorEl: targetEl }));
                          }}
                          title={t('REACT', 'React')}
                          aria-label={t('REACT', 'React')}
                          className={`px-1.5 py-0.5 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                            userPostReaction ? 'text-[#d4af37] bg-[#d4af37]/10' : 'text-[var(--app-secondary)] sm:hover:text-[var(--app-text)] sm:hover:bg-[var(--app-hover)]'
                          }`}
                        >
                          {userPostReaction || '🔥+'}
                        </button>

                        <EmojiReactionTray
                          isOpen={reactPicker.id === 'post'}
                          anchorEl={reactPicker.anchorEl}
                          onClose={() => setReactPicker({ id: null, anchorEl: null })}
                          emojis={REACTION_EMOJIS}
                          activeEmoji={userPostReaction}
                          onSelect={(emoji) => handleTogglePostReaction(emoji)}
                        />
                      </div>

                      {/* DISLIKE */}
                      <button
                        type="button"
                        onClick={handleTogglePostDislike}
                        title={t('DISLIKE', 'Dislike')}
                        aria-label={t('DISLIKE', 'Dislike')}
                        className={`group flex items-center gap-1 text-[13px] font-normal transition-colors select-none pointer-events-auto cursor-pointer ${
                          hasDislikedPost ? 'text-[#F97316]' : 'text-[var(--app-secondary)] sm:hover:text-[#F97316]'
                        }`}
                      >
                        <div className="p-1.5 rounded-full">
                          <Icons.ThumbsDown className={`w-[18px] h-[18px] ${hasDislikedPost ? 'fill-current' : ''}`} />
                        </div>
                        <span className="tabular-nums">{post.dislikes?.length || 0}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sort & Filter Pills Bar (Facebook / Threads style) */}
          {(post.comments?.length || 0) > 0 && (
            <div className="px-4 sm:px-5 py-2.5 border-b border-[var(--app-border)] flex items-center gap-2 overflow-x-auto no-scrollbar">
              {[
                { key: 'top', label: t('SORT_TOP', 'Top') },
                { key: 'newest', label: t('SORT_NEWEST', 'Newest') },
                { key: 'oldest', label: t('SORT_OLDEST', 'Oldest') },
                ...(hasAuthorReplies ? [{ key: 'author', label: t('SORT_AUTHOR', 'Author') }] : []),
                ...(hasVoiceNotes ? [{ key: 'voice', label: t('SORT_VOICE', 'Voice') }] : [])
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSortMode(tab.key)}
                  className={`px-3 py-1 rounded-[8px] text-[11.5px] font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                    sortMode === tab.key
                      ? 'bg-[#d4af37] border-[#d4af37] text-black'
                      : 'bg-[var(--app-hover)] border-[var(--app-border)] text-[var(--app-secondary)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {/* Replies Feed */}
          <div>
            {rootComments.length === 0 ? (
              <div className="py-16 text-center px-4">
                <Icons.MessageCircle className="w-10 h-10 text-[var(--app-secondary)]/50 mx-auto mb-3" />
                <p className="text-[var(--app-text)] text-[15px] font-semibold mb-1">{t('ZERO_COMMENTS', 'No comments yet')}</p>
                <p className="text-[var(--app-secondary)] text-[13px]">{t('BE_FIRST_COMMENT', 'Be the first to comment!')}</p>
              </div>
            ) : (
              rootComments.map((rootComment) => {
                const rId = String(rootComment._id);
                const replies = repliesByParent[rId] || [];
                const isThreadExpanded = expandedThreads[rId] ?? (replies.length <= 1);
                return (
                  <div key={rId}>
                    {renderCommentNode(rootComment, { isReply: false, rootId: rId, hasConnectorBelow: replies.length > 0 })}

                    {replies.length > 0 && (
                      <div className="ml-[33px] sm:ml-[37px] pl-3.5 pr-4 sm:pr-5 pb-3 border-l-[1.5px] border-[#d4af37]/25 border-b border-b-[var(--app-border)] bg-[var(--app-hover)]/15">
                        {!isThreadExpanded ? (
                          <button
                            type="button"
                            onClick={() => setExpandedThreads(prev => ({ ...prev, [rId]: true }))}
                            className="flex items-center gap-2 py-2 text-[12px] font-bold text-[#d4af37] hover:underline cursor-pointer"
                          >
                            <span className="w-4 h-px bg-[#d4af37]/40 inline-block" />
                            <span>
                              {t('VIEW_REPLIES', 'View')} {replies.length} {replies.length === 1 ? t('REPLY_SINGULAR', 'reply') : t('REPLIES_PLURAL', 'replies')}
                            </span>
                          </button>
                        ) : (
                          <div>
                            {replies.map((rep, rIdx) =>
                              renderCommentNode(rep, {
                                isReply: true,
                                rootId: rId,
                                hasConnectorBelow: rIdx < replies.length - 1
                              })
                            )}
                            {replies.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setExpandedThreads(prev => ({ ...prev, [rId]: false }))}
                                className="mt-1.5 text-[11.5px] font-semibold text-[var(--app-secondary)] hover:text-[var(--app-text)] cursor-pointer"
                              >
                                {t('HIDE_REPLIES', 'Hide replies')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={scrollRef} />
          </div>
        </div>
      </div>

      {/* Composer Footer (IG Quick Emoji Bar + Replying Pill + Voice + Input) */}
      {readOnly ? (
        <div
          className="shrink-0 px-4 py-3.5 border-t border-[var(--app-border)] bg-[var(--app-bg,#000000)]/95 text-center"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="text-[12px] font-medium text-[var(--app-secondary)] bg-[var(--app-hover)] py-2.5 px-4 border border-[var(--app-border)] rounded-xl max-w-[620px] mx-auto">
            {t('COMMENTS_DISABLED', 'Comments are read-only for shared links')}
          </div>
        </div>
      ) : (
        <div
          className="shrink-0 px-3 sm:px-4 pt-2 pb-2.5 bg-[var(--app-bg,#000000)]/95 backdrop-blur-2xl border-t border-[var(--app-border)] z-[100]"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="max-w-[620px] lg:max-w-[680px] mx-auto space-y-2">
            {/* Replying-to Chip */}
            {replyTarget && (
              <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#d4af37]/10 border border-[#d4af37]/30 text-[12px]">
                <span className="text-[var(--app-text)] font-medium">
                  {t('REPLYING_TO', 'Replying to')} <span className="text-[#d4af37] font-bold">@{replyTarget.username}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTarget(null)}
                  className="text-[var(--app-secondary)] hover:text-[var(--app-text)] cursor-pointer p-0.5"
                >
                  <Icons.X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Instagram-style Quick Emoji Strip */}
            {showEmojiBar && !isRecordingComment && !commentAudio && (
              <div className="grid grid-cols-8 items-center gap-0.5 w-full">
                {QUICK_EMOJIS.map(emoji => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      setCommentText(prev => `${prev}${emoji}`);
                      document.getElementById(`comment-input-${postId}`)?.focus();
                    }}
                    className="h-9 rounded-full flex items-center justify-center text-[19px] leading-none sm:hover:bg-[var(--app-hover)] transition-colors cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2.5 w-full">
              {isRecordingComment ? (
                <div className="flex-1 bg-red-500/10 border border-red-500/30 rounded-[22px] px-4 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-red-500 text-[14px] font-semibold animate-pulse">
                    <Icons.Mic className="w-5 h-5" />
                    {t('RECORDING', 'Recording...')}
                  </div>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => stopRecording(true)} className="p-1 text-[var(--app-secondary)] hover:text-red-500 transition-colors cursor-pointer">
                      <Icons.Trash2 className="w-5 h-5" />
                    </button>
                    <button type="button" onClick={() => stopRecording(false)} className="px-4 py-1.5 bg-red-600 text-white font-semibold text-[13px] rounded-full active:scale-95 transition-all cursor-pointer">
                      {t('STOP', 'Stop')}
                    </button>
                  </div>
                </div>
              ) : commentAudio ? (
                <div className="flex-1 bg-[var(--app-hover)] border border-[var(--app-border)] rounded-[22px] px-4 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[var(--app-text)] text-[14px] font-semibold">
                    <Icons.Play className="w-4 h-4 fill-current" />
                    {t('VOICE_NOTE_READY', 'Voice note ready')}
                  </div>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setCommentAudio(null)} className="p-1 text-[var(--app-secondary)] hover:text-red-500 transition-colors cursor-pointer">
                      <Icons.Trash2 className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleAudioSubmit}
                      disabled={isSending}
                      aria-label={t('SEND', 'Send')}
                      className="px-4 py-1.5 bg-[#d4af37] text-black font-semibold text-[13px] rounded-full disabled:opacity-40 active:scale-95 transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{t('SEND', 'Send')}</span>
                      <Icons.ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    handleSubmit(e);
                    const ta = document.getElementById(`comment-input-${postId}`);
                    if (ta) ta.style.height = 'auto';
                  }}
                  className="flex-1 flex items-end gap-2 bg-[var(--app-hover)] border border-[var(--app-border)] rounded-[24px] px-3 py-1.5 focus-within:border-[#d4af37]/60 focus-within:shadow-[0_0_0_3px_rgba(212,175,55,0.10)] transition-all touch-manipulation"
                >
                  <div className="w-7 h-7 mb-0.5 shrink-0 rounded-full overflow-hidden border border-[var(--app-border)]">
                    <ProfileAvatar user={currentUser} />
                  </div>
                  <textarea
                    id={`comment-input-${postId}`}
                    placeholder={
                      replyTarget
                        ? `${t('REPLY_TO', 'Reply to')} @${replyTarget.username}...`
                        : t('WRITE_COMMENT', 'Add a comment...')
                    }
                    value={commentText}
                    onChange={(e) => {
                      setCommentText(e.target.value);
                      e.target.style.height = 'auto';
                      e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                    }}
                    onFocus={() => {
                      setShowEmojiBar(true);
                      resyncViewportSoon();
                    }}
                    rows="1"
                    className="flex-1 bg-transparent py-1.5 px-1 text-[16px] sm:text-[15px] text-[var(--app-text)] outline-none placeholder:text-[var(--app-secondary)] resize-none min-h-[36px] max-h-[120px] custom-scrollbar leading-snug"
                  />
                  <button
                    type="button"
                    onClick={toggleCommentRecording}
                    className="p-1.5 mb-0.5 text-[var(--app-secondary)] hover:text-[#d4af37] rounded-full transition-colors active:scale-95 shrink-0 cursor-pointer"
                    aria-label={t('VOICE_REPLY', 'Voice reply')}
                  >
                    <Icons.Mic className="w-[18px] h-[18px]" />
                  </button>
                  <button
                    type="submit"
                    disabled={!commentText.trim() || isSending}
                    aria-label={t('SEND', 'Send')}
                    className="w-8 h-8 mb-0.5 rounded-full bg-[#d4af37] text-black flex items-center justify-center disabled:opacity-25 hover:bg-[#e2c766] transition-all active:scale-90 shrink-0 cursor-pointer"
                  >
                    <Icons.ArrowUp className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default CommentView;
