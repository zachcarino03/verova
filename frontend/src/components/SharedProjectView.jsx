import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { fetchSharedProject } from '../api';
import { marked } from 'marked';

export default function SharedProjectView() {
  const { token } = useParams();
  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchSharedProject(token)
      .then(setProject)
      .catch(() => setError('This shared project could not be found.'))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="min-h-screen bg-[#0a0a0f] font-body">
      {/* Header */}
      <div className="px-8 pt-8 pb-5 border-b border-white/[0.04] flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl text-[#f0ece4] tracking-tight">verova</h1>
          <p className="text-xs text-white/20 mt-0.5 font-body">your writing partner</p>
        </div>
        <span className="px-3 py-1 rounded-full border border-white/[0.08] text-white/25 text-xs font-body">
          view only
        </span>
      </div>

      <div className="max-w-3xl mx-auto px-8 py-12">
        {loading ? (
          <div className="flex items-center justify-center h-40">
            <span className="text-white/15 text-sm">loading...</span>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center text-center min-h-[50vh]">
            <p className="text-white/25 text-sm">{error}</p>
          </div>
        ) : (
          <>
            <div className="mb-8">
              <h2 className="font-heading text-3xl text-[#f0ece4] leading-snug">{project.title}</h2>
              <span className="inline-block mt-2 text-xs text-white/25 capitalize font-body">{project.document_type}</span>
            </div>

            {project.document_content ? (
              <div
                className="prose prose-invert prose-sm max-w-none text-white/70 font-body leading-relaxed [&_h1]:font-heading [&_h2]:font-heading [&_h3]:font-heading [&_h1]:text-[#f0ece4] [&_h2]:text-[#f0ece4] [&_h3]:text-[#f0ece4]"
                dangerouslySetInnerHTML={{ __html: marked.parse(project.document_content) }}
              />
            ) : (
              <p className="text-white/20 text-sm italic">no content yet</p>
            )}

            <div className="mt-16 pt-8 border-t border-white/[0.04] flex items-center justify-between">
              <p className="text-white/15 text-xs font-body">shared via verova</p>
              <a
                href="/"
                className="px-4 py-1.5 rounded-full bg-amber-400 text-[#0a0a0f] text-xs font-body font-medium hover:bg-amber-300 transition-colors"
              >
                try verova
              </a>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
