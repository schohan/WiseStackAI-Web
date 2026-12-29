#!/usr/bin/env bash
# Get a lost server's settings back from its off-site backup, on the new server, before setup.sh.
#   bash ~/wisestack-setup/recover.sh <env>
# Needs only what survives the old server: the backups bucket with a key for it, and the backup
# passphrase from your password manager. It asks for them, and stores nothing it was given except in
# the settings files. Writes ~/wisestack-setup/setup.conf and ~/wisestack/<env>/config/, and never
# replaces ones that are there. Guide: docs/runbooks/27-rebuild-a-lost-server.md
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/$(basename "${BASH_SOURCE[0]}")"
say() { printf '[recover] %s\n' "$*"; }
die() { printf '[recover] STOPPED: %s\n' "$*" >&2; exit 1; }
ENVIRONMENT="${1:-}"
case "$ENVIRONMENT" in dev|test|staging|production) ;; *) die "Usage: bash $SCRIPT <dev|test|staging|production>" ;; esac
[ "$(id -u)" -ne 0 ] || [ "${RECOVER_AS_ROOT:-0}" = 1 ] || die "Run this as the user who will run the stack, not as root."
command -v docker >/dev/null 2>&1 || die "Install Docker first: sudo FIREWALL=0 bash $HERE/provision.sh $ENVIRONMENT $(id -un)"
if ! docker info >/dev/null 2>&1; then
  if grep -qw docker <<<"$(id -nG "$(id -un)")" && [ -z "${RECOVER_SG:-}" ]; then exec sg docker -c "RECOVER_SG=1 bash '$SCRIPT' '$ENVIRONMENT'"; fi
  die "Docker isn't reachable as $(id -un)."
fi
CONFIG="${WISESTACK_HOME:-$HOME/wisestack}/$ENVIRONMENT/config"
[ ! -e "$CONFIG/control.env" ] || die "$CONFIG already has settings. Nothing was changed."
[ ! -e "$HERE/setup.conf" ] || die "$HERE/setup.conf already exists. Nothing was changed. Move it away if it is an unfilled template."

ask() { # ask <variable> <question> [default]
  local answer; read -r -p "[recover] $2${3:+ [$3]}: " answer; printf -v "$1" '%s' "${answer:-${3:-}}"
}
ask_hidden() { local answer; read -r -s -p "[recover] $2 (hidden): " answer; echo; printf -v "$1" '%s' "$answer"; }
ask BUCKET "Backups bucket"
ask ENDPOINT "Its endpoint (a dash for AWS S3)" https://t3.storage.dev
[ "$ENDPOINT" != - ] || ENDPOINT=""
ask REGION "Its region" auto
ask PREFIX "Folder inside the bucket, ending in / (usually none)"
ask KEY_ID "Access key ID for that bucket"
ask_hidden SECRET "Secret access key"
ask_hidden PASSPHRASE "Backup passphrase, from your password manager"
[ -n "$BUCKET" ] && [ -n "$KEY_ID" ] && [ -n "$SECRET" ] && [ -n "$PASSPHRASE" ] || die "The bucket, key ID, secret and passphrase are all needed."

umask 077
WORK="$(mktemp -d "$HERE/recover.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
export AWS_ACCESS_KEY_ID="$KEY_ID" AWS_SECRET_ACCESS_KEY="$SECRET" AWS_DEFAULT_REGION="$REGION"
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
s3() {
  # shellcheck disable=SC2086  # optional extra docker arguments
  docker run --rm --user "$(id -u):$(id -g)" ${OPS_DOCKER_ARGS:-} -e HOME=/tmp -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION \
    -e AWS_REQUEST_CHECKSUM_CALCULATION -e AWS_RESPONSE_CHECKSUM_VALIDATION --add-host host.docker.internal:host-gateway \
    -v "$WORK:/work" "${AWS_CLI_IMAGE:-amazon/aws-cli:2.43.7}" ${ENDPOINT:+--endpoint-url "$ENDPOINT"} s3 "$@"
}
REMOTE="s3://$BUCKET/$PREFIX$ENVIRONMENT"
say "Looking in $REMOTE/"
s3 ls --recursive "$REMOTE/" >"$WORK/all" || die "Can't list the bucket, or it has no $ENVIRONMENT backups."
# The archive is uploaded last: a folder with both files is complete.
names() { sed -nE "s|.*/([0-9]{8}T[0-9]{6}Z)/$1\$|\\1|p" "$WORK/all" | sort; }
NAME="$(comm -12 <(names 'config\.tar\.gz\.enc') <(names 'control\.archive\.gz') | tail -1)"
[ -n "$NAME" ] || die "No $ENVIRONMENT backup there holds the settings. Fill in setup.conf by hand (docs/runbooks/21-set-up-a-server.md) and take BETTER_AUTH_SECRET and PROVIDER_CREDENTIALS_KEY from your password manager."
s3 cp --only-show-errors "$REMOTE/$NAME/config.tar.gz.enc" /work/config.tar.gz.enc

printf '%s\n' "$PASSPHRASE" >"$WORK/passphrase"
mkdir "$WORK/config"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$WORK/passphrase" -in "$WORK/config.tar.gz.enc" 2>/dev/null |
  tar -xz -C "$WORK/config" 2>/dev/null || die "That passphrase doesn't open the settings in $NAME. Nothing was changed."
[ -f "$WORK/config/control.env" ] || die "The settings in $NAME have no control.env."

mkdir -p "$CONFIG"; chmod 700 "$CONFIG"
for f in "$WORK"/config/*; do
  name="$(basename "$f")"
  case "$name" in
    deploy.env|control.env|bootstrap.env|backup.env|monitoring.env) cp "$f" "$CONFIG/$name" ;;
    *.app.env) cp "$f" "$HERE/setup.conf.app.env" ;;
    *.env|*.unused) ;;
    *) cp "$f" "$HERE/setup.conf" ;;
  esac
done
cp "$WORK/passphrase" "$CONFIG/backup-passphrase"
say "Settings from $NAME are back in $CONFIG"
if [ -f "$HERE/setup.conf" ]; then
  say "Next: check SITE_DOMAIN in $HERE/setup.conf, then run: bash $HERE/setup.sh"
else say "That server wasn't set up with setup.sh. Next: deploy/vps/README.md, from step 6."; fi
say "Then bring the data back: deploy/ops offsite $ENVIRONMENT fetch $NAME, and deploy/ops restore $ENVIRONMENT $NAME"
