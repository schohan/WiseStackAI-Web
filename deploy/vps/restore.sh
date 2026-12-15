#!/usr/bin/env bash
# Restore one environment from a backup.sh folder: the database (mongorestore --drop) and the
# uploads bucket. Replaces what is there now.
#   restore.sh <local|staging|stage|production|prod> <backup folder>   (usually: deploy/ops restore <env> <folder>)
# Run it through deploy/ops restore, which stops web, worker and scheduler around it.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=normalize-environment.sh
. "$SCRIPT_DIR/normalize-environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
SRC="${2:-}"
case "$ENVIRONMENT" in local|staging|production) ;; *) echo "Usage: $0 local|staging|stage|production|prod <backup folder>" >&2; exit 1 ;; esac
[ -f "$SRC/control.archive.gz" ] || { echo "No control.archive.gz in '$SRC'." >&2; exit 1; }
SRC="$(cd "$SRC" && pwd)"
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"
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
if [ -d "$SRC/storage" ] && [ -n "$BUCKET" ]; then
  echo "[restore] storage bucket $BUCKET"
  write_storage_env "$WORK/storage.env"
  ENDPOINT="$(env_value control.env FILE_STORAGE_S3_ENDPOINT)"
  docker run --rm "${AS_USER[@]}" ${NET_ARGS[@]+"${NET_ARGS[@]}"} --env-file "$WORK/storage.env" -v "$SRC/storage:/backup:ro" \
    "$AWS_CLI_IMAGE" ${ENDPOINT:+--endpoint-url "$ENDPOINT"} s3 sync --only-show-errors --delete \
    /backup "s3://$BUCKET/$(env_value control.env FILE_STORAGE_S3_PREFIX)"
fi
echo "[restore] done"
