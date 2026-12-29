#!/usr/bin/env bash
# Set up, or update, one WiseStackAI environment on this server, from one settings file.
#
#   bash ~/wisestack-setup/setup.sh [settings file]     default: setup.conf beside this script
#
# The folder ~/wisestack-setup holds this script, provision.sh and environment.sh (from deploy/vps/) and
# setup.conf (from setup.conf.example). After the first run the folder's scripts update themselves.
# Run it as the user who will run the stack (with sudo rights), or as root on a fresh server.
# Without a settings file it writes a template to fill in. Safe to rerun: each run does what is still
# missing, writes the stack's settings from the file again, and releases GIT_REF's latest commit.
# It stops and says what to do when it needs you (a deploy key to add, a setting to fix).
# Guide: docs/runbooks/21-set-up-a-server.md. Template: deploy/server/setup.conf.example.
set -euo pipefail

say() { printf '\n[setup] %s\n' "$*"; }
note() { printf '[setup] %s\n' "$*"; }
die() { printf '\n[setup] STOPPED: %s\n' "$*" >&2; exit 1; }

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/$(basename "${BASH_SOURCE[0]}")"
CONF="${1:-}"

# ---- the settings file ----------------------------------------------------------

if [ -z "$CONF" ]; then
  CONF="$HERE/setup.conf"
  if [ ! -f "$CONF" ]; then
    [ -f "$HERE/setup.conf.example" ] || die "No settings: put setup.conf next to $SCRIPT (template: deploy/server/setup.conf.example)."
    (umask 077; cp "$HERE/setup.conf.example" "$CONF")
    die "Wrote a template to $CONF. Fill it in, then run: bash $SCRIPT"
  fi
fi
[ -f "$CONF" ] || die "No settings file at $CONF."
CONF="$(cd "$(dirname "$CONF")" && pwd)/$(basename "$CONF")"

# conf <KEY> [default]: the value in the settings file (everything after the first =), or the default.
conf() {
  local value
  value="$(grep -E "^$1=" "$CONF" | tail -1 | cut -d= -f2- || true)"
  value="${value%$'\r'}"
  printf '%s' "${value:-${2:-}}"
}
need() { [ -n "$(conf "$1")" ] || die "Set $1 in $CONF."; }

case "$(stat -c %a "$CONF" 2>/dev/null || stat -f %Lp "$CONF")" in
  600|400) ;;
  *) chmod 600 "$CONF"; note "Made $CONF readable by you only: it holds keys." ;;
esac

ENVIRONMENT="$(conf ENVIRONMENT staging)"
case "$ENVIRONMENT" in dev|test|staging|production) ;; *) die "ENVIRONMENT must be dev, test, staging or production." ;; esac
GIT_REF="$(conf GIT_REF main)"
need REPO_URL; need SITE_DOMAIN; need UPLOADS_BUCKET; need SUPERADMIN_EMAIL
REPO_URL="$(conf REPO_URL)"
case "$REPO_URL" in *OWNER/REPO*) die "Set REPO_URL in $CONF to your repository." ;; esac

# provision.sh and environment.sh: from the checkout once there is one, before that from beside this script.
provision_dir() {
  local dir
  for dir in "${CHECKOUT:-/nonexistent}/deploy/vps" "$HERE"; do
    if [ -f "$dir/provision.sh" ] && [ -f "$dir/environment.sh" ]; then printf '%s' "$dir"; return; fi
  done
  die "Put provision.sh and environment.sh (from deploy/vps/) next to $SCRIPT: see the guide."
}

# ---- root on a fresh server: provision, then carry on as the deploy user ----------

if [ "$(id -u)" -eq 0 ]; then
  user="$(conf DEPLOY_USER wisestack)"
  [ "$user" != root ] || die "DEPLOY_USER can't be root."
  say "Running as root: preparing the server for $user, then continuing as $user"
  FIREWALL="$(conf FIREWALL 1)" bash "$(provision_dir)/provision.sh" "$ENVIRONMENT" "$user"
  home="$(getent passwd "$user" | cut -d: -f6)"
  dest="$home/wisestack-setup"
  install -d -m 700 -o "$user" -g "$user" "$dest"
  for f in setup.sh provision.sh environment.sh; do install -m 700 -o "$user" -g "$user" "$HERE/$f" "$dest/$f"; done
  install -m 600 -o "$user" -g "$user" "$CONF" "$dest/setup.conf"
  if [ -f "$CONF.app.env" ]; then install -m 600 -o "$user" -g "$user" "$CONF.app.env" "$dest/setup.conf.app.env"; fi
  note "Settings copied to $dest/setup.conf: change them there from now on."
  exec sudo -iu "$user" bash "$dest/setup.sh" "$dest/setup.conf"
