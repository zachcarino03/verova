import { useState, useEffect, useRef, useCallback } from 'react';
import Message from './Message';
import TypingIndicator from './TypingIndicator';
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
  handsFreeMode,
  onToggleHandsFree,
  hasDocument,
  onVoiceDocInstruction,
  transcribeMode,
  projectId,
  isMuted,
  onToggleMute,
  voiceSpeed,
  onSpeedChange,
}) {
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isChatStreaming, setIsChatStreaming] = useState(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const initializedRef = useRef(false);
  const sendRef = useRef(null);
  const wasSpeakingRef = useRef(false);
  const hasInteractedRef = useRef(false);
  const committedTextRef = useRef(''); // text from completed utterances — accumulates across pauses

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

  // Stop mic immediately when AI starts speaking
  useEffect(() => {
    if (isSpeaking && isListening) {
      stopListening();
      setInput('');
    }
  }, [isSpeaking]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // Track when AI is speaking so we can detect the transition to stopped
  useEffect(() => {
    if (isSpeaking) wasSpeakingRef.current = true;
  }, [isSpeaking]);

  // Hands-free auto-loop for chat phase (no document yet)
  useEffect(() => {
    if (hasDocument || !handsFreeMode || isSpeaking || isListening || isTyping || isStreaming) return;
    if (!wasSpeakingRef.current) return;
    wasSpeakingRef.current = false;
    const t = setTimeout(() => {
      startListening({
        silenceMs: 2000,
        onSilence: (text) => {
          stopListening();
          setInput(text);
          setTimeout(() => sendRef.current?.(text), 120);
        },
      });
    }, 600);
    return () => clearTimeout(t);
  }, [isSpeaking, handsFreeMode]); // eslint-disable-line react-hooks/exhaustive-deps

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
        },
        onDone: ({ shouldStartDocument, message: cleanedMessage }) => {
          if (cleanedMessage !== undefined) {
            onMessagesChange(prev => prev.map(m =>
              m.id === aiMsgId ? { ...m, content: cleanedMessage } : m
            ));
            onAIResponse?.(cleanedMessage);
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

        <div className="flex items-center gap-1.5">
          {/* Speed control */}
          <div className="flex items-center gap-0.5 bg-white/[0.04] rounded-full p-0.5">
            {[{ label: '0.75×', value: 0.75 }, { label: '1×', value: 1.0 }, { label: '1.25×', value: 1.25 }].map(({ label, value }) => (
              <button
                key={value}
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
            ))}
          </div>

          {/* Mute toggle */}
          <button
            onClick={onToggleMute}
            title={isMuted ? 'unmute voice' : 'mute voice'}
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

          {/* Hands-free toggle */}
          {supported.stt && (
            <button
              onClick={onToggleHandsFree}
              title={handsFreeMode ? 'hands-free on — click to disable' : 'enable hands-free mode'}
              className={[
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-body',
                'transition-all duration-200 border',
                handsFreeMode
                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-400'
                  : 'border-white/[0.06] text-white/25 hover:text-white/50 hover:border-white/[0.12]',
              ].join(' ')}
            >
              <svg width="13" height="11" viewBox="0 0 13 11" fill="none">
                <path d="M1 7V5.5a5.5 5.5 0 0 1 11 0V7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                <rect x="0.5" y="6.5" width="2" height="3.5" rx="1" stroke="currentColor" strokeWidth="1.1"/>
                <rect x="10.5" y="6.5" width="2" height="3.5" rx="1" stroke="currentColor" strokeWidth="1.1"/>
              </svg>
              hands-free
            </button>
          )}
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
        <div
          className={[
            'flex items-end gap-2 px-4 py-3 rounded-2xl',
            'bg-[#141420] border transition-colors duration-200',
            isListening
              ? 'border-amber-400/60 shadow-[0_0_20px_rgba(245,166,35,0.12)]'
              : disabled
                ? 'border-white/[0.04] opacity-60'
                : 'border-white/[0.08] focus-within:border-amber-400/40',
          ].join(' ')}
        >
          {/* Mic button */}
          {supported.stt && (
            <button
              id="tour-mic"
              onClick={handleMicClick}
              disabled={(disabled && !isListening) || (isSpeaking && !isListening)}
              aria-label={isListening ? 'Stop listening' : 'Start voice input'}
              className={[
                'shrink-0 w-7 h-7 rounded-full flex items-center justify-center',
                'transition-all duration-200',
                isListening
                  ? 'bg-amber-400 text-[#0a0a0f] animate-pulse-mic'
                  : disabled
                    ? 'text-white/15 cursor-not-allowed'
                    : 'text-white/30 hover:text-amber-400/80 hover:bg-white/[0.05]',
              ].join(' ')}
            >
              {isListening ? (
                <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                  <rect x="1.5" y="1.5" width="8" height="8" rx="1.5" fill="currentColor" />
                </svg>
              ) : (
                <svg width="11" height="13" viewBox="0 0 11 13" fill="none">
                  <rect x="3.5" y="0.5" width="4" height="7" rx="2" stroke="currentColor" strokeWidth="1.3" />
                  <path d="M1 6.5c0 2.485 2.015 4.5 4.5 4.5s4.5-2.015 4.5-4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                  <line x1="5.5" y1="11" x2="5.5" y2="12.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
              )}
            </button>
          )}

          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder={
              isListening ? 'listening...' :
              isSpeaking ? 'verova is talking...' :
              isStreaming ? 'writing your document...' :
              'say something...'
            }
            rows={2}
            className={[
              'flex-1 bg-transparent text-sm placeholder-white/20',
              'resize-none outline-none leading-relaxed font-body',
              'max-h-56 overflow-y-auto scrollbar-hide',
              isListening ? 'text-amber-400/90' : 'text-[#f0ece4]',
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

        <p className="text-center text-white/15 text-[10px] mt-2 font-body">
          {handsFreeMode
            ? 'hands-free on · pause to send'
            : supported.stt
              ? 'tap mic · enter to send · shift+enter for new line'
              : 'enter to send · shift+enter for new line'}
        </p>
      </div>
    </div>
  );
}
