export default function RefineInputSection({ showUpdateBox, updateInput, setUpdateInput, handleUpdate, isStreaming, onClose }) {
  if (!showUpdateBox) return null;

  return (
    <div className="px-4 py-3 border-b border-white/[0.06] shrink-0 flex items-center gap-2">
      <input
        type="text"
        value={updateInput}
        onChange={e => setUpdateInput(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') handleUpdate(); if (e.key === 'Escape') onClose?.(); }}
        placeholder='e.g. "make it less formal" or "add more about my design work"'
        autoFocus
        className="flex-1 bg-transparent text-[#f0ece4] text-sm placeholder-white/20 outline-none font-body"
      />
      <button
        onClick={handleUpdate}
        disabled={!updateInput.trim()}
        className="px-3 py-1 rounded-full text-xs font-body bg-amber-400 text-[#0a0a0f] disabled:opacity-30 hover:bg-amber-300 transition-all duration-200 shrink-0"
      >
        apply
      </button>
      <button
        onClick={onClose}
        className="w-6 h-6 rounded-full flex items-center justify-center text-white/25 hover:text-white/60 hover:bg-white/[0.06] transition-all duration-200 shrink-0"
        aria-label="Close"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
        </svg>
      </button>
    </div>
  );
}