fi

USER_NAME="$(id -un)"
if [ -n "$(conf DEPLOY_USER)" ] && [ "$(conf DEPLOY_USER)" != "$USER_NAME" ]; then
  die "Run this as $(conf DEPLOY_USER) (DEPLOY_USER), not $USER_NAME."
fi
WISESTACK_HOME="${WISESTACK_HOME:-$HOME/wisestack}"
BASE="$WISESTACK_HOME/$ENVIRONMENT"
CONFIG="$BASE/config"
CHECKOUT="$BASE/setup-source"

# ---- 1. the server ----------------------------------------------------------------

say "1/7 Server"
if [ ! -d "$CONFIG" ] || ! command -v docker >/dev/null 2>&1; then
  note "Preparing the server (asks for your sudo password): Docker if missing, swap, security updates, folders"
  sudo FIREWALL="$(conf FIREWALL 0)" bash "$(provision_dir)/provision.sh" "$ENVIRONMENT" "$USER_NAME"
fi
if ! docker info >/dev/null 2>&1; then
  # Just added to the docker group: this login doesn't have it yet.
  if grep -qw docker <<<"$(id -nG "$USER_NAME")" && [ -z "${SETUP_SG:-}" ]; then
    note "Picking up the docker group"
    exec sg docker -c "SETUP_SG=1 bash '$SCRIPT' '$CONF'"
  fi
  die "Docker isn't reachable as $USER_NAME. Is it running (docker info)?"
fi
note "Docker $(docker version --format '{{.Server.Version}}'), folder $BASE"
if grep -qE "^wisestack-$ENVIRONMENT-(control|execution)-1$" <<<"$(docker ps -a --format '{{.Names}}')"; then
  die "An older WiseStackAI $ENVIRONMENT is still here. Retire it first: docs/runbooks/21-set-up-a-server.md, \"Retire an older install\"."
fi

# ---- 2. access to the code --------------------------------------------------------

say "2/7 Access to the code"
git_url="$REPO_URL"
key=""
case "$REPO_URL" in
  git@github.com:*)
    # A key for this server and environment only, used for this repository only.
    key="$HOME/.ssh/wisestack-$ENVIRONMENT-deploy"
    alias_host="github.com-wisestack-$ENVIRONMENT"
    mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
    [ -f "$key" ] || ssh-keygen -q -t ed25519 -N "" -C "wisestack $ENVIRONMENT deploy key on $(hostname)" -f "$key"
    if ! grep -q "^Host $alias_host\$" "$HOME/.ssh/config" 2>/dev/null; then
      printf '\nHost %s\n  HostName github.com\n  User git\n  IdentityFile %s\n  IdentitiesOnly yes\n  StrictHostKeyChecking accept-new\n' \
        "$alias_host" "$key" >> "$HOME/.ssh/config"
      chmod 600 "$HOME/.ssh/config"
    fi
    git_url="git@$alias_host:${REPO_URL#git@github.com:}"
    ;;
esac
if ! GIT_TERMINAL_PROMPT=0 git ls-remote --heads "$git_url" >/dev/null 2>&1; then
  if [ -n "$key" ]; then
    repo="${REPO_URL#git@github.com:}"; repo="${repo%.git}"
    printf '\n[setup] This server can'\''t read the repository yet. Add its deploy key once:\n\n'
    printf '  1. Open https://github.com/%s/settings/keys/new\n' "$repo"
    printf '  2. Title: wisestack %s on %s\n' "$ENVIRONMENT" "$(hostname)"
    printf '  3. Key: this one line\n\n%s\n\n' "$(cat "$key.pub")"
    printf '  4. Leave "Allow write access" off, and press "Add key".\n\nThen run this again: bash %s %s\n' "$SCRIPT" "$CONF"
    exit 2
  fi
  die "Can't read $REPO_URL as $USER_NAME. Check the address and this user's access."
fi
note "Repository readable"

