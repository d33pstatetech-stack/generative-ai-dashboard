import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../primitives/PageHeader';
import { Card, CardHeader } from '../primitives/Card';
import Badge from '../primitives/Badge';
import Skeleton from '../primitives/Skeleton';
import Spinner from '../primitives/Spinner';
import { Button } from '../primitives/Button';
import Tooltip from '../primitives/Tooltip';
import { useApp } from '../context/AppContext';
import { fetchStats } from '../api';
import { money, pct, fmtBytes } from '../utils/format';

// Overview: balances strip, four stat tiles, by-provider / top-models cards,
// shortcuts into the most-used pages. Built intentionally as a wide-screen
// dashboard so the rest of the app can stay focused on one task at a time.

function StatTile({ label, value, icon, sub, loading }) {
  return (
    <Card tier={1} className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        <i aria-hidden="true" className={`fas ${icon} text-emerald-400`} />
        <span>{label}</span>
      </div>
      <div className="font-mono text-2xl font-bold text-zinc-50 tabular-nums">
        {loading ? <Skeleton variant="title" /> : (value ?? '—')}
      </div>
      {sub && <div className="text-xs text-zinc-500">{sub}</div>}
    </Card>
  );
}

function BalanceTile({ label, value, sub, tone = 'live', loading, onRefresh, refreshing, errorMsg }) {
  return (
    <Card tier={2} className="flex flex-col gap-1">
      <header className="flex items-center justify-between">
        <h3 className="m-0 text-xs font-semibold uppercase tracking-wider text-zinc-400">{label}</h3>
        <Badge
          variant={errorMsg ? 'error' : tone}
          label={loading ? 'Loading' : (errorMsg ? 'Error' : (tone === 'live' ? 'Live' : 'Cached'))}
          icon={errorMsg ? 'fa-circle-xmark' : tone === 'live' ? 'fa-circle-check' : 'fa-database'}
        />
      </header>
      <p className="m-0 font-mono text-2xl font-bold text-zinc-50 tabular-nums">{value ?? (loading ? <Spinner /> : '—')}</p>
      {sub && <p className="m-0 truncate text-xs text-zinc-500" title={sub}>{sub}</p>}
      {errorMsg && <p className="m-0 text-xs text-red-300" role="alert">{errorMsg}</p>}
    </Card>
  );
}

const APP_FALLBACKS = [
  { id: 'muapi', title: 'MuAPI', blurb: 'Largest video-model selection (Hailuo H3, Veo, Kling, Wan, Seedance…)', url: 'https://muapi-prompt-generator.d33pstatetech.workers.dev' },
  { id: 'replicate', title: 'Replicate', blurb: 'Cheapest, most controllable image + custom LoRAs (Flux, Qwen-Image, Wan).', url: 'https://replicate-prompt-orchestrator.d33pstatetech.workers.dev' },
  { id: 'wavespeed', title: 'WaveSpeed', blurb: '1,000+ models, $0.005/run bulk experimentation with cost estimator.', url: 'https://wavespeed-prompt-generator.d33pstatetech.workers.dev' },
  { id: 'prompt-atlas', title: 'Prompt Atlas', blurb: 'Browse the per-model guide library built from historical runs.', url: './prompt-atlas.html' },
];

