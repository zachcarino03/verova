import { useState, useEffect, useCallback } from 'react';
import { STORAGE } from '../constants/storage';

// ── Icons ──────────────────────────────────────────────────────
const Icon = {
  chat: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M3 3h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6l-3 3V4a1 1 0 0 1 1-1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/></svg>,
  picker: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="2" y="4" width="14" height="3" rx="1.5" stroke="currentColor" strokeWidth="1.3"/><rect x="2" y="9" width="14" height="3" rx="1.5" stroke="currentColor" strokeWidth="1.3"/><rect x="2" y="14" width="8" height="3" rx="1.5" stroke="currentColor" strokeWidth="1.3"/></svg>,
  attach: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M15.5 9L9 15.5a4.5 4.5 0 0 1-6.36-6.36L9 2.64a2.5 2.5 0 0 1 3.54 3.54L6.18 12.5a.5.5 0 0 1-.71-.71L11 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  voice: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="6" y="1" width="6" height="9" rx="3" stroke="currentColor" strokeWidth="1.3"/><path d="M2.5 9A6.5 6.5 0 0 0 9 15.5 6.5 6.5 0 0 0 15.5 9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M9 15.5V17.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  speed: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.3"/><path d="M9 5v4l2.5 2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  profile: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="6" r="3.5" stroke="currentColor" strokeWidth="1.3"/><path d="M2 15.5c0-3.5 3.1-6 7-6s7 2.5 7 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  doctype: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M4 2h7l4 4v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M11 2v4h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  document: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M4 2h7l4 4v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M6 9h6M6 12h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  refine: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M3 15l4-1.5L14.5 6l-2.5-2.5L4.5 11 3 15z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M12 3.5l2.5 2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  export: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M9 2v9M5.5 7.5L9 11l3.5-3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/><path d="M3 13v1a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  history: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M1.5 9A7.5 7.5 0 0 1 9 1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M1.5 5v4h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="9" cy="9" r="7.5" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 3"/><path d="M9 5.5v4l2.5 2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  regen: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M15.5 9A6.5 6.5 0 0 1 9 15.5 6.5 6.5 0 0 1 2.5 9 6.5 6.5 0 0 1 9 2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M13 2.5v4h-4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  share: <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="14" cy="4" r="2" stroke="currentColor" strokeWidth="1.3"/><circle cx="4" cy="9" r="2" stroke="currentColor" strokeWidth="1.3"/><circle cx="14" cy="14" r="2" stroke="currentColor" strokeWidth="1.3"/><path d="M6 8l6-3M6 10l6 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
};

// ── Phase 1: entry — shown on first project open ───────────────
const entrySteps = [
  {
    icon: null,
    title: 'your writing workspace',
    description: 'chat with verova on the left — your document builds live on the right. on mobile, swipe left to see the document. this tour covers everything.',
    target: null,
    isIntro: true,
  },
  {
    icon: Icon.chat,
    title: 'just talk — no prompts needed',
    description: 'chat like you\'re talking to a person. verova asks smart follow-up questions to understand your story, voice, and what you want to say.',
    target: 'tour-chat',
  },
  {
    icon: Icon.picker,
    title: 'answer verova\'s questions',
    description: 'when verova gives you numbered options, a card picker pops up. tap an option or press 1–9 to reply instantly — or type your own answer.',
    target: 'tour-chat',
    badge: 'new',
  },
  {
    icon: Icon.attach,
    title: 'attach files & drag-and-drop',
    description: 'drag an image, PDF, or text file anywhere into the chat, or click 📎. verova reads it and works it into your document — great for drafts or resumes.',
    target: 'tour-attach',
    badge: 'new',
  },
  {
    icon: Icon.voice,
    title: 'go fully hands-free',
    description: '"voice conversation" opens a live back-and-forth — verova speaks, you respond out loud. your document writes itself while you talk.',
    target: 'tour-mic',
  },
  {
    icon: Icon.speed,
    title: 'playback speed & mute',
    description: 'control how fast verova reads back your document. 0.75× slows it down, 1.25× speeds it up. mute turns off voice entirely while keeping text.',
    target: 'tour-voice-speed',
  },
  {
    icon: Icon.doctype,
    title: 'what are you writing?',
    description: 'pick your document type — essay, cover letter, bio, resume, email response, rewrite, or custom. you can switch any time before generating.',
    target: 'tour-doc-types',
  },
  {
    icon: Icon.profile,
    title: 'your voice profile',
    description: 'every conversation teaches verova how you write — sentence rhythm, your actual phrases, tone, experiences. tap the profile button any time to see what it\'s learned. it carries over to every new project.',
    target: 'tour-profile',
  },
  {
    icon: Icon.document,
    title: 'your document builds here',
    description: 'once verova has enough context, it\'ll ask if you\'re ready to write — or you can trigger it yourself. your document streams live, right here.',
    target: 'tour-document',
  },
];

