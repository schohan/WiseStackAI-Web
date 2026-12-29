#!/usr/bin/env bash
# Back up one environment: the database (mongodump) and the uploads bucket (S3 sync).
#   backup.sh <dev|test|staging|production>        (usually: deploy/ops backup <env>)
# Writes $BACKUP_DIR/<env>/<UTC timestamp>/ (what is in it: backup-files.sh) and keeps the newest
# $BACKUP_KEEP good ones on this host (BACKUP_PRUNE=0 deletes none). The folder is named .partial until
# everything is in it, so a failed backup never counts. The settings and secrets go in encrypted, when
# there is a backup passphrase (deploy/ops secrets <env> passphrase). With backup.env, a copy also goes to another bucket (offsite.sh);
# BACKUP_OFFSITE=0 skips that. Restore: deploy/ops restore <env> <backup folder>.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=environment.sh
. "$SCRIPT_DIR/environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
is_environment "$ENVIRONMENT" || { echo "Usage: $0 <env>   env: $ENVIRONMENT_NAMES" >&2; exit 1; }
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"
BACKUP_KEEP="${BACKUP_KEEP:-14}"
MONGO_TOOLS_IMAGE="${MONGO_TOOLS_IMAGE:-mongo:7}"
AWS_CLI_IMAGE="${AWS_CLI_IMAGE:-amazon/aws-cli:2.43.7}"

umask 077
# A nightly run waits for a restore or release to finish rather than being skipped.
lock_environment backup 3600
FINAL="$BACKUP_DIR/$ENVIRONMENT/$(date -u +%Y%m%dT%H%M%SZ)"
DEST="$FINAL.partial"
mkdir -p "$DEST/storage"
# Tool configs live in DEST (mode 700), not /tmp: snap Docker can't see the host's /tmp.
finish() {
  local status=$?
  rm -f "$DEST"/mongodump.yaml "$DEST"/storage.env
  if [ -d "$DEST" ]; then
    # Keep only this failed one, so that failing every night can't fill the disk.
    for old in "$BACKUP_DIR/$ENVIRONMENT"/*.partial; do
      if [ "$old" != "$DEST" ]; then rm -rf "$old"; fi
    done
    echo "[backup] FAILED (exit $status). What it got is in $DEST; older backups are untouched." >&2
  fi
}
trap finish EXIT

# Reach the database and storage the way the app containers do.
read -r -a NET_ARGS <<<"$(stack_net_args)"
# Run the tool containers as this user: they read the 0600 configs and write into DEST (0700).
# Container root can't do either under snap Docker, and the backups stay owned by this user.
AS_USER=(--user "$(id -u):$(id -g)")

echo "[backup] database"
# The URI goes in a 0600 config file, not on a command line.
printf 'uri: "%s"\n' "$(env_value control.env DATABASE_URL)" > "$DEST/mongodump.yaml"
docker run --rm "${AS_USER[@]}" ${NET_ARGS[@]+"${NET_ARGS[@]}"} -v "$DEST:/backup" "$MONGO_TOOLS_IMAGE" \
  mongodump --quiet --config=/backup/mongodump.yaml --gzip --archive=/backup/control.archive.gz

STORAGE=none
BUCKET="$(env_value control.env FILE_STORAGE_S3_BUCKET)"
if [ "$(env_value control.env FILE_STORAGE_PROVIDER)" = s3 ] && [ -n "$BUCKET" ]; then
  echo "[backup] storage bucket $BUCKET"
  write_storage_env "$DEST/storage.env"
  ENDPOINT="$(env_value control.env FILE_STORAGE_S3_ENDPOINT)"
  docker run --rm "${AS_USER[@]}" ${NET_ARGS[@]+"${NET_ARGS[@]}"} --env-file "$DEST/storage.env" -v "$DEST/storage:/backup" \
    "$AWS_CLI_IMAGE" ${ENDPOINT:+--endpoint-url "$ENDPOINT"} s3 sync --only-show-errors \
    "s3://$BUCKET/$(env_value control.env FILE_STORAGE_S3_PREFIX)" /backup
  STORAGE=s3
else
  echo "[backup] no S3 bucket configured (FILE_STORAGE_PROVIDER is not s3); database only"
fi

rm -f "$DEST"/mongodump.yaml "$DEST"/storage.env
archive_readable "$DEST" || { echo "[backup] the database archive doesn't unpack." >&2; exit 1; }

CONFIG=none
if [ -s "$PASSPHRASE_FILE" ]; then
  echo "[backup] settings and secrets, encrypted"
  encrypt_config "$DEST/config.tar.gz.enc"
  CONFIG=encrypted
else
  echo "[backup] WARNING: the settings and secrets are NOT in this backup. Run once: deploy/ops secrets $ENVIRONMENT passphrase" >&2
fi
{
  echo "ENVIRONMENT=$ENVIRONMENT"
  echo "CREATED_AT=$(basename "$FINAL")"
  echo "RELEASE=$( [ -L "$BASE_DIR/current" ] && basename "$(readlink "$BASE_DIR/current")" || echo laptop)"
  echo "STORAGE=$STORAGE"
  echo "CONFIG=$CONFIG"
} > "$DEST/manifest.env"
write_checksums "$DEST"
mv "$DEST" "$FINAL"
DEST="$FINAL"
trap - EXIT
echo "[backup] wrote $DEST"

# Only now that a new good one exists: delete the oldest good ones over the limit, and failed ones but
# the newest, kept to look into. Every name is a timestamp, so sorting by name is sorting by age.
if [ "${BACKUP_PRUNE:-1}" = 1 ]; then
  good="$(finished_backups)"
  tail -n "+$((BACKUP_KEEP + 1))" <<<"$good" | while read -r old; do
    if [ -n "$old" ]; then rm -rf "${BACKUP_DIR:?}/$ENVIRONMENT/$old"; fi
  done
  # Failed ones from before 2026-12-30 have a normal name, so they are found by not being good.
  for dir in "$BACKUP_DIR/$ENVIRONMENT"/*/; do
    name="$(basename "$dir")"
    [[ "$name" =~ ^[0-9]{8}T[0-9]{6}Z(\.partial)?$ ]] || continue
    if [ -d "$dir" ] && ! grep -qxF "$name" <<<"$good"; then printf '%s\n' "$name"; fi
  done | sort -r | tail -n +2 | while read -r failed; do rm -rf "${BACKUP_DIR:?}/$ENVIRONMENT/$failed"; done
fi
record_backup local

if [ "${BACKUP_OFFSITE:-1}" = 1 ] && [ -n "$(env_value backup.env BACKUP_S3_BUCKET)" ]; then
  "$SCRIPT_DIR/offsite.sh" "$ENVIRONMENT" upload "$DEST"
fi
