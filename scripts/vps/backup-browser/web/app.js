const $ = (s) => document.querySelector(s);
const state = {
  all: [], files: [], idx: 0,
  source: '', type: '', age: '', folder: '', search: '', sort: 'date-desc',
  playlist: [], plIndex: 0, zoom: 1, panX: 0, panY: 0,
};
const dialog = $('#viewer');
const stage = $('#stage');

function fmtSize(n) {
  if (n > 1 << 30) return `${(n / (1 << 30)).toFixed(1)} GB`;
  if (n > 1 << 20) return `${(n / (1 << 20)).toFixed(1)} MB`;
  if (n > 1 << 10) return `${(n / (1 << 10)).toFixed(0)} KB`;
  return `${n} B`;
}
function ageBucket(date) {
  const days = (Date.now() - new Date(date + 'T00:00:00').getTime()) / 86400000;
  if (days <= 1) return 'Today';
  if (days <= 7) return '7 days';
  if (days <= 30) return '30 days';
  if (days <= 365) return 'This year';
  return 'Older';
}
const AGE_ORDER = ['Today', '7 days', '30 days', 'This year', 'Older'];

function buildChips(el, values, field, order) {
  const list = order ? order.filter(v => values.includes(v)) : values.sort();
  el.replaceChildren();
  for (const value of ['', ...list]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = value || 'All';
    b.setAttribute('aria-pressed', String(state[field] === value));
    b.addEventListener('click', () => { state[field] = value; buildAllChips(); apply(); });
    el.append(b);
  }
}
function buildAllChips() {
  buildChips($('#fSources'), [...new Set(state.all.map(f => f.source))], 'source');
  buildChips($('#fTypes'), [...new Set(state.all.map(f => f.type))], 'type');
  buildChips($('#fAge'), [...new Set(state.all.map(f => ageBucket(f.date)))], 'age', AGE_ORDER);
  const folderSet = new Set(state.all.map(f => {
    const parts = f.folder.split('/');
    return parts[0] || 'root';
  }));
  buildChips($('#fFolders'), [...folderSet], 'folder');
}

function apply() {
  const q = state.search.trim().toLowerCase();
  state.files = state.all.filter(f => {
    if (state.source && f.source !== state.source) return false;
    if (state.type && f.type !== state.type) return false;
    if (state.age && ageBucket(f.date) !== state.age) return false;
    if (state.folder && !(f.folder === state.folder || f.folder.startsWith(state.folder + '/'))) return false;
    if (q && !(f.name + ' ' + f.path + ' ' + f.source).toLowerCase().includes(q)) return false;
    return true;
  });
  const [key, dir] = state.sort.split('-');
  const mul = dir === 'asc' ? 1 : -1;
  state.files.sort((a, b) => {
    let r = 0;
    if (key === 'date') r = a.date.localeCompare(b.date) || a.mtime - b.mtime;
    else if (key === 'name') r = a.name.localeCompare(b.name);
    else if (key === 'size') r = a.size - b.size;
    else r = a.source.localeCompare(b.source) || a.path.localeCompare(b.path);
    return r * mul;
  });
  $('#count').textContent = `${state.files.length} / ${state.all.length} files`;
  render();
}

function render() {
  const grid = $('#grid');
  grid.replaceChildren();
  $('#empty').hidden = state.files.length > 0;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < state.files.length; i++) {
    const f = state.files[i];
    const card = document.createElement('div');
    card.className = 'card';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'thumb';
    btn.setAttribute('aria-label', `Open ${f.name}`);
    const img = document.createElement('img');
    img.src = `/api/thumb?id=${f.id}`;
    img.alt = '';
    img.loading = 'lazy';
    img.width = 240; img.height = 240;
    img.addEventListener('error', () => { img.remove(); const s = document.createElement('span'); s.className = 'missing'; s.textContent = f.type === 'video' ? '🎞' : '▣'; btn.append(s); }, { once: true });
    btn.append(img);
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = f.type === 'video' ? 'VIDEO' : f.type.toUpperCase();
    btn.append(badge);
    btn.addEventListener('click', () => open(i));
    const meta = document.createElement('div');
    meta.className = 'meta';
    const name = document.createElement('div');
    name.className = 'name'; name.textContent = f.name;
    const detail = document.createElement('div');
    detail.className = 'detail'; detail.textContent = `${f.source} · ${f.date} · ${fmtSize(f.size)}`;
    meta.append(name, detail);
    card.append(btn, meta);
    frag.append(card);
  }
  grid.append(frag);
}

function resetView() {
  stage.replaceChildren();
  $('#zoomControls').hidden = true;
  state.zoom = 1; state.panX = 0; state.panY = 0;
}

