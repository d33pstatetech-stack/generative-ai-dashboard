import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '../utils/cn';
import { fmtBytes, pct } from '../utils/format';
import { storageBrowse, storageDelete, storageList, storageUpload, storageUsage } from '../api';
import MediaViewer from './MediaViewer';
import TextEditor from './storage/TextEditor';
import FileTile from './storage/FileTile';
import FileList from './storage/FileList';
import FolderTree from './storage/FolderTree';
import EmptyState from '../primitives/EmptyState';
import Spinner from '../primitives/Spinner';
import { Button, IconButton } from '../primitives/Button';
import Segmented from '../primitives/Segmented';
import { Toolbar, ToolbarGroup, ToolbarDivider, ToolbarSpacer } from '../primitives/Toolbar';
import { Select, Input } from '../primitives/Field';
import { KIND, classify, extLabel } from './storage/fileKinds';

const dlUrl = (key) => `/api/storage/download?key=${encodeURIComponent(key)}`;

const VIEW_MODES = [
  { value: 'gallery', label: 'Gallery', icon: 'fa-grid-2' },
  { value: 'list',   label: 'List',   icon: 'fa-list' },
  { value: 'tree',   label: 'Tree',   icon: 'fa-folder-tree' },
];

const KIND_FILTER = [
  { value: 'all',   label: 'All' },
  { value: KIND.IMAGE, label: 'Images' },
  { value: KIND.VIDEO, label: 'Videos' },
  { value: KIND.TEXT,  label: 'Documents' },
  { value: KIND.AUDIO, label: 'Audio' },
  { value: KIND.OTHER, label: 'Other' },
];

const SORT_OPTIONS = [
  { value: 'name',     label: 'Name' },
  { value: 'size',     label: 'Size' },
  { value: 'uploaded', label: 'Modified' },
];

// Decide which viewer to open when a tile is clicked.
function dispatchOpen(o, { onImageVideo, onText, navigate, notify }) {
  const k = o.kind || classify(o.key);
  if (k === KIND.IMAGE || k === KIND.VIDEO) {
    onImageVideo?.(o);
    return;
  }
  if (k === KIND.TEXT) {
    onText?.(o);
    return;
  }
  // Default: open the download URL in a new tab.
  window.open(dlUrl(o.key), '_blank', 'noopener');
}

