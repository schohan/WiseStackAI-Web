# Environment names and where each environment's settings live. Sourced by deploy/ops,
# scripts/initdb and deploy/vps/*.sh.
# shellcheck shell=bash
#
#   dev (also local)   test (also e2e)   staging (also stage)   production (also prod)
#
# Each environment has three settings files (templates in deploy/vps/env/):
#   deploy.env (how the stack runs), control.env (the app's settings), bootstrap.env (first superadmin)
# They live in the first of:
#   $CONFIG_DIR                          when set
#   ~/wisestack/<env>/config/            a server (provision.sh creates it; WISESTACK_HOME moves ~/wisestack)
#   <checkout>/deploy/.local/<env>/      a laptop (deploy/ops init <env> creates it; git-ignored)

normalize_environment() {
  case "$1" in
    local|dev|development) printf '%s\n' dev ;;
    e2e|test) printf '%s\n' test ;;
    stage|staging) printf '%s\n' staging ;;
    prod|production) printf '%s\n' production ;;
    *) printf '%s\n' "$1" ;;
  esac
}

is_environment() { case "$1" in dev|test|staging|production) return 0 ;; *) return 1 ;; esac; }

# shellcheck disable=SC2034  # used by the scripts that source this file
ENVIRONMENT_NAMES="dev|local, test|e2e, staging|stage or production|prod"

# environment_config_dir <env> <checkout-dir>: the folder holding that environment's settings.
environment_config_dir() {
  if [ -n "${CONFIG_DIR:-}" ]; then printf '%s\n' "$CONFIG_DIR"; return; fi
  local server="${WISESTACK_HOME:-$HOME/wisestack}/$1/config"
  if [ -d "$server" ]; then printf '%s\n' "$server"; else printf '%s\n' "$2/deploy/.local/$1"; fi
}

# read_env_file <file>: export every KEY=value line of a raw env file (no quotes, no `export`;
# values may contain spaces). Comments and blank lines are skipped.
read_env_file() {
  local line
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in ''|'#'*) continue ;; *=*) export "${line?}" ;; esac
  done < "$1"
}
