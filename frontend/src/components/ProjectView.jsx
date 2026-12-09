import { STORAGE } from '../constants/storage';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAppStore } from '../store';
import Chat from './Chat';
import RewritePanel from './RewritePanel';
import DocumentPanel from './DocumentPanel';
import ProfileSidebar from './ProfileSidebar';
import ProjectTour from './ProjectTour';
import OnboardingTutorial from './OnboardingTutorial';
import Skeleton from './Skeleton';
import { fetchConversation, fetchProfile, fetchProject, resetChat, updateProjectFields, deleteProject } from '../api';
import { useVoice } from '../hooks/useVoice';

function buildInsightMessage(profile) {
  const markers = (profile.style_markers || []).slice(0, 2);
  const quotes = profile.raw_quotes || [];
  if (markers.length === 0 && quotes.length === 0) return null;

  let msg = 'also — ';
  if (markers.length >= 2) {
    msg += `noticed ${markers[0].toLowerCase()}, and ${markers[1].toLowerCase()}.`;
  } else if (markers.length === 1) {
    msg += `noticed ${markers[0].toLowerCase()}.`;
  }
  if (quotes.length > 0) {
    const q = quotes[Math.floor(Math.random() * Math.min(quotes.length, 3))];
    msg += ` kept "${q}" in there.`;
  }
  msg += " tap the profile button to see everything i've picked up on you so far.";
  return msg;
}

