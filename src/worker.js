/**
 * Generative AI Dashboard - Cloudflare Worker
 * Hub links + hybrid balance proxy + R2 storage browser.
 * Access-locked like muapi-prompt-generator / replicate-prompt-orchestrator.
 *
 * Routes:
 *   GET  /api/health
 *   GET  /api/links
 *   GET  /api/balance                → all providers (cached where possible)
 *   GET  /api/balance/:provider      → muapi|wavespeed|runpod|replicate|modal
 *   PUT  /api/balance/:provider      → {value, note} manual fallback (replicate/modal)
  *   GET  /api/storage/list?prefix=
 *   GET  /api/storage/usage           → { objects, bytes, freeTierBytes, updatedAt } (5-min in-memory cache)
  *   POST /api/storage/upload?key=    → body = file bytes
  *   GET  /api/storage/download?key=
  *   DELETE /api/storage/object?key=  → permanently delete one object
 *   GET  /api/history/runs?provider=&model_like=&status=&min_rating=&order=newest|top&limit=
 *   GET  /api/history/enhancements?kind=&model_like=&limit=
 *   GET  /api/history/stats          → totals, by provider/model, ratings
 *   POST /api/history/rate           → {id mask} or {provider, external_job_id} + {rating 1-5}
 *   DELETE /api/history/runs/:id     → drop one run + best-effort delete its r2_keys_json objects
 *   * → static assets (public/)
 */

const PROTECTED_API_PREFIXES = ['/api/balance', '/api/storage', '/api/links', '/api/config',
'/api/history', '/api/lora', '/api/guides'];
const PROVIDERS = ['muapi', 'wavespeed', 'runpod', 'replicate', 'modal'];
const CACHE_TTL_MS = 10 * 60 * 1000;

// In-memory storage-usage cache (~5 min). Module-level so warm isolates reuse it.
const USAGE_TTL_MS = 5 * 60 * 1000;
const FREE_TIER_BYTES = 10737418240; // 10 GB
let usageCache = { at: 0, data: null };

function isAccessAuthenticated(request) {
  const url = new URL(request.url);
  if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return true;
  const jwt = request.headers.get('Cf-Access-Jwt-Assertion');
  const email = request.headers.get('Cf-Access-Authenticated-User-Email');
  return !!(jwt || email);
}

// ─── LoRA URL resolver (Add-from-URL). ───
const LORA_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function fetchJsonUpstream(url, env, timeoutMs = 25000) {
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers = { 'User-Agent': LORA_UA, Accept: 'application/json' };
    if (/huggingface\.co/.test(url) && env.HUGGINGFACE_API_KEY) headers.Authorization = `Bearer ${env.HUGGINGFACE_API_KEY}`;
    if (/civitai\.com/.test(url) && env.CIVITAI_API_KEY) headers.Authorization = `Bearer ${env.CIVITAI_API_KEY}`;
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if ((res.status === 401 || res.status === 403) && headers.Authorization) {
      // Retry anonymously: distinguishes nonexistent (404) from gated/private (still denied).
      const anon = await fetch(url, { headers: { 'User-Agent': LORA_UA, Accept: 'application/json' }, signal: ctrl.signal });
      if (anon.status === 404) throw new Error('Not found upstream — check the URL');
      if (anon.ok) return await anon.json();
      throw new Error('Upstream denied access (private/gated repo — check visibility or token)');
    }
    if (res.status === 401 || res.status === 403) throw new Error('Upstream denied access (private/gated repo — check visibility or token)');
    if (res.status === 404) throw new Error('Not found upstream — check the URL');
    if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(to);
  }
}

// Coarse CivitAI baseModel → arch family string (feeds the pickers' loraFamily).
function civitaiBaseToFamily(baseModel) {
  const b = String(baseModel || '');
  if (/^flux/i.test(b)) return 'black-forest-labs/FLUX.1-dev';
  if (/^qwen/i.test(b)) return 'Qwen-Image';
  if (/^wan/i.test(b)) return 'Wan';
  if (/^hunyuan/i.test(b)) return 'HunyuanVideo';
  if (/^ltx/i.test(b)) return 'LTX-Video';
  if (/^sdxl/i.test(b)) return 'stabilityai/stable-diffusion-xl-base-1.0';
  if (/^pony/i.test(b)) return 'Pony Diffusion';
  if (/^sd ?1/i.test(b)) return 'stable-diffusion-v1-5';
  return b || '';
}

async function resolveHuggingFace(owner, repo, env) {
  const data = await fetchJsonUpstream(`https://huggingface.co/api/models/${owner}/${repo}`, env);
  if (data.disabled) throw new Error('Repo is disabled upstream');
  const sibs = Array.isArray(data.siblings) ? data.siblings.map((s) => s.rfilename).filter(Boolean) : [];
  const rootSf = sibs.filter((f) => !f.includes('/') && /\.safetensors$/i.test(f) && !/-0+\d+-of-/i.test(f));
  if (!rootSf.length) throw new Error('No .safetensors weights found in this repo');
  const ranked = [...rootSf].sort((a, b) => ((/lora/i.test(b) ? 1 : 0) - (/lora/i.test(a) ? 1 : 0)) || a.localeCompare(b));
  const card = data.cardData || {};
  const baseModel = card.base_model || (Array.isArray(data.tags) ? (data.tags.find((t) => String(t).startsWith('base_model:')) || '').slice(11) : '') || '';
  const trig = card.instance_prompt;
  const triggers = Array.isArray(trig) ? trig.map(String) : trig ? [String(trig)] : [];
  const tag = String(data.pipeline_tag || '');
  const pipeline = /video/i.test(tag) ? 'video-generation' : 'text-to-image';
  const warnings = [];
  if (data.private) warnings.push('Private repo — resolution used the server HF token; generation hosts fetch the file URL directly.');
  if (data.gated) warnings.push('Gated repo — generation hosts may be denied unless access was granted.');
  if (!/lora/i.test((data.tags || []).join(' ')) && !rootSf.some((f) => /lora/i.test(f))) warnings.push('Not stamped as a LoRA upstream — verify the weights before use.');
  const repoUrl = `https://huggingface.co/${owner}/${repo}`;
  const candidates = ranked.slice(0, 6).map((file, i) => ({
    file, file_url: `${repoUrl}/resolve/main/${file}`, recommended: i === 0,
  }));
  const pick = candidates[0];
  return {
    source: 'hf', repo: `${owner}/${repo}`, name: repo, base_model: baseModel, pipeline, triggers,
    private: !!data.private, nsfw: false,
    candidates, file: candidates.length === 1 ? pick.file : null,
    file_url: candidates.length === 1 ? pick.file_url : null, repo_url: repoUrl,
    formats: candidates.length === 1 ? { muapi: pick.file_url, replicate: pick.file_url, wavespeed: pick.file_url } : {},
    warnings,
  };
}

