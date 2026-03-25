import { useState, useEffect, useRef, useCallback } from 'react';
import Message from './Message';
import TypingIndicator from './TypingIndicator';
import Tooltip from './Tooltip';
import { sendMessageStream, initChat } from '../api';

// Module-level guard — survives StrictMode double-mount within a session
const _initializedProjects = new Set();
import { useVoice } from '../hooks/useVoice';


export default function Chat({
  messages,
  onMessagesChange,
  onAITyping,
  onShouldStartDoc,
  isStreaming,
  documentType,
  onAIResponse,
  stopSpeaking,
  isSpeaking,
  hasDocument,
  onVoiceDocInstruction,
  transcribeMode,
  projectId,
  isMuted,
  onToggleMute,
  voiceSpeed,
  onSpeedChange,
  onProfile,
  onReset,
  onTour,
  voiceMode,
  onRegisterAutoListen,
  onEnterVoiceMode,
  onExitVoiceMode,
  onVoiceTranscript,
  onListeningChange,
  onAISentence,
}) {
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isChatStreaming, setIsChatStreaming] = useState(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const initializedRef = useRef(false);
  const sendRef = useRef(null);
  const hasInteractedRef = useRef(false);
  const committedTextRef = useRef(''); // text from completed utterances — accumulates across pauses
  const sentenceBufferRef = useRef(''); // accumulates tokens until a sentence boundary is detected
  const isSpeakingRef = useRef(isSpeaking); // stable ref for use inside startListening closures

  const { isListening, transcript, startListening, stopListening, supported } = useVoice();

  // Auto-scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  // Show committed text + current interim transcript while listening
  useEffect(() => {
    if (!isListening) return;
    const combined = [committedTextRef.current, transcript].filter(Boolean).join(' ');
    if (combined) setInput(combined);
  }, [isListening, transcript]);

  // Reset committed text when mic stops
  useEffect(() => {
    if (!isListening) committedTextRef.current = '';
  }, [isListening]);

  // Keep isSpeakingRef in sync for use inside startListening closures
  useEffect(() => { isSpeakingRef.current = isSpeaking; }, [isSpeaking]);

  // Stop mic when AI starts speaking in text mode only
  // In voice mode the mic stays open — echo cancellation handles the speaker audio
  useEffect(() => {
    if (isSpeaking && isListening && !voiceMode) {
      stopListening();
      setInput('');
    }
  }, [isSpeaking]); // eslint-disable-line react-hooks/exhaustive-deps

  // Report isListening state up to ProjectView for overlay
  useEffect(() => {
    onListeningChange?.(isListening);
  }, [isListening]); // eslint-disable-line react-hooks/exhaustive-deps

  // Report live transcript up to ProjectView for overlay
  useEffect(() => {
    if (voiceMode) onVoiceTranscript?.(transcript);
  }, [transcript, voiceMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Register auto-listen function with ProjectView for voice mode.
  // Mic stays open for the entire conversation — echo cancellation filters
  // verova's own voice. onSpeech fires the moment the user speaks, which
  // interrupts verova if she's talking. onSilence sends without closing mic.
  useEffect(() => {
    onRegisterAutoListen?.(() => {
      startListening({
        silenceMs: 1500,
        onSpeech: () => {
          if (isSpeakingRef.current) stopSpeaking?.();
        },
        onSilence: (text) => {
          if (text?.trim()) sendRef.current?.(text.trim());
          // mic intentionally left open — verova is about to respond
        },
      });
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Exit voice mode cleanly if we navigate away or mic stops
  useEffect(() => {
    if (!voiceMode) stopListening();
  }, [voiceMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Init opening message — module-level Set prevents double-fire on StrictMode remount
  useEffect(() => {
    if (_initializedProjects.has(projectId)) return;
    _initializedProjects.add(projectId);
    initializedRef.current = true;
    if (messages.length === 0) {
      setIsTyping(true);
      onAITyping?.(true);
      initChat(projectId)
        .then(({ message }) => {
          onMessagesChange(prev => [...prev, { id: Date.now(), role: 'assistant', content: message }]);
          onAIResponse?.(message);
        })
        .catch(console.error)
        .finally(() => { setIsTyping(false); onAITyping?.(false); });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Core send ──────────────────────────────────────────────────────────────
  const handleSend = useCallback(async (textOverride) => {
    const text = (typeof textOverride === 'string' ? textOverride : input).trim();
    if (!text || isTyping || isChatStreaming || isStreaming) return;
    hasInteractedRef.current = true;
    committedTextRef.current = '';
    setInput('');
    onMessagesChange(prev => [...prev, { id: Date.now(), role: 'user', content: text }]);
    setIsTyping(true);
    onAITyping?.(true);

    const aiMsgId = Date.now() + 1;
    let firstToken = true;
    sentenceBufferRef.current = '';

    // Flush a complete sentence to TTS immediately
    const flushSentence = (sentence) => {
      if (sentence?.trim()) onAISentence?.(sentence.trim());
    };

    // Detect sentence boundary: text ending with .!?… followed by whitespace
    const SENTENCE_END = /^(.*?[.!?…]+)\s+/s;

    try {
      await sendMessageStream(text, projectId, {
        onToken: (token) => {
          if (firstToken) {
            firstToken = false;
            setIsTyping(false);
            setIsChatStreaming(true);
            onAITyping?.(false);
            onMessagesChange(prev => [...prev, { id: aiMsgId, role: 'assistant', content: token }]);
          } else {
            onMessagesChange(prev => prev.map(m =>
              m.id === aiMsgId ? { ...m, content: m.content + token } : m
            ));
          }
          // Accumulate and detect sentence boundaries for streaming TTS
          sentenceBufferRef.current += token;
          let match;
          while ((match = SENTENCE_END.exec(sentenceBufferRef.current))) {
            flushSentence(match[1]);
            sentenceBufferRef.current = sentenceBufferRef.current.slice(match[0].length);
          }
        },
        onDone: ({ shouldStartDocument, message: cleanedMessage }) => {
          // Flush any remaining partial sentence to TTS
          const tail = sentenceBufferRef.current.trim();
          if (tail) flushSentence(tail);
          sentenceBufferRef.current = '';

          if (cleanedMessage !== undefined) {
            onMessagesChange(prev => prev.map(m =>
              m.id === aiMsgId ? { ...m, content: cleanedMessage } : m
            ));
            onAIResponse?.(cleanedMessage); // notifies voice mode (no longer triggers TTS)
          }
          if (shouldStartDocument) onShouldStartDoc?.(documentType || 'essay');
        },
        onError: (msg) => {
          console.error('[chat stream error]', msg);
        },
      });
    } catch (err) {
      console.error('[chat send error]', err);
      const errMsg = "sorry, something went wrong on my end — want to try that again?";
      onMessagesChange(prev => [...prev, { id: aiMsgId, role: 'assistant', content: errMsg }]);
      onAIResponse?.(errMsg);
    } finally {
      setIsTyping(false);
      setIsChatStreaming(false);
      onAITyping?.(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [input, isTyping, isChatStreaming, isStreaming, documentType, onMessagesChange, onAITyping, onShouldStartDoc, onAIResponse]);

  sendRef.current = handleSend;

  const handleMicClick = () => {
    hasInteractedRef.current = true;
    if (isListening) {
      stopListening();
      if (input.trim()) {
        setTimeout(() => sendRef.current?.(input.trim()), 100);
      }
    } else if (!isSpeaking) {
      setInput('');
      if (hasDocument) {
        startListening({
          silenceMs: 1500,
          onSilence: (text) => {
            // Don't clear input — let next words naturally replace it
            onVoiceDocInstruction?.(text);
          },
        });
      } else {
        // Chat mode: accumulate text across natural pauses
        startListening({
          onCommit: (text) => {
            committedTextRef.current = [committedTextRef.current, text].filter(Boolean).join(' ');
          },
        });
      }
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (isListening) {
        stopListening();
        setTimeout(() => sendRef.current?.(input.trim()), 100);
      } else {
        handleSend();
      }
    }
  };

  const disabled = isTyping || isChatStreaming || isStreaming;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Header */}
      <div className="px-6 py-4 border-b border-white/[0.06] shrink-0 flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl text-[#f0ece4] tracking-tight">verova</h1>
          <p className="text-xs text-white/30 mt-0.5 font-body">your writing partner</p>
        </div>

        <div className="flex items-center gap-2">
          {/* Group 1: voice controls */}
          <div className="flex items-center gap-1">
            <div id="tour-voice-speed" className="flex items-center gap-0.5 bg-white/[0.04] rounded-full p-0.5">
              {[{ label: '0.75×', value: 0.75, tip: 'slow voice playback' }, { label: '1×', value: 1.0, tip: 'normal speed' }, { label: '1.25×', value: 1.25, tip: 'fast voice playback' }].map(({ label, value, tip }) => (
                <Tooltip key={value} text={tip} position="bottom">
                  <button
                    onClick={() => onSpeedChange?.(value)}
                    className={[
                      'px-2 py-1 rounded-full text-[10px] font-body transition-all duration-150',
                      voiceSpeed === value
                        ? 'bg-white/[0.10] text-white/70'
                        : 'text-white/20 hover:text-white/40',
                    ].join(' ')}
                  >
                    {label}
                  </button>
                </Tooltip>
              ))}
            </div>
            <Tooltip text={isMuted ? 'unmute voice' : 'mute voice'} position="bottom">
              <button
                onClick={onToggleMute}
                className={[
                  'flex items-center justify-center w-7 h-7 rounded-full transition-all duration-200',
                  isMuted
                    ? 'bg-white/[0.08] text-white/30'
                    : 'text-white/30 hover:text-white/60 hover:bg-white/[0.05]',
                ].join(' ')}
              >
                {isMuted ? (
                  <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                    <path d="M6.5 2L3.5 5H1.5v3h2l3 3V2z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
                    <path d="M10 4l-4 5M10 9L6 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
                  </svg>
                ) : (
                  <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                    <path d="M6.5 2L3.5 5H1.5v3h2l3 3V2z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
                    <path d="M9 5c.6.5 1 1.2 1 2s-.4 1.5-1 2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
                  </svg>
                )}
              </button>
            </Tooltip>
          </div>

          {/* Divider */}
          <span className="text-white/20 text-xs font-body select-none">|</span>

          {/* Group 2: actions */}
          <div className="flex items-center gap-1">
            <Tooltip text="see what verova knows about you" position="bottom">
              <button
                id="tour-profile"
                onClick={onProfile}
                className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-body text-white/25 hover:text-white/50 hover:bg-white/[0.05] transition-all duration-200"
              >
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
                  <circle cx="7" cy="4.5" r="2.5" stroke="currentColor" strokeWidth="1.3" />
                  <path d="M1.5 12c0-2.485 2.462-4.5 5.5-4.5s5.5 2.015 5.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
                profile
              </button>
            </Tooltip>
            <Tooltip text="clear chat and start over" position="bottom">
              <button
                onClick={onReset}
                className="px-3 py-1 rounded-full text-xs font-body text-white/15 hover:text-white/40 hover:bg-white/[0.04] transition-all duration-200"
              >
                reset
              </button>
            </Tooltip>
            <Tooltip text="replay tutorial" position="bottom">
              <button
                onClick={onTour}
                className="flex items-center justify-center w-7 h-7 rounded-full text-white/15 hover:text-white/40 hover:bg-white/[0.04] transition-all duration-200"
              >
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
                  <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/>
                  <path d="M7 4v3.5l2 1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
            </Tooltip>
          </div>
        </div>
      </div>


      {/* Messages */}
      <div id="tour-chat" className="flex-1 overflow-y-auto py-4 scrollbar-hide">
        {messages.map((msg, i) => (
          <Message
            key={msg.id ?? i}
            role={msg.role}
            content={msg.content}
            animate={i >= messages.length - 2}
          />
        ))}
        {isTyping && <TypingIndicator />}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="px-4 pb-5 pt-2 shrink-0 border-t border-white/[0.06]">

        {voiceMode ? (
          /* ── Voice conversation UI (replaces text input) ── */
          <div className="flex flex-col items-center py-3 gap-2 animate-fade-in">
            {/* Orb */}
            <button
              onClick={() => isSpeaking && stopSpeaking()}
              className={[
                'w-16 h-16 rounded-full transition-all duration-500 focus:outline-none flex items-center justify-center',
                isSpeaking
                  ? 'bg-amber-400 animate-orb-speak cursor-pointer'
                  : isTyping
                    ? 'bg-white/[0.06] cursor-default'
                    : 'bg-amber-400/75 animate-orb-listen cursor-default',
              ].join(' ')}
              aria-label={isSpeaking ? 'tap to interrupt' : undefined}
            >
              {isSpeaking ? (
                <span className="flex gap-[3px] items-end h-5">
                  {[
                    { delay: '0ms', h: '40%' }, { delay: '120ms', h: '100%' },
                    { delay: '60ms', h: '65%' }, { delay: '200ms', h: '80%' },
                    { delay: '150ms', h: '50%' },
                  ].map(({ delay, h }, i) => (
                    <span key={i} className="w-[3px] bg-[#0a0a0f] rounded-full animate-soundbar" style={{ animationDelay: delay, height: h }} />
                  ))}
                </span>
              ) : isTyping ? (
                <span className="w-2 h-2 rounded-full bg-white/30 animate-pulse" />
              ) : (
                <svg width="18" height="22" viewBox="0 0 11 13" fill="none" className="text-[#0a0a0f]">
                  <rect x="3.5" y="0.5" width="4" height="7" rx="2" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.2"/>
                  <path d="M1 6.5c0 2.485 2.015 4.5 4.5 4.5s4.5-2.015 4.5-4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                  <line x1="5.5" y1="11" x2="5.5" y2="12.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                </svg>
              )}
            </button>

            {/* State label */}
            <p className="text-white/35 text-xs font-body">
              {isSpeaking ? 'tap to interrupt' : isTyping ? 'thinking...' : 'listening...'}
            </p>

            {/* Live transcript */}
            {transcript && !isSpeaking && (
              <p className="text-amber-400/70 text-xs font-body text-center max-w-[240px] leading-relaxed line-clamp-2">
                {transcript}
              </p>
            )}

            {/* End conversation */}
            <button
              onClick={() => { stopListening(); committedTextRef.current = ''; setInput(''); onExitVoiceMode?.(); }}
              className="mt-1 px-5 py-1.5 rounded-full border border-white/[0.10] text-white/25 text-xs font-body hover:border-white/25 hover:text-white/50 transition-all duration-200"
            >
              end conversation
            </button>
          </div>
        ) : (
          /* ── Normal text input ── */
          <>
            <div
              className={[
                'flex items-end gap-2 px-4 py-3 rounded-2xl',
                'bg-[#141420] border transition-colors duration-200',
                disabled
                  ? 'border-white/[0.04] opacity-60'
                  : 'border-white/[0.08] focus-within:border-amber-400/40',
              ].join(' ')}
            >
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={disabled}
                placeholder={
                  isSpeaking ? 'verova is talking...' :
                  isStreaming ? 'writing your document...' :
                  'say something...'
                }
                rows={2}
                className={[
                  'flex-1 bg-transparent text-sm placeholder-white/20',
                  'resize-none outline-none leading-relaxed font-body',
                  'max-h-56 overflow-y-auto scrollbar-hide text-[#f0ece4]',
                ].join(' ')}
                style={{ fieldSizing: 'content' }}
              />

              <button
                onClick={handleSend}
                disabled={disabled || !input.trim()}
                className={[
                  'shrink-0 w-7 h-7 rounded-full flex items-center justify-center',
                  'transition-all duration-200',
                  disabled || !input.trim()
                    ? 'bg-white/[0.05] text-white/20 cursor-not-allowed'
                    : 'bg-amber-400 text-[#0a0a0f] hover:bg-amber-300 hover:shadow-[0_0_12px_rgba(245,166,35,0.4)]',
                ].join(' ')}
                aria-label="Send"
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M6 10V2M2 6l4-4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>

            {/* Voice conversation button — prominent row below input */}
            {supported.stt && (
              <button
                id="tour-mic"
                onClick={onEnterVoiceMode}
                disabled={disabled}
                className={[
                  'mt-2 w-full flex items-center justify-center gap-2 py-2 rounded-xl',
                  'border transition-all duration-200 font-body text-xs',
                  disabled
                    ? 'border-white/[0.04] text-white/15 cursor-not-allowed'
                    : 'border-white/[0.06] text-white/30 hover:border-amber-400/30 hover:text-amber-400/70 hover:bg-amber-400/[0.04]',
                ].join(' ')}
              >
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
                  <path d="M2 2h7a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5l-2 2V3a1 1 0 0 1 1-1z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
                  <path d="M11 5h1a1 1 0 0 1 1 1v3.5L11.5 11H8.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                voice conversation
              </button>
            )}

            <p className="text-center text-white/15 text-[10px] mt-2 font-body">
              enter to send · shift+enter for new line
            </p>
          </>
        )}
      </div>
    </div>
  );
}
