import { useState, useEffect, useRef, useCallback } from 'react';
import Message from './Message';
import TypingIndicator from './TypingIndicator';
import Tooltip from './Tooltip';
import { sendMessageStream, initChat, suggestCompletion } from '../api';

// Module-level guard — survives StrictMode double-mount within a session
const _initializedProjects = new Set();
import { useVoice } from '../hooks/useVoice';

function QuestionPicker({ question, options, onSelect, onSkip }) {
  const [hovered, setHovered] = useState(null);
  const [customText, setCustomText] = useState('');
  const customRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { onSkip(); return; }
      const idx = parseInt(e.key, 10);
      if (!isNaN(idx) && idx >= 1 && idx <= options.length) {
        onSelect(options[idx - 1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options, onSelect, onSkip]);

  return (
    <div className="absolute inset-0 z-40 flex items-end justify-center pb-[88px] px-4 animate-fade-in">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-[#0a0a0f]/70 backdrop-blur-sm" onClick={onSkip} />

      <div className="relative w-full max-w-sm bg-[#111118] border border-white/[0.08] rounded-2xl overflow-hidden shadow-2xl">
        {/* Question */}
        <div className="flex items-start justify-between px-5 pt-5 pb-3">
          <p className="font-heading text-lg text-[#f0ece4] leading-snug pr-4">{question}</p>
          <button
            onClick={onSkip}
            className="shrink-0 mt-0.5 text-white/25 hover:text-white/60 transition-colors"
            aria-label="Skip"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M1.5 1.5l11 11M12.5 1.5l-11 11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
            </svg>
          </button>
        </div>

        {/* Options */}
        <div className="divide-y divide-white/[0.05]">
          {options.map((opt, i) => (
            <button
              key={i}
              onClick={() => onSelect(opt)}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              className={[
                'w-full flex items-center gap-3 px-5 py-3.5 text-left transition-colors duration-100',
                hovered === i ? 'bg-white/[0.05]' : '',
              ].join(' ')}
            >
              <span className={[
                'shrink-0 w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-body font-medium transition-colors duration-100',
                hovered === i ? 'bg-amber-400 text-[#0a0a0f]' : 'bg-white/[0.08] text-white/40',
              ].join(' ')}>
                {i + 1}
              </span>
              <span className="text-sm font-body text-[#f0ece4]/80">{opt}</span>
              {hovered === i && (
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="ml-auto shrink-0 text-white/25">
                  <path d="M1 6h9M7 3l3 3-3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </button>
          ))}

          {/* Custom input row */}
          <div className="flex items-center gap-3 px-5 py-3">
            <span className="shrink-0 w-6 h-6 rounded-lg bg-white/[0.06] flex items-center justify-center">
              <svg width="10" height="10" viewBox="0 0 12 12" fill="none" className="text-white/30">
                <path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
              </svg>
            </span>
            <input
              ref={customRef}
              type="text"
              value={customText}
              onChange={e => setCustomText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && customText.trim()) onSelect(customText.trim()); }}
              placeholder="something else..."
              className="flex-1 bg-transparent text-sm font-body text-[#f0ece4]/70 placeholder-white/20 outline-none"
            />
            <button
              onClick={onSkip}
              className="shrink-0 text-[11px] font-body text-white/25 hover:text-white/50 transition-colors border border-white/[0.08] rounded-lg px-2.5 py-1"
            >
              Skip
            </button>
          </div>
        </div>

        {/* Keyboard hint */}
        <div className="px-5 py-2 border-t border-white/[0.05] flex items-center gap-3 text-[10px] font-body text-white/20">
          <span>↑↓ to navigate</span>
          <span>·</span>
          <span>1–{options.length} to pick</span>
          <span>·</span>
          <span>Esc to skip</span>
        </div>
      </div>
    </div>
  );
}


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
  onRegisterVoiceControls,
  onRegisterTriggerMessage,
  originalEmail,
  showPhotoOffer,
  onPhotoAccept,
  onPhotoDecline,
  onPhotoIntentDetected,
  isMobile,
}) {
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [chipInput, setChipInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isChatStreaming, setIsChatStreaming] = useState(false);
  const [attachment, setAttachment] = useState(null); // { type, name, size, preview?, base64?, content?, mediaType? }
  const [fileError, setFileError] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [pendingDocType, setPendingDocType] = useState(null); // approval-gate before auto-generate
  const [suggestion, setSuggestion] = useState(''); // inline chat completion
  const [questionPicker, setQuestionPicker] = useState(null); // { question, options } when AI presents a numbered list
  const suggestionTimerRef = useRef(null);
  const bottomRef = useRef(null);
  const chatScrollRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const initializedRef = useRef(false);
  const sendRef = useRef(null);
  const hasInteractedRef = useRef(false);
  const committedTextRef = useRef(''); // text from completed utterances — accumulates across pauses
  const sentenceBufferRef = useRef(''); // accumulates tokens until a sentence boundary is detected
  const isSpeakingRef = useRef(isSpeaking); // stable ref for use inside startListening closures

  // File type → category
  const FILE_CATEGORIES = {
    'image/jpeg': 'image', 'image/png': 'image', 'image/gif': 'image', 'image/webp': 'image',
    'text/plain': 'text', 'text/markdown': 'text', 'text/csv': 'text', 'application/json': 'text',
    'application/pdf': 'pdf',
  };
  const FILE_LIMITS = { image: 5 * 1024 * 1024, text: 2 * 1024 * 1024, pdf: 10 * 1024 * 1024 };
  const FILE_LIMIT_LABELS = { image: '5 MB', text: '2 MB', pdf: '10 MB' };

  const processFile = (file) => {
    if (!file) return;
    const category = FILE_CATEGORIES[file.type]
      ?? (file.name.endsWith('.md') ? 'text' : null);
    if (!category) {
      setFileError('Unsupported type. Try images (jpg/png/webp), PDFs, or text files.');
      return;
    }
    if (file.size > FILE_LIMITS[category]) {
      setFileError(`File too large — max ${FILE_LIMIT_LABELS[category]} for ${category} files.`);
      return;
    }
    setFileError('');
    const reader = new FileReader();
    if (category === 'image') {
      reader.onload = (ev) => {
        const dataUrl = ev.target.result;
        setAttachment({ type: 'image', name: file.name, size: file.size, mediaType: file.type, base64: dataUrl.split(',')[1], preview: dataUrl });
      };
      reader.readAsDataURL(file);
    } else if (category === 'text') {
      reader.onload = (ev) => {
        setAttachment({ type: 'text', name: file.name, size: file.size, content: ev.target.result });
      };
      reader.readAsText(file);
    } else if (category === 'pdf') {
      reader.onload = (ev) => {
        setAttachment({ type: 'pdf', name: file.name, size: file.size, base64: ev.target.result.split(',')[1] });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    processFile(file);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Only clear if leaving the whole chat area (not a child element)
    if (!e.currentTarget.contains(e.relatedTarget)) setIsDragOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const { isListening, transcript, micError, startListening, stopListening, pauseSTT, resumeSTT, startButtInMonitor, stopButtInMonitor, supported } = useVoice();
  const startListeningRef = useRef(startListening);
  useEffect(() => { startListeningRef.current = startListening; }, [startListening]);

  const voiceModeRef = useRef(voiceMode);
  useEffect(() => { voiceModeRef.current = voiceMode; }, [voiceMode]);

  // Push-to-talk: hold Space (when textarea is not focused) to dictate, release to send
  const [pttActive, setPttActive] = useState(false);
  const pttActiveRef = useRef(false);
  const isListeningRef = useRef(isListening);
  useEffect(() => { isListeningRef.current = isListening; }, [isListening]);

  useEffect(() => {
    if (!supported.stt || voiceMode) return;

    const onKeyDown = (e) => {
      if (e.code !== 'Backquote' || e.repeat) return;
      if (document.activeElement === inputRef.current) return; // typing — ignore
      if (pttActiveRef.current || isListeningRef.current) return;
      e.preventDefault();
      pttActiveRef.current = true;
      setPttActive(true);
      committedTextRef.current = '';
      setInput('');
      if (hasDocument) {
        startListeningRef.current({
          silenceMs: 1500,
          onSilence: (text) => { onVoiceDocInstruction?.(text); },
        });
      } else {
        startListeningRef.current({
          onCommit: (text) => {
            committedTextRef.current = [committedTextRef.current, text].filter(Boolean).join(' ');
          },
        });
      }
    };

    const onKeyUp = (e) => {
      if (e.code !== 'Backquote' || !pttActiveRef.current) return;
      pttActiveRef.current = false;
      setPttActive(false);
      stopListening();
      setTimeout(() => {
        const text = committedTextRef.current.trim() || inputRef.current?.value?.trim();
        if (text) sendRef.current?.(text);
      }, 100);
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
    };
  }, [supported.stt, voiceMode, hasDocument, stopListening, onVoiceDocInstruction]); // eslint-disable-line react-hooks/exhaustive-deps

  // Expose STT pause/resume to ProjectView so it can gate the mic while Verova speaks
  useEffect(() => {
    onRegisterVoiceControls?.({ pauseSTT, resumeSTT, startButtInMonitor, stopButtInMonitor });
  }, [pauseSTT, resumeSTT]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll — scroll the container, not the page
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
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

  // Inline suggestion: debounce input, fetch completion from backend
  useEffect(() => {
    clearTimeout(suggestionTimerRef.current);
    if (!input.trim() || input.trim().length < 8 || voiceMode) {
      setSuggestion('');
      return;
    }
    suggestionTimerRef.current = setTimeout(async () => {
      const text = await suggestCompletion(input.trim(), projectId);
      // Only apply if input hasn't changed while we waited
      setSuggestion(text);
    }, 700);
    return () => clearTimeout(suggestionTimerRef.current);
  }, [input, voiceMode, projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-restart STT in voice mode if the Deepgram connection drops
  // (Deepgram closes the WS after ~12s of no audio — happens when sttPaused during TTS)
  useEffect(() => {
    if (!voiceMode || isListening) return;
    const t = setTimeout(() => {
      if (!voiceModeRef.current) return; // user may have exited voice mode in the meantime
      startListeningRef.current({
        silenceMs: 800,
        onSilence: (text) => {
          if (text?.trim()) sendRef.current?.(text.trim());
        },
      });
    }, 500);
    return () => clearTimeout(t);
  }, [isListening, voiceMode]); // eslint-disable-line react-hooks/exhaustive-deps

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
      startListeningRef.current({
        silenceMs: 800, // 800ms natural pause before committing utterance
        onSpeech: () => {
          // User started speaking — stop Verova immediately
          stopSpeaking?.();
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

  // Parse numbered option lists from AI messages to show the picker UI.
  // Only triggers when the message contains 2+ numbered items (e.g. "1. Option\n2. Option").
  const parseQuestionOptions = (text) => {
    if (!text) return null;
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    const OPTION_RE = /^(\d+)[.)]\s+(.+)$/;
    const optionLines = lines.filter(l => OPTION_RE.test(l));
    if (optionLines.length < 2) return null;
    const options = optionLines.map(l => l.match(OPTION_RE)[2]);
    const firstOptionIdx = lines.findIndex(l => OPTION_RE.test(l));
    const question = lines.slice(0, firstOptionIdx).join(' ').trim() || 'what would you like?';
    return { question, options };
  };

  // ── Core send ──────────────────────────────────────────────────────────────
  const handleSend = useCallback(async (textOverride) => {
    const text = (typeof textOverride === 'string' ? textOverride : input).trim();
    if ((!text && !attachment) || isTyping || isChatStreaming || isStreaming) return;
    if (text.length > 50000) {
      onMessagesChange(prev => [...prev,
        { id: Date.now(), role: 'user', content: text.slice(0, 120) + '…' },
        { id: Date.now() + 1, role: 'assistant', content: "that message is too long — try splitting it into smaller chunks or paste it into the rewrite panel instead." },
      ]);
      setInput('');
      return;
    }
    hasInteractedRef.current = true;
    committedTextRef.current = '';
    setInput('');
    setSuggestions([]);
    setChipInput('');
    setQuestionPicker(null);
    // Interrupt any ongoing TTS so the old response stops before the new one starts
    stopSpeaking?.();
    const pendingAttachment = attachment;
    setAttachment(null);
    onMessagesChange(prev => [...prev, { id: Date.now(), role: 'user', content: text, attachment: pendingAttachment || undefined, createdAt: Date.now() }]);
    setIsTyping(true);
    onAITyping?.(true);

    const aiMsgId = Date.now() + 1;
    let firstToken = true;
    let voiceAccum = ''; // accumulates full response in voice mode (no per-token renders)
    sentenceBufferRef.current = '';

    // Flush a complete sentence to TTS immediately
    const flushSentence = (sentence) => {
      if (sentence?.trim()) onAISentence?.(sentence.trim());
    };

    // Tier 1: sentence end (.!?…), Tier 2: clause end (,;:) after ≥7 words
    // Note: no /s flag — we match per line so multi-sentence chunks are drained correctly
    const SENTENCE_RE = /^([^.!?…]*[.!?…]+)\s+/;
    const CLAUSE_RE = /^((?:\S+\s+){6,}\S*[,;:])\s+/;

    try {
      await sendMessageStream(text, projectId, {
        attachment: pendingAttachment || undefined,
        originalEmail: originalEmail || undefined,
        onToken: (token) => {
          if (firstToken) {
            firstToken = false;
            setIsTyping(false);
            setIsChatStreaming(true);
            onAITyping?.(false);
            // In voice mode: skip streaming chat updates — add the full message at the end.
            // In text mode: stream each token into the chat bubble as normal.
            if (!voiceMode) {
              onMessagesChange(prev => [...prev, { id: aiMsgId, role: 'assistant', content: token, createdAt: Date.now() }]);
            }
          } else if (!voiceMode) {
            onMessagesChange(prev => prev.map(m =>
              m.id === aiMsgId ? { ...m, content: m.content + token } : m
            ));
          }
          // Always accumulate for voice mode deferred insert
          if (voiceMode) voiceAccum += token;
          // Accumulate and detect boundaries for streaming TTS
          sentenceBufferRef.current += token;
          let match;
          while ((match = SENTENCE_RE.exec(sentenceBufferRef.current))) {
            flushSentence(match[1]);
            sentenceBufferRef.current = sentenceBufferRef.current.slice(match[0].length);
          }
          // Also flush on clause boundary (comma/semicolon/colon) once buffer is long enough
          const clauseMatch = CLAUSE_RE.exec(sentenceBufferRef.current);
          if (clauseMatch) {
            flushSentence(clauseMatch[1]);
            sentenceBufferRef.current = sentenceBufferRef.current.slice(clauseMatch[0].length);
          }
        },
        onDone: ({ shouldStartDocument, shouldShowPhoto, message: cleanedMessage, suggestions: newSuggestions }) => {
          setSuggestions(newSuggestions ?? []);
          // Flush any remaining partial sentence to TTS
          const tail = sentenceBufferRef.current.trim();
          if (tail) flushSentence(tail);
          sentenceBufferRef.current = '';

          const finalText = cleanedMessage ?? (voiceMode ? voiceAccum.trim() : undefined);
          if (voiceMode && finalText) {
            // Insert the complete message into chat now that TTS has already started
            onMessagesChange(prev => [...prev, { id: aiMsgId, role: 'assistant', content: finalText }]);
          } else if (cleanedMessage !== undefined) {
            onMessagesChange(prev => prev.map(m =>
              m.id === aiMsgId ? { ...m, content: cleanedMessage } : m
            ));
          }
          onAIResponse?.(finalText ?? cleanedMessage);
          // Show option picker if the AI's response contains a numbered list
          if (!voiceMode) {
            const parsed = parseQuestionOptions(finalText ?? cleanedMessage);
            if (parsed) setQuestionPicker(parsed);
          }
          if (shouldStartDocument) {
            if (voiceMode) {
              onShouldStartDoc?.(documentType || 'essay');
            } else {
              setPendingDocType(documentType || 'essay');
            }
          }
          if (shouldShowPhoto) {
            onPhotoIntentDetected?.();
          }
        },
        onError: (msg) => {
          console.error('[chat stream error]', msg);
        },
      });
    } catch (err) {
      console.error('[chat send error]', err);
      const isNetworkErr = err instanceof TypeError && !err.status;
      const errMsg = isNetworkErr
        ? "having trouble connecting — give it a second and try again?"
        : "sorry, something went wrong on my end — want to try that again?";
      onMessagesChange(prev => [...prev, { id: aiMsgId, role: 'assistant', content: errMsg }]);
      onAIResponse?.(errMsg);
    } finally {
      setIsTyping(false);
      setIsChatStreaming(false);
      onAITyping?.(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [input, attachment, isTyping, isChatStreaming, isStreaming, documentType, voiceMode, onMessagesChange, onAITyping, onShouldStartDoc, onAIResponse]);

  sendRef.current = handleSend;

  // Expose handleSend to parent (ProjectView) so it can programmatically send messages
  // e.g. the "improve" button in Verova's Take injects a targeted improvement prompt
  useEffect(() => {
    onRegisterTriggerMessage?.((text) => { handleSend(text); });
  }, [handleSend]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (e.key === 'Tab' && suggestion) {
      e.preventDefault();
      setInput(prev => prev + suggestion);
      setSuggestion('');
      return;
    }
    if (e.key !== 'Tab') setSuggestion(''); // clear suggestion on any other key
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
    <div
      className="flex flex-col flex-1 min-h-0 relative"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag-over overlay */}
      {isDragOver && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#0a0a0f]/90 border-2 border-dashed border-amber-400/50 rounded-2xl pointer-events-none animate-fade-in">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none" className="text-amber-400/70">
            <path d="M16 4v16M8 12l8-8 8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M4 24v2a2 2 0 0 0 2 2h20a2 2 0 0 0 2-2v-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
          </svg>
          <p className="font-body text-sm text-amber-400/80">drop to attach</p>
        </div>
      )}

      {/* Question picker modal */}
      {questionPicker && !isTyping && !isChatStreaming && (
        <QuestionPicker
          question={questionPicker.question}
          options={questionPicker.options}
          onSelect={(text) => { setQuestionPicker(null); handleSend(text); }}
          onSkip={() => setQuestionPicker(null)}
        />
      )}
      {/* Header — compact on mobile, full on desktop */}
      <div className={isMobile
        ? 'px-4 py-3 mx-3 mt-2 mb-1 shrink-0 flex items-center justify-between gap-3 bg-[#0e0e18] border border-white/[0.07] rounded-2xl'
        : 'px-6 py-3.5 border-b border-white/[0.05] shrink-0 flex items-center justify-between'
      }>
        <div>
          <h1 className="font-heading text-[1.15rem] text-[#f0ece4] tracking-[-0.03em] leading-none">verova</h1>
          <p className="text-[10px] text-white/25 mt-1 font-body tracking-wide">your writing partner</p>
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

          {/* Group 2: actions — hidden on mobile (handled by ProjectView pill header) */}
          {!isMobile && <>
            <span className="text-white/20 text-xs font-body select-none">|</span>
            <div className="flex items-center gap-1">
              <Tooltip text="see what verova knows about you" position="bottom">
                <button id="tour-profile" onClick={onProfile} className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-body text-white/25 hover:text-white/50 hover:bg-white/[0.05] transition-all duration-200">
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="4.5" r="2.5" stroke="currentColor" strokeWidth="1.3"/><path d="M1.5 12c0-2.485 2.462-4.5 5.5-4.5s5.5 2.015 5.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
                  profile
                </button>
              </Tooltip>
              <Tooltip text="clear chat and start over" position="bottom">
                <button onClick={onReset} className="px-3 py-1 rounded-full text-xs font-body text-white/15 hover:text-white/40 hover:bg-white/[0.04] transition-all duration-200">reset</button>
              </Tooltip>
              <Tooltip text="replay tutorial" position="bottom">
                <button onClick={onTour} className="flex items-center justify-center w-7 h-7 rounded-full text-white/15 hover:text-white/40 hover:bg-white/[0.04] transition-all duration-200">
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/><path d="M7 4v3.5l2 1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </button>
              </Tooltip>
            </div>
            {supported.stt && <span className="text-white/20 text-xs font-body select-none">|</span>}
            {supported.stt && (
              <Tooltip text={voiceMode ? 'exit voice mode' : 'start voice conversation'} position="bottom">
                <button onClick={voiceMode ? onExitVoiceMode : onEnterVoiceMode} className={`ds-voice-btn${voiceMode ? ' active' : ''}`} aria-label={voiceMode ? 'Exit voice mode' : 'Enter voice mode'}>
                  <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><rect x="4.5" y="1" width="5" height="8" rx="2.5" stroke="currentColor" strokeWidth="1.3"/><path d="M2 7.5A5 5 0 0 0 7 12.5a5 5 0 0 0 5-5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M7 12.5V14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
                </button>
              </Tooltip>
            )}
          </>}

          {/* Mobile: sliders icon to open settings sheet */}
          {isMobile && (
            <button onClick={onTour} className="flex items-center justify-center w-8 h-8 rounded-full text-white/25 hover:text-white/50 hover:bg-white/[0.05] transition-all duration-200" aria-label="More options">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path d="M2 4h12M4 8h8M6 12h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
              </svg>
            </button>
          )}
        </div>
      </div>


      {/* Email nudge — shown for email response projects when no email is pasted */}
      {documentType === 'email response' && !originalEmail && (
        <div className="mx-4 mt-3 mb-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-400/[0.06] border border-amber-400/15 shrink-0">
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" className="shrink-0 text-amber-400/60">
            <rect x="1.5" y="3.5" width="11" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.3"/>
            <path d="M1.5 5l5.5 3.5L12.5 5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <p className="text-[11px] font-body text-amber-400/60">paste the email you're replying to on the right →</p>
        </div>
      )}

      {/* Messages */}
      <div id="tour-chat" ref={chatScrollRef} className="flex-1 overflow-y-auto py-4 scrollbar-hide" style={{ WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
        {messages.map((msg, i) => (
          <Message
            key={msg.id ?? i}
            role={msg.role}
            content={msg.content}
            attachment={msg.attachment}
            createdAt={msg.createdAt}
            animate={i >= messages.length - 2}
          />
        ))}
        {isTyping && <TypingIndicator />}

        {/* Generate approval gate — shown after Verova decides it has enough info */}
        {pendingDocType && !isTyping && (
          <div className="px-4 py-3 animate-fade-in">
            <div className="flex justify-start">
              <div className="max-w-[85%] px-4 py-3 rounded-2xl bg-[#0e0e18] border border-white/[0.07]">
                <p className="text-sm font-body text-[#f0ece4] leading-relaxed mb-3">
                  okay, i think i have what i need — should i write your {pendingDocType} now?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { onShouldStartDoc?.(pendingDocType); setPendingDocType(null); }}
                    className="px-4 py-1.5 rounded-full text-xs font-body bg-amber-400 text-[#0a0a0f] hover:bg-amber-300 transition-all duration-200"
                  >
                    yes, go ahead
                  </button>
                  <button
                    onClick={() => setPendingDocType(null)}
                    className="px-4 py-1.5 rounded-full text-xs font-body bg-white/[0.06] text-white/40 hover:text-white/60 hover:bg-white/[0.09] transition-all duration-200"
                  >
                    not yet
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Photo offer card */}
        {showPhotoOffer && !isTyping && (
          <div className="px-4 py-3 animate-fade-in">
            <div className="flex justify-start">
              <div className="max-w-[85%] px-4 py-3 rounded-2xl bg-[#0e0e18] border border-white/[0.07]">
                <p className="text-sm font-body text-[#f0ece4] leading-relaxed mb-3">
                  want to add a profile photo to your resume?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={onPhotoAccept}
                    className="px-4 py-1.5 rounded-full text-xs font-body bg-amber-400 text-[#0a0a0f] hover:bg-amber-300 transition-all duration-200"
                  >
                    add photo
                  </button>
                  <button
                    onClick={onPhotoDecline}
                    className="px-4 py-1.5 rounded-full text-xs font-body bg-white/[0.06] text-white/40 hover:text-white/60 hover:bg-white/[0.09] transition-all duration-200"
                  >
                    no thanks
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Quick reply suggestions */}
        {suggestions.length > 0 && !isTyping && !isChatStreaming && !voiceMode && (
          <div className="px-5 pt-1 pb-3 animate-fade-in">
            <div className="flex flex-wrap gap-2 ml-4">
              {suggestions.map((opt, i) => (
                <button
                  key={i}
                  onClick={() => { setSuggestions([]); setChipInput(''); handleSend(opt); }}
                  className="px-3 py-1.5 rounded-full text-[12px] font-body border transition-all duration-200 bg-white/[0.05] border-white/[0.08] text-white/50 hover:bg-amber-400/[0.08] hover:border-amber-400/30 hover:text-amber-400/80 active:scale-95"
                >
                  {opt}
                </button>
              ))}
              <div className={[
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full border transition-all duration-200',
                chipInput ? 'bg-amber-400/[0.06] border-amber-400/30' : 'bg-white/[0.05] border-white/[0.08]',
              ].join(' ')}>
                <input
                  type="text"
                  value={chipInput}
                  onChange={e => setChipInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && chipInput.trim()) {
                      const text = chipInput.trim();
                      setSuggestions([]);
                      setChipInput('');
                      handleSend(text);
                    }
                  }}
                  placeholder="something else..."
                  className="bg-transparent text-[12px] font-body text-white/60 placeholder-white/25 outline-none w-24 focus:w-32 transition-all duration-200"
                />
                {chipInput.trim() && (
                  <button
                    onClick={() => {
                      const text = chipInput.trim();
                      setSuggestions([]);
                      setChipInput('');
                      handleSend(text);
                    }}
                    className="shrink-0 text-amber-400/60 hover:text-amber-400 transition-colors"
                    aria-label="Send"
                  >
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                      <path d="M6 10V2M2 6l4-4 4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="px-4 pb-5 pt-2 shrink-0 border-t border-white/[0.04]">
        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.gif,.webp,.txt,.md,.csv,.json,.pdf"
          onChange={handleFileSelect}
          className="hidden"
        />

        {/* File error */}
        {fileError && (
          <p className="text-xs text-red-400/70 font-body mb-2 px-1">{fileError}</p>
        )}

        {/* Attachment chip */}
        {attachment && (
          <div className="mb-2 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07]">
            {attachment.type === 'image' ? (
              <img src={attachment.preview} alt={attachment.name} className="w-9 h-9 rounded-lg object-cover shrink-0" />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-white/[0.08] flex items-center justify-center shrink-0">
                <span className="text-[9px] font-body font-medium text-white/40 uppercase tracking-wide">
                  {attachment.type === 'pdf' ? 'PDF' : 'TXT'}
                </span>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs text-white/60 font-body truncate">{attachment.name}</p>
              <p className="text-[10px] text-white/25 font-body">
                {attachment.size < 1024 * 1024
                  ? `${(attachment.size / 1024).toFixed(0)} KB`
                  : `${(attachment.size / 1024 / 1024).toFixed(1)} MB`}
                {' · '}verova will read this
              </p>
            </div>
            <button
              onClick={() => setAttachment(null)}
              className="shrink-0 text-white/25 hover:text-white/60 transition-colors p-1"
              aria-label="Remove attachment"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
              </svg>
            </button>
          </div>
        )}

        {voiceMode ? (
          /* ── Voice mode: ChatGPT-style minimal bar ── */
          <div
            className={[
              'flex items-center gap-3 px-4 py-3 rounded-2xl',
              'bg-[#0e0e18] border transition-all duration-200',
              isListening && !isSpeaking
                ? 'border-amber-400/50 shadow-[0_0_24px_rgba(245,166,35,0.10)]'
                : 'border-white/[0.07]',
            ].join(' ')}
          >
            {/* Waveform bars */}
            <span className="flex gap-[3px] items-end h-4 shrink-0">
              {[
                { delay: '0ms' }, { delay: '120ms' }, { delay: '60ms' }, { delay: '200ms' },
              ].map(({ delay }, i) => (
                <span
                  key={i}
                  className={[
                    'w-[3px] rounded-full transition-all duration-300',
                    isListening && !isSpeaking
                      ? 'bg-amber-400 animate-soundbar'
                      : isSpeaking
                        ? 'bg-amber-400/60 animate-soundbar'
                        : 'bg-white/20',
                  ].join(' ')}
                  style={{ animationDelay: delay, height: isListening && !isSpeaking ? `${[60,100,80,90][i]}%` : '35%' }}
                />
              ))}
            </span>

            {/* Status / live transcript */}
            <p className={[
              'flex-1 text-sm font-body leading-relaxed select-none',
              micError ? 'text-red-400/70' : transcript && !isSpeaking ? 'text-amber-400/90' : 'text-white/25',
            ].join(' ')}>
              {micError === 'denied'
                ? 'mic blocked — check browser & system permissions'
                : micError === 'unavailable'
                ? 'mic is silent — try restarting Chrome or your computer (a virtual audio device may be intercepting it)'
                : isSpeaking ? 'verova is talking...' : isTyping ? 'thinking...' : transcript || 'listening...'}
            </p>

            {/* Stop button — white square-in-circle like ChatGPT */}
            <button
              onClick={() => { stopListening(); committedTextRef.current = ''; setInput(''); onExitVoiceMode?.(); }}
              className="shrink-0 w-8 h-8 rounded-full bg-white/90 hover:bg-white flex items-center justify-center transition-all duration-200"
              aria-label="End voice conversation"
            >
              <span className="w-3 h-3 rounded-sm bg-[#0a0a0f]" />
            </button>
          </div>
        ) : (
          /* ── Normal text input ── */
          <>
            <div
              className={[
                'flex items-end gap-2 px-4 py-3 rounded-2xl',
                'bg-[#0e0e18] border transition-all duration-200',
                disabled
                  ? 'border-white/[0.03] opacity-60'
                  : pttActive
                    ? 'border-amber-400/60 shadow-[0_0_0_3px_rgba(245,166,35,0.10)]'
                    : 'border-white/[0.07] focus-within:border-amber-400/35 focus-within:shadow-[0_0_0_3px_rgba(245,166,35,0.05)]',
              ].join(' ')}
            >
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => { setInput(e.target.value); if (e.target.value) setSuggestions([]); }}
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

              {/* Paperclip / attach button */}
              <Tooltip text="attach a file, image, or PDF" position="top">
                <button
                  id="tour-attach"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={disabled}
                  className={[
                    'shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-all duration-200',
                    attachment ? 'text-amber-400/80 bg-amber-400/10' : 'text-white/25 hover:text-white/50 hover:bg-white/[0.05]',
                    disabled ? 'opacity-40 cursor-not-allowed' : '',
                  ].join(' ')}
                  aria-label="Attach file"
                >
                  <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                    <path d="M12 6.5L6.5 12a3.5 3.5 0 0 1-5-5L7 1.5a2 2 0 0 1 2.83 2.83L4.33 9.83a.5.5 0 0 1-.71-.71L9 3.75" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </button>
              </Tooltip>

              {/* PTT waveform — shown while space is held */}
              {pttActive && (
                <span className="shrink-0 flex gap-[3px] items-end h-4">
                  {[{ delay: '0ms' }, { delay: '120ms' }, { delay: '60ms' }, { delay: '200ms' }].map(({ delay }, i) => (
                    <span
                      key={i}
                      className="w-[3px] rounded-full bg-amber-400 animate-soundbar"
                      style={{ animationDelay: delay, height: `${[60, 100, 80, 90][i]}%` }}
                    />
                  ))}
                </span>
              )}

              {/* Send button */}
              <button
                onClick={handleSend}
                disabled={disabled || (!input.trim() && !attachment)}
                className={[
                  'shrink-0 w-7 h-7 rounded-full flex items-center justify-center',
                  'transition-all duration-200',
                  disabled || (!input.trim() && !attachment)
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

            {/* Inline suggestion ghost */}
            {suggestion && !disabled && (
              <div className="mt-1 flex items-center gap-2 px-1 animate-fade-in">
                <span className="text-[11px] font-body text-white/20 italic truncate flex-1">{suggestion}</span>
                <span className="shrink-0 text-[10px] font-body text-white/15 border border-white/[0.08] rounded px-1 py-0.5 leading-none">
                  Tab ↹
                </span>
              </div>
            )}

            {/* Voice conversation button — prominent row below input */}
            {supported.stt && (
              <>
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
                {micError === 'denied' && (
                  <p className="text-center text-red-400/60 text-[10px] mt-1.5 font-body">
                    microphone access blocked — check your browser and system settings
                  </p>
                )}
                {micError === 'unavailable' && (
                  <p className="text-center text-red-400/60 text-[10px] mt-1.5 font-body">
                    mic is silent — try restarting Chrome or your computer (a virtual audio device may be intercepting it)
                  </p>
                )}
              </>
            )}

            <p className="text-center text-white/15 text-[10px] mt-2 font-body">
              {window.innerWidth < 768
                ? 'tap send to chat'
                : <>enter to send · shift+enter for new line{supported.stt ? ' · hold ` to dictate' : ''}</>
              }
            </p>
          </>
        )}
      </div>
    </div>
  );
}
