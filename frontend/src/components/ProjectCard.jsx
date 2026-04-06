import { useState, useRef, useEffect } from 'react';

function formatTimeAgo(dateStr) {
  const date = new Date(dateStr.endsWith('Z') ? dateStr : dateStr + 'Z');
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}

export default function ProjectCard({ project, onClick, onDelete, onRename, onPin, onShare, isPro }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(project.title);
  const menuRef = useRef(null);
  const renameInputRef = useRef(null);
  const isLight = document.documentElement.classList.contains('light');

  useEffect(() => {
    if (!menuOpen) return;
    function handle(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [menuOpen]);

  useEffect(() => {
    if (isRenaming) renameInputRef.current?.select();
  }, [isRenaming]);

  function submitRename() {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== project.title) onRename(project.id, trimmed);
    setIsRenaming(false);
  }

  return (
    <div className="relative group">
      <button
        onClick={isRenaming ? undefined : onClick}
        className={[
          'w-full text-left p-5 rounded-2xl transition-all duration-300 group relative overflow-hidden',
          project.pinned
            ? 'bg-amber-400/[0.035] border border-amber-400/[0.28] hover:bg-amber-400/[0.065] hover:border-amber-400/[0.42] hover:shadow-[0_8px_32px_rgba(245,166,35,0.08)]'
            : 'bg-white/[0.025] border border-white/[0.055] hover:bg-white/[0.05] hover:border-white/[0.10] hover:shadow-[0_8px_24px_rgba(0,0,0,0.3)]',
        ].join(' ')}
      >
        {/* Pinned left-edge accent — inside button so it respects rounded corners */}
        {project.pinned && (
          <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-amber-400/60" />
        )}

        {/* Title row — pr-8 leaves room for the ⋮ button */}
        <div className="pr-8 mb-2">
          {isRenaming ? (
            <input
              ref={renameInputRef}
              value={renameValue}
              onChange={e => setRenameValue(e.target.value)}
              onBlur={submitRename}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); submitRename(); }
                if (e.key === 'Escape') { setRenameValue(project.title); setIsRenaming(false); }
              }}
              onClick={e => e.stopPropagation()}
              className="w-full bg-white/[0.06] border border-amber-400/40 rounded-lg px-2 py-0.5 text-[#f0ece4] font-heading text-base outline-none focus:border-amber-400/70 transition-colors"
            />
          ) : (
            <h3 className="font-heading text-[#f0ece4] text-[1.05rem] leading-snug line-clamp-2 group-hover:text-amber-400/85 transition-colors duration-200 tracking-[-0.01em]">
              {project.title}
            </h3>
          )}
        </div>

        {/* Type + status + pinned badges */}
        <div className="flex items-center gap-1.5 mb-3 flex-wrap">
          {project.document_type && (
            <span className={[
              'px-2 py-0.5 rounded-full text-[10px] font-body capitalize',
              project.document_type === 'email response'
                ? 'bg-sky-400/10 text-sky-400/70 border border-sky-400/15'
                : project.document_type === 'cover letter'
                  ? 'bg-violet-400/10 text-violet-400/70 border border-violet-400/15'
                  : project.document_type === 'resume'
                    ? 'bg-emerald-400/10 text-emerald-400/70 border border-emerald-400/15'
                    : project.document_type === 'bio'
                      ? 'bg-rose-400/10 text-rose-400/70 border border-rose-400/15'
                      : 'bg-amber-400/10 text-amber-400/70 border border-amber-400/15',
            ].join(' ')}>
              {project.document_type}
            </span>
          )}
          {project.pinned && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/10 text-amber-400/80 text-[10px] font-body border border-amber-400/15">
              <svg width="8" height="9" viewBox="0 0 10 12" fill="currentColor">
                <path d="M7 0 L10 3 L7.5 5.5 L7.5 8 L5 11 L5 5.5 L2.5 3 Z"/>
                <path d="M0 12 L3.5 8.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none"/>
              </svg>
              pinned
            </span>
          )}
          <span className={[
            'px-2 py-0.5 rounded-full text-[10px] font-body',
            project.status === 'completed'
              ? 'bg-green-400/10 text-green-400/60'
              : 'bg-white/[0.06] text-white/30',
          ].join(' ')}>
            {project.status === 'completed' ? 'done' : 'in progress'}
          </span>
        </div>

        {project.preview ? (
          <p className="font-body text-[11px] text-white/22 leading-relaxed line-clamp-3">
            {project.preview}
          </p>
        ) : (
          <p className="font-body text-[11px] text-white/12 italic">no content yet</p>
        )}

        <div className="flex items-center justify-end mt-4 pt-3.5 border-t border-white/[0.04]">
          <span className="font-body text-[10px] text-white/18">
            {formatTimeAgo(project.updated_at)}
          </span>
        </div>
      </button>

      {/* ⋮ menu button — top-right, no overlap since title has pr-8 */}
      <div ref={menuRef} className="absolute top-3 right-3">
        <button
          onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
          aria-label="Project options"
          className="w-6 h-6 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 text-white/30 hover:text-white/60 hover:bg-white/[0.08]"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <circle cx="7" cy="2.5" r="1.1" fill="currentColor"/>
            <circle cx="7" cy="7" r="1.1" fill="currentColor"/>
            <circle cx="7" cy="11.5" r="1.1" fill="currentColor"/>
          </svg>
        </button>

        {menuOpen && (
          <div className={`absolute right-0 top-7 z-50 w-44 rounded-xl shadow-xl overflow-hidden py-1 border ${isLight ? 'bg-white border-black/[0.08] shadow-black/10' : 'bg-[#13131e] border-white/[0.08]'}`}>
            <MenuItem icon={<ShareIcon />} label="Share" isLight={isLight} onClick={() => { setMenuOpen(false); onShare(project.id); }} />
            <MenuItem icon={<RenameIcon />} label="Rename" isLight={isLight} onClick={() => { setMenuOpen(false); setRenameValue(project.title); setIsRenaming(true); }} />
            <MenuItem icon={<PinIcon />} label={project.pinned ? 'Unpin' : 'Pin'} isLight={isLight} onClick={() => { setMenuOpen(false); onPin(project.id, !project.pinned); }} />
            {isPro && (
              <>
                <div className={`my-1 border-t ${isLight ? 'border-black/[0.06]' : 'border-white/[0.06]'}`} />
                <MenuItem icon={<DeleteIcon />} label="Delete" isLight={isLight} danger onClick={() => { setMenuOpen(false); onDelete(project.id); }} />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger, isLight }) {
  return (
    <button
      onClick={onClick}
      className={[
        'w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-body transition-colors',
        danger
          ? 'text-red-400/70 hover:bg-red-400/[0.06] hover:text-red-400'
          : isLight
            ? 'text-black/50 hover:bg-black/[0.04] hover:text-black/80'
            : 'text-white/50 hover:bg-white/[0.04] hover:text-white/80',
      ].join(' ')}
    >
      <span className="w-3.5 shrink-0">{icon}</span>
      {label}
    </button>
  );
}

function ShareIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
      <circle cx="11" cy="2.5" r="1.5" stroke="currentColor" strokeWidth="1.2"/>
      <circle cx="11" cy="11.5" r="1.5" stroke="currentColor" strokeWidth="1.2"/>
      <circle cx="3" cy="7" r="1.5" stroke="currentColor" strokeWidth="1.2"/>
      <path d="M4.4 6.2 9.6 3.3M4.4 7.8l5.2 2.9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
    </svg>
  );
}

function RenameIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
      <path d="M2 10.5V12h1.5l5.3-5.3-1.5-1.5L2 10.5z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
      <path d="M10.3 3.7a1 1 0 0 1 0 1.4L9.2 6.2 7.8 4.8l1.1-1.1a1 1 0 0 1 1.4 0z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
    </svg>
  );
}

function PinIcon() {
  return (
    <svg width="12" height="13" viewBox="0 0 10 12" fill="none">
      <path d="M7 0 L10 3 L7.5 5.5 L7.5 8 L5 11 L5 5.5 L2.5 3 Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round"/>
      <path d="M0 12 L3.5 8.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
    </svg>
  );
}


function DeleteIcon() {
  return (
    <svg width="11" height="12" viewBox="0 0 11 12" fill="none">
      <path d="M1 3h9M4 3V2h3v1M2 3l.5 7.5a.5.5 0 0 0 .5.5h5a.5.5 0 0 0 .5-.5L9 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
