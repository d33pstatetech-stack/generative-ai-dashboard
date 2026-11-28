import { useEffect, useRef, useState } from 'react';
import { KIND, isMedia } from './fileKinds';

// Renders a thumbnail slot whose <video> only mounts when the tile is within
// 200px of the viewport. On error (broken clip, missing range) the parent
// gets an `onError` callback so it can swap to a static icon.
export default function LazyVideo({ url, onError, muted = true, playsInline = true, className }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setInView(true);
            obs.disconnect();
            break;
          }
        }
      },
      { rootMargin: '200px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <span ref={ref} className={'relative block h-full w-full overflow-hidden ' + (className || '')} aria-hidden="true">
      {!inView ? (
        <span className="block h-full w-full animate-pulse bg-zinc-900" />
      ) : (
        <>
          <span className="absolute inset-0 block animate-pulse bg-zinc-900" />
          <video
            src={url}
            muted={muted}
            playsInline={playsInline}
            preload="metadata"
            disablePictureInPicture
            onError={onError}
            className="relative h-full w-full object-cover"
          />
        </>
      )}
    </span>
  );
}

export { isMedia, KIND };
