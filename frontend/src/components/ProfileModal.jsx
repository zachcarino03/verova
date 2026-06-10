import { useEffect, useRef, useState, useCallback } from 'react';
import { updateProfileKey } from '../api';

const SECTIONS = [
  { key: 'style_overrides', label: 'style rules',   icon: '📌' },
  { key: 'tone',            label: 'tone',          icon: '🗣️' },
  { key: 'style_markers',   label: 'writing style', icon: '✒️' },
  { key: 'raw_quotes',      label: 'their words',   icon: '✍️' },
  { key: 'traits',          label: 'traits',        icon: '🧠' },
  { key: 'experiences',     label: 'experiences',   icon: '💡' },
  { key: 'values',          label: 'values',        icon: '❤️' },
  { key: 'goals',           label: 'goals',         icon: '🎯' },
];

const DISPLAY_LIMITS = { style_overrides: 8, style_markers: 6, traits: 10, experiences: 8, values: 8, goals: 8, raw_quotes: 6 };

export default function ProfileModal({ profile, isOpen, onClose, onProfileUpdate }) {
  const [editMode, setEditMode]         = useState(false);
  const [localProfile, setLocalProfile] = useState(profile);
  const [expandedSections, setExpandedSections] = useState({});
  const [visible, setVisible]           = useState(false);
  const isLight = document.documentElement.classList.contains('light');

  useEffect(() => {
    if (!editMode) setLocalProfile(profile);
  }, [profile, editMode]);

  // Stagger entrance
  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
    } else {
      setVisible(false);
      setEditMode(false);
    }
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  const handleDeleteItem = useCallback(async (key, item) => {
    const current = localProfile[key];
    const updated = Array.isArray(current) ? current.filter(v => v !== item) : null;
    const next = { ...localProfile, [key]: updated };
    setLocalProfile(next);
    try {
      const res = await updateProfileKey(key, updated);
      onProfileUpdate?.(res.profile);
    } catch {
      setLocalProfile(localProfile);
    }
  }, [localProfile, onProfileUpdate]);

  const toggleExpand = (key) =>
    setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }));

  const hasAnyData = SECTIONS.some(({ key }) => {
    const val = localProfile[key];
    return val && (Array.isArray(val) ? val.length > 0 : true);
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9990] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          background: isLight ? 'rgba(245,241,234,0.8)' : 'rgba(0,0,0,0.75)',
          backdropFilter: 'blur(12px)',
          opacity: visible ? 1 : 0,
        }}
        onClick={onClose}
      />

      {/* Card */}
      <div
        className="relative z-10 flex flex-col transition-all duration-400"
        style={{
          width: 'min(600px, calc(100vw - 32px))',
          maxHeight: 'calc(100vh - 80px)',
          background: isLight ? '#ffffff' : '#0c0c18',
          border: isLight ? '1px solid rgba(0,0,0,0.08)' : '1px solid rgba(255,255,255,0.08)',
          borderRadius: 24,
          boxShadow: isLight ? '0 40px 100px rgba(0,0,0,0.15)' : '0 40px 100px rgba(0,0,0,0.95)',
          opacity: visible ? 1 : 0,
          transform: visible ? 'translateY(0) scale(1)' : 'translateY(16px) scale(0.97)',
        }}
      >
        {/* Amber accent line */}
        <div style={{ height: 2, background: 'linear-gradient(90deg, transparent, rgba(245,166,35,0.6), transparent)', borderRadius: '24px 24px 0 0' }} />

        {/* Header */}
        <div
          className="flex items-center justify-between px-7 py-5 shrink-0"
          style={{ borderBottom: isLight ? '1px solid rgba(0,0,0,0.06)' : '1px solid rgba(255,255,255,0.06)' }}
        >
          <div>
            <h2 className="font-heading text-xl tracking-[-0.02em]" style={{ color: isLight ? '#1c1714' : '#f0ece4' }}>
              what verova knows
            </h2>
            <p className="font-body text-[11px] mt-0.5" style={{ color: isLight ? 'rgba(28,23,20,0.35)' : 'rgba(255,255,255,0.25)' }}>
              builds as you talk
            </p>
          </div>
          <div className="flex items-center gap-2">
            {hasAnyData && (
              <button
                onClick={() => setEditMode(v => !v)}
                className="px-3 py-1.5 rounded-full font-body text-xs transition-all duration-200"
                style={editMode ? {
                  background: 'rgba(245,166,35,0.12)',
                  color: 'rgba(245,166,35,0.85)',
                  border: '1px solid rgba(245,166,35,0.25)',
                } : {
                  background: 'none',
                  color: isLight ? 'rgba(28,23,20,0.35)' : 'rgba(255,255,255,0.3)',
                  border: isLight ? '1px solid rgba(0,0,0,0.08)' : '1px solid rgba(255,255,255,0.08)',
                }}
              >
                {editMode ? 'done' : 'edit'}
              </button>
            )}
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200"
              style={{ background: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)', color: isLight ? 'rgba(28,23,20,0.4)' : 'rgba(255,255,255,0.4)' }}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-7 py-6 scrollbar-hide">
          {!hasAnyData ? (
            <div className="flex flex-col items-center justify-center py-16 text-center select-none">
              <p className="font-heading text-2xl mb-2" style={{ color: isLight ? 'rgba(28,23,20,0.12)' : 'rgba(255,255,255,0.08)' }}>
                still listening...
              </p>
              <p className="font-body text-sm" style={{ color: isLight ? 'rgba(28,23,20,0.25)' : 'rgba(255,255,255,0.18)' }}>
                profile fills in as the conversation deepens
              </p>
            </div>
          ) : (
            <div className="space-y-7">
              {SECTIONS.map(({ key, label, icon }, sectionIdx) => {
                const val = localProfile[key];
                if (!val || (Array.isArray(val) && val.length === 0)) return null;

                const limit = DISPLAY_LIMITS[key] ?? (Array.isArray(val) ? val.length : 1);
                const isExpanded = expandedSections[key];
                const items = Array.isArray(val) ? (isExpanded ? val : val.slice(0, limit)) : [val];
                const hiddenCount = Array.isArray(val) ? Math.max(0, val.length - limit) : 0;

                return (
                  <section
                    key={key}
                    className="transition-all duration-500"
                    style={{
                      opacity: visible ? 1 : 0,
                      transform: visible ? 'translateY(0)' : 'translateY(10px)',
                      transitionDelay: `${sectionIdx * 60}ms`,
                    }}
                  >
                    <h3
                      className="font-body text-[10px] uppercase tracking-widest mb-3 flex items-center gap-2"
                      style={{ color: isLight ? 'rgba(28,23,20,0.3)' : 'rgba(255,255,255,0.22)' }}
                    >
                      <span>{icon}</span>
                      {label}
                    </h3>

                    {key === 'raw_quotes' ? (
                      <div className="space-y-2.5">
                        {items.map((item, i) => (
                          <QuoteItem key={i} isLight={isLight} editMode={editMode} onDelete={() => handleDeleteItem(key, item)}>
                            {item}
                          </QuoteItem>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {items.map((item, i) => (
                          <TagItem key={i} isLight={isLight} editMode={editMode} onDelete={() => handleDeleteItem(key, item)}>
                            {item}
                          </TagItem>
                        ))}
                      </div>
                    )}

                    {hiddenCount > 0 && (
                      <button
                        onClick={() => toggleExpand(key)}
                        className="mt-2 font-body text-[11px] transition-colors"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: isLight ? 'rgba(28,23,20,0.3)' : 'rgba(255,255,255,0.25)' }}
                      >
                        {isExpanded ? 'show less' : `+${hiddenCount} more`}
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function TagItem({ children, isLight, editMode, onDelete }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 font-body text-xs rounded-full px-3 py-1.5 transition-all duration-200"
      style={{
        background: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)',
        border: isLight ? '1px solid rgba(0,0,0,0.08)' : '1px solid rgba(255,255,255,0.08)',
        color: isLight ? 'rgba(28,23,20,0.65)' : 'rgba(255,255,255,0.55)',
      }}
    >
      {children}
      {editMode && (
        <button
          onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
          className="transition-colors"
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: isLight ? 'rgba(28,23,20,0.25)' : 'rgba(255,255,255,0.2)', padding: 0, display: 'flex' }}
          onMouseEnter={e => e.currentTarget.style.color = 'rgba(248,113,113,0.7)'}
          onMouseLeave={e => e.currentTarget.style.color = isLight ? 'rgba(28,23,20,0.25)' : 'rgba(255,255,255,0.2)'}
        >
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
            <path d="M1 1l6 6M7 1L1 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
        </button>
      )}
    </span>
  );
}

function QuoteItem({ children, isLight, editMode, onDelete }) {
  return (
    <blockquote
      className="flex items-start gap-3 pl-4 font-body text-sm italic leading-relaxed"
      style={{
        borderLeft: '2px solid rgba(245,166,35,0.35)',
        color: isLight ? 'rgba(28,23,20,0.5)' : 'rgba(255,255,255,0.38)',
      }}
    >
      <span className="flex-1">"{children}"</span>
      {editMode && (
        <button
          onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
          className="shrink-0 mt-0.5 not-italic transition-colors"
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: isLight ? 'rgba(28,23,20,0.2)' : 'rgba(255,255,255,0.18)', padding: 0, display: 'flex' }}
          onMouseEnter={e => e.currentTarget.style.color = 'rgba(248,113,113,0.7)'}
          onMouseLeave={e => e.currentTarget.style.color = isLight ? 'rgba(28,23,20,0.2)' : 'rgba(255,255,255,0.18)'}
        >
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
            <path d="M1 1l6 6M7 1L1 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
        </button>
      )}
    </blockquote>
  );
}
