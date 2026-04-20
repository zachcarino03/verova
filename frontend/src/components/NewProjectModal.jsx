import { useState } from 'react';

const USE_CASES = [
  {
    type: 'essay',
    label: 'Write a college essay',
    video: 'https://verova.co/videos/demo-essay.mp4',
    demoLabel: 'COLLEGE ESSAY DEMO',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
        <path d="M3 2h10a1 1 0 011 1v10a1 1 0 01-1 1H3a1 1 0 01-1-1V3a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.3"/>
        <path d="M5 6h6M5 9h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
      </svg>
    ),
  },
  {
    type: 'cover letter',
    label: 'Write a cover letter',
    video: 'https://verova.co/videos/demo-cover-letter.mp4',
    demoLabel: 'COVER LETTER DEMO',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
        <path d="M2 4h12v9a1 1 0 01-1 1H3a1 1 0 01-1-1V4z" stroke="currentColor" strokeWidth="1.3"/>
        <path d="M2 4l6 5 6-5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
  },
  {
    type: 'resume',
    label: 'Build a resume',
    video: 'https://verova.co/videos/demo-resume.mp4',
    demoLabel: 'RESUME DEMO',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
        <path d="M4 2h8a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.3"/>
        <path d="M5.5 6h5M5.5 8.5h5M5.5 11h3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
      </svg>
    ),
  },
  {
    type: 'bio',
    label: 'Write a bio',
    video: 'https://verova.co/videos/demo-bio.mp4',
    demoLabel: 'BIO DEMO',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="5.5" r="2.5" stroke="currentColor" strokeWidth="1.3"/>
        <path d="M3 13c0-2.76 2.24-5 5-5s5 2.24 5 5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
      </svg>
    ),
  },
  {
    type: 'email response',
    label: 'Reply to an email',
    video: 'https://verova.co/videos/demo-email.mp4',
    demoLabel: 'EMAIL DEMO',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
        <path d="M2 4h12v8a1 1 0 01-1 1H3a1 1 0 01-1-1V4z" stroke="currentColor" strokeWidth="1.3"/>
        <path d="M2 4l6 5 6-5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
  },
  {
    type: 'other',
    label: 'Something else',
    video: 'https://verova.co/videos/demo-other.mp4',
    demoLabel: 'DEMO',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3"/>
        <path d="M8 5.5v3l2 1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
  },
];

export default function NewProjectModal({ onClose, onCreate, demoOnly = false }) {
  const [selected, setSelected] = useState(USE_CASES[0]);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async () => {
    if (loading || demoOnly) return;
    setLoading(true);
    setError('');
    try {
      await onCreate({ title: title.trim() || 'Untitled', document_type: selected.type });
    } catch (err) {
      console.error('[create project]', err);
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-3xl bg-[#0e0e18] border border-white/[0.07] rounded-2xl shadow-[0_32px_80px_rgba(0,0,0,0.7)] overflow-hidden animate-slide-up">

        {/* Close */}
        <div className="flex justify-end px-5 pt-4 pb-0">
          <button onClick={onClose} className="text-white/20 hover:text-white/50 transition-colors">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
          </button>
        </div>

        <div className="grid md:grid-cols-[1fr_1.1fr] gap-0 px-8 pb-8 pt-2">

          {/* Left — use case list */}
          <div className="pr-0 md:pr-8 md:border-r border-white/[0.06] flex flex-col">
            <h2 className="font-heading text-[1.55rem] text-[#f0ece4] tracking-[-0.025em] leading-snug mb-5">
              {demoOnly ? 'watch it in action' : 'how would you like to\nuse verova?'}
            </h2>

            <div className="flex flex-col gap-1 flex-1">
              {USE_CASES.map(uc => (
                <button
                  key={uc.type}
                  onClick={() => setSelected(uc)}
                  className={[
                    'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-body transition-all duration-150 text-left',
                    selected.type === uc.type
                      ? 'bg-amber-400/[0.12] text-[#f0ece4] border border-amber-400/25'
                      : 'text-white/45 hover:text-white/70 hover:bg-white/[0.04]',
                  ].join(' ')}
                >
                  <span className={selected.type === uc.type ? 'text-amber-400' : 'text-white/30'}>
                    {uc.icon}
                  </span>
                  {uc.label}
                </button>
              ))}
            </div>

            {/* Title + CTA — hidden in demo-only mode */}
            {!demoOnly && (
              <div className="mt-6 pt-5 border-t border-white/[0.06]">
                <input
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleCreate()}
                  placeholder="give it a name (optional)"
                  autoFocus
                  className="w-full bg-white/[0.03] border border-white/[0.07] rounded-xl px-4 py-2.5 text-sm text-[#f0ece4] placeholder-white/18 outline-none focus:border-amber-400/35 font-body transition-all duration-200 mb-3"
                />
                {error && <p className="text-red-400/70 text-xs font-body mb-3">{error}</p>}
                <button
                  onClick={handleCreate}
                  disabled={loading}
                  className="w-full py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium hover:bg-amber-300 disabled:opacity-40 transition-all duration-200 shadow-[0_0_24px_rgba(245,166,35,0.18)]"
                >
                  {loading ? 'creating...' : 'start writing →'}
                </button>
              </div>
            )}
          </div>

          {/* Right — video preview */}
          <div className="hidden md:flex flex-col pl-8 pt-1">
            <div className="relative w-full rounded-xl overflow-hidden bg-[#0a0a0f] border border-white/[0.06] aspect-[4/3] flex items-center justify-center">
              {/* Video */}
              <video
                key={selected.video}
                autoPlay
                muted
                loop
                playsInline
                className="w-full h-full object-cover"
                onError={e => { e.currentTarget.style.display = 'none'; }}
              >
                <source src={selected.video} type="video/mp4" />
              </video>

              {/* Fallback / overlay label */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="font-heading text-2xl text-[#f0ece4]/20 tracking-[-0.02em]">verova</span>
                <span className="text-[9px] font-body text-white/15 tracking-[0.18em] mt-1">{selected.demoLabel}</span>
              </div>
            </div>

            {/* Description */}
            <p className="text-white/30 text-xs font-body leading-relaxed mt-4">
              {selected.type === 'essay' && "Verova digs into your real story — the stuff essays are supposed to capture — then writes it in your voice."}
              {selected.type === 'cover letter' && "Verova matches your tone to the role and company, so every letter feels personal — not templated."}
              {selected.type === 'resume' && "Verova turns your experience into sharp, scannable bullets that highlight what actually matters."}
              {selected.type === 'bio' && "Verova finds the through-line in your story and writes a bio that actually sounds like you."}
              {selected.type === 'email response' && "Paste the email, describe your intent, and Verova drafts a reply that matches your voice."}
              {selected.type === 'other' && "Whatever you're writing, Verova learns how you think and helps you say it better."}
            </p>
          </div>

        </div>
      </div>
    </div>
  );
}