// File browser with three view modes (Gallery / List / Tree), tabbed selection
// (off by default), type-aware open behaviour, and bulk delete. Plays well
// with keyboard nav: ↑/↓ walk grid, Enter opens, ⌘/Ctrl+A selects all, Delete
// deletes selection (only when bulk is on).
export default function StorageBrowser({ notify }) {
  const [prefix, setPrefix] = useState('');
  const [folders, setFolders] = useState([]);
  const [objects, setObjects] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [usage, setUsage] = useState(null);

  const [view, setView] = useState('gallery');
  const [filterKind, setFilterKind] = useState('all');
  const [filterText, setFilterText] = useState('');
  const [sortKey, setSortKey] = useState('name');
  const [sortDir, setSortDir] = useState('asc');

  const [flatten, setFlatten] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');

  const [mediaViewer, setMediaViewer] = useState(null); // { items, index }
  const [textEditor, setTextEditor] = useState(null);   // object to edit

  const navigate = useNavigate();
  const containerRef = useRef(null);

  const fetchUsage = useCallback(async () => {
    try {
      const u = await storageUsage();
      if (u && typeof u.bytes === 'number') setUsage(u);
    } catch {
      /* fail-soft */
    }
  }, []);

  const load = useCallback(async (px, cur, append, flatOverride) => {
    setLoading(true);
    const flat = flatOverride ?? flatten;
    try {
      if (flat) {
        const arr = await storageList(px, 1, cur);
        setFolders([]);
        setObjects((o) => (append ? [...o, ...arr] : [...arr]));
        setCursor(arr.cursor || null);
      } else {
        const d = await storageBrowse(px, cur);
        setFolders(append ? (f) => f : (d.folders || []));
        setObjects((o) => (append ? [...o, ...(d.objects || [])] : (d.objects || [])));
        setCursor(d.truncated ? (d.cursor || null) : null);
      }
      setSelected((s) => s.filter((k) => (objects || []).some((o) => o.key === k)) /* keep if still loaded */);
    } catch (e) {
      notify?.(`Browse failed: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flatten, notify]);

  // Initial load.
  useEffect(() => {
    load('', null, false, false).finally(() => fetchUsage());
    /* eslint-disable-next-line */
  }, []);

  // Re-fetch usage when total object count drifts.
  useEffect(() => { if (objects.length) fetchUsage(); /* eslint-disable-line */ }, [objects.length, fetchUsage]);

  const nav = (px) => { setPrefix(px); load(px, null, false, flatten); setSelected([]); setMediaViewer(null); };

  const toggleFlatten = () => {
    const next = !flatten;
    setFlatten(next);
    load(prefix, null, false, next);
  };

  // Visible list: filter → sort.
  const visible = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const filtered = objects.filter((o) => {
      const k = o.kind || classify(o.key);
      if (filterKind !== 'all' && k !== filterKind) return false;
      if (q && !(o.key || '').toLowerCase().includes(q)) return false;
      return true;
    });
    const dir = sortDir === 'desc' ? -1 : 1;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'size') return ((a.size ?? 0) - (b.size ?? 0)) * dir;
      if (sortKey === 'uploaded') {
        const ta = a.uploaded ? Date.parse(a.uploaded) : 0;
        const tb = b.uploaded ? Date.parse(b.uploaded) : 0;
        return (ta - tb) * dir;
      }
      return String(a.key || '').localeCompare(String(b.key || '')) * dir;
    });
  }, [objects, filterKind, filterText, sortKey, sortDir]);

  const visibleFolderCount = folders.length;
  const visibleObjectCount = visible.length;
  const totalObjectCount = objects.length;

  const openObject = (o) => {
    dispatchOpen(o, {
      onImageVideo: (x) => {
        const items = visible
          .filter((v) => {
            const k = v.kind || classify(v.key);
            return k === KIND.IMAGE || k === KIND.VIDEO;
          })
          .map((v) => ({
            media: { url: dlUrl(v.key), video: (v.kind || classify(v.key)) === KIND.VIDEO },
            run: { model: v.key?.split('/').pop() },
          }));
        const idx = items.findIndex((it) => it.media.url === dlUrl(x.key));
        setMediaViewer({ items, index: idx >= 0 ? idx : 0, key: x.key });
      },
      onText: (x) => setTextEditor(x),
      navigate,
      notify,
    });
  };

  const toggleSelect = (key) => setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));
  const toggleAll = () => setSelected((s) => {
    if (s.length === visible.length && visible.length) return [];
    return visible.map((o) => o.key);
  });

  // Keyboard nav: ↑/↓ moves focus between tiles (in gallery mode), Enter opens.
  useEffect(() => {
    if (!containerRef.current) return undefined;
    const root = containerRef.current;
    const onKey = (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const tiles = [...root.querySelectorAll('[role="button"]:not([disabled])')];
      if (!tiles.length) return;
      const i = tiles.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = i < 0 ? 0 : Math.min(tiles.length - 1, i + 1);
        tiles[next].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = i <= 0 ? 0 : i - 1;
        tiles[prev].focus();
      } else if (e.key === 'Enter' && i >= 0) {
        // Let the tile's own onKeyDown handle Enter (it fires handleClick).
        // No-op here.
      }
    };
    root.addEventListener('keydown', onKey);
    return () => root.removeEventListener('keydown', onKey);
  }, [view, visible.length, selecting]);

  const cancelSelection = () => { setSelecting(false); setSelected([]); };

  const onPickFiles = async (fileList) => {
    const files = [...(fileList || [])];
    if (!files.length) return;
    setBusy(true);
    try {
      for (let i = 0; i < files.length; i++) {
        setProgress(`Uploading ${i + 1}/${files.length}…`);
        const rel = files[i].webkitRelativePath || files[i].name;
        await storageUpload(`${prefix}${rel}`, files[i], files[i].type || undefined);
      }
      setProgress('');
      notify?.(`Uploaded ${files.length} file${files.length === 1 ? '' : 's'}.`, 'success');
      load(prefix, null, false, flatten);
      fetchUsage();
    } catch (e) {
      setProgress('');
      notify?.(`Upload failed: ${e.message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const deleteSelected = async () => {
    if (!selected.length) return;
    if (!window.confirm(`Permanently delete ${selected.length} object${selected.length === 1 ? '' : 's'}?`)) return;
    setBusy(true);
    let ok = 0, err = 0;
    for (let i = 0; i < selected.length; i++) {
      setProgress(`Deleting ${i + 1}/${selected.length}…`);
      try { await storageDelete(selected[i]); ok++; }
      catch { err++; }
    }
    setProgress('');
    setBusy(false);
    if (err) notify?.(`Deleted ${ok}, ${err} failed.`, 'warn');
    else notify?.(`Deleted ${ok} object${ok === 1 ? '' : 's'}.`, 'success');
    cancelSelection();
    load(prefix, null, false, flatten);
    fetchUsage();
  };

  const openInTab = (o) => window.open(dlUrl(o.key), '_blank', 'noopener');

  const crumbs = (prefix || '').split('/').filter(Boolean);

  // Render the gallery or list panel (used inside or outside the tree mode).
  const renderListing = () => {
    if (loading && !objects.length && !folders.length) {
      return (
        <div className="flex items-center gap-2 py-12 text-sm text-zinc-500">
          <Spinner /> Loading…
        </div>
      );
    }
    if (!folders.length && !objects.length) {
      return (
        <EmptyState
          icon="fa-folder-open"
          title={flatten ? 'No objects.' : 'Empty folder.'}
          body={flatten ? 'Flatten view shows every object under this prefix recursively.' : 'Drop files here, or use Upload to add your first artefact.'}
          actionLabel="Upload files"
          action="Upload files"
          onAction={() => document.getElementById('storage-upload-input')?.click()}
        />
      );
    }
    return (
      <div className="space-y-4">
        {folders.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {folders.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => nav(f)}
                className="group flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-3 text-left transition-colors hover:border-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <span aria-hidden="true" className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-zinc-800 text-amber-300 transition-colors group-hover:bg-zinc-700">
                  <i className="fas fa-folder" />
                </span>
                <span className="truncate text-sm text-zinc-100" title={f}>{f.replace(prefix, '')}</span>
              </button>
            ))}
          </div>
        )}

        {view === 'gallery' ? (
          visible.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
              {visible.map((o) => (
                <FileTile
                  key={o.key}
                  object={o}
                  url={dlUrl(o.key)}
                  selected={selected.includes(o.key)}
                  selecting={selecting}
                  onOpen={openObject}
                  onSelect={toggleSelect}
                />
              ))}
            </div>
          ) : null
        ) : (
          visible.length > 0 ? (
            <FileList
              objects={visible}
              urls={Object.fromEntries(visible.map((o) => [o.key, dlUrl(o.key)]))}
              selected={selected}
              selecting={selecting}
              onOpen={openObject}
              onSelect={toggleSelect}
              sorting={{ key: sortKey, dir: sortDir }}
              onSort={(k) => {
                if (sortKey === k) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                else { setSortKey(k); setSortDir('asc'); }
              }}
            />
          ) : null
        )}

        {visible.length === 0 && objects.length > 0 && (
          <EmptyState icon="fa-filter" title="No matches" body="Try clearing the filter or search term." />
        )}

        {cursor && (
          <div className="text-center">
            <Button variant="secondary" onClick={() => load(prefix, cursor, true, flatten)} disabled={loading}>
              {loading ? 'Loading…' : 'Load more'}
            </Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="space-y-3">
      {/* Storage usage rollup */}
      {usage && typeof usage.bytes === 'number' && (
        <UsageBar usage={usage} />
      )}

      {/* Top toolbar */}
      <Toolbar className="!p-2">
        <Button
          variant={selecting ? 'primary' : 'secondary'}
          size="sm"
          onClick={() => selecting ? cancelSelection() : setSelecting(true)}
          aria-pressed={selecting}
        >
          <i aria-hidden="true" className={cn('fas', selecting ? 'fa-xmark' : 'fa-circle-check')} />
          {selecting ? `Cancel select (${selected.length})` : 'Select'}
        </Button>

        {selecting && (
          <>
            <ToolbarDivider />
            <Button variant="secondary" size="sm" onClick={toggleAll} disabled={!visible.length}>
              {selected.length === visible.length && visible.length ? 'Deselect all' : 'Select all'}
            </Button>
            <Button variant="danger" size="sm" onClick={deleteSelected} disabled={busy || !selected.length}>
              <i aria-hidden="true" className="fas fa-trash" />
              Delete ({selected.length})
            </Button>
            <ToolbarSpacer />
          </>
        )}

        {!selecting && (
          <>
            <ToolbarSpacer />
            <ToolbarGroup>
              <Input
                placeholder="Search filenames…"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                aria-label="Search filenames"
                className="!min-h-[36px] !text-xs sm:w-56"
              />
            </ToolbarGroup>
            <ToolbarDivider />
            <Segmented
              value={filterKind}
              onChange={setFilterKind}
              options={KIND_FILTER}
              ariaLabel="Filter by file type"
              size="sm"
            />
            <ToolbarDivider />
            <Button variant={flatten ? 'primary' : 'secondary'} size="sm" onClick={toggleFlatten} aria-pressed={flatten}>
              <i aria-hidden="true" className="fas fa-layer-group" />
              {flatten ? 'Tree view' : 'Flatten'}
            </Button>
          </>
        )}
      </Toolbar>

      {/* Path breadcrumbs + view mode + sort */}
      <Toolbar className="!p-2">
        <ToolbarGroup className="min-w-0">
          <Breadcrumbs
            segments={['', ...crumbs]}
            current={prefix}
            onPick={(p) => nav(p)}
          />
        </ToolbarGroup>
        <ToolbarSpacer />
        <ToolbarGroup>
          <Segmented
            value={view}
            onChange={setView}
            options={VIEW_MODES}
            ariaLabel="View mode"
            size="sm"
          />
          <Select
            aria-label="Sort by"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value)}
            className="!min-h-[36px] !w-auto !text-xs"
          >
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>Sort: {o.label}</option>)}
          </Select>
          <IconButton
            label={sortDir === 'asc' ? 'Ascending' : 'Descending'}
            onClick={() => setSortDir((d) => d === 'asc' ? 'desc' : 'asc')}
            aria-pressed={sortDir === 'desc'}
          >
            <i aria-hidden="true" className={cn('fas', sortDir === 'asc' ? 'fa-arrow-down-1-9' : 'fa-arrow-up-1-9')} />
          </IconButton>
          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500">
            <i aria-hidden="true" className="fas fa-upload text-[11px]" /> Upload
            <input
              id="storage-upload-input"
              type="file"
              multiple
              className="hidden"
              onChange={(e) => { onPickFiles(e.target.files); e.target.value = ''; }}
              aria-label="Upload files from your computer"
            />
          </label>
          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500">
            <input
              type="file"
              multiple
              webkitdirectory=""
              className="hidden"
              onChange={(e) => { onPickFiles(e.target.files); e.target.value = ''; }}
              aria-label="Upload a folder from your computer"
            />
            <i aria-hidden="true" className="fas fa-folder-plus text-[11px]" /> Folder
          </label>
        </ToolbarGroup>
      </Toolbar>

      {/* Body: tree sidebar in Tree mode, listing in every mode */}
      {view === 'tree' ? (
        <div className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40">
          <FolderTree
            current={prefix}
            onPick={(p) => nav(p.replace(/\/$/, ''))}
            onLoadFolders={async (p) => (await storageBrowse(p || '')).folders || []}
            getCachedFolders={(p) => p === '' ? folders : undefined}
          />
          <div className="min-w-0 flex-1 p-4">
            {renderListing()}
          </div>
        </div>
      ) : (
        renderListing()
      )}

      {progress && (
        <p className="text-[11px] text-zinc-400" aria-live="polite">{progress}</p>
      )}
      <p className="text-[11px] text-zinc-500" aria-live="polite">
        {`${visibleFolderCount} folder${visibleFolderCount === 1 ? '' : 's'} · ${visibleObjectCount}/${totalObjectCount} object${totalObjectCount === 1 ? '' : 's'}`}
      </p>

      {mediaViewer && (
        <MediaViewer
          media={mediaViewer.items[mediaViewer.index]?.media}
          run={mediaViewer.items[mediaViewer.index]?.run}
          items={mediaViewer.items}
          index={mediaViewer.index}
          onNav={(next) => setMediaViewer((v) => ({ ...v, index: next }))}
          onClose={() => setMediaViewer(null)}
        />
      )}

      {textEditor && (
        <TextEditor
          open={!!textEditor}
          object={textEditor}
          url={dlUrl(textEditor.key)}
          onClose={() => setTextEditor(null)}
          onSaved={(key, size) => {
            notify?.(`Saved ${key.split('/').pop()} (${fmtBytes(size)})`, 'success');
            load(prefix, null, false, flatten);
          }}
        />
      )}
    </div>
  );
}