async function resolveCivitai(modelId, versionId, env) {
  const data = await fetchJsonUpstream(`https://civitai.com/api/v1/models/${modelId}`, env);
  if (data.type && data.type !== 'LORA') throw new Error(`Upstream type is ${data.type}, not a LoRA`);
  const versions = Array.isArray(data.modelVersions) ? data.modelVersions.filter((v) => v.status === 'Published' || v.status === undefined) : [];
  if (!versions.length) throw new Error('No published versions found');
  let ver = versionId ? versions.find((v) => String(v.id) === String(versionId)) : versions[0];
  if (!ver) throw new Error(`Version ${versionId} not found on this model`);
  const files = Array.isArray(ver.files) ? ver.files : [];
  const models = files.filter((f) => f.type === 'Model' && /\.safetensors$/i.test(f.name || ''));
  if (!models.length) throw new Error('No .safetensors model file on this version');
  const primary = models.find((f) => f.primary) || models[0];
  const warnings = [];
  if (data.nsfw) warnings.push('Flagged NSFW upstream — belongs in the NSFW picker.');
  const repoUrl = `https://civitai.com/models/${data.id}`;
  const fileUrl = primary.downloadUrl;
  return {
    source: 'civitai', repo: String(data.id), name: data.name || `civitai-${data.id}`,
    nsfw: !!data.nsfw,
    base_model: civitaiBaseToFamily(ver.baseModel || (data.baseModels && data.baseModels[0]) || data.baseModel),
    pipeline: /video/i.test(ver.baseModel || '') ? 'video-generation' : 'text-to-image',
    triggers: Array.isArray(ver.trainedWords) ? ver.trainedWords.map(String) : [],
    candidates: [{ file: primary.name, file_url: fileUrl, recommended: true }],
    file: primary.name, file_url: fileUrl, repo_url: repoUrl,
    formats: {
      muapi: `civitai:${data.id}@${ver.id}`,
      replicate: fileUrl, wavespeed: fileUrl,
    },
    version_note: `${ver.name || ''} (version ${ver.id})`.slice(0, 200),
    warnings,
  };
}

