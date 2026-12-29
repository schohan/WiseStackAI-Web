#!/usr/bin/env bash
# The secrets an environment can't be rebuilt without, and changing them.
#   secrets.sh <env> passphrase      show the backup passphrase, making one the first time
#   secrets.sh <env> check           compare the copies in your password manager with this server
#   secrets.sh <env> rotate auth     a new BETTER_AUTH_SECRET: signs everyone out
#   secrets.sh <env> rotate keys     a new PROVIDER_CREDENTIALS_KEY: re-encrypts the saved provider keys
#   secrets.sh <env> adopt <folder>  re-encrypt the provider keys of a just restored backup from the key
#                                    in that backup to this server's (deploy/ops restore runs this)
# Usually run through deploy/ops secrets. Guide: docs/runbooks/25-secrets.md
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=environment.sh
. "$SCRIPT_DIR/environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
ACTION="${2:-}" WHAT="${3:-}"
is_environment "$ENVIRONMENT" || { sed -n '2,11p' "$0" >&2; exit 1; }
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"
CONTROL="$CONFIG_DIR/control.env"
umask 077

say() { printf '[secrets] %s\n' "$*"; }
die() { printf '[secrets] ERROR: %s\n' "$*" >&2; exit 1; }
terminal() { [ -t 0 ] && [ -t 1 ] || die "Run this on a terminal: it shows or asks for secrets."; }

# set_control <KEY> <value>: replace one line of control.env in one step, so a cut-off run leaves either
# the old file or the new one. The value goes in as a variable, never on a command line.
set_control() {
  local new="$CONTROL.new"
  KEY="$1" VALUE="$2" awk 'index($0, ENVIRON["KEY"] "=") == 1 { if (!done) print ENVIRON["KEY"] "=" ENVIRON["VALUE"]; done = 1; next } { print }
    END { if (!done) print ENVIRON["KEY"] "=" ENVIRON["VALUE"] }' "$CONTROL" >"$new"
  chmod 600 "$new"
  mv "$new" "$CONTROL"
}

# rekey <old key> <new key>: re-encrypt the saved provider keys in the live database, all or none.
rekey() {
  local net; read -r -a net <<<"$(stack_net_args)"
  DATABASE_URL="$(env_value control.env DATABASE_URL)" OLD_KEY="$1" NEW_KEY="$2" docker run --rm -i ${net[@]+"${net[@]}"} \
    -e DATABASE_URL -e OLD_KEY -e NEW_KEY -e MODE=rekey -w /app --entrypoint node "${IMAGE:?run this through deploy/ops}" \
    --input-type=module - <"$SCRIPT_DIR/../restored-data.mjs"
}

case "$ACTION" in
  passphrase)
    terminal
    if [ ! -s "$PASSPHRASE_FILE" ]; then
      openssl rand -base64 24 | tr -d '/+=' >"$PASSPHRASE_FILE"
      say "Made a backup passphrase. From the next backup on, the settings and secrets are in it, encrypted."
    fi
    say "Save this in your password manager as \"WiseStackAI $ENVIRONMENT backup passphrase\":"
    printf '\n    %s\n\n' "$(cat "$PASSPHRASE_FILE")"
    say "With it and an off-site backup you can rebuild this environment on a new server. Without it the"
    say "settings in the backups can't be opened by anyone. Then run: deploy/ops secrets $ENVIRONMENT check" ;;

  check)
    terminal
    say "Paste each one from your password manager (nothing is shown). Enter alone skips it."
    wrong=0
    for item in "backup passphrase" BETTER_AUTH_SECRET PROVIDER_CREDENTIALS_KEY; do
      if [ "$item" = "backup passphrase" ]; then have="$(cat "$PASSPHRASE_FILE" 2>/dev/null || true)"; else have="$(env_value control.env "$item")"; fi
      if [ -z "$have" ]; then say "$item: MISSING on this server"; wrong=1; continue; fi
      read -r -s -p "[secrets] $item: " given; echo
      if [ -z "$given" ]; then say "$item: skipped"
      elif [ "$given" = "$have" ]; then say "$item: matches"
      else say "$item: DOES NOT MATCH. Replace the one in your password manager"; wrong=1; fi
    done
    exit "$wrong" ;;

  rotate)
    lock_environment "key change"
    case "$WHAT" in
      auth) set_control BETTER_AUTH_SECRET "$(openssl rand -hex 32)"; say "New BETTER_AUTH_SECRET written to $CONTROL" ;;
      keys)
        old="$(env_value control.env PROVIDER_CREDENTIALS_KEY)"
        [ -n "$old" ] || die "$CONTROL has no PROVIDER_CREDENTIALS_KEY."
        # The new key is on disk before anything uses it, so a run that is cut off can be finished by
        # running the same command again: it takes the same new key.
        next="$CONFIG_DIR/next-credentials-key"
        [ -s "$next" ] || openssl rand -base64 32 >"$next"
        rekey "$old" "$(cat "$next")" || die "The saved provider keys and $CONTROL are as they were."
        set_control PROVIDER_CREDENTIALS_KEY "$(cat "$next")"
        rm -f "$next"
        say "New PROVIDER_CREDENTIALS_KEY written to $CONTROL" ;;
      *) die "Rotate what? auth or keys." ;;
    esac ;;

  adopt)
    [ -n "$WHAT" ] || die "adopt needs a backup folder."
    current="$(env_value control.env PROVIDER_CREDENTIALS_KEY)"
    if [ ! -f "$WHAT/config.tar.gz.enc" ]; then
      # An older backup: its key is unknown, so only find out whether this server's key fits.
      rekey "$current" "$current" >/dev/null || die "This backup's provider keys were saved under another PROVIDER_CREDENTIALS_KEY. Put that key in $CONTROL, or enter the provider keys again in Platform Ops."
      exit 0
    fi
    work="$(mktemp -d "$CONFIG_DIR/adopt.XXXXXX")"
    trap 'rm -rf "$work"' EXIT
    [ -s "$PASSPHRASE_FILE" ] && decrypt_config "$WHAT" "$work" || die "The backup passphrase doesn't open this backup's settings, so its provider keys can't be checked. See docs/runbooks/25-secrets.md."
    old="$(grep -E '^PROVIDER_CREDENTIALS_KEY=' "$work/control.env" | tail -1 | cut -d= -f2- || true)"
    [ "$old" = "$current" ] || say "The backup used another PROVIDER_CREDENTIALS_KEY: moving its provider keys to this server's"
    rekey "$old" "$current" ;;

  *) sed -n '2,11p' "$0" >&2; exit 1 ;;
esac