function UsageBar({ usage }) {
  const total = usage.freeTierBytes || 10737418240;
  const p = pct(usage.bytes, total);
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3" aria-label="Storage usage">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-zinc-300">
          Used <span className="font-mono tabular-nums text-zinc-100">{fmtBytes(usage.bytes)}</span> of {fmtBytes(total)} free tier
        </span>
        <span className="font-mono text-zinc-500 tabular-nums">{p.toFixed(1)}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-800" role="progressbar"
        aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-all" style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}

function Breadcrumbs({ segments, current, onPick }) {
  return (
    <nav aria-label="Folder path" className="flex min-w-0 items-center gap-1 overflow-x-auto text-sm">
      {segments.map((seg, i) => {
        const path = segments.slice(0, i + 1).filter(Boolean).join('/') + '/';
        const leaf = i === segments.length - 1;
        const label = seg === '' ? 'R2' : seg;
        return (
          <span key={seg + i} className="flex flex-none items-center gap-1">
            {i > 0 && <span aria-hidden="true" className="text-zinc-700">/</span>}
            {leaf ? (
              <span aria-current="page" className="rounded px-1 text-zinc-100">{label}</span>
            ) : (
              <button type="button" onClick={() => onPick(path.replace(/\/$/, ''))} className="rounded px-1 text-emerald-300 hover:bg-zinc-800 hover:text-white">{label}</button>
            )}
          </span>
        );
      })}
    </nav>
  );
}
