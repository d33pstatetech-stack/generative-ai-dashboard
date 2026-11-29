import { useRef, useState } from 'react';
import MediaViewer from './MediaViewer';
import Stars from './Stars';
import Badge from '../primitives/Badge';
import { timeAgo } from '../utils/format';
import { cn } from '../utils/cn';

// Runs history as a card grid: thumbnail, provider, model, status, rating and
// an expandable prompt section per run.
//
// - The prompt lives in a native <details> (searchable/accessible when open).
//   Its <summary> is the expand button; clicking the card's non-interactive
//   face also toggles it as a mouse convenience.
// - The thumbnail opens the media viewer; multiple outputs show a "+N more"
//   badge and the viewer navigates between them.
// - Rating errors surface via the notify toast (App-owned).

function promptOf(run) {
  try {
    const j = JSON.parse(run.input_preview || run.input_json || '{}');
    if (typeof j === 'string') return j;
    return j.prompt || j.input || j.text || run.input_preview || '';
  } catch {
    return run.input_preview || '';
  }
}

function parseArr(v) {
  try {
    const a = JSON.parse(v || '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

const isVideo = (u) => /\.(mp4|webm|mov)(\?|$)/i.test(u || '');
const isVideoKey = (k) => /\.(mp4|webm|mov)$/i.test(String(k || '').split('?')[0]);

// Prefer archived R2 copies (provider CDN links expire), fall back to provider
// output URLs — for ALL outputs, not just the first. Dangling r2_keys (row
// says archived, object missing from R2) 404 on /api/storage/download, so
// every R2 item carries its provider URL as a fallback; the card swaps to it
// on load error instead of showing a broken tile.
function resolveAllMedia(run) {
  const keys = parseArr(run.r2_keys_json).map(String).filter(Boolean);
  const provider = parseArr(run.output_urls_json).map(String).filter(Boolean);
  if (keys.length) {
    return keys.map((key, i) => ({
      url: `/api/storage/download?key=${encodeURIComponent(key)}`,
      // Positional fallback: N outputs were archived in order, so output N
      // is the most likely match for key N. Last resort: first provider URL.
      fallbackUrl: provider[i] || provider[0] || undefined,
      video: isVideoKey(key),
    }));
  }
  return provider.map((url) => ({ url, fallbackUrl: undefined, video: isVideo(url) }));
}

// Provider identity: icon + label + tinted border so the service reads at a
// glance without relying on color alone (label always present).
const PROVIDERS = {
  muapi: { label: 'muapi', icon: 'fa-bolt', cls: 'border-emerald-800/70 bg-emerald-950/60 text-emerald-200' },
  replicate: { label: 'replicate', icon: 'fa-repeat', cls: 'border-sky-800/70 bg-sky-950/60 text-sky-200' },
  wavespeed: { label: 'wavespeed', icon: 'fa-water', cls: 'border-violet-800/70 bg-violet-950/60 text-violet-200' },
  runpod: { label: 'runpod', icon: 'fa-microchip', cls: 'border-amber-800/70 bg-amber-950/60 text-amber-200' },
  modal: { label: 'modal', icon: 'fa-cubes', cls: 'border-cyan-800/70 bg-cyan-950/60 text-cyan-200' },
};

function RunCard({ run, onRate, ratingBusyId, onDelete, deletingId }) {
  const [viewer, setViewer] = useState(null); // { items: [{ media, run }], index }
  const detailsRef = useRef(null);
  // If an archived R2 object 404s (dangling r2_keys), swap the whole card to
  // the provider URLs rather than showing broken tiles.
  const [mediaFailed, setMediaFailed] = useState(false);
  const full = resolveAllMedia(run);
  const fallback = full.map((m) => m.fallbackUrl).filter(Boolean)
    .map((url) => ({ url, fallbackUrl: undefined, video: isVideo(url) }));
  const media = (mediaFailed && fallback.length ? fallback : full);
  const onMediaError = () => { if (!mediaFailed) setMediaFailed(true); };
  const ok = run.status === 'succeeded' || run.status === 'completed';
  const prompt = String(promptOf(run) || '');
  const prov = PROVIDERS[run.provider] ||
    { label: run.provider || 'unknown', icon: 'fa-circle-question', cls: 'border-zinc-700 bg-zinc-900 text-zinc-300' };
  const thumb = media[0];
  const busy = ratingBusyId === run.id || deletingId === run.id;

  const openViewer = (i) =>
    setViewer({ items: media.map((m) => ({ media: m, run })), index: i });

  // Deleting the run the viewer is showing leaves it pointing at media that
  // will 404, so close it first.
  const removeRun = async () => {
    const done = await onDelete(run.id, run.model);
    if (done) setViewer((v) => (v && v.items[v.index].run.id === run.id ? null : v));
  };

  return (
    <article
      className="panel !p-0 flex flex-col overflow-hidden"
      onClick={(e) => {
        // Card click (mouse convenience) toggles the prompt section. Real
        // controls, the <summary> (native toggle) and the details body (text
        // selection) keep their own click behaviour.
        if (e.target.closest('button, a, summary, details, input, select, textarea, label, video')) return;
        if (detailsRef.current) detailsRef.current.open = !detailsRef.current.open;
      }}
    >
      {thumb ? (
        <button
          type="button"
          onClick={() => openViewer(0)}
          className="group/th relative block w-full cursor-zoom-in bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400"
          aria-label={`Open media for run #${run.id} (${run.model})`}
        >
          {thumb.video ? (
            <video src={thumb.url} preload="metadata" muted playsInline onError={onMediaError} className="aspect-video w-full object-cover" />
          ) : (
            <img src={thumb.url} alt="" loading="lazy" onError={onMediaError} className="aspect-video w-full object-cover" />
          )}
          {thumb.video && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white">
                <i aria-hidden="true" className="fas fa-play text-xs" />
              </span>
            </span>
          )}
          {media.length > 1 && (
            <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded-lg border border-white/10 bg-black/70 px-2 py-0.5 text-[11px] text-white">
              +{media.length - 1} more
            </span>
          )}
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover/th:opacity-100 group-focus-visible/th:opacity-100">
            <span className="rounded-lg border border-white/10 bg-black/70 px-2.5 py-1 text-[11px] text-white">
              <i aria-hidden="true" className="fas fa-expand mr-1" />View
            </span>
          </span>
        </button>
      ) : (
        <div className="flex aspect-video w-full items-center justify-center bg-zinc-950/60 text-xs text-zinc-600">
          <i aria-hidden="true" className="fas fa-image mr-1.5" />No media saved
        </div>
      )}

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-none', prov.cls)}>
            <i aria-hidden="true" className={cn('fas', prov.icon, 'text-[10px]')} />
            {prov.label}
          </span>
          <Badge variant={ok ? 'live' : run.status === 'failed' ? 'error' : 'warn'} label={run.status || '—'} />
        </div>

        <h3 className="m-0 truncate text-sm font-semibold text-zinc-100" title={run.model}>
          {run.model}
        </h3>

        <p className="m-0 text-[11px] text-zinc-500">
          {timeAgo(run.created_at)}{run.cost_hint ? ` · ${run.cost_hint}` : ''}
        </p>

        <details ref={detailsRef} className="group/p mt-1 rounded-lg border border-zinc-800 bg-zinc-900/40">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 rounded-lg px-2.5 text-xs font-medium text-zinc-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 [&::-webkit-details-marker]:hidden">
            <i aria-hidden="true" className="fas fa-chevron-right text-[10px] transition-transform group-open/p:rotate-90" />
            Prompt
            <span className="ml-auto text-[10px] font-normal text-zinc-500">{prompt.length.toLocaleString()} chars</span>
          </summary>
          <div className="border-t border-zinc-800 px-2.5 py-2">
            <p className="m-0 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-200">
              {prompt || '—'}
            </p>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[11px]">
              <dt className="text-zinc-500">Source</dt>
              <dd className="m-0 text-zinc-400">{run.source_app || '—'}</dd>
              {run.external_job_id ? (
                <>
                  <dt className="text-zinc-500">Job id</dt>
                  <dd className="m-0 font-mono break-all text-zinc-400">{run.external_job_id}</dd>
                </>
              ) : null}
              {run.enhancement_id ? (
                <>
                  <dt className="text-zinc-500">Enhancement</dt>
                  <dd className="m-0 text-zinc-400">enh#{run.enhancement_id}</dd>
                </>
              ) : null}
              {run.created_at ? (
                <>
                  <dt className="text-zinc-500">Created</dt>
                  <dd className="m-0 text-zinc-400">{run.created_at}</dd>
                </>
              ) : null}
            </dl>
          </div>
        </details>

        <div className="mt-auto flex items-center gap-1 pt-1">
          <Stars value={run.rating} runId={run.id} onRate={onRate} disabled={busy} />
          {ratingBusyId === run.id && <span className="spinner !border-gray-600 ml-1" />}
          {onDelete && (
            <button
              type="button"
              onClick={removeRun}
              disabled={deletingId === run.id}
              className="ml-auto min-h-[44px] text-[11px] text-zinc-500 hover:text-red-400 underline disabled:opacity-60 disabled:no-underline"
              title={`Delete run #${run.id} and its archived copies`}
            >
              {deletingId === run.id ? 'Deleting…' : 'Delete'}
            </button>
          )}
        </div>
      </div>

      {viewer && (
        <MediaViewer
          media={viewer.items[viewer.index].media}
          run={viewer.items[viewer.index].run}
          items={viewer.items}
          index={viewer.index}
          onNav={(next) => setViewer((v) => ({ ...v, index: next }))}
          onClose={() => setViewer(null)}
        />
      )}
    </article>
  );
}

export default function RunCards({ runs, onRate, ratingBusyId, onDelete, deletingId }) {
  if (!runs.length) return <p className="py-8 text-center text-xs text-zinc-600">No runs match these filters.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
      {runs.map((r) => (
        <RunCard
          key={r.id}
          run={r}
          onRate={onRate}
          ratingBusyId={ratingBusyId}
          onDelete={onDelete}
          deletingId={deletingId}
        />
      ))}
    </div>
  );
}
