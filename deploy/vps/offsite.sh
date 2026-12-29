#!/usr/bin/env bash
# Off-site copies of backups, in the bucket named by backup.env.
#   offsite.sh <env> upload <backup folder>   copy a finished backup (backup.sh runs this)
#   offsite.sh <env> list                     names of the complete copies, oldest first
#   offsite.sh <env> fetch <name> [folder]    download one into $BACKUP_DIR/<env>/<name>, or <folder>/<name>
# Copies are s3://<bucket>/<prefix><env>/<UTC timestamp>/. The database archive goes last, so a folder
# without one is an upload that broke off. Nothing here deletes copies: the bucket's lifecycle rule does.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=environment.sh
. "$SCRIPT_DIR/environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
ACTION="${2:-}"
TARGET="${3:-}"
usage() { echo "Usage: $0 <env> upload <backup folder> | list | fetch <name> [folder]   env: $ENVIRONMENT_NAMES" >&2; exit 1; }
is_environment "$ENVIRONMENT" || usage
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"
AWS_CLI_IMAGE="${AWS_CLI_IMAGE:-amazon/aws-cli:2.43.7}"
BUCKET="$(env_value backup.env BACKUP_S3_BUCKET)"
[ -n "$BUCKET" ] || { echo "[offsite] Set BACKUP_S3_BUCKET in $CONFIG_DIR/backup.env (copy deploy/vps/env/backup.env.example)." >&2; exit 1; }
ENDPOINT="$(env_value backup.env BACKUP_S3_ENDPOINT)"
REMOTE="s3://$BUCKET/$(env_value backup.env BACKUP_S3_PREFIX)$ENVIRONMENT"

umask 077
# Under CONFIG_DIR, not /tmp: snap Docker can't see the host's /tmp.
WORK="$(mktemp -d "$CONFIG_DIR/offsite.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
write_storage_env "$WORK/storage.env" backup.env
read -r -a NET_ARGS <<<"$(stack_net_args)"

# aws_s3 <local folder> <aws s3 args...>: the folder is /backup in the container.
aws_s3() {
  local folder="$1"; shift
  docker run --rm --user "$(id -u):$(id -g)" ${NET_ARGS[@]+"${NET_ARGS[@]}"} --env-file "$WORK/storage.env" -v "$folder:/backup" \
    "$AWS_CLI_IMAGE" ${ENDPOINT:+--endpoint-url "$ENDPOINT"} s3 "$@"
}

case "$ACTION" in
  upload)
    [ -f "$TARGET/control.archive.gz" ] || { echo "[offsite] No control.archive.gz in '$TARGET'." >&2; exit 1; }
    TARGET="$(cd "$TARGET" && pwd)"
    name="$(basename "$TARGET")"
    echo "[offsite] copying $name to $REMOTE/"
    if [ -d "$TARGET/storage" ]; then
      aws_s3 "$TARGET" cp --recursive --only-show-errors /backup/storage "$REMOTE/$name/storage"
    fi
    for f in config.tar.gz.enc manifest.env SHA256SUMS; do
      if [ -f "$TARGET/$f" ]; then aws_s3 "$TARGET" cp --only-show-errors "/backup/$f" "$REMOTE/$name/$f"; fi
    done
    aws_s3 "$TARGET" cp --only-show-errors /backup/control.archive.gz "$REMOTE/$name/control.archive.gz"
    record_backup offsite
    echo "[offsite] done" ;;
  list)
    # An empty folder also makes ls fail, silently; anything it says is a real error.
    aws_s3 "$WORK" ls --recursive "$REMOTE/" > "$WORK/all" 2> "$WORK/err" || {
      if [ -s "$WORK/err" ]; then cat "$WORK/err" >&2; echo "[offsite] Can't list $REMOTE/." >&2; exit 1; fi
    }
    sed -nE "s|.*/([0-9]{8}T[0-9]{6}Z)/control\\.archive\\.gz\$|\\1|p" "$WORK/all" | sort ;;
  fetch)
    [[ "$TARGET" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || { echo "[offsite] Give a name from 'list', such as 20261220T081500Z." >&2; exit 1; }
    dest="${4:-$BACKUP_DIR/$ENVIRONMENT}/$TARGET"
    [ ! -e "$dest" ] || { echo "[offsite] $dest already exists." >&2; exit 1; }
    rm -rf "$dest.partial"
    mkdir -p "$dest.partial"
    aws_s3 "$dest.partial" cp --recursive --only-show-errors "$REMOTE/$TARGET" /backup
    if [ ! -f "$dest.partial/control.archive.gz" ]; then
      rm -rf "$dest.partial"
      echo "[offsite] $REMOTE/$TARGET has no complete backup." >&2; exit 1
    fi
    mkdir -p "$dest.partial/storage"
    # Checked under its final name (verify_backup refuses .partial), and put back if it is damaged.
    mv "$dest.partial" "$dest"
    verify_backup "$dest" || { mv "$dest" "$dest.partial"; echo "[offsite] The copy that arrived is damaged: $dest.partial" >&2; exit 1; }
    echo "[offsite] fetched $dest" ;;
  *) usage ;;
esac
