import { STORAGE } from '../constants/storage';
import { useState, useEffect, useCallback } from 'react';

const steps = [
  {
    title: 'welcome to verova',
    description: null,
    target: null,
    isHero: true,
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <path d="M3 3h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6l-3 3V4a1 1 0 0 1 1-1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'start a new project',
    description: 'each project is one document — one essay, resume, cover letter. tap here to create your first one and just start talking.',
    target: 'tour-home-create',
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <path d="M3 3h4v12H3zM11 3h4v12h-4z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
        <path d="M7 9h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
      </svg>
    ),
    title: 'filter by type or status',
    description: 'the sidebar lets you filter projects by what you\'re writing — essay, resume, bio, and more. click any type to narrow your view.',
    target: 'tour-home-sidebar',
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.3"/>
        <path d="M11 11L15.5 15.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
      </svg>
    ),
    title: 'search & filter projects',
    description: 'search by title or content, or filter by type using the pills. find any project instantly as your workspace grows.',
    target: 'tour-home-search',
  },
  {
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <circle cx="9" cy="6" r="3" stroke="currentColor" strokeWidth="1.3"/>
        <path d="M2 15c0-3.3 3.1-6 7-6s7 2.7 7 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
      </svg>
    ),
    title: 'your voice profile',
    description: 'verova learns how you write — sentence rhythm, the words you actually use, your tone, your stories. the profile button shows exactly what it knows. the more you talk, the more it writes like you, not like AI.',
    target: 'tour-home-profile',
  },
  {
    title: "you're all set ✦",
    description: null,
    target: null,
    isReady: true,
  },
];

const PAD = 12;
const CARD_W = 440;

