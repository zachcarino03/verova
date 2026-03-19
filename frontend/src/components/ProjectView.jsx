import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Chat from './Chat';
import DocumentPanel from './DocumentPanel';
import ProfileSidebar from './ProfileSidebar';
import { fetchConversation, fetchProfile, fetchProject, resetChat } from '../api';
import { useVoice } from '../hooks/useVoice';

export default function ProjectView() {
  const { id } = useParams();
  const projectId = Number(id);
  const navigate = useNavigate();

  const [messages, setMessages] = useState([]);
  const [profile, setProfile] = useState({});
  const [project, setProject] = useState(null);
  const [documentType, setDocumentType] = useState('essay');
  const [initialDocument, setInitialDocument] = useState('');
  const [triggerGenerate, setTriggerGenerate] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isAITyping, setIsAITyping] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState('chat');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [handsFreeMode, setHandsFreeMode] = useState(false);
  const [hasDocument, setHasDocument] = useState(false);
  const [voiceDocInstruction, setVoiceDocInstruction] = useState(null);
  const [transcribeMode, setTranscribeMode] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [voiceSpeedDisplay, setVoiceSpeedDisplay] = useState(1.0); // display only
  const speedRef = useRef(1.0); // actual speed used by TTS — ref so changes don't interrupt audio
  const [leftWidth, setLeftWidth] = useState(45); // percent
  const profilePollRef = useRef(null);
  const containerRef = useRef(null);
  const isDraggingRef = useRef(false);

  const { speak, stopSpeaking } = useVoice({
    onSpeakStart: () => setIsSpeaking(true),
    onSpeakEnd: () => setIsSpeaking(false),
  });

  const handleAIResponse = useCallback((text) => {
    if (!isMuted) speak(text, speedRef.current);
  }, [speak, isMuted]);

  // Draggable divider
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

  // Load project + conversation + profile on mount (parallel)
  useEffect(() => {
    Promise.all([
      fetchProject(projectId),
      fetchConversation(projectId),
      fetchProfile(),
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
    }).catch(() => navigate('/'));
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Poll profile while AI is active
  useEffect(() => {
    const active = isAITyping || isStreaming;
    if (active) {
      profilePollRef.current = setInterval(() => {
        fetchProfile().then(p => setProfile(p)).catch(() => {});
      }, 4000);
    } else {
      clearInterval(profilePollRef.current);
      fetchProfile().then(p => setProfile(p)).catch(() => {});
    }
    return () => clearInterval(profilePollRef.current);
  }, [isAITyping, isStreaming]);

  const handleShouldStartDoc = useCallback((type) => {
    setDocumentType(type);
    setTriggerGenerate(true);
    setMobileTab('document');
  }, []);

  const handleGenerateHandled = useCallback(() => {
    setTriggerGenerate(false);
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

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#0a0a0f] flex flex-col font-body">

      {/* ── Mobile tab bar ─────────────────────────────────────────── */}
      <div className="md:hidden flex items-center justify-between px-4 py-2 border-b border-white/[0.06] shrink-0">
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/')}
            className="text-white/25 hover:text-white/60 transition-colors p-1"
            aria-label="Back to projects"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M10 12L6 8l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <span className="font-heading text-base text-[#f0ece4]">
            {project?.title || 'verova'}
          </span>
          {isSpeaking && (
            <span className="flex gap-0.5 items-end h-3">
              <span className="w-0.5 bg-amber-400/70 rounded-full animate-soundbar" style={{ animationDelay: '0ms', height: '40%' }} />
              <span className="w-0.5 bg-amber-400/70 rounded-full animate-soundbar" style={{ animationDelay: '150ms', height: '100%' }} />
              <span className="w-0.5 bg-amber-400/70 rounded-full animate-soundbar" style={{ animationDelay: '75ms', height: '65%' }} />
              <span className="w-0.5 bg-amber-400/70 rounded-full animate-soundbar" style={{ animationDelay: '225ms', height: '80%' }} />
            </span>
          )}
        </div>
        <div className="flex gap-1 bg-white/[0.04] rounded-full p-1">
          {['chat', 'document'].map(tab => (
            <button
              key={tab}
              onClick={() => setMobileTab(tab)}
              className={[
                'px-4 py-1 rounded-full text-xs font-body capitalize transition-all duration-200',
                mobileTab === tab
                  ? 'bg-amber-400 text-[#0a0a0f] font-medium'
                  : 'text-white/40 hover:text-white/60',
              ].join(' ')}
            >
              {tab}
            </button>
          ))}
        </div>
        <button
          onClick={() => setSidebarOpen(true)}
          className="w-7 h-7 rounded-full flex items-center justify-center text-white/30 hover:text-white/60 hover:bg-white/[0.06] transition-all"
          aria-label="Profile"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <circle cx="7" cy="4.5" r="2.5" stroke="currentColor" strokeWidth="1.3" />
            <path d="M1.5 12c0-2.485 2.462-4.5 5.5-4.5s5.5 2.015 5.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* ── Desktop layout ─────────────────────────────────────────── */}
      <div ref={containerRef} className="flex-1 overflow-hidden flex">

        {/* Left: Chat */}
        <div
          className={[
            'flex flex-col border-r border-white/[0.06] shrink-0',
            mobileTab === 'chat' ? 'flex w-full' : 'hidden md:flex',
          ].join(' ')}
          style={{ width: `${leftWidth}%` }}
        >
          {/* Desktop header */}
          <div className="hidden md:flex items-center justify-between px-4 py-2 shrink-0">
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-body text-white/25 hover:text-white/55 hover:bg-white/[0.05] transition-all duration-200"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M7.5 9L4.5 6l3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              projects
            </button>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setSidebarOpen(v => !v)}
                className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-body text-white/25 hover:text-white/50 hover:bg-white/[0.05] transition-all duration-200"
              >
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
                  <circle cx="7" cy="4.5" r="2.5" stroke="currentColor" strokeWidth="1.3" />
                  <path d="M1.5 12c0-2.485 2.462-4.5 5.5-4.5s5.5 2.015 5.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
                profile
              </button>
              <button
                onClick={handleReset}
                className="px-3 py-1 rounded-full text-xs font-body text-white/15 hover:text-white/40 hover:bg-white/[0.04] transition-all duration-200"
              >
                reset
              </button>
            </div>
          </div>

          <Chat
            messages={messages}
            onMessagesChange={setMessages}
            onAITyping={setIsAITyping}
            onShouldStartDoc={handleShouldStartDoc}
            isStreaming={isStreaming}
            documentType={documentType}
            onAIResponse={handleAIResponse}
            stopSpeaking={stopSpeaking}
            isSpeaking={isSpeaking}
            handsFreeMode={handsFreeMode}
            onToggleHandsFree={() => setHandsFreeMode(v => !v)}
            hasDocument={hasDocument}
            transcribeMode={transcribeMode}
            onVoiceDocInstruction={(text) => setVoiceDocInstruction({ text, ts: Date.now() })}
            projectId={projectId}
            isMuted={isMuted}
            onToggleMute={() => { setIsMuted(v => !v); if (!isMuted) stopSpeaking(); }}
            voiceSpeed={voiceSpeedDisplay}
            onSpeedChange={(v) => { speedRef.current = v; setVoiceSpeedDisplay(v); }}
          />
        </div>

        {/* Draggable divider */}
        <div
          className="hidden md:flex w-[5px] cursor-col-resize items-center justify-center shrink-0 group"
          onMouseDown={handleDividerMouseDown}
        >
          <div className="w-[1px] h-full bg-white/[0.06] group-hover:bg-amber-400/30 transition-colors duration-200" />
        </div>

        {/* Right: Document panel */}
        <div
          className={[
            'flex-1 flex flex-col min-w-0',
            mobileTab === 'document' ? 'flex w-full' : 'hidden md:flex',
          ].join(' ')}
        >
          <DocumentPanel
            documentType={documentType}
            onDocumentTypeChange={setDocumentType}
            triggerGenerate={triggerGenerate}
            onStreamingChange={setIsStreaming}
            onGenerateHandled={handleGenerateHandled}
            voiceInstruction={voiceDocInstruction}
            onDocumentChange={setHasDocument}
            transcribeMode={transcribeMode}
            onTranscribeModeChange={setTranscribeMode}
            projectId={projectId}
            initialDocument={initialDocument}
          />
        </div>
      </div>

      <ProfileSidebar
        profile={profile}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
    </div>
  );
}
