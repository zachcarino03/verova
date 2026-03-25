function formatTimeAgo(dateStr) {
  // SQLite returns UTC without 'Z' — append it so Date parses correctly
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

export default function ProjectCard({ project, onClick, onDelete, isPro }) {
  return (
    <div className="relative group">
      <button
        onClick={onClick}
        className="w-full text-left p-5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06] hover:border-white/[0.12] transition-all duration-200 group"
      >
        <div className="flex items-start justify-between gap-2 mb-3">
          <h3 className="font-heading text-[#f0ece4] text-base leading-snug line-clamp-2 group-hover:text-amber-400/90 transition-colors">
            {project.title}
          </h3>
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

      {/* Delete button — pro only, appears on hover */}
      {isPro && (
        <button
          onClick={onDelete}
          aria-label="Delete project"
          className="absolute top-3 right-3 w-6 h-6 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 text-white/20 hover:text-red-400/70 hover:bg-white/[0.06]"
        >
          <svg width="11" height="12" viewBox="0 0 11 12" fill="none">
            <path d="M1 3h9M4 3V2h3v1M2 3l.5 7.5a.5.5 0 0 0 .5.5h5a.5.5 0 0 0 .5-.5L9 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </button>
      )}
    </div>
  );
}
