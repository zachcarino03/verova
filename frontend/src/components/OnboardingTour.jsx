import { useState, useEffect, useCallback } from 'react';

const steps = [
  {
    title: "hey, welcome to verova 👋",
    description: "before you start — here's how this works. takes 30 seconds.",
    target: null,
  },
  {
    title: "create a project",
    description: "tap the + button to start a new project — one for each thing you want to write.",
    target: "tour-new-project",
  },
  {
    title: "just talk",
    description: "chat with verova like a friend. type or use your voice — no prompts needed.",
    target: "tour-chat",
  },
  {
    title: "use your mic",
    description: "tap the mic and speak naturally. verova listens and learns who you are.",
    target: "tour-mic",
  },
  {
    title: "watch it write",
    description: "your document appears here live as you talk. it sounds like you, not AI.",
    target: "tour-document",
  },
  {
    title: "you're ready 🚀",
    description: "that's it. just start talking. verova will take it from here.",
    target: null,
  },
];

const PAD = 10;
const CARD_W = 420;

export default function OnboardingTour({ onComplete }) {
  const [step, setStep] = useState(0);
  const [fadeIn, setFadeIn] = useState(true);
  const [targetRect, setTargetRect] = useState(null);

  const current = steps[step];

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

  const isLast = step === steps.length - 1;

  // Position tooltip relative to target, or centered if no target
  let cardStyle;
  if (targetRect) {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const gap = 16;
    let top = targetRect.bottom + PAD + gap;
    if (top + 270 > vh) top = Math.max(16, targetRect.top - PAD - gap - 270);
    const left = Math.max(16, Math.min(targetRect.left + targetRect.width / 2 - CARD_W / 2, vw - CARD_W - 16));
    cardStyle = { position: 'fixed', top, left, width: CARD_W };
  } else {
    cardStyle = { position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: CARD_W };
  }

  return (
    <div className="fixed inset-0 z-[9998]">
      {/* Full overlay — only add bg when no spotlight */}
      <div
        className={`absolute inset-0 ${!targetRect ? 'bg-black/60 backdrop-blur-sm' : ''}`}
        onClick={dismiss}
      />

      {/* Spotlight — huge box-shadow dims everything outside the target */}
      {targetRect && (
        <div
          className="pointer-events-none absolute"
          style={{
            left: targetRect.left - PAD,
            top: targetRect.top - PAD,
            width: targetRect.width + PAD * 2,
            height: targetRect.height + PAD * 2,
            borderRadius: 12,
            transition: 'left 0.25s cubic-bezier(0.16,1,0.3,1), top 0.25s cubic-bezier(0.16,1,0.3,1), width 0.25s cubic-bezier(0.16,1,0.3,1), height 0.25s cubic-bezier(0.16,1,0.3,1)',
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.65), 0 0 0 2px rgba(245,166,35,0.7), 0 0 32px rgba(245,166,35,0.45)',
          }}
        />
      )}

      {/* Tooltip card */}
      <div
        className={`z-[9999] transition-opacity duration-150 ${fadeIn ? 'opacity-100' : 'opacity-0'}`}
        style={cardStyle}
        onClick={e => e.stopPropagation()}
      >
        <div className="bg-[#141420] border border-amber-400/30 rounded-2xl p-7 shadow-[0_20px_60px_rgba(0,0,0,0.8)] animate-tour-card">
          <h2 className="font-heading text-2xl text-[#f0ece4]">{current.title}</h2>
          <p className="text-white/60 text-[15px] font-body mt-3 leading-relaxed">{current.description}</p>

          {/* Progress dots */}
          <div className="flex items-center gap-2 mt-6">
            {steps.map((_, i) => (
              <div
                key={i}
                className={`rounded-full transition-all duration-200 ${
                  i === step ? 'w-5 h-1.5 bg-amber-400' : 'w-1.5 h-1.5 bg-white/15'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center justify-between mt-6">
            <button
              onClick={dismiss}
              className="text-white/30 text-sm font-body hover:text-white/55 transition-colors"
            >
              skip
            </button>
            <button
              onClick={next}
              className="px-6 py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium hover:bg-amber-300 transition-all"
            >
              {isLast ? "let's go" : 'next →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
