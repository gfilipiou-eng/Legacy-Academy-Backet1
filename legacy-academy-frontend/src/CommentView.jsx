import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import { createPortal } from 'react-dom';
import axios from './api';
import socket from './socket';
import { Icons } from './components/Icons';
import { VoiceNotePlayer } from './components/VoiceNotePlayer';
import { useTranslation } from './translations';
import ImageLightbox from './components/ImageLightbox';
import VerifiedBadge from './components/VerifiedBadge';

const BASE_URL = axios.defaults.baseURL.replace('/api', '');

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
        transform = `w_250,h_250,c_fill,so_0,eo_3,q_auto:best,f_webp,fl_animated`;
        parts[1] = parts[1].replace(/\.(mp4|mov|webm|m4v)$/i, '.webp');
      } else if (isAvatar) {
        transform = `w_400,h_400,c_fill,q_auto:best,f_auto`;
      } else if (width && !isNaN(width)) {
        transform = `w_${width},c_limit,q_auto:best,${isVideo ? 'vc_auto' : 'f_auto,e_sharpen:35'}`;
      } else {
        transform = isVideo
          ? `c_limit,w_2400,q_auto:best,vc_auto`
          : `c_limit,w_3840,q_auto:best,f_auto,e_sharpen:35`;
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

    const isGreek = lang === 'el';

    if (diffInSeconds < 60) return isGreek ? 'Τώρα' : 'now';

    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) {
      return isGreek ? `${diffInMinutes}λ` : `${diffInMinutes}m`;
    }

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) {
      return isGreek ? `${diffInHours}ώ` : `${diffInHours}h`;
    }

    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays < 7) {
      return isGreek ? `${diffInDays}μ` : `${diffInDays}d`;
    }

    const locale = (lang === 'el') ? 'el-GR' : (lang === 'de') ? 'de-DE' : 'en-US';
    return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  } catch (e) { return ''; }
};

const ProfileAvatarBase = ({ user }) => {
  if (!user) return <div className="w-full h-full rounded-full bg-neutral-800" />;
  const url = user.profilePic || user.authorProfilePic;
  const name = user.username || user.authorName || 'Agent';
  
  const rawIsVideo = url && (url.match(/\.(mp4|mov|webm)($|\?)/i) || url.includes('/video/upload/'));
  const mediaUrl = url ? resolveMediaUrl(url, 200, true) : null;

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
      src={mediaUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=random&color=fff`}
      className="w-full h-full object-cover"
      alt={name}
      onError={(e) => {
        e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=333&color=fff`;
      }}
    />
  );
};

const ProfileAvatar = memo(ProfileAvatarBase);

