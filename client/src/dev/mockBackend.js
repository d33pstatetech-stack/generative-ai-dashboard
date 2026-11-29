// Vite plugin: dev-only mock of the Cloudflare Worker so the React client
// runs entirely offline in `vite dev`. Intercepts every `/api/*` endpoint the
// existing `api.js` already calls, keeps an in-memory object store seeded
// with images / animated "videos" / markdown / text content, and writes back
// uploads to that store so the file browser round-trips end-to-end.
//
// Only registered when `apply: 'serve'` runs, so production `vite build`
// never includes the mock and never ships demo data to the deployed bundle.

const SEED_TIME = Date.now() - 1000 * 60 * 60 * 24 * 3; // 3 days ago

// Image seeds: 6 SVGs with different gradients and labels. SVGs use light
// `<animate>` tricks so they read as alive in the gallery preview without
// pulling bytes from a real image library.
function svgImage({ width = 640, height = 480, bg1, bg2, label, accent }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <g opacity="0.6">
    <circle cx="${width * 0.75}" cy="${height * 0.25}" r="${Math.min(width, height) * 0.18}" fill="${accent}" opacity="0.35"/>
    <circle cx="${width * 0.25}" cy="${height * 0.75}" r="${Math.min(width, height) * 0.12}" fill="#ffffff" opacity="0.18"/>
  </g>
  <g font-family="ui-sans-serif, system-ui" fill="#fff">
    <text x="${width / 2}" y="${height / 2 - 20}" font-size="${Math.round(width * 0.06)}" font-weight="700" text-anchor="middle" opacity="0.95">${label}</text>
    <text x="${width / 2}" y="${height / 2 + 30}" font-size="${Math.round(width * 0.024)}" font-weight="500" text-anchor="middle" opacity="0.75">${width}×${height} · demo asset</text>
  </g>
</svg>`;
}

// Animated SVG: pretend to be a video. Browser tries to feed it to the
// `<video>` element on fullscreen open, fails to decode, and the MediaViewer
// falls back to rendering as <img> (still animated thanks to SMIL).
function svgAnimation({ width, height, label, palette }) {
  const [c1, c2, c3] = palette;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="ag" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="#0c0c10"/>
  <rect width="100%" height="100%" fill="url(#ag)" opacity="0.85">
    <animate attributeName="opacity" values="0.85;0.55;0.95;0.7;0.85" dur="6s" repeatCount="indefinite"/>
  </rect>
  <circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) * 0.18}" fill="${c3}" opacity="0.75">
    <animate attributeName="r" values="${Math.min(width, height) * 0.14};${Math.min(width, height) * 0.22};${Math.min(width, height) * 0.14}" dur="3.5s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0.85;0.55;0.85" dur="3.5s" repeatCount="indefinite"/>
  </circle>
  <g font-family="ui-sans-serif, system-ui" fill="#fff">
    <text x="${width / 2}" y="${height / 2 + Math.min(width, height) * 0.32}" font-size="${Math.round(width * 0.04)}" font-weight="700" text-anchor="middle" opacity="0.9">${label}</text>
    <text x="${width / 2}" y="${height / 2 + Math.min(width, height) * 0.42}" font-size="${Math.round(width * 0.02)}" font-weight="500" text-anchor="middle" opacity="0.7">animated demo · 800×450</text>
  </g>
</svg>`;
}

