# UI code review — branch `ui/overhaul`

This branch is a full UI rewrite of the React client (`client/`). The Cloudflare
Worker backend is unchanged. Review the diff with `git diff origin/ux-overhaul`
(after merging) or against `main` for a comparison snapshot.

---

## What was wrong

Reviewing the existing UI (both the legacy `public/` vanilla build and the
`client/` React port merged into `main` from `ux-overhaul`):

### Accessibility floors

- **Color-only status.** `.badge.live` / `.badge.error` / `.badge.manual` in
  `public/styles.css:7-11` communicate state by color alone. Failed renders
  the same as succeeded for colorblind users; `sr-only` text didn't back it up.
- **Filter options read like emoji.** `★★★★+` / `★★★+` were real UX copy that
  screen readers read aloud as a sequence of unrelated punctuation glyphs.
- **No focus management in dialogs.** `MediaViewer.jsx:44` only handled Escape;
  Tab could escape the modal and run away. No focus return to the opener on
  close.
- **`<button>` inside `<button>`.** `Section.jsx:20` wrapped the section title
  in a `<button>` and then a child `<span onClick={(e)=>e.stopPropagation()}>`
  hacker for action buttons — assistive tech reads click targets wrong, and
  the workaround breaks logical keyboard navigation.
- **No live region for toasts.** Errors and successes vanished silently past
  the 4.5s timeout window even when the user was looking away.
- **Type floor violation everywhere.** `text-[9px]`, `text-[10px]`, `text-[11px]`
  micro-labels were used for storage filenames, model names, and balance
  labels — 7-8px on mobile. The skill rules and modern a11y floors (12px
  minimum readable copy) were being broken routinely.

### Navigation / IA problems

- **Eight features crammed into one long home page.** Stats, Enhancements,
  LoRAs, Headshots, Mask, Files, Billing, Runs — all collapsible sections on
  the same scroll. No URLs, no back/forward state, no refreshable deep links.
- **Three horizontal scroll strips on mobile.** Header apps + tools chips +
  balance strip compete for the same 60-80px at the top of every viewport.
- **`jump(id)` scrolled *and* replaced hash** but `Section` was always
  collapsed-by-default for seven of eight sections, so deep links to most
  pages silently anchored to a section whose content wasn't rendered.
- **Section state was lost on refresh.** `defaultOpen` was a static constant;
  there was no per-section persistence and no scroll-position memory for any
  toggle.

### Visual / typographic issues

- **Hardcoded seven-segment LED display** for balance numbers (`ledHtml`,
  `ledError`, `ledDollar`, 14 `.sg.a`–`.sg.g` clip-paths in
  `public/styles.css:38-83`). A 90s neon-green terminal gimmick hiding the
  actual number behind a `clip-path` per digit — hurts readability, breaks
  "tabular nums" alignment, has no semantic meaning, and looks like a debug
  console, not a dashboard.
- **Micro-label `<span>`s and grid utility names mixed.** Buttons lived in
  three vocabularies: `btn`, `btn-primary-sm`, `btn-secondary`, plus inline
  `bg-emerald-600` on `<a>` chips — no consistent button taxonomy.
- **Two-color language competing.** Header pills used one accent, sections
  used another, balance strip a third. The eye couldn't trust which color
  meant what.
- **Stale brand text.** `public/index.html:15` still declared
  `alt="AI Slop Generator logo"`, the old brand name, on the logo image.

### Outdated practices

- **Tailwind v3 via CDN.** `cdn.tailwindcss.com` in `public/index.html:7`
  pulls the Just-In-Time compiler at runtime — a no-go for production, and
  broken by Tailwind v4 anyway.
- **Vanilla DOM in a React codebase.** `public/app.js` reached for
  `document.querySelector` and manually built markup with
  `innerHTML = '<div class="card">' + String(e.message);`. The mask painter
  in `public/mask.js` is the same — touches `document.getElementById` for
  every interaction.
- **`alert()` and `window.confirm()`.** Native browser dialogs for deletes
  ("Are you sure?", "Permanently delete N object(s)?") can't be styled, can't
  be themed, and look jarring against the dashboard.
