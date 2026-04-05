import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * PageTransition — wraps route children in a smooth fade + subtle upward slide.
 * Triggered on every location change. Matched to ~180ms so it feels instant
 * but never abrupt.
 */
export default function PageTransition({ children }) {
  const location = useLocation();
  const [displayChildren, setDisplayChildren] = useState(children);
  const [phase, setPhase] = useState('idle'); // idle | out | in
  const prevKey = useRef(location.key);

  useEffect(() => {
    if (location.key === prevKey.current) return;
    prevKey.current = location.key;

    // Start exit
    setPhase('out');
    const exitTimer = setTimeout(() => {
      // Swap content mid-transition
      setDisplayChildren(children);
      setPhase('in');
      const enterTimer = setTimeout(() => setPhase('idle'), 220);
      return () => clearTimeout(enterTimer);
    }, 160);

    return () => clearTimeout(exitTimer);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // When children update without a route change (e.g. modal state), keep in sync
  useEffect(() => {
    if (phase === 'idle') setDisplayChildren(children);
  }, [children, phase]);

  const style = {
    transition: 'opacity 160ms cubic-bezier(0.4,0,0.2,1), transform 160ms cubic-bezier(0.4,0,0.2,1)',
    opacity: phase === 'out' ? 0 : 1,
    transform: phase === 'out'
      ? 'translateY(6px)'
      : phase === 'in'
        ? 'translateY(4px)'
        : 'translateY(0)',
    width: '100%',
    height: '100%',
  };

  return (
    <div style={style}>
      {displayChildren}
    </div>
  );
}
