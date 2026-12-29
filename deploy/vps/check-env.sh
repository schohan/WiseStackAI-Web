#!/usr/bin/env bash
# Read-only preflight for one environment on this host. Run it before the first release and
# whenever something changed; release.sh runs it too.
#   check-env.sh <dev|test|staging|production>        (usually: deploy/ops check <env>)
#   check-env.sh <env> --settings   only the config files and settings: no host, network or
#                                   database probes (deploy/ops up and check run this on a laptop)
# Checks the config files, host resources, required software, ports 80/443, outbound network,
# the site name, object storage settings, and the database (connect, database name, write
# access). Changes nothing lasting: the bucket check writes one small object and deletes it. The image checks its own settings again at startup (check-env).
# Exit status: 0 when there are no failures (warnings allowed), 1 otherwise.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=environment.sh
. "$SCRIPT_DIR/environment.sh"
ENVIRONMENT="$(normalize_environment "${1:-}")"
is_environment "$ENVIRONMENT" || { echo "Usage: $0 <env> [--settings]   env: $ENVIRONMENT_NAMES" >&2; exit 1; }
SETTINGS_ONLY=0
[ "${2:-}" != --settings ] || SETTINGS_ONLY=1
# shellcheck source=env.sh
. "$SCRIPT_DIR/env.sh"

FAILS=0
WARNS=0
section() { printf '\n== %s\n' "$*"; }
pass() { printf '  ok    %s\n' "$*"; }
info() { printf '  info  %s\n' "$*"; }
warn() { WARNS=$((WARNS + 1)); printf '  WARN  %s\n' "$*"; }
fail() { FAILS=$((FAILS + 1)); printf '  FAIL  %s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

# url_host / url_db <mongodb URL>: host list and database name from a connection string.
url_rest() { local r="${1#*://}"; echo "${r#*@}"; }
url_host() { local r; r="$(url_rest "$1")"; echo "${r%%/*}"; }
url_db() { local r; r="$(url_rest "$1")"; case "$r" in */*) r="${r#*/}"; echo "${r%%\?*}" ;; *) echo "" ;; esac; }

# version_ge A B: true when dotted version A >= B.
version_ge() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" = "$2" ]; }

printf 'WiseStackAI preflight: %s on %s\n' "$ENVIRONMENT" "$(hostname)"
printf 'Site %s (TLS_MODE=%s), DB_MODE=%s, STORAGE_MODE=%s, web x%s, worker x%s\nConfig %s, releases %s, backups %s\n' \
  "$PUBLIC_URL" "$TLS_MODE" "$DB_MODE" "$STORAGE_MODE" "$WEB_REPLICAS" "$WORKER_REPLICAS" "$CONFIG_DIR" "$BASE_DIR" "$BACKUP_DIR"

# ---------------------------------------------------------------------------
section "Config files"
for file in deploy.env control.env bootstrap.env; do
  if [ ! -f "$CONFIG_DIR/$file" ]; then
    fail "$file is missing (copy deploy/vps/env/$file.example)"
  elif [ "$(ls -l "$CONFIG_DIR/$file" | cut -c5-10)" != "------" ]; then
    fail "$file is readable by group or others: chmod 600 $CONFIG_DIR/$file"
  else
    pass "$file present, mode 600"
  fi
done
if [ "$ON_LAPTOP" = 0 ]; then [ -n "${REPO_URL:-}" ] && pass "REPO_URL set" || fail "Set REPO_URL in deploy.env"; fi

missing=""
for key in DATABASE_URL BETTER_AUTH_SECRET PROVIDER_CREDENTIALS_KEY FILE_STORAGE_S3_BUCKET; do
  [ -n "$(env_value control.env "$key")" ] || missing="$missing $key"
done
[ -z "$missing" ] && pass "control.env has the required keys" || fail "control.env is missing:$missing"
missing=""
for key in SUPERADMIN_EMAIL SUPERADMIN_PASSWORD; do
  [ -n "$(env_value bootstrap.env "$key")" ] || missing="$missing $key"
done
[ -z "$missing" ] && pass "bootstrap.env has the superadmin login" || fail "bootstrap.env is missing:$missing"

if [ "$(env_value control.env INFERENCE_MODE)" != "mock" ]; then pass "INFERENCE_MODE is not mock"
else case "$ENVIRONMENT" in dev|test) info "INFERENCE_MODE=mock: jobs call no provider" ;; staging) warn "INFERENCE_MODE=mock: jobs call no provider; switch to live before the acceptance checklist" ;; *) fail "control.env sets INFERENCE_MODE=mock; jobs would call no provider" ;; esac; fi
[ -z "$(env_value control.env BETTER_AUTH_URL)" ] || warn "control.env sets BETTER_AUTH_URL; compose.yaml sets the right value, remove it"
[ -z "$(env_value control.env ROLE)" ] || warn "control.env sets ROLE; compose.yaml sets it per service (web, worker), remove it"
[ -z "$(env_value control.env MAINTENANCE_WORKER_SECRET)" ] || warn "control.env sets MAINTENANCE_WORKER_SECRET; maintenance runs in the stack now, remove it"