# The scripts setup.sh calls, at GIT_REF. Releases keep their own copy (~/wisestack/<env>/repo).
[ -d "$CHECKOUT/.git" ] || git clone -q "$git_url" "$CHECKOUT"
git -C "$CHECKOUT" remote set-url origin "$git_url"
git -C "$CHECKOUT" fetch -q --tags --prune origin
target="$(git -C "$CHECKOUT" rev-parse --verify -q "origin/$GIT_REF^{commit}" || git -C "$CHECKOUT" rev-parse --verify -q "$GIT_REF^{commit}")" \
  || die "GIT_REF=$GIT_REF is not a branch, tag or commit of the repository."
git -C "$CHECKOUT" checkout -q --detach "$target"
note "Using $GIT_REF at ${target:0:12}"

# Carry on with this commit's own setup.sh, so the steps always match the code.
if [ -z "${SETUP_CURRENT:-}" ] && ! cmp -s "$SCRIPT" "$CHECKOUT/deploy/server/setup.sh"; then
  note "Continuing with setup.sh from ${target:0:12} (also copied to $SCRIPT)"
  cp "$CHECKOUT/deploy/server/setup.sh" "$SCRIPT" 2>/dev/null || true
  SETUP_CURRENT=1 exec bash "$CHECKOUT/deploy/server/setup.sh" "$CONF"
fi
OPS="$CHECKOUT/deploy/ops"

# ---- 3. the stack's settings -------------------------------------------------------

say "3/7 Settings in $CONFIG"
mkdir -p "$CONFIG" && chmod 700 "$CONFIG"
# kept <file> <KEY>: a value made on an earlier run, kept so that secrets and logins don't change.
kept() { grep -E "^$2=" "$CONFIG/$1" 2>/dev/null | tail -1 | cut -d= -f2- || true; }
MADE=()

DB_MODE="$(conf DB_MODE container)"
case "$DB_MODE" in
  container) DATABASE_URL="$(conf DATABASE_URL "mongodb://mongo:27017/wisestack_$ENVIRONMENT?directConnection=true")" ;;
  atlas|host) need DATABASE_URL; DATABASE_URL="$(conf DATABASE_URL)" ;;
  *) die "DB_MODE must be container or atlas." ;;
esac
auth_secret="$(kept control.env BETTER_AUTH_SECRET)"
if [ -z "$auth_secret" ]; then auth_secret="$(openssl rand -hex 32)"; MADE+=(BETTER_AUTH_SECRET); fi
credentials_key="$(kept control.env PROVIDER_CREDENTIALS_KEY)"
if [ -z "$credentials_key" ]; then credentials_key="$(openssl rand -base64 32)"; MADE+=(PROVIDER_CREDENTIALS_KEY); fi
password="$(conf SUPERADMIN_PASSWORD)"
[ -n "$password" ] || password="$(kept bootstrap.env SUPERADMIN_PASSWORD)"
if [ -z "$password" ]; then password="$(openssl rand -base64 18 | tr -d '/+=')"; MADE+=(SUPERADMIN_PASSWORD); fi

if [ ! -s "$CONFIG/backup-passphrase" ]; then
  (umask 077; openssl rand -base64 24 | tr -d '/+=' > "$CONFIG/backup-passphrase")
  MADE+=(backup-passphrase)
fi

