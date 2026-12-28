# Runbook: Read a running environment's settings

The app reads its settings only from environment variables, once, when a process starts. When something behaves unexpectedly, check what the **running** process has, not what the file says: a changed file does nothing until the containers are recreated.

## Docker stacks (laptop or server)

Containers are named `wisestack-<env>-<service>-<n>`: `wisestack-staging-web-1`, `wisestack-staging-worker-1`, `wisestack-staging-scheduler-1`. `docker ps --filter name=wisestack-staging` lists them.

**Which settings are set**, names only, safe to share:

```bash
docker exec wisestack-staging-web-1 printenv | cut -d= -f1 | sort
```

**All of them, with secrets hidden.** This hides any value whose name contains SECRET, KEY, PASSWORD, TOKEN or URL (database URLs carry passwords):

```bash
docker exec wisestack-staging-web-1 printenv | sort \
  | sed -E 's/^([^=]*(SECRET|KEY|PASSWORD|TOKEN|URL)[^=]*)=.*/\1=[hidden]/'
```

**One value:**

```bash
docker exec wisestack-staging-worker-1 printenv INFERENCE_MODE
```

**What's missing or wrong**, the same check every process runs at start:

```bash
docker exec wisestack-staging-web-1 node dist/runtime/main.mjs check-env web       # or worker, migrate, maintenance
```

Compare web and worker when a job behaves differently from the page that started it: both should show the same `DATABASE_URL`, bucket and `PROVIDER_CREDENTIALS_KEY` (compare their hidden listings, or compare `printenv DATABASE_URL | shasum` in each).

**The files** behind them: `deploy/.local/<env>/` on a laptop, `~/wisestack/<env>/config/` on a server. `deploy/ops status <env>` prints the environment's address, database mode, storage mode and replica counts.

**Apply a file change:** on a server, `deploy/vps/release.sh <env> --compose up -d --wait` recreates the containers with the new settings. On a laptop, `deploy/ops up <env>`, which first checks the files (`deploy/ops check <env>` alone) and stops naming any setting that doesn't fit the environment's `DB_MODE` or `STORAGE_MODE`. `PUBLIC_BETTER_AUTH_URL` (from `SITE_DOMAIN` and `TLS_MODE`) is built into the image, so changing those needs a new release (`deploy/ops release <env> <same-ref>`).

## Cloud Run

```bash
gcloud run services describe wisestack-web --region REGION \
  --format='yaml(spec.template.spec.containers[0].env)'
```

Values that come from Secret Manager show as references, not values. `gcloud run jobs describe wisestack-migrate` does the same for a job.

## ECS Fargate

```bash
aws ecs describe-task-definition --task-definition wisestack-web \
  --query 'taskDefinition.containerDefinitions[0].[environment,secrets]'
```

Plain values are listed; secrets show their Secrets Manager ARNs. To see what a running task uses, check which task definition revision the service runs: `aws ecs describe-services --cluster C --services wisestack-web --query 'services[0].taskDefinition'`.

## A Node process without containers

The settings are in the file passed to `node --env-file=…` (or your service manager's unit). On Linux, a running process's own copy: `sudo cat /proc/<pid>/environ | tr '\0' '\n' | cut -d= -f1`.

## Defaults when a setting is missing

A setting that isn't set still has a value. These are the ones that most often surprise:

| Setting | Unset means |
| --- | --- |
| `INFERENCE_MODE` | `live` in a built image (every container); `mock` under `pnpm dev`, unless `LLM_OVERRIDE_URL` is set |
| `BILLING_MOCK_PAYMENTS` | Off in a built image, on under `pnpm dev` unless `STRIPE_SECRET_KEY` is set |
| `BILLING_CHECKOUT_ENABLED` | On: customers can buy once Stripe is set up |
| `USE_REAL_EMAIL_SERVICE` | Off: emails are written to the log, not sent |
| `LOG_SINK` / `LOG_LEVEL` | `stdout` / `info` in a built image (`debug` under `pnpm dev`) |
| `WORKER_CONCURRENCY` | 4 jobs per worker |
| `MAINTENANCE_INTERVAL_SECONDS` | 300 |
| `LOG_FILE_FALLBACK` | `auto`: log files are kept unless Grafana or Splunk collects the logs ([runbook 17](17-logs.md)) |
| `OTEL_ENABLED` | On in a built image, off under `pnpm dev` |

The full list, with what each does, is in [control.env.example](../../deploy/vps/env/control.env.example) and [run without containers](../../deploy/README.md#run-without-containers).