const CommentView = ({ postId, user: currentUser, onClose, onViewProfile, allUsers, readOnly = true }) => {
  const { t, lang } = useTranslation();
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editText, setEditText] = useState('');
  const [activeMenuId, setActiveMenuId] = useState(null);
  const [zoomImage, setZoomImage] = useState(null);
  const scrollRef = useRef(null);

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

  const fetchPost = async () => {
    try {
      setErrorMsg(null);
      const res = await axios.get(`/posts/find/${postId}`);
      setPost(res.data);
    } catch (e) {
      console.error("Failed to fetch post for comments", e);
      setErrorMsg(t('POST_NOT_FOUND') || 'Post unavailable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!postId) return undefined;
    setLoading(true);
    setPost(null);
    fetchPost();

    socket.emit('join', postId);

    const handleCommentAdded = (data) => {
      if (String(data.postId) === String(postId)) {
        setPost(prev => prev ? { ...prev, comments: data.comments } : null);
      }
    };

    const handleCommentUpdated = (data) => {
      if (String(data.postId) === String(postId)) {
        setPost(prev => prev ? { ...prev, comments: data.comments } : null);
      }
    };

    const handleCommentDeleted = (data) => {
      if (String(data.postId) === String(postId)) {
        setPost(prev => prev ? { ...prev, comments: data.comments } : null);
      }
    };

    socket.on('comment.added', handleCommentAdded);
    socket.on('comment.updated', handleCommentUpdated);
    socket.on('comment.deleted', handleCommentDeleted);

    return () => {
      socket.off('comment.added', handleCommentAdded);
      socket.off('comment.updated', handleCommentUpdated);
      socket.off('comment.deleted', handleCommentDeleted);
    };
  }, [postId]);

  const handleEdit = async (commentId, newText) => {
    try {
      await axios.put(`/posts/${postId}/comment/${commentId}`, { text: newText });
      setEditingCommentId(null);
      fetchPost();
    } catch (e) {
      alert(t('ERROR_UPDATING') || "Update failed.");
    }
  };

  const handleDelete = async (commentId) => {
    try {
      await axios.delete(`/posts/${postId}/comment/${commentId}`);
      fetchPost();
    } catch (e) {
      alert(t('ERROR_DELETING') || "Deletion failed.");
    }
  };

  const submitComment = async (formData) => {
    if (isSending) return;
    try {
      setIsSending(true);
      await axios.post(`/posts/${postId}/comment`, formData);
      setCommentText('');
      setCommentAudio(null);
      await fetchPost();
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
    fd.append('file', commentAudio, 'voice.webm');
    if (commentText.trim()) fd.append('text', commentText.trim());
    submitComment(fd);
  };

  const stopRecording = (shouldDiscard = false) => {
    discardRef.current = shouldDiscard;
    if (commentRecorderRef.current && commentRecorderRef.current.state === 'recording') {
      commentRecorderRef.current.stop();
    } else if (shouldDiscard) {
      setCommentAudio(null);
      setIsRecordingComment(false);
    }
    if (commentStreamRef.current) {
      commentStreamRef.current.getTracks().forEach(track => track.stop());
      commentStreamRef.current = null;
    }
    if (!commentRecorderRef.current || commentRecorderRef.current.state !== 'recording') {
      setIsRecordingComment(false);
    }
  };

  const startCommentRecording = async () => {
    try {
      discardRef.current = false;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      commentStreamRef.current = stream;
      commentRecorderRef.current = new MediaRecorder(stream);
      const chunks = [];
      commentRecorderRef.current.ondataavailable = e => chunks.push(e.data);
      commentRecorderRef.current.onstop = () => {
        if (discardRef.current) {
          setCommentAudio(null);
        } else {
          setCommentAudio(new Blob(chunks, { type: 'audio/webm' }));
        }
        setIsRecordingComment(false);
      };
      commentRecorderRef.current.start();
      setIsRecordingComment(true);
      setTimeout(() => { if (commentRecorderRef.current?.state === 'recording') stopRecording(); }, 60000);
    } catch (e) { alert("Mic denied"); }
  };

  const toggleCommentRecording = () => {
    if (isRecordingComment) stopRecording();
    else startCommentRecording();
  };

  const shell = (content) => createPortal(
    <div
      className="comment-view fixed inset-0 z-[9999] flex flex-col bg-[var(--app-bg,#000000)] text-[var(--app-text,#f3f5f7)] touch-manipulation overscroll-contain"
      style={{ isolation: 'isolate', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)', ...(viewportBounds ? { top: viewportBounds.top, height: viewportBounds.height, bottom: 'auto' } : {}) }}
    >
      {content}
      <ImageLightbox src={zoomImage} onClose={() => setZoomImage(null)} alt="Post media" />
    </div>,
    document.body
  );

  if (loading) {
    return shell(
      <div className="flex-1 flex items-center justify-center px-6">
        <div className="text-[var(--app-secondary,#777777)] font-medium text-sm">{t('LOADING', 'Loading...')}</div>
      </div>
    );
  }

  if (!post) {
    return shell(
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <Icons.XCircle className="w-14 h-14 text-red-500 mb-4" />
        <h2 className="text-[var(--app-text,#ffffff)] font-bold text-lg mb-2">{t('POST_NOT_FOUND', 'Post not found')}</h2>
        <p className="text-[var(--app-secondary,#777777)] text-sm max-w-xs">{errorMsg || t('POST_NOT_FOUND')}</p>
        <button type="button" onClick={onClose} className="mt-6 px-6 py-2.5 rounded-full bg-[var(--app-text,#ffffff)] text-[var(--app-bg,#000000)] font-semibold text-sm touch-manipulation">{t('BACK_TO_HQ', 'Back')}</button>
      </div>
    );
  }

  const postAuthorId = String(post.author?._id || post.authorId || post.user);
  const foundPostAuthorInAllUsers = (allUsers || []).find(u => String(u._id) === postAuthorId);
  const mergedPostAuthor = foundPostAuthorInAllUsers
    ? { ...(post.author || {}), settings: { ...(post.author?.settings || {}), ...(foundPostAuthorInAllUsers.settings || {}) }, role: foundPostAuthorInAllUsers.role || post.author?.role || post.authorRole }
    : (post.author || { username: post.authorName, profilePic: post.authorProfilePic, settings: post.authorSettings, role: post.authorRole });
  const mergedPostFounder = (mergedPostAuthor?.role || post.authorRole) === 'Founder';
  const postShowBadge = mergedPostFounder ? true : (mergedPostAuthor?.settings?.showBadge !== false);

  return shell(
    <>
      {/* Threads Header */}
      <header className="shrink-0 border-b border-[var(--app-border)] bg-[var(--app-bg,#000000)]/95 backdrop-blur-xl z-50">
        <div className="max-w-[620px] mx-auto px-3 sm:px-4 h-[52px] flex items-center justify-between">
          <button type="button" onClick={onClose} className="w-9 h-9 -ml-1 rounded-full hover:bg-[var(--app-hover)] active:scale-95 transition-all flex items-center justify-center touch-manipulation" aria-label={t('BACK_TO_HQ', 'Back')}>
            <Icons.Back className="w-5 h-5 text-[var(--app-text)]" />
          </button>
          <h1 className="text-[16px] font-bold text-[var(--app-text)] tracking-tight">{t('COMMENTS', 'Replies')}</h1>
          <div className="w-9 text-right text-[13px] font-medium text-[var(--app-secondary)] tabular-nums">{post.comments?.length || 0}</div>
        </div>
      </header>

      <div
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar"
        style={{ WebkitOverflowScrolling: 'touch', paddingBottom: 'max(6rem, calc(env(safe-area-inset-bottom, 0px) + 5rem))' }}
      >
        <div className="max-w-[620px] mx-auto w-full sm:border-x sm:border-[var(--app-border)] min-h-full">
          {/* Original Post (Threads Parent Row) */}
          <div className="px-4 sm:px-5 py-4 border-b border-[var(--app-border)]">
            <div className="flex gap-3">
              <div className="shrink-0 flex flex-col items-center">
                <div
                  className="relative w-10 h-10 cursor-pointer rounded-full overflow-hidden border border-[var(--app-border)] bg-neutral-900"
                  onClick={() => onViewProfile && onViewProfile(mergedPostAuthor)}
                >
                  <ProfileAvatar user={mergedPostAuthor} />
                </div>
                {(post.comments?.length || 0) > 0 && (
                  <div className="w-[1.5px] flex-1 min-h-[16px] bg-[var(--app-border)] rounded-full mt-2" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      className="font-semibold text-[var(--app-text)] text-[15px] text-left hover:underline truncate touch-manipulation"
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
                    {post.desc}
                  </p>
                )}
                {(post.image || post.videoUrl) && (
                  <div className="mt-2.5 rounded-xl overflow-hidden border border-[var(--app-border)] bg-black">
                    {post.videoUrl ? (
                      <video src={resolveMediaUrl(post.videoUrl)} controls playsInline className="w-full h-auto bg-black" />
                    ) : (
                      <button
                        type="button"
                        className="w-full block touch-manipulation"
                        onClick={() => setZoomImage(resolveMediaUrl(post.image))}
                      >
                        <img src={resolveMediaUrl(post.image)} alt="Post media" className="w-full h-auto max-h-[52vh] object-contain bg-black" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Replies Feed */}
          <div>
            {post.comments?.length === 0 ? (
              <div className="py-16 text-center px-4">
                <Icons.MessageCircle className="w-10 h-10 text-[var(--app-secondary)]/50 mx-auto mb-3" />
                <p className="text-[var(--app-secondary)] text-[14px] font-medium">{t('ZERO_COMMENTS') || 'No replies yet'}</p>
              </div>
            ) : (
              post.comments.map((c, i) => {
                const isCommentAuthor = String(c.user?._id || c.userId || c.authorId) === String(currentUser?._id);
                const commentAuthorRole = c.user?.role || c.authorRole;
                const canEdit = isCommentAuthor || currentUser?.role === 'Founder';
                const canDelete = isCommentAuthor || currentUser?.role === 'Founder';

                const commentAuthorId = String(c.user?._id || c.userId || c.authorId);
                const foundInAllUsers = (allUsers || []).find(u => String(u._id) === commentAuthorId);
                const mergedCommentAuthor = foundInAllUsers
                  ? { ...(c.user || {}), settings: { ...(c.user?.settings || {}), ...(foundInAllUsers.settings || {}) }, role: foundInAllUsers.role || commentAuthorRole }
                  : (c.user || { username: c.authorName, profilePic: c.authorProfilePic, settings: c.authorSettings, role: c.authorRole });
                const mergedCommentFounder = (mergedCommentAuthor?.role || commentAuthorRole) === 'Founder';
                const commentShowBadge = mergedCommentFounder ? true : (mergedCommentAuthor?.settings?.showBadge !== false);

                return (
                  <div key={c._id || i} className={`comment-view__item py-3.5 px-4 sm:px-5 flex gap-3 relative border-b border-[var(--app-border)] hover:bg-[var(--app-hover)]/40 transition-colors ${activeMenuId === c._id ? 'z-20' : ''}`}>
                    <div
                      className="relative shrink-0 flex flex-col items-center cursor-pointer touch-manipulation mt-0.5"
                      onClick={() => onViewProfile && onViewProfile(mergedCommentAuthor)}
                    >
                      <div className="w-9 h-9 rounded-full overflow-hidden border border-[var(--app-border)] bg-neutral-900">
                        <ProfileAvatar user={mergedCommentAuthor} />
                      </div>
                      {i < post.comments.length - 1 && (
                        <div className="w-[1.5px] flex-1 min-h-[10px] bg-[var(--app-border)] rounded-full mt-2 opacity-60" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            className="font-semibold text-[14.5px] text-[var(--app-text)] truncate hover:underline touch-manipulation"
                            onClick={() => onViewProfile && onViewProfile(mergedCommentAuthor)}
                          >
                            {mergedCommentAuthor.username || c.authorName}
                          </button>
                          <VerifiedBadge
                            isFounder={mergedCommentFounder}
                            isUser={!mergedCommentFounder && commentShowBadge}
                            className="w-[14px] h-[14px] shrink-0"
                            user={mergedCommentAuthor}
                          />
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[12.5px] text-[var(--app-secondary)] whitespace-nowrap">{formatDate(c.createdAt, t, lang)}</span>
                          {(canEdit || canDelete) && editingCommentId !== c._id && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(activeMenuId === c._id ? null : c._id);
                              }}
                              className="p-1 -mr-1 rounded-full text-[var(--app-secondary)] hover:text-[var(--app-text)] hover:bg-[var(--app-hover)] touch-manipulation"
                              aria-label={t('COMMENT_ACTIONS', 'Comment actions')}
                            >
                              <Icons.MoreHorizontal className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {editingCommentId === c._id ? (
                        <div className="mt-2 flex flex-col gap-2">
                          <textarea
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            className="w-full bg-[var(--app-hover)] border border-[var(--app-border)] rounded-xl px-3 py-2.5 text-[15px] text-[var(--app-text)] outline-none min-h-[84px] resize-none leading-relaxed"
                            autoFocus
                          />
                          <div className="flex gap-2 justify-end">
                            <button type="button" onClick={() => setEditingCommentId(null)} className="px-4 py-1.5 rounded-full border border-[var(--app-border)] text-[12px] font-semibold text-[var(--app-secondary)] touch-manipulation">{t('CANCEL') || 'Cancel'}</button>
                            <button type="button" onClick={() => handleEdit(c._id, editText)} className="px-4 py-1.5 rounded-full bg-[var(--app-text)] text-[var(--app-bg)] text-[12px] font-semibold touch-manipulation">{t('SAVE') || 'Save'}</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {c.text && <p className="text-[15px] leading-[1.45] text-[var(--app-text)] whitespace-pre-wrap break-words">{c.text}</p>}
                          {c.audioUrl && (
                            <div className="mt-2 w-full max-w-sm">
                              <VoiceNotePlayer src={resolveMediaUrl(c.audioUrl)} t={t} />
                            </div>
                          )}
                          {!readOnly && (
                            <div className="flex items-center gap-3 mt-1.5 -ml-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const name = mergedCommentAuthor.username || c.authorName || '';
                                  const handle = name ? `@${String(name).toLowerCase().replace(/\s+/g, '')} ` : '';
                                  setCommentText(prev => prev ? `${prev} ${handle}` : handle);
                                  document.getElementById(`comment-input-${postId}`)?.focus();
                                }}
                                className="p-1.5 rounded-full text-[var(--app-secondary)] hover:text-[var(--app-text)] hover:bg-[var(--app-hover)] transition-colors flex items-center gap-1 text-[12px]"
                              >
                                <Icons.Comment className="w-[16px] h-[16px]" />
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {activeMenuId === c._id && createPortal(
                      <>
                        <div
                          className="fixed inset-0 z-[30000] bg-black/70 touch-manipulation"
                          onClick={() => setActiveMenuId(null)}
                        />
                        <div className="fixed inset-x-0 bottom-0 z-[30001] flex justify-center pointer-events-none">
                          <div className="w-full max-w-[620px] pointer-events-auto bg-[var(--app-bg,#121214)] border-t border-[var(--app-border)] rounded-t-3xl py-4 shadow-2xl animate-in slide-in-from-bottom duration-200" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}>
                            <div className="w-10 h-1 bg-[var(--app-secondary)]/30 rounded-full mx-auto mb-3" />
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuId(null);
                                  setEditingCommentId(c._id);
                                  setEditText(c.text || '');
                                }}
                                className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-[var(--app-text)] hover:bg-[var(--app-hover)] active:bg-[var(--app-hover)] flex items-center gap-3 touch-manipulation"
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
                                className="w-full px-5 py-3.5 text-left text-[15px] font-semibold text-red-500 hover:bg-red-500/10 active:bg-red-500/15 flex items-center gap-3 border-t border-[var(--app-border)] touch-manipulation"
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
              })
            )}
            <div ref={scrollRef} />
          </div>
        </div>
      </div>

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
          className="shrink-0 px-3 sm:px-4 py-2.5 bg-[var(--app-bg,#000000)]/95 backdrop-blur-2xl border-t border-[var(--app-border)] z-[100]"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="flex items-end gap-2.5 w-full max-w-[620px] mx-auto">
            {isRecordingComment ? (
              <div className="flex-1 bg-red-500/10 border border-red-500/30 rounded-[22px] px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-red-500 text-[14px] font-semibold animate-pulse">
                  <Icons.Mic className="w-5 h-5" />
                  {t('RECORDING', 'Recording...')}
                </div>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => stopRecording(true)} className="p-1 text-[var(--app-secondary)] hover:text-red-500 transition-colors"><Icons.Trash2 className="w-5 h-5" /></button>
                  <button type="button" onClick={() => stopRecording(false)} className="px-4 py-1.5 bg-red-500 text-white font-semibold text-[13px] rounded-full active:scale-95 transition-all">{t('STOP', 'Stop')}</button>
                </div>
              </div>
            ) : commentAudio ? (
              <div className="flex-1 bg-[var(--app-hover)] border border-[var(--app-border)] rounded-[22px] px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-[var(--app-text)] text-[14px] font-semibold">
                  <Icons.Play className="w-4 h-4 fill-current" />
                  {t('VOICE_NOTE_READY', 'Voice note ready')}
                </div>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setCommentAudio(null)} className="p-1 text-[var(--app-secondary)] hover:text-red-500 transition-colors"><Icons.Trash2 className="w-5 h-5" /></button>
                  <button
                    type="button"
                    onClick={handleAudioSubmit}
                    disabled={isSending}
                    aria-label={t('SEND', 'Send')}
                    className="px-4 py-1.5 bg-[var(--app-text)] text-[var(--app-bg)] font-semibold text-[13px] rounded-full disabled:opacity-40 active:scale-95 transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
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
                className="flex-1 flex items-end gap-2 bg-[var(--app-hover)] border border-[var(--app-border)] rounded-[24px] px-3 py-1.5 focus-within:border-[var(--app-text)]/35 transition-colors touch-manipulation"
              >
                <div className="w-7 h-7 mb-0.5 shrink-0 rounded-full overflow-hidden border border-[var(--app-border)]">
                  <ProfileAvatar user={currentUser} />
                </div>
                <textarea
                  id={`comment-input-${postId}`}
                  placeholder={t('WRITE_COMMENT', 'Reply to thread...')}
                  value={commentText}
                  onChange={(e) => {
                    setCommentText(e.target.value);
                    e.target.style.height = 'auto';
                    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                  }}
                  onFocus={resyncViewportSoon}
                  rows="1"
                  className="flex-1 bg-transparent py-1.5 px-1 text-[16px] sm:text-[15px] text-[var(--app-text)] outline-none placeholder:text-[var(--app-secondary)] resize-none min-h-[36px] max-h-[120px] custom-scrollbar leading-snug"
                />
                <button type="button" onClick={toggleCommentRecording} className="p-1.5 mb-0.5 text-[var(--app-secondary)] hover:text-[var(--app-text)] rounded-full transition-colors active:scale-95 shrink-0 cursor-pointer" aria-label={t('VOICE_REPLY', 'Voice reply')}>
                  <Icons.Mic className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="submit"
                  disabled={!commentText.trim() || isSending}
                  aria-label={t('SEND', 'Send')}
                  className="w-8 h-8 mb-0.5 rounded-full bg-[var(--app-text)] text-[var(--app-bg)] flex items-center justify-center disabled:opacity-25 hover:opacity-90 transition-all active:scale-90 shrink-0 cursor-pointer"
                >
                  <Icons.ArrowUp className="w-4 h-4 stroke-[2.5]" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default CommentView;