# line <KEY> <value>: KEY=value, or nothing when the value is empty.
line() { if [ -n "$2" ]; then printf '%s=%s\n' "$1" "$2"; fi; }
umask 077
NEW="$(mktemp -d "$CONFIG/new.XXXXXX")"
{
  echo "# Written by deploy/server/setup.sh from $CONF. Change that file, not this one."
  line SITE_DOMAIN "$(conf SITE_DOMAIN)"
  line TLS_MODE "$(conf TLS_MODE internal)"
  line DB_MODE "$DB_MODE"
  line STORAGE_MODE external
  line REPO_URL "$git_url"
  line WEB_REPLICAS "$(conf WEB_REPLICAS 1)"
  line WORKER_REPLICAS "$(conf WORKER_REPLICAS 1)"
  line KEEP_RELEASES "$(conf KEEP_RELEASES 3)"
  line BACKUP_BEFORE_RELEASE 1
  line BACKUP_KEEP "$(conf BACKUP_KEEP 14)"
  line MONITORING "$(conf MONITORING 0)"
  # So that backups hold the settings file too, encrypted.
  line SETUP_CONF "$CONF"
} > "$NEW/deploy.env"
{
  echo "# Written by deploy/server/setup.sh from $CONF (and its .app.env). Change those, not this one."
  line DATABASE_URL "$DATABASE_URL"
  echo "# Made on the first run and kept. Save both in your password manager: losing them signs everyone"
  echo "# out, or loses saved provider keys."
  line BETTER_AUTH_SECRET "$auth_secret"
  line PROVIDER_CREDENTIALS_KEY "$credentials_key"
  line FILE_STORAGE_PROVIDER s3
  line FILE_STORAGE_S3_BUCKET "$(conf UPLOADS_BUCKET)"
  line FILE_STORAGE_S3_ENDPOINT "$(conf UPLOADS_ENDPOINT)"
  line FILE_STORAGE_S3_FORCE_PATH_STYLE "$(conf UPLOADS_FORCE_PATH_STYLE)"
  line AWS_REGION "$(conf UPLOADS_REGION auto)"
  line AWS_ACCESS_KEY_ID "$(conf UPLOADS_ACCESS_KEY_ID)"
  line AWS_SECRET_ACCESS_KEY "$(conf UPLOADS_SECRET_ACCESS_KEY)"
  line INFERENCE_MODE "$(conf INFERENCE_MODE mock)"
  line OPENROUTER_API_KEY "$(conf OPENROUTER_API_KEY)"
  if [ -f "$CONF.app.env" ]; then echo "# From $CONF.app.env"; grep -vE '^[[:space:]]*(#|$)' "$CONF.app.env" || true; fi
} > "$NEW/control.env"
{
  line SUPERADMIN_EMAIL "$(conf SUPERADMIN_EMAIL)"
  line SUPERADMIN_NAME "$(conf SUPERADMIN_NAME Superadmin)"
  line SUPERADMIN_PASSWORD "$password"
} > "$NEW/bootstrap.env"
if [ -n "$(conf BACKUP_BUCKET)" ]; then
  need BACKUP_ACCESS_KEY_ID; need BACKUP_SECRET_ACCESS_KEY
  {
    line BACKUP_S3_BUCKET "$(conf BACKUP_BUCKET)"
    line BACKUP_S3_ENDPOINT "$(conf BACKUP_ENDPOINT)"
    line AWS_REGION "$(conf BACKUP_REGION auto)"
    line AWS_ACCESS_KEY_ID "$(conf BACKUP_ACCESS_KEY_ID)"
    line AWS_SECRET_ACCESS_KEY "$(conf BACKUP_SECRET_ACCESS_KEY)"
  } > "$NEW/backup.env"
fi
if [ "$(conf MONITORING 0)" = 1 ]; then
  for k in GRAFANA_LOGS_URL GRAFANA_LOGS_USER GRAFANA_METRICS_URL GRAFANA_METRICS_USER GRAFANA_PUSH_TOKEN; do
    need "$k"; line "$k" "$(conf "$k")"
  done > "$NEW/monitoring.env"
fi
for f in deploy control bootstrap backup monitoring; do
  if [ -f "$NEW/$f.env" ]; then
    if ! cmp -s "$NEW/$f.env" "$CONFIG/$f.env"; then mv "$NEW/$f.env" "$CONFIG/$f.env"; note "wrote $f.env"; fi
  elif [ -f "$CONFIG/$f.env" ]; then
    mv "$CONFIG/$f.env" "$CONFIG/$f.env.unused"; note "$f.env is no longer in the settings file: moved to $f.env.unused"
  fi
done
rm -rf "${NEW:?}"
umask 022

# ---- 4. checks --------------------------------------------------------------------

say "4/7 Checks"
if ! "$OPS" check "$ENVIRONMENT" > "$BASE/check.log" 2>&1; then
  grep -E "FAIL|WARN" "$BASE/check.log" || true
  die "Fix the FAIL lines above in $CONF, then run this again (whole report: $BASE/check.log)."
fi
grep -E "WARN" "$BASE/check.log" || true
note "$(tail -1 "$BASE/check.log")"

# ---- 5. release ---------------------------------------------------------------------

