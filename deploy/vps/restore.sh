#!/usr/bin/env bash
# Restore one environment from a backup.sh folder: the database (mongorestore --drop) and the
# uploads bucket. Replaces what is there now.
#   restore.sh <dev|test|staging|production> <backup folder>   (usually: deploy/ops restore <env> <folder>)
# Run it through deploy/ops restore, which stops web, worker and scheduler around it.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=environment.sh
. "$SCRIPT_DIR/environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
SRC="${2:-}"
is_environment "$ENVIRONMENT" || { echo "Usage: $0 <env> <backup folder>   env: $ENVIRONMENT_NAMES" >&2; exit 1; }
[ -d "$SRC" ] || { echo "No backup folder '$SRC'." >&2; exit 1; }
SRC="$(cd "$SRC" && pwd)"
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"
verify_backup "$SRC"
MONGO_TOOLS_IMAGE="${MONGO_TOOLS_IMAGE:-mongo:7}"
AWS_CLI_IMAGE="${AWS_CLI_IMAGE:-amazon/aws-cli:2.43.7}"

umask 077
WORK="$(mktemp -d "$CONFIG_DIR/restore.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
read -r -a NET_ARGS <<<"$(stack_net_args)"
AS_USER=(--user "$(id -u):$(id -g)")

echo "[restore] database from $SRC/control.archive.gz"
printf 'uri: "%s"\n' "$(env_value control.env DATABASE_URL)" > "$WORK/mongorestore.yaml"
docker run --rm "${AS_USER[@]}" ${NET_ARGS[@]+"${NET_ARGS[@]}"} -v "$WORK:/work:ro" -v "$SRC:/backup:ro" "$MONGO_TOOLS_IMAGE" \
  mongorestore --quiet --config=/work/mongorestore.yaml --drop --gzip --archive=/backup/control.archive.gz

BUCKET="$(env_value control.env FILE_STORAGE_S3_BUCKET)"
storage="$(manifest_value "$SRC" STORAGE)"
if [ -z "$storage" ]; then
  # An older backup doesn't say whether it copied the bucket. An empty folder may mean it didn't, and
  # syncing it back would delete every upload.
  if [ -n "$(ls -A "$SRC/storage" 2>/dev/null)" ]; then storage=s3; else storage=none; fi
fi
if [ "$storage" = none ]; then
  echo "[restore] no uploads in this backup: the bucket is left as it is"
elif [ -n "$BUCKET" ]; then
  mkdir -p "$SRC/storage"
  echo "[restore] storage bucket $BUCKET"
  write_storage_env "$WORK/storage.env"
  ENDPOINT="$(env_value control.env FILE_STORAGE_S3_ENDPOINT)"
  docker run --rm "${AS_USER[@]}" ${NET_ARGS[@]+"${NET_ARGS[@]}"} --env-file "$WORK/storage.env" -v "$SRC/storage:/backup:ro" \
    "$AWS_CLI_IMAGE" ${ENDPOINT:+--endpoint-url "$ENDPOINT"} s3 sync --only-show-errors --delete \
    /backup "s3://$BUCKET/$(env_value control.env FILE_STORAGE_S3_PREFIX)"
fi
echo "[restore] done"
