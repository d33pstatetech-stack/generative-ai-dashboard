import { useEffect, useState } from 'react';

// True when the user has asked the OS to reduce motion. Used to disable
// hover transforms, smooth scroll, and CSS transitions in spots where motion
// is decorative (not functional).
export function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const h = (e) => setReduce(e.matches);
    mql.addEventListener?.('change', h);
    return () => mql.removeEventListener?.('change', h);
  }, []);
  return reduce;
}