export default function ProjectView() {
  const { id } = useParams();
  const projectId = Number(id);
  const navigate = useNavigate();
  const location = useLocation();
  // Set by the new-project modal: a prompt preset for the opener, and whether
  // to drop straight into a voice interview. First visit only.
  const starter = location.state?.starter;
  const startVoiceRef = useRef(!!location.state?.startVoice);

  const [messages, setMessages] = useState([]);
  const [profile, setProfile] = useState({});
  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [documentType, setDocumentType] = useState('essay');
  const [initialDocument, setInitialDocument] = useState('');
  const [triggerGenerate, setTriggerGenerate] = useState(false);
  const [rewriteTrigger, setRewriteTrigger] = useState(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isAITyping, setIsAITyping] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState('chat');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [hasDocument, setHasDocument] = useState(false);
  const [voiceDocInstruction, setVoiceDocInstruction] = useState(null);
  const [isMuted, setIsMuted] = useState(() => localStorage.getItem('verova_muted') === 'true');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const titleInputRef = useRef(null);
  const [voiceMode, setVoiceMode] = useState(false);
  const voiceModeRef = useRef(false);
  const autoListenRef = useRef(null);
  const voiceControlsRef = useRef(null);
  const triggerChatMessageRef = useRef(null);
  const [originalEmail, setOriginalEmail] = useState('');
  const [splitPx, setSplitPx] = useState(560);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [mobileW, setMobileW] = useState(() => window.innerWidth);
  const { tutorial, setTutorialStep } = useAppStore();
  const [showEntryTour, setShowEntryTour] = useState(() => !location.state?.startVoice && !localStorage.getItem(STORAGE.TOUR_PROJECT_DONE) && !useAppStore.getState().tutorial.active);
  const [showDocTour, setShowDocTour] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [showPhotoUpload, setShowPhotoUpload] = useState(false);
  const [showPhotoOffer, setShowPhotoOffer] = useState(false);
  const [showProfileBadge, setShowProfileBadge] = useState(false);
  const hasOfferedPhotoRef = useRef(false);
  const prevStreamingRef = useRef(false);

  const profilePollRef = useRef(null);
  const containerRef = useRef(null);
  const touchStartXRef = useRef(null);
  const touchStartYRef = useRef(null);

  useEffect(() => { voiceModeRef.current = voiceMode; }, [voiceMode]);

  const { speak, stopSpeaking, speed, setSpeed } = useVoice({
    onSpeakStart: () => {
      setIsSpeaking(true);
      if (voiceModeRef.current) {
        voiceControlsRef.current?.pauseSTT();
        voiceControlsRef.current?.startButtInMonitor({
          onButtIn: () => {
            stopSpeaking();
            voiceControlsRef.current?.resumeSTT(0);
          },
        });
      }
    },
    onSpeakEnd: () => {
      setIsSpeaking(false);
      if (voiceModeRef.current) {
        voiceControlsRef.current?.stopButtInMonitor();
        voiceControlsRef.current?.resumeSTT(400);
      }
    },
  });

  const toggleMute = useCallback(() => {
    setIsMuted(v => {
      const next = !v;
      localStorage.setItem('verova_muted', next);
      if (next) stopSpeaking();
      return next;
    });
  }, [stopSpeaking]);

  const handleAISentence = useCallback((sentence) => {
    if (!isMuted) speak(sentence);
  }, [speak, isMuted]);

  const handleAIResponse = useCallback((_text) => {}, []);

  const handleEnterVoiceMode = useCallback(() => {
    setVoiceMode(true);
    setTimeout(() => autoListenRef.current?.(), 150);
  }, []);

  // "Talk it out" from the new-project modal: enter voice mode once the
  // project has loaded, then clear the route state so a refresh doesn't
  // re-open the mic.
  useEffect(() => {
    if (loading || !startVoiceRef.current) return;
    startVoiceRef.current = false;
    handleEnterVoiceMode();
    navigate(location.pathname, { replace: true, state: {} });
  }, [loading, handleEnterVoiceMode, navigate, location.pathname]);

  const handleExitVoiceMode = useCallback(() => {
    setVoiceMode(false);
    stopSpeaking();
  }, [stopSpeaking]);

  useEffect(() => {
    const check = () => { setIsMobile(window.innerWidth < 768); setMobileW(window.innerWidth); };
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e) => {
    if (touchStartXRef.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartXRef.current;
    const dy = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0 && mobileTab === 'chat') setMobileTab('document');
      if (dx > 0 && mobileTab === 'document') setMobileTab('chat');
    }
  };

  useEffect(() => {
    Promise.all([
      fetchProject(projectId),
      fetchConversation(projectId),
      fetchProfile(projectId),
    ]).then(([p, msgs, prof]) => {
      if (!p) { navigate('/'); return; }
      setProject(p);
      setDocumentType(p.document_type || 'essay');
      if (p.document_content) {
        setInitialDocument(p.document_content);
        setHasDocument(true);
      }
      if (msgs.length > 0) setMessages(msgs.map(m => ({ ...m, animate: false })));
      setProfile(prof);
      setLoading(false);
    }).catch(() => navigate('/'));
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const active = isAITyping || isStreaming;
    if (active) {
      profilePollRef.current = setInterval(() => {
        fetchProfile(projectId).then(p => setProfile(p)).catch(() => {});
      }, 4000);
    } else {
      clearInterval(profilePollRef.current);
      fetchProfile(projectId).then(p => setProfile(p)).catch(() => {});
    }
    return () => clearInterval(profilePollRef.current);
  }, [isAITyping, isStreaming]);

  useEffect(() => {
    if (prevStreamingRef.current && !isStreaming) {
      if (documentType === 'resume' && !hasOfferedPhotoRef.current && hasDocument) {
        hasOfferedPhotoRef.current = true;
        setShowPhotoOffer(true);
      }
      if (hasDocument && !localStorage.getItem(STORAGE.insightShown(projectId))) {
        setTimeout(() => {
          fetchProfile(projectId).then(freshProfile => {
            const msg = buildInsightMessage(freshProfile);
            if (msg) {
              setMessages(prev => [...prev, {
                id: `insight-${Date.now()}`,
                role: 'assistant',
                content: msg,
                createdAt: Date.now(),
              }]);
              localStorage.setItem(STORAGE.insightShown(projectId), 'true');
            }
          }).catch(() => {});
        }, 2000);
      }
    }
    prevStreamingRef.current = isStreaming;
  }, [isStreaming, documentType, hasDocument, projectId]);

  useEffect(() => {
    if (profile.style_markers?.length > 0 && !localStorage.getItem(STORAGE.profileBadgeSeen(projectId))) {
      setShowProfileBadge(true);
    }
  }, [profile, projectId]);

  useEffect(() => {
    if (hasDocument && !isStreaming && !tutorial.active && !localStorage.getItem(STORAGE.TOUR_DOC_DONE)) {
      const t = setTimeout(() => setShowDocTour(true), 800);
      return () => clearTimeout(t);
    }
  }, [hasDocument, isStreaming, tutorial.active]);

  // Landing here mid-tutorial means project creation succeeded — advance past
  // modal-setup now (rather than on click) so a failed creation doesn't strand
  // the tutorial on a step whose UI has already closed.
  useEffect(() => {
    if (tutorial.active && tutorial.step === 'modal-setup') setTutorialStep('project-chat');
  }, []);

  // Keep the right mobile panel in view for whichever tutorial step is active
  useEffect(() => {
    if (!tutorial.active) return;
    if (tutorial.step === 'project-doc') setMobileTab('document');
    else if (['project-chat', 'project-voice', 'project-profile'].includes(tutorial.step)) setMobileTab('chat');
  }, [tutorial.active, tutorial.step]);

  const handleOpenProfile = useCallback(() => {
    setSidebarOpen(v => !v);
    setShowProfileBadge(false);
    localStorage.setItem(STORAGE.profileBadgeSeen(projectId), 'true');
  }, [projectId]);

  const handleShouldStartDoc = useCallback((type) => {
    setDocumentType(type);
    setTriggerGenerate(true);
    setMobileTab('document');
  }, []);

  const handleGenerateHandled = useCallback(() => {
    setTriggerGenerate(false);
  }, []);

  const handleRewriteRequest = useCallback(({ pastedText, context }) => {
    setRewriteTrigger({ pastedText, context });
    setMobileTab('document');
  }, []);

  const handleDocumentTypeChange = useCallback((type) => {
    if (type === documentType) return;
    setDocumentType(type);
    updateProjectFields(projectId, { document_type: type }).catch(err =>
      console.error('[doc type save error]', err)
    );
    setMessages(prev => [...prev, {
      id: `type-change-${Date.now()}`,
      role: 'system',
      content: `switched to ${type}`,
    }]);
  }, [documentType, projectId]);

  const handleImproveRequest = useCallback((document, critique, docType) => {
    if (!triggerChatMessageRef.current) return;
    const infoNeeded = critique?.informationNeeded?.length
      ? critique.informationNeeded.join('; ')
      : 'details that would make this stronger';
    const msg = `I want to improve my ${docType}. Here's the information that would strengthen it: ${infoNeeded}. Can you ask me about these?`;
    setMobileTab('chat');
    setTimeout(() => triggerChatMessageRef.current?.(msg), 100);
  }, []);

  // Send a question to the chat on the user's behalf (e.g. from the voice check)
  // and bring the chat into view on mobile.
  const handleAskInChat = useCallback((text) => {
    if (!text?.trim() || !triggerChatMessageRef.current) return;
    setMobileTab('chat');
    setTimeout(() => triggerChatMessageRef.current?.(text), 100);
  }, []);

  const handleReset = async () => {
    if (!window.confirm('Clear this conversation? The document will remain.')) return;
    try {
      stopSpeaking();
      await resetChat(projectId);
      setMessages([]);
      setTriggerGenerate(false);
      setIsStreaming(false);
      setMobileTab('chat');
    } catch (err) {
      console.error('[reset error]', err);
    }
  };

  const handlePinToggle = useCallback(async (newPinned) => {
    try {
      await updateProjectFields(projectId, { pinned: newPinned });
      setProject(prev => prev ? { ...prev, pinned: newPinned } : prev);
    } catch (err) {
      console.error('[pin error]', err);
    }
  }, [projectId]);

  const handleDelete = useCallback(async () => {
    try {
      await deleteProject(projectId);
      navigate('/');
    } catch (err) {
      console.error('[delete error]', err);
    }
  }, [projectId, navigate]);

  const saveTitle = (value) => {
    const trimmed = value.trim();
    if (trimmed && trimmed !== project?.title) {
      updateProjectFields(projectId, { title: trimmed })
        .then(() => setProject(p => ({ ...p, title: trimmed })))
        .catch(console.error);
    }
    setEditingTitle(false);
  };

  if (loading) {
    if (isMobile) {
      return (
        <div style={{ height: '100dvh', background: 'var(--ds-bg)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '12px 14px 6px', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--ds-surface)', borderRadius: 100, padding: '10px 16px', border: '1px solid var(--ds-line)' }}>
              <Skeleton className="h-3 w-16 rounded-full" />
              <span style={{ color: 'var(--ds-ink-3)', fontSize: 13 }}>/</span>
              <Skeleton className="h-3 w-24 rounded-full" />
            </div>
          </div>
          <div className="flex-1 flex flex-col gap-5 px-4 py-6 overflow-hidden animate-fade-in">
            <div className="flex gap-3 items-end">
              <div className="w-1.5 h-1.5 rounded-full bg-amber-400/30 shrink-0 mb-1" />
              <Skeleton className="h-14 w-4/5 rounded-2xl rounded-tl-sm" />
            </div>
            <div className="flex justify-end">
              <Skeleton className="h-10 w-2/3 rounded-2xl rounded-br-sm" />
            </div>
            <div className="flex gap-3 items-end">
              <div className="w-1.5 h-1.5 rounded-full bg-amber-400/30 shrink-0 mb-1" />
              <Skeleton className="h-20 w-4/5 rounded-2xl rounded-tl-sm" />
            </div>
          </div>
          <div style={{ padding: '12px 14px', borderTop: '1px solid var(--ds-line)' }}>
            <Skeleton className="h-12 w-full rounded-2xl" />
          </div>
        </div>
      );
    }
    return (
      <div style={{ height: '100dvh', background: 'var(--ds-bg)', display: 'flex', flexDirection: 'column' }}>
        {/* Skeleton topbar */}
        <div className="ds-topbar hidden md:flex">
          <div className="ds-crumbs">
            <span style={{ color: 'var(--ds-ink-3)', fontSize: '13px' }}>projects</span>
            <span className="ds-crumbs-sep">/</span>
            <span className="ds-crumbs-now" style={{ width: '120px', height: '14px', background: 'var(--ds-line)', borderRadius: '4px', display: 'inline-block' }} />
          </div>
        </div>
        <div className="w-screen bg-[#0a0a0f] flex font-body flex-1" style={{ overflow: 'hidden' }}>
          <div className="flex flex-col h-full border-r border-white/[0.06] animate-fade-in" style={{ width: '560px', flexShrink: 0 }}>
            <div className="px-5 py-4 border-b border-white/[0.06] flex items-center gap-3">
              <Skeleton className="h-4 w-24" />
            </div>
            <div className="flex-1 flex flex-col gap-5 px-5 py-6 overflow-hidden">
              <div className="flex gap-3 items-end">
                <div className="w-1.5 h-1.5 rounded-full bg-amber-400/30 shrink-0 mb-1" />
                <Skeleton className="h-14 w-3/4 rounded-2xl rounded-tl-sm" />
              </div>
              <div className="flex justify-end">
                <Skeleton className="h-10 w-1/2 rounded-2xl rounded-br-sm" />
              </div>
              <div className="flex gap-3 items-end">
                <div className="w-1.5 h-1.5 rounded-full bg-amber-400/30 shrink-0 mb-1" />
                <Skeleton className="h-20 w-4/5 rounded-2xl rounded-tl-sm" />
              </div>
            </div>
            <div className="px-4 py-4 border-t border-white/[0.06]">
              <Skeleton className="h-11 w-full rounded-2xl" />
            </div>
          </div>
          <div className="flex-1 flex flex-col h-full animate-fade-in">
            <div className="px-6 py-3 border-b border-white/[0.06] flex items-center gap-3">
              <Skeleton className="h-4 w-16 rounded-full" />
              <Skeleton className="h-4 w-20 rounded-full" />
              <div className="ml-auto flex gap-2">
                <Skeleton className="h-4 w-12 rounded-full" />
                <Skeleton className="h-4 w-12 rounded-full" />
              </div>
            </div>
            <div className="flex-1 px-10 py-10 flex flex-col gap-4">
              <Skeleton className="h-7 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5 mt-2" />
              <Skeleton className="h-4 w-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{ height: '100dvh', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'var(--ds-bg)' }}
      onClick={() => {
        if (!window._audioUnlocked) {
          const audio = new Audio();
          audio.play().catch(() => {});
          window._audioUnlocked = true;
        }
      }}
    >
      {/* ── Mobile header — floating pill ─────────────────────────── */}
      {isMobile && <div className="shrink-0 px-3 pt-3 pb-1">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--ds-surface)', borderRadius: 100, padding: '8px 8px 8px 14px', border: '1px solid var(--ds-line)' }}>
          {/* Back */}
          <button onClick={() => navigate('/')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ds-ink-3)', display: 'grid', placeItems: 'center', padding: 2, flexShrink: 0 }}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M11 14L7 9l4-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
          {/* Title */}
          {editingTitle ? (
            <input ref={titleInputRef} value={titleInput} onChange={e => setTitleInput(e.target.value)} onBlur={() => saveTitle(titleInput)} onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setEditingTitle(false); }} style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontFamily: 'Instrument Serif', fontSize: 17, color: 'var(--ds-ink)', minWidth: 0 }} autoFocus />
          ) : (
            <span onClick={() => { setTitleInput(project?.title || ''); setEditingTitle(true); }} style={{ flex: 1, fontFamily: 'Instrument Serif', fontSize: 17, color: 'var(--ds-ink)', cursor: 'text', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
              {project?.title || 'untitled'}
            </span>
          )}
          {/* Autosaved */}
          <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--ds-ink-3)', flexShrink: 0 }}>
            <span style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--ds-amber)', display: 'block' }} />
            autosaved
          </span>
          {/* Profile */}
          <button onClick={handleOpenProfile} style={{ position: 'relative', background: 'var(--ds-bg-elev)', border: '1px solid var(--ds-line)', cursor: 'pointer', color: 'var(--ds-ink-3)', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontFamily: 'inherit', flexShrink: 0, padding: '4px 8px', borderRadius: 100 }}>
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="4.5" r="2.5" stroke="currentColor" strokeWidth="1.3"/><path d="M1.5 12c0-2.485 2.462-4.5 5.5-4.5s5.5 2.015 5.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
            profile
            {showProfileBadge && (
              <span style={{ position: 'absolute', top: 2, right: 2, width: 7, height: 7, borderRadius: '50%', background: 'rgba(245,166,35,1)', boxShadow: '0 0 6px rgba(245,166,35,0.8)' }} />
            )}
          </button>
          {/* Settings */}
          <button onClick={() => setMobileSettingsOpen(true)} style={{ background: 'var(--ds-bg-elev)', border: '1px solid var(--ds-line)', cursor: 'pointer', color: 'var(--ds-ink-3)', display: 'grid', placeItems: 'center', padding: 6, borderRadius: 50, flexShrink: 0 }}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="2.5" stroke="currentColor" strokeWidth="1.3"/><path d="M8 1.5v1M8 13.5v1M1.5 8h1M13.5 8h1M3.4 3.4l.7.7M11.9 11.9l.7.7M3.4 12.6l.7-.7M11.9 4.1l.7-.7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
          </button>
        </div>
        {/* Breadcrumbs + reset */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 4px 0' }}>
          <span style={{ fontSize: 11, color: 'var(--ds-ink-4)', fontFamily: 'var(--ds-font-mono)' }}>projects / {project?.title || 'untitled'}</span>
          <button onClick={handleReset} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: 'var(--ds-ink-3)', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 4 }}>
            reset
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M2 7A5 5 0 1 1 7 12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M2 4v3h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
        </div>
      </div>}

      {/* ── Desktop topbar ────────────────────────────────────────── */}
      {!isMobile && <header className="ds-topbar">
        {/* Breadcrumbs — title is editable in place */}
        <div className="ds-crumbs">
          <button
            onClick={() => navigate('/')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ds-ink-3)', fontSize: '13px', fontFamily: 'inherit', padding: 0, transition: 'color 0.15s' }}
            onMouseEnter={e => e.currentTarget.style.color = 'var(--ds-ink)'}
            onMouseLeave={e => e.currentTarget.style.color = 'var(--ds-ink-3)'}
          >
            projects
          </button>
          <span className="ds-crumbs-sep">/</span>
          {editingTitle ? (
            <input
              value={titleInput}
              onChange={e => setTitleInput(e.target.value)}
              onBlur={() => saveTitle(titleInput)}
              onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setEditingTitle(false); }}
              autoFocus
              className="ds-crumbs-now"
              style={{ border: 'none', outline: 'none', background: 'transparent', color: 'var(--ds-ink)', fontFamily: 'inherit', fontSize: 'inherit', padding: 0, width: `${Math.max(80, (titleInput.length + 2) * 8)}px` }}
            />
          ) : (
            <span
              className="ds-crumbs-now"
              onClick={() => { setTitleInput(project?.title || ''); setEditingTitle(true); }}
              title="click to rename"
              style={{ cursor: 'text' }}
            >
              {project?.title || 'untitled'}
            </span>
          )}
        </div>

        <div style={{ flex: 1 }} />

        {/* Autosave indicator */}
        <span className="ds-save-state">
          <span className="ds-save-dot" />
          autosaved
        </span>

        {/* Topbar actions */}
        <div className="ds-topbar-actions">
          <button
            onClick={handleOpenProfile}
            className="ds-btn ds-btn-ghost"
            style={{ fontSize: '13px', padding: '6px 14px', position: 'relative' }}
          >
            profile
            {showProfileBadge && (
              <span style={{ position: 'absolute', top: 5, right: 5, width: 7, height: 7, borderRadius: '50%', background: 'rgba(245,166,35,1)', boxShadow: '0 0 6px rgba(245,166,35,0.8)' }} />
            )}
          </button>
          <button
            onClick={handleReset}
            className="ds-btn ds-btn-outline"
            style={{ fontSize: '13px', padding: '6px 14px' }}
          >
            reset chat
          </button>
        </div>
      </header>}

      {/* ── Main content: desktop flex+divider | mobile slide ────── */}
      {/* Outer wrapper: grows to fill remaining height, clips overflow */}
      <div
        ref={containerRef}
        style={isMobile
          ? { position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }
          : { display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }
        }
        onTouchStart={isMobile ? handleTouchStart : undefined}
        onTouchEnd={isMobile ? handleTouchEnd : undefined}
      >
        {/* Mobile: absolute-positioned slide (gives children definite height) */}
        {isMobile && (
          <div
            style={{
              position: 'absolute', inset: 0,
              display: 'flex',
              width: `${mobileW * 2}px`,
              transform: mobileTab === 'document' ? `translateX(-${mobileW}px)` : 'translateX(0)',
              transition: 'transform 0.3s cubic-bezier(0.33, 1, 0.68, 1)',
              touchAction: 'pan-y',
            }}
          >
            {/* Chat panel */}
            <div style={{ width: mobileW, height: '100%', flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              {documentType === 'email response' && (
                <div style={{ padding: '10px 14px 0', flexShrink: 0 }}>
                  <textarea
                    value={originalEmail}
                    onChange={e => setOriginalEmail(e.target.value)}
                    placeholder="Paste the original email"
                    rows={3}
                    style={{ width: '100%', background: 'var(--ds-surface)', border: '1px solid var(--ds-line)', borderRadius: 10, padding: '8px 12px', fontSize: 12, fontFamily: 'inherit', color: 'var(--ds-ink)', resize: 'none', outline: 'none', lineHeight: 1.5 }}
                  />
                </div>
              )}
              {documentType === 'rewrite' ? (
                <RewritePanel onRewriteRequest={handleRewriteRequest} isStreaming={isStreaming} projectId={projectId} />
              ) : (
                <Chat
                  messages={messages} onMessagesChange={setMessages} onAITyping={setIsAITyping}
                  onShouldStartDoc={handleShouldStartDoc} isStreaming={isStreaming} documentType={documentType}
                  originalEmail={originalEmail} onAIResponse={handleAIResponse} onAISentence={handleAISentence}
                  stopSpeaking={stopSpeaking} isSpeaking={isSpeaking} hasDocument={hasDocument}
                  onVoiceDocInstruction={(text) => setVoiceDocInstruction({ text, ts: Date.now() })}
                  projectId={projectId} isMuted={isMuted}
                  onToggleMute={toggleMute}
                  voiceSpeed={speed} onSpeedChange={setSpeed} onProfile={handleOpenProfile} profileHasNew={showProfileBadge}
                  onReset={handleReset}
                  onTour={() => { localStorage.removeItem(STORAGE.TOUR_PROJECT_DONE); localStorage.removeItem(STORAGE.TOUR_DOC_DONE); setShowEntryTour(true); }}
                  voiceMode={voiceMode} starter={starter} onRegisterAutoListen={(fn) => { autoListenRef.current = fn; }}
                  onRegisterVoiceControls={(controls) => { voiceControlsRef.current = controls; }}
                  onRegisterTriggerMessage={(fn) => { triggerChatMessageRef.current = fn; }}
                  onEnterVoiceMode={handleEnterVoiceMode} onExitVoiceMode={handleExitVoiceMode}
                  showPhotoOffer={showPhotoOffer}
                  onPhotoAccept={() => { setShowPhotoOffer(false); setShowPhotoUpload(true); }}
                  onPhotoDecline={() => setShowPhotoOffer(false)}
                  onPhotoIntentDetected={() => setShowPhotoUpload(true)}
                  isMobile={isMobile}
                />
              )}
            </div>
            {/* Doc panel */}
            <div style={{ width: mobileW, height: '100%', flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <DocumentPanel
                documentType={documentType} onDocumentTypeChange={handleDocumentTypeChange}
                triggerGenerate={triggerGenerate} onStreamingChange={setIsStreaming}
                onGenerateHandled={handleGenerateHandled} triggerRewrite={rewriteTrigger}
                onRewriteHandled={() => setRewriteTrigger(null)} voiceInstruction={voiceDocInstruction}
                onDocumentChange={setHasDocument} projectId={projectId} initialDocument={initialDocument}
                onImproveRequest={handleImproveRequest} onAskInChat={handleAskInChat} originalEmail={originalEmail} onOriginalEmailChange={setOriginalEmail}
                onClearDocument={() => { setHasDocument(false); setMobileTab('chat'); }}
                project={project} onPinToggle={handlePinToggle} onDelete={handleDelete}
                showPhotoUpload={showPhotoUpload} onRequestPhotoUpload={() => setShowPhotoUpload(true)}
              />
            </div>
          </div>
        )}

        {/* Desktop: flex row with resizable divider */}
        {!isMobile && (<>
        {/* Chat side */}
        <div
          style={{ width: `${splitPx}px`, flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        >
          {documentType === 'email response' && (
            <div style={{ padding: '10px 16px 0', flexShrink: 0 }}>
              <textarea
                value={originalEmail}
                onChange={e => setOriginalEmail(e.target.value)}
                placeholder="Paste the original email"
                rows={3}
                style={{ width: '100%', background: 'var(--ds-surface)', border: '1px solid var(--ds-line)', borderRadius: 10, padding: '8px 12px', fontSize: 12, fontFamily: 'inherit', color: 'var(--ds-ink)', resize: 'none', outline: 'none', lineHeight: 1.5 }}
              />
            </div>
          )}
          {documentType === 'rewrite' ? (
            <RewritePanel
              onRewriteRequest={handleRewriteRequest}
              isStreaming={isStreaming}
              projectId={projectId}
            />
          ) : (
            <Chat
              messages={messages}
              onMessagesChange={setMessages}
              onAITyping={setIsAITyping}
              onShouldStartDoc={handleShouldStartDoc}
              isStreaming={isStreaming}
              documentType={documentType}
              originalEmail={originalEmail}
              onAIResponse={handleAIResponse}
              onAISentence={handleAISentence}
              stopSpeaking={stopSpeaking}
              isSpeaking={isSpeaking}
              hasDocument={hasDocument}
              onVoiceDocInstruction={(text) => setVoiceDocInstruction({ text, ts: Date.now() })}
              projectId={projectId}
              isMuted={isMuted}
              onToggleMute={toggleMute}
              voiceSpeed={speed}
              onSpeedChange={setSpeed}
              onProfile={handleOpenProfile} profileHasNew={showProfileBadge}
              onReset={handleReset}
              onTour={() => {
                localStorage.removeItem(STORAGE.TOUR_PROJECT_DONE);
                localStorage.removeItem(STORAGE.TOUR_DOC_DONE);
                setShowEntryTour(true);
              }}
              voiceMode={voiceMode} starter={starter}
              onRegisterAutoListen={(fn) => { autoListenRef.current = fn; }}
              onRegisterVoiceControls={(controls) => { voiceControlsRef.current = controls; }}
              onRegisterTriggerMessage={(fn) => { triggerChatMessageRef.current = fn; }}
              onEnterVoiceMode={handleEnterVoiceMode}
              onExitVoiceMode={handleExitVoiceMode}
              showPhotoOffer={showPhotoOffer}
              onPhotoAccept={() => { setShowPhotoOffer(false); setShowPhotoUpload(true); }}
              onPhotoDecline={() => setShowPhotoOffer(false)}
              onPhotoIntentDetected={() => setShowPhotoUpload(true)}
            />
          )}
        </div>

        {/* Draggable divider */}
        <div
            onMouseDown={(e) => {
              const startX = e.clientX;
              const startPx = splitPx;
              const onMove = (mv) => {
                if (!containerRef.current) return;
                const maxPx = containerRef.current.offsetWidth * 0.75;
                const minPx = containerRef.current.offsetWidth * 0.25;
                setSplitPx(Math.min(maxPx, Math.max(minPx, startPx + (mv.clientX - startX))));
              };
              const onUp = () => {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
              };
              document.addEventListener('mousemove', onMove);
              document.addEventListener('mouseup', onUp);
              e.preventDefault();
            }}
            style={{
              width: '4px',
              flexShrink: 0,
              cursor: 'col-resize',
              background: 'var(--ds-line)',
              transition: 'background 0.15s',
              position: 'relative',
              zIndex: 1,
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--ds-amber)'; e.currentTarget.style.opacity = '0.5'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--ds-line)'; e.currentTarget.style.opacity = '1'; }}
          />

        {/* Document side */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
          <DocumentPanel
            documentType={documentType} onDocumentTypeChange={handleDocumentTypeChange}
            triggerGenerate={triggerGenerate} onStreamingChange={setIsStreaming}
            onGenerateHandled={handleGenerateHandled} triggerRewrite={rewriteTrigger}
            onRewriteHandled={() => setRewriteTrigger(null)} voiceInstruction={voiceDocInstruction}
            onDocumentChange={setHasDocument} projectId={projectId} initialDocument={initialDocument}
            onImproveRequest={handleImproveRequest} onAskInChat={handleAskInChat} onOriginalEmailChange={setOriginalEmail}
            onClearDocument={() => { setHasDocument(false); setMobileTab('chat'); }}
            project={project} onPinToggle={handlePinToggle} onDelete={handleDelete}
            showPhotoUpload={showPhotoUpload} onRequestPhotoUpload={() => setShowPhotoUpload(true)}
          />
        </div>
        </>)}
      </div>

      {/* ── Mobile dot indicators ─────────────────────────────────── */}
      <div className="md:hidden flex items-center justify-center gap-1 py-2 shrink-0">
        {['chat', 'document'].map(tab => (
          /* Outer button has a 44px touch target (required for iOS Safari).
             The visual dot lives in the inner span so its size transitions
             don't affect the hit area. cursor:pointer + touch-action:manipulation
             prevent the 300ms tap delay and fix Safari's pointer-event quirks. */
          <button
            key={tab}
            onClick={() => setMobileTab(tab)}
            aria-label={`Switch to ${tab}`}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              touchAction: 'manipulation',
              padding: 0,
              width: 44,
              height: 44,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <span
              className={[
                'rounded-full block transition-all duration-300',
                mobileTab === tab ? 'w-4 h-1.5 bg-amber-400' : 'w-1.5 h-1.5 mobile-tab-dot-inactive',
              ].join(' ')}
            />
          </button>
        ))}
      </div>

      {/* ── Mobile settings bottom sheet ─────────────────────────── */}
      {mobileSettingsOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end"
          onClick={() => setMobileSettingsOpen(false)}
        >
          <div className="absolute inset-0 bg-black/50" />
          <div
            className="relative w-full bg-[#141420] rounded-t-3xl border-t border-white/[0.06] px-6 pt-4 pb-8"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-8 h-1 bg-white/10 rounded-full mx-auto mb-6" />
            <div className="mb-5">
              <div className="text-white/30 text-[10px] uppercase tracking-widest font-body mb-3">voice speed</div>
              <div className="flex gap-2">
                {[{ label: '0.75×', value: 0.75 }, { label: '1×', value: 1.0 }, { label: '1.25×', value: 1.25 }].map(({ label, value }) => (
                  <button
                    key={value}
                    onClick={() => setSpeed(value)}
                    className={[
                      'flex-1 py-2.5 rounded-full text-sm font-body transition-all duration-150',
                      speed === value
                        ? 'bg-amber-400 text-[#0a0a0f] font-medium'
                        : 'bg-white/[0.06] text-white/40',
                    ].join(' ')}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between py-4 border-t border-white/[0.04]">
              <span className="text-sm text-white/50 font-body">voice</span>
              <button
                onClick={toggleMute}
                className={[
                  'px-5 py-2 rounded-full text-sm font-body transition-all',
                  isMuted ? 'bg-white/[0.08] text-white/30' : 'bg-white/[0.06] text-white/60',
                ].join(' ')}
              >
                {isMuted ? 'muted' : 'on'}
              </button>
            </div>
            <button
              onClick={() => setMobileSettingsOpen(false)}
              className="w-full mt-4 py-3 rounded-full bg-white/[0.06] text-white/40 text-sm font-body transition-all"
            >
              done
            </button>
          </div>
        </div>
      )}

      <ProfileSidebar
        profile={profile}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onProfileUpdate={(updated) => setProfile(updated)}
      />

      {tutorial.active && ['project-chat', 'project-doc', 'project-voice', 'project-profile', 'summary'].includes(tutorial.step) && (
        <OnboardingTutorial step={tutorial.step} />
      )}
      {showEntryTour && (
        <ProjectTour
          phase="entry"
          onComplete={() => { setShowEntryTour(false); if (isMobile) setMobileTab('chat'); }}
          onStep={s => { if (isMobile) setMobileTab(s === 8 ? 'document' : 'chat'); }}
        />
      )}
      {showDocTour && !showEntryTour && (
        <ProjectTour phase="document" onComplete={() => setShowDocTour(false)} />
      )}
    </div>
  );
}