# Object storage: web stores uploads and the worker reads them, so both use the same bucket.
[ "$(env_value control.env FILE_STORAGE_PROVIDER)" = s3 ] && pass "FILE_STORAGE_PROVIDER=s3" \
  || fail "control.env must set FILE_STORAGE_PROVIDER=s3; web and worker run in separate containers"
missing=""
for key in AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
  [ -n "$(env_value control.env "$key")" ] || missing="$missing $key"
done
if [ -z "$missing" ]; then pass "control.env has storage credentials"
elif [ "$STORAGE_MODE" = container ]; then fail "control.env has no$missing; the in-stack storage uses them as its login (any values: openssl rand -hex 20)"
else warn "control.env has no$missing; fine only with an IAM role on the host"; fi
S3_ENDPOINT="$(env_value control.env FILE_STORAGE_S3_ENDPOINT)"
if [ "$STORAGE_MODE" = container ]; then
  [ "$S3_ENDPOINT" = "http://storage:8333" ] && pass "storage runs in the stack (http://storage:8333)" \
    || fail "STORAGE_MODE=container needs FILE_STORAGE_S3_ENDPOINT=http://storage:8333 in control.env"
  [ "$ENVIRONMENT" != production ] || warn "production with STORAGE_MODE=container: uploads live in a Docker volume on this host only"
else
  [ "$S3_ENDPOINT" != "http://storage:8333" ] || fail "FILE_STORAGE_S3_ENDPOINT is the in-stack store, but STORAGE_MODE is not container"
  pass "external object storage${S3_ENDPOINT:+ at $S3_ENDPOINT}"
fi

CP_URL="$(env_value control.env DATABASE_URL)"
EXPECTED_DB="wisestack_$ENVIRONMENT"
if [ -n "$CP_URL" ]; then
  [ "$(url_db "$CP_URL")" = "$EXPECTED_DB" ] && pass "control database is $EXPECTED_DB" ||
    fail "DATABASE_URL must name $EXPECTED_DB in its path (found '$(url_db "$CP_URL")')"
  host="$(url_host "$CP_URL")"
  case "$DB_MODE" in
    atlas)
      case "$CP_URL" in
        mongodb+srv://*)
          case "$host" in *.mongodb.net) pass "DATABASE_URL points at Atlas ($host)" ;; *) fail "DATABASE_URL host $host is not *.mongodb.net" ;; esac ;;
        *) fail "DATABASE_URL must be an Atlas mongodb+srv:// URL (DB_MODE=atlas)" ;;
      esac ;;
    container)
      if [ "${host%%:*}" = mongo ]; then pass "DATABASE_URL points at the local mongo container"
      else warn "DATABASE_URL host is $host; with DB_MODE=container it is normally mongo:27017"; fi ;;
    host)
      h="${host##*@}"; h="${h%%:*}"
      if [ "$h" = host.docker.internal ]; then pass "DATABASE_URL points at this host's mongod"
      elif [ "$h" = localhost ] || [ "$h" = 127.0.0.1 ]; then fail "DATABASE_URL host is $h, which inside a container is the container itself: use host.docker.internal:27017 (scripts/initdb maps it back to 127.0.0.1)"
      elif [ "$h" = mongo ]; then fail "DATABASE_URL points at the in-stack mongo container, but DB_MODE=host: use host.docker.internal:27017, or set DB_MODE=container"
      else warn "DATABASE_URL host is $host; with DB_MODE=host it is normally host.docker.internal:27017"; fi
      # The replica set names its member as mongod sees itself (localhost:27017); without this the
      # driver follows that name, which inside a container is the container itself.
      case "$CP_URL" in
        *directConnection=true*) pass "DATABASE_URL connects directly (directConnection=true)" ;;
        *\?*) fail "DATABASE_URL needs directConnection=true with DB_MODE=host: add &directConnection=true to it" ;;
        *) fail "DATABASE_URL needs directConnection=true with DB_MODE=host: add ?directConnection=true to it" ;;
      esac ;;
  esac
