// Display formatters used across pages.

const NF_USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function money(v, opts = {}) {
  if (v == null || !Number.isFinite(Number(v))) return opts.placeholder ?? '—';
  return NF_USD.format(Number(v));
}

export function fmtBytes(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  if (v >= 1073741824) return `${(v / 1073741824).toFixed(2)} GB`;
  if (v >= 1048576) return `${(v / 1048576).toFixed(1)} MB`;
  if (v >= 1024) return `${(v / 1024).toFixed(1)} KB`;
  return `${v} B`;
}

// Compact "3h ago" / "2d ago" / "just now". Cache the formatter result for the
// current minute so repeated renders inside a list don't churn the DOM.
let lastNow = 0;
let lastLabel = '';
export function timeAgo(input, now = Date.now()) {
  const t = typeof input === 'string' ? Date.parse(input) : Number(input);
  if (!Number.isFinite(t)) return '';
  if (now === lastNow && lastLabel) return lastLabel;
  lastNow = now;
  const delta = Math.max(0, (now - t) / 1000);
  if (delta < 30) return (lastLabel = 'just now');
  if (delta < 3600) return (lastLabel = `${Math.round(delta / 60)}m ago`);
  if (delta < 86400) return (lastLabel = `${Math.round(delta / 3600)}h ago`);
  if (delta < 86400 * 30) return (lastLabel = `${Math.round(delta / 86400)}d ago`);
  return (lastLabel = `${Math.round(delta / (86400 * 30))}mo ago`);
}

export function pct(n, total) {
  if (!Number.isFinite(n) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.min(100, (n / total) * 100);
}
