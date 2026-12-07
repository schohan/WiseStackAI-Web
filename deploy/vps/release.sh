#!/usr/bin/env bash
# Build, migrate and start one WiseStackAI environment on this host.
#
#   release.sh <staging|production> <git-ref>   build <git-ref>, back up, migrate + seed, start, verify
#   release.sh <staging|production> --rollback  start the previous release's images (no DB changes)
#   release.sh <staging|production> --status    show current/previous release and container state
#   release.sh <staging|production> --compose <args>  docker compose against the current release (logs, ps, run, restart)
#
# Run as the deploy user (member of the docker group). Reads /etc/wisestack/<env>/{deploy,control,execution,bootstrap}.env.
# Layout under /opt/wisestack/<env>: repo/ (git mirror), releases/<sha>/ (exported source), current -> releases/<sha>, previous.
# See deploy/vps/README.md.
set -euo pipefail

ENVIRONMENT="${1:-}"
ACTION="${2:-}"
case "$ENVIRONMENT" in staging|production) ;; *) sed -n '2,11p' "$0" >&2; exit 1 ;; esac
[ -n "$ACTION" ] || { sed -n '2,11p' "$0" >&2; exit 1; }

CONFIG_DIR="${CONFIG_DIR:-/etc/wisestack/$ENVIRONMENT}"
BASE_DIR="${BASE_DIR:-/opt/wisestack/$ENVIRONMENT}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
log() { printf '[release %s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { printf '[release] ERROR: %s\n' "$*" >&2; exit 1; }

[ -f "$CONFIG_DIR/deploy.env" ] || die "Missing $CONFIG_DIR/deploy.env (copy deploy/vps/env/deploy.env.example)."
# shellcheck source=/dev/null
. "$CONFIG_DIR/deploy.env"
: "${SITE_DOMAIN:?set SITE_DOMAIN in deploy.env}"
KEEP_RELEASES="${KEEP_RELEASES:-3}"
export ENVIRONMENT SITE_DOMAIN CONFIG_DIR

env_value() { grep -E "^$2=" "$CONFIG_DIR/$1" | tail -1 | cut -d= -f2- || true; }

check_config() {
  local file key
  for file in control.env execution.env bootstrap.env; do
    [ -f "$CONFIG_DIR/$file" ] || die "Missing $CONFIG_DIR/$file (copy deploy/vps/env/$file.example)."
    [ "$(ls -l "$CONFIG_DIR/$file" | cut -c5-10)" = "------" ] || die "$CONFIG_DIR/$file is readable by others: chmod 600 it."
  done
  for key in DATABASE_URL BETTER_AUTH_SECRET INTERNAL_SERVICE_TOKEN MAINTENANCE_WORKER_SECRET PROVIDER_CREDENTIALS_KEY; do
    [ -n "$(env_value control.env "$key")" ] || die "Set $key in control.env."
  done
  for key in EXEC_INTERNAL_SERVICE_TOKEN EXEC_JOB_DATABASE_URL EXEC_JOB_SEAL_KEY; do
    [ -n "$(env_value execution.env "$key")" ] || die "Set $key in execution.env."
  done
  [ "$(env_value control.env INTERNAL_SERVICE_TOKEN)" = "$(env_value execution.env EXEC_INTERNAL_SERVICE_TOKEN)" ] ||
    die "INTERNAL_SERVICE_TOKEN (control.env) and EXEC_INTERNAL_SERVICE_TOKEN (execution.env) must match."
  [ -z "$(env_value control.env MOCK_DEFAULT_SCENARIO)" ] || die "Unset MOCK_DEFAULT_SCENARIO in control.env."
  [ "$(env_value control.env DATABASE_URL)" != "$(env_value execution.env EXEC_JOB_DATABASE_URL)" ] ||
    die "The execution plane needs its own database (EXEC_JOB_DATABASE_URL)."
}

# compose <release> <args...>: run docker compose against that release's compose file.
compose() {
  local release="$1"; shift
  RELEASE="$release" docker compose -p "wisestack-$ENVIRONMENT" \
    -f "$BASE_DIR/releases/$release/deploy/vps/compose.yaml" "$@"
}

current_release() { [ -L "$BASE_DIR/current" ] && basename "$(readlink "$BASE_DIR/current")" || true; }
previous_release() { cat "$BASE_DIR/previous" 2>/dev/null || true; }

public_check() {
  local i
  for i in $(seq 1 24); do
    if curl -fsS --max-time 10 "https://$SITE_DOMAIN/api/readyz" >/dev/null 2>&1; then return 0; fi
    sleep 5
  done
  return 1
}

# start_release <release> [rollback]: start and wait for container health checks, then check
# https://SITE_DOMAIN/api/readyz. A rollback only warns on the public check: older images can't fix DNS or TLS.
start_release() {
  local release="$1" mode="${2:-}"
  log "Starting $release"
  compose "$release" up -d --remove-orphans --wait --wait-timeout 300 || return 1
  log "Containers healthy. Checking https://$SITE_DOMAIN/api/readyz"
  public_check && return 0
  if [ "${SKIP_PUBLIC_CHECK:-0}" = "1" ] || [ "$mode" = "rollback" ]; then
    log "WARNING: https://$SITE_DOMAIN/api/readyz is not reachable from this host. Check DNS, TLS and the gateway logs."
    return 0
  fi
  return 1
}

record_current() {
  local release="$1" old
  old="$(current_release)"
  if [ -n "$old" ] && [ "$old" != "$release" ]; then echo "$old" > "$BASE_DIR/previous"; fi
  ln -sfn "releases/$release" "$BASE_DIR/current"
}

prune() {
  local keep current previous dir release
  current="$(current_release)"; previous="$(previous_release)"
  keep=$(ls -1t "$BASE_DIR/releases" | head -n "$KEEP_RELEASES")
  for dir in "$BASE_DIR"/releases/*; do
    [ -d "$dir" ] || continue
    release="$(basename "$dir")"
    if [ "$release" = "$current" ] || [ "$release" = "$previous" ] || grep -qx "$release" <<<"$keep"; then continue; fi
    log "Pruning release $release"
    rm -rf "$dir"
    docker image rm "wisestack-control:$ENVIRONMENT-$release" "wisestack-bootstrap:$ENVIRONMENT-$release" \
      "wisestack-execution:$ENVIRONMENT-$release" >/dev/null 2>&1 || true
  done
}

case "$ACTION" in
  --status)
    echo "environment: $ENVIRONMENT  domain: $SITE_DOMAIN"
    echo "current:     $(current_release)"
    echo "previous:    $(previous_release)"
    cur="$(current_release)"
    [ -z "$cur" ] || compose "$cur" ps
    exit 0
    ;;

  --compose)
    cur="$(current_release)"
    [ -n "$cur" ] || die "No current release."
    shift 2
    compose "$cur" "$@"
    exit $?
    ;;

  --rollback)
    target="$(previous_release)"
    [ -n "$target" ] && [ -d "$BASE_DIR/releases/$target" ] || die "No previous release to roll back to."
    docker image inspect "wisestack-control:$ENVIRONMENT-$target" >/dev/null 2>&1 || die "Images for $target are gone."
    log "Rolling back $(current_release) -> $target. Database migrations are NOT reverted."
    start_release "$target" rollback || die "Rollback release $target is not healthy. Inspect: docker compose -p wisestack-$ENVIRONMENT logs"
    record_current "$target"
    log "Rolled back to $target."
    exit 0
    ;;

  -*) die "Unknown option $ACTION" ;;
esac

# ---- Release <git-ref> ----
REF="$ACTION"
check_config
command -v docker >/dev/null || die "Docker is not installed (run provision.sh)."
mkdir -p "$BASE_DIR/releases"

: "${REPO_URL:?set REPO_URL in deploy.env}"
if [ ! -d "$BASE_DIR/repo" ]; then
  log "Cloning $REPO_URL"
  git clone --quiet --mirror "$REPO_URL" "$BASE_DIR/repo"
else
  git -C "$BASE_DIR/repo" fetch --quiet --prune
fi
SHA="$(git -C "$BASE_DIR/repo" rev-parse --verify --quiet "$REF^{commit}")" || die "Unknown git ref: $REF"
RELEASE="${SHA:0:12}"
SRC="$BASE_DIR/releases/$RELEASE"
log "Release $RELEASE ($REF) for $ENVIRONMENT at https://$SITE_DOMAIN"

if [ ! -f "$SRC/.export-complete" ]; then
  rm -rf "$SRC" && mkdir -p "$SRC"
  git -C "$BASE_DIR/repo" archive "$SHA" | tar -x -C "$SRC"
  echo "$SHA" > "$SRC/.export-complete"
fi

log "Building images"
docker build -q -f "$SRC/apps/control-plane/Dockerfile" --target runtime \
  --build-arg "PUBLIC_BETTER_AUTH_URL=https://$SITE_DOMAIN" -t "wisestack-control:$ENVIRONMENT-$RELEASE" "$SRC" >/dev/null
docker build -q -f "$SRC/apps/control-plane/Dockerfile" --target bootstrap \
  --build-arg "PUBLIC_BETTER_AUTH_URL=https://$SITE_DOMAIN" -t "wisestack-bootstrap:$ENVIRONMENT-$RELEASE" "$SRC" >/dev/null
docker build -q -t "wisestack-execution:$ENVIRONMENT-$RELEASE" "$SRC/apps/execution-plane" >/dev/null

PREVIOUS="$(current_release)"
if [ -n "$PREVIOUS" ] && [ "${BACKUP_BEFORE_RELEASE:-1}" = "1" ]; then
  log "Backing up before migrations"
  "$SCRIPT_DIR/backup.sh" "$ENVIRONMENT"
fi

log "Bootstrap: validate database, run migrations and seeds"
compose "$RELEASE" --profile bootstrap run --rm bootstrap

if start_release "$RELEASE"; then
  record_current "$RELEASE"
  prune
  log "Release $RELEASE is live."
  exit 0
fi

log "Release $RELEASE failed its checks."
if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$RELEASE" ]; then
  log "Rolling back to $PREVIOUS (migrations from $RELEASE stay applied)."
  start_release "$PREVIOUS" rollback || die "Rollback to $PREVIOUS is unhealthy too. Restore from backup (deploy/vps/README.md)."
  die "Rolled back to $PREVIOUS. Inspect: docker compose -p wisestack-$ENVIRONMENT logs"
fi
die "No previous release. Inspect: docker compose -p wisestack-$ENVIRONMENT logs --tail 100"
