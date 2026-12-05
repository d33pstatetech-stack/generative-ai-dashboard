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

Public HTTPS (live): a Cloudflare **quick tunnel** (`backup-browser-quicktunnel`
systemd service) fronts `127.0.0.1:8088`. Get the current URL with:
```bash
journalctl -u backup-browser-quicktunnel --no-pager -n 100 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
```
The quick-tunnel URL is **ephemeral** — it changes whenever that service
restarts. A stable Access-protected URL needs a real delegated domain: a named
tunnel (`oracle-vps-backup-browser`) and DNS CNAME for
`backup-browser.thecommitteetoreinvadeafghanistan.org` were created, but that
zone is not delegated in public DNS (NXDOMAIN), so it cannot be used yet.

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
