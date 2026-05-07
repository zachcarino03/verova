import { useState, useEffect, useCallback } from 'react';

const steps = [
  {
    id: 'welcome',
    title: 'welcome to verova',
    description: null, // custom layout for this slide
    target: null,
    isHero: true,
  },
  {
    id: 'flow',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <path d="M4 11h14M11 4l7 7-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'talk → document → done',
    description: 'start a project, chat with verova about what you\'re writing, and watch your document appear live. no prompts, no templates — just conversation.',
    target: null,
  },
  {
    id: 'voice',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <rect x="7" y="2" width="8" height="12" rx="4" stroke="currentColor" strokeWidth="1.5"/>
        <path d="M3.5 11A7.5 7.5 0 0 0 11 18.5 7.5 7.5 0 0 0 18.5 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        <path d="M11 18.5V21" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
      </svg>
    ),
    title: 'type or go fully voice',
    description: 'use the text input for quick messages, or hit "voice conversation" for a hands-free back-and-forth — verova speaks, you respond, the document writes itself.',
    target: null,
  },
  {
    id: 'attach',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <path d="M19 11.5L10.5 20a5.5 5.5 0 0 1-7.8-7.8L12 3a3.5 3.5 0 0 1 4.95 4.95L8.6 16.3a1.5 1.5 0 0 1-2.12-2.12L15 5.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'attach files, drag & drop',
    description: 'drop images, PDFs, or text files straight into the chat — or click the 📎 button. verova reads them and weaves the context into your document.',
    target: null,
  },
  {
    id: 'profile',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <circle cx="11" cy="7" r="4" stroke="currentColor" strokeWidth="1.5"/>
        <path d="M3 19c0-4 3.6-7 8-7s8 3 8 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
      </svg>
    ),
    title: 'your voice gets remembered',
    description: 'every conversation teaches verova your tone, style, and experiences. it builds a profile over time — the more you chat, the more it sounds like you.',
    target: null,
  },
  {
    id: 'ready',
    icon: null,
    title: 'ready to start?',
    description: null,
    target: null,
    isReady: true,
  },
];

const CARD_W = 460;

export default function OnboardingTour({ onComplete }) {
  const [step, setStep] = useState(0);
  const [fadeIn, setFadeIn] = useState(true);

  const current = steps[step];
  const isLast = step === steps.length - 1;

  const dismiss = useCallback(() => {
    localStorage.setItem('verova_tour_done', 'true');
    onComplete?.();
  }, [onComplete]);

  const next = useCallback(() => {
    if (step < steps.length - 1) {
      setFadeIn(false);
      setTimeout(() => { setStep(s => s + 1); setFadeIn(true); }, 150);
    } else {
      dismiss();
    }
  }, [step, dismiss]);

  // Keyboard nav
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') dismiss();
      if (e.key === 'ArrowRight' || e.key === 'Enter') next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, dismiss]);

  const cardStyle = {
    position: 'fixed', top: '50%', left: '50%',
    transform: 'translate(-50%, -50%)',
    width: `min(${CARD_W}px, calc(100vw - 32px))`,
    zIndex: 9999,
  };

  return (
    <div className="fixed inset-0 z-[9998]">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={dismiss} />

      <div
        className={`transition-opacity duration-150 ${fadeIn ? 'opacity-100' : 'opacity-0'}`}
        style={cardStyle}
        onClick={e => e.stopPropagation()}
      >
        <div className="bg-[#0e0e1a] border border-white/[0.08] rounded-[24px] shadow-[0_32px_80px_rgba(0,0,0,0.85)] overflow-hidden animate-tour-card">

          {/* Hero welcome step */}
          {current.isHero && (
            <>
              {/* Amber glow header */}
              <div style={{ background: 'radial-gradient(ellipse at 50% 0%, rgba(245,166,35,0.22) 0%, transparent 70%)', padding: '48px 40px 32px', textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 56, height: 56, borderRadius: 28, background: 'rgba(245,166,35,0.15)', border: '1px solid rgba(245,166,35,0.3)', marginBottom: 20 }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path d="M12 2L9 9H2l6 4.5-2.3 7L12 16l6.3 4.5L16 13.5 22 9h-7L12 2z" fill="rgba(245,166,35,0.9)" stroke="rgba(245,166,35,0.9)" strokeWidth="0.5" strokeLinejoin="round"/>
                  </svg>
                </div>
                <h1 className="font-heading text-[2.2rem] text-[#f0ece4] tracking-[-0.03em] leading-none">welcome to verova</h1>
                <p className="font-body text-white/40 text-sm mt-3 leading-relaxed">your AI writing partner that learns your voice</p>
              </div>
              {/* Features list */}
              <div style={{ padding: '28px 40px' }}>
                {[
                  { icon: '💬', label: 'just talk — no prompts or templates' },
                  { icon: '✍️', label: 'documents that actually sound like you, not AI' },
                  { icon: '🎤', label: 'voice conversation or typed — your choice' },
                  { icon: '📎', label: 'attach images, PDFs, and files for context' },
                ].map((f, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: i < 3 ? 16 : 0 }}>
                    <span style={{ fontSize: 18 }}>{f.icon}</span>
                    <span className="font-body text-white/60 text-[14px]">{f.label}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Ready / last step */}
          {current.isReady && (
            <div style={{ padding: '48px 40px', textAlign: 'center', background: 'radial-gradient(ellipse at 50% 100%, rgba(245,166,35,0.12) 0%, transparent 65%)' }}>
              <div className="font-heading text-[2rem] text-[#f0ece4] tracking-[-0.02em] mb-3">you're all set ✦</div>
              <p className="font-body text-white/40 text-sm leading-relaxed mb-8">
                create your first project and just start talking.<br/>verova will take it from there.
              </p>
              <button
                onClick={dismiss}
                className="px-10 py-3.5 rounded-full bg-amber-400 text-[#0a0a0f] font-body font-medium hover:bg-amber-300 transition-all shadow-[0_0_24px_rgba(245,166,35,0.3)]"
              >
                create my first project →
              </button>
              <p className="text-white/20 text-[11px] font-body mt-5">press Esc to close · → to advance</p>
            </div>
          )}

          {/* Regular content step */}
          {!current.isHero && !current.isReady && (
            <div style={{ padding: '36px 40px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                <div style={{ width: 40, height: 40, borderRadius: 20, background: 'rgba(245,166,35,0.12)', border: '1px solid rgba(245,166,35,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(245,166,35,0.8)', flexShrink: 0 }}>
                  {current.icon}
                </div>
                <h2 className="font-heading text-[1.55rem] text-[#f0ece4] tracking-[-0.02em] leading-snug">{current.title}</h2>
              </div>
              <p className="font-body text-white/55 text-[15px] leading-[1.7]">{current.description}</p>
            </div>
          )}

          {/* Footer nav — hidden on isReady */}
          {!current.isReady && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 40px 28px' }}>
              {/* Progress dots */}
              <div style={{ display: 'flex', gap: 6 }}>
                {steps.filter(s => !s.isReady).map((_, i) => (
                  <div key={i} style={{ borderRadius: 4, transition: 'all 0.2s', width: i === step ? 20 : 6, height: 6, background: i === step ? 'rgba(245,166,35,1)' : i < step ? 'rgba(245,166,35,0.3)' : 'rgba(255,255,255,0.12)' }} />
                ))}
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <button onClick={dismiss} className="text-white/25 text-sm font-body hover:text-white/50 transition-colors">skip</button>
                <button onClick={next} className="px-6 py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium hover:bg-amber-300 transition-all">
                  {isLast ? "let's go →" : 'next →'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
