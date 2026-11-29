# What's new in `ui/overhaul` since the last commit

This commit adds the topbar dropdown for production navigation, replaces the
"horrible" file browser with a media-first explorer, and ships a dev-only
mock backend so the frontend can be exercised offline.

---

## Topbar dropdown (production nav)

Replaced the previous 4-item "More" overflow with a proper click-to-open
dropdown (`client/src/primitives/Dropdown.jsx`) that lists every route:

- **Workspace** — Overview, Files, Runs, Enhancements, LoRAs, Billing
- **Tools** — Headshots, Mask painter
- **Help** — Prompt Atlas

Accessibility:
- Outside-click dismisses
- Escape closes (focus returns to trigger)
- ArrowDown / ArrowUp walk the menu items via roving tabindex
- `aria-haspopup="menu"`, `aria-expanded` toggle correctly
- Each section has a `<h2>`-style heading rendered as a `.micro-label`

Visual: emerald dot + emerald text on the active route, matching the sidebar
language so users see the same accent everywhere.

---

## Why the file browser felt horrible — and what changed

Recapping the issues from the earlier code review:

| Symptom | Fix |
|---|---|
| Tiles had overlapping controls | Checkboxes only appear while the toolbar "Select" toggle is on; default click is "open" |
| No way to edit text | New `TextEditor.jsx` modal with Preview/Edit tabs, ⌘/Ctrl+S save, Escape cancels |
| Toolbar was a wall of dropdowns | Two clean rows: actions (Select, Flatten, search, filter) + path/segmented/sort/upload |
| Image / video / text each had a different opening path | `dispatchOpen` switches cleanly: image/video → `MediaViewer`, text → `TextEditor`, other → download |
| Three view modes were hidden behind tiny icons | Promoted to `Segmented` control with labels: Gallery · List · Tree |
| Folder tree wasn't an option | Tree mode puts a folder sidebar on the left; click to navigate |
| Markdown had no preview | `marked` + `DOMPurify` produce a hand-tuned `.md-content` styling for headings, lists, code, tables |
| Sort options were hidden behind a popup | Sort key + direction live on the toolbar as a `Select` + icon toggle |
| Bulk delete UX was unclear | Toolbar flips to "Select / Select all / Delete (N) / Cancel" while a selection is active |

The new components:

- `client/src/components/storage/FileTile.jsx` — single responsive tile, square aspect, play badge for videos, sort + filter + search all client-side
- `client/src/components/storage/FileList.jsx` — table view, sortable headers, mobile stacked list fallback
- `client/src/components/storage/FolderTree.jsx` — self-loading folder tree, recursive expand
- `client/src/components/storage/TextEditor.jsx` — modal with Preview/Edit tabs, save via `POST /api/storage/upload` (overwrite), ⌘/Ctrl+S, dirty indicator, dirty-discard guard
- `client/src/components/storage/LazyVideo.jsx` — IntersectionObserver-driven `<video>` mount, was already there but upgraded for reuse
- `client/src/components/storage/fileKinds.js` — single source of truth for image / video / audio / text / other classification and extension labels

`MediaViewer.jsx` now gracefully degrades: when the `<video>` element errors
out (e.g. an SVG mock with a `.mp4` extension), it flips to the `<img>`
renderer and shows an inline "Video unavailable · showing still" pill.

## Dev backend simulator (`client/src/dev/mockBackend.js`)

This is a Vite plugin registered with `apply: 'serve'` — so it runs only in
`vite dev` and never ships to production. It:

1. Intercepts every `/api/*` request before Vite serves anything else.
2. Holds an in-memory object store seeded with:
   - 5 RGB-gradient SVG images: `images/aurora-{1,2,3}.svg`, `images/portrait-{1,2}.svg`, `images/products/skincare-{1,2}.svg`
   - 3 animated SVG "video" stand-ins: `videos/orbit-{1,2,3}.svg`
   - 4 markdown documents: `README.md`, `docs/prompt-notes.md`, `docs/studio-todo.txt`, `docs/cheatsheet.csv`
   - 2 JSON / YAML configs: `config/pipeline.json`, `config/dashboard.yaml`
   - Plus internal: 6 sample runs, 2 enhancements, 3 LoRAs (aznten / misc / nsfw), live balances, stats rollups
