import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserButton, useUser } from '@clerk/clerk-react';
import { fetchProjects, createProject, deleteProject, fetchSubscription, updateProjectFields, shareProject, fetchMe, dismissArchiveNotice } from '../api';
import ProjectCard from './ProjectCard';
import NewProjectModal from './NewProjectModal';
import OnboardingTour from './OnboardingTour';
import Skeleton from './Skeleton';

function useTheme() {
  const [isLight, setIsLight] = useState(() => document.documentElement.classList.contains('light'));
  const toggle = () => {
    const next = !document.documentElement.classList.contains('light');
    document.documentElement.classList.toggle('light', next);
    localStorage.setItem('verova_theme', next ? 'light' : 'dark');
    setIsLight(next);
  };
  return { isLight, toggle };
}

function getLocalPrice() {
  const locale = navigator.language;
  if (locale.startsWith('vi')) return '299.000 ₫/tháng';
  if (locale.startsWith('ph') || locale === 'en-PH') return '₱680/month';
  return '$10/month';
}

const DOC_TYPES = ['essay', 'cover letter', 'bio', 'resume', 'email response', 'rewrite', 'other'];

export default function HomePage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState('new');
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showTour, setShowTour] = useState(() => !localStorage.getItem('verova_tour_done'));
  const [isPro, setIsPro] = useState(false);
  const [subscription, setSubscription] = useState({ plan: 'free', current_period_ends_at: null });
  const [pinLimitReached, setPinLimitReached] = useState(false);
  const [showArchiveBanner, setShowArchiveBanner] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackType, setFeedbackType] = useState('suggestion');
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [profileData, setProfileData] = useState(null);

  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 640);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState('home'); // 'home' | 'pinned'
  const mobileSearchRef = useRef(null);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const navigate = useNavigate();
  const { isLight, toggle: toggleTheme } = useTheme();
  const { user } = useUser();

  const drafts = projects.filter(p => p.status !== 'completed');
  const finished = projects.filter(p => p.status === 'completed');

  const profileDepth = useMemo(() => {
    if (!profileData) return 0;
    const traitCount = profileData.trait_count || 0;
    const convoCount = profileData.conversation_count || 0;
    return Math.min(100, Math.round(traitCount * 5 + convoCount * 2));
  }, [profileData]);

  const filteredProjects = useMemo(() => {
    let result = projects;
    if (activeFilter === 'draft') result = result.filter(p => p.status !== 'completed');
    else if (activeFilter === 'finished') result = result.filter(p => p.status === 'completed');
    else if (activeFilter !== 'all') result = result.filter(p => p.document_type === activeFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(p =>
        p.title.toLowerCase().includes(q) ||
        (p.preview || '').toLowerCase().includes(q)
      );
    }
    return result;
  }, [projects, activeFilter, searchQuery]);

  const handleDelete = async (id) => {
    if (!window.confirm("delete this project? this can't be undone")) return;
    try {
      await deleteProject(id);
      setProjects(prev => prev.filter(p => p.id !== id));
    } catch (err) {
      console.error('[delete project error]', err);
    }
  };

  const handleRename = async (id, newTitle) => {
    try {
      const updated = await updateProjectFields(id, { title: newTitle });
      setProjects(prev => prev.map(p => p.id === id ? { ...p, title: updated.title } : p));
    } catch (err) {
      console.error('[rename project error]', err);
    }
  };

  const handlePin = async (id, pinned) => {
    if (pinned) {
      const pinnedCount = projects.filter(p => p.pinned && p.id !== id).length;
      if (pinnedCount >= 3) {
        setPinLimitReached(true);
        setTimeout(() => setPinLimitReached(false), 2500);
        return;
      }
    }
    try {
      await updateProjectFields(id, { pinned });
      setProjects(prev => {
        const updated = prev.map(p => p.id === id ? { ...p, pinned } : p);
        return [...updated].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
      });
    } catch (err) {
      console.error('[pin project error]', err);
    }
  };

  const handleShare = async (id) => {
    try {
      const { token } = await shareProject(id);
      const url = `${window.location.origin}/shared/${token}`;
      await navigator.clipboard.writeText(url);
      alert('share link copied to clipboard!');
    } catch (err) {
      console.error('[share project error]', err);
    }
  };

  useEffect(() => {
    Promise.all([fetchProjects(), fetchSubscription(), fetchMe()])
      .then(([p, sub, me]) => {
        setProjects(p);
        const pro = sub.plan === 'pro';
        setIsPro(pro);
        setSubscription(sub);
        // Persist pro status so App.jsx can apply the gold theme before next render
        if (pro) {
          localStorage.setItem('verova_is_pro', '1');
          if (!localStorage.getItem('verova_theme')) document.documentElement.classList.add('gold');
        } else {
          localStorage.removeItem('verova_is_pro');
          document.documentElement.classList.remove('gold');
        }
        setProfileData(me);
        if (me.show_archive_notice) setShowArchiveBanner(true);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const handleDismissArchiveBanner = async () => {
    setShowArchiveBanner(false);
    try { await dismissArchiveNotice(); } catch {}
  };

  const handleFeedbackSend = () => {
    if (!feedbackText.trim()) return;
    const subject = encodeURIComponent(`[verova ${feedbackType}] feedback`);
    const body = encodeURIComponent(`type: ${feedbackType}\n\n${feedbackText.trim()}`);
    window.open(`mailto:verova.info@gmail.com?subject=${subject}&body=${body}`);
    setFeedbackSent(true);
    setTimeout(() => {
      setShowFeedbackModal(false);
      setFeedbackSent(false);
      setFeedbackText('');
      setFeedbackType('suggestion');
    }, 1800);
  };

  const handleCreate = async ({ title, document_type }) => {
    try {
      const project = await createProject({ title, document_type });
      navigate(`/project/${project.id}`);
    } catch (err) {
      if (err?.message?.includes('403')) {
        setShowModal(false);
        setShowUpgradeModal(true);
      } else {
        throw err;
      }
    }
  };

  // ── Mobile homepage ───────────────────────────────────────────
  const formatTimeAgo = (dateStr) => {
    if (!dateStr) return '';
    const diff = (Date.now() - new Date(dateStr)) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
    return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const TYPE_COLORS = {
    'essay': '#5b8af5', 'cover letter': '#ef5350', 'bio': '#26a69a',
    'resume': '#f5a623', 'email response': '#ab47bc', 'rewrite': '#ff7043', 'other': '#78909c',
  };
  const TYPE_ABBR = {
    'essay': 'ES', 'cover letter': 'CL', 'bio': 'BIO',
    'resume': 'RÉS', 'email response': 'EM', 'rewrite': 'RW', 'other': '…',
  };

  const mobileProjects = mobileTab === 'pinned'
    ? projects.filter(p => p.pinned)
    : projects;

  const mobileFiltered = useMemo(() => {
    if (!searchQuery.trim()) return mobileProjects;
    const q = searchQuery.toLowerCase();
    return projects.filter(p =>
      p.title.toLowerCase().includes(q) || (p.preview || '').toLowerCase().includes(q)
    );
  }, [searchQuery, mobileProjects, projects]);

  if (isMobile) {
    return (
      <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--ds-bg)', overflow: 'hidden' }}>
        {/* Modals (shared with desktop) */}
        {showModal && <NewProjectModal initialTab={modalInitialTab} onClose={() => setShowModal(false)} onCreate={handleCreate} />}
        {showTour && <OnboardingTour onDone={() => { localStorage.setItem('verova_tour_done', '1'); setShowTour(false); }} />}

        {/* Search overlay */}
        {mobileSearchOpen && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 100, background: 'var(--ds-bg)', display: 'flex', flexDirection: 'column' }}>
            {/* Search header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: '1px solid var(--ds-line)' }}>
              <button
                onClick={() => { setMobileSearchOpen(false); setSearchQuery(''); }}
                style={{ background: 'none', border: 'none', color: 'var(--ds-ink-2)', cursor: 'pointer', padding: 4, display: 'grid', placeItems: 'center', flexShrink: 0 }}
              >
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                  <path d="M13 16L7 10l6-6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
              <input
                ref={mobileSearchRef}
                autoFocus
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search projects..."
                style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 17, color: 'var(--ds-ink)', fontFamily: 'inherit' }}
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', color: 'var(--ds-ink-3)', cursor: 'pointer', padding: 4 }}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                </button>
              )}
            </div>

            {/* Filter chips */}
            <div style={{ display: 'flex', gap: 8, padding: '12px 16px', overflowX: 'auto', scrollbarWidth: 'none', borderBottom: '1px solid var(--ds-line)', flexShrink: 0 }}>
              {['all', ...DOC_TYPES].map(f => (
                <button
                  key={f}
                  onClick={() => setActiveFilter(f)}
                  style={{
                    flexShrink: 0, padding: '6px 14px', borderRadius: 20,
                    border: `1px solid ${activeFilter === f ? 'var(--ds-amber)' : 'var(--ds-line)'}`,
                    background: activeFilter === f ? 'rgba(245,166,35,0.12)' : 'var(--ds-surface)',
                    color: activeFilter === f ? 'var(--ds-amber)' : 'var(--ds-ink-2)',
                    fontSize: 13, fontFamily: 'inherit', cursor: 'pointer', textTransform: 'capitalize',
                    display: 'flex', alignItems: 'center', gap: 4,
                  }}
                >
                  {f} {activeFilter === f && f !== 'all' && <span>▾</span>}
                </button>
              ))}
            </div>

            {/* Results */}
            <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
              {mobileFiltered.length === 0 ? (
                <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--ds-ink-3)', fontSize: 14 }}>
                  no projects found
                </div>
              ) : mobileFiltered.map(p => (
                <div
                  key={p.id}
                  onClick={() => navigate(`/project/${p.id}`)}
                  style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderBottom: '1px solid var(--ds-line)', cursor: 'pointer' }}
                >
                  <div style={{ width: 36, height: 36, borderRadius: 8, background: TYPE_COLORS[p.document_type] || '#78909c', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: '#fff', letterSpacing: '0.05em' }}>{TYPE_ABBR[p.document_type] || '…'}</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 15, color: 'var(--ds-ink)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title || 'untitled'}</p>
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--ds-ink-3)', marginTop: 2 }}>{p.document_type} · {formatTimeAgo(p.updated_at)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Top search bar ── */}
        <div style={{ padding: '12px 16px', flexShrink: 0 }}>
          <div
            onClick={() => setMobileSearchOpen(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 12,
              background: 'var(--ds-surface)', borderRadius: 28, padding: '10px 16px',
              border: '1px solid var(--ds-line)', cursor: 'pointer',
            }}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" style={{ color: 'var(--ds-ink-3)', flexShrink: 0 }}>
              <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4"/>
              <path d="M12.5 12.5L16 16" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
            </svg>
            <span style={{ flex: 1, fontSize: 15, color: 'var(--ds-ink-3)', userSelect: 'none' }}>Search projects</span>
            <UserButton appearance={{ elements: { avatarBox: 'w-7 h-7' } }} />
          </div>
        </div>

        {/* ── Sort row ── */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 16px 10px', flexShrink: 0 }}>
          <span style={{ fontSize: 13, color: 'var(--ds-ink-3)', display: 'flex', alignItems: 'center', gap: 4 }}>
            {mobileTab === 'pinned' ? 'Pinned' : 'All projects'}
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </span>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" style={{ color: 'var(--ds-ink-3)' }}>
            <rect x="2" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3"/>
            <rect x="11" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3"/>
            <rect x="2" y="11" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3"/>
            <rect x="11" y="11" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.3"/>
          </svg>
        </div>

        {/* ── Project grid ── */}
        <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
          {loading ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, background: 'var(--ds-line)' }}>
              {[...Array(6)].map((_, i) => (
                <div key={i} style={{ background: 'var(--ds-bg)', height: 160 }} className="skeleton-shimmer" />
              ))}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, background: 'var(--ds-line)' }}>
              {/* New project card */}
              <div
                onClick={() => { setModalInitialTab('new'); setShowModal(true); }}
                style={{ background: 'var(--ds-bg)', padding: '14px', cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', minHeight: 140, gap: 8 }}
              >
                <div style={{ width: 44, height: 44, borderRadius: 22, border: '1.5px dashed var(--ds-line)', display: 'grid', placeItems: 'center', color: 'var(--ds-ink-3)' }}>
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M9 3v12M3 9h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
                </div>
                <span style={{ fontSize: 12, color: 'var(--ds-ink-3)', fontFamily: 'inherit' }}>New project</span>
              </div>

              {/* Project cards */}
              {mobileFiltered.map(p => {
                const color = TYPE_COLORS[p.document_type] || '#78909c';
                const abbr = TYPE_ABBR[p.document_type] || '…';
                return (
                  <div
                    key={p.id}
                    onClick={() => navigate(`/project/${p.id}`)}
                    style={{ background: 'var(--ds-bg)', cursor: 'pointer', display: 'flex', flexDirection: 'column', minHeight: 140 }}
                  >
                    {/* Card header */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px 6px' }}>
                      <div style={{ width: 28, height: 28, borderRadius: 6, background: color, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                        <span style={{ fontSize: 7, fontWeight: 700, color: '#fff', letterSpacing: '0.05em' }}>{abbr}</span>
                      </div>
                      <span style={{ flex: 1, fontSize: 12, color: 'var(--ds-ink)', fontWeight: 500, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', lineHeight: 1.3 }}>{p.title || 'untitled'}</span>
                      <button
                        onClick={e => { e.stopPropagation(); }}
                        style={{ background: 'none', border: 'none', color: 'var(--ds-ink-4)', cursor: 'pointer', padding: '2px 4px', flexShrink: 0, fontSize: 16, lineHeight: 1 }}
                      >···</button>
                    </div>
                    {/* Thumbnail */}
                    <div style={{ flex: 1, margin: '0 6px 6px', borderRadius: 6, background: 'var(--ds-surface)', border: '1px solid var(--ds-line)', overflow: 'hidden', position: 'relative', minHeight: 90 }}>
                      {p.preview ? (
                        <div style={{ padding: '8px 10px', fontSize: 8, lineHeight: 1.6, color: 'var(--ds-ink-3)', overflow: 'hidden', height: '100%', display: '-webkit-box', WebkitLineClamp: 8, WebkitBoxOrient: 'vertical' }}>
                          {p.preview}
                        </div>
                      ) : (
                        <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <div style={{ width: 32, height: 32, borderRadius: 8, background: color + '22', display: 'grid', placeItems: 'center' }}>
                            <span style={{ fontSize: 10, fontWeight: 700, color: color }}>{abbr}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Bottom tab bar ── */}
        <div style={{ display: 'flex', borderTop: '1px solid var(--ds-line)', background: 'var(--ds-bg)', flexShrink: 0, paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {[
            { id: 'home', label: 'Home', icon: (
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none"><path d="M3 9.5L11 3l8 6.5V19a1 1 0 01-1 1H14v-5h-4v5H4a1 1 0 01-1-1V9.5z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/></svg>
            )},
            { id: 'pinned', label: 'Pinned', icon: (
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none"><path d="M11 2l2.5 5.5L19 8.5l-4 3.9 1 5.6L11 15l-5 3 1-5.6L3 8.5l5.5-1L11 2z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/></svg>
            )},
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setMobileTab(tab.id)}
              style={{
                flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                padding: '10px 0', background: 'none', border: 'none', cursor: 'pointer',
                color: mobileTab === tab.id ? 'var(--ds-amber)' : 'var(--ds-ink-3)',
                transition: 'color 0.15s',
              }}
            >
              {tab.icon}
              <span style={{ fontSize: 10, fontFamily: 'inherit' }}>{tab.label}</span>
            </button>
          ))}
          {/* New project FAB-style center button */}
          <button
            onClick={() => { setModalInitialTab('new'); setShowModal(true); }}
            style={{
              flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
              padding: '10px 0', background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--ds-ink-3)',
            }}
          >
            <div style={{ width: 40, height: 40, borderRadius: 20, background: 'var(--ds-amber)', display: 'grid', placeItems: 'center', color: '#0a0a0f', marginTop: -18, boxShadow: '0 4px 16px rgba(245,166,35,0.35)' }}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M9 3v12M3 9h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
            </div>
            <span style={{ fontSize: 10, fontFamily: 'inherit', marginTop: 2 }}>New</span>
          </button>
          {[
            { id: 'upgrade', label: isPro ? 'Pro ✦' : 'Upgrade', icon: (
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none"><circle cx="11" cy="11" r="8.5" stroke="currentColor" strokeWidth="1.4"/><path d="M11 7v4.5l3 1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
            ), action: () => setShowUpgradeModal(true) },
            { id: 'account', label: 'Account', icon: (
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none"><circle cx="11" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.4"/><path d="M3 19c0-4 3.6-7 8-7s8 3 8 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
            ), action: null },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={tab.action}
              style={{
                flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                padding: '10px 0', background: 'none', border: 'none', cursor: 'pointer',
                color: 'var(--ds-ink-3)', transition: 'color 0.15s',
              }}
            >
              {tab.id === 'account' ? <UserButton appearance={{ elements: { avatarBox: 'w-6 h-6' } }} /> : tab.icon}
              <span style={{ fontSize: 10, fontFamily: 'inherit' }}>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }
  // ── End mobile homepage ────────────────────────────────────────

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--ds-bg)', overflowX: 'hidden' }}>
      {/* Fixed floating nav island */}
      <nav className="ds-nav-island">
        <a href="https://verova.co" className="ds-nav-brand">verova</a>
        <div className="ds-nav-links ds-hide-sm">
          <button
            onClick={() => { setModalInitialTab('demos'); setShowModal(true); }}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0', color: 'var(--ds-ink-2)', fontSize: '14px', fontFamily: 'inherit', transition: 'color 0.2s' }}
            onMouseEnter={e => e.currentTarget.style.color = 'var(--ds-ink)'}
            onMouseLeave={e => e.currentTarget.style.color = 'var(--ds-ink-2)'}
          >
            demos
          </button>
          <button
            onClick={() => { localStorage.removeItem('verova_tour_done'); setShowTour(true); }}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0', color: 'var(--ds-ink-2)', fontSize: '14px', fontFamily: 'inherit', transition: 'color 0.2s' }}
            onMouseEnter={e => e.currentTarget.style.color = 'var(--ds-ink)'}
            onMouseLeave={e => e.currentTarget.style.color = 'var(--ds-ink-2)'}
          >
            how it works
          </button>
        </div>
        <div className="ds-nav-actions">
          <button
            onClick={toggleTheme}
            aria-label="Toggle theme"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ds-ink-3)', width: '32px', height: '32px', borderRadius: '50%', display: 'grid', placeItems: 'center', transition: 'color 0.2s, background 0.2s' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'var(--ds-ink)'; e.currentTarget.style.background = 'var(--ds-surface)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'var(--ds-ink-3)'; e.currentTarget.style.background = 'transparent'; }}
          >
            {isLight ? (
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4"/>
                <path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3.05 3.05l1.06 1.06M11.89 11.89l1.06 1.06M3.05 12.95l1.06-1.06M11.89 4.11l1.06-1.06" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
              </svg>
            ) : (
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                <path d="M13 8.5A6 6 0 1 1 5.5 1a4.5 4.5 0 0 0 7.5 7.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
              </svg>
            )}
          </button>
          <button onClick={() => setShowUpgradeModal(true)} className="ds-btn ds-btn-ghost" style={{ padding: '6px 14px', fontSize: '13px' }}>
            {isPro ? 'Pro ✦' : 'upgrade'}
          </button>
          <UserButton appearance={{ elements: { avatarBox: 'w-8 h-8' } }} />
        </div>
      </nav>

      {/* Content wrapper */}
      <div>
        {/* Archive notice banner */}
        {showArchiveBanner && (
          <div style={{ background: 'rgba(245,166,35,0.08)', borderBottom: '1px solid rgba(245,166,35,0.2)', padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
            <p style={{ color: 'var(--ds-amber)', opacity: 0.9, fontSize: '13.5px', lineHeight: 1.5, margin: 0 }}>
              <strong>Some projects were archived</strong> when your Pro subscription ended. Your 3 most recent projects are still active — the rest are safely stored in your archive.
            </p>
            <button
              onClick={handleDismissArchiveBanner}
              aria-label="Dismiss"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ds-amber)', opacity: 0.5, flexShrink: 0, display: 'grid', placeItems: 'center' }}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </button>
          </div>
        )}

        {/* App shell — sidebar + main */}
        <div className="ds-app-shell">
          {/* Left sidebar */}
          <aside className="ds-sidebar">
            <div className="ds-side-section">
              <h6>workspace</h6>
              <div
                className={`ds-side-link${activeFilter === 'all' ? ' active' : ''}`}
                onClick={() => setActiveFilter('all')}
              >
                All projects <span className="ds-badge">{projects.length}</span>
              </div>
              <div
                className={`ds-side-link${activeFilter === 'draft' ? ' active' : ''}`}
                onClick={() => setActiveFilter('draft')}
              >
                Drafts <span className="ds-badge">{drafts.length}</span>
              </div>
              <div
                className={`ds-side-link${activeFilter === 'finished' ? ' active' : ''}`}
                onClick={() => setActiveFilter('finished')}
              >
                Finished <span className="ds-badge">{finished.length}</span>
              </div>
            </div>

            <div className="ds-side-section">
              <h6>by type</h6>
              {DOC_TYPES.map(type => {
                const count = projects.filter(p => p.document_type === type).length;
                if (count === 0) return null;
                return (
                  <div
                    key={type}
                    className={`ds-side-link${activeFilter === type ? ' active' : ''}`}
                    onClick={() => setActiveFilter(type)}
                    style={{ textTransform: 'capitalize' }}
                  >
                    {type} <span className="ds-badge">{count}</span>
                  </div>
                );
              })}
            </div>

            <div className="ds-side-section">
              <h6>account</h6>
              <div className="ds-side-link" onClick={() => setShowUpgradeModal(true)}>
                {isPro ? (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    Pro plan <span className="ds-chip ds-chip-purple">pro</span>
                  </span>
                ) : 'upgrade'}
              </div>
              <div className="ds-side-link" onClick={() => setShowFeedbackModal(true)}>
                feedback
              </div>
            </div>
          </aside>

          {/* Main content area */}
          <main className="ds-main">
            {/* Page head */}
            <div className="ds-page-head">
              <div>
                <p className="ds-eyebrow">workspace · {user?.firstName || 'you'}</p>
                <h1>Your <em>projects.</em></h1>
                <p style={{ color: 'var(--ds-ink-3)', fontSize: '13px', marginTop: '6px' }}>
                  {projects.length} project{projects.length !== 1 ? 's' : ''}
                </p>
              </div>
              <button
                id="tour-new-project"
                className="ds-btn ds-btn-cta ds-btn-lg"
                onClick={() => { setModalInitialTab('new'); setShowModal(true); }}
              >
                + new project
              </button>
            </div>

            {/* Profile strip */}
            {user && (
              <div className="ds-profile-strip">
                <div className="ds-avatar">
                  {user.firstName?.[0]?.toUpperCase() ||
                    user.emailAddresses?.[0]?.emailAddress?.[0]?.toUpperCase() || 'V'}
                </div>
                <div style={{ flex: 1 }}>
                  <div className="ds-profile-name">
                    {user.firstName || 'you'} · your voice profile
                  </div>
                  <div className="ds-profile-stats">
                    {profileData?.trait_count
                      ? `${profileData.trait_count} traits learned · ${profileData.conversation_count || 0} conversations`
                      : 'start chatting to build your profile'}
                  </div>
                </div>
                <div className="ds-progress-wrap">
                  <div className="ds-progress-label">
                    <span>profile depth</span>
                    <span>{profileDepth}%</span>
                  </div>
                  <div className="ds-progress-bar">
                    <span style={{ width: `${profileDepth}%` }} />
                  </div>
                </div>
              </div>
            )}

            {/* Search + filter toolbar */}
            <div className="ds-toolbar">
              <div className="ds-search">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0, opacity: 0.5 }}>
                  <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.3"/>
                  <path d="M9.5 9.5L13 13" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                </svg>
                <input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="search projects..."
                />
              </div>
              {['all', ...DOC_TYPES].map(f => (
                <button
                  key={f}
                  className={`ds-filter-pill${activeFilter === f ? ' active' : ''}`}
                  onClick={() => setActiveFilter(f)}
                >
                  {f}
                </button>
              ))}
            </div>

            {/* Project grid */}
            {loading ? (
              <div className="ds-grid">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="ds-card" style={{ opacity: 0.45, pointerEvents: 'none' }}>
                    <div style={{ height: '14px', background: 'var(--ds-line)', borderRadius: '3px', width: '55%', marginBottom: '14px' }} />
                    <div style={{ height: '11px', background: 'var(--ds-line)', borderRadius: '3px', width: '88%', marginBottom: '8px' }} />
                    <div style={{ height: '11px', background: 'var(--ds-line)', borderRadius: '3px', width: '70%', marginBottom: '8px' }} />
                    <div style={{ height: '11px', background: 'var(--ds-line)', borderRadius: '3px', width: '82%' }} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="ds-grid">
                {/* New project card */}
                <div
                  className="ds-new-card"
                  onClick={() => { setModalInitialTab('new'); setShowModal(true); }}
                >
                  <div className="ds-new-card-plus">
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                      <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
                    </svg>
                  </div>
                  <div className="ds-new-card-title">Start a <em>new</em> project</div>
                  <div className="ds-new-card-desc">one conversation. one document.</div>
                </div>

                {/* Filtered project cards */}
                {filteredProjects.map(p => (
                  <ProjectCard
                    key={p.id}
                    project={p}
                    onClick={() => navigate(`/project/${p.id}`)}
                    onDelete={handleDelete}
                    onRename={handleRename}
                    onPin={handlePin}
                    onShare={handleShare}
                    isPro={isPro}
                  />
                ))}

                {/* Empty filtered state */}
                {!loading && filteredProjects.length === 0 && projects.length > 0 && (
                  <div style={{ gridColumn: '1 / -1', padding: '40px 0', textAlign: 'center', color: 'var(--ds-ink-3)' }}>
                    no projects match this filter
                  </div>
                )}
              </div>
            )}

            {/* Empty state — no projects at all */}
            {!loading && projects.length === 0 && (
              <div style={{ textAlign: 'center', padding: '5rem 1rem', color: 'var(--ds-ink-3)' }}>
                <p style={{ fontSize: '1.4rem', fontFamily: 'var(--ds-font-display)', letterSpacing: '-0.02em', marginBottom: '12px', color: 'var(--ds-ink)' }}>
                  ready to tell your story?
                </p>
                <p style={{ fontSize: '13px', opacity: 0.65 }}>
                  every great piece starts with a single conversation
                </p>
              </div>
            )}
          </main>
        </div>

        {/* Legal footer */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '20px', padding: '16px 32px', borderTop: '1px solid var(--ds-line)' }}>
          <a href="https://verova.co/privacy" target="_blank" rel="noopener noreferrer" style={{ fontSize: '12px', color: 'var(--ds-ink-4)', textDecoration: 'none' }}>Privacy Policy</a>
          <span style={{ color: 'var(--ds-ink-4)', fontSize: '12px' }}>·</span>
          <a href="https://verova.co/terms" target="_blank" rel="noopener noreferrer" style={{ fontSize: '12px', color: 'var(--ds-ink-4)', textDecoration: 'none' }}>Terms of Service</a>
          <span style={{ color: 'var(--ds-ink-4)', fontSize: '12px' }}>·</span>
          <button onClick={() => setShowFeedbackModal(true)} style={{ fontSize: '12px', color: 'var(--ds-ink-4)', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>feedback</button>
        </div>
      </div>

      {/* New project modal */}
      {showModal && (
        <NewProjectModal
          onClose={() => setShowModal(false)}
          onCreate={handleCreate}
          initialTab={modalInitialTab}
        />
      )}

      {/* Upgrade / Pro modal */}
      {showUpgradeModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowUpgradeModal(false)}>
          <div className="bg-[#0f0f1a] border border-white/[0.07] rounded-2xl max-w-2xl w-full overflow-hidden animate-slide-up shadow-[0_32px_80px_rgba(0,0,0,0.6)]" onClick={e => e.stopPropagation()}>
            <div className="h-px bg-gradient-to-r from-transparent via-amber-400/40 to-transparent" />
            <div className="p-8">
              {isPro ? (
                <>
                  <div className="text-center mb-8">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/10 border border-amber-400/25 mb-5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(245,166,35,0.6)]" />
                      <span className="text-amber-400 text-xs font-body font-medium tracking-wide">active subscription</span>
                    </div>
                    <h2 className="font-heading text-3xl text-[#f0ece4] tracking-[-0.025em] mb-2">you're on Pro</h2>
                    <p className="text-white/35 text-sm font-body">
                      {subscription.current_period_ends_at
                        ? `renews ${new Date(subscription.current_period_ends_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`
                        : 'your plan is active'}
                    </p>
                  </div>
                  <div className="bg-white/[0.025] border border-white/[0.06] rounded-xl p-5 mb-6">
                    <div className="text-[10px] text-white/30 font-body uppercase tracking-widest mb-4">what's included</div>
                    <ul className="space-y-3">
                      {['unlimited projects', 'full voice on everything', 'verova remembers you always', 'priority responses', 'all future pro features'].map(f => (
                        <li key={f} className="flex items-center gap-2.5 text-sm text-white/60 font-body">
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="#f5a623" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                          {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex gap-2.5">
                    <button onClick={() => setShowUpgradeModal(false)} className="flex-1 py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium hover:bg-amber-300 transition-all">looks good</button>
                    <a href="https://app.lemonsqueezy.com/my-orders" target="_blank" rel="noopener noreferrer" className="px-5 py-2.5 rounded-full border border-white/[0.08] text-white/35 text-sm font-body hover:text-white/55 hover:border-white/15 transition-all">manage billing</a>
                  </div>
                </>
              ) : (
                <>
                  <h2 className="font-heading text-3xl text-[#f0ece4] text-center tracking-[-0.025em] mb-2">plans that grow with you</h2>
                  <p className="text-white/30 text-sm text-center font-body mb-8">start free. upgrade when you're ready.</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-white/[0.025] border border-white/[0.06] rounded-xl p-6">
                      <div className="text-white/35 text-[10px] font-body uppercase tracking-widest mb-3">Free</div>
                      <div className="font-heading text-4xl text-[#f0ece4] mb-1">$0</div>
                      <div className="text-white/25 text-xs font-body mb-6">forever</div>
                      <ul className="space-y-3 mb-6">
                        {['3 complete projects', 'full voice experience', 'download .docx, .pdf, .txt', 'verova learns who you are'].map(f => (
                          <li key={f} className="flex items-center gap-2 text-sm text-white/45 font-body">
                            <span className="w-1 h-1 rounded-full bg-white/20 shrink-0" />
                            {f}
                          </li>
                        ))}
                      </ul>
                      <button onClick={() => setShowUpgradeModal(false)} className="w-full py-2.5 rounded-full border border-white/[0.07] text-white/35 text-sm font-body hover:border-white/15 hover:text-white/55 transition-all">stay on free</button>
                    </div>
                    <div className="bg-white/[0.02] border border-amber-400/28 rounded-xl p-6 relative overflow-hidden">
                      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
                      <div className="text-amber-400 text-[10px] font-body uppercase tracking-widest mb-3">Pro</div>
                      <div className="font-heading text-4xl text-[#f0ece4] mb-1">{getLocalPrice().split('/')[0]}</div>
                      <div className="text-white/25 text-xs font-body mb-6">{'/' + getLocalPrice().split('/').slice(1).join('/')}</div>
                      <ul className="space-y-3 mb-6">
                        {['unlimited projects', 'full voice on everything', 'verova remembers you always', 'priority responses', 'all future pro features'].map(f => (
                          <li key={f} className="flex items-center gap-2 text-sm text-white/65 font-body">
                            <span className="w-1 h-1 rounded-full bg-amber-400 shrink-0" />
                            {f}
                          </li>
                        ))}
                      </ul>
                      <a
                        href={`https://verovaapp.lemonsqueezy.com/checkout/buy/ecd03f98-4fd5-4866-958c-f641f61408f2?checkout[custom][user_id]=${user?.id || ''}&checkout[email]=${encodeURIComponent(user?.primaryEmailAddress?.emailAddress || '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block w-full py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium text-center hover:bg-amber-300 transition-all shadow-[0_0_24px_rgba(245,166,35,0.2)]"
                      >
                        upgrade to Pro
                      </a>
                    </div>
                  </div>
                  <p className="text-center text-white/18 text-xs font-body mt-5">no credit card required for free tier · cancel anytime</p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showTour && <OnboardingTour onComplete={() => setShowTour(false)} />}

      {/* Feedback modal */}
      {showFeedbackModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowFeedbackModal(false)}>
          <div className="bg-[#0f0f1a] border border-white/[0.07] rounded-2xl w-full max-w-md overflow-hidden animate-slide-up shadow-[0_32px_80px_rgba(0,0,0,0.6)]" onClick={e => e.stopPropagation()}>
            <div className="h-px bg-gradient-to-r from-transparent via-amber-400/40 to-transparent" />
            <div className="p-7">
              {feedbackSent ? (
                <div className="flex flex-col items-center justify-center py-6 gap-3">
                  <div className="w-8 h-8 rounded-full bg-amber-400/10 border border-amber-400/25 flex items-center justify-center">
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2.5 7l3 3 6-6" stroke="#f5a623" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </div>
                  <p className="text-white/50 text-sm font-body">opening your email client...</p>
                </div>
              ) : (
                <>
                  <h2 className="font-heading text-xl text-[#f0ece4] tracking-[-0.02em] mb-1">share your thoughts</h2>
                  <p className="text-white/25 text-xs font-body mb-6">we read everything — bugs, ideas, or just a hi</p>
                  <div className="flex gap-2 mb-5">
                    {[{ id: 'bug', label: 'bug report' }, { id: 'suggestion', label: 'suggestion' }, { id: 'love note', label: 'love note' }].map(({ id, label }) => (
                      <button
                        key={id}
                        onClick={() => setFeedbackType(id)}
                        className={[
                          'px-3 py-1.5 rounded-full text-xs font-body border transition-all duration-150',
                          feedbackType === id
                            ? 'border-amber-400/50 bg-amber-400/10 text-amber-400'
                            : 'border-white/[0.08] text-white/30 hover:border-white/15 hover:text-white/50',
                        ].join(' ')}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    autoFocus
                    value={feedbackText}
                    onChange={e => setFeedbackText(e.target.value)}
                    placeholder={
                      feedbackType === 'bug' ? "what went wrong? what were you doing when it happened?" :
                      feedbackType === 'suggestion' ? "what would make verova better for you?" :
                      "say anything — we'd love to hear it"
                    }
                    rows={4}
                    className="w-full bg-white/[0.03] border border-white/[0.07] rounded-xl px-4 py-3 text-sm text-[#f0ece4]/80 placeholder-white/15 font-body outline-none resize-none focus:border-white/15 transition-colors"
                  />
                  <div className="flex gap-2.5 mt-4">
                    <button
                      onClick={handleFeedbackSend}
                      disabled={!feedbackText.trim()}
                      className="flex-1 py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium hover:bg-amber-300 transition-all disabled:opacity-30 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(245,166,35,0.15)]"
                    >
                      send feedback
                    </button>
                    <button
                      onClick={() => setShowFeedbackModal(false)}
                      className="px-5 py-2.5 rounded-full border border-white/[0.08] text-white/30 text-sm font-body hover:text-white/50 hover:border-white/15 transition-all"
                    >
                      cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pin limit toast */}
      {pinLimitReached && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[#1a1a28] border border-white/[0.08] text-white/50 text-xs font-body shadow-xl animate-fade-in">
          you can only pin up to 3 projects
        </div>
      )}
    </div>
  );
}
