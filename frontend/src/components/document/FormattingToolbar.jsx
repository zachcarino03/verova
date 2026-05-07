import Tooltip from '../Tooltip';

export default function FormattingToolbar({
  document: hasDocument,
  isStreaming,
  editor,
  fontSize,
  setFontSize,
  documentType,
  onRequestPhotoUpload,
  showPhotoUpload,
}) {
  if (!hasDocument || isStreaming) return null;

  return (
    <div className="border-b border-white/[0.06] shrink-0 flex items-center gap-0.5 px-5 py-2 bg-[#0a0a0f]/60 overflow-x-auto scrollbar-hide animate-fade-in">
      <Tooltip text="bold" position="bottom">
        <button onClick={() => editor?.chain().focus().toggleBold().run()}
          className={['w-7 h-7 rounded flex items-center justify-center text-xs font-bold transition-all',
            editor?.isActive('bold') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
          ].join(' ')}>B</button>
      </Tooltip>
      <Tooltip text="italic" position="bottom">
        <button onClick={() => editor?.chain().focus().toggleItalic().run()}
          className={['w-7 h-7 rounded flex items-center justify-center text-xs italic transition-all',
            editor?.isActive('italic') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
          ].join(' ')}>I</button>
      </Tooltip>
      <Tooltip text="strikethrough" position="bottom">
        <button onClick={() => editor?.chain().focus().toggleStrike().run()}
          className={['w-7 h-7 rounded flex items-center justify-center text-xs line-through transition-all',
            editor?.isActive('strike') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
          ].join(' ')}>S</button>
      </Tooltip>

      <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

      {[1, 2, 3].map((level) => (
        <Tooltip key={level} text={`heading ${level}`} position="bottom">
          <button onClick={() => editor?.chain().focus().toggleHeading({ level }).run()}
            className={['w-7 h-7 rounded flex items-center justify-center text-[10px] font-semibold transition-all',
              editor?.isActive('heading', { level }) ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
            ].join(' ')}>H{level}</button>
        </Tooltip>
      ))}

      <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

      <Tooltip text="bullet list" position="bottom">
        <button onClick={() => editor?.chain().focus().toggleBulletList().run()}
          className={['w-7 h-7 rounded flex items-center justify-center transition-all',
            editor?.isActive('bulletList') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
          ].join(' ')}>
          <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><circle cx="2" cy="4" r="1.2" fill="currentColor"/><circle cx="2" cy="8" r="1.2" fill="currentColor"/><circle cx="2" cy="12" r="1.2" fill="currentColor"/><path d="M5 4h7M5 8h7M5 12h7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
        </button>
      </Tooltip>
      <Tooltip text="numbered list" position="bottom">
        <button onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          className={['w-7 h-7 rounded flex items-center justify-center transition-all',
            editor?.isActive('orderedList') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
          ].join(' ')}>
          <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><text x="0.5" y="5.5" fontSize="4.5" fill="currentColor" fontFamily="sans-serif">1.</text><text x="0.5" y="9.5" fontSize="4.5" fill="currentColor" fontFamily="sans-serif">2.</text><text x="0" y="13.5" fontSize="4.5" fill="currentColor" fontFamily="sans-serif">3.</text><path d="M6 4h6M6 8h6M6 12h6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
        </button>
      </Tooltip>

      <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

      {[
        { align: 'left',    icon: 'M2 4h10M2 7h7M2 10h10M2 13h7' },
        { align: 'center',  icon: 'M2 4h10M3.5 7h7M2 10h10M3.5 13h7' },
        { align: 'right',   icon: 'M2 4h10M5 7h7M2 10h10M5 13h7' },
        { align: 'justify', icon: 'M2 4h10M2 7h10M2 10h10M2 13h8' },
      ].map(({ align, icon }) => (
        <Tooltip key={align} text={`align ${align}`} position="bottom">
          <button onClick={() => editor?.chain().focus().setTextAlign(align).run()}
            className={['w-7 h-7 rounded flex items-center justify-center transition-all',
              editor?.isActive({ textAlign: align }) ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
            ].join(' ')}>
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
              <path d={icon} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
            </svg>
          </button>
        </Tooltip>
      ))}

      <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

      <Tooltip text="font size" position="bottom">
        <select value={fontSize} onChange={e => setFontSize(Number(e.target.value))}
          className="h-7 px-1.5 rounded bg-white/[0.04] text-white/50 text-[11px] font-body border border-white/[0.06] hover:bg-white/[0.07] focus:outline-none cursor-pointer transition-all">
          {[12, 13, 14, 15, 16, 17, 18, 20, 22, 24].map(s => (
            <option key={s} value={s}>{s}px</option>
          ))}
        </select>
      </Tooltip>

      {/* Resume photo button — persistent fallback after offer dismissed */}
      {documentType === 'resume' && !showPhotoUpload && (
        <button
          onClick={onRequestPhotoUpload}
          className="ml-auto flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-body text-white/25 hover:text-white/50 hover:bg-white/[0.04] transition-all uppercase tracking-widest shrink-0"
        >
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
            <circle cx="6" cy="4.5" r="2.2" stroke="currentColor" strokeWidth="1.2"/>
            <path d="M1.5 11.5c0-2.5 2-4.5 4.5-4.5s4.5 2 4.5 4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
          </svg>
          photo
        </button>
      )}
    </div>
  );
}
