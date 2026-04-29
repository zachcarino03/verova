import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

export default function PageTransition({ children }) {
  const location = useLocation();
  const [displayChildren, setDisplayChildren] = useState(children);
  const [phase, setPhase] = useState('idle'); // idle | out | in
  const prevKey = useRef(location.key);
  const transitioning = useRef(false);

  useEffect(() => {
    if (location.key === prevKey.current) return;
    prevKey.current = location.key;

    transitioning.current = true;
    setPhase('out');
    const exitTimer = setTimeout(() => {
      setDisplayChildren(children);
      setPhase('in');
      const enterTimer = setTimeout(() => {
        transitioning.current = false;
        setPhase('idle');
      }, 220);
      return () => clearTimeout(enterTimer);
    }, 160);

    return () => { clearTimeout(exitTimer); transitioning.current = false; };
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep in sync for in-page updates (modal state etc.) — blocked during transitions
  useEffect(() => {
    if (!transitioning.current && phase === 'idle') setDisplayChildren(children);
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
