import { useCallback, useState } from 'react';
import { cn } from '../../utils/cn';
import { fmtBytes, timeAgo } from '../../utils/format';
import { KIND, classify, extLabel, extOf } from './fileKinds';
import LazyVideo from './LazyVideo';

// One tile in gallery view. Optimised for "scan a folder quickly":
// - Tile shape is square (aspect-square), big enough to recognise content
// - Tile shows a clear affordance for click-vs-select (selection toggle)
// - Filename sits on a dark gradient scrim at the bottom; metadata trims.
//
// Behaviour:
// - selectionMode=false (default): clicking the tile fires `onOpen`. If the
//   tile is a video, it shows a play badge; if image, the natural thumbnail.
// - selectionMode=true: clicking the tile toggles `onSelect` and renders a
//   check indicator in the corner.

function KindIcon({ kind }) {
  const cls = 'fas text-2xl';
  if (kind === KIND.VIDEO) return <i aria-hidden="true" className={cls + ' fa-film text-emerald-300'} />;
  if (kind === KIND.AUDIO) return <i aria-hidden="true" className={cls + ' fa-music text-sky-300'} />;
  if (kind === KIND.IMAGE) return <i aria-hidden="true" className={cls + ' fa-image text-emerald-300'} />;
  if (kind === KIND.TEXT)  return <i aria-hidden="true" className={cls + ' fa-file-lines text-zinc-300'} />;
  return <i aria-hidden="true" className={cls + ' fa-file text-zinc-400'} />;
}

export default function FileTile({
  object,
  url,
  selected = false,
  selecting = false,
  onOpen,
  onSelect,
  videoFallback = false, // when a "video" entry can't load, fall back to icon
}) {
  const [videoErrored, setVideoErrored] = useState(false);
  const kind = object?.kind || classify(object?.key);
  const label = (object?.key || '').split('/').filter(Boolean).pop() || object?.key || '?';
  const sizeLabel = object?.size != null ? fmtBytes(object.size) : '';
  const dateLabel = object?.uploaded ? timeAgo(object.uploaded) : '';
  const meta = [extLabel(object?.key), sizeLabel, dateLabel].filter(Boolean).join(' · ');

  const handleClick = useCallback((e) => {
    if (selecting) {
      e.preventDefault();
      onSelect?.(object?.key);
      return;
    }
    onOpen?.(object);
  }, [selecting, onSelect, onOpen, object]);

  const handleKey = useCallback((e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick(e);
    }
  }, [handleClick]);

  const preview =
    kind === KIND.IMAGE && url ? (
      <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
    ) : kind === KIND.VIDEO && url && !videoFallback && !videoErrored ? (
      <LazyVideo url={url} onError={() => setVideoErrored(true)} />
    ) : (
      <span className="flex h-full w-full items-center justify-center bg-zinc-900">
        <KindIcon kind={kind} />
      </span>
    );

  const showPlayBadge = kind === KIND.VIDEO && !videoErrored && !selecting;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={handleKey}
      aria-pressed={selected || undefined}
      aria-label={`${label}, ${kind}${meta ? ', ' + meta : ''}${selected ? ', selected' : ''}`}
      className={cn(
        'group relative aspect-square overflow-hidden rounded-xl border bg-zinc-900 text-left outline-none transition-all',
        'focus-visible:ring-2 focus-visible:ring-emerald-400',
        selecting ? 'cursor-pointer hover:border-emerald-500' : 'hover:border-emerald-500',
        selected ? 'border-emerald-400 ring-2 ring-emerald-400/60' : 'border-zinc-800',
      )}
    >
      {showPlayBadge && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 ring-1 ring-white/30 backdrop-blur transition-transform group-hover:scale-110">
            <i className="fas fa-play text-base text-white" style={{ marginLeft: 2 }} />
          </span>
        </span>
      )}

      {selecting && (
        <span aria-hidden="true" className={cn(
          'absolute left-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-md border-2',
          selected ? 'border-emerald-400 bg-emerald-500 text-zinc-950 shadow-lg' : 'border-white/40 bg-black/40 backdrop-blur',
        )}>
          {selected && <i className="fas fa-check text-[10px]" />}
        </span>
      )}

      <div className="absolute inset-0">{preview}</div>

      {/* Bottom scrim with filename + metadata. Sits above the preview but pointer-events disabled. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-2 pt-6 pb-1.5">
        <p className="truncate text-xs font-medium text-zinc-50" title={label}>{label}</p>
        <p className="truncate text-[11px] text-zinc-400" title={meta}>{meta}</p>
      </div>
    </div>
  );
}
