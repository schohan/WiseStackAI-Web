#!/usr/bin/env bash
# Prove that a backup can be restored, without touching the live environment.
#   rehearse.sh <env> [<backup name or folder>] [--local]     (usually: deploy/ops rehearse <env>)
# With no name: the newest off-site copy when there is an off-site bucket, else (or with --local) the
# newest on this host. It restores into a throwaway MongoDB on a Docker network of its own with no way
# out, starts this release's web app on that copy, checks the result, and deletes all of it again.
# The live database is only read, to compare document counts; the uploads bucket isn't used at all.
# Exit status: 0 when every check passed. Report: ~/wisestack/<env>/rehearsals/.
# Guide: docs/runbooks/23-rehearse-a-restore.md
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=environment.sh
. "$SCRIPT_DIR/environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
is_environment "$ENVIRONMENT" || { echo "Usage: $0 <env> [<backup name or folder>] [--local]   env: $ENVIRONMENT_NAMES" >&2; exit 1; }
shift
CHOICE="" LOCAL=0
for arg in "$@"; do
  case "$arg" in
    --local) LOCAL=1 ;;
    -*) echo "[rehearse] Unknown option '$arg' (--local)." >&2; exit 1 ;;
    *) CHOICE="$arg" ;;
  esac
done
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"
: "${IMAGE:?run this through deploy/ops rehearse}"
MONGO_TOOLS_IMAGE="${MONGO_TOOLS_IMAGE:-mongo:7}"
DATABASE="wisestack_$ENVIRONMENT"

NAME="wisestack-rehearsal-$ENVIRONMENT"
MONGO="$NAME-mongo" WEB="$NAME-web"
COPY_URL="mongodb://$MONGO:27017/$DATABASE?directConnection=true"

umask 077
mkdir -p "$BASE_DIR/rehearsals"
STARTED="$(date +%s)"
REPORT="$BASE_DIR/rehearsals/$(date -u +%Y%m%dT%H%M%SZ).txt"
WORK=""
FAILS=0 WARNS=0
say() { printf '%s\n' "$*" | tee -a "$REPORT"; }
step() { say ""; say "== $*"; }
pass() { say "  PASS  $*"; }
warn() { WARNS=$((WARNS + 1)); say "  WARN  $*"; }
fail() { FAILS=$((FAILS + 1)); say "  FAIL  $*"; }
result() { case "$1" in "PASS "*) pass "${1#PASS }" ;; "WARN "*) warn "${1#WARN }" ;; "FAIL "*) fail "${1#FAIL }" ;; *) say "        $1" ;; esac; }

remove_copy() {
  docker rm -fv "$WEB" "$MONGO" >/dev/null 2>&1 || true
  docker network rm "$NAME" >/dev/null 2>&1 || true
}
finish() {
  local status=$?
  remove_copy
  if [ -n "$WORK" ]; then rm -rf "$WORK"; fi
  if [ "$status" -ne 0 ] && [ -z "${VERDICT:-}" ]; then
    say ""; say "RESULT: FAILED. The rehearsal stopped early. The live $ENVIRONMENT wasn't changed. Report: $REPORT"
  fi
}
# live_state: which of the environment's containers run, and since when.
live_state() {
  docker ps -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" |
    while read -r id; do docker inspect -f '{{.Name}} {{.State.StartedAt}}' "$id"; done | sort
}

# One at a time, and it waits for a running backup or release. A copy left by one that was cut off
# (a power cut, say) is removed here.
lock_environment rehearsal 600
trap finish EXIT
trap 'exit 130' INT TERM
remove_copy
rm -rf "$BASE_DIR"/rehearsal.??????
WORK="$(mktemp -d "$BASE_DIR/rehearsal.XXXXXX")"

say "Restore rehearsal: $ENVIRONMENT on $(hostname), $(date)"
say "Everything happens on a throwaway copy. The live $ENVIRONMENT keeps running."
LIVE_BEFORE="$(live_state)"

