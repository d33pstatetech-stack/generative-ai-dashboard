#!/usr/bin/env bash
# Nightly append-only backup: Cloudflare R2 genai-assets -> Box.
#
# Design (see BOX-BACKUP.md):
#   - `rclone copy` ONLY, never `sync`: deletions on live NEVER propagate.
#   - Two passes: files <= 200M straight to Box; files > 200M via the
#     chunker overlay (Box free caps single files at 250 MB).
#   - `rclone check` after each pass; differences fail the run loudly.
#   - Quota guard aborts before copying when Box is nearly full.
#
# Exit codes: 0 = verified clean, 1 = check differences, 2 = copy/setup error.
# Logs: ~/logs/box-backup/backup-YYYY-MM-DD.log (plus this script's stdout,
# which cron captures).
set -uo pipefail

SRC="r2gen:genai-assets"
DST_SMALL="boxraw:genai-assets-backup"
DST_BIG="boxbackup:"            # chunker overlay -> boxraw:genai-assets-backup
CUTOFF="200M"
LOG_DIR="${LOG_DIR:-$HOME/logs/box-backup}"
LOCK_FILE="${LOCK_FILE:-$HOME/logs/box-backup/backup.lock}"
WARN_BYTES=8000000000           # 8 GB of Box's 10 GB free
ABORT_BYTES=9500000000          # 9.5 GB: stop before writes start failing

mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/backup-$(date +%F).log"

log() { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }
fail() { log "ERROR: $*"; exit 2; }

# One run at a time (cron overlap guard).
exec 9>"$LOCK_FILE"
flock -n 9 || { echo "backup already running, exiting"; exit 0; }

command -v rclone >/dev/null || fail "rclone not installed (see BOX-BACKUP.md)"
command -v python3 >/dev/null || fail "python3 not found"
rclone listremotes 2>/dev/null | grep -qx 'r2gen:' || fail "r2gen remote missing"
rclone listremotes 2>/dev/null | grep -qx 'boxraw:' || fail "boxraw remote missing"
grep -q CHANGEME ~/.config/rclone/rclone.conf 2>/dev/null && fail "rclone.conf still has CHANGEME placeholders"
[ -f ~/.config/rclone/rclone.conf ] && [ "$(stat -c %a ~/.config/rclone/rclone.conf)" != "600" ] \
  && log "WARN: rclone.conf is not chmod 600 - fix with: chmod 600 ~/.config/rclone/rclone.conf"

log "=== backup start (cutoff $CUTOFF) ==="

# --- quota guard -----------------------------------------------------------
USED="$(rclone about boxraw: --json 2>>"$LOG" | python3 -c \
  'import json,sys; d=json.load(sys.stdin); print(d.get("used") or d.get("bytesUsed") or 0)' 2>/dev/null || echo "")"
if [ -n "$USED" ] && [ "$USED" -gt 0 ] 2>/dev/null; then
  log "Box used: $USED bytes"
  [ "$USED" -ge "$ABORT_BYTES" ] && fail "Box nearly full ($USED bytes) - empty Trash or grow storage, aborting"
  [ "$USED" -ge "$WARN_BYTES" ] && log "WARN: Box over 8 GB - plan the next step (B2 / second R2)"
else
  log "WARN: could not read Box quota, continuing without guard"
fi

RCLONE_FLAGS=(--transfers 4 --checkers 8 --tpslimit 8
  --retries 5 --retries-sleep 10s
  --stats 60s --stats-log-level NOTICE --log-file "$LOG")

# --- pass 1: normal files, direct to Box ------------------------------------
log "--- pass 1: copy <= $CUTOFF"
rclone copy "$SRC" "$DST_SMALL" --max-size "$CUTOFF" "${RCLONE_FLAGS[@]}" >>"$LOG" 2>&1
RC=$?
[ $RC -ne 0 ] && fail "pass 1 copy exited $RC (see $LOG)"

# --- pass 2: big files via chunker (split under Box's 250 MB cap) ----------
log "--- pass 2: copy > $CUTOFF via chunker"
rclone copy --min-size "$CUTOFF" "$SRC" "$DST_BIG" "${RCLONE_FLAGS[@]}" >>"$LOG" 2>&1
RC=$?
[ $RC -ne 0 ] && fail "pass 2 copy exited $RC (see $LOG)"

# --- verify -----------------------------------------------------------------
log "--- verify pass 1"
rclone check "$SRC" "$DST_SMALL" --max-size "$CUTOFF" --one-way >>"$LOG" 2>&1
CHECK1=$?
log "--- verify pass 2"
rclone check --min-size "$CUTOFF" "$SRC" "$DST_BIG" --one-way >>"$LOG" 2>&1
CHECK2=$?

if [ $CHECK1 -eq 0 ] && [ $CHECK2 -eq 0 ]; then
  log "=== backup verified clean ==="
  exit 0
else
  log "ERROR: verification differences (pass1=$CHECK1 pass2=$CHECK2) - see $LOG"
  exit 1
fi
