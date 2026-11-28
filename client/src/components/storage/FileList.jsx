import { cn } from '../../utils/cn';
import { fmtBytes, timeAgo } from '../../utils/format';
import { KIND, classify, extLabel } from './fileKinds';

// Compact list view: name, kind, size, modified, with selection checkbox in
// selection mode. Columns collapse gracefully on narrow screens.

function KindBadge({ kind }) {
  const tone =
    kind === KIND.IMAGE ? 'bg-emerald-950 text-emerald-200 border-emerald-800' :
    kind === KIND.VIDEO ? 'bg-sky-950 text-sky-200 border-sky-800' :
    kind === KIND.AUDIO ? 'bg-purple-950 text-purple-200 border-purple-800' :
    kind === KIND.TEXT  ? 'bg-zinc-800 text-zinc-200 border-zinc-700' :
                          'bg-zinc-900 text-zinc-400 border-zinc-700';
  const label =
    kind === KIND.IMAGE ? 'Image' :
    kind === KIND.VIDEO ? 'Video' :
    kind === KIND.AUDIO ? 'Audio' :
    kind === KIND.TEXT  ? 'Document' : 'File';
  return <span className={cn('inline-flex items-center rounded border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider', tone)}>{label}</span>;
}

function FileIcon({ kind }) {
  if (kind === KIND.IMAGE) return <i aria-hidden="true" className="fas fa-image text-emerald-300" />;
  if (kind === KIND.VIDEO) return <i aria-hidden="true" className="fas fa-film text-sky-300" />;
  if (kind === KIND.AUDIO) return <i aria-hidden="true" className="fas fa-music text-purple-300" />;
  if (kind === KIND.TEXT)  return <i aria-hidden="true" className="fas fa-file-lines text-zinc-300" />;
  return <i aria-hidden="true" className="fas fa-file text-zinc-400" />;
}

export default function FileList({ objects, urls, selected = [], selecting = false, onOpen, onSelect, sorting, onSort }) {
  const isSel = (k) => selected.includes(k);
  const sortIcon = (k) => sorting?.key === k ? (sorting.dir === 'asc' ? 'fa-arrow-up-short-wide' : 'fa-arrow-down-wide-short') : 'fa-sort';
  const handleHeader = (key) => onSort?.(key);

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800">
      <table className="hidden w-full text-sm sm:table">
        <thead>
          <tr className="bg-zinc-900/80 text-[11px] uppercase tracking-wider text-zinc-400">
            <th aria-label="Select" className="w-10 px-3 py-2 text-left"></th>
            <th className="px-3 py-2 text-left">
              <button type="button" onClick={() => handleHeader('name')} className="inline-flex items-center gap-1 hover:text-zinc-100">
                <span>Name</span>
                <i className={'fas ' + sortIcon('name')} aria-hidden="true" />
              </button>
            </th>
            <th className="px-3 py-2 text-left">Type</th>
            <th className="px-3 py-2 text-right">
              <button type="button" onClick={() => handleHeader('size')} className="inline-flex items-center gap-1 hover:text-zinc-100">
                <span>Size</span>
                <i className={'fas ' + sortIcon('size')} aria-hidden="true" />
              </button>
            </th>
            <th className="px-3 py-2 text-right">
              <button type="button" onClick={() => handleHeader('uploaded')} className="inline-flex items-center gap-1 hover:text-zinc-100">
                <span>Modified</span>
                <i className={'fas ' + sortIcon('uploaded')} aria-hidden="true" />
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {objects.length === 0 && (
            <tr>
              <td colSpan={selecting ? 5 : 4} className="px-3 py-6 text-center text-xs text-zinc-500">Nothing here.</td>
            </tr>
          )}
          {objects.map((o) => {
            const kind = o.kind || classify(o.key);
            const sel = isSel(o.key);
            const label = (o.key || '').split('/').filter(Boolean).pop() || o.key;
            return (
              <tr
                key={o.key}
                className={cn(
                  'border-t border-zinc-800/60 transition-colors',
                  selecting ? 'cursor-pointer hover:bg-zinc-900' : 'cursor-pointer hover:bg-zinc-900',
                  sel && 'bg-emerald-950/30',
                )}
                onClick={() => selecting ? onSelect?.(o.key) : onOpen?.(o)}
              >
                <td className="px-3 py-2">
                  {selecting ? (
                    <span className={cn('flex h-5 w-5 items-center justify-center rounded border-2', sel ? 'border-emerald-400 bg-emerald-500 text-zinc-950' : 'border-zinc-600 bg-zinc-900')}>
                      {sel && <i className="fas fa-check text-[10px]" aria-hidden="true" />}
                    </span>
                  ) : (
                    <FileIcon kind={kind} />
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    {!selecting && <FileIcon kind={kind} />}
                    <span className="truncate font-medium text-zinc-100" title={o.key}>{label}</span>
                    <span className="ml-1 text-[11px] text-zinc-500">{extLabel(o.key)}</span>
                  </div>
                </td>
                <td className="px-3 py-2"><KindBadge kind={kind} /></td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-300">{o.size != null ? fmtBytes(o.size) : '—'}</td>
                <td className="px-3 py-2 text-right text-xs text-zinc-400">{o.uploaded ? timeAgo(o.uploaded) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Mobile stacked list view for narrow screens. */}
      <ul className="m-0 list-none divide-y divide-zinc-800 p-0 sm:hidden">
        {objects.length === 0 && <li className="px-4 py-6 text-center text-xs text-zinc-500">Nothing here.</li>}
        {objects.map((o) => {
          const kind = o.kind || classify(o.key);
          const sel = isSel(o.key);
          const label = (o.key || '').split('/').filter(Boolean).pop() || o.key;
          return (
            <li key={o.key}
              className={cn('flex items-center gap-3 px-3 py-2', selecting ? 'cursor-pointer hover:bg-zinc-900' : 'cursor-pointer hover:bg-zinc-900', sel && 'bg-emerald-950/30')}
              onClick={() => selecting ? onSelect?.(o.key) : onOpen?.(o)}
            >
              {selecting ? (
                <span className={cn('flex h-5 w-5 flex-none items-center justify-center rounded border-2', sel ? 'border-emerald-400 bg-emerald-500 text-zinc-950' : 'border-zinc-600 bg-zinc-900')}>
                  {sel && <i className="fas fa-check text-[10px]" aria-hidden="true" />}
                </span>
              ) : (
                <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-zinc-900">
                  <FileIcon kind={kind} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-100" title={o.key}>{label}</p>
                <p className="truncate text-[11px] text-zinc-500">
                  {extLabel(o.key)} · {o.size != null ? fmtBytes(o.size) : '—'}{o.uploaded ? ' · ' + timeAgo(o.uploaded) : ''}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
