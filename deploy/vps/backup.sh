#!/usr/bin/env bash
# Back up one environment: the database (mongodump) and the uploads bucket (S3 sync).
#   backup.sh <local|staging|stage|production|prod>        (usually: deploy/ops backup <env>)
# Writes $BACKUP_DIR/<env>/<UTC timestamp>/{control.archive.gz,storage/} and keeps the newest
# $BACKUP_KEEP. Copies stay on this host: sync $BACKUP_DIR off-host (rclone, restic, provider
# snapshots). Restore: deploy/ops restore <env> <backup folder>.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=normalize-environment.sh
. "$SCRIPT_DIR/normalize-environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
case "$ENVIRONMENT" in local|staging|production) ;; *) echo "Usage: $0 local|staging|stage|production|prod" >&2; exit 1 ;; esac
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"
BACKUP_KEEP="${BACKUP_KEEP:-14}"
MONGO_TOOLS_IMAGE="${MONGO_TOOLS_IMAGE:-mongo:7}"
AWS_CLI_IMAGE="${AWS_CLI_IMAGE:-amazon/aws-cli:2.43.7}"

umask 077
DEST="$BACKUP_DIR/$ENVIRONMENT/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$DEST/storage"
# Tool configs live in DEST (mode 700), not /tmp: snap Docker can't see the host's /tmp.
trap 'rm -f "$DEST"/mongodump.yaml "$DEST"/storage.env' EXIT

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

BUCKET="$(env_value control.env FILE_STORAGE_S3_BUCKET)"
if [ "$(env_value control.env FILE_STORAGE_PROVIDER)" = s3 ] && [ -n "$BUCKET" ]; then
  echo "[backup] storage bucket $BUCKET"
  write_storage_env "$DEST/storage.env"
  ENDPOINT="$(env_value control.env FILE_STORAGE_S3_ENDPOINT)"
  docker run --rm "${AS_USER[@]}" ${NET_ARGS[@]+"${NET_ARGS[@]}"} --env-file "$DEST/storage.env" -v "$DEST/storage:/backup" \
    "$AWS_CLI_IMAGE" ${ENDPOINT:+--endpoint-url "$ENDPOINT"} s3 sync --only-show-errors \
    "s3://$BUCKET/$(env_value control.env FILE_STORAGE_S3_PREFIX)" /backup
else
  echo "[backup] no S3 bucket configured (FILE_STORAGE_PROVIDER is not s3); database only"
fi

ls -1d "$BACKUP_DIR/$ENVIRONMENT"/*/ | sort -r | tail -n "+$((BACKUP_KEEP + 1))" | while read -r old; do rm -rf "$old"; done
echo "[backup] wrote $DEST"
