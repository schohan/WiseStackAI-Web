# Sourced by deploy/ops, release.sh, check-env.sh and backup.sh after ENVIRONMENT is set (one of dev,
# test, staging, production; see environment.sh). Finds the environment's folders, loads deploy.env and
# derives the settings compose.yaml needs.
# shellcheck shell=bash
#
# A server keeps everything in one folder in the deploy user's home (WISESTACK_HOME, default
# ~/wisestack). Snap Docker can only reach non-hidden paths under /home, so keep it there.
#   ~/wisestack/<env>/config/*.env             deploy, control, bootstrap (mode 700)
#   ~/wisestack/<env>/{repo,releases,current}  git mirror, exported releases, live release
#   ~/wisestack/backups/<env>/                 backups
# A laptop keeps it in this checkout: deploy/.local/<env>/ (git-ignored), with backups in backups/.

# Cron runs with a short PATH that leaves out snap packages, and Docker may be one.
if ! command -v docker >/dev/null 2>&1 && [ -x /snap/bin/docker ]; then PATH="$PATH:/snap/bin"; fi

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=environment.sh
. "$DEPLOY_DIR/vps/environment.sh"
CONFIG_DIR="$(environment_config_dir "$ENVIRONMENT" "$(dirname "$DEPLOY_DIR")")"
case "$CONFIG_DIR" in
  "$DEPLOY_DIR/.local/"*)
    ON_LAPTOP=1
    BASE_DIR="$CONFIG_DIR"
    DEFAULT_BACKUP_DIR="$CONFIG_DIR/backups" ;;
  *)
    ON_LAPTOP=0
    WISESTACK_HOME="${WISESTACK_HOME:-$HOME/wisestack}"
    BASE_DIR="${BASE_DIR:-$WISESTACK_HOME/$ENVIRONMENT}"
    DEFAULT_BACKUP_DIR="$WISESTACK_HOME/backups" ;;
esac

if [ ! -f "$CONFIG_DIR/deploy.env" ]; then
  if [ "$ON_LAPTOP" = 1 ]; then
    echo "Missing $CONFIG_DIR/deploy.env: run deploy/ops init $ENVIRONMENT." >&2
  else
    echo "Missing $CONFIG_DIR/deploy.env (run provision.sh, then copy deploy/vps/env/deploy.env.example there)." >&2
  fi
  exit 1
fi
# shellcheck source=/dev/null
. "$CONFIG_DIR/deploy.env"

: "${SITE_DOMAIN:?set SITE_DOMAIN in deploy.env}"
BACKUP_DIR="${BACKUP_DIR:-$DEFAULT_BACKUP_DIR}"
DB_MODE="${DB_MODE:-atlas}"                # atlas | container | host
STORAGE_MODE="${STORAGE_MODE:-external}"   # external | container
TLS_MODE="${TLS_MODE:-acme}"               # acme | internal | off | local
MONITORING="${MONITORING:-0}"                # 1: send logs and metrics to Grafana (monitoring.env)
WEB_REPLICAS="${WEB_REPLICAS:-1}"
WORKER_REPLICAS="${WORKER_REPLICAS:-1}"
HTTP_PORT="${HTTP_PORT:-80}"
HTTPS_PORT="${HTTPS_PORT:-443}"
case "$DB_MODE" in atlas|container|host) ;; *) echo "DB_MODE must be atlas, container or host." >&2; exit 1 ;; esac
case "$STORAGE_MODE" in external|container) ;; *) echo "STORAGE_MODE must be external or container." >&2; exit 1 ;; esac
case "$MONITORING" in 0|1) ;; *) echo "MONITORING must be 0 or 1." >&2; exit 1 ;; esac
case "$TLS_MODE" in acme|internal|off|local) ;; *) echo "TLS_MODE must be acme, internal, off or local." >&2; exit 1 ;; esac