const TEXT_DOCS = {
  'README.md': `# Generative AI Dashboard — demo bucket

This bucket is seeded by \`client/src/dev/mockBackend.js\` so the dashboard
works offline in \`vite dev\`. Pick any file, click \`Edit\` to revise it,
and \`Save to R2\` to push your changes back to the in-memory store.

## What's in here
- \`images/\` — SVG illustrations used as image previews in the gallery
- \`videos/\` — animated SVGs that stand in for real \`.mp4\` clips
- \`docs/\` — editable markdown / text proof files
- \`config/\` — JSON / YAML config samples

## Try this
1. Click any image tile → opens the gallery viewer
2. Click any video tile → also opens the viewer
3. Click any text/markdown file → text editor modal, \`Preview\` and \`Edit\` tabs
4. Hit \`Select\` in the toolbar → bulk-mode UI with checkboxes
5. Switch the view to \`List\` or \`Tree\` via the segmented control

The mock state lives in the dev tools under \`window.__seededStore\`.
`,
  'docs/prompt-notes.md': `# Prompt engineering notes

A running list of what worked. Edit me to take notes inline.

## Structure that travels well
- *Subject first*: noun, then modifiers, then wig / rendering
- *Negative list* when ambiguous: "no text, no watermark, no border"
- *Style anchor* last: "shot on 35mm, Kodak Portra 400, shallow DOF"

## Provider quirks
- **MuAPI**: video leaderboard; H3 / Veo / Kling / Wan dominate
- **Replicate**: cheapest image, Flux-Lora on AZNTEN style → great fidelity
- **WaveSpeed**: 1000+ models, $0.005/run on Z-Image Turbo

## Open questions
- Does adding "(card-ortho)" help tabletop references?
- Workaround when the LoRA trigger word is implicit?
`,
  'config/pipeline.json': `{
  "name": "wan-2.2-i2v",
  "version": "0.4.1",
  "stages": [
    { "id": "source", "type": "image-ingest", "params": { "max": "16MB" } },
    { "id": "enhance", "type": "prompt-llm", "params": { "model": "azure-gpt-5-mini" } },
    { "id": "render", "type": "wan-i2v", "params": { "duration": 5, "fps": 24 } },
    { "id": "archive", "type": "r2-upload", "params": { "prefix": "renders/" } }
  ],
  "tags": ["video", "i2v", "wan", "demo"]
}
`,
  'config/dashboard.yaml': `dashboard:
  refresh:
    balances_seconds: 60
    stats_seconds: 30
  storage:
    free_tier_bytes: 10737418240
    max_single_upload_bytes: 100000000
  alerts:
    storage_over_pct: 80
    balance_drop_pct: 25
`,
  'docs/studio-todo.txt': `Studio todo — 2026-11-28

[x] Wire new dashboard layout with sidebar + bottom nav
[x] Build accessible primitives (Button, Modal, EmptyState, Skeleton)
[x] Rewrite StorageBrowser with gallery / list / tree modes
[ ] Add bulk-edit for markdown: search/replace across a folder prefix
[ ] Add per-cloud storage analytics (R2 + GCS + S3 from /api/storage/usage)
[ ] Hook up Cheerios-compatible webhook listener for new runs
[ ] Plan a mobile companion screen for the inpaint mask tool

Notes:
- Prefer keyboard nav over hover-revealed controls everywhere
- Type floor at 12px, never below
- Reduces motion by default
`,
  'docs/cheatsheet.csv': `Model,Provider,Cost,Notes
Azure-Cog-Flux,Replicate,0.005,good default image
Flux.1-Dev-Pro,Replicate,0.005,slower but stronger
Hailuo-H3-1080p,MuAPI,1.20,best motion model
Veo-3-Mock,Replicate,0.40,high quality, slow
Wan-2.2-I2V,MuAPI,0.30,fast video iterations
Z-Image-Turbo,WaveSpeed,0.005,bulk experimentation
Kling-2.0-Master,MuAPI,1.60,cinematic
LoRA:AZNTEN-Flux,Replicate-AddOn,+0.30,brand style
`,
};

function bytesOf(s) {
  return new TextEncoder().encode(s);
}

