# Runbook: Configure logs

Web, worker and scheduler write JSON lines: one object per event, with `level`, `time`, `service` and `msg`, plus fields such as `requestId`, `jobId`, `orgId`, `workflow` and `step`. Values under keys such as `password`, `secret`, `token`, `apiKey` and `authorization` are written as `[redacted]`.

## Choose where they go

`LOG_SINK` in the environment's `control.env` picks one destination per process:

| `LOG_SINK` | Goes to | Settings | Use it for |
| --- | --- | --- | --- |
| `stdout` (default) | The process's output, which Docker, Cloud Run and Fargate collect | none | Every container: laptop, servers, managed platforms |
| `file` | Rotating files on the process's disk | `LOG_DIR` (default `./logs`), `LOG_FILE_NAME` (`wisestack.log`), `LOG_FILE_MAX_BYTES` (`10MB`; also takes `1GB`), `LOG_FILE_BACKUP_COUNT` (10) | A Node process without containers, and `pnpm dev`. Platform Ops → Logs reads these files |
| `splunk` | A Splunk HTTP Event Collector | `SPLUNK_HEC_URL`, `SPLUNK_HEC_TOKEN`, optional `SPLUNK_HEC_INDEX` (`main`), `SPLUNK_HEC_SOURCE` (`wisestack`), `SPLUNK_HEC_SOURCETYPE` (`wisestack:workflow`) | Sending straight to Splunk without a collector |

`LOG_LEVEL` is `trace`, `debug`, `info`, `warn`, `error` or `fatal`. The default is `info` in a built image and `debug` under `pnpm dev`. Raise it to `debug` while you investigate, then set it back: debug logs are large.

Apply a change by recreating the containers (on a server: `deploy/vps/release.sh <env> --compose up -d --wait`; on a laptop: `deploy/ops up <env>`). Every process checks the log settings when it starts and exits naming a bad value.

## Read logs

- **Docker:** `deploy/ops logs <env> [web|worker|scheduler|gateway] [--since 10m]`. It follows on a terminal and prints and exits when piped. Add `| grep -o '{.*}' | jq .` for readable JSON.
- **Platform Ops → Logs** (`/app/admin/logs`): only with `LOG_SINK=file`. It filters by level, text, request ID and time.
- **Cloud Run:** Cloud Logging picks up stdout and parses the JSON, so fields are searchable as `jsonPayload.<field>`.
- **Fargate:** use the `awslogs` log driver in the task definition, then CloudWatch Logs Insights.

## Keep logs on the host: files

**In Docker, keep `LOG_SINK=stdout`.** Docker already keeps each container's output in rotated files on the host. `provision.sh` sets the `local` log driver with 5 files of 20 MB per container on a fresh install. To keep more, change `/etc/docker/daemon.json`:

```json
{ "log-driver": "local", "log-opts": { "max-size": "50m", "max-file": "10" } }
```

Then restart Docker, which restarts the containers.

`LOG_SINK=file` inside a container fails: the image's `/app` isn't writable by the `node` user it runs as. With several replicas it would also give each its own file that the others' Platform Ops viewer can't see.

**On a Node host without containers,** set `LOG_SINK=file` and `LOG_DIR=/var/log/wisestack` (a folder the app's user can write). Each process rotates its own file at `LOG_FILE_MAX_BYTES`, keeping `LOG_FILE_BACKUP_COUNT` old files. Give web and worker different `LOG_FILE_NAME`s, or different folders.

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
