import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { fetchSharedProject } from '../api';
import { renderDocument } from '../lib/renderDocument';
import Skeleton from './Skeleton';

const TYPE_COLORS = {
  essay:           { bg: 'bg-amber-400/10',   text: 'text-amber-400/70',   border: 'border-amber-400/20' },
  'cover letter':  { bg: 'bg-violet-400/10',  text: 'text-violet-400/70',  border: 'border-violet-400/20' },
  resume:          { bg: 'bg-emerald-400/10', text: 'text-emerald-400/70', border: 'border-emerald-400/20' },
  bio:             { bg: 'bg-rose-400/10',    text: 'text-rose-400/70',    border: 'border-rose-400/20' },
  'email response':{ bg: 'bg-sky-400/10',     text: 'text-sky-400/70',     border: 'border-sky-400/20' },
};

export default function SharedProjectView() {
  const { token } = useParams();
  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    document.documentElement.style.overflow = 'auto';
    document.body.style.overflow = 'auto';
    const root = document.getElementById('root');
    if (root) root.style.overflow = 'auto';
    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      if (root) root.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    fetchSharedProject(token)
      .then(setProject)
      .catch(() => setError('This shared project could not be found.'))
      .finally(() => setLoading(false));
  }, [token]);

  const typeStyle = project ? (TYPE_COLORS[project.document_type] ?? TYPE_COLORS.essay) : null;

  return (
    <div className="min-h-screen bg-[#0a0a0f] font-body">
      {/* Header */}
      <div className="px-8 pt-7 pb-6 border-b border-white/[0.04] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="font-heading text-lg text-[#f0ece4] tracking-tight">verova</span>
          <span className="text-white/15 text-xs">·</span>
          <span className="text-white/25 text-xs font-body">your writing partner</span>
        </div>
        <a
          href="https://app.verova.co"
          className="px-4 py-1.5 rounded-full bg-amber-400 text-[#0a0a0f] text-xs font-body font-semibold hover:bg-amber-300 transition-colors shadow-[0_0_20px_rgba(245,166,35,0.2)]"
        >
          write yours →
        </a>
      </div>

      <div className="max-w-2xl mx-auto px-6 py-14">
        {loading ? (
          <div className="animate-fade-in">
            {/* Badge + title */}
            <div className="mb-10">
              <Skeleton className="h-5 w-20 rounded-full mb-4" />
              <Skeleton className="h-8 w-2/3 mb-2" />
              <Skeleton className="h-8 w-1/2" />
            </div>
            {/* Body lines */}
            <div className="flex flex-col gap-3">
              {[...Array(12)].map((_, i) => (
                <Skeleton key={i} className={`h-4 ${i % 5 === 4 ? 'w-2/3' : i % 3 === 0 ? 'w-5/6' : 'w-full'}`} />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center text-center min-h-[50vh] gap-4">
            <p className="text-white/25 text-sm">{error}</p>
            <a href="https://app.verova.co" className="text-amber-400/60 text-xs hover:text-amber-400 transition-colors">
              try verova →
            </a>
          </div>
        ) : (
          <>
            {/* Document header */}
            <div className="mb-10">
              {project.document_type && (
                <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-body capitalize mb-4 border ${typeStyle.bg} ${typeStyle.text} ${typeStyle.border}`}>
                  {project.document_type}
                </span>
              )}
              <h2 className="font-heading text-3xl text-[#f0ece4] leading-snug tracking-tight">
                {project.title}
              </h2>
            </div>

            {/* Document content */}
            {project.document_content ? (
              <div
                className="prose prose-invert prose-sm max-w-none font-body leading-[1.85] text-[#f0ece4]/75
                  [&_h1]:font-heading [&_h1]:text-[#f0ece4] [&_h1]:text-2xl [&_h1]:mb-4
                  [&_h2]:font-heading [&_h2]:text-[#f0ece4] [&_h2]:text-xl [&_h2]:mt-8 [&_h2]:mb-3
                  [&_h3]:font-heading [&_h3]:text-[#f0ece4]/90 [&_h3]:text-base [&_h3]:mt-6 [&_h3]:mb-2
                  [&_p]:mb-4 [&_strong]:text-[#f0ece4] [&_em]:text-[#f0ece4]/70
                  [&_ul]:mb-4 [&_ul]:ml-5 [&_li]:mb-1.5 [&_li]:marker:text-white/20
                  [&_blockquote]:border-l-2 [&_blockquote]:border-amber-400/30 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-white/50"
                dangerouslySetInnerHTML={{ __html: renderDocument(project.document_content) }}
              />
            ) : (
              <p className="text-white/20 text-sm italic">no content yet</p>
            )}

            {/* Footer CTA */}
            <div className="mt-20 pt-8 border-t border-white/[0.04]">
              <p className="font-heading text-lg text-[#f0ece4]/80 mb-2">written with verova</p>
              <p className="text-white/30 text-sm font-body mb-6 leading-relaxed max-w-sm">
                Verova gets to know you through conversation, then writes in your authentic voice.
              </p>
              <a
                href="https://app.verova.co"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-semibold hover:bg-amber-300 transition-all duration-200 shadow-[0_0_32px_rgba(245,166,35,0.25)] hover:shadow-[0_0_40px_rgba(245,166,35,0.35)]"
              >
                start writing for free
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M2 6h8M7 3l3 3-3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </a>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
