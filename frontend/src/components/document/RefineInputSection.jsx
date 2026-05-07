export default function RefineInputSection({ showUpdateBox, updateInput, setUpdateInput, handleUpdate, isStreaming }) {
  if (!showUpdateBox) return null;

  return (
    <div className="px-6 py-3 border-b border-white/[0.06] shrink-0 flex gap-2">
      <input
        type="text"
        value={updateInput}
        onChange={e => setUpdateInput(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && handleUpdate()}
        placeholder='e.g. "make it less formal" or "add more about my design work"'
        autoFocus
        className="flex-1 bg-transparent text-[#f0ece4] text-sm placeholder-white/20 outline-none font-body"
      />
      <button
        onClick={handleUpdate}
        disabled={!updateInput.trim()}
        className="px-3 py-1 rounded-full text-xs font-body bg-amber-400 text-[#0a0a0f] disabled:opacity-30 hover:bg-amber-300 transition-all duration-200"
      >
        apply
      </button>
    </div>
  );
}