step "1/6 Choose a backup"
free_gb=$(df -Pk "$BASE_DIR" | awk 'NR==2 {print int($4/1048576)}')
[ "$free_gb" -ge 5 ] || { fail "Only $free_gb GB free on this disk; the copy needs at least 5"; exit 1; }
OFFSITE=0
if [ "$LOCAL" = 0 ] && [ -n "$(env_value backup.env BACKUP_S3_BUCKET)" ]; then OFFSITE=1; fi
case "$CHOICE" in
  */*) SRC="${CHOICE%/}" ;;
  *)
    if [ -z "$CHOICE" ]; then
      # Into a variable first: a failed listing must stop here, not look like an empty list.
      if [ "$OFFSITE" = 1 ]; then names="$("$SCRIPT_DIR/offsite.sh" "$ENVIRONMENT" list)"; CHOICE="$(tail -1 <<<"$names")"
      else names="$(finished_backups)"; CHOICE="$(head -1 <<<"$names")"; fi
      [ -n "$CHOICE" ] || { fail "There is no backup yet: deploy/ops backup $ENVIRONMENT"; exit 1; }
    fi
    if [ "$OFFSITE" = 1 ]; then
      say "        Downloading $CHOICE from the off-site bucket"
      "$SCRIPT_DIR/offsite.sh" "$ENVIRONMENT" fetch "$CHOICE" "$WORK" >"$WORK/fetch.log" 2>&1 || { cat "$WORK/fetch.log" >&2; fail "Couldn't download $CHOICE"; exit 1; }
      SRC="$WORK/$CHOICE"
    else SRC="$BACKUP_DIR/$ENVIRONMENT/$CHOICE"; fi ;;
esac
verify_backup "$SRC" 2>"$WORK/verify.log" >"$WORK/verify.note" || { fail "$(cat "$WORK/verify.log")"; exit 1; }
SRC="$(cd "$SRC" && pwd)"
if [ "$OFFSITE" = 1 ] && [ "$SRC" = "$WORK/$CHOICE" ]; then where="the off-site bucket"; else where="this server"; fi
if [ -s "$WORK/verify.note" ]; then pass "$(basename "$SRC") from $where unpacks to its end (too old to have checksums)"
else pass "$(basename "$SRC") from $where is complete and matches its checksums"; fi

step "2/6 Settings and secrets in the backup"
KEY="$(env_value control.env PROVIDER_CREDENTIALS_KEY)"
if [ ! -f "$SRC/config.tar.gz.enc" ]; then
  warn "This backup doesn't hold the settings and secrets. If this server were lost you would need BETTER_AUTH_SECRET and PROVIDER_CREDENTIALS_KEY from your password manager. Fix: docs/runbooks/25-secrets.md"
elif [ ! -s "$PASSPHRASE_FILE" ] || ! decrypt_config "$SRC" "$WORK/config"; then
  fail "The settings are in the backup, but this server's backup passphrase doesn't open them"
else
  key="$(grep -E '^PROVIDER_CREDENTIALS_KEY=' "$WORK/config/control.env" | tail -1 | cut -d= -f2- || true)"
  if [ -z "$key" ]; then fail "The settings opened, but have no PROVIDER_CREDENTIALS_KEY"
  else
    KEY="$key"
    pass "The backup passphrase opens the settings, and both secrets are there"
  fi
fi

step "3/6 Restore the database into a throwaway MongoDB"
# --internal: nothing on this network can reach the live stack, the host's network or the internet.
docker network create --internal "$NAME" >/dev/null
docker run -d --name "$MONGO" --network "$NAME" --memory 1g "$MONGO_TOOLS_IMAGE" \
  --replSet rs0 --bind_ip_all --wiredTigerCacheSizeGB 0.25 >/dev/null
ready=0
for _ in $(seq 1 60); do
  if docker exec "$MONGO" mongosh --quiet --eval "try { rs.status() } catch (e) { rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '$MONGO:27017' }] }) } db.hello().isWritablePrimary || quit(1)" >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
[ "$ready" = 1 ] || { docker logs --tail 5 "$MONGO" >&2; fail "The throwaway MongoDB didn't start"; exit 1; }
# This container knows only the throwaway database's address: the live one is in no file or variable here.
if docker run --rm --user "$(id -u):$(id -g)" --network "$NAME" -v "$SRC:/backup:ro" "$MONGO_TOOLS_IMAGE" \
  mongorestore --uri "$COPY_URL" --stopOnError --gzip --archive=/backup/control.archive.gz >"$WORK/restore.log" 2>&1; then
  pass "$(grep -oE '[0-9]+ document\(s\) restored successfully' "$WORK/restore.log" | tail -1 || echo "Restored")"
else
  tail -5 "$WORK/restore.log" >&2; fail "mongorestore stopped: $(tail -1 "$WORK/restore.log")"; exit 1
fi

step "4/6 Compare it with the live database (only counted, not changed)"
counts() { docker run --rm -i "$@" -e DATABASE_URL -e MODE=counts -w /app --entrypoint node "$IMAGE" --input-type=module - <"$SCRIPT_DIR/../restored-data.mjs"; }
DATABASE_URL="$COPY_URL" counts --network "$NAME" >"$WORK/copy.json" || { fail "Couldn't read the restored copy"; exit 1; }
read -r -a NET_ARGS <<<"$(stack_net_args)"
if DATABASE_URL="$(env_value control.env DATABASE_URL)" counts ${NET_ARGS[@]+"${NET_ARGS[@]}"} >"$WORK/live.json" 2>"$WORK/live.err"; then :
else echo '{}' >"$WORK/live.json"; warn "The live database couldn't be read, so there is nothing to compare with"; fi
docker run --rm -i -e "COPY=$(cat "$WORK/copy.json")" -e "LIVE=$(cat "$WORK/live.json")" --network none --entrypoint node "$IMAGE" --input-type=module - >"$WORK/compare" <<'JS'
const copy = JSON.parse(process.env.COPY), live = JSON.parse(process.env.LIVE);
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const row = (name, a, b) => console.log(`${name.padEnd(28)}${String(a).padStart(10)}${String(b).padStart(10)}`);
row("", "backup", "live now");
for (const name of ["users", "organizations", "memberships", "projects", "providerConnections", "auditLogs"])
  if (name in copy || name in live) row(name, copy[name] ?? "-", live[name] ?? "-");
row("all collections", sum(copy), sum(live));
if (!copy.users) console.log("FAIL The restored database has no users");
else console.log(`PASS ${Object.keys(copy).length} collections are back, with ${copy.users} users`);
const lost = Object.keys(live).filter((name) => live[name] > 0 && !(copy[name] > 0));
if (lost.length) console.log(`WARN Has documents now but none in the backup: ${lost.join(", ")}. Expected only for something first used since the backup`);
JS
while IFS= read -r line; do result "$line"; done <"$WORK/compare"

step "5/6 Provider keys and uploaded files"
mkdir -p "$SRC/storage" 2>/dev/null || true
(cd "$SRC/storage" && find . -type f | sed 's|^\./||') >"$WORK/files" 2>/dev/null || true
# The script and the file list both go in on stdin, so the script travels as a variable instead.
if DATABASE_URL="$COPY_URL" PROVIDER_CREDENTIALS_KEY="$KEY" SCRIPT="$(cat "$SCRIPT_DIR/../restored-data.mjs")" \
  docker run --rm -i --network "$NAME" -e DATABASE_URL -e PROVIDER_CREDENTIALS_KEY -e SCRIPT -e MODE=check \
  -e "FILE_STORAGE_S3_PREFIX=$(env_value control.env FILE_STORAGE_S3_PREFIX)" -w /app --entrypoint sh "$IMAGE" \
  -c 'exec node --input-type=module -e "$SCRIPT"' <"$WORK/files" >"$WORK/check" 2>"$WORK/check.err"; then
  while IFS= read -r line; do result "$line"; done <"$WORK/check"
else fail "The check stopped: $(tail -1 "$WORK/check.err")"; fi

step "6/6 Start the app on the copy"
# No way out of this network, so it can't send email, charge anyone or call a model; and no worker or
# scheduler starts, so no queued job runs.
app=(--network "$NAME" --env-file "$CONFIG_DIR/control.env" -e "DATABASE_URL=$COPY_URL" -e "PROVIDER_CREDENTIALS_KEY=$KEY"
  -e "ENVIRONMENT=$ENVIRONMENT" -e "BETTER_AUTH_URL=$PUBLIC_URL" -e DB_MODE=container -e USE_REAL_EMAIL_SERVICE=false)
if docker run --rm "${app[@]}" --env-file "$CONFIG_DIR/bootstrap.env" "$IMAGE" migrate >"$WORK/migrate.log" 2>&1; then
  pass "This release's database migrations run on it"
else tail -5 "$WORK/migrate.log" >&2; fail "This release's migrations don't run on it: $(tail -1 "$WORK/migrate.log")"; fi
docker run -d --name "$WEB" "${app[@]}" -e ROLE=web "$IMAGE" >/dev/null
ready=0
for _ in $(seq 1 45); do
  if docker exec "$WEB" node -e "fetch('http://127.0.0.1:4321/api/readyz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null; then ready=1; break; fi
  sleep 1
done
if [ "$ready" = 1 ]; then pass "The app starts and answers on the restored copy"
else docker logs --tail 10 "$WEB" >&2 || true; fail "The app didn't become ready on the restored copy"; fi

if [ "$(live_state)" = "$LIVE_BEFORE" ]; then pass "The live containers ran through all of this untouched"
else warn "A live container restarted meanwhile. The rehearsal doesn't do that: check deploy/ops status $ENVIRONMENT"; fi

say ""
took=$(($(date +%s) - STARTED))
VERDICT=given
if [ "$FAILS" -eq 0 ]; then
  say "RESULT: PASSED, $WARNS warning(s), in $((took / 60)) min $((took % 60)) s. This backup can be restored."
else
  say "RESULT: FAILED, $FAILS problem(s). Don't rely on this backup until the FAIL lines are fixed (docs/runbooks/23-rehearse-a-restore.md)."
fi
say "The copy is deleted. Report: $REPORT"
[ "$FAILS" -eq 0 ]