- **No code splitting.** The single 48KB `public/app.js` and 38KB `index.html`
  shipped to every visitor, with the entire app on first paint — even though
  most of it isn't needed for the home page.
- **God component.** `client/src/App.jsx` owned 17 useState hooks, 6 parallel
  fetches on mount, and every section's filters and side effects.

---

## What this branch does

Drop-in replacement React client. Backend API is identical (`src/worker.js`
unchanged, `client/src/api.js` unchanged). Layout, routing, design system,
and primitives are new.

### Architecture

- **Routing** — `react-router-dom@7` with `BrowserRouter`. Routes:
  - `/`                    Overview (balances + stats + shortcuts)
  - `/files`               Files (StorageBrowser)
  - `/runs`                Runs history (with filters)
  - `/enhancements`        Prompt enhancements
  - `/loras`               Central + custom LoRA library
  - `/billing`             Per-provider balances + billing links
  - `/tools/headshots`     Headshot splitter
  - `/tools/mask`          Inpaint mask painter
  - `*`                    404 NotFound page

- **Per-route code splitting.** Each page is `React.lazy()`-loaded; the home
  page is the only thing in the main bundle. Live `vite build` shows:
  - `index.js`             280 KB (router, layout, primitives)
  - `DashboardPage.js`     12 KB
  - `FilesPage.js`         14 KB
  - `HeadshotsPage.js`     16 KB
  - Other pages            3-12 KB each

- **Persistent layout.** `AppShell` renders skip-link → `TopBar` → `[Sidebar |
  page]` → `BottomNav` (mobile only) → `Toaster`. Sidebar collapses to a
  bottom tab bar at `<1024px` so one tap always reaches the common paths.

- **Global state hoisted to a provider.** `AppContext` owns the things that
  two or more pages need: connection status, toasts, balances, links, central
  LoRA library, LoRA CRUD mutations. Per-page state (filters, draft forms)
  stays local.

### Design system

Tokens in `client/src/index.css`:

- CSS variables: `--bg`, `--surface-{1,2,3}`, `--border{-subtle,-strong}`,
  `--text-{1,2,3,4}`, `--accent`, `--accent-strong`, `--accent-soft`,
  semantic `--ok/--warn/--error/--info`.
- All primitives consume tokens via Tailwind safelist-compatible classes.
- Type floor: no body copy below 12px on any screen. Desktop `@media
  (min-width: 1024px)` raises html font-size to 17px.
- Reduced motion: `prefers-reduced-motion` disables transitions, animations,
  and smooth-scroll. Tested via existing class doc CSS.
- Dark scrollbar custom-styled.

### Primitives extracted (`client/src/primitives/`)

Each has a single, documented purpose and is small enough to scan:

- `Button.jsx` — `primary | secondary | ghost | danger | outline`,
  `sm | md | lg | icon`. 44px hit floor, focus ring, busy state.
- `Card.jsx` — surface tier system, `CardHeader` for consistent chrome.
- `Badge.jsx` — `live | warn | error | info | neutral`. Always pairs color
  with a glyph + label so meaning never travels by color alone.
- `Modal.jsx` — focus trap, ESC, body-scroll lock, focus return to opener.
- `EmptyState.jsx` — friendly zero-state with optional CTA.
- `Skeleton.jsx` — `text | title | avatar | card | tile` shapes.
- `Spinner.jsx` — single-purpose loading glyph.
- `Breadcrumbs.jsx` — accessible breadcrumb trail with `aria-current="page"`
  on the last crumb.
- `Pill.jsx` — toggleable filter chip with active state and 44px hit area.
- `Segmented.jsx` — radiogroup-based single-select mutator.
- `Field.jsx` — label + `Input` / `Textarea` / `Select` with helper text and
  error wiring via `aria-describedby`.
- `Toolbar.jsx` — filter/action bar with `ToolbarGroup`, `ToolbarDivider`,
  `ToolbarSpacer`.
