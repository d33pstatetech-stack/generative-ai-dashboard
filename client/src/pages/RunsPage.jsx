import { useEffect, useRef, useState } from 'react';
import PageHeader from '../primitives/PageHeader';
import Breadcrumbs from '../primitives/Breadcrumbs';
import { Field, Select, Input } from '../primitives/Field';
import { Button } from '../primitives/Button';
import Spinner from '../primitives/Spinner';
import EmptyState from '../primitives/EmptyState';
import { fetchRuns, fetchStats } from '../api';
import { useApp } from '../context/AppContext';
import RunCards from '../components/RunCards';
import { cn } from '../utils/cn';

const DEFAULT_FILTERS = { provider: '', model_like: '', status: '', min_rating: '', order: 'newest' };

// Runs history page. All filters live in one collapsible dropdown at the top
// (a native <details>) so the run cards own the viewport — nothing sticks to
// the screen while scrolling. The collapsed summary shows the active filters,
// so the current narrowing is visible without reopening the panel.
function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function RunsPage() {
  const { toast, rateRun, deleteRunAction } = useApp();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const debouncedModel = useDebounced(filters.model_like, 350);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [ratingBusyId, setRatingBusyId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const filtersRef = useRef(null);

  const load = async (f = filters) => {
    setLoading(true);
    try {
      const unrated = f.min_rating === 'unrated';
      setRuns(await fetchRuns({ ...f, model_like: f.model_like, min_rating: unrated ? '' : f.min_rating, unrated }));
    } catch (e) {
      toast(`Runs failed: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load({ ...filters, model_like: debouncedModel }); /* eslint-disable-line */ }, [debouncedModel]);
  useEffect(() => { fetchStats().then(setStats).catch(() => {}); }, []);

  // Apply non-search filter changes automatically.
  useEffect(() => {
    const t = setTimeout(() => load(filters), 0);
    return () => clearTimeout(t);
    /* eslint-disable-next-line */
  }, [filters.provider, filters.status, filters.min_rating, filters.order]);

  const onRate = async (id, rating) => {
    setRatingBusyId(id);
    try {
      await rateRun({ id, rating });
      setRuns((rs) => rs.map((r) => (r.id === id ? { ...r, rating } : r)));
      toast(`Rated run #${id} → ${rating}★`, 'success');
      fetchStats().then(setStats).catch(() => {});
    } catch (e) {
      toast(`Rate failed: ${e.message}`, 'error');
    } finally {
      setRatingBusyId(null);
    }
  };

  const onDelete = async (id, model) => {
    if (!window.confirm(`Delete run #${id}${model ? ` (${model})` : ''}? Archived copies are removed too.`)) return;
    setDeletingId(id);
    const ok = await deleteRunAction(id, toast);
    if (ok) {
      setRuns((rs) => rs.filter((r) => r.id !== id));
      fetchStats().then(setStats).catch(() => {});
    }
    setDeletingId(null);
  };

  const reset = () => {
    setFilters(DEFAULT_FILTERS);
  };

  // Human-readable chips for the collapsed summary: the current narrowing is
  // always visible without reopening the panel.
  const activeChips = [
    filters.provider && `provider: ${filters.provider}`,
    filters.model_like && `model: ${filters.model_like}`,
    filters.status && `status: ${filters.status}`,
    filters.min_rating && (filters.min_rating === 'unrated' ? 'unrated only' : `≥${filters.min_rating}★`),
    filters.order !== 'newest' && 'top rated first',
  ].filter(Boolean);
  const activeCount = activeChips.length;

  return (
    <>
      <PageHeader
        breadcrumb={<Breadcrumbs items={[{ to: '/', label: 'Overview' }, { label: 'Runs' }]} />}
        title="Runs history"
        subtitle="Every logged generation from all frontends. Rate outputs 1–5 — top-rated prompts become few-shot examples."
        badges={stats ? <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-xs text-emerald-300">{stats.runs ?? 0} total · {stats.rated ?? 0} rated</span> : null}
        actions={<Button variant="secondary" size="md" onClick={() => load(filters)} disabled={loading} icon="fa-rotate">Refresh</Button>}
      />

      {/* Filters dropdown: collapsed = one compact row; open = bounded-width
          panel (never full-bleed). Native <details> keeps it accessible and
          findable-in-page when open. */}
      <details ref={filtersRef} className="group/f mb-4 w-fit max-w-full rounded-xl border border-zinc-800 bg-zinc-900/40">
        <summary className={cn(
          'flex min-h-[44px] w-fit max-w-full cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm font-medium text-zinc-200 hover:text-white',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 [&::-webkit-details-marker]:hidden',
        )}>
          <i aria-hidden="true" className="fas fa-filter text-xs text-zinc-400" />
          Filters
          {activeCount > 0 && (
            <span className="rounded-full bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">{activeCount}</span>
          )}
          {activeCount > 0 && (
            <span className="hidden max-w-[min(28rem,50vw)] truncate text-[11px] font-normal text-zinc-500 sm:inline">
              {activeChips.join(' · ')}
            </span>
          )}
          <i aria-hidden="true" className="fas fa-chevron-down ml-1 text-[10px] text-zinc-500 transition-transform group-open/f:rotate-180" />
        </summary>

        <div className="w-[min(90vw,36rem)] border-t border-zinc-800 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Provider">
              {({ id, ref }) => (
                <Select id={id} ref={ref} value={filters.provider} onChange={(e) => setFilters((f) => ({ ...f, provider: e.target.value }))}>
                  <option value="">all providers</option>
                  <option value="muapi">muapi</option>
                  <option value="replicate">replicate</option>
                  <option value="wavespeed">wavespeed</option>
                  <option value="runpod-comfyui">runpod</option>
                  <option value="modal">modal</option>
                </Select>
              )}
            </Field>
            <Field label="Model contains">
              {({ id, ref }) => (
                <Input id={id} ref={ref} placeholder="e.g. flux, wan…" value={filters.model_like} onChange={(e) => setFilters((f) => ({ ...f, model_like: e.target.value }))} />
              )}
            </Field>
            <Field label="Status">
              {({ id, ref }) => (
                <Select id={id} ref={ref} value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}>
                  <option value="">any status</option>
                  <option value="succeeded">succeeded</option>
                  <option value="completed">completed</option>
                  <option value="failed">failed</option>
                </Select>
              )}
            </Field>
            <Field label="Rating">
              {({ id, ref }) => (
                <Select id={id} ref={ref} value={filters.min_rating} onChange={(e) => setFilters((f) => ({ ...f, min_rating: e.target.value }))}>
                  <option value="">any rating</option>
                  <option value="unrated">unrated only</option>
                  <option value="5">5 stars or better</option>
                  <option value="4">4 stars or better</option>
                  <option value="3">3 stars or better</option>
                </Select>
              )}
            </Field>
            <Field label="Sort order">
              {({ id, ref }) => (
                <Select id={id} ref={ref} value={filters.order} onChange={(e) => setFilters((f) => ({ ...f, order: e.target.value }))}>
                  <option value="newest">newest first</option>
                  <option value="top">top rated first</option>
                </Select>
              )}
            </Field>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Button variant="ghost" onClick={reset} disabled={activeCount === 0}>Reset</Button>
            <Button variant="secondary" onClick={() => { if (filtersRef.current) filtersRef.current.open = false; }}>Done</Button>
          </div>
        </div>
      </details>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          <Spinner /> Loading runs…
        </div>
      ) : runs.length === 0 ? (
        <EmptyState
          icon="fa-magnifying-glass"
          title="No runs match these filters"
          body="Try clearing filters or changing the search term."
          actionLabel="Reset filters"
          action="Reset filters"
          onAction={reset}
        />
      ) : (
        <RunCards runs={runs} onRate={onRate} ratingBusyId={ratingBusyId} onDelete={onDelete} deletingId={deletingId} />
      )}
    </>
  );
}
