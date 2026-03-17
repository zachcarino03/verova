import { useState, useEffect, useCallback, useRef } from 'react';
import Chat from './components/Chat';
import DocumentPanel from './components/DocumentPanel';
import ProfileSidebar from './components/ProfileSidebar';
import { fetchConversation, fetchProfile, resetChat } from './api';
import { useVoice } from './hooks/useVoice';

export default function App() {
  const [messages, setMessages] = useState([]);
  const [profile, setProfile] = useState({});
  const [documentType, setDocumentType] = useState('essay');
  const [triggerGenerate, setTriggerGenerate] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isAITyping, setIsAITyping] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState('chat'); // 'chat' | 'document'
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [handsFreeMode, setHandsFreeMode] = useState(false);
  const [hasDocument, setHasDocument] = useState(false);
  const [voiceDocInstruction, setVoiceDocInstruction] = useState(null);
  const [transcribeMode, setTranscribeMode] = useState(false);
  const profilePollRef = useRef(null);

  const { speak, stopSpeaking } = useVoice({
    onSpeakStart: () => setIsSpeaking(true),
    onSpeakEnd: () => setIsSpeaking(false),
  });

  const handleAIResponse = useCallback((text) => {
    speak(text);
  }, [speak]);

  // Load persisted conversation + profile on mount
  useEffect(() => {
    fetchConversation()
      .then(msgs => {
        if (msgs.length > 0) setMessages(msgs.map(m => ({ ...m, animate: false })));
      })
      .catch(console.error);

    fetchProfile()
      .then(p => setProfile(p))
      .catch(console.error);
  }, []);

  // Poll profile every 4s while AI is active (typing or streaming)
  // so the sidebar updates live during conversation
  useEffect(() => {
    const active = isAITyping || isStreaming;
    if (active) {
      profilePollRef.current = setInterval(() => {
        fetchProfile()
          .then(p => setProfile(p))
          .catch(() => {});
      }, 4000);
    } else {
      clearInterval(profilePollRef.current);
      // One final fetch when activity stops
      fetchProfile()
        .then(p => setProfile(p))
        .catch(() => {});
    }
    return () => clearInterval(profilePollRef.current);
  }, [isAITyping, isStreaming]);

  // When AI signals document should start, trigger the panel
  const handleShouldStartDoc = useCallback((type) => {
    setDocumentType(type);
    setTriggerGenerate(true);
    // Switch mobile view to document panel automatically
    setMobileTab('document');
  }, []);

  const handleGenerateHandled = useCallback(() => {
    setTriggerGenerate(false);
  }, []);

  const handleReset = async () => {
    if (!window.confirm('Start a fresh conversation? This will clear everything.')) return;
    try {
      stopSpeaking();
      await resetChat();
      setMessages([]);
      setProfile({});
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
          <span className="font-heading text-base text-[#f0ece4]">verve</span>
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
      <div className="flex-1 overflow-hidden flex">

        {/* Left: Chat — hidden on mobile when document tab active */}
        <div
          className={[
            'flex flex-col border-r border-white/[0.06]',
            // Desktop: fixed 45% width
            'md:w-[45%] md:flex',
            // Mobile: full width, toggle visibility
            mobileTab === 'chat' ? 'flex w-full' : 'hidden',
          ].join(' ')}
        >
          {/* Desktop header action row */}
          <div className="hidden md:flex items-center justify-end px-4 py-2 shrink-0">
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
              className="ml-1 px-3 py-1 rounded-full text-xs font-body text-white/15 hover:text-white/40 hover:bg-white/[0.04] transition-all duration-200"
            >
              reset
            </button>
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
          />
        </div>

        {/* Right: Document panel — hidden on mobile when chat tab active */}
        <div
          className={[
            'flex-1 flex flex-col',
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
          />
        </div>
      </div>

      {/* Profile sidebar — overlays on both mobile and desktop */}
      <ProfileSidebar
        profile={profile}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
    </div>
  );
}
