#!/usr/bin/env python3
"""Backup browser: read-only web file browser + media player for the R2 backup.

Serves /home/rocky/backups/genai-assets (or BACKUP_ROOT) on localhost. No writes
to the backup tree. Thumbnails are cached in ~/.cache/backup-browser/thumbs.
Uses only stdlib + Pillow + imageio-ffmpeg (for video frames).
"""
import base64
import hashlib
import hmac
import json
import mimetypes
import os
import re
import subprocess
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import unquote, urlparse, parse_qs

ROOT = Path(os.environ.get("BACKUP_ROOT", "/home/rocky/backups/genai-assets")).resolve()
THUMBS = Path(os.environ.get("THUMB_DIR", str(Path.home() / ".cache/backup-browser/thumbs"))).resolve()
WEB = Path(__file__).resolve().parent / "web"
THUMBS.mkdir(parents=True, exist_ok=True)
VIDEO_EXT = {".mp4", ".webm", ".mov", ".m4v"}
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}
TEXT_EXT = {".txt", ".json", ".log", ".md", ".csv"}
DATE_RE = re.compile(r"(20\d{6})")
SOURCES = {
    "muapi": "MuAPI", "wavespeed": "WaveSpeed", "replicate": "Replicate",
    "replicate-imports": "Replicate imports", "runpod-imports": "Runpod imports",
    "modal-imports": "Modal imports", "frames": "Frames", "headshots": "Headshots",
    "uploads": "Uploads",
}
try:
    from PIL import Image
except ImportError:
    Image = None
try:
    import imageio_ffmpeg
    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
except Exception:
    FFMPEG = None


def classify(path):
    ext = path.suffix.lower()
    if ext in VIDEO_EXT:
        return "video"
    if ext in IMAGE_EXT:
        return "image"
    if ext in TEXT_EXT:
        return "text"
    return "other"


def file_record(path):
    st = path.stat()
    rel = path.relative_to(ROOT).as_posix()
    top = rel.split("/", 1)[0]
    m = DATE_RE.search(rel)
    date = ""
    if m:
        try:
            date = datetime.strptime(m.group(1), "%Y%m%d").date().isoformat()
        except ValueError:
            pass
    if not date:
        date = datetime.fromtimestamp(st.st_mtime, timezone.utc).date().isoformat()
    return {
        "id": hashlib.sha1(rel.encode()).hexdigest(),
        "path": rel, "name": path.name, "folder": str(Path(rel).parent),
        "source": SOURCES.get(top, top), "sourceKey": top,
        "type": classify(path), "size": st.st_size, "date": date,
        "mtime": st.st_mtime,
    }


def scan():
    rows = []
    for p in ROOT.rglob("*"):
        if p.is_file():
            try:
                rows.append(file_record(p))
            except OSError:
                pass
    return rows


def thumb_for(row):
    """Return a JPEG thumbnail Path for a row; generate once if missing."""
    out = THUMBS / (row["id"] + ".jpg")
    if out.exists() and out.stat().st_size > 0:
        return out
    src = ROOT / row["path"]
    if not src.is_file() or Image is None:
        return None
    # ffmpeg's image2 muxer needs a .jpg extension (a bare .tmp writes nothing),
    # so use a .jpg staging name for every path and rename on success.
    tmp = out.with_name(out.stem + ".gen.jpg")
    try:
        if row["type"] == "video" and FFMPEG:
            proc = subprocess.run([
                FFMPEG, "-hide_banner", "-loglevel", "error", "-ss", "1",
                "-i", str(src), "-frames:v", "1", "-vf", "scale=480:-2",
                "-update", "1", "-y", str(tmp),
            ], timeout=45, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if not (tmp.exists() and tmp.stat().st_size > 0):  # very short video: try frame 0
                subprocess.run([
                    FFMPEG, "-hide_banner", "-loglevel", "error", "-i", str(src),
                    "-frames:v", "1", "-vf", "scale=480:-2",
                    "-update", "1", "-y", str(tmp),
                ], timeout=45, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            with Image.open(src) as im:
                im.thumbnail((480, 480))
                if im.mode not in ("RGB", "L"):
                    im = im.convert("RGB")
                im.save(tmp, "JPEG", quality=78)
        if tmp.exists() and tmp.stat().st_size > 0:
            tmp.replace(out)
            return out
    except Exception:
        pass
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass
    return None


class Handler(SimpleHTTPRequestHandler):
    server_version = "BackupBrowser/1.0"
    rows = None

    @property
    def rows_cached(self):
        if type(self).rows is None:
            type(self).rows = scan()
        return type(self).rows

    def log_message(self, fmt, *args):
        pass  # quiet; logs are in systemd

    def _json(self, obj, code=200):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _resolve(self, key):
        """Map a thumb id or path to a safe file inside ROOT."""
        row = next((r for r in self.rows_cached if r["id"] == key), None)
        if row:
            p = (ROOT / row["path"]).resolve()
            if ROOT in p.parents:
                return p, row
        return None, None

    def _authorized(self):
        user = os.environ.get("BROWSER_USER", "")
        password = os.environ.get("BROWSER_PASS", "")
        if not user or not password:
            return True  # no auth configured (e.g. loopback-only testing)
        header = self.headers.get("Authorization", "")
        if not header.startswith("Basic "):
            return False
        try:
            given = base64.b64decode(header[6:]).decode()
        except Exception:
            return False
        return hmac.compare_digest(given, f"{user}:{password}")

    def _auth_challenge(self):
        self.send_response(401)
        self.send_header("WWW-Authenticate", 'Basic realm="Backup Browser", charset="UTF-8"')
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if not self._authorized():
            self._auth_challenge()
            return
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/api/files":
            self._json(self.rows_cached)
            return
        if u.path == "/api/thumb":
            key = (q.get("id") or [""])[0]
            p, row = self._resolve(key)
            if not p:
                self.send_error(404)
                return
            thumb = thumb_for(row)
            if not thumb:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(thumb.stat().st_size))
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            self.wfile.write(thumb.read_bytes())
            return
        if u.path == "/api/media":
            key = (q.get("id") or [""])[0]
            p, row = self._resolve(key)
            if not p:
                self.send_error(404)
                return
            self._serve_range(p, row["type"])
            return
        if u.path == "/":
            self.path = "/web/index.html"
        elif not u.path.startswith("/web/"):
            self.send_error(404)
            return
        # static assets are served from WEB via directory override below
        super().do_GET()

    def _serve_range(self, path, kind):
        size = path.stat().st_size
        ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        rng = self.headers.get("Range")
        start, end = 0, size - 1
        status = 200
        if rng and rng.startswith("bytes="):
            parts = rng[6:].split("-")
            try:
                if parts[0]:
                    start = int(parts[0])
                if parts[1]:
                    end = min(int(parts[1]), size - 1)
                status = 206
            except ValueError:
                start, end, status = 0, size - 1, 200
        length = max(0, end - start + 1)
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(length))
        self.send_header("Accept-Ranges", "bytes")
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            with path.open("rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def translate_path(self, path):
        if path.startswith("/web/"):
            rel = path[len("/web/"):]
            return str((WEB / rel).resolve())
        return super().translate_path(path)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8088"))
    print(f"Serving {ROOT} on 127.0.0.1:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
