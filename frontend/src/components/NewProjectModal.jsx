import { useState } from 'react';

const DOC_TYPES = ['essay', 'cover letter', 'resume', 'bio', 'email response', 'rewrite', 'other'];

const DEMOS = [
  { type: 'essay',          label: 'College essay',        video: 'https://verova.co/videos/demo-essay.mp4' },
  { type: 'cover letter',   label: 'Cover letter',         video: 'https://verova.co/videos/demo-cover-letter.mp4' },
  { type: 'resume',         label: 'Resume',               video: 'https://verova.co/videos/demo-resume.mp4' },
  { type: 'bio',            label: 'Bio',                  video: 'https://verova.co/videos/demo-bio.mp4' },
  { type: 'email response', label: 'Email reply',          video: 'https://verova.co/videos/demo-email.mp4' },
  { type: 'rewrite',        label: 'Rewrite in my voice',  video: '' },
  { type: 'other',          label: 'Other',                video: 'https://verova.co/videos/demo-other.mp4' },
];

export default function NewProjectModal({ onClose, onCreate, initialTab = 'new' }) {
  const [tab, setTab] = useState(initialTab);
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState('essay');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [demoSelected, setDemoSelected] = useState(DEMOS[0]);

  const handleCreate = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      await onCreate({ title: title.trim() || 'Untitled', document_type: docType });
    } catch (err) {
      console.error('[create project]', err);
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-lg bg-[#0f0f1a] border border-white/[0.07] rounded-2xl shadow-[0_32px_80px_rgba(0,0,0,0.6)] overflow-hidden animate-slide-up">
        <div className="h-px bg-gradient-to-r from-transparent via-amber-400/40 to-transparent" />

        {/* Tabs */}
        <div className="flex border-b border-white/[0.06] px-7 pt-5 gap-5">
          {[['new', 'new project'], ['demos', 'demos']].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={[
                'pb-3 text-xs font-body transition-all duration-200 border-b-2 -mb-px',
                tab === key
                  ? 'border-amber-400 text-amber-400'
                  : 'border-transparent text-white/30 hover:text-white/55',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ── New project tab ── */}
        {tab === 'new' && (
          <div className="p-7">
            <h2 className="font-heading text-2xl text-[#f0ece4] tracking-[-0.025em] mb-1">new project</h2>
            <p className="text-[11px] text-white/25 font-body mb-6">tell verova what you're working on</p>

            <div className="mb-5">
              <label className="block text-[10px] text-white/30 font-body mb-2 uppercase tracking-widest">name</label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleCreate()}
                placeholder="e.g. LinkedIn bio, internship cover letter..."
                autoFocus
                className="w-full bg-white/[0.03] border border-white/[0.07] rounded-xl px-4 py-3 text-sm text-[#f0ece4] placeholder-white/18 outline-none focus:border-amber-400/35 focus:bg-white/[0.04] font-body transition-all duration-200"
              />
            </div>

            <div className="mb-7">
              <label className="block text-[10px] text-white/30 font-body mb-3 uppercase tracking-widest">type</label>
              <div className="flex gap-2 flex-wrap">
                {DOC_TYPES.map(type => (
                  <button
                    key={type}
                    onClick={() => setDocType(type)}
                    className={[
                      'px-3.5 py-1.5 rounded-full text-xs font-body capitalize transition-all duration-200',
                      docType === type
                        ? 'bg-amber-400 text-[#0a0a0f] font-medium shadow-[0_0_20px_rgba(245,166,35,0.2)]'
                        : 'bg-white/[0.04] text-white/35 hover:text-white/60 hover:bg-white/[0.07] border border-white/[0.06]',
                    ].join(' ')}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            {error && <p className="text-red-400/70 text-xs font-body mb-4">{error}</p>}

            <div className="flex gap-2.5 justify-end">
              <button onClick={onClose} className="px-5 py-2.5 rounded-full text-sm font-body text-white/25 hover:text-white/50 transition-colors duration-200">
                cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={loading}
                className="px-6 py-2.5 rounded-full text-sm font-body bg-amber-400 text-[#0a0a0f] font-medium hover:bg-amber-300 disabled:opacity-40 transition-all duration-200 shadow-[0_0_24px_rgba(245,166,35,0.18)]"
              >
                {loading ? 'creating...' : 'start writing →'}
              </button>
            </div>
          </div>
        )}

        {/* ── Demos tab ── */}
        {tab === 'demos' && (
          <div className="flex gap-0 p-7">
            {/* Left — vertical list */}
            <div className="flex flex-col gap-0.5 w-40 shrink-0 pr-5">
              {DEMOS.map(d => (
                <button
                  key={d.type}
                  onClick={() => setDemoSelected(d)}
                  className={[
                    'flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-body text-left transition-all duration-150',
                    demoSelected.type === d.type
                      ? 'bg-amber-400/[0.12] text-[#f0ece4] border border-amber-400/20'
                      : 'text-white/40 hover:text-white/65 hover:bg-white/[0.04]',
                  ].join(' ')}
                >
                  <span className={[
                    'w-1.5 h-1.5 rounded-full shrink-0 transition-all',
                    demoSelected.type === d.type ? 'bg-amber-400' : 'bg-white/15',
                  ].join(' ')} />
                  {d.label}
                </button>
              ))}
            </div>

            {/* Right — video */}
            <div className="flex-1 min-w-0">
              <div className="relative w-full rounded-xl overflow-hidden bg-[#0a0a0f] border border-white/[0.06] aspect-video flex items-center justify-center">
                <video
                  key={demoSelected.video}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="w-full h-full object-cover"
                  onError={e => { e.currentTarget.style.display = 'none'; }}
                >
                  <source src={demoSelected.video} type="video/mp4" />
                </video>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="font-heading text-xl text-[#f0ece4]/15 tracking-[-0.02em]">verova</span>
                  <span className="text-[8px] font-body text-white/10 tracking-[0.18em] mt-1 uppercase">{demoSelected.label} demo</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