function makeSeed() {
  const now = Date.now();
  const store = new Map(); // key -> { key, body, contentType, uploaded, size }

  // Infer Content-Type per key the way real R2 stores it per object — the
  // download route forwards it and browsers block e.g. SVG <img> served as
  // text/plain.
  const MIME_BY_EXT = {
    svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
    mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
    mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg',
    txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8',
    csv: 'text/csv; charset=utf-8', json: 'application/json',
    yaml: 'text/yaml; charset=utf-8', yml: 'text/yaml; charset=utf-8',
    html: 'text/html; charset=utf-8',
  };
  const mimeFor = (key) => MIME_BY_EXT[String(key).split('?')[0].split('.').pop().toLowerCase()] || 'application/octet-stream';

  const put = (key, body, contentType = mimeFor(key)) => {
    const buf = typeof body === 'string' ? bytesOf(body) : body;
    store.set(key, { key, body: buf, contentType, uploaded: new Date(now - Math.random() * 7 * 86400 * 1000).toISOString(), size: buf.byteLength });
  };

  // Images.
  put('images/aurora-1.svg', svgImage({ label: 'Aurora · 1', bg1: '#0f766e', bg2: '#22d3ee', accent: '#34d399' }));
  put('images/aurora-2.svg', svgImage({ label: 'Aurora · 2', bg1: '#1e1b4b', bg2: '#9333ea', accent: '#a78bfa' }));
  put('images/aurora-3.svg', svgImage({ label: 'Aurora · 3', bg1: '#7c2d12', bg2: '#f97316', accent: '#fbbf24' }));
  put('images/portrait-1.svg', svgImage({ label: 'Portrait · table-top', bg1: '#374151', bg2: '#9ca3af', accent: '#d1d5db', width: 720, height: 960 }));
  put('images/portrait-2.svg', svgImage({ label: 'Portrait · standing', bg1: '#0a0a0a', bg2: '#52525b', accent: '#a3e635', width: 720, height: 960 }));
  put('images/products/skincare-1.svg', svgImage({ label: 'Studio · 1', bg1: '#fef3c7', bg2: '#fcd34d', accent: '#92400e', width: 800, height: 600 }));
  put('images/products/skincare-2.svg', svgImage({ label: 'Studio · 2', bg1: '#dbeafe', bg2: '#93c5fd', accent: '#1e40af', width: 800, height: 600 }));

  // Video stand-ins (animated SVGs).
  put('videos/orbit-1.svg', svgAnimation({ width: 800, height: 450, label: 'Orbit · 1', palette: ['#0ea5e9', '#6366f1', '#22d3ee'] }));
  put('videos/orbit-2.svg', svgAnimation({ width: 800, height: 450, label: 'Orbit · 2', palette: ['#f43f5e', '#a21caf', '#fb7185'] }));
  put('videos/orbit-3.svg', svgAnimation({ width: 800, height: 450, label: 'Orbit · 3', palette: ['#16a34a', '#15803d', '#86efac'] }));

  // Text / markdown docs.
  for (const [k, v] of Object.entries(TEXT_DOCS)) {
    put(k, v, k.endsWith('.json') ? 'application/json' : 'text/markdown');
  }

  return store;
}

function listPrefix(store, prefix) {
  prefix = prefix || '';
  const folders = new Set();
  const objects = [];
  for (const [k, v] of store.entries()) {
    if (!k.startsWith(prefix)) continue;
    const rest = k.slice(prefix.length);
    if (!rest) continue;
    const slash = rest.indexOf('/');
    if (slash >= 0) {
      folders.add(prefix + rest.slice(0, slash + 1)); // include trailing slash
    } else {
      objects.push({ key: k, size: v.size, uploaded: v.uploaded });
    }
  }
  return {
    // Spread first: `folders` is a Set, and toSorted() only exists on Arrays.
    folders: [...folders].sort(),
    objects: objects.sort((a, b) => a.key.localeCompare(b.key)),
  };
}

