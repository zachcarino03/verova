import { useEffect, useRef, useState, useCallback } from 'react';
import { updateProfileKey } from '../api';

const SECTIONS = [
  { key: 'style_overrides', label: 'Style rules',   icon: '📌' },
  { key: 'style_markers',   label: 'Writing style', icon: '✒️' },
  { key: 'tone',            label: 'Tone',          icon: '🗣️' },
  { key: 'raw_quotes',      label: 'Their words',   icon: '✍️' },
  { key: 'traits',          label: 'Traits',        icon: '🧠' },
  { key: 'experiences',     label: 'Experiences',   icon: '💡' },
  { key: 'values',          label: 'Values',        icon: '❤️' },
  { key: 'goals',           label: 'Goals',         icon: '🎯' },
];

// How many items to show before "show more"
const DISPLAY_LIMITS = { style_overrides: 8, style_markers: 6, traits: 10, experiences: 8, values: 8, goals: 8, raw_quotes: 6 };

/**
 * Collapsible profile sidebar showing what Verova knows about the user.
 * Tags animate in when they first appear.
 *
 * Props:
 *   profile  - object from App state
 *   isOpen   - boolean
 *   onClose  - callback
 */
export default function ProfileSidebar({ profile, isOpen, onClose, onProfileUpdate }) {
  const prevProfileRef = useRef({});
  const [newKeys, setNewKeys] = useState(new Set());
  const [expandedSections, setExpandedSections] = useState({});
  const [editMode, setEditMode] = useState(false);
  const [localProfile, setLocalProfile] = useState(profile);

  // Keep localProfile in sync with prop unless we're mid-edit
  useEffect(() => {
    if (!editMode) setLocalProfile(profile);
  }, [profile, editMode]);

  const handleDeleteItem = useCallback(async (key, item) => {
    const current = localProfile[key];
    let updated;
    if (Array.isArray(current)) {
      updated = current.filter(v => v !== item);
    } else {
      updated = null; // delete single-value key
    }
    const next = { ...localProfile, [key]: updated };
    setLocalProfile(next);
    try {
      const res = await updateProfileKey(key, updated);
      onProfileUpdate?.(res.profile);
    } catch (err) {
      console.error('[profile delete item]', err);
      setLocalProfile(localProfile); // revert on error
    }
  }, [localProfile, onProfileUpdate]);

  const toggleExpand = (key) =>
    setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }));

  // Track which tags are newly added so we can animate them in
  useEffect(() => {
    const prev = prevProfileRef.current;
    const discovered = new Set();

    for (const { key } of SECTIONS) {
      const prevVal = prev[key];
      const nextVal = profile[key];

      if (!nextVal) continue;

      if (Array.isArray(nextVal)) {
        const prevArr = Array.isArray(prevVal) ? prevVal : [];
        for (const item of nextVal) {
          if (!prevArr.includes(item)) discovered.add(`${key}:${item}`);
        }
      } else if (nextVal !== prevVal) {
        discovered.add(`${key}:${nextVal}`);
      }
    }

    if (discovered.size > 0) {
      setNewKeys(prev => new Set([...prev, ...discovered]));
      // Clear "new" status after animation completes
      setTimeout(() => {
        setNewKeys(prev => {
          const next = new Set(prev);
          for (const k of discovered) next.delete(k);
          return next;
        });
      }, 800);
    }

    prevProfileRef.current = { ...profile };
  }, [profile]);

  const hasAnyData = SECTIONS.some(({ key }) => {
    const val = localProfile[key];
    return val && (Array.isArray(val) ? val.length > 0 : true);
  });

  return (
    <>
      {/* Backdrop — mobile only */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-20 md:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar panel */}
      <aside
        className={[
          'fixed top-0 right-0 h-full w-72 bg-[#0d0d18] border-l border-white/[0.06]',
          'z-30 flex flex-col transition-transform duration-300 ease-out',
          isOpen ? 'translate-x-0' : 'translate-x-full',
        ].join(' ')}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-heading text-base text-[#f0ece4]">what verova knows</h2>
            <p className="text-[10px] text-white/25 font-body mt-0.5">builds as you talk</p>
          </div>
          <div className="flex items-center gap-2">
            {hasAnyData && (
              <button
                onClick={() => setEditMode(v => !v)}
                className={[
                  'px-2.5 py-1 rounded-full text-[10px] font-body transition-all duration-200',
                  editMode
                    ? 'bg-amber-400/15 text-amber-400/80 border border-amber-400/25'
                    : 'text-white/25 hover:text-white/50 hover:bg-white/[0.05]',
                ].join(' ')}
              >
                {editMode ? 'done' : 'edit'}
              </button>
            )}
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-full flex items-center justify-center text-white/30 hover:text-white/60 hover:bg-white/[0.06] transition-all duration-200"
              aria-label="Close sidebar"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 scrollbar-hide">
          {!hasAnyData ? (
            <div className="flex flex-col items-center justify-center h-full text-center pb-16 select-none">
              <p className="font-heading text-lg text-white/10">still listening...</p>
              <p className="font-body text-xs text-white/15 mt-2 leading-relaxed max-w-[160px]">
                profile fills in as the conversation deepens
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {SECTIONS.map(({ key, label, icon }) => {
                const val = localProfile[key];
                if (!val || (Array.isArray(val) && val.length === 0)) return null;

                return (
                  <section key={key}>
                    <h3 className="font-body text-[10px] uppercase tracking-widest text-white/25 mb-2.5 flex items-center gap-1.5">
                      <span>{icon}</span>
                      {label}
                    </h3>

                    {/* Tone is a single string */}
                    {key === 'tone' && typeof val === 'string' && (
                      <Tag tagKey={`${key}:${val}`} isNew={newKeys.has(`${key}:${val}`)} editMode={editMode} onDelete={() => handleDeleteItem(key, val)}>
                        {val}
                      </Tag>
                    )}

                    {/* Arrays: traits, experiences, values, goals, raw_quotes */}
                    {Array.isArray(val) && (() => {
                      const limit = DISPLAY_LIMITS[key] ?? val.length;
                      const isExpanded = expandedSections[key];
                      const visible = isExpanded ? val : val.slice(0, limit);
                      const hidden = val.length - limit;
                      return (
                        <>
                          <div className={key === 'raw_quotes' ? 'space-y-2' : 'flex flex-wrap gap-1.5'}>
                            {visible.map((item, i) => (
                              key === 'raw_quotes' ? (
                                <Quote key={i} tagKey={`${key}:${item}`} isNew={newKeys.has(`${key}:${item}`)} editMode={editMode} onDelete={() => handleDeleteItem(key, item)}>
                                  {item}
                                </Quote>
                              ) : (
                                <Tag key={i} tagKey={`${key}:${item}`} isNew={newKeys.has(`${key}:${item}`)} editMode={editMode} onDelete={() => handleDeleteItem(key, item)}>
                                  {item}
                                </Tag>
                              )
                            ))}
                          </div>
                          {hidden > 0 && (
                            <button
                              onClick={() => toggleExpand(key)}
                              className="mt-1.5 text-[10px] font-body text-white/25 hover:text-white/50 transition-colors"
                            >
                              {isExpanded ? 'show less' : `+${hidden} more`}
                            </button>
                          )}
                        </>
                      );
                    })()}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function Tag({ children, isNew, editMode, onDelete }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!isNew || !ref.current) return;
    ref.current.classList.remove('opacity-0', 'scale-90');
  }, [isNew]);

  return (
    <span
      ref={ref}
      className={[
        'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-body',
        'bg-white/[0.05] text-white/50 border border-white/[0.06]',
        'transition-all duration-500 ease-out',
        isNew ? 'opacity-0 scale-90' : '',
      ].join(' ')}
    >
      {children}
      {editMode && (
        <button
          onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
          className="ml-0.5 text-white/25 hover:text-red-400/70 transition-colors"
          aria-label="Remove"
        >
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
            <path d="M1 1l6 6M7 1L1 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
        </button>
      )}
    </span>
  );
}

function Quote({ children, isNew, editMode, onDelete }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!isNew || !ref.current) return;
    ref.current.classList.remove('opacity-0', 'translate-y-1');
  }, [isNew]);

  return (
    <blockquote
      ref={ref}
      className={[
        'flex items-start gap-2 pl-3 border-l-2 border-amber-400/30 text-xs font-body text-white/40 italic leading-relaxed',
        'transition-all duration-500 ease-out',
        isNew ? 'opacity-0 translate-y-1' : '',
      ].join(' ')}
    >
      <span className="flex-1">"{children}"</span>
      {editMode && (
        <button
          onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
          className="shrink-0 mt-0.5 text-white/20 hover:text-red-400/70 transition-colors not-italic"
          aria-label="Remove"
        >
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
            <path d="M1 1l6 6M7 1L1 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
        </button>
      )}
    </blockquote>
  );
}
