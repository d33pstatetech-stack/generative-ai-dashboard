import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { cn } from '../../utils/cn';
import Modal from '../../primitives/Modal';
import { Button, IconButton } from '../../primitives/Button';
import Badge from '../../primitives/Badge';
import Spinner from '../../primitives/Spinner';
import { extLabel, isMarkdown } from './fileKinds';

// Configure marked once: GFM on, line breaks rendered as <br>, smart-ish lists.
marked.setOptions({ gfm: true, breaks: true });

// Edit/viewer tabs: Preview shows rendered Markdown (or preformatted text).
// Edit shows a textarea with Ctrl/Cmd+S to save and Escape to cancel. Save
// pushes the new bytes back to /api/storage/upload (R2 PUT semantics — same
// key overwrites the existing object).

export default function TextEditor({ open, object, url, onClose, onSaved }) {
  const [tab, setTab] = useState('preview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [original, setOriginal] = useState('');
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const tabsRef = useRef(null);

  const isMd = isMarkdown(object?.key);

  const dirty = draft !== original;

  const load = useCallback(async () => {
    if (!open || !url) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      setOriginal(text);
      setDraft(text);
      setTab(isMd ? 'preview' : 'preview'); // both start on preview
    } catch (e) {
      setError(e.message || 'Could not load file');
    } finally {
      setLoading(false);
    }
  }, [open, url, isMd]);

  useEffect(() => { load(); }, [load]);

  // Close cleanly: dirty guard.
  const confirmClose = () => {
    if (dirty && !window.confirm('You have unsaved changes. Discard?')) return;
    onClose?.();
  };

  // Ctrl/Cmd+S saves. Escape is NOT handled here: it reaches the native
  // <dialog> as a close request, which Modal routes through onClose — that is
  // confirmClose, so the dirty guard runs exactly once per close attempt.
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (tab === 'edit' && dirty && !saving) save();
      }
    };
    document.addEventListener('keydown', h, true);
    return () => document.removeEventListener('keydown', h, true);
    /* eslint-disable-next-line */
  }, [open, tab, dirty, saving]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const blob = new Blob([draft], { type: 'text/plain;charset=utf-8' });
      const { storageUpload } = await import('../../api');
      await storageUpload(object.key, blob, 'text/plain');
      setOriginal(draft);
      onSaved?.(object.key, draft.length);
    } catch (e) {
      // Show inline error, keep the modal open with the unsaved draft.
      setError(`Save failed: ${e.message}. Browser hold: change kept locally.`);
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    setDraft(original);
    setTab('preview');
  };

  const renderedHtml = useMemo(() => {
    if (!isMd) return null;
    try {
      const html = marked.parse(original || '');
      return DOMPurify.sanitize(html);
    } catch (e) {
      return `<p class="text-red-300">Render error: ${String(e.message)}</p>`;
    }
  }, [original, isMd]);

  const lineCount = useMemo(() => (original ? original.split('\n').length : 0), [original]);
  const charCount = useMemo(() => original.length, [original]);

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={confirmClose}
      title={
        <span className="flex items-center gap-2">
          <i aria-hidden="true" className="fas fa-file-lines text-emerald-300" />
          <span className="truncate">{object?.key?.split('/').pop()}</span>
          <Badge variant={dirty ? 'warn' : 'neutral'} label={isMd ? '.md' : extLabel(object?.key)} icon={isMd ? 'fa-markdown' : 'fa-file'} />
          {dirty && <Badge variant="warn" label="Unsaved" icon="fa-circle-exclamation" />}
        </span>
      }
      ariaLabel={`Editing ${object?.key}`}
      size="xl"
      footer={
        tab === 'edit' ? (
          <>
            <span className="mr-auto text-[11px] text-zinc-500">⌘/Ctrl+S to save · Esc to cancel</span>
            <Button variant="ghost" onClick={discard} disabled={saving || !dirty}>Discard</Button>
            <Button variant="primary" onClick={save} busy={saving} disabled={!dirty}>
              {saving ? 'Saving…' : 'Save to R2'}
            </Button>
          </>
        ) : (
          <>
            <span className="mr-auto text-[11px] text-zinc-500">{charCount.toLocaleString()} chars · {lineCount.toLocaleString()} lines</span>
            <Button variant="ghost" onClick={confirmClose}>Close</Button>
            <Button variant="primary" onClick={() => setTab('edit')}>
              {dirty ? 'Continue editing' : 'Edit'}
            </Button>
          </>
        )
      }
    >
      <div className="-mt-4 mb-3 flex items-center gap-2">
        <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900/50 p-1" role="tablist" aria-label="Editor tabs" ref={tabsRef}>
          {[
            { id: 'preview', label: 'Preview', icon: 'fa-eye' },
            { id: 'edit',    label: 'Edit',    icon: 'fa-pen-to-square' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400',
                tab === t.id ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white',
              )}
            >
              <i aria-hidden="true" className={cn('fas', t.icon, 'text-[11px]')} />
              {t.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-700 px-3 text-xs text-zinc-300 hover:border-emerald-500 hover:text-white">
            <i aria-hidden="true" className="fas fa-download text-[11px]" /> Download
          </a>
        </div>
      </div>

      {error && (
        <p className="mb-3 rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-200" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-zinc-500"><Spinner /> Loading file…</div>
      ) : tab === 'preview' ? (
        isMd ? (
          <div className="prose prose-invert max-w-none overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-5 text-zinc-200">
            {/*
              prose-invert comes from @tailwindcss/typography. Without that
              plugin present, fall back to a hand-tuned stylesheet for legibility.
            */}
            <div className="md-content" dangerouslySetInnerHTML={{ __html: renderedHtml || '' }} />
          </div>
        ) : (
          <pre className="overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-5 font-mono text-[13px] leading-relaxed text-zinc-200" style={{ minHeight: '40vh', maxHeight: '60vh' }}>
            {original}
          </pre>
        )
      ) : (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          spellCheck={true}
          aria-label={`Editing ${object?.key}`}
          className="block w-full rounded-xl border border-zinc-700 bg-zinc-950 p-4 font-mono text-[13px] leading-relaxed text-zinc-100 placeholder-zinc-500 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
          style={{ minHeight: '50vh', maxHeight: '70vh', tabSize: 2 }}
        />
      )}
    </Modal>
  );
}
