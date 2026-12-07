#!/usr/bin/env bash
# Back up one environment: both Atlas databases (mongodump) and the uploads volume.
#   backup.sh <staging|production>
# Writes $BACKUP_DIR/<env>/<UTC timestamp>/ and keeps the newest $BACKUP_KEEP.
# Copies stay on this host: sync $BACKUP_DIR off-host (rclone, restic, provider snapshots).
# Restore steps: deploy/vps/README.md#restore.
set -euo pipefail

ENVIRONMENT="${1:-}"
case "$ENVIRONMENT" in staging|production) ;; *) echo "Usage: $0 staging|production" >&2; exit 1 ;; esac
CONFIG_DIR="${CONFIG_DIR:-/etc/wisestack/$ENVIRONMENT}"
# shellcheck source=/dev/null
. "$CONFIG_DIR/deploy.env"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/wisestack}"
BACKUP_KEEP="${BACKUP_KEEP:-14}"
MONGO_TOOLS_IMAGE="${MONGO_TOOLS_IMAGE:-mongo:7}"

env_value() { grep -E "^$2=" "$CONFIG_DIR/$1" | tail -1 | cut -d= -f2-; }

umask 077
DEST="$BACKUP_DIR/$ENVIRONMENT/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$DEST"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

dump() { # dump <name> <uri>: the URI goes in a 0600 config file, not on a command line.
  printf 'uri: "%s"\n' "$2" > "$TMP/$1.yaml"
  docker run --rm -v "$TMP/$1.yaml:/run/mongodump.yaml:ro" -v "$DEST:/backup" "$MONGO_TOOLS_IMAGE" \
    mongodump --quiet --config=/run/mongodump.yaml --gzip --archive="/backup/$1.archive.gz"
}

echo "[backup] control-plane database"
dump control "$(env_value control.env DATABASE_URL)"
echo "[backup] execution-plane database"
dump execution "$(env_value execution.env EXEC_JOB_DATABASE_URL)"

VOLUME="wisestack-${ENVIRONMENT}_uploads"
if docker volume inspect "$VOLUME" >/dev/null 2>&1; then
  echo "[backup] uploads volume"
  docker run --rm -v "$VOLUME:/data:ro" -v "$DEST:/backup" alpine tar -czf /backup/uploads.tar.gz -C /data .
fi

ls -1d "$BACKUP_DIR/$ENVIRONMENT"/*/ | sort -r | tail -n "+$((BACKUP_KEEP + 1))" | while read -r old; do rm -rf "$old"; done
echo "[backup] wrote $DEST"
