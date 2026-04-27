import { useState, useEffect, useCallback } from 'react';

// ---------------------------------------------------------------------------
// Phase 1 — shown on first project entry
// ---------------------------------------------------------------------------
const entrySteps = [
  {
    title: "your workspace",
    description: "chat with verova on the left — your document builds live on the right. this tour covers every button.",
    target: null,
  },
  {
    title: "your conversation",
    description: "type here and just talk. no prompts needed — verova asks the right questions to understand your voice and story.",
    target: "tour-chat",
  },
  {
    title: "speak instead of type",
    description: "hit the mic and talk naturally. verova transcribes everything and picks up your style from how you speak.",
    target: "tour-mic",
  },
  {
    title: "voice speed & mute",
    description: "control how fast verova reads back your document. use 0.75× to slow down or 1.25× to speed up. mute shuts it off.",
    target: "tour-voice-speed",
  },
  {
    title: "your profile",
    description: "as you chat, verova builds a profile — your tone, values, experiences. tap here any time to see what it knows.",
    target: "tour-profile",
  },
  {
    title: "document type",
    description: "pick what you're writing — essay, cover letter, resume, bio, and more. you can switch before generating.",
    target: "tour-doc-types",
  },
  {
    title: "your document",
    description: "once you've talked enough, verova writes it right here — streaming live, in your voice, not AI voice.",
    target: "tour-document",
  },
];

// ---------------------------------------------------------------------------
// Phase 2 — shown once the first document generates
// ---------------------------------------------------------------------------
const documentSteps = [
  {
    title: "your document is ready ✨",
    description: "verova wrote this from your conversation. it should sound like you. here's how to work with it.",
    target: null,
  },
  {
    title: "refine it",
    description: "type an instruction — 'make it shorter', 'add more energy', 'less formal' — verova rewrites to match, instantly.",
    target: "tour-refine",
  },
  {
    title: "export your work",
    description: "download as .docx for Word, .pdf to send anywhere, or .txt for plain text. copy pastes it to your clipboard.",
    target: "tour-export",
  },
  {
    title: "version history",
    description: "every time verova generates or refines your document, it saves a version. browse, preview, and restore any of them here.",
    target: "tour-history",
  },
  {
    title: "attach files",
    description: "attach an image, PDF, or text file and verova will read it — great for uploading a draft, resume, or reference material.",
    target: "tour-attach",
  },
  {
    title: "regenerate",
    description: "want a completely fresh take? regenerate rewrites the whole document from scratch using your conversation.",
    target: "tour-regenerate",
  },
];

const STORAGE_KEYS = {
  entry: 'verova_project_tour_done',
  document: 'verova_doc_tour_done',
};

const PAD = 10;
const CARD_W = 420;

export default function ProjectTour({ phase, onComplete }) {
  const steps = phase === 'document' ? documentSteps : entrySteps;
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

  const isLast = step === steps.length - 1;

  let cardStyle;
  if (targetRect) {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const gap = 16;
    let top = targetRect.bottom + PAD + gap;
    if (top + 290 > vh) top = Math.max(16, targetRect.top - PAD - gap - 290);
    const left = Math.max(16, Math.min(targetRect.left + targetRect.width / 2 - CARD_W / 2, vw - CARD_W - 16));
    cardStyle = { position: 'fixed', top, left, width: CARD_W };
  } else {
    cardStyle = { position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: CARD_W };
  }

  return (
    <div className="fixed inset-0 z-[9998]">
      <div
        className={`absolute inset-0 ${!targetRect ? 'bg-black/60 backdrop-blur-sm' : ''}`}
        onClick={dismiss}
      />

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

      <div
        className={`z-[9999] transition-opacity duration-150 ${fadeIn ? 'opacity-100' : 'opacity-0'}`}
        style={cardStyle}
        onClick={e => e.stopPropagation()}
      >
        <div className="bg-[#141420] border border-amber-400/30 rounded-2xl p-7 shadow-[0_20px_60px_rgba(0,0,0,0.8)] animate-tour-card">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[11px] font-body text-amber-400/50 uppercase tracking-widest">
              {phase === 'document' ? 'document tools' : 'getting started'} · {step + 1}/{steps.length}
            </span>
          </div>
          <h2 className="font-heading text-2xl text-[#f0ece4]">{current.title}</h2>
          <p className="text-white/60 text-[15px] font-body mt-3 leading-relaxed">{current.description}</p>

          <div className="flex items-center gap-2 mt-6">
            {steps.map((_, i) => (
              <div
                key={i}
                className={`rounded-full transition-all duration-200 ${
                  i === step ? 'w-5 h-1.5 bg-amber-400' : i < step ? 'w-1.5 h-1.5 bg-amber-400/30' : 'w-1.5 h-1.5 bg-white/15'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center justify-between mt-6">
            <button
              onClick={dismiss}
              className="text-white/30 text-sm font-body hover:text-white/55 transition-colors"
            >
              skip all
            </button>
            <button
              onClick={next}
              className="px-6 py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium hover:bg-amber-300 transition-all"
            >
              {isLast ? "got it ✓" : 'next →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
