#!/usr/bin/env bash
# Build, migrate and start one WiseStackAI environment on this host.
#
#   release.sh <dev|test|staging|production> <git-ref>   preflight (check-env.sh), build <git-ref>, back up, migrate + seed, start, verify
#   release.sh <dev|test|staging|production> --rollback  start the previous release's images (no DB changes)
#   release.sh <dev|test|staging|production> --status    show current/previous release and container state
#   release.sh <dev|test|staging|production> --compose <args>  docker compose against the current release (logs, ps, run, restart)
#
# Usually run through deploy/ops (release, rollback, status). Run as the deploy user (member of the
# docker group). Reads <config>/{deploy,control,bootstrap}.env.
# Folders (env.sh): ~/wisestack/<env>/config, repo/, releases/, current; backups in ~/wisestack/backups.
# releases/<sha>/ holds the exported source; current -> releases/<sha>; previous names the release before it.
# See deploy/vps/README.md.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=environment.sh
. "$SCRIPT_DIR/environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
ACTION="${2:-}"
is_environment "$ENVIRONMENT" || { sed -n '2,11p' "$0" >&2; exit 1; }
[ -n "$ACTION" ] || { sed -n '2,11p' "$0" >&2; exit 1; }

log() { printf '[release %s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { printf '[release] ERROR: %s\n' "$*" >&2; exit 1; }

# Loads deploy.env; sets CONFIG_DIR, BASE_DIR, DB_MODE, STORAGE_MODE, TLS_MODE, PUBLIC_URL, replicas,
# PROFILE_ARGS, COMPOSE_PROJECT.
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"
KEEP_RELEASES="${KEEP_RELEASES:-3}"

image_for() { echo "wisestack:$ENVIRONMENT-$1"; }

# compose <release> <args...>: run docker compose against that release's compose file and image.
compose() {
  local release="$1"; shift
  IMAGE="$(image_for "$release")" docker compose -p "$COMPOSE_PROJECT" \
    -f "$BASE_DIR/releases/$release/deploy/compose.yaml" ${PROFILE_ARGS[@]+"${PROFILE_ARGS[@]}"} "$@"
}

current_release() { [ -L "$BASE_DIR/current" ] && basename "$(readlink "$BASE_DIR/current")" || true; }
previous_release() { cat "$BASE_DIR/previous" 2>/dev/null || true; }

# public_check: GET $PUBLIC_URL/api/readyz through the gateway. With TLS_MODE=acme this goes through
# public DNS and a trusted certificate. With internal or off it targets this host's gateway directly
# (LAN names often don't resolve on the server itself) and accepts Caddy's internal certificate.
public_check() {
  local _ args=(-fsS --max-time 10)
  if [ "$TLS_MODE" != acme ]; then
    args+=(-k --resolve "$SITE_DOMAIN:443:127.0.0.1" --resolve "$SITE_DOMAIN:80:127.0.0.1")
  fi
  for _ in $(seq 1 24); do
    if curl "${args[@]}" "$PUBLIC_URL/api/readyz" >/dev/null 2>&1; then return 0; fi
    sleep 5
  done
  return 1
}

# start_release <release> [rollback]: start and wait for container health checks, then check
# $PUBLIC_URL/api/readyz. A rollback only warns on the public check: older images can't fix DNS or TLS.
start_release() {
  local release="$1" mode="${2:-}"
  log "Starting $release"
  compose "$release" up -d --remove-orphans --wait --wait-timeout 300 || return 1
  log "Containers healthy. Checking $PUBLIC_URL/api/readyz"
  public_check && return 0
  if [ "${SKIP_PUBLIC_CHECK:-0}" = "1" ] || [ "$mode" = "rollback" ]; then
    log "WARNING: $PUBLIC_URL/api/readyz is not reachable from this host. Check DNS, TLS and the gateway logs."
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
    docker image rm "$(image_for "$release")" >/dev/null 2>&1 || true
  done
}

case "$ACTION" in
  --status)
    echo "environment: $ENVIRONMENT  url: $PUBLIC_URL  db: $DB_MODE  tls: $TLS_MODE"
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
    lock_environment rollback
    [ -n "$target" ] && [ -d "$BASE_DIR/releases/$target" ] || die "No previous release to roll back to."
    docker image inspect "$(image_for "$target")" >/dev/null 2>&1 || die "The image for $target is gone."
    log "Rolling back $(current_release) -> $target. Database migrations are NOT reverted."
    start_release "$target" rollback || die "Rollback release $target is not healthy. Inspect: release.sh $ENVIRONMENT --compose logs"
    record_current "$target"
    log "Rolled back to $target."
    exit 0
    ;;

  -*) die "Unknown option $ACTION" ;;
esac

# ---- Release <git-ref> ----
lock_environment release
REF="$ACTION"
if [ "${SKIP_CHECK_ENV:-0}" = 1 ]; then
  log "Skipping check-env.sh (SKIP_CHECK_ENV=1)"
else
  log "Preflight: check-env.sh"
  "$SCRIPT_DIR/check-env.sh" "$ENVIRONMENT" || die "check-env.sh found problems; fix them or set SKIP_CHECK_ENV=1."
fi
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
log "Release $RELEASE ($REF) for $ENVIRONMENT at $PUBLIC_URL (db: $DB_MODE, tls: $TLS_MODE)"

if [ ! -f "$SRC/.export-complete" ]; then
  rm -rf "$SRC" && mkdir -p "$SRC"
  git -C "$BASE_DIR/repo" archive "$SHA" | tar -x -C "$SRC"
  echo "$SHA" > "$SRC/.export-complete"
fi

log "Building the image"
docker build -q -f "$SRC/Dockerfile" \
  --build-arg "PUBLIC_BETTER_AUTH_URL=$PUBLIC_URL" -t "$(image_for "$RELEASE")" "$SRC" >/dev/null

PREVIOUS="$(current_release)"
if [ -n "$PREVIOUS" ] && [ "${BACKUP_BEFORE_RELEASE:-1}" = "1" ]; then
  log "Backing up before migrations"
  # The nightly backup makes the off-site copy; a slow or unreachable bucket must not stop a release.
  BACKUP_OFFSITE=0 "$SCRIPT_DIR/backup.sh" "$ENVIRONMENT"
fi

# Storage and the bucket come up first when they run in the stack; migrate needs only the database.
log "Migrate: check the database target, run migrations and seeds"
compose "$RELEASE" --profile tools run --rm migrate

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
  die "Rolled back to $PREVIOUS. Inspect: release.sh $ENVIRONMENT --compose logs"
fi
die "No previous release. Inspect: release.sh $ENVIRONMENT --compose logs --tail 100"
