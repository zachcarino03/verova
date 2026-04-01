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

export default function ProjectCard({ project, onClick, onDelete, onRename, onPin, onArchive, onShare }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(project.title);
  const menuRef = useRef(null);
  const renameInputRef = useRef(null);

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    function handle(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [menuOpen]);

  // Focus rename input when it appears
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
        className="w-full text-left p-5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06] hover:border-white/[0.12] transition-all duration-200 group"
      >
        <div className="flex items-start justify-between gap-2 mb-3">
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
              className="flex-1 bg-white/[0.06] border border-amber-400/40 rounded-lg px-2 py-0.5 text-[#f0ece4] font-heading text-base outline-none focus:border-amber-400/70 transition-colors"
            />
          ) : (
            <h3 className="font-heading text-[#f0ece4] text-base leading-snug line-clamp-2 group-hover:text-amber-400/90 transition-colors">
              {project.title}
              {project.pinned && (
                <span className="ml-1.5 inline-block align-middle opacity-50">
                  <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor" className="text-amber-400 inline">
                    <path d="M8.5 1.5 C8.5 1.5 10.5 3.5 10.5 5.5 C10.5 6.5 9.5 7 9 7.5 L9 9 L6 12 L6 9 C5 9 3 8 2 7 C1 6 1.5 4 2.5 3 L4 1.5 Z" />
                  </svg>
                </span>
              )}
            </h3>
          )}
          <span className={[
            'shrink-0 px-2 py-0.5 rounded-full text-[10px] font-body',
            project.status === 'completed'
              ? 'bg-green-400/10 text-green-400/60'
              : 'bg-amber-400/10 text-amber-400/60',
          ].join(' ')}>
            {project.status === 'completed' ? 'done' : 'in progress'}
          </span>
        </div>

        {project.preview ? (
          <p className="font-body text-xs text-white/25 leading-relaxed line-clamp-3">
            {project.preview}
          </p>
        ) : (
          <p className="font-body text-xs text-white/15 italic">no content yet</p>
        )}

        <div className="flex items-center justify-between mt-4">
          <span className="font-body text-[10px] text-white/20 capitalize">
            {project.document_type}
          </span>
          <span className="font-body text-[10px] text-white/20">
            {formatTimeAgo(project.updated_at)}
          </span>
        </div>
      </button>

      {/* ⋮ menu button — appears on hover */}
      <div ref={menuRef} className="absolute top-3 right-3">
        <button
          onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
          aria-label="Project options"
          className="w-6 h-6 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 text-white/30 hover:text-white/60 hover:bg-white/[0.06]"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <circle cx="7" cy="3" r="1.1" fill="currentColor"/>
            <circle cx="7" cy="7" r="1.1" fill="currentColor"/>
            <circle cx="7" cy="11" r="1.1" fill="currentColor"/>
          </svg>
        </button>

        {menuOpen && (
          <div className="absolute right-0 top-7 z-50 w-44 bg-[#13131e] border border-white/[0.08] rounded-xl shadow-xl overflow-hidden py-1">
            <MenuItem
              icon={<ShareIcon />}
              label="Share"
              onClick={() => { setMenuOpen(false); onShare(project.id); }}
            />
            <MenuItem
              icon={<RenameIcon />}
              label="Rename"
              onClick={() => { setMenuOpen(false); setRenameValue(project.title); setIsRenaming(true); }}
            />
            <div className="my-1 border-t border-white/[0.06]" />
            <MenuItem
              icon={<PinIcon />}
              label={project.pinned ? 'Unpin' : 'Pin'}
              onClick={() => { setMenuOpen(false); onPin(project.id, !project.pinned); }}
            />
            <MenuItem
              icon={<ArchiveIcon />}
              label="Archive"
              onClick={() => { setMenuOpen(false); onArchive(project.id); }}
            />
            <MenuItem
              icon={<DeleteIcon />}
              label="Delete"
              danger
              onClick={() => { setMenuOpen(false); onDelete(project.id); }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger }) {
  return (
    <button
      onClick={onClick}
      className={[
        'w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-body transition-colors',
        danger
          ? 'text-red-400/70 hover:bg-red-400/[0.06] hover:text-red-400'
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
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
      <path d="M9 1 L13 5 L10 8 L10 11 L7 14 L7 8 L4 5 Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
      <path d="M2 12 L5 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
    </svg>
  );
}

function ArchiveIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
      <rect x="1" y="2" width="12" height="3" rx="1" stroke="currentColor" strokeWidth="1.2"/>
      <path d="M2 5v6a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
      <path d="M5.5 8.5h3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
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
