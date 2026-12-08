#!/usr/bin/env bash
# Back up one environment: both databases (mongodump) and the uploads volume.
#   backup.sh <staging|production>
# Writes $BACKUP_DIR/<env>/<UTC timestamp>/ and keeps the newest $BACKUP_KEEP.
# Copies stay on this host: sync $BACKUP_DIR off-host (rclone, restic, provider snapshots).
# Restore steps: deploy/vps/README.md#restore.
set -euo pipefail

ENVIRONMENT="${1:-}"
case "$ENVIRONMENT" in staging|production) ;; *) echo "Usage: $0 staging|production" >&2; exit 1 ;; esac
# shellcheck source=env.sh
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/env.sh"
BACKUP_KEEP="${BACKUP_KEEP:-14}"
MONGO_TOOLS_IMAGE="${MONGO_TOOLS_IMAGE:-mongo:7}"

umask 077
DEST="$BACKUP_DIR/$ENVIRONMENT/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$DEST"
# Dump configs live in DEST (mode 700), not /tmp: snap Docker can't see the host's /tmp.
trap 'rm -f "$DEST"/mongodump-*.yaml' EXIT

# Reach the database the way the app containers do.
read -r -a NET_ARGS <<<"$(db_net_args)"
# Run the tool containers as this user: they read the 0600 dump config and write into DEST (0700).
# Container root can't do either under snap Docker, and the backups stay owned by this user.
AS_USER=(--user "$(id -u):$(id -g)")

dump() { # dump <name> <uri>: the URI goes in a 0600 config file, not on a command line.
  printf 'uri: "%s"\n' "$2" > "$DEST/mongodump-$1.yaml"
  docker run --rm "${AS_USER[@]}" ${NET_ARGS[@]+"${NET_ARGS[@]}"} -v "$DEST:/backup" "$MONGO_TOOLS_IMAGE" \
    mongodump --quiet --config="/backup/mongodump-$1.yaml" --gzip --archive="/backup/$1.archive.gz"
  rm -f "$DEST/mongodump-$1.yaml"
}

echo "[backup] control-plane database"
dump control "$(env_value control.env DATABASE_URL)"
echo "[backup] execution-plane database"
dump execution "$(env_value execution.env EXEC_JOB_DATABASE_URL)"

VOLUME="${COMPOSE_PROJECT}_uploads"
if docker volume inspect "$VOLUME" >/dev/null 2>&1; then
  echo "[backup] uploads volume"
  docker run --rm "${AS_USER[@]}" -v "$VOLUME:/data:ro" -v "$DEST:/backup" alpine tar -czf /backup/uploads.tar.gz -C /data .
fi

ls -1d "$BACKUP_DIR/$ENVIRONMENT"/*/ | sort -r | tail -n "+$((BACKUP_KEEP + 1))" | while read -r old; do rm -rf "$old"; done
echo "[backup] wrote $DEST"