async function resolveLoraUrl(url, env) {
  const u = String(url || '').trim();
  let m = u.match(/huggingface\.co\/([^/\s?#]+)\/([^/\s?#]+)/i);
  if (m) return resolveHuggingFace(m[1], m[2].replace(/\/$/, ''), env);
  m = u.match(/civitai\.com\/models\/(\d+)/i);
  if (m) {
    let ver = null;
    try { ver = new URL(u).searchParams.get('modelVersionId'); } catch { /* ignore */ }
    return resolveCivitai(m[1], ver, env);
  }
  m = u.match(/^civitai:(\d+)(?:@(\d+))?$/i);
  if (m) return resolveCivitai(m[1], m[2] || null, env);
  throw new Error('URL must be a huggingface.co/{owner}/{repo} or civitai.com/models/{id} link (civitai:ID[@VERSION] also works)');
}

// Self-migrating: production D1 can't be touched from here, so handlers ensure
// the table exists on first use. migrations-history/0002 covers fresh setups.
async function ensureCustomLoras(hdb) {
  await hdb.prepare(
    'CREATE TABLE IF NOT EXISTS custom_loras (id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, repo TEXT NOT NULL, name TEXT NOT NULL, file TEXT NOT NULL DEFAULT \'\', repo_url TEXT NOT NULL DEFAULT \'\', file_url TEXT NOT NULL DEFAULT \'\', base_model TEXT NOT NULL DEFAULT \'\', pipeline TEXT NOT NULL DEFAULT \'text-to-image\', triggers_json TEXT NOT NULL DEFAULT \'[]\', formats_json TEXT NOT NULL DEFAULT \'{}\', version_note TEXT NOT NULL DEFAULT \'\', nsfw INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL DEFAULT \'ui\', UNIQUE(source, repo, file))'
  ).run();
}

function customLoraToEntry(row) {
  let triggers = [];
  let formats = {};
  try { triggers = JSON.parse(row.triggers_json || '[]'); } catch { /* keep */ }
  try { formats = JSON.parse(row.formats_json || '{}'); } catch { /* keep */ }
  return {
    id: `custom:${row.id}`, customId: row.id, custom: true, nsfw: !!row.nsfw,
    source: row.source, name: row.name, file: row.file || '',
    repo_url: row.repo_url || '', file_url: row.file_url || '',
    base_model: row.base_model || '', pipeline: row.pipeline || 'text-to-image',
    private: false, instance_prompt: Array.isArray(triggers) && triggers.length ? triggers[0] : '',
    triggers: Array.isArray(triggers) ? triggers : [],
    formats, note: row.version_note ? `Custom · ${row.version_note}` : 'Custom added from URL',
    suggested_target: '',
  };
}

/* ------------------------------------------------------------------
   K5 — LoRA ↔ model evidence derived from `runs`.

   WHY NOT A JOIN. runs.loras_json is whatever `extractLoras()` scraped
   out of the provider input — `{"lora_list":[{"path":"…","scale":1}]}`,
   `{"extra_lora":"…"}`, `{"lora_weights":"…"}` — never a
   lora_library.id. There is no lora_id column and no FK, so every
   reference is normalised into a small set of candidate keys and matched
   against the union of lora_library and custom_loras, normalised the
   same way.

   A reference that matches nothing is SKIPPED, never guessed at. An
   unknown LoRA must not crash this endpoint, and it must never
   manufacture a green.

   NO WRITES. lora_verifications is deliberately left alone: it has no
   rating column and it is re-seeded from the apps' loras-data.js by
   scripts/seed-lora-library.mjs, so anything stored there would be
   reverted by the next seed. Derive from `runs` instead.

   evNorm() is the SAME rule as normName() in client/src/lora-compat.js
   (K6). Duplicated rather than imported because the Worker and the
   client are separate bundles, and it must stay in lockstep: both sides
   build evidence keys with it.
   ------------------------------------------------------------------ */

// Minimum evidence for a pair to go green, and why.
//
// Two signals, and either one can veto. Both exist because a star rating
// covers the WHOLE output — prompt, seed, composition, every adapter
// stacked into the run — so "the user liked this output" is not the same
// claim as "this adapter is what made it work".
//
//   MIN_RUNS = 2  One 4★ run is an anecdote. A rating is one sample of a
//                stochastic pipeline and cannot separate "the adapter
//                works" from "one good roll". Two independent 4-5★ runs is
//                the smallest sample that survives that confound.
//
//   MIN_SOLO = 1  Attribution. If a pair was only ever run alongside other
//                adapters, no run isolates it. Requiring at least one run
//                where THIS adapter was the only one loaded is the clean
//                signal.
//
//   MIN_STRONG_RUNS = 3 + MIN_STRONG_AVG = 4.5  The fallback for adapters
//                that are never run alone. Three or more 4-5★ runs averaging
//                at least 4.5 is a consistency claim that co-occurrence
//                struggles to explain on its own, and it keeps the highest-
//                volume evidence in the real DB (7 runs averaging 4.71) from
//                being discarded purely for lacking a solo run.
//
// GREEN = runs >= MIN_RUNS AND (solo >= MIN_SOLO OR (runs >= MIN_STRONG_RUNS
//        AND avg >= MIN_STRONG_AVG)).
//
// Requiring BOTH clean attribution and strong consensus would be simpler and
// stricter, and on the real data it discards the single best-evidenced pair
// there is. Requiring EITHER alone would promote a 2-run stack where one of
// those runs rated 4★. This shape refuses both.
//
// Real shape at this threshold (39 rated 4-5★ runs carrying LoRAs, 44 refs,
// all 44 resolved, 19 distinct pairs): 8 pairs green.
const EVIDENCE_MIN_RUNS = 2;
const EVIDENCE_MIN_SOLO = 1;
const EVIDENCE_MIN_STRONG_RUNS = 3;
const EVIDENCE_MIN_STRONG_AVG = 4.5;

// One place, so `pairs` and `norm` can never disagree about what is green.
function evIsGreen(runs, solo, avg) {
  if (runs < EVIDENCE_MIN_RUNS) return false;
  if (solo >= EVIDENCE_MIN_SOLO) return true;
  return runs >= EVIDENCE_MIN_STRONG_RUNS && avg >= EVIDENCE_MIN_STRONG_AVG;
}

// Same rule as normName() in client/src/lora-compat.js. Lowercase, then
// collapse every run of `.`, `-`, `_` and whitespace into a SINGLE space.
// Collapsed, not deleted — deleting would glue genuinely distinct tokens
// together, which is exactly the false positive this must not produce.
function evNorm(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[.\-_\s]+/g, ' ')
    .trim();
}

// Replicate pins a version into runs.model (`owner/repo:<64 hex>`) while
// the catalogue stores `owner/repo`. Strip the pin so the exact key can
// ever match a catalogue id.
function evModelId(model) {
  return String(model || '').replace(/:[0-9a-f]{32,}$/i, '').trim();
}

// Last path segment — the cross-provider key. `wavespeed-ai/flux-dev-lora`
// and `black-forest-labs/flux-dev-lora` are one base model reached through
// two providers, and only the leaf says so. The client gates any transfer
// through it on the evidence model and the candidate model naming the same
// family, so a stripped prefix can widen reach but never cross families.
//
// One extra step on top of evNorm: split a letter that runs straight into a
// digit (`flux2` -> `flux 2`, `klein9b` -> `klein 9b`). evNorm folds
// SEPARATORS, so `flux-2-klein-9b` already reads `flux 2 klein 9b` while the
// equally valid glued spelling `flux2_klein_9b` would read `flux2 klein 9b`
// and never meet it. Applied ONLY here, never to identity comparisons, and
// the result is still family-gated downstream — `flux1dev` stays
// `flux 1dev` and shares no key with `flux 2 klein 9b`.
function evModelLeaf(model) {
  const parts = evModelId(model).split('/');
  const leaf = parts[parts.length - 1] || '';
  return evNorm(leaf).replace(/([a-z])(\d)/g, '$1 $2');
}

// Candidate keys one extracted reference can answer to. Deliberately small
// and deliberately lossy-at-the-edges: only shapes that actually occur in
// runs.loras_json get a rule.
function evRefKeys(ref) {
  const raw = String(ref ?? '').trim();
  if (!raw) return [];
  const keys = [];
  const add = (s) => { const k = evNorm(s); if (k && !keys.includes(k)) keys.push(k); };
  add(raw);
  const bare = raw.replace(/^https?:\/\//i, '');
  // huggingface.co/OWNER/REPO/(resolve|blob)/REF/FILE
  const hf = /^huggingface\.co\/([^/]+)\/([^/]+)(?:\/(?:resolve|blob)\/[^/]*\/([^/?#]+))?/i.exec(bare);
  if (hf) {
    add(`${hf[1]}/${hf[2]}`);
    if (hf[3]) add(hf[3]);
  }
  // civitai.com/api/download/models/<versionId>[?fileId=…] and /models/<id>
  const civ = /civitai\.com\/api\/download\/models\/(\d+)/i.exec(bare);
  if (civ) add(`civitai:${civ[1]}`);
  const civPage = /civitai\.com\/models\/(\d+)/i.exec(bare);
  if (civPage) add(`civitai:${civPage[1]}`);
  const civShort = /^civitai:(\d+)/i.exec(raw);
  if (civShort) add(`civitai:${civShort[1]}`);
  return keys;
}

// String leaves of a loras_json blob. Numeric `*scale` / `*weight*` fields
// are numbers, not references, and `{"lora_scale":1,"extra_lora_scale":1}`
// (a run that used the model's baked-in adapter) must yield nothing at all.
function evRefStrings(v, out = [], depth = 0) {
  if (v == null || depth > 4) return out;
  if (typeof v === 'string') { if (v.trim()) out.push(v); return out; }
  if (Array.isArray(v)) { for (const x of v) evRefStrings(x, out, depth + 1); return out; }
  if (typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (/scale|weight|strength/i.test(k) && typeof x === 'number') continue;
      evRefStrings(x, out, depth + 1);
    }
  }
  return out;
}

function evHasOutput(row) {
  const empty = (v) => !v || /^(\[\]|\{\}|null|"")$/.test(String(v).trim());
  return !empty(row.output_urls_json) || !empty(row.r2_keys_json);
}

function evIsFinished(status) {
  return !/fail|cancel|error/i.test(String(status || ''));
}

// Read, tolerating absent tables: each query degrades to [] on its own so a
// pre-migration DB gets an empty 200 rather than a 500 or a half-answer.
async function evAll(hdb, sql) {
  try {
    const r = await hdb.prepare(sql).all();
    return r.results || [];
  } catch (e) {
    if (/no such table/i.test(String((e && e.message) || e))) return [];
    throw e;
  }
}

async function buildLoraEvidence(hdb) {
  const [lib, cus, runs] = await Promise.all([
    evAll(hdb, 'SELECT id, repo, file, file_url, file_url_muapi, file_url_replicate, file_url_wavespeed FROM lora_library'),
    evAll(hdb, 'SELECT id, source, repo, file, repo_url, file_url FROM custom_loras'),
    evAll(hdb, 'SELECT model, loras_json, rating, status, output_urls_json, r2_keys_json FROM runs WHERE rating >= 4'),
  ]);

  // alias -> canonical lora id. First writer wins; an alias claimed by two
  // different LoRAs is poisoned so it can never resolve to a guess.
  const alias = new Map();
  const claim = (key, id) => {
    const k = evNorm(key);
    if (!k) return;
    const prev = alias.get(k);
    if (prev === undefined) alias.set(k, id);
    else if (prev !== id) alias.set(k, null);
  };
  for (const r of lib) {
    const id = String(r.id || r.repo || '');
    if (!id) continue;
    claim(r.id, id); claim(r.repo, id); claim(r.file, id); claim(r.file_url, id);
    claim(r.file_url_muapi, id); claim(r.file_url_replicate, id); claim(r.file_url_wavespeed, id);
  }
  for (const r of cus) {
    const id = `custom:${r.id}`;
    claim(r.repo, id); claim(r.file, id); claim(r.repo_url, id); claim(r.file_url, id);
    if (r.source === 'civitai' && r.repo) claim(`civitai:${r.repo}`, id);
  }

  const exact = new Map();   // `loraId\tmodelId`
  const leaf = new Map();    // `loraId\tmodelLeaf`
  const bucket = (map, key, rating, solo, modelNorm) => {
    const b = map.get(key) || { runs: 0, sum: 0, solo: 0, models: new Set() };
    b.runs += 1; b.sum += rating; if (solo) b.solo += 1;
    if (modelNorm) b.models.add(modelNorm);
    map.set(key, b);
  };

  let scanned = 0; let produced = 0; let withLora = 0; let refs = 0; let refsResolved = 0;

  for (const r of runs) {
    scanned += 1;
    if (!(Number(r.rating) >= 4)) continue;
    if (!r.loras_json || r.loras_json === '{}' || r.loras_json === 'null') continue;
    withLora += 1;
    if (!evHasOutput(r) || !evIsFinished(r.status)) continue;
    produced += 1;

    let blob = null;
    try { blob = JSON.parse(r.loras_json); } catch { blob = null; }
    if (!blob) continue;
    const strings = evRefStrings(blob);
    if (!strings.length) continue;

    const modelId = evModelId(r.model);
    const modelNorm = evNorm(modelId);
    const modelLeaf = evNorm(evModelLeaf(modelId));
    const ids = new Set();
    for (const ref of strings) {
      refs += 1;
      const hit = evRefKeys(ref).map((k) => alias.get(k)).find((x) => x != null);
      if (hit) { ids.add(hit); refsResolved += 1; }
    }
    const solo = ids.size === 1;
    for (const id of ids) {
      // Keys are NORMALISED, and so is every id this endpoint returns. The
      // client probes with normName()'d values, so bucketing on raw ids would
      // mean the two sides could never agree. normName is idempotent, so the
      // client re-normalising on install is a no-op, not a second opinion.
      const nid = evNorm(id);
      if (!nid) continue;
      bucket(exact, `${nid}\t${modelNorm}`, Number(r.rating), solo, modelNorm);
      if (modelLeaf) bucket(leaf, `${nid}\t${modelLeaf}`, Number(r.rating), solo, modelNorm);
    }
  }

  const pairs = [...exact.entries()].map(([key, b]) => {
    const [lora_id, model] = key.split('\t');
    return {
      lora_id, model,
      runs: b.runs, solo_runs: b.solo,
      avg_rating: Math.round((b.sum / b.runs) * 100) / 100,
      green: evIsGreen(b.runs, b.solo, b.sum / b.runs),
    };
  }).sort((a, b) => b.runs - a.runs || a.lora_id.localeCompare(b.lora_id));

  const norm = [...leaf.entries()].map(([key, b]) => {
    const [lora_id, model_leaf] = key.split('\t');
    return {
      lora_id, model_leaf,
      // Full normalised model ids behind this leaf. The client checks the
      // FAMILY of these against the candidate model before honouring a
      // transfer — the leaf alone loses tokens (`…/qwen-image/text-to-image-lora`
      // has no "qwen" in the leaf) and would be unsafe to gate on alone.
      models: [...b.models].sort(),
      runs: b.runs, solo_runs: b.solo,
      avg_rating: Math.round((b.sum / b.runs) * 100) / 100,
      green: evIsGreen(b.runs, b.solo, b.sum / b.runs),
    };
  }).sort((a, b) => b.runs - a.runs || a.lora_id.localeCompare(b.lora_id));

  return {
    min_runs: EVIDENCE_MIN_RUNS,
    min_solo: EVIDENCE_MIN_SOLO,
    pairs,
    norm,
    scanned: {
      runs_rated_4_plus: scanned,
      runs_with_loras: withLora,
      runs_produced_output: produced,
      refs_seen: refs,
      refs_resolved: refsResolved,
      pairs: pairs.length,
      pairs_green: pairs.filter((p) => p.green).length,
    },
  };
}

function jsonResponse(obj, status = 200, extra = {}) {
  const res = new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...extra },
  });
  return res;
}

function histDB(env) { return env.HISTORY || null; }

// Extension → content-type fallback for objects stored before the uploader
// set proper httpMetadata (or stored as application/octet-stream).
const EXT_CONTENT_TYPES = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', bmp: 'image/bmp',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/x-m4v',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac',
};
function guessContentType(key, stored) {
  if (stored && stored !== 'application/octet-stream') return stored;
  const m = String(key || '').split('?')[0].match(/\.([a-z0-9]{2,5})$/i);
  return (m && EXT_CONTENT_TYPES[m[1].toLowerCase()]) || stored || 'application/octet-stream';
}

async function readCache(env, provider) {
  try {
    if (!env.DB) return null;
    const row = await env.DB.prepare('SELECT json, updated_at FROM balance_cache WHERE provider=?').bind(provider).first();
    if (!row) return null;
    const age = Date.now() - Date.parse(row.updated_at + 'Z');
    return { data: JSON.parse(row.json), ageMs: age, fresh: age < CACHE_TTL_MS };
  } catch { return null; }
}

async function writeCache(env, provider, data) {
  try {
    if (!env.DB) return;
    await env.DB.prepare(
      "INSERT OR REPLACE INTO balance_cache (provider, json, updated_at) VALUES (?, ?, datetime('now'))"
    ).bind(provider, JSON.stringify(data)).run();
  } catch {}
}

async function readManual(env, provider) {
  try {
    if (!env.DB) return null;
    const row = await env.DB.prepare('SELECT value, note, updated_at FROM manual_balances WHERE provider=?').bind(provider).first();
    return row || null;
  } catch { return null; }
}

async function fetchMuapi(env) {
  const key = env.MUAPI_API_KEY || '';
  if (!key) return { provider: 'muapi', source: 'unconfigured', balance: null, hint: 'Set MUAPI_API_KEY via wrangler secret' };
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch('https://api.muapi.ai/api/v1/account/balance', {
      headers: { 'x-api-key': key },
      signal: ctrl.signal,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { provider: 'muapi', source: 'live', balance: null, error: j.message || ('HTTP ' + r.status) };
    const balance = typeof j.balance === 'number' ? j.balance : (j.data && j.data.balance) ?? null;
    return { provider: 'muapi', source: 'live', balance, currency: 'credits/USD', asOf: new Date().toISOString() };
  } catch (e) {
    return { provider: 'muapi', source: 'live', balance: null, error: String(e.message || e) };
  } finally { clearTimeout(to); }
}

async function fetchWavespeed(env) {
  const key = env.WAVESPEED_API_KEY || '';
  if (!key) return { provider: 'wavespeed', source: 'unconfigured', balance: null, hint: 'Set WAVESPEED_API_KEY' };
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch('https://api.wavespeed.ai/api/v3/balance', {
      headers: { Authorization: 'Bearer ' + key },
      signal: ctrl.signal,
    });
    const j = await r.json().catch(() => ({}));
    if (j.code !== 200) return { provider: 'wavespeed', source: 'live', balance: null, error: j.message || ('HTTP ' + r.status) };
    return { provider: 'wavespeed', source: 'live', balance: j.data && j.data.balance, currency: 'USD', asOf: new Date().toISOString() };
  } catch (e) {
    return { provider: 'wavespeed', source: 'live', balance: null, error: String(e.message || e) };
  } finally { clearTimeout(to); }
}

async function fetchRunpod(env) {
  const key = env.RUNPOD_API_KEY || '';
  if (!key) return { provider: 'runpod', source: 'unconfigured', spend30d: null, hint: 'Set RUNPOD_API_KEY' };
  const headers = { Authorization: 'Bearer ' + key };
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 15000);
  try {
    const [billing, pods, endpoints] = await Promise.all([
      fetch('https://api.runpod.io/v2/billing?lastN=30&bucketSize=day', { headers, signal: ctrl.signal }).then((r) => r.json().catch(() => null)),
      fetch('https://api.runpod.io/v2/pods', { headers, signal: ctrl.signal }).then((r) => r.json().catch(() => null)),
      fetch('https://api.runpod.io/v2/serverless', { headers, signal: ctrl.signal }).then((r) => r.json().catch(() => null)),
    ]);
    let spend30d = null;
    if (billing && billing.metadata && billing.metadata.totals) spend30d = billing.metadata.totals.totalAmount ?? null;
    const podCount = Array.isArray(pods) ? pods.length : (pods && pods.pods ? pods.pods.length : null);
    const epCount = endpoints && endpoints.endpoints ? endpoints.endpoints.length : null;
    return {
      provider: 'runpod', source: 'live', spend30d, podCount, endpointCount: epCount,
      volumeId: env.RUNPOD_NETWORK_VOLUME_ID || env.RUNPOD_VOLUME_ID || 'vz9pcezb40',
      billingUrl: 'https://www.runpod.io/console/user/billing',
      asOf: new Date().toISOString(),
      note: 'Runpod is pay-as-you-go: showing 30d spend + resource counts (no credit wallet).',
    };
  } catch (e) {
    return { provider: 'runpod', source: 'live', spend30d: null, error: String(e.message || e) };
  } finally { clearTimeout(to); }
}

