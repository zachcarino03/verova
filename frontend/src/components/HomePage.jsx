import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserButton, useUser } from '@clerk/clerk-react';
import { fetchProjects, createProject, deleteProject, fetchSubscription, updateProjectFields, shareProject, fetchArchivedProjects } from '../api';
import ProjectCard from './ProjectCard';
import NewProjectModal from './NewProjectModal';
import OnboardingTour from './OnboardingTour';
import Tooltip from './Tooltip';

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

export default function HomePage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showTour, setShowTour] = useState(() => !localStorage.getItem('verova_tour_done'));
  const [isPro, setIsPro] = useState(false);
  const [archivedProjects, setArchivedProjects] = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const [archivedLoading, setArchivedLoading] = useState(false);
  const [pinLimitReached, setPinLimitReached] = useState(false);
  const navigate = useNavigate();
  const { isLight, toggle: toggleTheme } = useTheme();
  const { user } = useUser();

  const handleDelete = async (id) => {
    if (!window.confirm('delete this project? this can\'t be undone')) return;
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

  const handleArchive = async (id) => {
    try {
      await updateProjectFields(id, { archived: true });
      setProjects(prev => prev.filter(p => p.id !== id));
      // Update archived list if it's loaded
      setArchivedProjects(prev => {
        const archived = projects.find(p => p.id === id);
        if (!archived) return prev;
        return [{ ...archived, archived: true }, ...prev];
      });
    } catch (err) {
      console.error('[archive project error]', err);
    }
  };

  const handleUnarchive = async (id) => {
    try {
      await updateProjectFields(id, { archived: false });
      setArchivedProjects(prev => prev.filter(p => p.id !== id));
      navigate(`/project/${id}`);
    } catch (err) {
      console.error('[unarchive project error]', err);
    }
  };

  const handleToggleArchived = async () => {
    const next = !showArchived;
    setShowArchived(next);
    if (next && archivedProjects.length === 0) {
      setArchivedLoading(true);
      try {
        const data = await fetchArchivedProjects();
        setArchivedProjects(data);
      } catch (err) {
        console.error('[fetch archived error]', err);
      } finally {
        setArchivedLoading(false);
      }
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
    Promise.all([fetchProjects(), fetchSubscription()])
      .then(([p, sub]) => { setProjects(p); setIsPro(sub.plan === 'pro'); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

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

  return (
    <div className="h-screen w-screen bg-[#0a0a0f] flex flex-col font-body overflow-hidden">
      {/* Header */}
      <div className="px-8 pt-10 pb-6 shrink-0 border-b border-white/[0.04] flex items-center justify-between">
        <div>
          <h1 className="font-heading text-2xl text-[#f0ece4] tracking-tight">verova</h1>
          <p className="text-xs text-white/25 mt-1 font-body">your writing partner</p>
        </div>
        <div className="flex items-center gap-3">
          <Tooltip text={isLight ? 'switch to dark mode' : 'switch to light mode'} position="bottom">
            <button
              onClick={toggleTheme}
              className="flex items-center justify-center w-8 h-8 rounded-full text-white/25 hover:text-white/55 hover:bg-white/[0.05] transition-all duration-200"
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
          </Tooltip>
          <Tooltip text="replay how-it-works tour" position="bottom">
            <button
              onClick={() => { localStorage.removeItem('verova_tour_done'); setShowTour(true); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-body text-white/25 hover:text-white/55 hover:bg-white/[0.05] transition-all duration-200"
            >
              <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/>
                <path d="M7 4.5v2.75l1.5 1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              how it works
            </button>
          </Tooltip>
          {!isPro && (
            <button
              onClick={() => setShowUpgradeModal(true)}
              className="px-4 py-1.5 rounded-full border border-white/[0.12] text-xs font-body text-white/50 hover:border-amber-400/50 hover:text-amber-400 hover:bg-amber-400/[0.06] transition-all duration-200"
            >
              Upgrade
            </button>
          )}
          <UserButton appearance={{ elements: { avatarBox: 'w-8 h-8' } }} />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-8 py-8 scrollbar-hide">
        {loading ? (
          <div className="flex items-center justify-center h-40">
            <span className="text-white/15 text-sm font-body">loading...</span>
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center min-h-[50vh]">
            <div className="w-px h-12 bg-gradient-to-b from-transparent to-amber-400/20 mb-8" />
            <h2 className="font-heading text-2xl text-white/20 leading-snug">
              ready to tell your story?
            </h2>
            <p className="font-body text-sm text-white/15 mt-3 max-w-[220px] leading-relaxed">
              every great piece starts with a single conversation
            </p>
            <button
              onClick={() => setShowModal(true)}
              className="mt-8 px-8 py-3 rounded-full bg-amber-400 text-[#0a0a0f] font-body font-medium text-sm hover:bg-amber-300 transition-all duration-200 shadow-[0_0_30px_rgba(245,166,35,0.2)]"
            >
              start your first project
            </button>
            <div className="w-px h-12 bg-gradient-to-t from-transparent to-amber-400/20 mt-8" />
          </div>
        ) : (
          <div className="max-w-5xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {projects.map(p => (
                <ProjectCard
                  key={p.id}
                  project={p}
                  onClick={() => navigate(`/project/${p.id}`)}
                  onDelete={handleDelete}
                  onRename={handleRename}
                  onPin={handlePin}
                  onArchive={handleArchive}
                  onShare={handleShare}
                />
              ))}
            </div>

            {/* Archived section */}
            <div className="mt-10">
              <button
                onClick={handleToggleArchived}
                className="flex items-center gap-2 text-white/20 hover:text-white/40 text-xs font-body transition-colors"
              >
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" className={`transition-transform duration-200 ${showArchived ? 'rotate-90' : ''}`}>
                  <path d="M5 3l4 4-4 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                archived
                {archivedProjects.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-white/[0.05] text-white/25 text-[10px]">
                    {archivedProjects.length}
                  </span>
                )}
              </button>

              {showArchived && (
                <div className="mt-3 border border-white/[0.05] rounded-2xl overflow-hidden">
                  {archivedLoading ? (
                    <div className="p-6 text-center text-white/15 text-xs font-body">loading...</div>
                  ) : archivedProjects.length === 0 ? (
                    <div className="p-6 text-center text-white/15 text-xs font-body italic">nothing archived yet</div>
                  ) : (
                    archivedProjects.map((p, i) => (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between px-5 py-3.5 hover:bg-white/[0.02] transition-colors ${i > 0 ? 'border-t border-white/[0.04]' : ''}`}
                      >
                        <div className="min-w-0">
                          <p className="font-body text-sm text-white/40 truncate">{p.title}</p>
                          <p className="font-body text-[10px] text-white/20 mt-0.5 capitalize">{p.document_type}</p>
                        </div>
                        <button
                          onClick={() => handleUnarchive(p.id)}
                          className="ml-4 shrink-0 px-3 py-1.5 rounded-full border border-white/[0.08] text-white/30 text-xs font-body hover:border-amber-400/40 hover:text-amber-400 hover:bg-amber-400/[0.05] transition-all"
                        >
                          Unarchive
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* FAB — only shown when there are projects */}
      {projects.length > 0 && (
        <div className="fixed bottom-8 right-8">
          <button
            id="tour-new-project"
            onClick={() => setShowModal(true)}
            className="w-14 h-14 rounded-full bg-amber-400 text-[#0a0a0f] flex items-center justify-center shadow-[0_0_30px_rgba(245,166,35,0.25)] hover:bg-amber-300 hover:shadow-[0_0_40px_rgba(245,166,35,0.4)] transition-all duration-200 text-2xl font-light leading-none"
          >
            +
          </button>
        </div>
      )}

      {showModal && (
        <NewProjectModal
          onClose={() => setShowModal(false)}
          onCreate={handleCreate}
        />
      )}

      {showUpgradeModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowUpgradeModal(false)}>
          <div className="bg-[#0f0f1a] border border-white/[0.08] rounded-2xl p-8 max-w-2xl w-full" onClick={e => e.stopPropagation()}>
            <h2 className="font-heading text-3xl text-[#f0ece4] text-center mb-2">plans that grow with you</h2>
            <p className="text-white/30 text-sm text-center font-body mb-8">start free. upgrade when you're ready.</p>

            <div className="grid grid-cols-2 gap-4">
              {/* Free tier */}
              <div className="bg-[#141420] border border-white/[0.06] rounded-xl p-6">
                <div className="text-white/40 text-xs font-body uppercase tracking-widest mb-3">Free</div>
                <div className="font-heading text-4xl text-[#f0ece4] mb-1">$0</div>
                <div className="text-white/30 text-xs font-body mb-6">forever</div>
                <ul className="space-y-3 mb-6">
                  {['1 complete project', 'full voice experience', 'download .docx, .pdf, .txt', 'verova learns who you are'].map(f => (
                    <li key={f} className="flex items-center gap-2 text-sm text-white/50 font-body">
                      <span className="w-1.5 h-1.5 rounded-full bg-white/20 shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
                <button onClick={() => setShowUpgradeModal(false)} className="w-full py-2.5 rounded-full border border-white/[0.08] text-white/40 text-sm font-body hover:border-white/20 hover:text-white/60 transition-all">
                  stay on free
                </button>
              </div>

              {/* Pro tier */}
              <div className="bg-[#141420] border border-amber-400/30 rounded-xl p-6 relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
                <div className="text-amber-400 text-xs font-body uppercase tracking-widest mb-3">Pro</div>
                <div className="font-heading text-4xl text-[#f0ece4] mb-1">{getLocalPrice().split('/')[0]}</div>
                <div className="text-white/30 text-xs font-body mb-6">{'/' + getLocalPrice().split('/').slice(1).join('/')}</div>
                <ul className="space-y-3 mb-6">
                  {['unlimited projects', 'full voice on everything', 'verova remembers you always', 'priority responses', 'all future pro features'].map(f => (
                    <li key={f} className="flex items-center gap-2 text-sm text-white/70 font-body">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
                <a
                  href={`https://verovaapp.lemonsqueezy.com/checkout/buy/ecd03f98-4fd5-4866-958c-f641f61408f2?checkout[custom][user_id]=${user?.id || ''}&checkout[email]=${encodeURIComponent(user?.primaryEmailAddress?.emailAddress || '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium text-center hover:bg-amber-300 transition-all"
                >
                  upgrade to Pro
                </a>
              </div>
            </div>

            <p className="text-center text-white/20 text-xs font-body mt-6">no credit card required for free tier · cancel anytime</p>
          </div>
        </div>
      )}

      {showTour && <OnboardingTour onComplete={() => setShowTour(false)} />}

      {/* Pin limit toast */}
      {pinLimitReached && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[#1a1a28] border border-white/[0.08] text-white/50 text-xs font-body shadow-xl animate-fade-in">
          you can only pin up to 3 projects
        </div>
      )}
    </div>
  );
}
