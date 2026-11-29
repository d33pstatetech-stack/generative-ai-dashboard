# AGENTS.md — generative-ai-dashboard

Hub SPA for generative-AI providers + R2 storage browser. Cloudflare Worker
backend + React/Vite client. Cloudflare Access-locked in prod.

## Layout: two `package.json` workspaces

- **Root** (`./`) — Worker. Runs `wrangler`.
- **`client/`** — Vite + React 19 SPA. Built output (`client/dist/`) is what
  `[assets]` in `wrangler.toml` actually serves.

Run npm scripts from the right directory or use `--prefix client`. Don't add
dependencies to the wrong package.

```bash
# Backend (root)
npm run dev                        # wrangler dev — local worker + R2 stub
npm run deploy                     # wrangler deploy
npm run d1:create                  # one-time genai-dashboard D1 database
npm run setup:local                # = npm run d1:migrate:local
npm run setup:remote               # = npm run d1:migrate:remote
npm run r2:create                  # one-time genai-assets R2 bucket

# Frontend (client/)
( cd client && npm run dev )       # vite dev — http://localhost:5173 (mock backend)
( cd client && npm run build )     # vite build → client/dist/
( cd client && npm run preview )
```

The Dockerfile in root is `static SPA via nginx` and only copies
`public/`. It is **not** the production path — `wrangler deploy` is.

## Dev-only mock backend

`client/src/dev/mockBackend.js` is a Vite plugin registered with
`apply: 'serve'`. It intercepts every `/api/*` route so the React client
runs entirely offline in `vite dev`. Does **not** ship to production builds.

Key fact for agents: any `fetch('/api/...')` in the client works against
the mock in dev without a real Worker. To test changes against the real
backend, `npm run dev` from root (wrangler) and point the React build at
the worker URL, or use the same vite dev session — the mock covers the
existing `api.js` contract fully.

Seed contents exposed in dev-tools at `window.__seededStore`. Uploads land
in the mock store until the dev server restarts.

## Branch and deploy model

- Production branch: `main`. The worker (`src/worker.js`) and frontend
  stay aligned on `main`.
- `origin/ux-overhaul` and `origin/deepai_minimax` are UI-rewrite branches
  with the React SPA wired in via `wrangler.toml` `[assets]`.
- D1 databases are shared: **`DB` (genai-dashboard)** for current state,
  **`HISTORY` (genai-history)** for the runs/enhancements history. Migration
  files in `migrations/000{1,2,3}_*.sql` must run in numeric order against
  the right binding (check the leading comments).
- Don't add migrations without bumping the numeric prefix and updating the
  `setup:local`/`setup:remote` chain if the order matters.

## Access and secrets

- Production is locked behind Cloudflare Access — handled in
  `src/worker.js: isAccessAuthenticated`. `127.0.0.1` and `localhost`
  bypass the JWT check on dev.
- `.dev.vars` is gitignored. Copy from `.dev.vars.example`. `wrangler deploy`
  uses `wrangler secret put NAME` per key — never put secrets in
  `wrangler.toml`.
- The Worker balancers forward to provider APIs with bearer tokens read
  from secrets (`MUAPI_API_KEY`, `REPLICATE_API_TOKEN`, `WAVESPEED_API_KEY`,
  `RUNPOD_API_KEY`, etc.). Replicate and Modal have **no public balance
  API** — those go through `PUT /api/balance/{replicate|modal}` written
  manually by the user from the dashboard.

## Scripts/ and docs/

- `scripts/seed-lora-library.{mjs,sql}` — bash + D1 seed for the central
  LoRA library. **Run against `DB`**, not `HISTORY`.
- `scripts/extract-prompt-atlas.mjs` — one-off extractor, not part of
  build.
- `scripts/audit-guide-mapping.mjs` / `scripts/prompt-guide-resolver.mjs`
  — guide-resolution tooling. Leave alone unless you know you need them.
- `docs/prompt-atlas-rollback.md` — operational doc for rollback of a
  recent guide-library change. Read before touching guides.
- `scripts/vps/` — `push-modal-billing.sh` plus a small README. Only run
  on the host VPS that holds the Oracle SSH key (never from this repo).

## What an agent will get wrong

- **Don't edit `public/`.** It's a legacy fallback kept in git history; the
  React SPA in `client/` is the active UI on every current branch.
- **Don't edit `wrangler.toml` `[assets].directory`** without thinking — it
  pins what `wrangler deploy` serves. Currently `client/dist`. The legacy
  `public/` build path is gone.
- **DON'T delete `migrations/` files**. New ones go alongside.
- **Don't put a `.env` or `.dev.vars`** with real values into git. The
  gitignore covers them, but lint yourself before `git add`.
- There's a `ENHANCER-FINETUNE-PLAN.local.md` line in `.gitignore`. Leave
  the gitignore entry alone even if you don't see the file.
- The Cloudflare Worker handles `/api/*` with content-type detection (e.g.
  uploads set `Content-Type`). Don't assume JSON-only.
- The frontend uses **Tailwind v4** with `@import "tailwindcss"`, not the
  v3 CDN. Adding global CSS lives in `client/src/index.css`.
- `client/src/dev/mockBackend.js` mirrors the real backend's response
  shape — if you add an endpoint to `src/worker.js`, mirror the response
  in the mock too, or note in PR that the dev workflow will be unchanged
  for that endpoint.

## Verification checklist before touching anything

- `npm run build` from root: lets wrangler type-check the worker entry.
- `( cd client && npm run build )`: vite build must be clean.
- For new API endpoints: hit the mock in `vite dev` first (no cost);
  promote to wrangler dev with `.dev.vars` only for secrets-dependent
  flows.

There are no tests, no CI, no lint config, no prettier config in this
repo. Don't add a CI workflow or formatter without asking first.
