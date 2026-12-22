# Runbook: Configure logs

Web, worker and scheduler write JSON lines: one object per event, with `level`, `time`, `service` and `msg`, `role` (web, worker or scheduler) and `host`, plus fields such as `requestId`, `jobId`, `orgId`, `userId`, `workflow` and `step`. [Runbook 16](16-trace-a-request.md) lists what is logged and how to follow one request. Values under keys such as `password`, `secret`, `token`, `apiKey` and `authorization` are written as `[redacted]`.

## Choose where they go

`LOG_SINK` in the environment's `control.env` picks one destination per process:

| `LOG_SINK` | Goes to | Settings | Use it for |
| --- | --- | --- | --- |
| `stdout` (default) | The process's output, which Docker, Cloud Run and Fargate collect | none | Every container: laptop, servers, managed platforms |
| `file` | Rotating files only | The `LOG_FILE_*` settings below | A Node process without containers |
| `splunk` | A Splunk HTTP Event Collector | `SPLUNK_HEC_URL`, `SPLUNK_HEC_TOKEN`, optional `SPLUNK_HEC_INDEX` (`main`), `SPLUNK_HEC_SOURCE` (`wisestack`), `SPLUNK_HEC_SOURCETYPE` (`wisestack:workflow`) | Sending straight to Splunk without a collector |

### Log files when nothing else collects the logs

With `LOG_SINK=stdout`, web, worker and scheduler **also** write one shared, rotating file, so a request can be traced on the host itself. `LOG_FILE_FALLBACK` decides:

| `LOG_FILE_FALLBACK` | Files |
| --- | --- |
| `auto` (default) | Kept while no external service collects the logs: `MONITORING=0` and no Splunk. Connecting Grafana turns them off |
| `on` | Always, beside Grafana or Splunk |
| `off` | Never |

| Setting | Default | |
| --- | --- | --- |
| `LOG_DIR` | `./logs`; `/var/log/wisestack` in the compose stack | The compose stack keeps it in the `logs` volume, which outlives releases |
| `LOG_FILE_NAME` | `wisestack.log` | Older files are `wisestack.log.1` (newest) to `.10` |
| `LOG_FILE_MAX_BYTES` | `50MB` in a container, `10MB` otherwise | Also takes `1GB` |
| `LOG_FILE_BACKUP_COUNT` | 10 | So a container setup uses at most about 550 MB of disk |

If the folder can't be written or the disk is full, the app carries on: one line on stderr says why, and stdout still has everything. On Cloud Run and Fargate no folder is mounted, so there are no files and that one line appears at start; set `LOG_FILE_FALLBACK=off` to silence it.

`LOG_LEVEL` is `trace`, `debug`, `info`, `warn`, `error` or `fatal`. The default is `info` in a built image and `debug` under `pnpm dev`. Raise it to `debug` while you investigate, then set it back: debug logs are large.

Apply a change by recreating the containers (on a server: `deploy/vps/release.sh <env> --compose up -d --wait`; on a laptop: `deploy/ops up <env>`). Every process checks the log settings when it starts and exits naming a bad value.

## Read logs

- **Docker:** `deploy/ops logs <env> [web|worker|scheduler|gateway] [--since 10m]`. It follows on a terminal and prints and exits when piped. Add `| grep -o '{.*}' | jq .` for readable JSON.
- **One request or job, end to end:** `deploy/ops trace <env> <id>` ([runbook 16](16-trace-a-request.md)).
- **The files themselves:** `deploy/ops shell <env>`, then `ls /var/log/wisestack`.
- **Platform Ops → Logs** (`/app/admin/logs`): searches the log files by customer, user, request ID, type of request, result, text and time ([runbook 16](16-trace-a-request.md#from-the-browser)). It has nothing to read while `LOG_FILE_FALLBACK=auto` has turned the files off. One search reads the newest 128 MB; choose a shorter time if it says there is more.
- **Cloud Run:** Cloud Logging picks up stdout and parses the JSON, so fields are searchable as `jsonPayload.<field>`.
- **Fargate:** use the `awslogs` log driver in the task definition, then CloudWatch Logs Insights.

## Keep more, or keep them elsewhere

**In Docker** there are two copies: the shared log files above, and each container's own output, which Docker rotates (`provision.sh` sets 5 files of 20 MB per container on a fresh install) and drops when a release replaces the container. To keep more, raise `LOG_FILE_MAX_BYTES` or `LOG_FILE_BACKUP_COUNT` in `control.env`. For Docker's copy, change `/etc/docker/daemon.json` and restart Docker, which restarts the containers:

```json
{ "log-driver": "local", "log-opts": { "max-size": "50m", "max-file": "10" } }
```

**On a Node host without containers,** set `LOG_DIR=/var/log/wisestack` (a folder the app's user can write), the same for every process: they share the file safely, and `node dist/runtime/main.mjs trace <request-id>` then sees web and worker lines together.

## Stream logs to an external tool

Pick one of three ways:

1. **A collector beside the stack (recommended on a server).** For Grafana it is built in: set `MONITORING=1` ([runbook 22](22-monitoring-and-alerts.md)). For another service, keep `LOG_SINK=stdout` and run a log shipper on the host that reads Docker's container logs: Vector, Fluent Bit, Grafana Alloy (to Loki), or a vendor agent (Datadog, New Relic, Elastic Agent). Ship the containers named `wisestack-<env>-*`, and parse each line as JSON. `deploy/ops logs` keeps working.
2. **A Docker logging driver.** Set `log-driver` in `/etc/docker/daemon.json` to `splunk`, `gelf`, `fluentd`, `awslogs` or `gcplogs` with its options, then restart Docker. Docker 20.10 and later keep a local copy too, so `deploy/ops logs` still works.
3. **Splunk directly from the app:** `LOG_SINK=splunk` with the HEC URL and token. The app sends only app logs: the gateway's and MongoDB's stay in Docker. If Splunk can't be reached, delivery errors go to stderr, and those log lines are lost.

On Cloud Run and Fargate, the platform already collects stdout: route it onward with a Cloud Logging sink or a CloudWatch subscription.

## Check it works

```bash
deploy/ops logs <env> scheduler --since 10m | grep 'maintenance done'   # the scheduler writes it every 5 minutes
```

Then find the same line in your external tool. Search for a `requestId` from a recent response's `x-request-id` header ([runbook 16](16-trace-a-request.md)).
