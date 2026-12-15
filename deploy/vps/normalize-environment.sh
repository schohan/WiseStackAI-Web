# Maps short environment names to the canonical ones used for folders and image tags.
#   stage → staging,  prod → production. Everything else is left as given (local, staging, …).
# shellcheck shell=bash
normalize_environment() {
  case "$1" in
    stage) printf '%s\n' staging ;;
    prod) printf '%s\n' production ;;
    *) printf '%s\n' "$1" ;;
  esac
}