function listRecursive(store, prefix) {
  prefix = prefix || '';
  const out = [];
  for (const [k, v] of store.entries()) {
    if (!k.startsWith(prefix)) continue;
    const rest = k.slice(prefix.length);
    if (!rest) continue;
    out.push({ key: k, size: v.size, uploaded: v.uploaded });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

function usage(store) {
  let bytes = 0;
  let objects = 0;
  for (const v of store.values()) { bytes += v.size; objects++; }
  return {
    bytes,
    objects,
    freeTierBytes: 10737418240,
    updatedAt: new Date().toISOString(),
  };
}

function jsonResponse(data, init = {}) {
  return new Response(JSON.stringify(data), {
    status: init.status || 200,
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', ...(init.headers || {}) },
  });
}

function textResponse(text, status = 200, contentType = 'text/plain;charset=utf-8') {
  return new Response(text, { status, headers: { 'content-type': contentType, 'access-control-allow-origin': '*' } });
}

// Pre-build small response bodies so request handlers stay terse.

// Convert Connect-style Node request into a Web Request so the handlers
// can keep using `await req.json()` / `req.arrayBuffer()` / `req.headers.get`.
async function nodeReqToWeb(req) {
  const chunks = [];
  return new Promise((resolve, reject) => {
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = `http://x${req.url}`;
      const webReq = new Request(url, {
        method: req.method || 'GET',
        headers: new Headers(req.headers || {}),
        body: body.length ? body : undefined,
      });
      resolve(webReq);
    });
    req.on('error', reject);
  });
}

const FAKE_LINK_APPS = [
  { id: 'muapi', title: 'MuAPI Prompt Generator', kind: 'app', url: 'https://muapi-prompt-generator.d33pstatetech.workers.dev', desc: 'Video + image generation with 600+ models' },
  { id: 'replicate', title: 'Replicate Prompt Orchestrator', kind: 'app', url: 'https://replicate-prompt-orchestrator.d33pstatetech.workers.dev', desc: 'Flux + custom-LoRA workhorse' },
  { id: 'wavespeed', title: 'WaveSpeed Prompt Generator', kind: 'app', url: 'https://wavespeed-prompt-generator.d33pstatetech.workers.dev', desc: '1000+ models, bulk experimentation' },
  { id: 'prompt-atlas', title: 'Prompt Atlas', kind: 'app', url: '/prompt-atlas.html', desc: 'Browse per-model guide library' },
];

const FAKE_LINK_BILLING = [
  { id: 'muapi', title: 'MuAPI billing', kind: 'billing', url: 'https://muapi.ai/dashboard/billing', desc: 'Open account page' },
  { id: 'wavespeed', title: 'WaveSpeed billing', kind: 'billing', url: 'https://wavespeed.ai/dashboard', desc: 'Top-ups and invoices' },
  { id: 'replicate', title: 'Replicate account', kind: 'billing', url: 'https://replicate.com/account/billing', desc: 'No public API: paste value manually' },
];

const SAMPLE_LORAS = [
  { id: 'flux-aznten-01', name: 'AZNTEN Flux v1', source: 'huggingface', repo: 'd33pstate/flux-aznten', file: 'aznten-flux-v1.safetensors', base_model: 'flux-dev', nsfw: false, group_name: 'aznten', note: 'Custom character style', formats: { muapi: 'https://huggingface.co/d33pstate/flux-aznten/resolve/main/aznten-flux-v1.safetensors', replicate: 'https://huggingface.co/d33pstate/flux-aznten/resolve/main/aznten-flux-v1.safetensors', wavespeed: 'https://huggingface.co/d33pstate/flux-aznten/resolve/main/aznten-flux-v1.safetensors' }, triggers: ['aznten', 'asian-ten'] },
  { id: 'anime-celeb-7', name: 'Anime Celeb Mix', source: 'civitai', repo: 'civitai:12345', file: 'anime-celeb-7.safetensors', base_model: 'sdxl', nsfw: true, group_name: 'nsfw', note: 'Curated NSFW adapter', formats: { muapi: 'civitai:12345@1', replicate: 'https://civitai.com/api/download/models/12345', wavespeed: 'https://civitai.com/api/download/models/12345' } },
  { id: 'flux-union-99', name: 'FluxUnion Style', source: 'huggingface', repo: 'org/flux-union', file: 'style.safetensors', base_model: 'flux-dev', nsfw: false, group_name: 'misc', note: 'Photo-real style adapter', formats: { muapi: 'https://huggingface.co/org/flux-union/resolve/main/style.safetensors', replicate: 'https://huggingface.co/org/flux-union/resolve/main/style.safetensors', wavespeed: 'https://huggingface.co/org/flux-union/resolve/main/style.safetensors' } },
];

