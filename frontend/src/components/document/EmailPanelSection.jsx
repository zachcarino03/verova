export default function EmailPanelSection({
  documentType,
  originalEmail,
  handleOriginalEmailChange,
  emailPanelHeight,
  emailDragRef,
  emailDragStartYRef,
  emailDragStartHRef,
  setEmailPanelHeight,
}) {
  if (documentType !== 'email response') return null;

  return (
    <div className="border-b border-[var(--ds-line)] shrink-0 flex flex-col" style={{ height: emailPanelHeight }}>
      <div className="px-6 pt-2.5 pb-1 flex items-center justify-between shrink-0">
        <span className="text-[10px] font-body text-[var(--ds-ink-4)] uppercase tracking-widest">original email</span>
        {!originalEmail && (
          <span className="text-[10px] font-body text-amber-400/40">paste the email you're replying to</span>
        )}
      </div>
      <textarea
        value={originalEmail}
        onChange={e => handleOriginalEmailChange(e.target.value)}
        placeholder="paste the email you're replying to here..."
        className="flex-1 px-6 pb-2 bg-transparent text-sm text-[var(--ds-ink-2)] placeholder-[var(--ds-ink-4)] outline-none font-body resize-none leading-relaxed overflow-y-auto scrollbar-hide"
        spellCheck={false}
      />
      {/* Drag handle */}
      <div
        className="h-3 flex items-center justify-center cursor-row-resize shrink-0 group"
        onMouseDown={(e) => {
          e.preventDefault();
          emailDragRef.current = true;
          emailDragStartYRef.current = e.clientY;
          emailDragStartHRef.current = emailPanelHeight;
          window.document.body.style.cursor = 'row-resize';
          window.document.body.style.userSelect = 'none';
        }}
        onTouchStart={(e) => {
          emailDragRef.current = true;
          emailDragStartYRef.current = e.touches[0].clientY;
          emailDragStartHRef.current = emailPanelHeight;
        }}
      >
        <div className="w-8 h-[3px] rounded-full bg-[var(--ds-line)] group-hover:bg-amber-400/30 transition-colors duration-200" />
      </div>
    </div>
  );
}