3. Mocks every endpoint the existing `api.js` already calls:
   - `/api/health`, `/api/links`
   - `/api/balance`, `/api/balance/:provider`, `PUT /api/balance/:provider`
   - `/api/storage/list` (recursive + delimiter variants)
   - `/api/storage/upload` (POST with `?key=` overwrites — matches R2 PUT semantics)
   - `/api/storage/download` (returns the bytes with the original content type)
   - `/api/storage/object` DELETE
   - `/api/storage/usage`
   - `/api/history/stats`, `/api/history/runs`, `/api/history/rate`, `/api/history/runs/:id` DELETE
   - `/api/history/enhancements`
   - `/api/loras/custom` (GET/POST — and `PATCH` renames via the same handler family), `/api/loras/library`, `/api/lora/resolve` (POST)
4. Surfaces the live store in dev-tools at `window.__seededStore` for quick poking.

The plugin converts Connect-style Node requests (`IncomingMessage`) into a
`Request` so handler code can stay terse (`await req.json()`,
`req.headers.get('…')`, etc.).

## How to run

```bash
# 1. From the repo root
cd client

# 2. Install (already done if you've been following along):
#    npm install
#    npm install react-router-dom marked dompurify

# 3. Dev server with the mock backend baked in
npm run dev
# → http://127.0.0.1:5173/

# 4. (optional) Production build (mock is excluded)
npm run build
npm run preview
```

End-to-end verified against the running dev server:

```
/api/health                                  200 70b
/api/links                                   200 1091b
/api/balance                                 200 360b
/api/storage/usage                           200 95b
/api/storage/list?prefix=                    200 1405b
/api/storage/list?prefix=&recursive=1        200 1405b
/api/storage/list?prefix=images              200 624b
/api/history/stats                           200 476b
/api/history/runs                            200 1977b
/api/history/enhancements                    937b
/api/loras/library                           200 1414b
POST /api/storage/upload?key=…               200 { ok, key, size }
DELETE /api/storage/object?key=…             200 { ok, key }
```

Counts by prefix at seed time: root 16 objects in 4 folders · images 7 ·
videos 3 · docs 3 · config 2.

## Demo data quirks worth knowing

- **Videos in the seed are animated SVGs, not real MP4 bytes.** The browser
  `<video>` element fails to decode them on fullscreen-open, which is why
  `MediaViewer` now auto-falls back to `<img>` rendering with a "Video
  unavailable · showing still" pill. Drop a real `.mp4` into the bucket
  via the upload button and the player works normally — the same UI code
  path is hit either way.
- **Uploads persist for the session.** They're stored in memory; restarting
  the dev server wipes them.
- **Window.__seededStore** lets you check / reorder / mutate objects from
  dev-tools if you want to script a quick demo.

## Files added / changed

```
client/src/primitives/Dropdown.jsx                       new — topbar dropdown primitive
client/src/components/storage/FileTile.jsx               new — gallery tile
client/src/components/storage/FileList.jsx               new — table view
client/src/components/storage/FolderTree.jsx             new — folder sidebar (Tree mode)
client/src/components/storage/TextEditor.jsx             new — preview/edit modal
client/src/components/storage/LazyVideo.jsx              new — extracted from StorageBrowser
client/src/components/storage/fileKinds.js               new — extension classifier + labels
client/src/components/StorageBrowser.jsx                 rewritten — composes the above
client/src/components/MediaViewer.jsx                    graceful onError → <img> fallback
client/src/layout/TopBar.jsx                             new full-route dropdown
client/src/dev/mockBackend.js                            new — Vite plugin dev-only mock
client/vite.config.js                                    registers the mock plugin in dev
client/src/index.css                                     + .md-content markdown styling
client/package.json                                      + marked, dompurify, react-router-dom
```
