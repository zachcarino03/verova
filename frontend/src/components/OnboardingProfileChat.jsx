import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { sendOnboardingMessage, fetchProfile, markOnboardingDone } from '../api';
import { STORAGE } from '../constants/storage';

const REVEAL_SECTIONS = [
  { key: 'tone',          label: 'tone'          },
  { key: 'style_markers', label: 'style'         },
  { key: 'traits',        label: 'traits'        },
  { key: 'raw_quotes',    label: 'their words'   },
];

// phases: 'chat' → 'extracting' → 'bar-rise' → 'bar-fall' → 'reveal'
export default function OnboardingProfileChat({ onComplete, storageKey }) {
  const [phase, setPhase]             = useState('chat');
  const [step, setStep]               = useState(0);
  const [apiHistory, setApiHistory]   = useState([]);
  const [displayMessages, setDisplay] = useState([]);
  const [streamingText, setStreamingText] = useState('');
  const [streaming, setStreaming]     = useState(false);
  const [input, setInput]             = useState('');
  const [revealProfile, setRevealProfile] = useState(null);
  const [tagsVisible, setTagsVisible] = useState(false);
  const [error, setError]             = useState(false);
  const hasInitialized  = useRef(false);
  const initRetries     = useRef(0);
  const stepRetries     = useRef(0);
  const barFallTimer    = useRef(null);
  const inputRef  = useRef(null);
  const bottomRef = useRef(null);

  // Clean up the bar-fall timer if the component unmounts mid-animation
  useEffect(() => () => { if (barFallTimer.current) clearTimeout(barFallTimer.current); }, []);
  const isLight = document.documentElement.classList.contains('light');

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [displayMessages, streamingText]);

  useEffect(() => {
    if (!streaming && phase === 'chat') inputRef.current?.focus();
  }, [streaming, phase]);

  const runAI = useCallback(async (message, currentStep, currentApiHistory) => {
    setStreaming(true);
    setStreamingText('');
    setError(false);
    let accumulated = '';

    try {
      await sendOnboardingMessage(message, currentStep, currentApiHistory, {
        onToken: (token) => {
          accumulated += token;
          setStreamingText(accumulated);
        },
        onDone: async ({ complete }) => {
          setStreaming(false);
          setStreamingText('');
          stepRetries.current = 0;

          const aiMsg = { role: 'assistant', content: accumulated.replace('__ONBOARDING_COMPLETE__', '').trim() };
          const nextApiHistory = currentStep === 0
            ? [{ role: 'user', content: 'hi' }, aiMsg]
            : [...currentApiHistory, { role: 'user', content: message }, aiMsg];

          setApiHistory(nextApiHistory);
          if (currentStep === 0) {
            setDisplay([aiMsg]);
          } else {
            setDisplay(prev => [...prev, aiMsg]);
          }

          if (complete) {
            setPhase('extracting');
            let profile = null;
            for (let attempt = 0; attempt < 8; attempt++) {
              await new Promise(r => setTimeout(r, 1500));
              try {
                const p = await fetchProfile();
                if (p && (p.traits?.length || p.tone || p.style_markers?.length || p.raw_quotes?.length)) {
                  profile = p;
                  break;
                }
              } catch {}
            }
            setRevealProfile(profile);
            setPhase('bar-rise');
          } else {
            setStep(currentStep + 1);
          }
        },
        onError: () => {
          setStreaming(false);
          setStreamingText('');
          if (currentStep === 0 && initRetries.current < 3) {
            // Auto-retry init silently
            initRetries.current++;
            setTimeout(() => runAI('', 0, []), 2500);
          } else if (currentStep > 0 && stepRetries.current < 2) {
            // Auto-retry mid-conversation steps before giving up
            stepRetries.current++;
            setTimeout(() => runAI(message, currentStep, currentApiHistory), 2000);
          } else {
            // All retries exhausted — skip setup gracefully instead of blocking
            stepRetries.current = 0;
            setPhase('exit');
            setTimeout(() => handleComplete(), 2000);
          }
        },
      });
    } catch {
      setStreaming(false);
      setStreamingText('');
      setError(true);
    }
  }, []);

  useEffect(() => {
    if (hasInitialized.current) return;
    hasInitialized.current = true;
    runAI('', 0, []);
  }, [runAI]);

  const handleSubmit = useCallback(async () => {
    const text = input.trim();
    if (!text || streaming || phase !== 'chat') return;
    setInput('');
    setDisplay(prev => [...prev, { role: 'user', content: text }]);
    await runAI(text, step, apiHistory);
  }, [input, streaming, phase, step, apiHistory, runAI]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit(); }
  };

  const handleComplete = useCallback(() => {
    localStorage.setItem(storageKey || STORAGE.PROFILE_ONBOARDING_DONE, 'true');
    markOnboardingDone(); // server-side flag — persists across browsers/devices
    onComplete?.();
  }, [onComplete, storageKey]);

  // FloatingBar calls this when its timer ends — trigger the fall then show reveal
  const handleBarDone = useCallback(() => {
    setPhase('bar-fall');
    barFallTimer.current = setTimeout(() => {
      setPhase('reveal');
      requestAnimationFrame(() => requestAnimationFrame(() => setTagsVisible(true)));
    }, 600);
  }, []);

  const progressFraction = Math.min(step / 3, 1);

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 transition-all duration-700"
        style={{
          background: (phase === 'bar-rise' || phase === 'bar-fall')
            ? isLight ? 'rgba(245,241,234,0.97)' : 'rgba(0,0,0,0.94)'
            : isLight ? 'rgba(245,241,234,0.82)' : 'rgba(0,0,0,0.72)',
          backdropFilter: 'blur(12px)',
        }}
      />

      {/* ── Chat / Extracting card ── */}
      {(phase === 'chat' || phase === 'extracting') && (
        <div
          className="relative z-10 flex flex-col rounded-[24px] overflow-hidden animate-slide-up"
          style={{
            width: 'min(480px, calc(100vw - 32px))',
            height: 'min(580px, calc(100vh - 64px))',
            background: isLight ? '#ffffff' : '#0e0e1a',
            border: isLight ? '1px solid rgba(0,0,0,0.08)' : '1px solid rgba(255,255,255,0.08)',
            boxShadow: isLight ? '0 32px 80px rgba(0,0,0,0.12)' : '0 32px 80px rgba(0,0,0,0.9)',
          }}
        >
          {/* Header */}
          <div
            className="flex items-center gap-2.5 px-5 py-4 shrink-0"
            style={{ borderBottom: isLight ? '1px solid rgba(0,0,0,0.06)' : '1px solid rgba(255,255,255,0.06)' }}
          >
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center"
              style={{ background: 'rgba(245,166,35,0.12)', border: '1px solid rgba(245,166,35,0.25)' }}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <circle cx="6" cy="4" r="2.5" stroke="rgba(245,166,35,0.9)" strokeWidth="1.2"/>
                <path d="M1 10.5c0-2.2 2.2-4 5-4s5 1.8 5 4" stroke="rgba(245,166,35,0.9)" strokeWidth="1.2" strokeLinecap="round"/>
              </svg>
            </div>
            <span className="font-heading text-sm" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>
              quick setup
            </span>
          </div>

          {/* Progress bar */}
          {phase === 'chat' && (
            <div className="h-[2px] shrink-0" style={{ background: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)' }}>
              <div
                className="h-full transition-all duration-500 ease-out"
                style={{ width: `${progressFraction * 100}%`, background: 'rgba(245,166,35,0.7)' }}
              />
            </div>
          )}

          {/* Chat messages */}
          {phase === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 scrollbar-hide">
                {displayMessages.map((msg, i) => (
                  <ChatBubble key={i} role={msg.role} content={msg.content} isLight={isLight} />
                ))}
                {streaming && streamingText && (
                  <ChatBubble role="assistant" content={streamingText} isLight={isLight} streaming />
                )}
                {streaming && !streamingText && <TypingDots isLight={isLight} />}
                <div ref={bottomRef} />
              </div>

              {error && (
                <div className="px-5 pb-2 flex items-center justify-between">
                  <span className="font-body text-xs" style={{ color: 'rgba(248,113,113,0.8)' }}>something went wrong</span>
                  <button
                    onClick={() => { setError(false); initRetries.current = 0; runAI('', 0, []); }}
                    className="font-body text-xs underline"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: isLight ? 'rgba(28,23,20,0.4)' : 'rgba(255,255,255,0.35)' }}
                  >
                    retry
                  </button>
                </div>
              )}

              <div
                className="px-4 pb-4 pt-3 shrink-0"
                style={{ borderTop: isLight ? '1px solid rgba(0,0,0,0.06)' : '1px solid rgba(255,255,255,0.06)' }}
              >
                <div
                  className="flex items-end gap-2 rounded-2xl px-4 py-3"
                  style={{
                    background: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)',
                    border: isLight ? '1px solid rgba(0,0,0,0.07)' : '1px solid rgba(255,255,255,0.07)',
                  }}
                >
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={streaming ? '' : 'type your answer...'}
                    disabled={streaming}
                    className="onboarding-input flex-1 bg-transparent resize-none outline-none font-body text-sm leading-relaxed"
                    style={{ color: isLight ? '#1c1714' : '#f0ece4', maxHeight: 100, overflowY: 'auto' }}
                  />
                  <button
                    onClick={handleSubmit}
                    disabled={!input.trim() || streaming}
                    className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-all duration-150"
                    style={{
                      background: input.trim() && !streaming ? 'rgba(245,166,35,1)' : isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)',
                      color: input.trim() && !streaming ? '#0a0a0f' : isLight ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.2)',
                    }}
                  >
                    <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                      <path d="M1 10L10 1M10 1H3M10 1V8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Extracting */}
          {phase === 'extracting' && (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 px-8 text-center">
              <div className="flex gap-1.5">
                {[0,1,2].map(i => (
                  <div key={i} className="w-1.5 h-1.5 rounded-full" style={{ background: 'rgba(245,166,35,0.7)', animation: `typing-bounce 1.1s ease-in-out ${i * 0.18}s infinite` }} />
                ))}
              </div>
              <p className="font-body text-sm" style={{ color: isLight ? 'rgba(28,23,20,0.4)' : 'rgba(255,255,255,0.3)' }}>
                figuring out your voice...
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── Floating bar reveal ── */}
      {(phase === 'bar-rise' || phase === 'bar-fall') && (
        <FloatingBar
          profile={revealProfile}
          phase={phase}
          isLight={isLight}
          onDone={handleBarDone}
        />
      )}

      {/* ── Graceful exit (all retries exhausted) ── */}
      {phase === 'exit' && (
        <div className="relative z-10 flex flex-col items-center justify-center gap-3 text-center px-8 animate-fade-in">
          <p className="font-body text-sm" style={{ color: isLight ? 'rgba(28,23,20,0.4)' : 'rgba(255,255,255,0.3)' }}>
            having trouble connecting — skipping setup
          </p>
        </div>
      )}

      {/* ── Traits reveal ── */}
      {phase === 'reveal' && (
        <div
          className="relative z-10 flex flex-col rounded-[24px] overflow-hidden animate-slide-up"
          style={{
            width: 'min(480px, calc(100vw - 32px))',
            maxHeight: 'calc(100vh - 64px)',
            background: isLight ? '#ffffff' : '#0e0e1a',
            border: isLight ? '1px solid rgba(0,0,0,0.08)' : '1px solid rgba(255,255,255,0.08)',
            boxShadow: isLight ? '0 32px 80px rgba(0,0,0,0.12)' : '0 32px 80px rgba(0,0,0,0.9)',
          }}
        >
          {/* Header */}
          <div
            className="flex items-center justify-between px-5 py-4 shrink-0"
            style={{ borderBottom: isLight ? '1px solid rgba(0,0,0,0.06)' : '1px solid rgba(255,255,255,0.06)' }}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-full flex items-center justify-center" style={{ background: 'rgba(245,166,35,0.12)', border: '1px solid rgba(245,166,35,0.25)' }}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <circle cx="6" cy="4" r="2.5" stroke="rgba(245,166,35,0.9)" strokeWidth="1.2"/>
                  <path d="M1 10.5c0-2.2 2.2-4 5-4s5 1.8 5 4" stroke="rgba(245,166,35,0.9)" strokeWidth="1.2" strokeLinecap="round"/>
                </svg>
              </div>
              <span className="font-heading text-sm" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>your voice profile</span>
            </div>
            <button onClick={handleComplete} className="text-xs font-body transition-colors" style={{ background: 'none', border: 'none', cursor: 'pointer', color: isLight ? 'rgba(28,23,20,0.3)' : 'rgba(255,255,255,0.2)' }}>
              skip
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-6 flex flex-col scrollbar-hide">
            <p className="font-heading text-[1.5rem] tracking-[-0.02em] mb-1" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>
              got you.
            </p>
            <p className="font-body text-sm mb-6" style={{ color: isLight ? 'rgba(28,23,20,0.4)' : 'rgba(255,255,255,0.35)' }}>
              here's what I picked up about you
            </p>

            {revealProfile && (
              <div className="space-y-5">
                {REVEAL_SECTIONS.map(({ key, label }, sectionIdx) => {
                  const val = revealProfile[key];
                  if (!val || (Array.isArray(val) && val.length === 0)) return null;
                  const items = Array.isArray(val) ? val.slice(0, 5) : [val];
                  return (
                    <RevealSection
                      key={key}
                      label={label}
                      items={items}
                      isQuote={key === 'raw_quotes'}
                      isLight={isLight}
                      visible={tagsVisible}
                      sectionOffset={sectionIdx * 2}
                    />
                  );
                })}
              </div>
            )}

            {!revealProfile && (
              <p className="font-body text-sm" style={{ color: isLight ? 'rgba(28,23,20,0.4)' : 'rgba(255,255,255,0.3)' }}>
                profile saved — it'll build more as you write.
              </p>
            )}

            <div className="mt-auto pt-6">
              <p
                className="font-body text-xs text-center leading-relaxed mb-4"
                style={{ color: isLight ? 'rgba(28,23,20,0.35)' : 'rgba(255,255,255,0.28)' }}
              >
                heads up — 3 questions is a start, not the full picture. your first draft might not sound exactly like you yet. verova gets sharper the more you write and chat.
              </p>
              <button
                onClick={handleComplete}
                className="w-full py-3 rounded-2xl font-body font-medium text-sm transition-all hover:opacity-90"
                style={{ background: 'rgba(245,166,35,1)', color: '#0a0a0f', boxShadow: '0 0 28px rgba(245,166,35,0.25)' }}
              >
                start writing →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// FloatingBar — rises from below, fills the depth bar, drops back down
// ---------------------------------------------------------------------------
function FloatingBar({ profile, phase, isLight, onDone }) {
  const [risen, setRisen]       = useState(false);
  const [barWidth, setBarWidth] = useState(0);
  const [counted, setCounted]   = useState(0);
  const [tagsIn, setTagsIn]     = useState(false);

  const { depth, totalTraits, tags } = useMemo(() => {
    if (!profile) return { depth: 0, totalTraits: 0, tags: [] };
    const allItems = [
      ...(profile.traits || []),
      ...(profile.style_markers || []),
      ...(profile.experiences || []),
      ...(profile.values || []),
      ...(profile.goals || []),
      ...(profile.raw_quotes || []),
    ];
    const total = allItems.length + (profile.tone ? 1 : 0);
    const d = Math.min(100, Math.round((total / 50) * 100));
    const t = [
      profile.tone,
      ...(profile.style_markers?.slice(0, 2) || []),
      ...(profile.traits?.slice(0, 2) || []),
    ].filter(Boolean).slice(0, 4);
    return { depth: d, totalTraits: total, tags: t };
  }, [profile]);

  useEffect(() => {
    // Rise: spring up
    const t1 = setTimeout(() => setRisen(true), 60);
    // Bar fills + counter starts
    const t2 = setTimeout(() => {
      setBarWidth(depth);
      let current = 0;
      const target = totalTraits;
      const step = Math.max(1, Math.ceil(target / 20));
      const counter = setInterval(() => {
        current = Math.min(current + step, target);
        setCounted(current);
        if (current >= target) clearInterval(counter);
      }, 40);
    }, 500);
    // Tags slide in
    const t3 = setTimeout(() => setTagsIn(true), 1300);
    // Trigger fall after reading time
    const t4 = setTimeout(() => onDone(), 3200);

    return () => [t1, t2, t3, t4].forEach(clearTimeout);
  }, []);

  const isExit = phase === 'bar-fall';

  return (
    <div
      className="relative z-10 flex flex-col items-center gap-3 px-4 transition-all"
      style={{
        opacity: isExit ? 0 : risen ? 1 : 0,
        transform: isExit ? 'translateY(60px) scale(0.95)' : risen ? 'translateY(0) scale(1)' : 'translateY(60px) scale(0.96)',
        transitionDuration: isExit ? '500ms' : '700ms',
        transitionTimingFunction: isExit ? 'ease-in' : 'cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      <p className="font-heading text-[2rem] tracking-[-0.03em] mb-1 text-center" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>
        your voice is ready.
      </p>

      <div
        className="rounded-2xl px-6 py-5"
        style={{
          width: 'min(380px, calc(100vw - 48px))',
          background: isLight ? 'rgba(255,255,255,0.95)' : 'rgba(14,14,26,0.95)',
          border: isLight ? '1px solid rgba(0,0,0,0.08)' : '1px solid rgba(255,255,255,0.1)',
          boxShadow: isLight ? '0 24px 60px rgba(0,0,0,0.12)' : '0 24px 60px rgba(0,0,0,0.8)',
          backdropFilter: 'blur(16px)',
        }}
      >
        {/* Depth label + % */}
        <div className="flex items-center justify-between mb-2">
          <span className="font-body text-[10px] uppercase tracking-widest" style={{ color: isLight ? 'rgba(28,23,20,0.4)' : 'rgba(255,255,255,0.35)' }}>
            profile depth
          </span>
          <span className="font-body text-sm font-medium" style={{ color: 'rgba(245,166,35,0.9)' }}>
            {depth}%
          </span>
        </div>

        {/* Progress bar */}
        <div className="h-1.5 rounded-full mb-5 overflow-hidden" style={{ background: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)' }}>
          <div
            className="h-full rounded-full"
            style={{
              width: `${barWidth}%`,
              background: 'linear-gradient(90deg, rgba(245,166,35,0.7), rgba(245,166,35,1))',
              boxShadow: '0 0 10px rgba(245,166,35,0.5)',
              transition: 'width 1.2s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </div>

        {/* Trait count */}
        <div className="flex items-baseline gap-2 mb-4">
          <span className="font-heading text-3xl leading-none" style={{ color: 'rgba(245,166,35,1)' }}>{counted}</span>
          <span className="font-body text-sm" style={{ color: isLight ? 'rgba(28,23,20,0.45)' : 'rgba(255,255,255,0.4)' }}>
            traits learned
          </span>
        </div>

        {/* Tags */}
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag, i) => (
            <span
              key={i}
              className="px-2.5 py-1 rounded-full font-body text-xs"
              style={{
                background: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.07)',
                border: isLight ? '1px solid rgba(0,0,0,0.07)' : '1px solid rgba(255,255,255,0.1)',
                color: isLight ? 'rgba(28,23,20,0.65)' : 'rgba(255,255,255,0.6)',
                opacity: tagsIn ? 1 : 0,
                transform: tagsIn ? 'translateY(0)' : 'translateY(6px)',
                transition: 'opacity 0.45s ease, transform 0.45s ease',
                transitionDelay: `${i * 90}ms`,
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ChatBubble({ role, content, isLight, streaming }) {
  const isAI = role === 'assistant';
  return (
    <div className={`flex ${isAI ? 'justify-start' : 'justify-end'} animate-fade-in`}>
      <div
        className="max-w-[85%] px-4 py-2.5 rounded-2xl font-body text-sm leading-relaxed"
        style={isAI ? {
          background: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)',
          color: isLight ? 'rgba(28,23,20,0.8)' : 'rgba(255,255,255,0.75)',
          borderBottomLeftRadius: 6,
        } : {
          background: 'rgba(245,166,35,0.15)',
          color: isLight ? '#1c1714' : '#f0ece4',
          borderBottomRightRadius: 6,
        }}
      >
        {content}
        {streaming && <span className="inline-block w-1 h-3.5 ml-0.5 align-middle rounded-sm animate-blink" style={{ background: 'rgba(245,166,35,0.7)' }} />}
      </div>
    </div>
  );
}

function TypingDots({ isLight }) {
  return (
    <div className="flex justify-start animate-fade-in">
      <div className="flex items-center gap-1.5 px-4 py-3 rounded-2xl" style={{ background: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)', borderBottomLeftRadius: 6 }}>
        {[0, 1, 2].map(i => (
          <div key={i} className="w-1.5 h-1.5 rounded-full" style={{ background: isLight ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.3)', animation: `typing-bounce 1.1s ease-in-out ${i * 0.18}s infinite` }} />
        ))}
      </div>
    </div>
  );
}

function RevealSection({ label, items, isQuote, isLight, visible, sectionOffset }) {
  return (
    <div>
      <p className="font-body text-[10px] uppercase tracking-widest mb-2" style={{ color: isLight ? 'rgba(28,23,20,0.3)' : 'rgba(255,255,255,0.25)' }}>
        {label}
      </p>
      {isQuote ? (
        <div className="space-y-1.5">
          {items.map((item, i) => (
            <blockquote
              key={i}
              className="font-body text-xs italic leading-relaxed pl-3"
              style={{
                borderLeft: '2px solid rgba(245,166,35,0.4)',
                color: isLight ? 'rgba(28,23,20,0.55)' : 'rgba(255,255,255,0.45)',
                opacity: visible ? 1 : 0,
                transform: visible ? 'translateY(0)' : 'translateY(8px)',
                transition: 'opacity 0.5s ease, transform 0.5s ease',
                transitionDelay: `${(sectionOffset + i) * 80}ms`,
              }}
            >
              "{item}"
            </blockquote>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item, i) => (
            <span
              key={i}
              className="px-2.5 py-1 rounded-full font-body text-xs"
              style={{
                background: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.07)',
                border: isLight ? '1px solid rgba(0,0,0,0.07)' : '1px solid rgba(255,255,255,0.08)',
                color: isLight ? 'rgba(28,23,20,0.65)' : 'rgba(255,255,255,0.6)',
                opacity: visible ? 1 : 0,
                transform: visible ? 'translateY(0)' : 'translateY(8px)',
                transition: 'opacity 0.5s ease, transform 0.5s ease',
                transitionDelay: `${(sectionOffset + i) * 80}ms`,
              }}
            >
              {item}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
