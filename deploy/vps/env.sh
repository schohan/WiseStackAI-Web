# Sourced by release.sh, check-env.sh and backup.sh after ENVIRONMENT is set.
# Finds the environment's folders, loads deploy.env and derives the settings compose.yaml needs.
# shellcheck shell=bash

# Where an environment lives. Explicit CONFIG_DIR/BASE_DIR win. Otherwise WISESTACK_HOME (or
# ~/wisestack when ~/wisestack/<env>/config exists) keeps everything in one folder:
#   <home>/<env>/config/*.env   <home>/<env>/repo, releases/, current   <home>/backups/
# and the system layout is /etc/wisestack/<env>, /opt/wisestack/<env>, /var/backups/wisestack.
if [ -z "${WISESTACK_HOME:-}" ] && [ -f "$HOME/wisestack/$ENVIRONMENT/config/deploy.env" ]; then
  WISESTACK_HOME="$HOME/wisestack"
fi
if [ -n "${WISESTACK_HOME:-}" ]; then
  CONFIG_DIR="${CONFIG_DIR:-$WISESTACK_HOME/$ENVIRONMENT/config}"
  BASE_DIR="${BASE_DIR:-$WISESTACK_HOME/$ENVIRONMENT}"
  DEFAULT_BACKUP_DIR="$WISESTACK_HOME/backups"
else
  CONFIG_DIR="${CONFIG_DIR:-/etc/wisestack/$ENVIRONMENT}"
  BASE_DIR="${BASE_DIR:-/opt/wisestack/$ENVIRONMENT}"
  DEFAULT_BACKUP_DIR=/var/backups/wisestack
fi

if [ ! -f "$CONFIG_DIR/deploy.env" ]; then
  echo "Missing $CONFIG_DIR/deploy.env (copy deploy/vps/env/deploy.env.example, or set WISESTACK_HOME)." >&2
  exit 1
fi
# shellcheck source=/dev/null
. "$CONFIG_DIR/deploy.env"

: "${SITE_DOMAIN:?set SITE_DOMAIN in deploy.env}"
BACKUP_DIR="${BACKUP_DIR:-$DEFAULT_BACKUP_DIR}"
DB_MODE="${DB_MODE:-atlas}"     # atlas | container | host
TLS_MODE="${TLS_MODE:-acme}"    # acme | internal | off
case "$DB_MODE" in atlas|container|host) ;; *) echo "DB_MODE must be atlas, container or host." >&2; exit 1 ;; esac
case "$TLS_MODE" in acme|internal|off) ;; *) echo "TLS_MODE must be acme, internal or off." >&2; exit 1 ;; esac

if [ "$TLS_MODE" = off ]; then
  PUBLIC_URL="http://$SITE_DOMAIN"
  SITE_ADDRESS="http://$SITE_DOMAIN"
  CADDY_TLS=""
else
  PUBLIC_URL="https://$SITE_DOMAIN"
  SITE_ADDRESS="$SITE_DOMAIN"
  if [ "$TLS_MODE" = internal ]; then CADDY_TLS="tls internal"; else CADDY_TLS=""; fi
fi

# Compose profiles every command needs: the local MongoDB service in container mode.
PROFILE_ARGS=()
if [ "$DB_MODE" = container ]; then PROFILE_ARGS=(--profile localdb); fi

COMPOSE_PROJECT="wisestack-$ENVIRONMENT"
export ENVIRONMENT CONFIG_DIR BASE_DIR BACKUP_DIR SITE_DOMAIN DB_MODE TLS_MODE PUBLIC_URL SITE_ADDRESS CADDY_TLS

# env_value <file> <KEY>: value of KEY in a raw env file under CONFIG_DIR.
env_value() { grep -E "^$2=" "$CONFIG_DIR/$1" 2>/dev/null | tail -1 | cut -d= -f2- || true; }

# docker run arguments that reach the database the way the app containers do.
db_net_args() {
  case "$DB_MODE" in
    container) echo "--network ${COMPOSE_PROJECT}_default" ;;
    host) echo "--add-host host.docker.internal:host-gateway" ;;
  esac
}
