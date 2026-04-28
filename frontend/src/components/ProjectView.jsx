import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Chat from './Chat';
import RewritePanel from './RewritePanel';
import DocumentPanel from './DocumentPanel';
import ProfileSidebar from './ProfileSidebar';
import ProjectTour from './ProjectTour';
import Skeleton from './Skeleton';
import { fetchConversation, fetchProfile, fetchProject, resetChat, updateProjectFields, deleteProject } from '../api';
import { useVoice } from '../hooks/useVoice';

export default function ProjectView() {
  const { id } = useParams();
  const projectId = Number(id);
  const navigate = useNavigate();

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
  const [isMuted, setIsMuted] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const titleInputRef = useRef(null);
  const [voiceMode, setVoiceMode] = useState(false);
  const voiceModeRef = useRef(false);
  const autoListenRef = useRef(null);
  const voiceControlsRef = useRef(null); // { pauseSTT, resumeSTT, startButtInMonitor, stopButtInMonitor } from Chat's useVoice instance
  const triggerChatMessageRef = useRef(null); // programmatic message send for "improve" button
  const [originalEmail, setOriginalEmail] = useState('');
  const [leftWidth, setLeftWidth] = useState(45); // percent — desktop only
  // Mobile-specific
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [mobileW, setMobileW] = useState(() => window.innerWidth);
  // In-project tour
  const [showEntryTour, setShowEntryTour] = useState(() => !localStorage.getItem('verova_project_tour_done'));
  const [showDocTour, setShowDocTour] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);

  const [showPhotoUpload, setShowPhotoUpload] = useState(false);
  const [showPhotoOffer, setShowPhotoOffer] = useState(false);
  const hasOfferedPhotoRef = useRef(false);
  const prevStreamingRef = useRef(false);

  const profilePollRef = useRef(null);
  const containerRef = useRef(null);
  const isDraggingRef = useRef(false);
  const touchStartXRef = useRef(null);
  const touchStartYRef = useRef(null);

  // Keep voiceModeRef in sync so onSpeakEnd closure always reads the latest value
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

  // Called per sentence during streaming — starts TTS immediately as text arrives
  const handleAISentence = useCallback((sentence) => {
    if (!isMuted) speak(sentence);
  }, [speak, isMuted]);

  // Called with full cleaned message when stream ends — used for voice mode turn-taking
  const handleAIResponse = useCallback((_text) => {
    // TTS is handled sentence-by-sentence via handleAISentence
  }, []);

  const handleEnterVoiceMode = useCallback(() => {
    setVoiceMode(true);
    // Kick off first listen after a short delay (overlay needs to mount)
    setTimeout(() => autoListenRef.current?.(), 150);
  }, []);

  const handleExitVoiceMode = useCallback(() => {
    setVoiceMode(false);
    stopSpeaking();
    // stopListening is handled inside Chat via the voiceMode prop changing
  }, [stopSpeaking]);

  // Track mobile breakpoint
  useEffect(() => {
    const check = () => { setIsMobile(window.innerWidth < 768); setMobileW(window.innerWidth); };
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Draggable divider — desktop only
  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDraggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftWidth(Math.min(70, Math.max(25, pct)));
    };
    const handleMouseUp = () => { isDraggingRef.current = false; document.body.style.cursor = ''; document.body.style.userSelect = ''; };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const handleDividerMouseDown = (e) => {
    e.preventDefault();
    isDraggingRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  // Swipe handlers — mobile only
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
    // Only register if horizontal swipe dominates vertical
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0 && mobileTab === 'chat') setMobileTab('document');
      if (dx > 0 && mobileTab === 'document') setMobileTab('chat');
    }
  };

  // Load project + conversation + profile on mount (parallel)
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

  // Poll profile while AI is active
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

  // After a resume finishes generating, offer to add a profile photo (once per session)
  useEffect(() => {
    if (prevStreamingRef.current && !isStreaming && documentType === 'resume' && !hasOfferedPhotoRef.current && hasDocument) {
      hasOfferedPhotoRef.current = true;
      setShowPhotoOffer(true);
    }
    prevStreamingRef.current = isStreaming;
  }, [isStreaming, documentType, hasDocument]);

  // Trigger doc-tools tour the first time a document is ready
  useEffect(() => {
    if (hasDocument && !isStreaming && !localStorage.getItem('verova_doc_tour_done')) {
      // Small delay so the document panel has rendered its buttons
      const t = setTimeout(() => setShowDocTour(true), 800);
      return () => clearTimeout(t);
    }
  }, [hasDocument, isStreaming]);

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

  // Called by DocumentPanel's "improve" button — injects a targeted improvement prompt
  // into the chat based on Verova's Take weaknesses, then switches to chat tab
  const handleDocumentTypeChange = useCallback((type) => {
    if (type === documentType) return;
    setDocumentType(type);
    updateProjectFields(projectId, { document_type: type }).catch(err =>
      console.error('[doc type save error]', err)
    );
    // Inject a visual-only event into the chat thread so the AI sees the switch in history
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

  if (loading) {
    return (
      <div className="w-screen bg-[#0a0a0f] flex font-body" style={{ height: '100dvh' }}>
        {/* Chat skeleton */}
        <div className="flex flex-col h-full border-r border-white/[0.06] animate-fade-in" style={{ width: '45%' }}>
          {/* Header */}
          <div className="px-5 py-4 border-b border-white/[0.06] flex items-center gap-3">
            <Skeleton className="h-4 w-24" />
          </div>
          {/* Messages */}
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
            <div className="flex justify-end">
              <Skeleton className="h-10 w-2/5 rounded-2xl rounded-br-sm" />
            </div>
            <div className="flex gap-3 items-end">
              <div className="w-1.5 h-1.5 rounded-full bg-amber-400/30 shrink-0 mb-1" />
              <Skeleton className="h-16 w-3/4 rounded-2xl rounded-tl-sm" />
            </div>
          </div>
          {/* Input */}
          <div className="px-4 py-4 border-t border-white/[0.06]">
            <Skeleton className="h-11 w-full rounded-2xl" />
          </div>
        </div>

        {/* Document skeleton */}
        <div className="flex-1 flex flex-col h-full animate-fade-in">
          {/* Toolbar */}
          <div className="px-6 py-3 border-b border-white/[0.06] flex items-center gap-3">
            <Skeleton className="h-4 w-16 rounded-full" />
            <Skeleton className="h-4 w-20 rounded-full" />
            <div className="ml-auto flex gap-2">
              <Skeleton className="h-4 w-12 rounded-full" />
              <Skeleton className="h-4 w-12 rounded-full" />
            </div>
          </div>
          {/* Content */}
          <div className="flex-1 px-10 py-10 flex flex-col gap-4">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-full mt-2" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4 mt-2" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-screen overflow-hidden bg-[#0a0a0f] flex flex-col font-body"
      style={{ height: '100dvh' }}
      onClick={() => {
        if (!window._audioUnlocked) {
          const audio = new Audio();
          audio.play().catch(() => {});
          window._audioUnlocked = true;
        }
      }}
    >

      {/* ── Mobile header ─────────────────────────────────────────── */}
      <div className="md:hidden flex items-center justify-between px-4 py-3 border-b border-white/[0.06] shrink-0">
        <button
          onClick={() => navigate('/')}
          className="text-white/25 hover:text-white/60 transition-colors p-1"
          aria-label="Back to projects"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M10 12L6 8l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <div className="flex items-center gap-2">
          {editingTitle ? (
            <input
              ref={titleInputRef}
              value={titleInput}
              onChange={e => setTitleInput(e.target.value)}
              onBlur={() => {
                const trimmed = titleInput.trim();
                if (trimmed && trimmed !== project?.title) {
                  updateProjectFields(projectId, { title: trimmed }).then(() => {
                    setProject(p => ({ ...p, title: trimmed }));
                  }).catch(console.error);
                }
                setEditingTitle(false);
              }}
              onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setEditingTitle(false); }}
              className="font-heading text-base text-[#f0ece4] bg-transparent border-b border-amber-400/40 outline-none w-40"
              autoFocus
            />
          ) : (
            <span
              className="font-heading text-base text-[#f0ece4] cursor-pointer hover:text-amber-400/80 transition-colors"
              onClick={() => { setTitleInput(project?.title || ''); setEditingTitle(true); }}
              title="click to rename"
            >
              {project?.title || 'verova'}
            </span>
          )}
          {isSpeaking && (
            <span className="flex gap-0.5 items-end h-3">
              <span className="w-0.5 bg-amber-400/70 rounded-full animate-soundbar" style={{ animationDelay: '0ms', height: '40%' }} />
              <span className="w-0.5 bg-amber-400/70 rounded-full animate-soundbar" style={{ animationDelay: '150ms', height: '100%' }} />
              <span className="w-0.5 bg-amber-400/70 rounded-full animate-soundbar" style={{ animationDelay: '75ms', height: '65%' }} />
              <span className="w-0.5 bg-amber-400/70 rounded-full animate-soundbar" style={{ animationDelay: '225ms', height: '80%' }} />
            </span>
          )}
        </div>

        <button
          onClick={() => setMobileSettingsOpen(true)}
          className="text-white/25 hover:text-white/60 transition-colors p-1"
          aria-label="Settings"
        >
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <circle cx="9" cy="9" r="2.5" stroke="currentColor" strokeWidth="1.3" />
            <path d="M9 2v1.5M9 14.5V16M2 9h1.5M14.5 9H16M3.5 3.5l1.1 1.1M13.4 13.4l1.1 1.1M3.5 14.5l1.1-1.1M13.4 4.6l1.1-1.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* ── Main content (desktop flex layout preserved exactly) ───── */}
      <div
        ref={containerRef}
        className="flex-1 overflow-hidden flex"
        style={isMobile ? {
          width: `${mobileW * 2}px`,
          transform: mobileTab === 'document' ? `translateX(-${mobileW}px)` : 'translateX(0)',
          transition: 'transform 0.3s cubic-bezier(0.33, 1, 0.68, 1)',
          touchAction: 'pan-y',
          overscrollBehaviorX: 'none',
        } : {}}
        onTouchStart={isMobile ? handleTouchStart : undefined}
        onTouchEnd={isMobile ? handleTouchEnd : undefined}
      >

        {/* Left: Chat */}
        <div
          className="flex flex-col border-r border-white/[0.06] shrink-0"
          style={{ width: isMobile ? `${mobileW}px` : `${leftWidth}%` }}
        >
          {/* Desktop header */}
          <div className="hidden md:flex items-center px-4 py-2 shrink-0">
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-body text-white/25 hover:text-white/55 hover:bg-white/[0.05] transition-all duration-200"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M7.5 9L4.5 6l3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              projects
            </button>
          </div>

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
              onToggleMute={() => { setIsMuted(v => !v); if (!isMuted) stopSpeaking(); }}
              voiceSpeed={speed}
              onSpeedChange={setSpeed}
              onProfile={() => setSidebarOpen(v => !v)}
              onReset={handleReset}
              onTour={() => {
                localStorage.removeItem('verova_project_tour_done');
                localStorage.removeItem('verova_doc_tour_done');
                setShowEntryTour(true);
              }}
              voiceMode={voiceMode}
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

        {/* Draggable divider — desktop only, unchanged */}
        <div
          className="hidden md:flex w-[5px] cursor-col-resize items-center justify-center shrink-0 group"
          onMouseDown={handleDividerMouseDown}
        >
          <div className="w-[1px] h-full bg-white/[0.06] group-hover:bg-amber-400/30 transition-colors duration-200" />
        </div>

        {/* Right: Document panel */}
        <div className="flex-1 flex flex-col min-w-0">
          <DocumentPanel
            documentType={documentType}
            onDocumentTypeChange={handleDocumentTypeChange}
            triggerGenerate={triggerGenerate}
            onStreamingChange={setIsStreaming}
            onGenerateHandled={handleGenerateHandled}
            triggerRewrite={rewriteTrigger}
            onRewriteHandled={() => setRewriteTrigger(null)}
            voiceInstruction={voiceDocInstruction}
            onDocumentChange={setHasDocument}
            projectId={projectId}
            initialDocument={initialDocument}
            onImproveRequest={handleImproveRequest}
            onOriginalEmailChange={setOriginalEmail}
            onClearDocument={() => { setHasDocument(false); setMobileTab('chat'); }}
            project={project}
            onPinToggle={handlePinToggle}
            onDelete={handleDelete}
            showPhotoUpload={showPhotoUpload}
            onRequestPhotoUpload={() => setShowPhotoUpload(true)}
          />
        </div>
      </div>

      {/* ── Mobile dot indicators ─────────────────────────────────── */}
      <div className="md:hidden flex items-center justify-center gap-2 py-2 shrink-0">
        {['chat', 'document'].map(tab => (
          <button
            key={tab}
            onClick={() => setMobileTab(tab)}
            aria-label={`Switch to ${tab}`}
            className={[
              'rounded-full transition-all duration-300',
              mobileTab === tab ? 'w-4 h-1.5 bg-amber-400' : 'w-1.5 h-1.5 bg-white/20',
            ].join(' ')}
          />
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
            {/* Drag handle */}
            <div className="w-8 h-1 bg-white/10 rounded-full mx-auto mb-6" />

            {/* Speed */}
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

            {/* Mute */}
            <div className="flex items-center justify-between py-4 border-t border-white/[0.04]">
              <span className="text-sm text-white/50 font-body">voice</span>
              <button
                onClick={() => { setIsMuted(v => !v); if (!isMuted) stopSpeaking(); }}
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

      {/* In-project onboarding tours */}
      {showEntryTour && (
        <ProjectTour phase="entry" onComplete={() => setShowEntryTour(false)} />
      )}
      {showDocTour && !showEntryTour && (
        <ProjectTour phase="document" onComplete={() => setShowDocTour(false)} />
      )}

    </div>
  );
}
