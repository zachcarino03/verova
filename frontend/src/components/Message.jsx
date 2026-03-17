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

  const isUser = role === 'user';

  return (
    <div
      ref={ref}
      className={[
        'flex items-end gap-2 px-4 py-1',
        'transition-all duration-300 ease-out',
        animate ? 'opacity-0 translate-y-2' : '',
        isUser ? 'flex-row-reverse' : 'flex-row',
      ].join(' ')}
    >
      {/* Avatar dot */}
      {!isUser && (
        <div className="mb-1 w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
      )}

      {/* Bubble */}
      <div
        className={[
          'max-w-[78%] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words',
          isUser
            ? 'rounded-2xl rounded-br-sm bg-[#1a1a24] border border-white/[0.06] text-[#f0ece4] ml-auto'
            : 'rounded-2xl rounded-tl-sm bg-[#141420] border-l-2 border-amber-400 text-[#f0ece4]',
        ].join(' ')}
      >
        {content}
      </div>
    </div>
  );
}
