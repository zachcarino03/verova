import { STORAGE } from '../constants/storage';
import { LIMITS } from '../constants/limits';
import { useAppStore } from '../store';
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
    // Scoped transition class — only animate colors during the switch
    document.documentElement.classList.add('theme-switching');
    document.documentElement.classList.toggle('light', next);
    // Force synchronous reflow so iOS Safari repaints immediately
    void document.documentElement.offsetHeight;
    localStorage.setItem(STORAGE.THEME, next ? 'light' : 'dark');
    setIsLight(next);
    // Remove after transition completes so it doesn't interfere with other animations
    setTimeout(() => document.documentElement.classList.remove('theme-switching'), 300);
  };
  return { isLight, toggle };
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

function formatTimeAgo(dateStr) {
  if (!dateStr) return '';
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
  const [showTour, setShowTour] = useState(() => !localStorage.getItem(STORAGE.TOUR_HOME_DONE));
  const { isPro, isLight, subscription, setIsPro, setSubscription, toggleTheme } = useAppStore();
  const [pinLimitReached, setPinLimitReached] = useState(false);
  const [showArchiveBanner, setShowArchiveBanner] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackType, setFeedbackType] = useState('suggestion');
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [profileData, setProfileData] = useState(null);

  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [showVoiceCompleteModal, setShowVoiceCompleteModal] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const navigate = useNavigate();
  const { user } = useUser();

  const drafts = projects.filter(p => p.status !== 'completed');
  const finished = projects.filter(p => p.status === 'completed');

  const profileDepth = useMemo(() => {
    if (!profileData) return 0;
    const traitCount = profileData.trait_count || 0;
    const convoCount = profileData.conversation_count || 0;
    // ~50 total profile items across all keys = "fully learned"
    return Math.min(100, Math.round((traitCount / 50) * 80 + (convoCount / 5) * 20));
  }, [profileData]);

  // Show voice-complete modal once when depth first hits 100
  useEffect(() => {
    if (profileDepth >= 100 && !localStorage.getItem(STORAGE.VOICE_COMPLETE_SEEN)) {
      setShowVoiceCompleteModal(true);
    }
  }, [profileDepth]);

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
      if (pinnedCount >= LIMITS.PIN_LIMIT) {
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
        setIsPro(sub.plan === 'pro'); // also handles localStorage + gold theme
        setSubscription(sub);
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

  const TYPE_COLORS = {
    'essay': '#5b8af5', 'cover letter': '#ef5350', 'bio': '#26a69a',
    'resume': '#f5a623', 'email response': '#ab47bc', 'rewrite': '#ff7043', 'other': '#78909c',
  };
  const TYPE_ABBR = {
    'essay': 'ES', 'cover letter': 'CL', 'bio': 'BIO',
    'resume': 'RÉS', 'email response': 'EM', 'rewrite': 'RW', 'other': '…',
  };

  // ── Shared modals (rendered in both mobile and desktop) ───────
  const upgradeModal = showUpgradeModal && (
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
  );

  const feedbackModal = showFeedbackModal && (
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
  );

  // ── Mobile view ───────────────────────────────────────────────
  if (isMobile) return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--ds-bg)', overflow: 'hidden' }}>
      {/* Modals */}
      {showModal && <NewProjectModal initialTab={modalInitialTab} onClose={() => setShowModal(false)} onCreate={handleCreate} />}
      {showTour && <OnboardingTour onComplete={() => setShowTour(false)} />}
      {showVoiceCompleteModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => { setShowVoiceCompleteModal(false); localStorage.setItem(STORAGE.VOICE_COMPLETE_SEEN, '1'); }}>
          <div className="bg-[#0e0e1a] border border-amber-400/25 rounded-2xl max-w-md w-full overflow-hidden animate-slide-up shadow-[0_32px_80px_rgba(0,0,0,0.7)]" onClick={e => e.stopPropagation()}>
            <div style={{ height: 3, background: 'linear-gradient(90deg, transparent, rgba(245,166,35,0.8), transparent)' }} />
            <div className="p-8 text-center">
              <div style={{ width: 64, height: 64, borderRadius: 32, background: 'radial-gradient(circle, rgba(245,166,35,0.2) 0%, rgba(245,166,35,0.05) 100%)', border: '1px solid rgba(245,166,35,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px', boxShadow: '0 0 40px rgba(245,166,35,0.2)' }}>
                <svg width="28" height="28" viewBox="0 0 28 28" fill="none"><path d="M14 2L17 9.5L25 10.5l-5.5 5.4 1.4 7.6L14 20l-6.9 3.5 1.4-7.6L3 10.5l8-1L14 2z" fill="rgba(245,166,35,0.9)" stroke="rgba(245,166,35,0.9)" strokeWidth="0.5" strokeLinejoin="round"/></svg>
              </div>
              <h2 className="font-heading text-[2rem] text-[#f0ece4] tracking-[-0.03em] mb-2">your voice is complete</h2>
              <p className="font-body text-white/45 text-[14px] leading-relaxed mb-2">verova has fully learned who you are — your tone, your style, your story.</p>
              <p className="font-body text-amber-400/70 text-[13px] leading-relaxed mb-8">every document you write from here will sound unmistakably like you.</p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 32, marginBottom: 32 }}>
                <div><div className="font-heading text-[1.8rem] text-amber-400">{profileData?.trait_count || 0}</div><div className="font-body text-white/30 text-[11px] mt-1">traits learned</div></div>
                <div style={{ width: 1, background: 'rgba(255,255,255,0.08)' }} />
                <div><div className="font-heading text-[1.8rem] text-amber-400">{profileData?.conversation_count || 0}</div><div className="font-body text-white/30 text-[11px] mt-1">conversations</div></div>
              </div>
              <button onClick={() => { setShowVoiceCompleteModal(false); localStorage.setItem(STORAGE.VOICE_COMPLETE_SEEN, '1'); }} className="px-8 py-3 rounded-full bg-amber-400 text-[#0a0a0f] font-body font-medium text-sm hover:bg-amber-300 transition-all shadow-[0_0_24px_rgba(245,166,35,0.3)]">
                let's write something ✦
              </button>
            </div>
          </div>
        </div>
      )}
      {upgradeModal}
      {feedbackModal}

      {/* Top pill nav bar */}
      <div style={{ padding: '10px 14px 4px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--ds-surface)', borderRadius: 100, padding: '7px 7px 7px 14px', border: '1px solid var(--ds-line)' }}>
          <span style={{ flex: 1, fontFamily: 'Instrument Serif', fontSize: 20, color: 'var(--ds-ink)', letterSpacing: '-0.015em' }}>verova</span>
          <button onClick={() => { localStorage.removeItem(STORAGE.TOUR_HOME_DONE); setShowTour(true); }} title="Tour" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ds-ink-3)', padding: 6, display: 'grid', placeItems: 'center' }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3"/><path d="M6.5 6.2a1.7 1.7 0 1 1 2.3 1.6C8.3 8.1 8 8.5 8 9.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><circle cx="8" cy="11.2" r="0.75" fill="currentColor"/></svg>
          </button>
          <button onClick={toggleTheme} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ds-ink-3)', padding: 6, display: 'grid', placeItems: 'center' }}>
            {isLight ? <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4"/><path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
            : <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M13 8.5A6 6 0 1 1 5.5 1a4.5 4.5 0 0 0 7.5 7.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/></svg>}
          </button>
          <button onClick={() => setShowUpgradeModal(true)} style={{ background: isPro ? 'rgba(245,166,35,0.1)' : 'var(--ds-surface)', border: isPro ? '1px solid rgba(245,166,35,0.2)' : '1px solid var(--ds-line)', borderRadius: 100, padding: '3px 10px', fontSize: 11, color: isPro ? 'var(--ds-amber)' : 'var(--ds-ink-2)', whiteSpace: 'nowrap', flexShrink: 0, cursor: 'pointer', fontFamily: 'inherit' }}>{isPro ? 'Pro ✦' : 'upgrade'}</button>
          <UserButton appearance={{ elements: { avatarBox: 'w-7 h-7' } }} />
        </div>
      </div>

      {/* Scrollable content */}
      <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
        {/* Heading + new project */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', padding: '16px 16px 8px' }}>
          <div>
            <h1 style={{ fontFamily: 'Instrument Serif', fontSize: 38, margin: 0, lineHeight: 1, color: 'var(--ds-ink)', letterSpacing: '-0.02em' }}>
              Your <em style={{ fontStyle: 'italic', color: 'var(--ds-ink-3)' }}>projects.</em>
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--ds-ink-3)', fontFamily: 'inherit' }}>{projects.length} project{projects.length !== 1 ? 's' : ''}</p>
          </div>
          <button onClick={() => { setModalInitialTab('new'); setShowModal(true); }} style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, background: 'var(--ds-ink)', color: 'var(--ds-bg)', borderRadius: 100, padding: '10px 18px', border: 'none', fontFamily: 'inherit', fontSize: 13, fontWeight: 500, cursor: 'pointer', whiteSpace: 'nowrap', marginLeft: 12 }}>
            + new project
          </button>
        </div>

        {/* Voice profile card */}
        {user && (
          <div style={{ margin: '8px 14px 12px', borderRadius: 20, background: 'var(--ds-surface)', border: '1px solid var(--ds-line)', padding: '18px' }}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 14 }}>
              <div style={{ width: 54, height: 54, borderRadius: 27, background: 'linear-gradient(135deg, #f5a623 0%, #9b5bf5 100%)', display: 'grid', placeItems: 'center', color: '#fff', fontSize: 22, fontFamily: 'Instrument Serif', flexShrink: 0 }}>
                {(user?.firstName?.[0] || user?.emailAddresses?.[0]?.emailAddress?.[0] || 'V').toUpperCase()}
              </div>
              <div>
                <p style={{ margin: 0, fontSize: 22, fontFamily: 'Instrument Serif', color: 'var(--ds-ink)', letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                  {[user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'you'}
                </p>
                <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--ds-ink-3)', fontFamily: 'inherit' }}>voice profile</p>
              </div>
            </div>
            {profileDepth >= 100 ? (
              <div onClick={() => setShowVoiceCompleteModal(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: 2 }}>
                <div style={{ flex: 1, height: 3, borderRadius: 2, background: 'linear-gradient(90deg, rgba(245,166,35,0.5), rgba(245,166,35,1))', boxShadow: '0 0 10px rgba(245,166,35,0.35)' }} />
                <span style={{ fontSize: 11, color: 'rgba(245,166,35,0.9)', fontFamily: 'inherit', fontWeight: 500, whiteSpace: 'nowrap' }}>✦ voice fully learned</span>
              </div>
            ) : (
              <>
                <div style={{ textAlign: 'right', fontSize: 12, color: 'var(--ds-ink-3)', fontFamily: 'var(--ds-font-mono)', marginBottom: 4 }}>{profileDepth}%</div>
                <div style={{ height: 2, background: 'var(--ds-line)', borderRadius: 1 }}>
                  <div style={{ height: '100%', width: `${profileDepth}%`, background: 'var(--ds-amber)', borderRadius: 1, transition: 'width 0.6s ease' }} />
                </div>
              </>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
              <button onClick={() => projects[0] && navigate(`/project/${projects[0].id}`)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--ds-bg-elev)', border: '1px solid var(--ds-line)', borderRadius: 100, padding: '8px 18px', color: 'var(--ds-ink)', fontFamily: 'inherit', fontSize: 13, cursor: 'pointer' }}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 2l7 4-7 4V2z" fill="currentColor"/></svg>
                Continue
              </button>
              <button style={{ background: 'none', border: 'none', color: 'var(--ds-ink-3)', cursor: 'pointer', fontSize: 20, padding: 8, lineHeight: 1 }}>···</button>
            </div>
          </div>
        )}

        {/* Search bar */}
        <div style={{ padding: '0 14px 10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--ds-surface)', borderRadius: 100, padding: '11px 18px', border: '1px solid var(--ds-line)' }}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" style={{ color: 'var(--ds-ink-3)', flexShrink: 0 }}><circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.3"/><path d="M10.5 10.5L13.5 13.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
            <input
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="search projects..."
              style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 15, color: 'var(--ds-ink)', fontFamily: 'inherit' }}
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', color: 'var(--ds-ink-3)', cursor: 'pointer', padding: 0, display: 'grid', placeItems: 'center' }}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
              </button>
            )}
          </div>
        </div>

        {/* Filter chips */}
        <div style={{ display: 'flex', gap: 8, padding: '0 14px 14px', overflowX: 'auto', scrollbarWidth: 'none' }}>
          {['all', ...DOC_TYPES].map(f => (
            <button key={f} onClick={() => setActiveFilter(f)} style={{ flexShrink: 0, padding: '8px 18px', borderRadius: 100, background: activeFilter === f ? 'var(--ds-ink)' : 'var(--ds-surface)', color: activeFilter === f ? 'var(--ds-bg)' : 'var(--ds-ink-2)', border: `1px solid ${activeFilter === f ? 'transparent' : 'var(--ds-line)'}`, fontSize: 13, fontFamily: 'inherit', cursor: 'pointer', textTransform: 'capitalize', whiteSpace: 'nowrap', fontWeight: activeFilter === f ? 500 : 400 }}>
              {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>

        {/* Project grid — new project card first, then projects */}
        {loading ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, padding: '0 14px 32px' }}>
            {[...Array(4)].map((_, i) => <div key={i} style={{ height: 160, borderRadius: 16, background: 'var(--ds-surface)' }} className="skeleton-shimmer" />)}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, padding: '0 14px 40px' }}>
            {/* New project — keep existing dashed style */}
            <div className="ds-new-card" onClick={() => { setModalInitialTab('new'); setShowModal(true); }} style={{ minHeight: 160, borderRadius: 16 }}>
              <div className="ds-new-card-plus"><svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg></div>
              <div className="ds-new-card-title">Start a <em>new</em> project</div>
              <div className="ds-new-card-desc">one conversation. one document.</div>
            </div>
            {/* Project cards */}
            {filteredProjects.map(p => (
              <div key={p.id} onClick={() => navigate(`/project/${p.id}`)} className={`ds-card ${TINT_MAP[p.document_type] || ''}`} style={{ borderRadius: 16, cursor: 'pointer', display: 'flex', flexDirection: 'column', minHeight: 160, padding: '12px' }}>
                <div style={{ marginBottom: 8 }}>
                  <span className="ds-card-type">{p.document_type || 'project'}</span>
                </div>
                <h3 style={{ fontFamily: 'var(--ds-font-display)', color: 'var(--ds-ink)', fontSize: '0.95rem', lineHeight: 1.25, letterSpacing: '-0.01em', margin: '0 0 6px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {p.title || 'untitled'}
                </h3>
                <p className="ds-card-preview" style={{ flex: 1, marginBottom: 10, WebkitLineClamp: 3 }}>
                  {p.preview || <em style={{ opacity: 0.4 }}>no content yet</em>}
                </p>
                <div className="ds-card-meta" style={{ paddingTop: 8 }}>
                  <span className="ds-card-status">
                    <span className={`ds-status-dot${p.status === 'completed' ? ' live' : ' draft'}`} />
                    {p.status === 'completed' ? 'done' : 'draft'}
                  </span>
                  <span>{formatTimeAgo(p.updated_at)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Mobile footer */}
        <div style={{ borderTop: '1px solid var(--ds-line)', padding: '16px 14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, flexShrink: 0 }}>
          <a href="https://verova.co/terms" target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: 'var(--ds-ink-4)', textDecoration: 'none' }}>Terms</a>
          <span style={{ color: 'var(--ds-ink-4)', fontSize: 11 }}>·</span>
          <a href="https://verova.co/privacy" target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: 'var(--ds-ink-4)', textDecoration: 'none' }}>Privacy</a>
          <span style={{ color: 'var(--ds-ink-4)', fontSize: 11 }}>·</span>
          <button onClick={() => setShowFeedbackModal(true)} style={{ fontSize: 11, color: 'var(--ds-ink-4)', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>feedback</button>
        </div>
      </div>
    </div>
  );
  // ── Desktop view ───────────────────────────────────────────────

  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--ds-bg)', overflow: 'hidden' }}>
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
            onClick={() => { localStorage.removeItem(STORAGE.TOUR_HOME_DONE); setShowTour(true); }}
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

      {/* App shell — fills remaining height, contains sidebar + main */}
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Archive notice banner */}
        {showArchiveBanner && (
          <div style={{ background: 'rgba(245,166,35,0.08)', borderBottom: '1px solid rgba(245,166,35,0.2)', padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexShrink: 0 }}>
            <p style={{ color: 'var(--ds-amber)', opacity: 0.9, fontSize: '13.5px', lineHeight: 1.5, margin: 0 }}>
              <strong>Some projects were archived</strong> when your Pro subscription ended. Your 3 most recent projects are still active — the rest are safely stored in your archive.
            </p>
            <button onClick={handleDismissArchiveBanner} aria-label="Dismiss" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ds-amber)', opacity: 0.5, flexShrink: 0, display: 'grid', placeItems: 'center' }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
            </button>
          </div>
        )}

        <div className="ds-app-shell">
          {/* Left sidebar */}
          <aside id="tour-home-sidebar" className="ds-sidebar">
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
            {/* Mobile search overlay */}
            {mobileSearchOpen && (
              <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--ds-bg)', display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: '1px solid var(--ds-line)' }}>
                  <button onClick={() => { setMobileSearchOpen(false); setSearchQuery(''); }} style={{ background: 'none', border: 'none', color: 'var(--ds-ink-2)', cursor: 'pointer', padding: 4, display: 'grid', placeItems: 'center' }}>
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M13 16L7 10l6-6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </button>
                  <input autoFocus value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search projects..." style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 17, color: 'var(--ds-ink)', fontFamily: 'inherit' }} />
                  {searchQuery && <button onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', color: 'var(--ds-ink-3)', cursor: 'pointer', padding: 4 }}><svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></button>}
                </div>
                <div style={{ display: 'flex', gap: 8, padding: '10px 16px', overflowX: 'auto', scrollbarWidth: 'none', borderBottom: '1px solid var(--ds-line)', flexShrink: 0 }}>
                  {['all', ...DOC_TYPES].map(f => (
                    <button key={f} onClick={() => setActiveFilter(f)} style={{ flexShrink: 0, padding: '6px 14px', borderRadius: 20, border: `1px solid ${activeFilter === f ? 'var(--ds-amber)' : 'var(--ds-line)'}`, background: activeFilter === f ? 'rgba(245,166,35,0.12)' : 'var(--ds-surface)', color: activeFilter === f ? 'var(--ds-amber)' : 'var(--ds-ink-2)', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer', textTransform: 'capitalize' }}>{f}</button>
                  ))}
                </div>
                <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
                  {filteredProjects.length === 0 ? (
                    <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--ds-ink-3)', fontSize: 14 }}>no projects found</div>
                  ) : filteredProjects.map(p => (
                    <div key={p.id} onClick={() => { setMobileSearchOpen(false); navigate(`/project/${p.id}`); }} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderBottom: '1px solid var(--ds-line)', cursor: 'pointer' }}>
                      <div style={{ width: 36, height: 36, borderRadius: 8, background: TYPE_COLORS[p.document_type] || '#78909c', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                        <span style={{ fontSize: 9, fontWeight: 700, color: '#fff', letterSpacing: '0.05em' }}>{TYPE_ABBR[p.document_type] || '…'}</span>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 15, color: 'var(--ds-ink)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title || 'untitled'}</p>
                        <p style={{ margin: 0, fontSize: 12, color: 'var(--ds-ink-3)', marginTop: 2, textTransform: 'capitalize' }}>{p.document_type}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Mobile-only pill search bar */}
            <div className="ds-mobile-search-bar" onClick={() => setMobileSearchOpen(true)}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ color: 'var(--ds-ink-3)', flexShrink: 0 }}>
                <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.3"/>
                <path d="M11 11L14 14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
              </svg>
              <span style={{ flex: 1, fontSize: 15, color: 'var(--ds-ink-3)', userSelect: 'none' }}>Search projects</span>
              <UserButton appearance={{ elements: { avatarBox: 'w-7 h-7' } }} />
            </div>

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
              <div id="tour-home-profile" className="ds-profile-strip">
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
                  {profileDepth >= 100 ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }} onClick={() => setShowVoiceCompleteModal(true)}>
                      <span style={{ fontSize: 11, color: 'rgba(245,166,35,0.9)', fontFamily: 'inherit', fontWeight: 500 }}>✦ voice fully learned</span>
                      <div style={{ flex: 1, height: 4, borderRadius: 2, background: 'rgba(245,166,35,0.15)', boxShadow: '0 0 8px rgba(245,166,35,0.3)', overflow: 'hidden' }}>
                        <div style={{ width: '100%', height: '100%', background: 'linear-gradient(90deg, rgba(245,166,35,0.7), rgba(245,166,35,1))', borderRadius: 2 }} />
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="ds-progress-label">
                        <span>profile depth</span>
                        <span>{profileDepth}%</span>
                      </div>
                      <div className="ds-progress-bar">
                        <span style={{ width: `${profileDepth}%` }} />
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Search + filter toolbar */}
            <div id="tour-home-search" className="ds-toolbar">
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
                  id="tour-home-create"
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

        {/* Desktop footer — fixed below the app shell, always visible */}
        <div style={{ flexShrink: 0, borderTop: '1px solid var(--ds-line)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '20px', padding: '14px 32px', background: 'var(--ds-bg)' }}>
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

      {/* Voice complete modal */}
      {showVoiceCompleteModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => { setShowVoiceCompleteModal(false); localStorage.setItem(STORAGE.VOICE_COMPLETE_SEEN, '1'); }}>
          <div className="bg-[#0e0e1a] border border-amber-400/25 rounded-2xl max-w-md w-full overflow-hidden animate-slide-up shadow-[0_32px_80px_rgba(0,0,0,0.7)]" onClick={e => e.stopPropagation()}>
            {/* Amber glow top bar */}
            <div style={{ height: 3, background: 'linear-gradient(90deg, transparent, rgba(245,166,35,0.8), transparent)' }} />
            <div className="p-8 text-center">
              {/* Icon */}
              <div style={{ width: 64, height: 64, borderRadius: 32, background: 'radial-gradient(circle, rgba(245,166,35,0.2) 0%, rgba(245,166,35,0.05) 100%)', border: '1px solid rgba(245,166,35,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px', boxShadow: '0 0 40px rgba(245,166,35,0.2)' }}>
                <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                  <path d="M14 2L17 9.5L25 10.5l-5.5 5.4 1.4 7.6L14 20l-6.9 3.5 1.4-7.6L3 10.5l8-1L14 2z" fill="rgba(245,166,35,0.9)" stroke="rgba(245,166,35,0.9)" strokeWidth="0.5" strokeLinejoin="round"/>
                </svg>
              </div>
              <h2 className="font-heading text-[2rem] text-[#f0ece4] tracking-[-0.03em] mb-2">your voice is complete</h2>
              <p className="font-body text-white/45 text-[14px] leading-relaxed mb-2">
                verova has fully learned who you are — your tone, your style, your story.
              </p>
              <p className="font-body text-amber-400/70 text-[13px] leading-relaxed mb-8">
                every document you write from here will sound unmistakably like you.
              </p>
              {/* Traits summary */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: 32, marginBottom: 32 }}>
                <div>
                  <div className="font-heading text-[1.8rem] text-amber-400 tracking-[-0.02em]">{profileData?.trait_count || 0}</div>
                  <div className="font-body text-white/30 text-[11px] mt-1">traits learned</div>
                </div>
                <div style={{ width: 1, background: 'rgba(255,255,255,0.08)' }} />
                <div>
                  <div className="font-heading text-[1.8rem] text-amber-400 tracking-[-0.02em]">{profileData?.conversation_count || 0}</div>
                  <div className="font-body text-white/30 text-[11px] mt-1">conversations</div>
                </div>
              </div>
              <button
                onClick={() => { setShowVoiceCompleteModal(false); localStorage.setItem(STORAGE.VOICE_COMPLETE_SEEN, '1'); }}
                className="px-8 py-3 rounded-full bg-amber-400 text-[#0a0a0f] font-body font-medium text-sm hover:bg-amber-300 transition-all shadow-[0_0_24px_rgba(245,166,35,0.3)]"
              >
                let's write something ✦
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upgrade / Pro modal */}
      {upgradeModal}

      {false && (
        <div onClick={() => setShowUpgradeModal(false)}>
          <div onClick={e => e.stopPropagation()}>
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
      {feedbackModal}

      {/* Pin limit toast */}
      {pinLimitReached && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[#1a1a28] border border-white/[0.08] text-white/50 text-xs font-body shadow-xl animate-fade-in">
          you can only pin up to 3 projects
        </div>
      )}
    </div>
  );
}
