export default function AttachmentChip({ attachment, onRemove }) {
  return (
    <div className="mb-2 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07]">
      {attachment.type === 'image' ? (
        <img src={attachment.preview} alt={attachment.name} className="w-9 h-9 rounded-lg object-cover shrink-0" />
      ) : (
        <div className="w-9 h-9 rounded-lg bg-white/[0.08] flex items-center justify-center shrink-0">
          <span className="text-[9px] font-body font-medium text-white/40 uppercase tracking-wide">
            {attachment.type === 'pdf' ? 'PDF' : 'TXT'}
          </span>
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-xs text-white/60 font-body truncate">{attachment.name}</p>
        <p className="text-[10px] text-white/25 font-body">
          {attachment.size < 1024 * 1024
            ? `${(attachment.size / 1024).toFixed(0)} KB`
            : `${(attachment.size / 1024 / 1024).toFixed(1)} MB`}
          {' · '}verova will read this
        </p>
      </div>
      <button
        onClick={onRemove}
        className="shrink-0 text-white/25 hover:text-white/60 transition-colors p-1"
        aria-label="Remove attachment"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
        </svg>
      </button>
    </div>
  );
}