export default function DashboardPage() {
  const { balances, balancesLoading, balancesError, refreshBalances, links, health, toast, customLoras, centralLoras } = useApp();
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await fetchStats();
        if (!cancelled) setStats(s);
      } catch (e) {
        if (!cancelled) toast(`Stats failed: ${e.message}`, 'error');
      } finally {
        if (!cancelled) setStatsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [toast]);

  const apps = links.filter((l) => l.kind === 'app');
  const appCards = apps.length ? apps.map((a) => ({ ...a, blurb: APP_FALLBACKS.find((x) => x.id === a.id)?.blurb || a.title })) : APP_FALLBACKS;

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={health ? `Worker v${health.version || '?'} — ${health.bindings?.db ? 'D1 ok' : 'no D1'} · ${health.bindings?.r2 ? 'R2 ok' : 'no R2'}` : 'Hub for your generative AI projects'}
        actions={
          <Button variant="secondary" size="md" onClick={() => refreshBalances(true)} disabled={balancesLoading}>
            {balancesLoading ? <Spinner /> : <i aria-hidden="true" className="fas fa-rotate" />}
            Refresh balances
          </Button>
        }
      />

      <section aria-labelledby="balances-heading" className="mb-6">
        <header className="mb-3 flex items-end justify-between gap-3">
          <h2 id="balances-heading" className="m-0 text-sm font-semibold uppercase tracking-wider text-emerald-200">Balances</h2>
          <Link to="/billing" className="text-xs font-medium text-emerald-300 hover:text-white">View billing →</Link>
        </header>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <BalanceTile
            label="MuAPI"
            value={balances?.muapi?.balance != null ? money(balances.muapi.balance) : null}
            sub={balances?.muapi?.source}
            tone="live"
            loading={balancesLoading && !balances}
            errorMsg={balancesError || balances?.muapi?.error}
          />
          <BalanceTile
            label="WaveSpeed"
            value={balances?.wavespeed?.balance != null ? money(balances.wavespeed.balance) : null}
            sub={balances?.wavespeed?.source}
            tone="live"
            loading={balancesLoading && !balances}
            errorMsg={balances?.wavespeed?.error}
          />
          <BalanceTile
            label="RunPod 30d"
            value={balances?.runpod?.spend30d != null ? money(balances.runpod.spend30d) : null}
            sub={balances?.runpod?.source}
            tone="warn"
            loading={balancesLoading && !balances}
            errorMsg={balances?.runpod?.error}
          />
          <BalanceTile
            label="R2 used"
            value={null}
            sub="see Files page for usage meter"
            tone="info"
            loading={balancesLoading && !balances}
          />
        </div>
      </section>

      <section aria-labelledby="stats-heading" className="mb-6">
        <header className="mb-3 flex items-end justify-between gap-3">
          <h2 id="stats-heading" className="m-0 text-sm font-semibold uppercase tracking-wider text-emerald-200">Stats</h2>
          <Button variant="ghost" size="sm" onClick={() => { setStatsLoading(true); fetchStats().then(setStats).catch((e) => toast(`Stats failed: ${e.message}`, 'error')).finally(() => setStatsLoading(false)); }} disabled={statsLoading}>
            {statsLoading ? <Spinner /> : <i aria-hidden="true" className="fas fa-rotate" />} Refresh
          </Button>
        </header>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Total runs"   value={stats?.runs}        icon="fa-list-check" sub="across all providers" loading={statsLoading} />
          <StatTile label="With R2 media" value={stats?.with_r2}    icon="fa-hard-drive" sub="archived to free-tier R2" loading={statsLoading} />
          <StatTile label="Rated"        value={stats?.rated}       icon="fa-star" sub={stats?.avg_rating != null ? `avg ${Number(stats.avg_rating).toFixed(2)}` : 'no ratings yet'} loading={statsLoading} />
          <StatTile label="Enhancements" value={stats?.enhancements} icon="fa-wand-magic-sparkles" sub="raw → enhanced pairs" loading={statsLoading} />
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          <Card tier={1}>
            <CardHeader title="By provider" />
            {(stats?.by_provider || []).length === 0 && <p className="text-xs text-zinc-500">No runs yet.</p>}
            <ul className="m-0 list-none p-0">
              {(stats?.by_provider || []).map((r) => (
                <li key={r.provider} className="flex items-center justify-between border-b border-zinc-800/60 py-1.5 text-xs last:border-0">
                  <span className="text-zinc-300">{r.provider}</span>
                  <span className="font-mono tabular-nums text-zinc-400">{r.c}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card tier={1}>
            <CardHeader
              title="Top models"
              actions={<Tooltip label="Most-used models in the last batch of runs." />}
            />
            {(stats?.by_model || []).length === 0 && <p className="text-xs text-zinc-500">No runs yet.</p>}
            <ul className="m-0 list-none p-0">
              {(stats?.by_model || []).slice(0, 8).map((r) => (
                <li key={r.model} className="flex items-center justify-between gap-2 border-b border-zinc-800/60 py-1.5 text-xs last:border-0">
                  <span className="truncate text-zinc-300" title={r.model}>{r.model}</span>
                  <span className="font-mono flex-none tabular-nums text-zinc-400">{r.c}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card tier={1}>
            <CardHeader
              title="Top rated"
              actions={<Tooltip label="Models with ≥2 ratings, ordered by average rating." />}
            />
            {(stats?.top_rated_models || []).length === 0
              ? <p className="text-xs text-zinc-500">Rate runs to build this list.</p>
              : (
                <ul className="m-0 list-none p-0">
                  {(stats?.top_rated_models || []).slice(0, 8).map((r) => (
                    <li key={r.model} className="flex items-center justify-between gap-2 border-b border-zinc-800/60 py-1.5 text-xs last:border-0">
                      <span className="truncate text-zinc-300" title={r.model}>{r.model}</span>
                      <span className="font-mono flex-none text-amber-300">★{Number(r.avg).toFixed(1)} ({r.c})</span>
                    </li>
                  ))}
                </ul>
              )}
          </Card>
        </div>
      </section>

      <section aria-labelledby="quick-heading" className="mb-6">
        <header className="mb-3 flex items-end justify-between gap-3">
          <h2 id="quick-heading" className="m-0 text-sm font-semibold uppercase tracking-wider text-emerald-200">Generator apps</h2>
        </header>
        <ul className="m-0 grid grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {appCards.map((a) => (
            <li key={a.id}>
              <Card as="a" href={a.url} target="_blank" rel="noreferrer" tier={1} className="flex h-full flex-col gap-2 transition-colors hover:border-emerald-500">
                <header className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-base font-bold text-zinc-50">{a.title}</h3>
                  <i aria-hidden="true" className="fas fa-arrow-up-right-from-square text-xs text-emerald-300" />
                </header>
                {a.blurb && <p className="m-0 text-xs leading-relaxed text-zinc-400">{a.blurb}</p>}
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="tools-heading">
        <header className="mb-3 flex items-end justify-between gap-3">
          <h2 id="tools-heading" className="m-0 text-sm font-semibold uppercase tracking-wider text-emerald-200">Shortcuts</h2>
        </header>
        <ul className="m-0 grid grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { to: '/files', label: 'Browse R2 files', icon: 'fa-folder-open', sub: 'browse · upload · delete' },
            { to: '/runs', label: 'Review recent runs', icon: 'fa-clock-rotate-left', sub: 'rate, delete, view media' },
            { to: '/enhancements', label: 'See prompt enhancements', icon: 'fa-wand-magic-sparkles', sub: `${stats?.enhancements ?? 0} total` },
            { to: '/loras', label: 'Manage LoRAs', icon: 'fa-layer-group', sub: `${(centralLoras?.length || 0) + customLoras.length} entries` },
            { to: '/tools/headshots', label: 'Split a headshot sheet', icon: 'fa-scissors', sub: '3×3 · 3×2 · 1×4 to headshots/' },
            { to: '/tools/mask', label: 'Paint an inpaint mask', icon: 'fa-paintbrush', sub: 'export full-res PNG' },
          ].map((s) => (
            <li key={s.to}>
              <Link to={s.to} className="block">
                <Card tier={1} className="h-full transition-colors hover:border-emerald-500">
                  <i aria-hidden="true" className={`fas ${s.icon} text-emerald-300`} />
                  <h3 className="m-0 mt-2 text-sm font-semibold text-zinc-100">{s.label}</h3>
                  <p className="m-0 mt-0.5 text-xs text-zinc-500">{s.sub}</p>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