// ── Phase 2: document — shown once the first document generates ─
const documentSteps = [
  {
    icon: null,
    title: 'your document is ready ✨',
    description: 'written from your conversation — not a template. it should sound like you. here\'s everything you can do with it.',
    target: null,
    isIntro: true,
  },
  {
    icon: Icon.refine,
    title: 'refine in plain english',
    description: 'type an instruction like "make it less formal", "cut it by half", or "stronger opening" — verova rewrites the relevant part instantly.',
    target: 'tour-refine',
  },
  {
    icon: Icon.export,
    title: 'export anywhere',
    description: 'download as .docx (Word-ready), .pdf, or plain .txt. copy to clipboard in one click. share a public link others can view without an account.',
    target: 'tour-export',
  },
  {
    icon: Icon.history,
    title: 'version history',
    description: 'every generation and refinement is auto-saved as a version. browse, preview, and restore any previous version without losing your current one.',
    target: 'tour-history',
  },
  {
    icon: Icon.regen,
    title: 'regenerate from scratch',
    description: 'not happy with the direction? regenerate rewrites the whole document fresh from your conversation — keeping your voice, ditching the old draft.',
    target: 'tour-regenerate',
  },
  {
    icon: Icon.attach,
    title: 'attach context to the chat',
    description: 'while editing you can still attach files to the chat — drop in a reference, an old draft, or a job description and ask verova to incorporate it.',
    target: 'tour-attach',
  },
];

const STORAGE_KEYS = {
  entry: STORAGE.TOUR_PROJECT_DONE,
  document: STORAGE.TOUR_DOC_DONE,
};

const PAD = 12;
const CARD_W = 440;

