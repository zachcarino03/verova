import { useState, useRef, useEffect, useCallback } from 'react';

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

const TINT_MAP = {
  essay: 'ds-tint-purple',
  'cover letter': 'ds-tint-blue',
  bio: 'ds-tint-yellow',
  resume: 'ds-tint-green',
  'email response': '',
  rewrite: 'ds-tint-pink',
  other: '',
};

export default function ProjectCard({ project, onClick, onDelete, onRename, onPin, onShare, isPro }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(project.title);
  const menuRef = useRef(null);
  const renameInputRef = useRef(null);
  const longPressTimer = useRef(null);
  const longPressActive = useRef(false);
  const isLight = document.documentElement.classList.contains('light');

  useEffect(() => {
    if (!menuOpen) return;
    function handle(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', handle);
    document.addEventListener('touchstart', handle);
    return () => {
      document.removeEventListener('mousedown', handle);
      document.removeEventListener('touchstart', handle);
    };
  }, [menuOpen]);

  const handleTouchStart = useCallback(() => {
    longPressActive.current = false;
    longPressTimer.current = setTimeout(() => {
      longPressActive.current = true;
      setMenuOpen(true);
    }, 500);
  }, []);

  const handleTouchEnd = useCallback(() => {
    clearTimeout(longPressTimer.current);
  }, []);

  const handleTouchMove = useCallback(() => {
    clearTimeout(longPressTimer.current);
  }, []);

  useEffect(() => {
    if (isRenaming) renameInputRef.current?.select();
  }, [isRenaming]);

  function submitRename() {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== project.title) onRename(project.id, trimmed);
    setIsRenaming(false);
  }

  const tintClass = TINT_MAP[project.document_type] || '';

  return (
    <div
      className={`ds-card ${tintClass}`}
      style={{ position: 'relative', cursor: 'pointer' }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchMove={handleTouchMove}
      onClick={isRenaming ? undefined : () => {
        if (longPressActive.current) { longPressActive.current = false; return; }
        onClick();
      }}
    >
      {/* Pinned amber left-edge accent */}
      {project.pinned && (
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '3px', background: 'var(--ds-amber)', borderRadius: 'var(--ds-r-lg) 0 0 var(--ds-r-lg)', opacity: 0.7 }} />
      )}

      {/* Card head — type label + menu button */}
      <div className="ds-card-head">
        <span className="ds-card-type" style={{ textTransform: 'capitalize' }}>
          {project.document_type || 'project'}
        </span>
        <div ref={menuRef} style={{ position: 'relative', marginLeft: 'auto' }}>
          <button
            onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
            aria-label="Project options"
            className="ds-card-menu"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <circle cx="7" cy="2.5" r="1.1" fill="currentColor"/>
              <circle cx="7" cy="7" r="1.1" fill="currentColor"/>
              <circle cx="7" cy="11.5" r="1.1" fill="currentColor"/>
            </svg>
          </button>

          {menuOpen && (
            <div onClick={e => e.stopPropagation()} className={`absolute right-0 top-7 z-50 w-44 rounded-xl shadow-xl overflow-hidden py-1 border ${isLight ? 'bg-white border-black/[0.08] shadow-black/10' : 'bg-[#13131e] border-white/[0.08]'}`}>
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

      {/* Title */}
      <div style={{ marginBottom: '10px' }}>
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
            style={{ width: '100%', background: 'var(--ds-surface)', border: '1px solid var(--ds-amber)', borderRadius: '8px', padding: '4px 8px', color: 'var(--ds-ink)', fontFamily: 'var(--ds-font-display)', fontSize: '1.05rem', outline: 'none' }}
          />
        ) : (
          <h3 style={{ fontFamily: 'var(--ds-font-display)', color: 'var(--ds-ink)', fontSize: '1.15rem', lineHeight: 1.25, letterSpacing: '-0.01em', margin: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {project.title}
          </h3>
        )}
      </div>

      {/* Preview text */}
      <p className="ds-card-preview">
        {project.preview || <em style={{ opacity: 0.4 }}>no content yet</em>}
      </p>

      {/* Meta row — status + time */}
      <div className="ds-card-meta">
        <span className="ds-card-status">
          <span className={`ds-status-dot${project.status === 'completed' ? ' live' : ' draft'}`} />
          {project.status === 'completed' ? 'done' : 'in progress'}
        </span>
        {project.pinned && (
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--ds-amber)', fontSize: '11px', opacity: 0.75 }}>
            <svg width="8" height="9" viewBox="0 0 10 12" fill="currentColor">
              <path d="M7 0 L10 3 L7.5 5.5 L7.5 8 L5 11 L5 5.5 L2.5 3 Z"/>
              <path d="M0 12 L3.5 8.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none"/>
            </svg>
            pinned
          </span>
        )}
        <span style={{ marginLeft: 'auto', fontSize: '11px', color: 'var(--ds-ink-4)' }}>
          {formatTimeAgo(project.updated_at)}
        </span>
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