- `PageHeader.jsx` — title, subtitle, badges, actions, optional breadcrumb.
- `Tooltip.jsx` — accessible tooltip replacing the old `<i title="…">` usage.

### Navigation & IA

- **Sidebar** (desktop, ≥1024px) groups Tools and Build, with `aria-current="page"`
  on the active link via `NavLink.className({isActive})`.
- **Bottom nav** (mobile, <1024px) shows the 5 primary destinations plus an
  overflow "More" details disclosure for the rest. No horizontal-scroll
  ribbons left.
- **Skip-to-content link** at `<body>` start as the first focusable element.
  Targets `<main id="main" tabIndex={-1}>`.
- **Top bar** is persistent: brand, app link pills (powered by `/api/links`),
  connection dot + label, overflow menu. Same on every page.
- **Active connections reflect status** with `Badge` (icon + label + color),
  not just a colored dot.

### Accessibility

- Skip-link `<a href="#main">` shown only on focus.
- All `<button>` go through `Button` (44px hit area, focus ring, busy state).
- Status uses `Badge` with color + icon + screen-reader-friendly label.
- Filter `<select>` options use plain English (e.g. "5 stars or better")
  instead of star-glyphs.
- Modal focuses the dialog root on mount, traps Tab inside, returns focus to
  the opener on close, locks body scroll while open, and closes on Escape.
- Tooltip announces `role="tooltip"` and uses `aria-describedby` instead of
  raw `title="…"`.
- Live region for toasts (`role="status" aria-live="polite"` by default).
- `prefers-reduced-motion` honored globally.
- Mobile `<details>` "More" disclosure preserves semantics and tab order.

### Routing + state utility features

- Hash navigation removed. `react-router-dom` URLs are now first-class.
- Refresh on any page keeps you on that page.
- Browser back/forward across features works as expected.
- Filter state lives in the page component — resets on nav in, persists
  while you're on the page.

### Untouched (intentionally)

The feature components stayed as-is to keep this PR scoped to layout + design
system:

- `client/src/components/StorageBrowser.jsx` — uses the new layout, but
  underneath still drives the same APIs.
- `client/src/components/MaskPainter.jsx`, `Headshots.jsx`,
  `R2ImagePicker.jsx`, `RunsTable.jsx`, `MediaViewer.jsx`,
  `CustomLoraLibrary.jsx`, `AddLoraUrl.jsx`, `EnhancementsList.jsx`,
  `Stars.jsx`, `StatCard.jsx`, `Tip.jsx`, `Section.jsx` — all unchanged.
- `client/src/api.js` — unchanged backend contract.
- `client/src/tiling.js`, `client/src/tip-format.js` — unchanged.
- `client/src/components/MediaViewer.css` — unchanged.
- `client/public/prompt-atlas.html` — unchanged.

These still work because I kept the legacy utility classes (.panel, .input,
.btn-primary-sm, .btn-secondary, .badge, .spinner, .panel-title,
.gradient-text, .micro-label) in `index.css` with the same selectors they had
before.

---

## How to test

```bash
# install
npm install --prefix client
npm install --prefix client react-router-dom

# type-checked build (clean)
npm run build --prefix client
# → ✓ built in 345ms, ~22 chunks gzipped (88 KB main + per-page 1-5 KB)

# preview locally (mimics Cloudflare asset serving for the SPA)
npx vite preview --port 4173 --strictPort --prefix client
# → http://localhost:4173/
```

Routes to spot-check:
- `/` — overview with stats and balances
- `/files`, `/runs`, `/enhancements`, `/loras`, `/billing`
- `/tools/headshots`, `/tools/mask`
- any unknown path → friendly 404 with "Back to overview" CTA

---

## Migration / cleanup notes

- `public/` is no longer referenced anywhere in the build, but it is kept in
  git history for now. Once this branch is merged and rolled out, deleting
  `public/` is a safe one-shot commit.
- `wrangler.toml`'s `[assets]` block serves `client/dist` and is unchanged in
  shape — only the comment was updated.
- `client/package.json` adds `react-router-dom@^7.18` as the only new
  dependency.