export default function ProjectTour({ phase, onComplete, onStep }) {
  const steps = phase === 'document' ? documentSteps : entrySteps;
  const isMobileScreen = window.innerWidth < 768;
  const isLight = document.documentElement.classList.contains('light');
  const [step, setStep] = useState(0);
  const [fadeIn, setFadeIn] = useState(true);
  const [targetRect, setTargetRect] = useState(null);

  const current = steps[step];
  const isLast = step === steps.length - 1;

  useEffect(() => {
    onStep?.(step);
    // Don't spotlight on mobile — target may be in the hidden panel
    if (!current.target || isMobileScreen) { setTargetRect(null); return; }
    const update = () => {
      const el = document.getElementById(current.target);
      setTargetRect(el ? el.getBoundingClientRect() : null);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [step, current.target, isMobileScreen, onStep]);

  const dismiss = useCallback(() => {
    localStorage.setItem(STORAGE_KEYS[phase], 'true');
    onComplete?.();
  }, [phase, onComplete]);

  const next = useCallback(() => {
    if (step < steps.length - 1) {
      setFadeIn(false);
      setTimeout(() => { setStep(s => s + 1); setFadeIn(true); }, 150);
    } else {
      dismiss();
    }
  }, [step, steps.length, dismiss]);

  // Keyboard nav
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') dismiss();
      if (e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, dismiss]);

  // Card position
  let cardStyle;
  if (targetRect && !isMobileScreen) {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const gap = 16;
    const cardH = 240;
    let top = targetRect.bottom + PAD + gap;
    if (top + cardH > vh) top = Math.max(16, targetRect.top - PAD - gap - cardH);
    const cardW = Math.min(CARD_W, vw - 32);
    const left = Math.max(16, Math.min(targetRect.left + targetRect.width / 2 - cardW / 2, vw - cardW - 16));
    cardStyle = { position: 'fixed', top, left, width: cardW };
  } else if (isMobileScreen) {
    cardStyle = {
      position: 'fixed',
      top: '50%', left: '50%',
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
      {/* Overlay */}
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
          {/* Intro/phase title card */}
          {current.isIntro && (
            <div style={{ background: 'radial-gradient(ellipse at 50% 0%, rgba(245,166,35,0.15) 0%, transparent 65%)', padding: isMobileScreen ? '20px 22px 16px' : '32px 32px 24px', borderBottom: isLight ? '1px solid rgba(0,0,0,0.06)' : '1px solid rgba(255,255,255,0.06)', textAlign: 'center' }}>
              <div style={{ display: 'inline-block', padding: '4px 12px', borderRadius: 20, background: 'rgba(245,166,35,0.12)', border: '1px solid rgba(245,166,35,0.25)', color: 'rgba(245,166,35,0.9)', fontSize: 11, fontFamily: 'inherit', marginBottom: 16, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {phase === 'document' ? 'document tools' : 'getting started'}
              </div>
              <h2 className="font-heading text-[1.7rem] tracking-[-0.025em] leading-snug mb-3" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>{current.title}</h2>
              <p className="font-body text-[14px] leading-relaxed" style={{ color: isLight ? 'rgba(28,23,20,0.5)' : 'rgba(255,255,255,0.50)' }}>{current.description}</p>
            </div>
          )}

          {/* Regular step */}
          {!current.isIntro && (
            <div style={{ padding: isMobileScreen ? '16px 20px 0' : '28px 32px 0' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, marginBottom: 14 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(245,166,35,0.1)', border: '1px solid rgba(245,166,35,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(245,166,35,0.8)', flexShrink: 0, marginTop: 2 }}>
                  {current.icon}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <h2 className="font-heading text-[1.3rem] tracking-[-0.02em] leading-snug" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>{current.title}</h2>
                    {current.badge && (
                      <span style={{ fontSize: 9, fontFamily: 'inherit', fontWeight: 600, color: '#0a0a0f', background: 'rgba(245,166,35,0.9)', borderRadius: 4, padding: '2px 6px', letterSpacing: '0.05em', textTransform: 'uppercase', flexShrink: 0 }}>
                        {current.badge}
                      </span>
                    )}
                  </div>
                  <p className="font-body text-[14px] leading-[1.7]" style={{ color: isLight ? 'rgba(28,23,20,0.55)' : 'rgba(255,255,255,0.55)' }}>{current.description}</p>
                </div>
              </div>
            </div>
          )}

          {/* Footer */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: isMobileScreen ? '14px 20px 18px' : '20px 32px 24px' }}>
            {/* Step counter + dots */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 10, color: isLight ? 'rgba(28,23,20,0.25)' : 'rgba(255,255,255,0.2)', fontFamily: 'inherit', letterSpacing: '0.06em' }}>
                {step + 1} / {steps.length}
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                {steps.map((_, i) => (
                  <div key={i} style={{ borderRadius: 3, transition: 'all 0.2s', width: i === step ? 16 : 5, height: 5, background: i === step ? 'rgba(245,166,35,1)' : i < step ? 'rgba(245,166,35,0.3)' : isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)' }} />
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button
                onClick={dismiss}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: isLight ? 'rgba(28,23,20,0.3)' : 'rgba(255,255,255,0.25)', fontSize: 13, fontFamily: 'inherit', padding: '0 4px' }}
              >
                skip all
              </button>
              <button
                onClick={next}
                style={{ padding: '9px 22px', borderRadius: 100, background: 'rgba(245,166,35,1)', color: '#0a0a0f', fontSize: 13, fontFamily: 'inherit', fontWeight: 600, border: 'none', cursor: 'pointer' }}
              >
                {isLast ? 'got it ✓' : 'next →'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