function open(i) {
  if (!state.files[i]) return;
  state.idx = i;
  const f = state.files[i];
  $('#viewerTitle').textContent = f.path;
  $('#position').textContent = `${i + 1} / ${state.files.length}`;
  resetView();
  if (f.type === 'image') {
    $('#zoomControls').hidden = false;
    const img = document.createElement('img');
    img.src = `/api/media?id=${f.id}`;
    img.alt = f.name;
    img.className = 'zoomable';
    stage.append(img);
    applyZoom();
  } else if (f.type === 'video') {
    const v = document.createElement('video');
    v.src = `/api/media?id=${f.id}`;
    v.controls = true; v.width = 960; v.height = 540;
    v.preload = 'metadata';
    v.playbackRate = Number($('#speed').value);
    v.addEventListener('ended', () => {
      if ($('#loop').checked && state.playlist.length) { playPlaylistIndex((state.plIndex + 1) % state.playlist.length); }
      else if ($('#next').checked) next();
    });
    stage.append(v);
  } else {
    const wrap = document.createElement('div');
    wrap.style.textAlign = 'center';
    const a = document.createElement('a');
    a.href = `/api/media?id=${f.id}`;
    a.download = f.name;
    a.textContent = `↓ Download ${f.name}`;
    wrap.append(a);
    const small = document.createElement('p');
    small.className = 'detail';
    small.textContent = f.path;
    wrap.append(small);
    stage.append(wrap);
  }
  renderPlaylist();
  if (!dialog.open) dialog.showModal();
}

function applyZoom() {
  const img = stage.querySelector('img');
  if (img) img.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
}
function zoom(delta) {
  state.zoom = Math.max(1, Math.min(6, +(state.zoom + delta).toFixed(2)));
  if (state.zoom === 1) { state.panX = state.panY = 0; }
  applyZoom();
}
stage.addEventListener('wheel', (e) => {
  if (!stage.querySelector('img')) return;
  e.preventDefault();
  zoom(e.deltaY < 0 ? 0.25 : -0.25);
}, { passive: false });
let drag = null;
stage.addEventListener('pointerdown', (e) => {
  if (!stage.querySelector('img') || state.zoom <= 1) return;
  drag = { x: e.clientX - state.panX, y: e.clientY - state.panY };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  if (!drag) return;
  state.panX = e.clientX - drag.x; state.panY = e.clientY - drag.y;
  applyZoom();
});
stage.addEventListener('pointerup', () => { drag = null; });
stage.addEventListener('pointercancel', () => { drag = null; });

function next() { open((state.idx + 1) % Math.max(1, state.files.length)); }
function prev() { open((state.idx - 1 + state.files.length) % Math.max(1, state.files.length)); }

function renderPlaylist() {
  const ol = $('#playlist');
  ol.replaceChildren();
  $('#plCount').textContent = state.playlist.length;
  state.playlist.forEach((f, i) => {
    const li = document.createElement('li');
    if (i === state.plIndex) li.className = 'active';
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `${i + 1}. ${f.name}`;
    b.addEventListener('click', () => playPlaylistIndex(i));
    li.append(b);
    ol.append(li);
  });
}
function playPlaylistIndex(i) {
  if (!state.playlist.length) return;
  state.plIndex = i % state.playlist.length;
  const f = state.playlist[state.plIndex];
  const real = state.files.findIndex(x => x.id === f.id);
  if (real >= 0) { open(real); return; }
  // file not in current filter: open directly via a temporary view
  const saved = state.files;
  state.files = [f];
  open(0);
  state.files = saved;
  $('#position').textContent = `Playlist ${state.plIndex + 1}/${state.playlist.length}`;
}

$('#search').addEventListener('input', e => { state.search = e.target.value; apply(); });
$('#sort').addEventListener('change', e => { state.sort = e.target.value; apply(); });
$('#reset').addEventListener('click', () => {
  state.source = state.type = state.age = state.folder = state.search = '';
  $('#search').value = '';
  buildAllChips(); apply();
});
$('#viewerClose').addEventListener('click', () => dialog.close());
$('#prev').addEventListener('click', prev);
$('#nextBtn').addEventListener('click', next);
$('#zoomIn').addEventListener('click', () => zoom(0.25));
$('#zoomOut').addEventListener('click', () => zoom(-0.25));
$('#zoomReset').addEventListener('click', () => { state.zoom = 1; state.panX = state.panY = 0; applyZoom(); });
$('#speed').addEventListener('change', e => {
  const v = stage.querySelector('video');
  if (v) v.playbackRate = Number(e.target.value);
});
$('#addToPl').addEventListener('click', () => {
  const f = state.files[state.idx];
  if (!f || state.playlist.some(x => x.id === f.id)) return;
  state.playlist.push(f);
  state.plIndex = state.playlist.length - 1;
  renderPlaylist();
});
$('#shuffle').addEventListener('click', () => {
  for (let i = state.playlist.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [state.playlist[i], state.playlist[j]] = [state.playlist[j], state.playlist[i]];
  }
  state.plIndex = 0;
  renderPlaylist();
});
$('#playAll').addEventListener('click', () => {
  state.playlist = state.files.filter(f => f.type === 'video');
  state.plIndex = 0;
  renderPlaylist();
  if (state.playlist.length) playPlaylistIndex(0);
});
// Fallback for browsers without closedby light-dismiss.
if (!('closedBy' in HTMLDialogElement.prototype)) {
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
}

fetch('/api/files').then(r => r.json()).then(rows => {
  state.all = rows;
  buildAllChips();
  apply();
});
