import { useState } from 'react';
import PageHeader from '../primitives/PageHeader';
import Breadcrumbs from '../primitives/Breadcrumbs';
import { Toolbar, ToolbarGroup } from '../primitives/Toolbar';
import { Input } from '../primitives/Field';
import { Button, IconButton } from '../primitives/Button';
import Pill from '../primitives/Pill';
import Segmented from '../primitives/Segmented';
import Spinner from '../primitives/Spinner';
import EmptyState from '../primitives/EmptyState';
import { fetchEnhancements } from '../api';
import { useApp } from '../context/AppContext';
import EnhancementsList from '../components/EnhancementsList';

const MEDIA = [
  { value: 'all', label: 'Image + video' },
  { value: 'image', label: 'Image' },
  { value: 'video', label: 'Video' },
];

const mediaOf = (m) => (/video|wan|h3|hailuo|kling|ltx|seedance|pixverse|vidu|sora|veo|avatar|lipsync|heygen|animate|moond|hunyuan/i.test(m || '') ? 'video' : 'image');

export default function EnhancementsPage() {
  const { toast } = useApp();
  const [model, setModel] = useState('');
  const [providers, setProviders] = useState([]); // array of provider strings (""=off)
  const [media, setMedia] = useState('all');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await fetchEnhancements({ model_like: model.trim(), limit: 200 });
      setItems(r);
      setLoaded(true);
    } catch (e) {
      toast(`Enhancements failed: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const provAvail = [...new Set(items.map((e) => e.target_provider || e.source_app).filter(Boolean))].sort();
  const filtered = items.filter((e) => {
    const p = e.target_provider || e.source_app || '';
    if (providers.length && !providers.includes(p)) return false;
    if (media !== 'all' && mediaOf(e.target_model) !== media) return false;
    return true;
  });
  const toggleProv = (p) => setProviders((s) => (s.includes(p) ? s.filter((x) => x !== p) : [...s, p]));

  return (
    <>
      <PageHeader
        breadcrumb={<Breadcrumbs items={[{ to: '/', label: 'Overview' }, { label: 'Enhancements' }]} />}
        title="Enhancements"
        subtitle="Raw → enhanced prompt pairs shared across all generator apps. Filter by target provider or model."
        actions={
          <Button variant="primary" onClick={load} disabled={loading}>
            {loading ? <Spinner /> : <i aria-hidden="true" className="fas fa-magnifying-glass" />}
            Search
          </Button>
        }
      />
      <Toolbar className="mb-4">
        <ToolbarGroup className="grow">
          <Input
            placeholder="target model contains…"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            onKeyDown={(e) => {
              // IME-safe enter-to-submit (isComposing / keyCode 229 guard).
              if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) load();
            }}
            aria-label="Enhancement model filter"
          />
        </ToolbarGroup>
      </Toolbar>
      <Toolbar className="mb-4">
        <ToolbarGroup role="group" aria-label="Provider filter" className="flex-wrap">
          {provAvail.length === 0 ? (
            <span className="text-xs text-zinc-500">Search to load providers</span>
          ) : provAvail.map((p) => (
            <Pill key={p} active={providers.includes(p)} onToggle={() => toggleProv(p)} label={p} />
          ))}
          {!!providers.length && (
            <Button variant="ghost" size="sm" onClick={() => setProviders([])}>clear providers</Button>
          )}
        </ToolbarGroup>
      </Toolbar>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={media} onChange={setMedia} options={MEDIA} ariaLabel="Media type" />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-zinc-500"><Spinner /> Loading…</div>
      ) : !loaded ? (
        <EmptyState
          icon="fa-wand-magic-sparkles"
          title="No enhancements loaded yet"
          body="Click Search to load the 200 most recent entries from across all apps."
          actionLabel="Search now"
          action="Search now"
          onAction={load}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="fa-filter"
          title="No enhancements match these filters"
          body="Clear the provider or media filter to see more."
          actionLabel="Clear filters"
          action="Clear filters"
          onAction={() => { setProviders([]); setMedia('all'); }}
        />
      ) : (
        <EnhancementsList items={filtered} />
      )}
    </>
  );
}
