# R2 `genai-assets` backup — Oracle VPS (live setup, 2026-12-05)

The working backup job. Box was tried first but did not work for this account
(OAuth authorization failed); the Oracle VPS has **34 GB free**, and R2 holds
**~1.88 GB / 2,440 objects**, so the local disk is the current destination.

## What is installed on `rocky@150.136.153.233`

- **rclone v1.76.0** (`curl https://rclone.org/install.sh | sudo bash`, after
  `sudo dnf install -y unzip` — the install script needs an unzip tool).
- `~/.config/rclone/rclone.conf` (chmod 600) with one remote:
  - `[r2gen]` — `type=s3`, `provider=Cloudflare`, `region=auto`,
    `endpoint=https://3e37b0a010de20bc7fc5b6c9d0dcb285.r2.cloudflarestorage.com`,
    `no_check_bucket=true`. Credentials: an **Object Read only** account API
    token scoped to bucket `genai-assets`. Never committed — stored only on VPS.
- `~/r2-backup.sh` (chmod +x) — append-only `rclone copy`, never `sync`:
  - `flock` lockfile to avoid overlap; preflight (rclone/remote present);
  - free-space guard aborting below 5 GB;
  - dated log at `~/logs/r2-backup/backup-YYYY-MM-DD.log`;
  - copy `r2gen:genai-assets` → `/home/rocky/backups/genai-assets`
    (`--transfers 4 --checkers 8 --tpslimit 8 --retries 5`, 764 MB VPS-friendly);
  - `rclone check --one-way` after copy; exit 0 clean / 1 differences / 2 error.
- Cron: `0 3 * * * /home/rocky/r2-backup.sh >>/home/rocky/logs/r2-backup/cron.log 2>&1`

## Off-site second destination — Backblaze B2 (script+cron installed, key needed)

- `~/b2-backup.sh` (chmod +x) — same append-only pattern, source `r2gen:genai-assets`
  → `b2:cloudflare-genai/genai-assets-backup`, `flock`, logs
  `~/logs/b2-backup/backup-YYYY-MM-DD.log`, `rclone check --one-way`, exit 0/1/2.
  Cron: `30 3 * * * ... >>~/logs/b2-backup/cron.log`.
- `[b2]` remote is configured in `~/.config/rclone/rclone.conf` (chmod 600,
  never committed) using the existing B2 app key scoped to the
  `cloudflare-genai` bucket (found via `rclone lsd b2:`). The key ID is stored
  only on the VPS; rotate in Backblaze if ever exposed.
- First run (2026-12-05): 2,440 / 2,440 files, 0 differences, verified clean
  (`rclone check` couldn't compare hashes — R2 ETags aren't MD5 — but sizes and
  modification times matched for all 2,440; `rclone size` confirms
  2,018,861,270 bytes on B2). B2 free tier: 10 GB storage; our backup is
  1.88 GB. R2 egress is free; B2 egress to internet is free up to 3× stored
  bytes/month. Keep the VPS-local copy too — two independent copies.

## Verify / operate

```bash
ssh rocky@150.136.153.233
rclone listremotes                        # r2gen:
rclone size r2gen:genai-assets --json     # count/bytes at source
rclone size /home/rocky/backups/genai-assets --json
tail -20 ~/logs/r2-backup/backup-$(date +%F).log
~/r2-backup.sh                            # manual run
```

## Restore

```bash
# single object back to R2 (needs a separate write-capable rclone remote)
rclone copy /home/rocky/backups/genai-assets/wavespeed/20261129/xxx.jpg r2write:genai-assets/wavespeed/20261129/
# whole prefix back
rclone copy /home/rocky/backups/genai-assets r2write:genai-assets
```

## Limits / next steps

- Protects against R2-side deletes (dashboard Files view, API, token) — the
  failure mode that caused missing media. **Does not** protect against VPS
  disk failure/compromise. For off-site, add Backblaze B2 (10 GB free,
  S3-compatible, no per-file cap) as a second `rclone copy` destination later.
- Monitor `df -h /home` and `du -sh ~/backups/genai-assets`; the script aborts
  under 5 GB free. At current growth there is years of headroom.
- The R2 token is read-only; the job physically cannot mutate live data.
- The old `BOX-BACKUP.md` / `rclone.conf.example` remain as a reference for a
  Box or B2 migration, but are **not the live setup**.