async function fetchReplicate(env) {
  const token = env.REPLICATE_API_TOKEN || '';
  const manual = await readManual(env, 'replicate');
  if (!token) {
    return { provider: 'replicate', source: manual ? 'manual' : 'unconfigured', manual, billingUrl: 'https://replicate.com/account/billing', hint: 'No public balance API; set manual value or REPLICATE_API_TOKEN for token check.' };
  }
  try {
    const r = await fetch('https://api.replicate.com/v1/account', { headers: { Authorization: 'Bearer ' + token } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { provider: 'replicate', source: 'live-error', tokenValid: false, manual, error: j.detail || ('HTTP ' + r.status), billingUrl: 'https://replicate.com/account/billing' };
    return { provider: 'replicate', source: manual ? 'manual' : 'token-valid', tokenValid: true, username: j.username || j.name || null, manual, billingUrl: 'https://replicate.com/account/billing', note: 'Replicate has no public balance API; enter balance manually from billing page.' };
  } catch (e) {
    return { provider: 'replicate', source: 'live-error', tokenValid: null, manual, error: String(e.message || e), billingUrl: 'https://replicate.com/account/billing' };
  }
}

async function fetchModal(env) {
  const manual = await readManual(env, 'modal');
  const configured = !!(env.MODAL_TOKEN_ID && env.MODAL_TOKEN_SECRET);
  return {
    provider: 'modal', source: manual ? 'manual' : (configured ? 'token-present' : 'unconfigured'),
    manual, tokenPresent: configured,
    billingUrl: 'https://modal.com/settings/billing',
    hint: 'Modal has no simple balance API. Enter manually, or run `modal billing summary --json` on your VPS and PUT the result here.',
  };
}

async function getProviderBalance(env, provider, opts = {}) {
  const cached = await readCache(env, provider);
  if (cached && cached.fresh && !opts.refresh) return { ...cached.data, cached: true };
  let data;
  if (provider === 'muapi') data = await fetchMuapi(env);
  else if (provider === 'wavespeed') data = await fetchWavespeed(env);
  else if (provider === 'runpod') data = await fetchRunpod(env);
  else if (provider === 'replicate') data = await fetchReplicate(env);
  else if (provider === 'modal') data = await fetchModal(env);
  else data = { provider, error: 'unknown provider' };
  if (data.source === 'live' || data.source === 'token-valid' || data.source === 'token-present') await writeCache(env, provider, data);
  return { ...data, cached: false };
}

function links(env) {
  return [
    { id: 'muapi', title: 'MuAPI Prompt Generator', url: env.MUAPI_APP_URL || 'https://muapi-prompt-generator.d33pstatetech.workers.dev', kind: 'app', desc: '600+ image/video/audio/3D models, D1 catalog, Worker proxy' },
    { id: 'replicate', title: 'Replicate Prompt Orchestrator', url: env.REPLICATE_APP_URL || 'https://replicate-prompt-orchestrator.d33pstatetech.workers.dev', kind: 'app', desc: 'Schema-driven Replicate UI + enhancer' },
    { id: 'wavespeed', title: 'WaveSpeed Prompt Generator', url: env.WAVESPEED_APP_URL || 'https://wavespeed-prompt-generator.d33pstatetech.workers.dev', kind: 'app', desc: '1035-model WaveSpeed catalog, D1 params, R2 autosave' },
    { id: 'lora-studio', title: 'LoRA Studio', url: env.LORASTUDIO_APP_URL || 'https://lora-studio.d33pstatetech.workers.dev', kind: 'app', desc: 'LoRA-first console: pick a character LoRA, rank compatible MuAPI endpoints, generate' },
    { id: 'muapi-billing', title: 'MuAPI Billing', url: 'https://muapi.ai/dashboard/billing', kind: 'billing' },
    { id: 'replicate-billing', title: 'Replicate Billing', url: 'https://replicate.com/account/billing', kind: 'billing' },
    { id: 'wavespeed-billing', title: 'WaveSpeed Billing', url: 'https://wavespeed.ai/billing', kind: 'billing' },
    { id: 'runpod-console', title: 'RunPod Console', url: 'https://www.runpod.io/console', kind: 'billing' },
    { id: 'runpod-tree', title: 'RunPod Volume File Tree (vz9pcezb40)', url: './runpod-tree.html', kind: 'data', desc: 'Styled viewer: overview map, search filter, full listing — 5287 objects' },
    { id: 'runpod-tree-txt', title: 'RunPod Volume Tree (raw .txt)', url: './runpod-tree.txt', kind: 'data', desc: 'Plain-text fallback of the full tree listing' },
    { id: 'modal-billing', title: 'Modal Billing', url: 'https://modal.com/settings/billing', kind: 'billing' },
    { id: 'prompt-atlas', title: 'Prompt Atlas', url: './prompt-atlas.html', kind: 'app', desc: 'Model-by-model prompting guides: syntax, ideal length, structure, good-vs-bad pairs' },
  ];
}

const BUILD_VERSION = '2026-09-16-redesign.3';

async function handleApiRoute(request, env, path, url) {
  if (path === '/api/health' && request.method === 'GET') {
    return jsonResponse({
      ok: true,
      time: new Date().toISOString(),
      version: BUILD_VERSION,
      bindings: { db: !!env.DB, r2: !!env.ASSETS_BUCKET },
      providers: PROVIDERS,
    });
  }
  // ─── POST /api/lora/resolve — resolve an HF/CivitAI model-card URL to LoRA file(s) ───
  if (path === '/api/lora/resolve' && request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON' }, 400); }
    const url = String(body.url || '').trim();
    if (!url) return jsonResponse({ error: 'url is required' }, 400);
    try {
      return jsonResponse(await resolveLoraUrl(url, env));
    } catch (e) {
      return jsonResponse({ error: String((e && e.message) || e).slice(0, 300) }, 422);
    }
  }

  // ─── GET /api/loras/custom — user-added LoRAs (shared HISTORY table) ───
  if (path === '/api/loras/custom' && request.method === 'GET') {
    const hdb = histDB(env);
    if (!hdb) return jsonResponse({ error: 'history DB not bound' }, 500);
    await ensureCustomLoras(hdb);
    const rows = await hdb.prepare('SELECT * FROM custom_loras ORDER BY id DESC').all();
    return jsonResponse({ loras: (rows.results || []).map(customLoraToEntry) });
  }

  // ─── POST /api/loras/custom — save a preview-confirmed LoRA ───
  if (path === '/api/loras/custom' && request.method === 'POST') {
    const hdb = histDB(env);
    if (!hdb) return jsonResponse({ error: 'history DB not bound' }, 500);
    await ensureCustomLoras(hdb);
    let body;
    try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON' }, 400); }
    const source = String(body.source || '').trim();
    const repo = String(body.repo || '').trim();
    const name = String(body.name || repo || '').trim();
    const file = String(body.file || '').trim();
    const fileUrl = String(body.file_url || '').trim();
    if (!['hf', 'civitai'].includes(source)) return jsonResponse({ error: 'source must be hf or civitai' }, 400);
    if (!repo || !name) return jsonResponse({ error: 'repo and name are required' }, 400);
    if (!/^https?:\/\//.test(fileUrl)) return jsonResponse({ error: 'file_url must be a full https URL' }, 400);
    const triggers = Array.isArray(body.triggers) ? body.triggers.map(String).slice(0, 12) : [];
    const formats = body.formats && typeof body.formats === 'object' ? body.formats : {};
    try {
      const r = await hdb.prepare(
        'INSERT OR IGNORE INTO custom_loras (source, repo, name, file, repo_url, file_url, base_model, pipeline, triggers_json, formats_json, version_note, nsfw, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        source, repo, name.slice(0, 200), file.slice(0, 200), String(body.repo_url || '').slice(0, 500), fileUrl.slice(0, 1000),
        String(body.base_model || '').slice(0, 200), body.pipeline === 'video-generation' ? 'video-generation' : 'text-to-image',
        JSON.stringify(triggers), JSON.stringify(formats), String(body.version_note || '').slice(0, 200), body.nsfw ? 1 : 0, 'ui',
      ).run();
      const row = await hdb.prepare('SELECT * FROM custom_loras WHERE source = ? AND repo = ? AND file = ?').bind(source, repo, file).first();
      return jsonResponse({ ok: true, deduplicated: (r.meta.changes || 0) === 0, lora: row ? customLoraToEntry(row) : null });
    } catch (e) {
      return jsonResponse({ error: 'DB error: ' + String((e && e.message) || e).slice(0, 200) }, 500);
    }
  }

  // ─── DELETE /api/loras/custom/:id ───
  {
    const m2 = path.match(/^\/api\/loras\/custom\/(\d+)$/);
    if (m2 && request.method === 'DELETE') {
      const hdb = histDB(env);
      if (!hdb) return jsonResponse({ error: 'history DB not bound' }, 500);
      await ensureCustomLoras(hdb);
      await hdb.prepare('DELETE FROM custom_loras WHERE id = ?').bind(Number(m2[1])).run();
      return jsonResponse({ ok: true, id: Number(m2[1]) });
    }
  }

  // ─── PATCH /api/loras/custom/:id — rename a custom LoRA ───
  // Name is display-only: UNIQUE(source, repo, file) stays the identity, so
  // nothing downstream (repo/file/file_url) moves and no child row orphans.
  {
    const m3 = path.match(/^\/api\/loras\/custom\/(\d+)$/);
    if (m3 && request.method === 'PATCH') {
      const hdb = histDB(env);
      if (!hdb) return jsonResponse({ error: 'history DB not bound' }, 500);
      await ensureCustomLoras(hdb);
      const id = Number(m3[1]);
      let body;
      try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON' }, 400); }
      const name = String(body.name || '').trim();
      if (!name) return jsonResponse({ error: 'name is required' }, 400);
      if (name.length > 200) return jsonResponse({ error: 'name must be 200 characters or fewer' }, 400);
      try {
        const r = await hdb.prepare('UPDATE custom_loras SET name = ? WHERE id = ?').bind(name, id).run();
        if ((r.meta.changes || 0) === 0) return jsonResponse({ error: 'custom LoRA not found' }, 404);
        const row = await hdb.prepare('SELECT * FROM custom_loras WHERE id = ?').bind(id).first();
        return jsonResponse({ ok: true, lora: row ? customLoraToEntry(row) : null });
      } catch (e) {
        return jsonResponse({ error: 'DB error: ' + String((e && e.message) || e).slice(0, 200) }, 500);
      }
    }
  }

  // ─── GET /api/loras/library — central LoRA repository (shared HISTORY table) ───
  // Phase A read-only. Pre-migration DBs without the table get {loras:[]} (200, never 500).
  if (path === '/api/loras/library' && request.method === 'GET') {
    const hdb = histDB(env);
    if (!hdb) return jsonResponse({ error: 'history DB not bound' }, 500);
    try {
      const rows = await hdb.prepare('SELECT * FROM lora_library ORDER BY id ASC').all();
      const loras = (rows.results || []).map((row) => {
        let triggers = [];
        try {
          const t = JSON.parse(row.triggers_json || '[]');
          if (Array.isArray(t)) triggers = t;
        } catch { /* keep [] */ }
        return { ...row, triggers };
      });
      return jsonResponse({ loras });
    } catch (e) {
      if (/no such table/i.test(String((e && e.message) || e))) return jsonResponse({ loras: [] });
      throw e;
    }
  }

  // ─── GET /api/loras/verifications — run-confirmed LoRA ↔ model pairs ───
  // Phase A read-only. Pre-migration DBs without the table get {verifications:[]} (200, never 500).
  if (path === '/api/loras/verifications' && request.method === 'GET') {
    const hdb = histDB(env);
    if (!hdb) return jsonResponse({ error: 'history DB not bound' }, 500);
    try {
      const rows = await hdb.prepare('SELECT lora_id, model_id, app, job_id, ran_at FROM lora_verifications ORDER BY lora_id ASC, model_id ASC, app ASC').all();
      return jsonResponse({ verifications: rows.results || [] });
    } catch (e) {
      if (/no such table/i.test(String((e && e.message) || e))) return jsonResponse({ verifications: [] });
      throw e;
    }
  }

  // ─── GET /api/loras/evidence — LoRA↔model pairs proven by 4-5★ rated runs ───
  // Phase A read-only, additive. Derived from `runs` because runs.loras_json is a
  // blob of URLs / owner-repo strings, not lora_library.id — no join key, no FK.
  // A DB missing runs / lora_library / custom_loras answers empty, never 500.
  if (path === '/api/loras/evidence' && request.method === 'GET') {
    const hdb = histDB(env);
    if (!hdb) return jsonResponse({ error: 'history DB not bound' }, 500);
    try {
      return jsonResponse(await buildLoraEvidence(hdb));
    } catch (e) {
      if (/no such table/i.test(String((e && e.message) || e))) return jsonResponse({ min_runs: EVIDENCE_MIN_RUNS, min_solo: EVIDENCE_MIN_SOLO, pairs: [], norm: [], scanned: {} });
      throw e;
    }
  }

  if (path === '/api/links' && request.method === 'GET') {
    return jsonResponse({ links: links(env) });
  }
  if (path === '/api/balance' && request.method === 'GET') {
    const refresh = url.searchParams.get('refresh') === '1';
    const out = {};
    for (const p of PROVIDERS) out[p] = await getProviderBalance(env, p, { refresh });
    return jsonResponse({ balances: out });
  }
  const m = path.match(/^\/api\/balance\/([a-z]+)$/);
  if (m) {
    const provider = m[1];
    if (!PROVIDERS.includes(provider)) return jsonResponse({ error: 'unknown provider' }, 404);
    if (request.method === 'GET') {
      const refresh = url.searchParams.get('refresh') === '1';
      return jsonResponse(await getProviderBalance(env, provider, { refresh }));
    }
    if (request.method === 'PUT') {
      let body;
      try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON' }, 400); }
      if (!env.DB) return jsonResponse({ error: 'D1 not bound; cannot store manual balance' }, 500);
      const value = body.value === null || body.value === undefined ? null : Number(body.value);
      if (value !== null && !Number.isFinite(value)) return jsonResponse({ error: 'value must be a number or null' }, 400);
      await env.DB.prepare(
        "INSERT OR REPLACE INTO manual_balances (provider, value, note, updated_at) VALUES (?, ?, ?, datetime('now'))"
      ).bind(provider, value, String(body.note || '').slice(0, 500)).run();
      try {
        await env.DB.prepare('DELETE FROM balance_cache WHERE provider=?').bind(provider).run();
      } catch {}
      return jsonResponse({ ok: true });
    }
  }
  if (path === '/api/storage/usage' && request.method === 'GET') {
    if (!env.ASSETS_BUCKET) return jsonResponse({ configured: false, hint: 'Create R2 bucket genai-assets and bind ASSETS_BUCKET' });
    const now = Date.now();
    if (usageCache.data && (now - usageCache.at) < USAGE_TTL_MS) return jsonResponse(usageCache.data);
    let cursor = undefined;
    let bytes = 0;
    let objects = 0;
    for (let i = 0; i < 1000; i++) {
      const listed = await env.ASSETS_BUCKET.list({ cursor, limit: 1000 });
      const objs = listed.objects || [];
      for (const o of objs) {
        bytes += o.size || 0;
        objects += 1;
      }
      if (listed.truncated) cursor = listed.cursor;
      else break;
    }
    const data = { objects, bytes, freeTierBytes: FREE_TIER_BYTES, updatedAt: new Date().toISOString() };
    usageCache = { at: now, data };
    return jsonResponse(data);
  }
  if (path === '/api/storage/list' && request.method === 'GET') {
    if (!env.ASSETS_BUCKET) return jsonResponse({ configured: false, hint: 'Create R2 bucket genai-assets and bind ASSETS_BUCKET' });
    const prefix = url.searchParams.get('prefix') || '';
    const recursive = url.searchParams.get('recursive') === '1';
    const delimiter = recursive ? undefined : (url.searchParams.get('delimiter') || '/');
    const cursor = url.searchParams.get('cursor') || undefined;
    const listed = await env.ASSETS_BUCKET.list({ prefix, delimiter, cursor, limit: 1000 });
    return jsonResponse({
      configured: true,
      prefix,
      recursive,
      folders: listed.delimitedPrefixes || [],
      objects: (listed.objects || []).map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded })),
      truncated: !!listed.truncated,
      cursor: listed.truncated ? (listed.cursor || null) : null,
    });
  }
  if (path === '/api/storage/upload' && request.method === 'POST') {
    if (!env.ASSETS_BUCKET) return jsonResponse({ configured: false }, 500);
    const key = (url.searchParams.get('key') || '').replace(/^\/+/, '').slice(0, 512);
    if (!key) return jsonResponse({ error: 'key query param required' }, 400);
    const ct = request.headers.get('content-type') || 'application/octet-stream';
    const buf = await request.arrayBuffer();
    if (!buf || buf.byteLength === 0) return jsonResponse({ error: 'empty body' }, 400);
    if (buf.byteLength > 100 * 1024 * 1024) return jsonResponse({ error: 'file too large for Worker upload (100MB cap); use presigned URL flow' }, 413);
    await env.ASSETS_BUCKET.put(key, buf, { httpMetadata: { contentType: ct } });
    return jsonResponse({ ok: true, key, size: buf.byteLength });
  }
  if (path === '/api/storage/download' && request.method === 'GET') {
    if (!env.ASSETS_BUCKET) return jsonResponse({ configured: false }, 500);
    const key = (url.searchParams.get('key') || '').replace(/^\/+/, '');
    if (!key) return jsonResponse({ error: 'key required' }, 400);
    const obj = await env.ASSETS_BUCKET.get(key);
    if (!obj) return jsonResponse({ error: 'not found' }, 404);
    const ct = guessContentType(key, obj.httpMetadata?.contentType);
    // Range support so <video>/<audio> can seek without downloading everything.
    const range = request.headers.get('range');
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m) {
        const size = obj.size;
        let start = m[1] === '' ? null : parseInt(m[1], 10);
        let end = m[2] === '' ? null : parseInt(m[2], 10);
        if (start === null && end !== null) { start = Math.max(0, size - end); end = size - 1; }
        else if (start !== null && end === null) { end = size - 1; }
        if (start !== null && end !== null && Number.isFinite(start) && Number.isFinite(end) && start <= end && start < size) {
          end = Math.min(end, size - 1);
          const ranged = await env.ASSETS_BUCKET.get(key, { range: { offset: start, length: end - start + 1 } });
          if (ranged) {
            return new Response(ranged.body, {
              status: 206,
              headers: {
                'Content-Type': ct, 'Accept-Ranges': 'bytes',
                'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
                'Content-Length': String(end - start + 1),
              },
            });
          }
        } else {
          return new Response('Requested Range Not Satisfiable', {
            status: 416, headers: { 'Content-Range': 'bytes */' + obj.size },
          });
        }
      }
    }
    const headers = { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': String(obj.size) };
    return new Response(obj.body, { headers });
  }
  if (path === '/api/storage/object' && request.method === 'DELETE') {
    if (!env.ASSETS_BUCKET) return jsonResponse({ configured: false }, 500);
    const key = (url.searchParams.get('key') || '').replace(/^\/+/, '');
    if (!key) return jsonResponse({ error: 'key required' }, 400);
    await env.ASSETS_BUCKET.delete(key);
    return jsonResponse({ ok: true, key });
  }
  // ─── Shared history browser (reads genai-history; writes only ratings) ───
  if (path === '/api/history/runs' && request.method === 'GET') {
    const H = histDB(env);
    if (!H) return jsonResponse({ error: 'HISTORY not configured' }, 500);
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '50', 10) || 50, 200);
    const conds = [], vals = [];
    for (const [k, col] of [['provider', 'provider'], ['model', 'model'], ['source_app', 'source_app'], ['status', 'status']]) {
      const v = url.searchParams.get(k);
      if (v) { conds.push(`${col} = ?`); vals.push(v); }
    }
    if (url.searchParams.get('model_like')) { conds.push('model LIKE ?'); vals.push(`%${url.searchParams.get('model_like')}%`); }
    if (url.searchParams.get('rated')) { conds.push('rating IS NOT NULL'); }
    if (url.searchParams.get('unrated')) { conds.push('rating IS NULL'); }
    const minRating = parseInt(url.searchParams.get('min_rating') || '', 10);
    if (minRating >= 1 && minRating <= 5) { conds.push('rating >= ?'); vals.push(minRating); }
    const order = url.searchParams.get('order') === 'top' ? 'ORDER BY rating IS NULL, rating DESC, created_at DESC' : 'ORDER BY created_at DESC';
    try {
      const { results } = await H.prepare(
        `SELECT id, source_app, provider, model, enhancement_id, external_job_id, status, substr(input_json, 1, 4000) AS input_preview, loras_json, output_urls_json, r2_keys_json, rating, cost_hint, created_at, updated_at FROM runs${conds.length ? ' WHERE ' + conds.join(' AND ') : ''} ${order} LIMIT ?`
      ).bind(...vals, limit).all();
      return jsonResponse({ runs: results || [], total: results ? results.length : 0 });
    } catch (e) { return jsonResponse({ error: e.message }, 500); }
  }
  // --- DELETE /api/history/runs/:id -- drop one bad run and its archived copies.
  // `runs` is a leaf: nothing references runs.id (lora_verifications.job_id
  // points at runs.external_job_id), so there is no child cleanup and no
  // cascade, and the parent enhancement stays put. R2 removal is best-effort:
  // dropping the row while leaving the objects behind leaks storage forever
  // with no UI left to find them, but an R2 hiccup must not lose the delete
  // itself. Failures come back in r2Errors so the caller can show them.
  {
    const m = path.match(/^\/api\/history\/runs\/([^/]+)$/);
    if (m && request.method === 'DELETE') {
      const H = histDB(env);
      if (!H) return jsonResponse({ error: 'HISTORY not configured' }, 500);
      const raw = decodeURIComponent(m[1]);
      if (!/^\d+$/.test(raw)) return jsonResponse({ error: 'id must be a positive integer' }, 400);
      const id = Number(raw);
      if (!Number.isSafeInteger(id) || id < 1) return jsonResponse({ error: 'id must be a positive integer' }, 400);
      let row;
      try {
        row = await H.prepare('SELECT id, r2_keys_json FROM runs WHERE id = ?').bind(id).first();
      } catch (e) {
        return jsonResponse({ error: 'DB error: ' + String((e && e.message) || e).slice(0, 200) }, 500);
      }
      if (!row) return jsonResponse({ error: 'Run not found' }, 404);
      let keys = [];
      try {
        const parsed = JSON.parse(row.r2_keys_json || '[]');
        if (Array.isArray(parsed)) keys = parsed.map(String).filter(Boolean);
      } catch { keys = []; }
      try {
        await H.prepare('DELETE FROM runs WHERE id = ?').bind(id).run();
      } catch (e) {
        return jsonResponse({ error: 'DB error: ' + String((e && e.message) || e).slice(0, 200) }, 500);
      }
      const r2Errors = [];
      let r2Deleted = 0;
      if (keys.length) {
        if (!env.ASSETS_BUCKET) {
          r2Errors.push('ASSETS_BUCKET not bound; ' + keys.length + ' object(s) left behind');
        } else {
          for (const key of keys) {
            try {
              await env.ASSETS_BUCKET.delete(key);
              r2Deleted += 1;
            } catch (e) {
              r2Errors.push(key + ': ' + String((e && e.message) || e).slice(0, 160));
            }
          }
        }
      }
      return jsonResponse({ ok: true, id, r2Deleted, r2Errors });
    }
  }
  if (path === '/api/history/enhancements' && request.method === 'GET') {
    const H = histDB(env);
    if (!H) return jsonResponse({ error: 'HISTORY not configured' }, 500);
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '50', 10) || 50, 200);
    const kind = url.searchParams.get('kind') || 'enhanced';
    const conds = ['kind = ?'], vals = [kind];
    if (url.searchParams.get('model_like')) { conds.push('target_model LIKE ?'); vals.push(`%${url.searchParams.get('model_like')}%`); }
    try {
      const { results } = await H.prepare(
        `SELECT id, source_app, kind, substr(raw_prompt, 1, 2000) AS raw_prompt, substr(enhanced_prompt, 1, 6000) AS enhanced_prompt, target_provider, target_model, llm_provider, llm_model, template_version, created_at FROM enhancements WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT ?`
      ).bind(...vals, limit).all();
      return jsonResponse({ enhancements: results || [], total: results ? results.length : 0 });
    } catch (e) { return jsonResponse({ error: e.message }, 500); }
  }
  // ─── GET /api/guides — Prompt Atlas conventions, optionally resolved ───
  // ?family=&modality=  list guides.  ?model=<id>&family=<fam>  resolve one.
  // Tolerates a missing table (pre-migration) by returning an empty list.
  if (path === '/api/guides' && request.method === 'GET') {
    const H = histDB(env);
    if (!H) return jsonResponse({ error: 'HISTORY not configured' }, 500);
    const family = url.searchParams.get('family');
    const modality = url.searchParams.get('modality');
    const model = url.searchParams.get('model');
    const cols = `guide_key, group_id, model_family, model_label, version_label, tab_index, modality, title, source_file, pairs, principle_md, structure_md, enhancer_md, summary_md`;
    try {
      if (model) {
        const { resolveGuideKey } = await import('./prompt-guides.js');
        // Pass modality through so a video guide is never looked up for an
        // image model (or vice versa); those keys don't exist in the table.
        const mod = modality === 'video' ? 'video' : modality === 'image' ? 'image' : null;
        const key = resolveGuideKey(model, family || '', mod);
        if (!key) return jsonResponse({ guide: null, reason: 'no guide for model' });
        const { results } = await H.prepare(
          `SELECT ${cols}, syntax_json, length_json, include_json, avoid_json, settings_json, mistakes_json, sources_json FROM prompt_guides WHERE guide_key = ?`
        ).bind(`${mod || 'image'}/${key}`).all();
        // A key that resolves but has no row means the family documents the
        // other modality. Say so explicitly rather than returning a bare null.
        if (!results || !results.length) {
          return jsonResponse({ guide: null, reason: 'no guide for this model in modality ' + (mod || 'image'), resolved_key: `${mod || 'image'}/${key}` });
        }
        return jsonResponse({ guide: results[0] });
      }
      const conds = [], vals = [];
      if (family) { conds.push('model_family = ?'); vals.push(family); }
      if (modality) { conds.push('modality = ?'); vals.push(modality); }
      const { results } = await H.prepare(
        `SELECT ${cols} FROM prompt_guides ${conds.length ? 'WHERE ' + conds.join(' AND ') : ''} ORDER BY group_id, model_family, tab_index`
      ).bind(...vals).all();
      return jsonResponse({ guides: results || [], total: results ? results.length : 0 });
    } catch (e) { return jsonResponse({ error: e.message }, 500); }
  }
  if (path === '/api/history/stats' && request.method === 'GET') {
    const H = histDB(env);
    if (!H) return jsonResponse({ error: 'HISTORY not configured' }, 500);
    try {
      const total = await H.prepare('SELECT COUNT(*) AS c FROM runs').first();
      const withR2 = await H.prepare("SELECT COUNT(*) AS c FROM runs WHERE r2_keys_json != '[]'").first();
      const rated = await H.prepare('SELECT COUNT(*) AS c, AVG(rating) AS avg FROM runs WHERE rating IS NOT NULL').first();
      const enh = await H.prepare('SELECT COUNT(*) AS c FROM enhancements').first();
      const byProv = await H.prepare('SELECT provider, COUNT(*) AS c FROM runs GROUP BY provider ORDER BY c DESC').all();
      const byModel = await H.prepare('SELECT model, COUNT(*) AS c FROM runs GROUP BY model ORDER BY c DESC LIMIT 15').all();
      const topRated = await H.prepare('SELECT model, AVG(rating) AS avg, COUNT(*) AS c FROM runs WHERE rating IS NOT NULL GROUP BY model HAVING c >= 2 ORDER BY avg DESC LIMIT 10').all();
      return jsonResponse({
        runs: total?.c || 0, with_r2: withR2?.c || 0,
        rated: rated?.c || 0, avg_rating: rated?.avg != null ? Math.round(rated.avg * 100) / 100 : null,
        enhancements: enh?.c || 0,
        by_provider: (byProv.results || []), by_model: (byModel.results || []), top_rated_models: (topRated.results || []),
      });
    } catch (e) { return jsonResponse({ error: e.message }, 500); }
  }
  if (path === '/api/history/rate' && request.method === 'POST') {
    const H = histDB(env);
    if (!H) return jsonResponse({ error: 'HISTORY not configured' }, 500);
    let b; try { b = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON' }, 400); }
    const id = parseInt(b.id, 10) || null, rating = parseInt(b.rating, 10);
    if (!(rating >= 1 && rating <= 5)) return jsonResponse({ error: 'rating (1-5) required' }, 400);
    let where, vals;
    if (id) { where = 'id = ?'; vals = [rating, id]; }
    else if (b.provider && b.external_job_id) { where = 'provider = ? AND external_job_id = ?'; vals = [rating, String(b.provider), String(b.external_job_id)]; }
    else return jsonResponse({ error: 'id or (provider + external_job_id) required' }, 400);
    try {
      await H.prepare(`UPDATE runs SET rating = ?, updated_at = datetime('now') WHERE ${where}`).bind(...vals).run();
      return jsonResponse({ ok: true });
    } catch (e) { return jsonResponse({ error: e.message }, 500); }
  }
  return jsonResponse({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, Cf-Access-Jwt-Assertion',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
    const needsAuth = PROTECTED_API_PREFIXES.some((p) => path.startsWith(p));
    if (needsAuth && !isAccessAuthenticated(request)) {
      const res = jsonResponse(
        { error: 'Authentication required', message: 'Protected by Cloudflare Access. Sign in via browser or present Cf-Access-Jwt-Assertion.' },
        401
      );
      for (const [k, v] of Object.entries(corsHeaders)) res.headers.set(k, v);
      return res;
    }
    if (path.startsWith('/api/')) {
      try {
        const response = await handleApiRoute(request, env, path, url);
        for (const [k, v] of Object.entries(corsHeaders)) response.headers.set(k, v);
        return response;
      } catch (err) {
        return jsonResponse({ error: String((err && err.message) || err) }, 500, corsHeaders);
      }
    }
    try {
      if (env.ASSETS) return await env.ASSETS.fetch(request);
    } catch {}
    return new Response('Not found', { status: 404 });
  },
};
