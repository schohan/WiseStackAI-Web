#!/usr/bin/env bash
# One look at everything that can quietly go wrong on a server. Changes nothing.
#   health.sh <env>          (usually: deploy/ops health <env>)
# Exit status: 0 when nothing failed (warnings allowed), 1 otherwise.
# What to do about each line: docs/runbooks/26-routine-checks.md
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=environment.sh
. "$SCRIPT_DIR/environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
is_environment "$ENVIRONMENT" || { echo "Usage: $0 <env>   env: $ENVIRONMENT_NAMES" >&2; exit 1; }
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"

FAILS=0 WARNS=0
pass() { printf '  ok    %s\n' "$*"; }
warn() { WARNS=$((WARNS + 1)); printf '  WARN  %s\n' "$*"; }
fail() { FAILS=$((FAILS + 1)); printf '  FAIL  %s\n' "$*"; }
# age_hours <UTC timestamp name>: whole hours since then (GNU date, then BSD date).
age_hours() {
  local t="$1" s
  s="$(date -u -d "${t:0:4}-${t:4:2}-${t:6:2} ${t:9:2}:${t:11:2}:${t:13:2}" +%s 2>/dev/null || date -u -j -f %Y%m%dT%H%M%SZ "$t" +%s)"
  echo $((($(date +%s) - s) / 3600))
}

printf '%s at %s, %s\n\n== App\n' "$ENVIRONMENT" "$PUBLIC_URL" "$(date)"
args=(-fsS --max-time 10)
if [ "$TLS_MODE" = internal ] || [ "$TLS_MODE" = off ]; then
  args+=(-k --resolve "$SITE_DOMAIN:443:127.0.0.1" --resolve "$SITE_DOMAIN:80:127.0.0.1")
fi
if curl "${args[@]}" "$PUBLIC_URL/api/readyz" >/dev/null 2>&1; then pass "The app answers and reaches its database"
else fail "$PUBLIC_URL/api/readyz doesn't answer: deploy/ops logs $ENVIRONMENT web"; fi

services=(gateway web worker scheduler)
[ "$DB_MODE" != container ] || services+=(mongo)
[ "$STORAGE_MODE" != container ] || services+=(storage)
[ "$MONITORING" != 1 ] || services+=(monitor)
for service in "${services[@]}"; do
  want=1
  [ "$service" != web ] || want="$WEB_REPLICAS"
  [ "$service" != worker ] || want="$WORKER_REPLICAS"
  ids="$(docker ps -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" --filter "label=com.docker.compose.service=$service" --filter label=com.docker.compose.oneoff=False)"
  running="$(grep -c . <<<"$ids")"
  restarts=0 sick=0
  for id in $ids; do
    n="$(docker inspect -f '{{.RestartCount}}' "$id")"; restarts=$((restarts + n))
    [ "$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id")" != unhealthy ] || sick=1
  done
  if [ "$running" -lt "$want" ]; then fail "$service: $running of $want running: deploy/ops start $ENVIRONMENT"
  elif [ "$sick" = 1 ]; then fail "$service is unhealthy: deploy/ops logs $ENVIRONMENT $service"
  elif [ "$restarts" -gt 3 ]; then warn "$service has crashed and restarted $restarts times: deploy/ops logs $ENVIRONMENT $service"
  else pass "$service running"; fi
done

