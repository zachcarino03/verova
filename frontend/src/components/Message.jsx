import { useEffect, useRef } from 'react';

/**
 * A single chat bubble.
 *
 * Props:
 *   role    - "user" | "assistant"
 *   content - message text
 *   animate - boolean (true = fade+slide in on mount)
 */
function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export default function Message({ role, content, attachment, createdAt, animate = true }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!animate || !ref.current) return;
    // Trigger the CSS animation by removing the initial opacity-0 class
    // after a tiny paint frame so the transition is visible.
    const frame = requestAnimationFrame(() => {
      ref.current?.classList.remove('opacity-0', 'translate-y-2');
    });
    return () => cancelAnimationFrame(frame);
  }, [animate]);

  // System event — rendered as a centered pill, not a bubble
  if (role === 'system') {
    return (
      <div
        ref={ref}
        className={[
          'flex justify-center px-5 py-2',
          'transition-all duration-300 ease-out',
          animate ? 'opacity-0 translate-y-2' : '',
        ].join(' ')}
      >
        <span className="px-3 py-1 rounded-full text-[11px] font-body text-white/25 bg-white/[0.04] border border-white/[0.06]">
          {content}
        </span>
      </div>
    );
  }

  const isUser = role === 'user';

  // Capitalize the first letter of each sentence in assistant messages
  const displayContent = isUser
    ? content
    : (content || '').replace(/(^|(?<=[.!?])\s+)([a-z])/gu, (_, prefix, letter) => prefix + letter.toUpperCase());

  return (
    <div
      ref={ref}
      className={[
        'flex items-end gap-2.5 px-5 py-1',
        'transition-all duration-300 ease-out',
        animate ? 'opacity-0 translate-y-2' : '',
        isUser ? 'flex-row-reverse' : 'flex-row',
      ].join(' ')}
    >
      {/* Verova accent dot */}
      {!isUser && (
        <div className="mb-1.5 w-1.5 h-1.5 rounded-full bg-amber-400/70 shrink-0 shadow-[0_0_6px_rgba(245,166,35,0.5)]" />
      )}

      {/* Attachment card — shown above the text bubble for user messages */}
      {isUser && attachment?.type === 'image' && (
        <img
          src={attachment.preview}
          alt={attachment.name || 'attachment'}
          className="block max-w-[240px] rounded-[18px] rounded-br-[5px] object-cover ml-auto"
        />
      )}
      {isUser && attachment && attachment.type !== 'image' && (
        <div className="flex items-center gap-3 px-3 py-2.5 rounded-[18px] rounded-br-[5px] bg-[#181824] border border-white/[0.07] max-w-[260px] ml-auto">
          {/* Colored file icon */}
          <div className={[
            'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
            attachment.type === 'pdf' ? 'bg-red-500' : 'bg-blue-500/80',
          ].join(' ')}>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
              <path d="M12 2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8L12 2z" stroke="white" strokeWidth="1.5" strokeLinejoin="round"/>
              <path d="M12 2v6h6" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-body text-[#f0ece4]/90 truncate font-medium leading-snug">{attachment.name}</p>
            <p className="text-[11px] font-body text-white/35 uppercase tracking-wider mt-0.5">{attachment.type}</p>
          </div>
        </div>
      )}

      {/* Text bubble + timestamp */}
      <div className={['flex flex-col gap-1 w-full min-w-0', isUser ? 'items-end' : 'items-start'].join(' ')}>
        {displayContent ? (
          <div
            className={[
              'w-fit max-w-[76%] px-4 py-3 text-[13.5px] leading-[1.65] whitespace-pre-wrap break-words',
              isUser
                ? 'rounded-[18px] rounded-br-[5px] bg-[#181824] border border-white/[0.07] text-[#f0ece4]/90 ml-auto'
                : 'rounded-[18px] rounded-tl-[5px] bg-[#101018] border-l border-amber-400/50 text-[#f0ece4]/85 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.03)]',
            ].join(' ')}
          >
            {displayContent}
          </div>
        ) : !isUser ? (
          <div className="w-fit max-w-[76%] px-4 py-3 text-[13.5px] leading-[1.65] whitespace-pre-wrap break-words rounded-[18px] rounded-tl-[5px] bg-[#101018] border-l border-amber-400/50 text-[#f0ece4]/85 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.03)]" />
        ) : null}
        {/* Timestamp + read receipt (mobile only) */}
        {createdAt && (
          <div className={['flex items-center gap-1 px-1', isUser ? 'flex-row-reverse' : ''].join(' ')}>
            <span className="text-[10px] font-body text-white/20">{formatTime(createdAt)}</span>
            {isUser && (
              <svg width="12" height="8" viewBox="0 0 14 9" fill="none" className="text-white/20">
                <path d="M1 4.5l3.5 3.5L13 1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
