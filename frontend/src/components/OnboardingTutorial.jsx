import { useState, useEffect } from 'react';
import { useAppStore } from '../store';
import TypingIndicator from './TypingIndicator';

const PAD = 12;
const CARD_W = 380;

// Order used for the progress dots (summary has its own layout, no dots).
const STEP_ORDER = ['home-create', 'modal-setup', 'project-chat', 'project-doc', 'project-voice', 'project-profile'];

const STEPS = {
  'home-create': {
    target: 'tour-home-create',
    advance: { clickIds: ['tour-home-create', 'tour-new-project'] },
    next: 'modal-setup',
    message: "okay — your turn. tap **+ new project** and let's make something.",
  },
  'modal-setup': {
    target: 'tour-modal-start',
    advance: { clickIds: ['tour-modal-start'] },
    next: 'project-chat',
    message: "give it a name if you want, pick what you're writing, then hit **start writing**.",
  },
  'project-chat': {
    target: 'tour-chat',
    next: 'project-doc',
    message: "this is us. tell me what you're working on — i'll ask what i need as we go.",
  },
  'project-doc': {
    target: 'tour-document',
    next: 'project-voice',
    message: "your document builds right here, live, the moment i've got enough to start.",
  },
  'project-voice': {
    target: 'tour-mic',
    next: 'project-profile',
    message: "or skip typing entirely — tap **voice conversation** and just talk it out.",
  },
  'project-profile': {
    target: 'tour-profile',
    next: 'summary',
    message: "and this — your voice profile. everything i'm learning about how you write, carried into every project.",
  },
};

// Renders **bold** segments in amber, everything else as plain text.
function renderRich(text) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={i} style={{ color: 'rgba(245,166,35,0.95)', fontWeight: 600 }}>{part.slice(2, -2)}</strong>
      : <span key={i}>{part}</span>
  );
}

function VerovaAvatar() {
  return (
    <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0" style={{ background: 'rgba(245,166,35,0.12)', border: '1px solid rgba(245,166,35,0.25)' }}>
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <circle cx="6" cy="4" r="2.5" stroke="rgba(245,166,35,0.9)" strokeWidth="1.2"/>
        <path d="M1 10.5c0-2.2 2.2-4 5-4s5 1.8 5 4" stroke="rgba(245,166,35,0.9)" strokeWidth="1.2" strokeLinecap="round"/>
      </svg>
    </div>
  );
}

