import { useState, useRef, useEffect } from 'react';
import { useAppStore } from '../store';
import OnboardingTutorial from './OnboardingTutorial';

const DOC_TYPES = ['essay', 'cover letter', 'resume', 'bio', 'email response', 'rewrite', 'other'];

export default function NewProjectModal({ onClose, onCreate }) {
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState('essay');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { tutorial } = useAppStore();

  // If the user hits "skip" on the tutorial while this modal is open, close
  // it too — otherwise it's left stranded behind the upgrade modal.
  const tutorialWasActive = useRef(tutorial.active);
  useEffect(() => {
    if (tutorialWasActive.current && !tutorial.active) onClose();
    tutorialWasActive.current = tutorial.active;
  }, [tutorial.active, onClose]);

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
                id="tour-modal-start"
                onClick={handleCreate}
                disabled={loading}
                className="px-6 py-2.5 rounded-full text-sm font-body bg-amber-400 text-[#0a0a0f] font-medium hover:bg-amber-300 disabled:opacity-40 transition-all duration-200 shadow-[0_0_24px_rgba(245,166,35,0.18)]"
              >
                {loading ? 'creating...' : 'start writing →'}
              </button>
            </div>
          </div>
        </div>
        {tutorial.active && tutorial.step === 'modal-setup' && <OnboardingTutorial step="modal-setup" />}
      </div>
  );
}
