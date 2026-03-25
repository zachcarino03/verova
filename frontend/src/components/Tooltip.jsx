import { useState, useRef, useCallback } from 'react';

/**
 * Tooltip — shows a label on hover (desktop) or after a 600ms hold (mobile).
 *
 * Usage:
 *   <Tooltip text="refine your document">
 *     <button>refine</button>
 *   </Tooltip>
 *
 * Props:
 *   text       — tooltip label (string)
 *   position   — 'bottom' (default) | 'top' | 'left' | 'right'
 *   children   — the element to wrap
 */
export default function Tooltip({ text, position = 'bottom', children }) {
  const [visible, setVisible] = useState(false);
  const showTimer = useRef(null);
  const holdTimer = useRef(null);
  const hideTimer = useRef(null);

  // ── Desktop hover ─────────────────────────────────────────────
  const onMouseEnter = useCallback(() => {
    clearTimeout(hideTimer.current);
    showTimer.current = setTimeout(() => setVisible(true), 350);
  }, []);

  const onMouseLeave = useCallback(() => {
    clearTimeout(showTimer.current);
    hideTimer.current = setTimeout(() => setVisible(false), 80);
  }, []);

  // ── Mobile long-press ─────────────────────────────────────────
  const onTouchStart = useCallback(() => {
    holdTimer.current = setTimeout(() => {
      setVisible(true);
      hideTimer.current = setTimeout(() => setVisible(false), 1800);
    }, 600);
  }, []);

  const onTouchEnd = useCallback(() => {
    clearTimeout(holdTimer.current);
  }, []);

  const onTouchMove = useCallback(() => {
    clearTimeout(holdTimer.current);
  }, []);

  if (!text) return children;

  const posClass = {
    bottom: 'top-full mt-2 left-1/2 -translate-x-1/2',
    top:    'bottom-full mb-2 left-1/2 -translate-x-1/2',
    left:   'right-full mr-2 top-1/2 -translate-y-1/2',
    right:  'left-full ml-2 top-1/2 -translate-y-1/2',
  }[position];

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchMove={onTouchMove}
    >
      {children}

      {visible && (
        <div
          className={`absolute z-[200] pointer-events-none ${posClass} animate-tooltip-in`}
          style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.4))' }}
        >
          <div className="bg-[#141420] border border-white/[0.12] text-white/75 text-[10px] font-body px-2.5 py-1.5 rounded-lg whitespace-nowrap leading-none">
            {text}
          </div>
        </div>
      )}
    </div>
  );
}