read -r -a net <<<"$(stack_net_args)"
# The URL travels as an environment variable, so it never appears on a command line.
# shellcheck disable=SC2016  # expanded inside the container
jobs="$(URI="$(env_value control.env DATABASE_URL)" docker run --rm -e URI ${net[@]+"${net[@]}"} --entrypoint sh "${MONGO_TOOLS_IMAGE:-mongo:7}" -c 'exec mongosh --quiet "$URI" --eval "
  const now = Date.now(), lease = db.maintenanceLease.findOne({ _id: \"maintenance\" });
  const oldest = db.jobQueue.find({ status: \"queued\", runAfter: { \$lte: new Date(now) } }).sort({ runAfter: 1 }).limit(1).toArray()[0];
  const minutes = (d) => Math.max(0, Math.round((now - d) / 60000));
  print([\"OK\", lease ? minutes(lease.expiresAt) : -1, oldest ? minutes(oldest.runAfter) : 0].join(\" \"))"' 2>&1 | tail -1)"
read -r state maintenance waiting <<<"$jobs"
if [ "$state" != OK ]; then fail "Can't read the database: $jobs"
else
  if [ "$maintenance" = -1 ] || [ "$maintenance" -gt 20 ]; then fail "The scheduler's last maintenance pass was $( [ "$maintenance" = -1 ] && echo never || echo "$maintenance minutes ago"): deploy/ops logs $ENVIRONMENT scheduler"
  else pass "Maintenance ran in the last 20 minutes"; fi
  if [ "$waiting" -gt 15 ]; then fail "A job has waited $waiting minutes: deploy/ops logs $ENVIRONMENT worker"
  else pass "No job is stuck in the queue"; fi
fi

printf '\n== Server\n'
disk=/var/lib/docker; [ -d "$disk" ] || disk="$BASE_DIR"
for path in "$disk" "$BASE_DIR"; do
  used="$(df -Pk "$path" 2>/dev/null | awk 'NR==2 {sub("%","",$5); print $5}')"
  mount="$(df -Pk "$path" 2>/dev/null | awk 'NR==2 {print $6}')"
  [ "$mount" != "${seen:-}" ] || continue
  seen="$mount"
  if [ -z "$used" ]; then warn "Can't read free space on $path"
  elif [ "$used" -ge 90 ]; then fail "Disk $mount is $used% full: docker system df; du -sh ~/wisestack/*"
  elif [ "$used" -ge 80 ]; then warn "Disk $mount is $used% full"
  else pass "Disk $mount is $used% full"; fi
done
if [ -r /proc/meminfo ]; then
  free="$(awk '/MemTotal/ {t=$2} /MemAvailable/ {a=$2} END {print int(100*a/t)}' /proc/meminfo)"
  if [ "$free" -lt 5 ]; then fail "Only $free% of memory is available: docker stats --no-stream"; else pass "$free% of memory is available"; fi
fi
[ ! -f /var/run/reboot-required ] || warn "The server wants a restart to finish its security updates (docs/runbooks/24-release-stop-start.md)"

printf '\n== Backups\n'
newest="$(finished_backups | head -1)"
if [ -z "$newest" ]; then fail "There is no finished backup on this server: deploy/ops backup $ENVIRONMENT"
elif [ "$(age_hours "$newest")" -gt 30 ]; then fail "The newest backup is $(age_hours "$newest") hours old: tail $BACKUP_DIR/backup.log"
else pass "Newest backup: $newest, $(age_hours "$newest") hours ago"; fi
broken="$(ls -1d "$BACKUP_DIR/$ENVIRONMENT"/*.partial 2>/dev/null | tail -1)"
[ -z "$broken" ] || [[ "$(basename "$broken" .partial)" < "$newest" ]] || warn "The last backup failed: tail $BACKUP_DIR/backup.log"
cron="$(crontab -l 2>/dev/null | grep -v '^#')"
if [ "$ON_LAPTOP" = 0 ] && ! grep -qF "deploy/ops backup $ENVIRONMENT" <<<"$cron"; then
  fail "No nightly backup is scheduled for $(id -un): deploy/ops backup $ENVIRONMENT --schedule"
fi
if [ -z "$(env_value backup.env BACKUP_S3_BUCKET)" ]; then warn "Backups stay on this server only: add an off-site bucket (docs/runbooks/19-backups-and-restore.md)"
elif ! copies="$("$SCRIPT_DIR/offsite.sh" "$ENVIRONMENT" list 2>/dev/null)"; then fail "Can't read the off-site bucket: deploy/ops check $ENVIRONMENT"
elif [ -z "$copies" ]; then fail "The off-site bucket has no backup"
else
  copy="$(tail -1 <<<"$copies")"
  if [ "$(age_hours "$copy")" -gt 30 ]; then fail "The newest off-site copy is $(age_hours "$copy") hours old: tail $BACKUP_DIR/backup.log"
  else pass "Newest off-site copy: $copy, $(age_hours "$copy") hours ago"; fi
fi
if [ ! -s "$PASSPHRASE_FILE" ]; then warn "The settings and secrets aren't in the backups: deploy/ops secrets $ENVIRONMENT passphrase"
else pass "The settings and secrets go into each backup, encrypted"; fi
last="$(grep -l '^RESULT: PASSED' "$BASE_DIR"/rehearsals/*.txt 2>/dev/null | tail -1)"
if [ -z "$last" ]; then warn "No restore has been rehearsed yet: deploy/ops rehearse $ENVIRONMENT"
else
  days=$(($(age_hours "$(basename "$last" .txt)") / 24))
  if [ "$days" -gt 95 ]; then warn "The last good restore rehearsal was $days days ago: deploy/ops rehearse $ENVIRONMENT"
  else pass "A restore rehearsal passed $days days ago"; fi
fi

printf '\n%s failure(s), %s warning(s). What each means: docs/runbooks/26-routine-checks.md\n' "$FAILS" "$WARNS"
[ "$FAILS" -eq 0 ]