export default function OnboardingTutorial({ step }) {
  const { setTutorialStep, finishTutorial } = useAppStore();
  const [targetRect, setTargetRect] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const isLight = document.documentElement.classList.contains('light');

  const isSummary = step === 'summary';
  const config = STEPS[step];

  // Verova "types" for a beat before her message reveals.
  useEffect(() => {
    setRevealed(false);
    const t = setTimeout(() => setRevealed(true), 650);
    return () => clearTimeout(t);
  }, [step]);

  // Track the spotlighted element's position (re-checked while modals/panels animate in).
  useEffect(() => {
    if (isSummary || !config?.target) { setTargetRect(null); return; }
    const update = () => {
      const el = document.getElementById(config.target);
      setTargetRect(el ? el.getBoundingClientRect() : null);
    };
    update();
    const interval = setInterval(update, 250);
    window.addEventListener('resize', update);
    return () => { clearInterval(interval); window.removeEventListener('resize', update); };
  }, [step, isSummary, config]);

  // Action-gated advancement: let the real click/Enter through, then move on.
  useEffect(() => {
    if (isSummary || !config?.advance) return;
    const { clickIds = [], enterOnTextarea } = config.advance;
    const advance = () => setTimeout(() => setTutorialStep(config.next), 300);
    const onClick = (e) => {
      for (const id of clickIds) {
        const el = document.getElementById(id);
        if (el && (el === e.target || el.contains(e.target))) { advance(); return; }
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && e.target?.tagName === 'TEXTAREA' && e.target.value?.trim()) advance();
    };
    document.addEventListener('click', onClick, true);
    if (enterOnTextarea) document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      if (enterOnTextarea) document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [step, isSummary, config, setTutorialStep]);

  let cardStyle;
  if (targetRect) {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const gap = 16;
    const cardH = 250;
    let top = targetRect.bottom + PAD + gap;
    if (top + cardH > vh) top = Math.max(16, targetRect.top - PAD - gap - cardH);
    const cardW = Math.min(CARD_W, vw - 32);
    const left = Math.max(16, Math.min(targetRect.left + targetRect.width / 2 - cardW / 2, vw - cardW - 16));
    cardStyle = { position: 'fixed', top, left, width: cardW };
  } else {
    cardStyle = {
      position: 'fixed', top: '50%', left: '50%',
      transform: 'translate(-50%, -50%)',
      width: `min(${CARD_W}px, calc(100vw - 32px))`,
    };
  }

  if (!isSummary && !config) return null;

  const containerStyle = {
    background: isLight ? '#ffffff' : '#0e0e1a',
    border: isLight ? '1px solid rgba(0,0,0,0.08)' : '1px solid rgba(255,255,255,0.09)',
    boxShadow: isLight ? '0 24px 70px rgba(0,0,0,0.12)' : '0 24px 70px rgba(0,0,0,0.85)',
  };
  const headerBorder = isLight ? '1px solid rgba(0,0,0,0.06)' : '1px solid rgba(255,255,255,0.06)';
  const inkColor = isLight ? '#1c1714' : '#f0ece4';
  const dimColor = isLight ? 'rgba(28,23,20,0.5)' : 'rgba(255,255,255,0.35)';
  const skipColor = isLight ? 'rgba(28,23,20,0.3)' : 'rgba(255,255,255,0.25)';
  const stepIndex = STEP_ORDER.indexOf(step);

  // Action-gated steps (home-create, modal-setup) need the real element underneath
  // tappable, so the wrapper stays click-through. Everything else is a "next →"
  // tour step — block interaction with the page until the user clicks through.
  const blocking = !config?.advance;

  return (
    <div className={`fixed inset-0 z-[9999] ${blocking ? 'pointer-events-auto' : 'pointer-events-none'}`}>
      {/* Spotlight cutout around the highlighted element — purely visual (box-shadow). */}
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

      {/* Full backdrop for the summary card / no-target fallback */}
      {!targetRect && (
        <div
          className="absolute inset-0 backdrop-blur-sm pointer-events-auto"
          style={{ background: isLight ? 'rgba(245,241,234,0.75)' : 'rgba(0,0,0,0.65)' }}
        />
      )}

      {/* Verova's card */}
      <div className="animate-fade-in pointer-events-auto" style={cardStyle} onClick={e => e.stopPropagation()}>
        <div className="rounded-[20px] overflow-hidden animate-tour-card" style={containerStyle}>
          {/* Header */}
          <div className="flex items-center gap-2.5 px-4 py-3" style={{ borderBottom: headerBorder }}>
            <VerovaAvatar />
            <span className="font-heading text-sm" style={{ color: inkColor }}>verova</span>
            <button onClick={finishTutorial} className="ml-auto text-[12px] font-body transition-colors" style={{ background: 'none', border: 'none', cursor: 'pointer', color: skipColor }}>
              skip
            </button>
          </div>

          {isSummary ? (
            <SummaryBody isLight={isLight} inkColor={inkColor} dimColor={dimColor} onContinue={finishTutorial} />
          ) : (
            <>
              {/* Verova "talks" — typing dots, then her message */}
              <div className="px-4 py-3.5">
                {revealed ? (
                  <div
                    className="max-w-[92%] px-4 py-2.5 rounded-2xl font-body text-sm leading-relaxed animate-fade-in"
                    style={{
                      background: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)',
                      color: isLight ? 'rgba(28,23,20,0.8)' : 'rgba(255,255,255,0.75)',
                      borderBottomLeftRadius: 6,
                    }}
                  >
                    {renderRich(config.message)}
                  </div>
                ) : (
                  <TypingIndicator />
                )}
              </div>

              {/* Footer: progress + next/hint */}
              <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: headerBorder }}>
                <div style={{ display: 'flex', gap: 5 }}>
                  {STEP_ORDER.map((_, i) => (
                    <div key={i} style={{ borderRadius: 3, transition: 'all 0.2s', width: i === stepIndex ? 16 : 5, height: 5, background: i === stepIndex ? 'rgba(245,166,35,1)' : i < stepIndex ? 'rgba(245,166,35,0.3)' : isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)' }} />
                  ))}
                </div>
                {revealed && (
                  config.advance && targetRect ? (
                    <span className="text-[12px] font-body" style={{ color: 'rgba(245,166,35,0.85)' }}>go ahead ✦</span>
                  ) : (
                    <button onClick={() => setTutorialStep(config.next)} className="px-4 py-1.5 rounded-full bg-amber-400 text-[12px] font-body font-medium hover:bg-amber-300 transition-all" style={{ color: '#0a0a0f' }}>
                      next →
                    </button>
                  )
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SummaryBody({ isLight, inkColor, dimColor, onContinue }) {
  const items = [
    'created your first project',
    'started talking to verova',
    'know where your document & voice profile live',
  ];
  return (
    <div style={{ padding: '24px 24px 28px', background: 'radial-gradient(ellipse at 50% 100%, rgba(245,166,35,0.08) 0%, transparent 65%)' }}>
      <div className="font-heading text-[1.6rem] tracking-[-0.02em] mb-1" style={{ color: inkColor }}>you're set ✦</div>
      <p className="font-body text-[13px] mb-4" style={{ color: dimColor }}>here's what we just did together</p>
      <ul className="space-y-2.5 mb-5">
        {items.map(item => (
          <li key={item} className="flex items-center gap-2.5 text-sm font-body" style={{ color: isLight ? 'rgba(28,23,20,0.65)' : 'rgba(255,255,255,0.6)' }}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="shrink-0"><path d="M2 6l3 3 5-5" stroke="#f5a623" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
            {item}
          </li>
        ))}
      </ul>
      <p className="font-body text-[13px] leading-relaxed mb-5" style={{ color: dimColor }}>from here? just keep talking — i'll handle the rest.</p>
      <button onClick={onContinue} className="w-full py-3 rounded-full bg-amber-400 font-body font-medium text-sm hover:bg-amber-300 transition-all" style={{ color: '#0a0a0f', boxShadow: '0 0 24px rgba(245,166,35,0.25)' }}>
        continue →
      </button>
    </div>
  );
}
