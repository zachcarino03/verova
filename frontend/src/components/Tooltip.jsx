import { useState, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * Tooltip — renders via portal so it's never clipped by overflow/stacking contexts.
 * Shows on hover (350ms delay) on desktop, or after a 600ms hold on mobile.
 *
 * Props:
 *   text       — tooltip label (string)
 *   position   — 'bottom' (default) | 'top' | 'left' | 'right'
 *   children   — the element to wrap
 */
export default function Tooltip({ text, position = 'bottom', children }) {
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const anchorRef = useRef(null);
  const showTimer = useRef(null);
  const holdTimer = useRef(null);
  const hideTimer = useRef(null);

  const computeCoords = useCallback(() => {
    if (!anchorRef.current) return;
    const r = anchorRef.current.getBoundingClientRect();
    const gap = 8;
    if (position === 'bottom') return { x: r.left + r.width / 2, y: r.bottom + gap };
    if (position === 'top')    return { x: r.left + r.width / 2, y: r.top - gap };
    if (position === 'left')   return { x: r.left - gap, y: r.top + r.height / 2 };
    if (position === 'right')  return { x: r.right + gap, y: r.top + r.height / 2 };
    return { x: r.left + r.width / 2, y: r.bottom + gap };
  }, [position]);

  // ── Desktop hover ──────────────────────────────────────────────
  const onMouseEnter = useCallback(() => {
    clearTimeout(hideTimer.current);
    showTimer.current = setTimeout(() => {
      setCoords(computeCoords());
      setVisible(true);
    }, 350);
  }, [computeCoords]);

  const onMouseLeave = useCallback(() => {
    clearTimeout(showTimer.current);
    hideTimer.current = setTimeout(() => setVisible(false), 80);
  }, []);

  // ── Mobile long-press ──────────────────────────────────────────
  const onTouchStart = useCallback(() => {
    holdTimer.current = setTimeout(() => {
      setCoords(computeCoords());
      setVisible(true);
      hideTimer.current = setTimeout(() => setVisible(false), 1800);
    }, 600);
  }, [computeCoords]);

  const onTouchEnd = useCallback(() => { clearTimeout(holdTimer.current); }, []);
  const onTouchMove = useCallback(() => { clearTimeout(holdTimer.current); }, []);

  // Hide on scroll so it doesn't float in the wrong place
  useEffect(() => {
    if (!visible) return;
    const hide = () => setVisible(false);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [visible]);

  if (!text) return children;

  // CSS transform to anchor the tooltip to the correct edge
  const transformMap = {
    bottom: 'translate(-50%, 0)',
    top:    'translate(-50%, -100%)',
    left:   'translate(-100%, -50%)',
    right:  'translate(0, -50%)',
  };

  return (
    <div
      ref={anchorRef}
      className="relative inline-flex"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchMove={onTouchMove}
    >
      {children}

      {visible && createPortal(
        <div
          className="pointer-events-none animate-tooltip-in"
          style={{
            position: 'fixed',
            left: coords.x,
            top: coords.y,
            transform: transformMap[position] || 'translate(-50%, 0)',
            zIndex: 99999,
            filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.5))',
          }}
        >
          <div className="bg-[#141420] border border-white/[0.12] text-white/75 text-[10px] font-body px-2.5 py-1.5 rounded-lg whitespace-nowrap leading-none">
            {text}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