say "5/7 Release"
current=""
if [ -L "$BASE/current" ]; then current="$(basename "$(readlink "$BASE/current")")"; fi
# The site's address is built into the image, so a new one needs a build even when the commit is live.
tls="$(conf TLS_MODE internal)"
if [ "$tls" = off ]; then url="http://$(conf SITE_DOMAIN)"; else url="https://$(conf SITE_DOMAIN)"; fi
built_url="$(docker image inspect -f '{{index .Config.Labels "wisestack.public-url"}}' "wisestack:$ENVIRONMENT-$current" 2>/dev/null || true)"
if [ "$current" = "${target:0:12}" ] && [ "$built_url" = "$url" ]; then
  note "${target:0:12} is already live: applying the settings"
  "$BASE/current/deploy/vps/release.sh" "$ENVIRONMENT" --compose up -d --remove-orphans --wait --wait-timeout 300 >/dev/null
else
  if [ "$current" = "${target:0:12}" ]; then
    note "${target:0:12} is already live, but built for ${built_url:-another address}: rebuilding it for $url. This takes several minutes."
  else
    note "Releasing ${target:0:12}. The first release builds the image and takes several minutes."
  fi
  # Step 4 ran the same checks.
  SKIP_CHECK_ENV=1 "$OPS" release "$ENVIRONMENT" "$target"
fi
OPS="$BASE/current/deploy/ops"

# ---- 6. backups -----------------------------------------------------------------------

say "6/7 Backups"
schedule="$(conf BACKUP_SCHEDULE)"
if [ -n "$schedule" ]; then
  "$OPS" backup "$ENVIRONMENT" --schedule "$schedule"
  if [ -z "$(ls -A "$WISESTACK_HOME/backups/$ENVIRONMENT" 2>/dev/null)" ]; then
    note "Taking the first backup now"
    "$OPS" backup "$ENVIRONMENT"
  fi
else
  { crontab -l 2>/dev/null | grep -vF "deploy/ops backup $ENVIRONMENT" || true; } | crontab -
  note "BACKUP_SCHEDULE is empty: no nightly backup."
fi

# ---- 7. alerts ---------------------------------------------------------------------------

say "7/7 Alerts"
grafana="$(conf GRAFANA_URL)"
if [ "$(conf MONITORING 0)" != 1 ]; then note "MONITORING=0: nothing is sent, so no alerts."
elif [ -z "$grafana" ]; then note "Set GRAFANA_URL to load the alerts."
else
  # Loaded again only when the alerts, the off-site setting or the address change.
  stamp="$( (cat "$CHECKOUT/deploy/monitoring/alerts.mjs"; conf BACKUP_BUCKET; echo "$grafana") | cksum | cut -d' ' -f1)"
  if [ "$(cat "$BASE/alerts.loaded" 2>/dev/null)" = "$stamp" ]; then note "Alerts already loaded in $grafana."
  elif [ -t 0 ]; then
    if "$OPS" alerts "$ENVIRONMENT" "$grafana"; then echo "$stamp" > "$BASE/alerts.loaded"; fi
  else note "Run this on a terminal to load the alerts: it asks for a Grafana token."; fi
fi

# ---- done --------------------------------------------------------------------------------

if [ "$tls" = internal ]; then
  docker exec "wisestack-$ENVIRONMENT-gateway-1" cat /data/caddy/pki/authorities/local/root.crt > "$BASE/root.crt" 2>/dev/null || true
fi
say "Done: $ENVIRONMENT runs ${target:0:12} at $url"
"$OPS" status "$ENVIRONMENT" | grep -E "^readiness:" || true
if [ "${#MADE[@]}" -gt 0 ]; then
  note "Made on this run and kept in $CONFIG: ${MADE[*]}."
fi
case " ${MADE[*]-} " in
  *" backup-passphrase "*)
    note "Save the backup passphrase in your password manager: $(cat "$CONFIG/backup-passphrase")"
    note "It opens the settings and secrets kept in each backup. See it again: $OPS secrets $ENVIRONMENT passphrase" ;;
esac
case " ${MADE[*]-} " in
  *" SUPERADMIN_PASSWORD "*) note "First sign-in: $(conf SUPERADMIN_EMAIL) with password $password (shown once; change it after signing in)." ;;
esac
if [ "$tls" = internal ]; then note "Each device must trust $BASE/root.crt once: see the guide."; fi
if [ -n "${SETUP_SG:-}" ]; then note "You were just added to the docker group: log out and back in before using docker or deploy/ops yourself."; fi