export default function OnboardingTour({ onComplete }) {
  const [step, setStep] = useState(0);
  const [fadeIn, setFadeIn] = useState(true);
  const [targetRect, setTargetRect] = useState(null);
  const isLight = document.documentElement.classList.contains('light');

  const current = steps[step];
  const isLast = step === steps.length - 1;

  useEffect(() => {
    if (!current.target) { setTargetRect(null); return; }
    const update = () => {
      const el = document.getElementById(current.target);
      setTargetRect(el ? el.getBoundingClientRect() : null);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [step, current.target]);

  const dismiss = useCallback(() => {
    localStorage.setItem(STORAGE.TOUR_HOME_DONE, 'true');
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

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') dismiss();
      if (e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, dismiss]);

  const isMobileScreen = window.innerWidth < 768;

  let cardStyle;
  if (targetRect) {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const gap = 16;
    const cardH = 200;
    let top = targetRect.bottom + PAD + gap;
    if (top + cardH > vh) top = Math.max(16, targetRect.top - PAD - gap - cardH);
    const cardW = Math.min(CARD_W, vw - 32);
    const left = Math.max(16, Math.min(targetRect.left + targetRect.width / 2 - cardW / 2, vw - cardW - 16));
    cardStyle = { position: 'fixed', top, left, width: cardW };
  } else if (isMobileScreen) {
    cardStyle = {
      position: 'fixed',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: 'calc(100vw - 32px)',
    };
  } else {
    cardStyle = {
      position: 'fixed', top: '50%', left: '50%',
      transform: 'translate(-50%, -50%)',
      width: `min(${CARD_W}px, calc(100vw - 32px))`,
    };
  }

  return (
    <div className="fixed inset-0 z-[9998]">
      <div
        className={`absolute inset-0 ${!targetRect ? 'backdrop-blur-sm' : ''}`}
        style={!targetRect ? { background: isLight ? 'rgba(245,241,234,0.75)' : 'rgba(0,0,0,0.65)' } : {}}
        onClick={dismiss}
      />

      {/* Spotlight */}
      {targetRect && (
        <div
          className="pointer-events-none absolute"
          style={{
            left: targetRect.left - PAD,
            top: targetRect.top - PAD,
            width: targetRect.width + PAD * 2,
            height: targetRect.height + PAD * 2,
            borderRadius: 14,
            transition: 'all 0.28s cubic-bezier(0.16,1,0.3,1)',
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.7), 0 0 0 2px rgba(245,166,35,0.75), 0 0 40px rgba(245,166,35,0.4)',
          }}
        />
      )}

      {/* Card */}
      <div
        className={`z-[9999] transition-opacity duration-150 ${fadeIn ? 'opacity-100' : 'opacity-0'}`}
        style={cardStyle}
        onClick={e => e.stopPropagation()}
      >
        <div
          className="rounded-[20px] overflow-hidden animate-tour-card"
          style={{
            background: isLight ? '#ffffff' : '#0e0e1a',
            border: isLight ? '1px solid rgba(0,0,0,0.08)' : '1px solid rgba(255,255,255,0.09)',
            boxShadow: isLight ? '0 24px 70px rgba(0,0,0,0.12)' : '0 24px 70px rgba(0,0,0,0.85)',
          }}
        >
          {/* Hero welcome */}
          {current.isHero && (
            <>
              <div style={{ background: 'radial-gradient(ellipse at 50% 0%, rgba(245,166,35,0.15) 0%, transparent 65%)', padding: isMobileScreen ? '28px 28px 20px' : '40px 36px 24px', textAlign: 'center', borderBottom: isLight ? '1px solid rgba(0,0,0,0.06)' : '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ display: 'inline-flex', width: 48, height: 48, borderRadius: 24, background: 'rgba(245,166,35,0.12)', border: '1px solid rgba(245,166,35,0.3)', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                    <path d="M10 1.5L12.5 7.5L19 8.5l-4.5 4.4 1.1 6.1L10 16l-5.6 3 1.1-6.1L1 8.5l6.5-1L10 1.5z" fill="rgba(245,166,35,0.9)" strokeWidth="0.5" stroke="rgba(245,166,35,0.9)" strokeLinejoin="round"/>
                  </svg>
                </div>
                <h1 className="font-heading text-[1.9rem] tracking-[-0.03em] leading-none" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>welcome to verova</h1>
                <p className="font-body text-[13px] mt-2" style={{ color: isLight ? 'rgba(28,23,20,0.5)' : 'rgba(255,255,255,0.35)' }}>your AI writing partner that learns your voice</p>
              </div>
              <div style={{ padding: isMobileScreen ? '18px 28px 4px' : '22px 36px 4px' }}>
                {[
                  { e: '💬', t: 'just talk — no prompts or templates' },
                  { e: '✍️', t: 'documents that sound like you, not AI' },
                  { e: '🎤', t: 'type or go fully voice — your choice' },
                  { e: '📎', t: 'attach images, PDFs, and files' },
                ].map((f, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: i < 3 ? 13 : 0 }}>
                    <span style={{ fontSize: 16 }}>{f.e}</span>
                    <span className="font-body text-[13.5px]" style={{ color: isLight ? 'rgba(28,23,20,0.6)' : 'rgba(255,255,255,0.55)' }}>{f.t}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Ready slide */}
          {current.isReady && (
            <div style={{ padding: isMobileScreen ? '28px 28px' : '40px 36px', textAlign: 'center', background: 'radial-gradient(ellipse at 50% 100%, rgba(245,166,35,0.08) 0%, transparent 65%)' }}>
              <div className="font-heading text-[1.8rem] tracking-[-0.02em] mb-2" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>you're all set ✦</div>
              <p className="font-body text-[13px] leading-relaxed mb-7" style={{ color: isLight ? 'rgba(28,23,20,0.5)' : 'rgba(255,255,255,0.35)' }}>create your first project and just start talking. verova will take it from there.</p>
              <button onClick={dismiss} className="px-8 py-3 rounded-full bg-amber-400 font-body font-medium text-sm hover:bg-amber-300 transition-all shadow-[0_0_24px_rgba(245,166,35,0.25)]" style={{ color: '#0a0a0f' }}>
                create my first project →
              </button>
            </div>
          )}

          {/* Regular step */}
          {!current.isHero && !current.isReady && (
            <div style={{ padding: isMobileScreen ? '20px 24px 4px' : '24px 32px 4px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(245,166,35,0.1)', border: '1px solid rgba(245,166,35,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(245,166,35,0.85)', flexShrink: 0, marginTop: 2 }}>
                  {current.icon}
                </div>
                <div>
                  <h2 className="font-heading text-[1.25rem] tracking-[-0.02em] leading-snug mb-2" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>{current.title}</h2>
                  <p className="font-body text-[13.5px] leading-[1.65]" style={{ color: isLight ? 'rgba(28,23,20,0.55)' : 'rgba(255,255,255,0.50)' }}>{current.description}</p>
                </div>
              </div>
            </div>
          )}

          {/* Footer */}
          {!current.isReady && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: isMobileScreen ? '16px 24px 20px' : '18px 32px 24px' }}>
              <div style={{ display: 'flex', gap: 5 }}>
                {steps.map((_, i) => (
                  <div key={i} style={{ borderRadius: 3, transition: 'all 0.2s', width: i === step ? 16 : 5, height: 5, background: i === step ? 'rgba(245,166,35,1)' : i < step ? 'rgba(245,166,35,0.3)' : isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)' }} />
                ))}
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button onClick={dismiss} className="text-[13px] font-body transition-colors" style={{ background: 'none', border: 'none', cursor: 'pointer', color: isLight ? 'rgba(28,23,20,0.3)' : 'rgba(255,255,255,0.25)' }}>skip</button>
                <button onClick={next} className="px-5 py-2 rounded-full bg-amber-400 text-[13px] font-body font-medium hover:bg-amber-300 transition-all" style={{ color: '#0a0a0f' }}>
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