case "$TLS_MODE" in
  local)
    PUBLIC_URL="http://$SITE_DOMAIN:$HTTP_PORT"
    SITE_ADDRESS=":80"
    CADDY_TLS="" ;;
  off)
    PUBLIC_URL="http://$SITE_DOMAIN"
    SITE_ADDRESS="http://$SITE_DOMAIN"
    CADDY_TLS="" ;;
  *)
    PUBLIC_URL="https://$SITE_DOMAIN"
    SITE_ADDRESS="$SITE_DOMAIN"
    if [ "$TLS_MODE" = internal ]; then CADDY_TLS="tls internal"; else CADDY_TLS=""; fi ;;
esac

# Compose profiles every command needs: MongoDB and object storage in the stack when chosen.
PROFILE_ARGS=()
if [ "$DB_MODE" = container ]; then PROFILE_ARGS+=(--profile localdb); fi
if [ "$STORAGE_MODE" = container ]; then PROFILE_ARGS+=(--profile localstorage); fi

if [ "$MONITORING" = 1 ]; then PROFILE_ARGS+=(--profile monitoring); fi

COMPOSE_PROJECT="wisestack-$ENVIRONMENT"
# Figures the scripts leave for the monitor container, such as when the last backup finished.
METRICS_DIR="$BASE_DIR/metrics"
if [ "$MONITORING" = 1 ]; then mkdir -p "$METRICS_DIR" && chmod 755 "$METRICS_DIR"; fi
export ENVIRONMENT ON_LAPTOP CONFIG_DIR BASE_DIR BACKUP_DIR SITE_DOMAIN DB_MODE STORAGE_MODE TLS_MODE PUBLIC_URL \
  SITE_ADDRESS CADDY_TLS WEB_REPLICAS WORKER_REPLICAS HTTP_PORT HTTPS_PORT COMPOSE_PROJECT METRICS_DIR MONITORING

# shellcheck source=backup-files.sh
. "$DEPLOY_DIR/vps/backup-files.sh"

# env_value <file> <KEY>: value of KEY in a raw env file under CONFIG_DIR.
env_value() { grep -E "^$2=" "$CONFIG_DIR/$1" 2>/dev/null | tail -1 | cut -d= -f2- || true; }

# docker run arguments that reach the database and storage the way the app containers do.
stack_net_args() {
  if [ "$DB_MODE" = container ] || [ "$STORAGE_MODE" = container ]; then
    echo "--network ${COMPOSE_PROJECT}_default --add-host host.docker.internal:host-gateway"
  else
    echo "--add-host host.docker.internal:host-gateway"
  fi
}

# write_storage_env <file> [settings-file]: the S3 login in control.env (the app's bucket) or
# backup.env (the off-site copy) as a 0600 env file for the AWS CLI container.
write_storage_env() {
  local from="${2:-control.env}"
  (
    umask 077
    {
      echo "AWS_ACCESS_KEY_ID=$(env_value "$from" AWS_ACCESS_KEY_ID)"
      echo "AWS_SECRET_ACCESS_KEY=$(env_value "$from" AWS_SECRET_ACCESS_KEY)"
      echo "AWS_DEFAULT_REGION=$(env_value "$from" AWS_REGION | grep . || echo us-east-1)"
      # Self-hosted S3 stores reject the CLI's newer default checksums.
      echo "AWS_REQUEST_CHECKSUM_CALCULATION=when_required"
      echo "AWS_RESPONSE_CHECKSUM_VALIDATION=when_required"
      echo "HOME=/tmp"
    } > "$1"
  )
}

# record_backup <local|offsite>: note that a backup finished now, for the "backup is late" alerts.
record_backup() {
  [ "$MONITORING" = 1 ] || return 0
  local file="$METRICS_DIR/backup-$1.prom"
  printf 'wisestack_backup_last_success_timestamp_seconds{copy="%s"} %s\n' "$1" "$(date +%s)" > "$file.tmp"
  chmod 644 "$file.tmp"
  mv "$file.tmp" "$file"
}
