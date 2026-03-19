import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserButton } from '@clerk/clerk-react';
import { fetchProjects, createProject } from '../api';
import ProjectCard from './ProjectCard';
import NewProjectModal from './NewProjectModal';

export default function HomePage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchProjects()
      .then(setProjects)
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
        <UserButton appearance={{ elements: { avatarBox: 'w-8 h-8' } }} />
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-5xl">
            {projects.map(p => (
              <ProjectCard
                key={p.id}
                project={p}
                onClick={() => navigate(`/project/${p.id}`)}
              />
            ))}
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
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => setShowUpgradeModal(false)}>
          <div className="bg-[#141420] border border-amber-400/30 rounded-2xl p-8 max-w-sm mx-4 text-center" onClick={e => e.stopPropagation()}>
            <h2 className="font-heading text-2xl text-[#f0ece4] mb-3">you've used your free project</h2>
            <p className="text-white/40 text-sm font-body mb-6 leading-relaxed">Upgrade to Verova Pro for unlimited projects, voice, and everything Verova knows about you.</p>
            <a href="https://verova.co/pro" className="block w-full py-3 bg-amber-400 text-[#0a0a0f] rounded-full font-body font-medium text-sm mb-3 hover:bg-amber-300 transition-all">upgrade to Pro — $12/month</a>
            <button onClick={() => setShowUpgradeModal(false)} className="text-white/25 text-xs font-body hover:text-white/50 transition-colors">maybe later</button>
          </div>
        </div>
      )}
    </div>
  );
}