fi
if [ "$ENVIRONMENT" = production ] && [ "$DB_MODE" != atlas ]; then warn "production with DB_MODE=$DB_MODE: no managed backups or failover"; fi
if [ "$ENVIRONMENT" = production ] && [ "$TLS_MODE" != acme ]; then warn "production with TLS_MODE=$TLS_MODE"; fi

# Optional extras: off-site backups (backup.env) and monitoring (monitoring.env).
# optional_file <file> <KEY>...: the file is private and has these keys.
optional_file() {
  local file="$1" key missing=""; shift
  if [ "$(ls -l "$CONFIG_DIR/$file" | cut -c5-10)" != "------" ]; then fail "$file is readable by group or others: chmod 600 $CONFIG_DIR/$file"; fi
  for key in "$@"; do [ -n "$(env_value "$file" "$key")" ] || missing="$missing $key"; done
  [ -z "$missing" ] && pass "$file has the required keys" || fail "$file is missing:$missing"
}
OFFSITE=0
if [ -f "$CONFIG_DIR/backup.env" ]; then
  OFFSITE=1
  optional_file backup.env BACKUP_S3_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
  if [ "$(env_value backup.env BACKUP_S3_BUCKET)" = "$(env_value control.env FILE_STORAGE_S3_BUCKET)" ] &&
    [ "$(env_value backup.env BACKUP_S3_ENDPOINT)" = "$S3_ENDPOINT" ]; then
    fail "backup.env uses the uploads bucket; give backups a bucket and key of their own"
  fi
  if [ "$(env_value backup.env AWS_ACCESS_KEY_ID)" = "$(env_value control.env AWS_ACCESS_KEY_ID)" ]; then
    warn "backup.env uses the app's storage key; a separate key keeps backups safe if the app's leaks"
  fi
else
  info "no backup.env: backups stay on this host only"
fi
[ -s "$PASSPHRASE_FILE" ] || warn "no backup passphrase: the settings and secrets are left out of backups (deploy/ops secrets $ENVIRONMENT passphrase)"
if [ "$MONITORING" = 1 ]; then
  if [ -f "$CONFIG_DIR/monitoring.env" ]; then
    optional_file monitoring.env GRAFANA_LOGS_URL GRAFANA_LOGS_USER GRAFANA_METRICS_URL GRAFANA_METRICS_USER GRAFANA_PUSH_TOKEN
  else
    fail "MONITORING=1 but monitoring.env is missing (copy deploy/vps/env/monitoring.env.example)"
  fi
else
  info "MONITORING=0: no logs, metrics or alerts leave this host"
fi

if [ "$SETTINGS_ONLY" = 1 ]; then
  printf '\n%s failure(s), %s warning(s) in the settings.\n' "$FAILS" "$WARNS"
  [ "$FAILS" -eq 0 ]
  exit
fi

# ---------------------------------------------------------------------------
section "Host"
if [ -f /etc/os-release ]; then
  # shellcheck source=/dev/null
  os_id="$(. /etc/os-release; echo "$ID $VERSION_ID")"
  case "$os_id" in ubuntu*|debian*) pass "OS $os_id" ;; *) warn "OS $os_id is untested (Ubuntu or Debian expected)" ;; esac
else
  warn "No /etc/os-release ($(uname -s)); only Ubuntu and Debian are tested"
fi
info "architecture $(uname -m)"
if [ -r /proc/meminfo ]; then
  mem_mb=$(( $(awk '/MemTotal/ {print $2}' /proc/meminfo) / 1024 ))
  swap_mb=$(( $(awk '/SwapTotal/ {print $2}' /proc/meminfo) / 1024 ))
  if [ $((mem_mb + swap_mb)) -lt 2500 ]; then fail "memory ${mem_mb} MB + swap ${swap_mb} MB; the image build needs about 3 GB together"
  elif [ "$mem_mb" -lt 1900 ]; then warn "memory ${mem_mb} MB (swap ${swap_mb} MB); 2 GB or more recommended"
  else pass "memory ${mem_mb} MB, swap ${swap_mb} MB"; fi
