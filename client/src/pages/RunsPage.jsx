import { useEffect, useState } from 'react';
import PageHeader from '../primitives/PageHeader';
import Breadcrumbs from '../primitives/Breadcrumbs';
import { Toolbar, ToolbarGroup, ToolbarDivider, ToolbarSpacer } from '../primitives/Toolbar';
import { Select, Input } from '../primitives/Field';
import { Button } from '../primitives/Button';
import Spinner from '../primitives/Spinner';
import EmptyState from '../primitives/EmptyState';
import { fetchRuns, fetchStats } from '../api';
import { useApp } from '../context/AppContext';
import RunsTable from '../components/RunsTable';

const DEFAULT_FILTERS = { provider: '', model_like: '', status: '', min_rating: '', order: 'newest' };

// Runs history page: filter toolbar + result list. Each filter mutation
// debounces only the model_like input (type-to-search), other selects apply
// immediately on change.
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

  const load = async (f = filters) => {
    setLoading(true);
    try {
      const unrated = f.min_rating === 'unrated';
      setRuns(await fetchRuns({ ...f, model_like: debouncedModel, min_rating: unrated ? '' : f.min_rating, unrated }));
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

  return (
    <>
      <PageHeader
        breadcrumb={<Breadcrumbs items={[{ to: '/', label: 'Overview' }, { label: 'Runs' }]} />}
        title="Runs history"
        subtitle="Every logged generation from all frontends. Rate outputs 1–5 — top-rated prompts become few-shot examples."
        badges={stats ? <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-xs text-emerald-300">{stats.runs ?? 0} total · {stats.rated ?? 0} rated</span> : null}
        actions={<Button variant="secondary" size="md" onClick={() => load(filters)} disabled={loading} icon="fa-rotate">Refresh</Button>}
      />
      <Toolbar className="mb-4" sticky>
        <ToolbarGroup className="grow">
          <Select aria-label="Provider filter" value={filters.provider} onChange={(e) => setFilters((f) => ({ ...f, provider: e.target.value }))}>
            <option value="">all providers</option>
            <option value="muapi">muapi</option>
            <option value="replicate">replicate</option>
            <option value="wavespeed">wavespeed</option>
            <option value="runpod">runpod</option>
            <option value="modal">modal</option>
          </Select>
          <Input aria-label="Model filter" placeholder="model contains…" value={filters.model_like} onChange={(e) => setFilters((f) => ({ ...f, model_like: e.target.value }))} />
          <Select aria-label="Status filter" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}>
            <option value="">any status</option>
            <option value="succeeded">succeeded</option>
            <option value="completed">completed</option>
            <option value="failed">failed</option>
          </Select>
          <Select aria-label="Rating filter" value={filters.min_rating} onChange={(e) => setFilters((f) => ({ ...f, min_rating: e.target.value }))}>
            <option value="">any rating</option>
            <option value="unrated">unrated only</option>
            <option value="5">5 stars or better</option>
            <option value="4">4 stars or better</option>
            <option value="3">3 stars or better</option>
          </Select>
          <Select aria-label="Sort order" value={filters.order} onChange={(e) => setFilters((f) => ({ ...f, order: e.target.value }))}>
            <option value="newest">newest first</option>
            <option value="top">top rated first</option>
          </Select>
        </ToolbarGroup>
        <Button variant="ghost" onClick={reset}>Reset</Button>
      </Toolbar>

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
        <RunsTable runs={runs} onRate={onRate} ratingBusyId={ratingBusyId} onDelete={onDelete} deletingId={deletingId} />
      )}
    </>
  );
}
