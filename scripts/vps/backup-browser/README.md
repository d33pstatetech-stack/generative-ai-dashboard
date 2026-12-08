# R2 Backup Browser (self-hosted, open source, built here)

A small read-only web file browser + media player for the R2 backup at
`~/backups/genai-assets`. No third-party service, no upload/delete — it only
reads the backup tree. Source is this directory (`server.py` + `web/`), Apache
2.0 or MIT — pick your license; it is your code.

## Features
- Browse/filter by **source app** (MuAPI, WaveSpeed, Replicate, Modal/Runpod
  imports, frames, headshots, uploads), **type** (image/video/text/other),
  **age** (Today/7/30 days/This year/Older), **folder**, and free-text search.
- Sort by date (new/old), name, size, or source. Grid with lazy-loaded
  thumbnails (JPEGs generated once and cached; video thumbnails from ffmpeg).
- Native `<dialog>` viewer: images zoom (wheel/buttons, drag to pan) and
  videos play with native controls + playback-speed select.
- Playlist: "▶ Play videos" adds all filtered videos; "＋ Add current to
  playlist" adds one; shuffle, loop playlist, play-next toggle, click to jump.
  `Next`/`Previous` move through the filtered grid.

## Stack
Python stdlib `http.server` + Pillow + imageio-ffmpeg. No npm/build step.
Node/browser code is vanilla ES modules + CSS (no frameworks).

## Install on Oracle VPS (already done)
```bash
# deps (user site)
python3 -m pip install --user pillow imageio-ffmpeg
# files: ~/backup-browser/server.py, web/, and the service unit
sudo cp backup-browser.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now backup-browser
systemctl status backup-browser
```
Server binds `127.0.0.1:8088` only. **HTTP Basic Auth is enabled** on the VPS
(BROWSER_USER / BROWSER_PASS in the systemd unit). Do not expose port 8088
directly to the internet without auth.

Access from your machine over SSH:
```bash
ssh -L 8088:127.0.0.1:8088 rocky@150.136.153.233
# then open http://localhost:8088 and sign in with the Basic Auth credentials
```

## Stable public URL (live)

**https://backup-browser.d33pstatetech.workers.dev** — Cloudflare Access
(login with your `D33pStateTech@gmail.com` / `d33pstatetech@gmail.com` account;
the URL alone is not enough).

Architecture (no inbound firewall ports on Oracle needed):
```
you -> CF Access -> Worker backup-browser -> trycloudflare.com quick tunnel
        -> cloudflared on VPS -> 127.0.0.1:8088 (Python + Basic Auth)
```
- `worker/` — the front-door proxy. Adds the Basic Auth header to the upstream
  request and streams responses (incl. HTTP Range for video). Secrets
  `AUTH_USER`, `AUTH_PASS`, `SET_TOKEN` are Worker secrets (never in repo).
- `worker-setter/` — internal endpoint that writes the current upstream URL to
  the shared KV namespace `backup-browser-upstream`. Protected by `SET_TOKEN`.
- `backup-browser-quicktunnel.service` on the VPS starts a quick tunnel and
  tees its log so the URL is always discoverable. `~/backup-browser/
  update-upstream.sh` (cron every 2 min) reads the current URL and POSTs it to
  the setter Worker. So the quick-tunnel URL can change without changing the
  public URL. The setter only writes to KV when the URL actually changed, so
  the heartbeat costs ~zero KV writes — do NOT "fix" usage by slowing the
  cron to daily/weekly, or the public URL will stay stale for days after a
  tunnel restart. (Dec 2026: unconditional PUTs burned 720 of the 1,000/day
  free-tier KV writes and triggered the 50% usage alert.)
- The expired-domain resources (DNS CNAME + Access app) and the old named
  tunnel service were removed; DuckDNS/`gen-ai.*` was not used because Oracle
  ports 80/443 are closed and Cloudflare rejected a partial/CNAME zone for a
  duckdns.org hostname.

Verify after changes:
```bash
curl -s -o /dev/null -w '%{http_code}\n' https://backup-browser.d33pstatetech.workers.dev/   # 302 to Access = OK
# on VPS: tail -3 ~/logs/backup-browser-upstream.log  -> http=200
```

## Endpoints
- `GET /api/files` — JSON list of all files (id, path, folder, source, type,
  date, size, mtime).
- `GET /api/thumb?id=<id>` — cached JPEG thumbnail (generated on demand).
- `GET /api/media?id=<id>` — file bytes with HTTP Range support (video seek).
- `GET /` — single-page app.

## Maintenance
- Thumbnail cache: `~/.cache/backup-browser/thumbs` (safe to delete).
- Source-of-truth files are the rclone backup; the browser never writes to it.
- Re-scan happens on each server start; restart after a backup adds files:
  `sudo systemctl restart backup-browser`.
