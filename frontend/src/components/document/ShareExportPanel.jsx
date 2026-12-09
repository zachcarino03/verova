import { useState, useRef, useEffect } from 'react';
import Tooltip from '../Tooltip';

export default function ShareExportPanel({
  showSharePanel,
  setShowSharePanel,
  deleteConfirm,
  setDeleteConfirm,
  document: hasDocument,
  editor,
  project,
  documentType,
  handleCopyShareLink,
  shareLinkLoading,
  shareLinkCopied,
  handleCopy,
  copied,
  handleDownloadDocx,
  handleDownloadPdf,
  handleDownload,
  handleSaveToDrive,
  saving,
  saved,
  driveError,
  handleAuthorshipRecord,
  authorshipError,
  onPinToggle,
  onDelete,
  projectId,
}) {
  // pending: { format: 'docx'|'pdf'|'txt', name: string } — shown while user names the file
  const [pending, setPending] = useState(null);
  const nameInputRef = useRef(null);

  // Focus the input whenever the naming prompt opens
  useEffect(() => {
    if (pending) setTimeout(() => nameInputRef.current?.select(), 30);
  }, [pending?.format]); // eslint-disable-line react-hooks/exhaustive-deps

  const defaultName = project?.title || 'my-document';

  const confirmDownload = () => {
    if (!pending) return;
    const name = pending.name.trim() || defaultName;
    if (pending.format === 'docx') handleDownloadDocx(name);
    else if (pending.format === 'pdf') handleDownloadPdf(name);
    else handleDownload(name);
    setPending(null);
    setShowSharePanel(false);
  };

  if (!showSharePanel) return null;

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-40" onClick={() => { setShowSharePanel(false); setDeleteConfirm(false); setPending(null); }} />
      {/* Panel */}
      <div className="absolute top-[52px] right-4 z-50 w-72 bg-[#111118] border border-white/[0.08] rounded-2xl shadow-2xl overflow-hidden animate-fade-in">

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
          <span className="font-heading text-[#f0ece4] text-sm">share & export</span>
          <button onClick={() => { setShowSharePanel(false); setDeleteConfirm(false); }} className="text-white/25 hover:text-white/60 transition-colors">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
          </button>
        </div>

        {/* Share link */}
        <div className="px-5 py-4 border-b border-white/[0.06]">
          <p className="text-white/30 text-[9px] font-body uppercase tracking-widest mb-2.5">share</p>
          <button
            onClick={handleCopyShareLink}
            disabled={shareLinkLoading}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-400/10 border border-amber-400/20 text-amber-400/90 text-xs font-body hover:bg-amber-400/18 hover:border-amber-400/35 transition-all duration-200 disabled:opacity-50"
          >
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
              <path d="M5.5 7.5a3.5 3.5 0 0 0 5.3.4l1.5-1.5a3.5 3.5 0 0 0-5-5L6.5 2.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
              <path d="M8.5 6.5a3.5 3.5 0 0 0-5.3-.4L1.7 7.6a3.5 3.5 0 0 0 5 5l.8-.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
            </svg>
            {shareLinkLoading ? 'generating...' : shareLinkCopied ? 'link copied ✓' : 'copy shareable link'}
          </button>
        </div>

        {/* Export */}
        <div className="px-5 py-4 border-b border-white/[0.06]">
          <p className="text-white/30 text-[9px] font-body uppercase tracking-widest mb-3">export</p>

          {/* Local file formats — 4 equal columns */}
          <div className="grid grid-cols-4 gap-2 mb-2">
            {[
              {
                label: copied ? 'copied ✓' : 'copy',
                icon: <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="5" y="5" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.3"/><path d="M3 10V3a1 1 0 011-1h7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
                onClick: () => { handleCopy(); },
                format: null,
              },
              {
                label: '.docx',
                icon: <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 2h7l3 3v9a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M10 2v3h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/><path d="M5.5 9.5l1 3 1-2.5 1 2.5 1-3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>,
                format: 'docx',
              },
              {
                label: '.pdf',
                icon: <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 2h7l3 3v9a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M10 2v3h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/><path d="M5.5 8.5h2a1 1 0 010 2H5.5v-3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>,
                format: 'pdf',
              },
              {
                label: '.txt',
                icon: <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 2h7l3 3v9a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M10 2v3h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/><path d="M5 8.5h4M7 8.5v3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>,
                format: 'txt',
              },
            ].map(({ label, icon, onClick, format }) => (
              <button
                key={label}
                onClick={format
                  ? () => setPending({ format, name: defaultName })
                  : onClick
                }
                className={[
                  'flex flex-col items-center gap-2 py-3 px-1 rounded-xl transition-all duration-150 group',
                  pending?.format === format
                    ? 'bg-amber-400/10 border border-amber-400/25 text-amber-400/80'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] text-white/50 hover:text-white/80',
                ].join(' ')}
              >
                <span className={pending?.format === format ? 'text-amber-400/70' : 'text-white/40 group-hover:text-white/70 transition-colors'}>{icon}</span>
                <span className="text-[10px] font-body leading-none">{label}</span>
              </button>
            ))}
          </div>

          {/* Inline filename input — appears when a file format is selected */}
          {pending && (
            <div className="flex items-center gap-2 mt-1 animate-fade-in">
              <input
                ref={nameInputRef}
                type="text"
                value={pending.name}
                onChange={e => setPending(p => ({ ...p, name: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') confirmDownload(); if (e.key === 'Escape') setPending(null); }}
                placeholder={defaultName}
                className="flex-1 min-w-0 bg-white/[0.05] border border-white/[0.10] rounded-lg px-2.5 py-1.5 text-[11px] font-body text-white/70 placeholder-white/25 outline-none focus:border-amber-400/30 transition-colors"
              />
              <span className="text-white/20 text-[10px] font-body shrink-0">.{pending.format}</span>
              <button
                onClick={confirmDownload}
                className="shrink-0 flex items-center justify-center w-7 h-7 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-400/80 transition-all"
                aria-label="Download"
              >
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                  <path d="M6 1v7M3 6l3 3 3-3M1.5 11h9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
            </div>
          )}

          {/* Google Drive — full width */}
          <button
            onClick={handleSaveToDrive}
            disabled={saving}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-white/50 hover:text-white/80 transition-all duration-150 disabled:opacity-40"
          >
            {saved ? (
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 8l4 4 6-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
            ) : (
              <svg width="14" height="12" viewBox="0 0 87 78" fill="none">
                <path d="M28.5 0L0 48.5L14.25 73.5L42.75 24.5L28.5 0Z" fill="currentColor" fillOpacity="0.7"/>
                <path d="M58.5 0L87 48.5L72.75 73.5L44.25 24.5L58.5 0Z" fill="currentColor" fillOpacity="0.5"/>
                <path d="M0 48.5H87L72.75 73.5H14.25L0 48.5Z" fill="currentColor" fillOpacity="0.9"/>
              </svg>
            )}
            <span className="text-[11px] font-body">
              {saving ? 'opening...' : saved ? 'opened in Drive ✓' : 'open in Google Drive'}
            </span>
          </button>
          {driveError && (
            <p className="text-[10px] font-body text-red-400/60 mt-2 text-center">{driveError}</p>
          )}
        </div>

        {/* Proof of authorship */}
        {handleAuthorshipRecord && hasDocument && (
          <div className="px-5 py-4 border-b border-white/[0.06]">
            <button
              onClick={handleAuthorshipRecord}
              className="w-full flex items-start gap-3 p-3 rounded-xl bg-amber-400/[0.06] hover:bg-amber-400/[0.12] border border-amber-400/20 text-left transition-all duration-150"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-amber-400/80 mt-0.5 shrink-0" aria-hidden="true">
                <path d="M8 1.5l5 2v4c0 3.2-2.2 5.6-5 7-2.8-1.4-5-3.8-5-7v-4l5-2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
                <path d="M5.5 8l1.8 1.8L10.8 6.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              <span>
                <span className="block text-[11.5px] font-body text-amber-400/90">proof of authorship</span>
                <span className="block text-[10px] font-body text-white/40 leading-snug mt-0.5">your interview, timestamps & drafts — show how you wrote it</span>
              </span>
            </button>
            {authorshipError && (
              <p className="text-[10px] font-body text-red-400/60 mt-2 text-center">{authorshipError}</p>
            )}
          </div>
        )}

        {/* Project actions */}
        <div className="px-5 py-4">
          <p className="text-white/30 text-[9px] font-body uppercase tracking-widest mb-2.5">project</p>
          <div className="flex flex-col gap-0.5">

            {/* Pin / Unpin */}
            {onPinToggle && (
              <button
                onClick={() => { onPinToggle(!project?.pinned); setShowSharePanel(false); }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-body text-white/50 hover:bg-white/[0.04] hover:text-white/80 transition-all text-left"
              >
                <svg width="12" height="13" viewBox="0 0 10 12" fill="none" className="shrink-0">
                  <path d="M7 0 L10 3 L7.5 5.5 L7.5 8 L5 11 L5 5.5 L2.5 3 Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round"/>
                  <path d="M0 12 L3.5 8.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
                </svg>
                {project?.pinned ? 'unpin project' : 'pin project'}
                {project?.pinned && <span className="ml-auto text-amber-400/50 text-[9px]">pinned</span>}
              </button>
            )}

            {/* Delete */}
            {onDelete && (
              deleteConfirm ? (
                <div className="flex items-center gap-2 px-3 py-2">
                  <span className="text-[11px] font-body text-white/40 flex-1">delete project?</span>
                  <button
                    onClick={async () => { setShowSharePanel(false); setDeleteConfirm(false); await onDelete(); }}
                    className="px-2.5 py-1 rounded-lg text-[10px] font-body bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-all"
                  >
                    delete
                  </button>
                  <button
                    onClick={() => setDeleteConfirm(false)}
                    className="px-2.5 py-1 rounded-lg text-[10px] font-body bg-white/[0.05] text-white/40 hover:bg-white/[0.08] transition-all"
                  >
                    cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setDeleteConfirm(true)}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-body text-red-400/50 hover:bg-red-400/[0.06] hover:text-red-400/80 transition-all text-left"
                >
                  <svg width="11" height="12" viewBox="0 0 11 12" fill="none" className="shrink-0">
                    <path d="M1 3h9M4 3V2h3v1M2 3l.5 7.5a.5.5 0 0 0 .5.5h5a.5.5 0 0 0 .5-.5L9 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  delete project
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </>
  );
}
