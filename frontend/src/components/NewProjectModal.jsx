import { useState } from 'react';

const DOC_TYPES = ['essay', 'cover letter', 'resume', 'bio'];

export default function NewProjectModal({ onClose, onCreate }) {
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState('essay');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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
      <div className="w-full max-w-md bg-[#141420] border border-white/[0.08] rounded-2xl p-6 shadow-2xl">
        <h2 className="font-heading text-xl text-[#f0ece4] mb-5">new project</h2>

        <div className="mb-4">
          <label className="block text-xs text-white/30 font-body mb-2">give it a name</label>
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleCreate()}
            placeholder="e.g. LinkedIn bio, internship cover letter..."
            autoFocus
            className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl px-4 py-3 text-sm text-[#f0ece4] placeholder-white/20 outline-none focus:border-amber-400/40 font-body transition-colors"
          />
        </div>

        <div className="mb-6">
          <label className="block text-xs text-white/30 font-body mb-2">document type</label>
          <div className="flex gap-2 flex-wrap">
            {DOC_TYPES.map(type => (
              <button
                key={type}
                onClick={() => setDocType(type)}
                className={[
                  'px-3 py-1.5 rounded-full text-xs font-body capitalize transition-all duration-200',
                  docType === type
                    ? 'bg-amber-400 text-[#0a0a0f] font-medium'
                    : 'bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08]',
                ].join(' ')}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-red-400 text-xs font-body mb-3">{error}</p>}
        <div className="flex gap-2 justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-full text-sm font-body text-white/30 hover:text-white/60 transition-colors"
          >
            cancel
          </button>
          <button
            onClick={handleCreate}
            disabled={loading}
            className="px-5 py-2 rounded-full text-sm font-body bg-amber-400 text-[#0a0a0f] font-medium hover:bg-amber-300 disabled:opacity-50 transition-all duration-200"
          >
            {loading ? 'creating...' : 'start writing'}
          </button>
        </div>
      </div>
    </div>
  );
}