else
  warn "can't read memory size"
fi
disk_path=/var/lib/docker; [ -d "$disk_path" ] || disk_path=/
free_gb=$(df -Pk "$disk_path" 2>/dev/null | awk 'NR==2 {print int($4/1048576)}')
if [ -z "$free_gb" ]; then warn "can't read free disk space"
elif [ "$free_gb" -lt 5 ]; then fail "${free_gb} GB free on $disk_path; need at least 5 GB (10+ recommended)"
elif [ "$free_gb" -lt 10 ]; then warn "${free_gb} GB free on $disk_path; 10 GB or more recommended"
else pass "${free_gb} GB free on $disk_path"; fi

# ---------------------------------------------------------------------------
section "Software"
for tool in git curl tar; do have "$tool" && pass "$tool installed" || fail "$tool is not installed"; done
DOCKER_OK=0
if ! have docker; then
  fail "docker is not installed (run provision.sh)"
elif ! docker info >/dev/null 2>&1; then
  fail "can't talk to the Docker daemon as $(id -un): start Docker, or add the user to the docker group and log in again"
else
  DOCKER_OK=1
  pass "Docker $(docker version --format '{{.Server.Version}}' 2>/dev/null) running"
  compose_version="$(docker compose version --short 2>/dev/null | sed 's/^v//')"
  if [ -z "$compose_version" ]; then fail "Docker Compose plugin missing (apt-get install docker-compose-plugin)"
  elif version_ge "$compose_version" 2.30.0; then pass "Docker Compose $compose_version"
  else fail "Docker Compose $compose_version is too old; 2.30 or newer reads the raw env files (upgrade docker-compose-plugin)"; fi
  docker buildx version >/dev/null 2>&1 && pass "buildx available" || warn "buildx missing; builds use the legacy builder"
  if have snap && snap list docker >/dev/null 2>&1; then
    info "Docker is the snap package: it only reaches non-hidden paths under /home"
    for dir in "$CONFIG_DIR" "$BASE_DIR" "$BACKUP_DIR"; do
      case "$dir" in
        /home/*/.*) fail "$dir is hidden; snap Docker can't read it (keep WISESTACK_HOME under /home)" ;;
        /home/*) pass "$dir is reachable by snap Docker" ;;
        *) fail "$dir is outside /home; snap Docker can't read it (keep WISESTACK_HOME under /home)" ;;
      esac
    done
  fi
fi

# ---------------------------------------------------------------------------
section "Ports 80 and 443"
ours=""
[ "$DOCKER_OK" = 1 ] && ours="$(docker ps -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" --filter label=com.docker.compose.service=gateway)"
for port in 80 443; do
  in_use=""
  if have ss; then in_use="$(ss -Hltn "sport = :$port" 2>/dev/null)"
  elif have lsof; then in_use="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | tail -n +2)"
  else warn "can't check port $port (no ss or lsof)"; continue; fi
  if [ -z "$in_use" ]; then pass "port $port free"
  elif [ -n "$ours" ]; then pass "port $port held by this environment's gateway"
  else fail "port $port is already in use by another service; the gateway needs 80 and 443"; fi
done

# ---------------------------------------------------------------------------
section "Outbound network"
probe() { # probe <label> <url>: any HTTP answer counts as reachable
  if curl -sS -o /dev/null --max-time 10 "$2" 2>/dev/null; then pass "$1 reachable"; else fail "$1 unreachable ($2)"; fi
}
if [ -n "${REPO_URL:-}" ] && have git; then
  if GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="ssh -o BatchMode=yes -o ConnectTimeout=10" git ls-remote --heads "$REPO_URL" >/dev/null 2>&1; then
    pass "git repository readable"
  else
    fail "can't read $REPO_URL as $(id -un) (deploy key, known_hosts, or network)"
  fi
fi
probe "Docker Hub" https://registry-1.docker.io/v2/
probe "GitHub container registry" https://ghcr.io/v2/
if [ -n "$(env_value control.env OPENROUTER_API_KEY)" ]; then
  probe "OpenRouter" https://openrouter.ai/api/v1/models
fi
if [ "$DB_MODE" = atlas ]; then
  info "public IP $(curl -fsS4 --max-time 5 https://api.ipify.org 2>/dev/null || echo unknown) must be on the Atlas IP access list"
fi

# probe_grafana <label> <url> <user> <content type>: an empty push. Grafana answers 401 or 403 to a
# wrong user or token; any other answer means the login was accepted.
probe_grafana() {
  local code
  # The login goes in on stdin, so it never appears on a command line.
  code="$(printf 'user = "%s:%s"\n' "$3" "$(env_value monitoring.env GRAFANA_PUSH_TOKEN)" |
    curl -sS -K - -o /dev/null -w '%{http_code}' --max-time 10 -X POST -H "Content-Type: $4" "$2" 2>/dev/null)"
  case "$code" in
    401|403) fail "$1: Grafana refused the user or token (HTTP $code); check monitoring.env and the token's write scopes" ;;
    404) fail "$1: no push address at $2 (HTTP 404)" ;;
    000|'') fail "$1 unreachable ($2)" ;;
    *) pass "$1 accepts this login" ;;
  esac
}
if [ "$MONITORING" = 1 ] && [ -f "$CONFIG_DIR/monitoring.env" ]; then
  probe_grafana "Grafana logs" "$(env_value monitoring.env GRAFANA_LOGS_URL)" "$(env_value monitoring.env GRAFANA_LOGS_USER)" application/json
  probe_grafana "Grafana metrics" "$(env_value monitoring.env GRAFANA_METRICS_URL)" "$(env_value monitoring.env GRAFANA_METRICS_USER)" application/x-protobuf
fi

# probe_bucket <label> <settings file> <bucket> <endpoint> <prefix>: write, read back and delete one
# small object, with the same tool backups use.
probe_bucket() {
  local work out
  # Under CONFIG_DIR, not /tmp: snap Docker can't see the host's /tmp.
  work="$(umask 077; mktemp -d "$CONFIG_DIR/check.XXXXXX")"
  write_storage_env "$work/storage.env" "$2"
  # shellcheck disable=SC2016  # expanded inside the container
  # Not on the stack's network: it doesn't exist before the first release, and the bucket is outside.
  if out="$(docker run --rm --add-host host.docker.internal:host-gateway --env-file "$work/storage.env" -e "TARGET=s3://$3/${5}_check/$(hostname)-$$" -e "ENDPOINT=$4" \
    --entrypoint sh "${AWS_CLI_IMAGE:-amazon/aws-cli:2.43.7}" -c '
      s3() { aws ${ENDPOINT:+--endpoint-url "$ENDPOINT"} s3 "$@"; }
      echo ok | s3 cp --only-show-errors - "$TARGET" && [ "$(s3 cp --only-show-errors "$TARGET" -)" = ok ] &&
        s3 rm --only-show-errors "$TARGET"' 2>&1)"; then pass "$1: can write, read and delete in $3"
  else fail "$1: $(tail -1 <<<"$out")"; fi
  rm -rf "$work"
}
section "Object storage"
if [ "$DOCKER_OK" != 1 ]; then warn "bucket checks skipped (Docker is not ready)"
else
  if [ "$STORAGE_MODE" = container ]; then info "uploads stay in this stack; the first release creates the bucket"
  elif [ -n "$(env_value control.env AWS_ACCESS_KEY_ID)" ]; then
    probe_bucket "uploads bucket" control.env "$(env_value control.env FILE_STORAGE_S3_BUCKET)" "$S3_ENDPOINT" "$(env_value control.env FILE_STORAGE_S3_PREFIX)"
  else info "uploads bucket not checked: it uses the host's IAM role"; fi
  [ "$OFFSITE" = 0 ] || probe_bucket "off-site backup bucket" backup.env "$(env_value backup.env BACKUP_S3_BUCKET)" \
    "$(env_value backup.env BACKUP_S3_ENDPOINT)" "$(env_value backup.env BACKUP_S3_PREFIX)"
fi

# ---------------------------------------------------------------------------
section "Site name and TLS"
case "$SITE_DOMAIN" in
  *[!0-9.]*) is_ip=0 ;;
  *) is_ip=1 ;;
esac
local_ips=" $( (hostname -I 2>/dev/null || ifconfig 2>/dev/null | awk '/inet / {print $2}') | tr '\n' ' ') "
if [ "$is_ip" = 1 ]; then
  [ "$TLS_MODE" = acme ] && fail "TLS_MODE=acme needs a DNS name, not an IP address"
  case "$local_ips" in *" $SITE_DOMAIN "*) pass "$SITE_DOMAIN is an address of this host" ;; *) warn "$SITE_DOMAIN is not one of this host's addresses:$local_ips" ;; esac
else
  resolved=""
  if have getent; then resolved="$(getent ahostsv4 "$SITE_DOMAIN" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ')"
  elif have dig; then resolved="$(dig +short "$SITE_DOMAIN" A | tr '\n' ' ')"; fi
  if [ -z "$resolved" ]; then
    if [ "$TLS_MODE" = acme ]; then fail "$SITE_DOMAIN does not resolve; create its DNS record first"
    else warn "$SITE_DOMAIN does not resolve from this host; clients need a DNS or /etc/hosts entry"; fi
  else
    match=0
    for ip in $resolved; do case "$local_ips" in *" $ip "*) match=1 ;; esac; done
    if [ "$match" = 1 ]; then pass "$SITE_DOMAIN resolves to this host ($resolved)"
    elif [ "$TLS_MODE" = acme ]; then info "$SITE_DOMAIN resolves to $resolved (behind NAT or a proxy, that can still be right)"
    else warn "$SITE_DOMAIN resolves to $resolved, not to this host's addresses:$local_ips"; fi
  fi
fi
case "$TLS_MODE" in
  acme) info "Let's Encrypt must reach this host on ports 80 and 443 from the internet" ;;
  internal) info "browsers will warn until they trust Caddy's root CA (see the playbook's LAN section)" ;;
  off) warn "TLS_MODE=off serves plain HTTP; use it only on a trusted network" ;;
esac

# ---------------------------------------------------------------------------
section "Databases"
probe_db() { # probe_db <label> <url>
  local label="$1" url="$2" want out
  want="$(url_db "$url")"
  # The URL travels as an environment variable, so it never appears on a command line.
  local net
  read -r -a net <<<"$(stack_net_args)"
  out="$(URI="$url" WANT="$want" docker run --rm -e URI -e WANT "${net[@]}" --entrypoint mongosh mongo:7 \
    --nodb --quiet --eval '
      try {
        const conn = new Mongo(process.env.URI);
        const db = conn.getDB(process.env.WANT);
        db.runCommand({ ping: 1 });
        const status = db.runCommand({ connectionStatus: 1, showPrivileges: true }).authInfo;
        let canWrite = status.authenticatedUsers.length === 0;
        for (const p of status.authenticatedUserPrivileges || []) {
          const r = p.resource || {};
          if ((r.db === process.env.WANT || r.db === "" || r.anyResource) && p.actions.includes("insert") && p.actions.includes("createIndex")) canWrite = true;
        }
        const collections = db.getCollectionNames().length;
        print("OK " + (canWrite ? "write" : "nowrite") + " " + collections + " " + (status.authenticatedUsers.length ? "auth" : "noauth"));
      } catch (e) { print("ERR " + e.message); }' 2>&1 | tail -1)"
  case "$out" in
    "OK write "*)
      set -- $out
      pass "$label: connected to $want, can write, $3 collections$([ "$4" = noauth ] && echo ', no authentication')" ;;
    "OK nowrite "*) fail "$label: connected to $want, but the user lacks readWrite on it" ;;
    "ERR "*) fail "$label: ${out#ERR }" ;;
    *) fail "$label: probe failed: $out" ;;
  esac
}
if [ "$DOCKER_OK" != 1 ] || [ -z "$CP_URL" ]; then
  warn "database checks skipped (Docker or the database URL is not ready)"
elif [ "$DB_MODE" = container ] && [ -z "$(docker ps -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" --filter label=com.docker.compose.service=mongo)" ]; then
  info "local mongo container is not running yet; the first release starts it (database checks skipped)"
else
  probe_db "control database" "$CP_URL"
fi

# ---------------------------------------------------------------------------
printf '\n%s failure(s), %s warning(s).\n' "$FAILS" "$WARNS"
[ "$FAILS" -eq 0 ]
