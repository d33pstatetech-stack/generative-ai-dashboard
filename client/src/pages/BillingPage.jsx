import { useEffect, useState } from 'react';
import PageHeader from '../primitives/PageHeader';
import Breadcrumbs from '../primitives/Breadcrumbs';
import { Card } from '../primitives/Card';
import EmptyState from '../primitives/EmptyState';
import { fetchBalances } from '../api';
import { useApp } from '../context/AppContext';
import { money } from '../utils/format';
import Badge from '../primitives/Badge';

export default function BillingPage() {
  const { links, linksNote } = useApp();
  const [balances, setBalances] = useState(null);
  const billingLinks = links.filter((l) => l.kind === 'billing' && !l.id.startsWith('runpod'));

  useEffect(() => {
    fetchBalances(false).then(setBalances).catch(() => {});
  }, []);

  return (
    <>
      <PageHeader
        breadcrumb={<Breadcrumbs items={[{ to: '/', label: 'Overview' }, { label: 'Billing' }]} />}
        title="Billing"
        subtitle="Live balances for muapi, wavespeed and RunPod; manual entries for replicate and modal (no public API)."
      />
      <section aria-labelledby="balances" className="mb-6">
        <h2 id="balances" className="m-0 mb-3 text-sm font-semibold uppercase tracking-wider text-emerald-200">Provider balances</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {balances && Object.entries(balances).map(([k, b]) => (
            <Card key={k} tier={2} className="flex flex-col gap-2">
              <header className="flex items-center justify-between">
                <h3 className="m-0 text-sm font-semibold capitalize text-zinc-100">{k}</h3>
                <Badge
                  variant={b.error ? 'error' : b.manual ? 'warn' : 'live'}
                  label={b.manual ? 'Manual' : b.source || (b.error ? 'Error' : 'Live')}
                  icon={b.error ? 'fa-circle-xmark' : b.manual ? 'fa-pen' : 'fa-circle-check'}
                />
              </header>
              {b.balance != null && (
                <p className="m-0 font-mono text-2xl text-zinc-100 tabular-nums">{money(b.balance)}</p>
              )}
              {b.spend30d != null && (
                <p className="m-0 font-mono text-2xl text-zinc-100 tabular-nums">${b.spend30d.toFixed(2)} <span className="text-xs text-zinc-500">30d spend</span></p>
              )}
              {b.manual && (
                <p className="m-0 text-xs text-zinc-500">Manual: {b.manual.value ?? '—'}{b.manual.note ? ` · ${b.manual.note}` : ''}</p>
              )}
              {b.error && (
                <p className="m-0 text-xs text-red-300" role="alert">{b.error}</p>
              )}
              {b.hint && !b.error && (
                <p className="m-0 text-xs text-zinc-500">{b.hint}</p>
              )}
              {b.billingUrl && (
                <a href={b.billingUrl} target="_blank" rel="noreferrer" className="mt-auto inline-flex items-center gap-1 self-start text-xs font-semibold text-emerald-300 hover:text-white">
                  Open billing <i aria-hidden="true" className="fas fa-arrow-up-right-from-square text-[10px]" />
                </a>
              )}
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="links">
        <h2 id="links" className="m-0 mb-3 text-sm font-semibold uppercase tracking-wider text-emerald-200">Billing links</h2>
        {billingLinks.length ? (
          <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2">
            {billingLinks.map((l) => (
              <li key={l.id}>
                <Card as="a" href={l.url} target="_blank" rel="noreferrer" tier={1} className="block transition-colors hover:border-emerald-500">
                  <h3 className="m-0 text-sm font-semibold text-zinc-100">{l.title}</h3>
                  {l.desc && <p className="m-0 mt-1 text-xs text-zinc-500">{l.desc}</p>}
                  <p className="m-0 mt-2 text-xs text-emerald-300">Open billing <i aria-hidden="true" className="fas fa-arrow-up-right-from-square text-[10px]" /></p>
                </Card>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon="fa-link"
            title="No billing links"
            body={linksNote ? `Worker reported: ${linksNote}.` : 'Add billing endpoints to /api/links (kind=billing) on the worker.'}
          />
        )}
      </section>
    </>
  );
}
