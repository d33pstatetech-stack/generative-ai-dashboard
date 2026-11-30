# Box backup for `genai-assets` (R2 -> Box, nightly, append-only)

Off-site copy of the Cloudflare R2 bucket that holds every generated image and
video. R2 has **no versioning** and no automatic backup: a delete via the
dashboard Files view (or any API/token delete) removes the object while the D1
`runs` row keeps pointing at it. This job is the second copy.

Measured 2026-11-30: **2,440 objects / 1.88 GB**, largest file **234.6 MB**.
Box free ("Individual"): **10 GB storage, 250 MB max single file, 1 version**.
Our keys are timestamp-unique (`provider/YYYYMMDD/…`), so nothing is ever
overwritten — `copy` (not `sync`) plus unique keys = append-only in practice.

## Design (why it is safe)

- `rclone copy` only, **never `sync`**: deletions on live can never propagate.
- Two passes: files `<= 200M` go straight to
  `boxraw:genai-assets-backup`; files `> 200M` go through the `boxbackup`
  chunker overlay (200 MB chunks, reassembled on download) to stay under
  Box's 250 MB per-file cap.
- `rclone check` after each pass; differences fail loudly (exit 1).
- Quota guard aborts before copying past 9.5 GB, warns past 8 GB.
- Source token is **read-only** on `genai-assets`; the job cannot harm live.

## One-time setup

Run on the VPS (`rocky@150.136.153.233`) unless marked DESKTOP.

```bash
# 1. rclone on the VPS (once)
curl https://rclone.org/install.sh | sudo bash
rclone version   # want v1.60+

# 2. R2 read-only API token (Cloudflare dashboard -> R2 -> API tokens):
#    Permissions: Object Read, scope: this account + bucket genai-assets.
#    Save the Access Key ID + Secret Access Key. Account ID is in R2 overview
#    (ours: 3e37b0a010de20bc7fc5b6c9d0dcb285).

# 3. DESKTOP (needs your browser): authorize Box, print the token JSON
rclone authorize box
#    Log in to Box when the browser opens, approve, copy the token blob.

# 4. DESKTOP: build the config (or copy rclone.conf.example and edit)
rclone config            # answer N to "use web browser" on headless; for the
                         # desktop run answer Y and let it open the browser.
#    [r2gen]     type s3, provider Cloudflare, region auto,
#                endpoint https://<ACCOUNT_ID>.r2.cloudflarestorage.com,
#                your R2 keys, no_check_bucket = true
#    [boxraw]    type box, paste the authorize token when asked
#    [boxbackup] type chunker, remote = boxraw:genai-assets-backup,
#                chunk_size = 200M, hash_type = md5

# 5. ship the config to the VPS (from this repo)
scp scripts/vps/r2-to-box-backup.sh rocky@150.136.153.233:~/
#    copy your desktop rclone.conf to the VPS as ~/.config/rclone/rclone.conf
scp ~/.config/rclone/rclone.conf rocky@150.136.153.233:.config/rclone/rclone.conf
ssh rocky@150.136.153.233
chmod 600 ~/.config/rclone/rclone.conf ~/r2-to-box-backup.sh
rclone mkdir boxraw:genai-assets-backup
rclone about boxraw:        # shows the 10 GB quota

# 6. FIRST RUN by hand in tmux/screen (2440 small files on Box's API is slow;
#    expect a long one-time run; nightly incrementals are seconds-minutes)
./r2-to-box-backup.sh
```

Cron (nightly 3am VPS time):

```
0 3 * * * ~/r2-to-box-backup.sh >>~/logs/box-backup/cron.log 2>&1
```

Exit codes: `0` verified clean, `1` check differences, `2` copy/setup error.
Logs: `~/logs/box-backup/backup-YYYY-MM-DD.log`.

## Restore

Small files live as plain files under `genai-assets-backup/` — browse or
download them in the Box web UI directly.

```bash
# one file (plain)
rclone copy boxraw:genai-assets-backup/wavespeed/20261129/xxx.jpg ./restore/
# a big file (>200M, chunked) - MUST go through the chunker remote to reassemble
rclone copy boxbackup:<name-without-chunks> ./restore/
# whole prefix back to R2 (needs a WRITE token - use a separate one-off remote)
rclone copy boxraw:genai-assets-backup r2write:genai-assets
```

## Monitoring

- Check `~/logs/box-backup/` weekly; any non-zero exit needs a look.
- `rclone about boxraw:` — plan the next step (B2 / second R2) past 8 GB.
- Empty the Box **Trash** if a quota error ever appears (trash counts
  against the 10 GB; this job never deletes, so trash should stay empty).

## Troubleshooting

- `Invalid refresh token`: the Box token was unused 60+ days or the config
  was copied to two machines. Re-run `rclone authorize box` on the desktop,
  replace the `token` line, `chmod 600`, run once by hand.
- `file size exceeds limit` (250 MB): file must travel via `boxbackup:`
  (chunker). If a >200M file failed in pass 1's shape, it belongs in pass 2 —
  check the `--min-size/--max-size` flags were not edited.
- Slow / throttled: lower `--tpslimit` (e.g. 4) and `--transfers` (e.g. 2);
  Box is slow with small files — the first sync is the painful one.
- `Quota Exceeded`: empty Box Trash first, then decide (B2 / second R2).