const SAMPLE_RUNS = [
  { id: 1, model: 'flux-dev-pro', provider: 'replicate', source_app: 'replicate-prompt-orchestrator', status: 'succeeded', rating: 5, created_at: new Date(SEED_TIME + 3600 * 1000).toISOString(), r2_keys_json: JSON.stringify(['images/aurora-1.svg', 'images/portrait-1.svg']), input_preview: 'Portrait, kintsugi porcelain, golden seam pattern, museum lighting', output_urls_json: JSON.stringify([]), cost_hint: '$0.005' },
  { id: 2, model: 'wan-2.2-i2v', provider: 'muapi', source_app: 'muapi-prompt-generator', status: 'succeeded', rating: 4, created_at: new Date(SEED_TIME + 2 * 3600 * 1000).toISOString(), r2_keys_json: JSON.stringify(['videos/orbit-1.svg']), input_preview: 'Orbit shot, satellite rims catching light', output_urls_json: JSON.stringify([]), cost_hint: '$0.30' },
  { id: 3, model: 'z-image-turbo', provider: 'wavespeed', source_app: 'wavespeed-prompt-generator', status: 'succeeded', rating: 3, created_at: new Date(SEED_TIME + 4 * 3600 * 1000).toISOString(), r2_keys_json: JSON.stringify(['images/products/skincare-1.svg']), input_preview: 'Studio shot, ceramic bottle, soft window light', output_urls_json: JSON.stringify([]), cost_hint: '$0.005' },
  { id: 4, model: 'hailuo-h3-1080p', provider: 'muapi', source_app: 'muapi-prompt-generator', status: 'failed', rating: null, created_at: new Date(SEED_TIME + 6 * 3600 * 1000).toISOString(), r2_keys_json: JSON.stringify([]), input_preview: 'Wings unfolding, slow motion, rim light', output_urls_json: JSON.stringify([]), cost_hint: '$1.20' },
  { id: 5, model: 'kling-2.0-master', provider: 'muapi', source_app: 'muapi-prompt-generator', status: 'completed', rating: 5, created_at: new Date(SEED_TIME + 8 * 3600 * 1000).toISOString(), r2_keys_json: JSON.stringify(['videos/orbit-2.svg']), input_preview: 'Levitation ritual, candle light, anamorphic flare', output_urls_json: JSON.stringify([]), cost_hint: '$1.60' },
  { id: 6, model: 'azure-flux', provider: 'replicate', source_app: 'replicate-prompt-orchestrator', status: 'succeeded', rating: 0, created_at: new Date(SEED_TIME + 10 * 3600 * 1000).toISOString(), r2_keys_json: JSON.stringify(['images/portrait-2.svg', 'images/aurora-3.svg']), input_preview: 'Cyberpunk streetwear, neon reflection, wide lens', output_urls_json: JSON.stringify([]), cost_hint: '$0.005' },
];

