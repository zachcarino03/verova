import { useEffect, useRef } from 'react';

/**
 * A single chat bubble.
 *
 * Props:
 *   role    - "user" | "assistant"
 *   content - message text
 *   animate - boolean (true = fade+slide in on mount)
 */
export default function Message({ role, content, animate = true }) {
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

      {/* Bubble */}
      <div
        className={[
          'max-w-[76%] px-4 py-3 text-[13.5px] leading-[1.65] whitespace-pre-wrap break-words',
          isUser
            ? 'rounded-[18px] rounded-br-[5px] bg-[#181824] border border-white/[0.07] text-[#f0ece4]/90 ml-auto'
            : 'rounded-[18px] rounded-tl-[5px] bg-[#101018] border-l border-amber-400/50 text-[#f0ece4]/85 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.03)]',
        ].join(' ')}
      >
        {displayContent}
      </div>
    </div>
  );
}
