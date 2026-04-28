import { useState } from 'react';

const MAX_CHARS = 15000;

export default function RewritePanel({ onRewriteRequest, isStreaming }) {
  const [pastedText, setPastedText] = useState('');
  const [context, setContext] = useState('');

  const charCount = pastedText.length;
  const overLimit = charCount > MAX_CHARS;
  const canSubmit = pastedText.trim().length > 0 && !overLimit && !isStreaming;

  const handleSubmit = () => {
    if (!canSubmit) return;
    onRewriteRequest({ pastedText: pastedText.trim(), context: context.trim() || undefined });
  };

  return (
    <div className="flex flex-col h-full px-4 py-6 gap-4">
      {/* Header */}
      <div>
        <h2 className="text-sm font-body font-medium text-white/70">rewrite in my voice</h2>
        <p className="text-[11px] font-body text-white/30 mt-0.5 leading-relaxed">
          paste anything — verova rewrites it to sound like you, without changing any facts
        </p>
      </div>

      {/* Paste area */}
      <div className="flex-1 flex flex-col gap-1 min-h-0">
        <textarea
          value={pastedText}
          onChange={e => setPastedText(e.target.value)}
          placeholder="paste the text you want rewritten..."
          disabled={isStreaming}
          className={[
            'flex-1 resize-none rounded-xl px-4 py-3 text-sm font-body leading-relaxed',
            'bg-[#0e0e18] border text-[#f0ece4]/85 placeholder-white/20 outline-none',
            'transition-colors duration-200',
            overLimit
              ? 'border-red-400/50'
              : 'border-white/[0.07] focus:border-amber-400/35 focus:shadow-[0_0_0_3px_rgba(245,166,35,0.05)]',
            isStreaming ? 'opacity-50 cursor-not-allowed' : '',
          ].join(' ')}
        />
        <div className="flex justify-between items-center px-1">
          <span className={['text-[10px] font-body tabular-nums', overLimit ? 'text-red-400/70' : 'text-white/20'].join(' ')}>
            {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()}
          </span>
          {overLimit && (
            <span className="text-[10px] font-body text-red-400/70">too long — trim it down</span>
          )}
        </div>
      </div>

      {/* Context field */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-body text-white/30">
          what's this for? <span className="text-white/18">(optional)</span>
        </label>
        <input
          type="text"
          value={context}
          onChange={e => setContext(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSubmit()}
          placeholder="e.g. LinkedIn post, college app intro, email..."
          disabled={isStreaming}
          maxLength={500}
          className={[
            'px-3 py-2.5 rounded-xl text-sm font-body',
            'bg-[#0e0e18] border border-white/[0.07] text-[#f0ece4]/85 placeholder-white/20 outline-none',
            'focus:border-amber-400/35 transition-colors duration-200',
            isStreaming ? 'opacity-50 cursor-not-allowed' : '',
          ].join(' ')}
        />
      </div>

      {/* Submit */}
      <button
        onClick={handleSubmit}
        disabled={!canSubmit}
        className={[
          'w-full py-3 rounded-xl text-sm font-body font-medium transition-all duration-200',
          canSubmit
            ? 'bg-amber-400 text-[#0a0a0f] hover:bg-amber-300 active:scale-[0.98] shadow-[0_0_24px_rgba(245,166,35,0.15)]'
            : 'bg-white/[0.05] text-white/20 cursor-not-allowed',
        ].join(' ')}
      >
        {isStreaming ? 'rewriting...' : 'rewrite in my voice'}
      </button>
    </div>
  );
}