const SAMPLE_ENHANCEMENTS = [
  { id: 1, kind: 'enhanced', target_provider: 'muapi', target_model: 'wan/wan-2.2-i2v', raw_prompt: 'girl on a bike', enhanced_prompt: 'A young Japanese woman riding a vintage road bike down a coastal road at golden hour; cinematic, anamorphic flare, 35mm film grain, soft pastel palette, gentle motion blur on wheels, warm rim light', llm_provider: 'azure-gpt-5', llm_model: 'gpt-5-mini', created_at: new Date(SEED_TIME + 3500 * 1000).toISOString(), template_version: 'v3' },
  { id: 2, kind: 'enhanced', target_provider: 'replicate', target_model: 'black-forest-labs/flux-dev', raw_prompt: 'old man portrait', enhanced_prompt: 'A weathered 75-year-old sailor in a knit sweater, half-lit by a porthole window. Deep wrinkles, salt-and-pepper beard, gentle expression, fine film grain, Kodak Portra 400 palette, soft rim light', llm_provider: 'azure-gpt-5', llm_model: 'gpt-5-mini', created_at: new Date(SEED_TIME + 5500 * 1000).toISOString(), template_version: 'v3' },
];

function buildPlugin() {
  let store;
  let storeLog = [];

  function ensureStore() {
    if (!store) {
      store = makeSeed();
      // Surface store in dev-tools for quick poking.
      if (typeof globalThis !== 'undefined') globalThis.__seededStore = store;
      storeLog.push({ t: Date.now(), kind: 'init', count: store.size });
    }
    return store;
  }

  function withPrefix(pathname) {
    const u = new URL(pathname, 'http://x');
    return u;
  }

  async function handle(req) {
    const url = withPrefix(req.url);
    const path = url.pathname;
    const s = ensureStore();
    const send = (data) => jsonResponse(data);

    // ---- health ----------------------------------------------------------
    if (path === '/api/health') {
      return send({ version: 'mock-1.0', bindings: { db: true, r2: true, history: true } });
    }

    // ---- worker links ----------------------------------------------------
    if (path === '/api/links') {
      return send({ links: [...FAKE_LINK_APPS, ...FAKE_LINK_BILLING] });
    }

    // ---- balances -------------------------------------------------------
    if (path === '/api/balance') {
      return send({
        balances: {
          muapi:     { balance: 47.32, source: 'live' },
          wavespeed: { balance: 19.55, source: 'live' },
          runpod:    { spend30d: 12.40, source: 'live', podCount: 1, endpointCount: 3, billingUrl: 'https://www.runpod.io/console/user/billing' },
          replicate: { manual: { value: 50, note: 'manual via dashboard' }, source: 'manual' },
          modal:     { manual: null, source: 'manual' },
        },
      });
    }
    if (path.startsWith('/api/balance/')) {
      const provider = path.split('/').pop();
      return send({ balance: 47.32, source: 'live' });
    }

    // ---- runs / stats / enhancements ------------------------------------
    if (path === '/api/history/stats') {
      return send({
        runs: s.size + 6,
        with_r2: s.size,
        rated: 4,
        avg_rating: 4.25,
        enhancements: SAMPLE_ENHANCEMENTS.length,
        rated_in_period: 4,
        by_provider: [
          { provider: 'muapi', c: 6 },
          { provider: 'replicate', c: 12 },
          { provider: 'wavespeed', c: 8 },
        ],
        by_model: [
          { model: 'flux-dev-pro', c: 5 },
          { model: 'wan-2.2-i2v', c: 4 },
          { model: 'z-image-turbo', c: 4 },
          { model: 'hailuo-h3-1080p', c: 3 },
        ],
        top_rated_models: [
          { model: 'flux-dev-pro', c: 2, avg: 5.0 },
          { model: 'kling-2.0-master', c: 1, avg: 5.0 },
          { model: 'wan-2.2-i2v', c: 1, avg: 4.0 },
        ],
      });
    }
    if (path === '/api/history/runs') {
      const provider = url.searchParams.get('provider');
      const order = url.searchParams.get('order') || 'newest';
      let runs = SAMPLE_RUNS.slice();
      if (provider) runs = runs.filter((r) => r.provider === provider);
      if (order === 'top') runs = runs.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      else runs = runs.sort((a, b) => (Date.parse(b.created_at) - Date.parse(a.created_at)));
      return send({ runs });
    }
    if (path === '/api/history/enhancements') {
      return send({ enhancements: SAMPLE_ENHANCEMENTS });
    }
    if (path === '/api/history/rate') {
      return send({ ok: true });
    }
    if (path.startsWith('/api/history/runs/')) {
      return send({ ok: true, id: path.split('/').pop(), r2Deleted: 0, r2Errors: [] });
    }

    // ---- loras -----------------------------------------------------------
    if (path === '/api/loras/custom') {
      const entries = [...s.entries()].filter(([k]) => k.startsWith('loras/custom/'));
      return send({ loras: entries.map(([k, v]) => ({ id: k, customId: k, name: v.body.toString('utf8').slice(0, 80), nsfw: false, kind: 'text', key: k })) });
    }
    if (path === '/api/lora/resolve') {
      const body = await req.json().catch(() => ({}));
      const url2 = String(body.url || '');
      const guess = url2.includes('civitai') ? 'civitai' : 'huggingface';
      return send({
        source: guess,
        repo_url: url2,
        repo: url2.split('/').slice(-2).join('/') || 'owner/repo',
        name: (url2.split('/').pop() || 'resolved-lora').slice(0, 60),
        candidates: [
          { file: 'model.safetensors', file_url: url2, recommended: true },
        ],
        base_model: 'flux-dev',
        triggers: [],
        nsfw: false,
        pipeline: 'text-to-image',
        version_note: '',
      });
    }
    if (path === '/api/loras/library') {
      return send({ loras: SAMPLE_LORAS });
    }

    // ---- storage ---------------------------------------------------------
    if (path === '/api/storage/list') {
      const prefix = url.searchParams.get('prefix') || '';
      const recursive = url.searchParams.get('recursive') === '1';
      const delimiter = url.searchParams.get('delimiter');
      if (recursive || delimiter === null) {
        return send({ objects: listRecursive(s, prefix), truncated: false, cursor: null });
      }
      const sub = listPrefix(s, prefix);
      return send({ ...sub, truncated: false, cursor: null });
    }
    if (path === '/api/storage/usage') {
      return send(usage(s));
    }
    if (path === '/api/storage/upload' && req.method === 'POST') {
      const key = url.searchParams.get('key');
      if (!key) return new Response('Missing key', { status: 400 });
      const ct = req.headers.get('content-type') || 'application/octet-stream';
      const buf = new Uint8Array(await req.arrayBuffer());
      s.set(key, { key, body: buf, contentType: ct, uploaded: new Date().toISOString(), size: buf.byteLength });
      storeLog.push({ t: Date.now(), kind: 'upload', key, size: buf.byteLength });
      return send({ ok: true, key, size: buf.byteLength });
    }
    if (path === '/api/storage/download') {
      const key = url.searchParams.get('key');
      if (!key || !s.has(key)) return new Response('Not found', { status: 404 });
      const v = s.get(key);
      // Return a Blob with the right content type; the Browser will treat
      // <img src> and <video src> based on it.
      return new Response(v.body, {
        status: 200,
        headers: {
          'content-type': v.contentType,
          'access-control-allow-origin': '*',
          'cache-control': 'no-store',
        },
      });
    }
    if (path === '/api/storage/object' && req.method === 'DELETE') {
      const key = url.searchParams.get('key');
      if (!key || !s.has(key)) return new Response('Not found', { status: 404 });
      s.delete(key);
      storeLog.push({ t: Date.now(), kind: 'delete', key });
      return send({ ok: true, key });
    }

    // ---- fallthrough ------------------------------------------------------
    return textResponse(`Mock backend: no handler for ${path}`, 404);
  }

  return {
    name: 'genai-dashboard-mock-backend',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/')) return next();
        try {
          const webReq = await nodeReqToWeb(req);
          const resp = await handle(webReq);
          res.statusCode = resp.status;
          resp.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await resp.arrayBuffer()));
        } catch (e) {
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ error: e.message || 'mock error' }));
        }
      });
    },
  };
}

export default function mockBackendPlugin() {
  return buildPlugin();
}
