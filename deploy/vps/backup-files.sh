# What a backup folder holds, and how to tell a good one. Sourced by env.sh, so every script has it.
# shellcheck shell=bash
#
#   $BACKUP_DIR/<env>/<UTC timestamp>/   a finished backup. While one is being made, or if it failed,
#                                        the name ends in .partial and nothing counts or restores it.
#     control.archive.gz    mongodump of the database
#     storage/              copy of the uploads bucket
#     config.tar.gz.enc     the settings and secrets, encrypted with the backup passphrase
#     manifest.env          what it is: environment, commit, whether uploads and settings are in it
#     SHA256SUMS            checksums of all of the above
# Backups from before 2026-12-30 have only the first two.

PASSPHRASE_FILE="$CONFIG_DIR/backup-passphrase"

sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }

# write_checksums <folder>
write_checksums() {
  ( cd "$1" && find . -type f ! -name SHA256SUMS -print0 | while IFS= read -r -d '' f; do sha256 "$f"; done > SHA256SUMS )
}

# manifest_value <folder> <KEY>
manifest_value() { grep -E "^$2=" "$1/manifest.env" 2>/dev/null | tail -1 | cut -d= -f2- || true; }

# archive_readable <folder>: the database archive is there and unpacks to its end.
archive_readable() { [ -s "$1/control.archive.gz" ] && gzip -t "$1/control.archive.gz" 2>/dev/null; }

# verify_backup <folder>: complete, undamaged and of this environment, or say why not and return 1.
verify_backup() {
  local folder="$1" from name database
  name="$(basename "$folder")"
  database="wisestack_$ENVIRONMENT"
  case "$name" in *.partial) echo "[backup] $name didn't finish: it can't be restored. Choose another." >&2; return 1 ;; esac
  [ -d "$folder" ] || { echo "[backup] No folder $folder. If it is only off-site: deploy/ops offsite $ENVIRONMENT fetch $name" >&2; return 1; }
  [ -f "$folder/control.archive.gz" ] || { echo "[backup] No control.archive.gz in $folder." >&2; return 1; }
  archive_readable "$folder" || { echo "[backup] $folder/control.archive.gz is damaged or cut short." >&2; return 1; }
  if [ -f "$folder/SHA256SUMS" ]; then
    ( cd "$folder" && sha256 -c SHA256SUMS >/dev/null 2>&1 ) || {
      echo "[backup] Files in $folder are missing or changed since the backup was made:" >&2
      ( cd "$folder" && sha256 -c SHA256SUMS 2>/dev/null | grep -v ': OK$' | head -5 ) >&2 || true
      return 1
    }
  elif [ -f "$folder/manifest.env" ]; then
    echo "[backup] $folder has lost its SHA256SUMS file." >&2; return 1
  else
    echo "[backup] $name has no checksums (made before 2026-12-30): checked that the archive unpacks."
  fi
  from="$(manifest_value "$folder" ENVIRONMENT)"
  if [ -n "$from" ] && [ "$from" != "$ENVIRONMENT" ]; then
    echo "[backup] $folder is a backup of $from, not $ENVIRONMENT." >&2; return 1
  fi
  # The archive starts with the names of the databases in it. Restoring another one's would create that
  # database beside this one and change nothing here.
  # (A subshell without pipefail: head stops gzip early, which isn't a failure.)
  if [ "$(set +o pipefail; gzip -dc "$folder/control.archive.gz" 2>/dev/null | head -c 1000000 | LC_ALL=C grep -acF "$database")" = 0 ]; then
    echo "[backup] $folder/control.archive.gz doesn't hold the database $database." >&2; return 1
  fi
}

# finished_backups: names of the finished local backups, newest first. A folder from before checksums
# counts only if its archive unpacks: failed backups used to keep a normal name.
finished_backups() {
  local dir name
  for dir in "$BACKUP_DIR/$ENVIRONMENT"/*/; do
    dir="${dir%/}"; name="$(basename "$dir")"
    [[ "$name" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || continue
    if [ -f "$dir/SHA256SUMS" ] || archive_readable "$dir"; then printf '%s\n' "$name"; fi
  done | sort -r
}

# encrypt_config <file>: the settings files, and setup.sh's own, into one encrypted archive.
encrypt_config() {
  local f files=() setup=()
  for f in "$CONFIG_DIR"/*.env; do files+=("$(basename "$f")"); done
  if [ -n "${SETUP_CONF:-}" ] && [ -f "$SETUP_CONF" ]; then
    setup=(-C "$(dirname "$SETUP_CONF")" "$(basename "$SETUP_CONF")")
    if [ -f "$SETUP_CONF.app.env" ]; then setup+=("$(basename "$SETUP_CONF").app.env"); fi
  fi
  tar -cz -C "$CONFIG_DIR" "${files[@]}" ${setup[@]+"${setup[@]}"} |
    openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$PASSPHRASE_FILE" -out "$1"
}

# decrypt_config <backup folder> <target folder>: returns 1 when the passphrase doesn't open it.
decrypt_config() {
  mkdir -p "$2" && chmod 700 "$2"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$PASSPHRASE_FILE" -in "$1/config.tar.gz.enc" 2>/dev/null |
    tar -xz -C "$2" 2>/dev/null
}

# lock_environment <what> [seconds to wait]: one backup, restore, release or key change at a time, so
# the nightly backup can't copy a half-restored database. Linux only (flock); held until the script ends.
lock_environment() {
  [ "${OPS_LOCK_HELD:-0}" != 1 ] || return 0
  command -v flock >/dev/null 2>&1 || return 0
  exec 9>"$BASE_DIR/.ops.lock"
  flock -w "${2:-1}" 9 || { echo "[ops] Can't start this $1: a backup, restore, release or key change is running on $ENVIRONMENT. Wait for it, then try again." >&2; exit 1; }
  export OPS_LOCK_HELD=1
}
