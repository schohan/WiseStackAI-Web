# Deploy WiseStackAI

> **Setting up a new environment?** Follow the [deployment playbooks](deploy/README.md). The [VPS playbook](deploy/vps/README.md) builds both images, initializes Atlas and runs releases with `deploy/vps/release.sh`. This page is the settings reference behind them and the manual path for running the services without containers.

The FastAPI Execution Plane runs benchmark jobs. Quick Compare, Quick Prompt and golden synthesis run in the control plane's worker (see **Process role and background jobs**). Deploy it from its own Docker image on port `8001`. It uses MongoDB for job state and can serve its API independently of Astro. The Astro control plane uses its own MongoDB database for user accounts and application data. Both services can use the same cluster.

## Table of contents

- [Provision MongoDB for execution jobs](#provision-mongodb-for-execution-jobs)
- [Configure the Python container](#configure-the-python-container)
- [Deploy the Python Execution Plane](#deploy-the-python-execution-plane)
- [Initialize the control-plane database](#initialize-the-control-plane-database)
- [Deploy the Astro control plane](#deploy-the-astro-control-plane)
  - [Configure the control plane](#configure-the-control-plane)
  - [Build and run the Node server](#build-and-run-the-node-server)
  - [Verify the deployment](#verify-the-deployment)

## Provision MongoDB for execution jobs

Use a managed MongoDB cluster or a durable replica set reachable from the container over TLS. Create an execution-plane database user with `readWrite` on a dedicated database such as `execution_plane`. The service creates collections and indexes at startup. Enable backups and route writes to the primary with retryable writes and majority write concern. For the initial MongoDB deployment, start with an empty execution database. Keep that database and the seal key across subsequent releases so jobs can resume.

## Configure the Python container

Create the container env file from the checked-in template. Run these commands from the repo root.

```bash
cd apps/execution-plane
umask 077
cp -n .env.production.example .env.production
```

Fill in the three required values below. In production, supply secrets through your deployment platform's secret manager or a restricted env file. For the Docker env file, use plain `KEY=value` lines without shell quoting.

**The operational admin must set these for production**

- `EXEC_INTERNAL_SERVICE_TOKEN` is a strong, random shared bearer token. Generate one with `openssl rand -hex 32` and give the same value to the control plane as `INTERNAL_SERVICE_TOKEN`, or to your direct API caller.
- `EXEC_JOB_DATABASE_URL` is the MongoDB URI including the database name, for example `mongodb+srv://USER:PASSWORD@CLUSTER/execution_plane?retryWrites=true&w=majority`. Percent-encode reserved characters in credentials.
- `EXEC_JOB_SEAL_KEY` is a separate, stable secret used to encrypt provider API keys stored with jobs. Generate it with `openssl rand -hex 32` and retain it with the database's recovery material. The service requires it at startup with live inference, live synthesis, or the live Quick Compare flag enabled.

**Set these when enabling the corresponding feature**

- Callbacks to Astro use `EXEC_CONTROL_PLANE_URL`, the Astro server's base URL as seen from the container. Leave it unset for polling or standalone API use.
- Splunk logging uses `EXEC_LOG_SINK=splunk` and requires `EXEC_SPLUNK_HEC_URL` and `EXEC_SPLUNK_HEC_TOKEN`. File logging uses `EXEC_LOG_SINK=file` and needs a writable log directory for container UID `10001`. Mount a directory if logs must persist across replacements.

Live benchmarks need API credentials for the models they call. Supply provider API keys in the job payload, or set `EXEC_OPENROUTER_API_KEY` as the service-wide fallback for OpenRouter calls.

**These settings can use their defaults**

- `EXEC_INFERENCE_MODE=live`.
- `EXEC_LOG_LEVEL=INFO` and `EXEC_LOG_SINK=stdout`.
- `EXEC_JOB_LEASE_SECONDS=60`, `EXEC_UNIT_MAX_ATTEMPTS=3`, and `EXEC_MAX_CONCURRENT_RECORDS_PER_RUN=8`.
- `EXEC_CALLBACK_MAX_ATTEMPTS=8` and `EXEC_CALLBACK_POLL_SECONDS=1.0` when callbacks are configured.
- Provider endpoints and timeouts use the defaults in [Python settings](apps/execution-plane/app/config.py). The image listens on port `8001` with one Uvicorn worker. Change the published host port if needed.

## Deploy the Python Execution Plane

Build and start the container from `apps/execution-plane`.

```bash
docker build -t wisestack-execution-plane:release .
docker run -d --name execution-plane --restart unless-stopped \
  --env-file .env.production \
  -p 127.0.0.1:8001:8001 \
  wisestack-execution-plane:release

curl -fsS http://127.0.0.1:8001/healthz
curl -fsS http://127.0.0.1:8001/readyz
docker logs --tail 50 execution-plane
```

The build context contains the Python service and its lockfile. Use a private container network or a private HTTPS endpoint when the caller runs on another host. The example publishes the port to the Docker host's loopback interface for local checks. Wait for `/readyz` to return HTTP 200 before sending jobs. It checks the MongoDB connection. Job endpoints require `Authorization: Bearer <service token>`. Start with one replica and see the [runbook](apps/execution-plane/docs/runbook.md) for draining and rollback.

## Initialize the control-plane database

1. Provision a durable MongoDB deployment and a credential with permission to create collections and indexes and read and write data in the target database. Include the database name in `DATABASE_URL`. MongoDB creates the database when the migration runner first writes to it.
2. From the repo root, use Node.js 20.19 or newer and pnpm. Put the following required bootstrap values in the **repo root** `.env.production` as shell-compatible assignments. Restrict access to the file.

   - `DATABASE_URL` is the MongoDB connection string, such as `mongodb+srv://USER:PASSWORD@CLUSTER/wisestackai`.
   - `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` create the first Platform Ops login. Use a real operator email and a unique password. `SUPERADMIN_NAME` defaults to `Superadmin` and can be omitted.

3. Install the dependencies and run migrations followed by seeds.

   ```bash
   pnpm install --frozen-lockfile
   pnpm initdb:prod
   ```

   `initdb:prod` runs `pnpm db:migrate` and then `pnpm db:seed`. The seeds create the superadmin and its default organization, roles, system configuration, billing tiers, and model registry data. Applied migrations and seeds are tracked by version. Use `pnpm db:reset-password` with the target `DATABASE_URL`, `SUPERADMIN_EMAIL`, and new `SUPERADMIN_PASSWORD` exported if you need to reset the seeded account. Use test-user fixtures only in disposable environments.

## Deploy the Astro control plane

### Configure the control plane

**The operational admin must set these at runtime**

- `DATABASE_URL` is the same MongoDB connection string used for migrations and seeds.
- `BETTER_AUTH_URL` is the public HTTPS origin, such as `https://app.example.com`. Set `BETTER_AUTH_SECRET` to a stable secret generated with `openssl rand -hex 32`.
- `EXECUTION_PLANE_URL` is the private Python service URL reachable from Node. Use `http://127.0.0.1:8001` for Node on the Docker host with the loopback mapping above. Use the service's private address for a remote host. If `BENCHMARK_BACKEND_URL` is already set, update it too or remove it because it takes precedence.
- `INTERNAL_SERVICE_TOKEN` must match the Python service's `EXEC_INTERNAL_SERVICE_TOKEN`.

Store those settings as `KEY=value` assignments in a restricted runtime file such as `~/wisestack/production/config/control.env` (mode 600) or inject them from your deployment platform. The superadmin credentials belong in the bootstrap environment.

**Set these when enabling the corresponding feature**

- Saved provider connections require a stable `PROVIDER_CREDENTIALS_KEY` generated with `openssl rand -base64 32`. Configure the provider API credentials in the control plane so it can pass them with live jobs.
- Golden synthesis in production uses `FEATURE_GOLDEN_SYNTHESIS=true`. Select the platform model in the control plane or set `SYNTHESIS_INFERENCE_ID` as the model fallback. It runs in the worker and follows `INFERENCE_MODE`.

**Process role and background jobs**

- `ROLE` picks what a process runs: `web` (pages and API, the default), `worker` (background jobs) or `all` (both in one process). Run one or more `web` processes and one or more `worker` processes from the same build and settings; any number of each can share one database.
- `WORKER_CONCURRENCY` is how many jobs one worker process runs at once. Default 4.
- Quick Compare, Quick Prompt, golden synthesis, benchmarks and drift re-checks run in the worker. In mock mode benchmarks still run the real scoring, against a deterministic mock model. `INFERENCE_MODE` is `live` (call providers; the default in production) or `mock` (sample output, no calls; the default elsewhere). A built release always counts as production, like the Astro server build; set `INFERENCE_MODE=mock` to run one without calling providers. Live calls use the org's provider connections, or `OPENROUTER_API_KEY` for OpenRouter models. `OPENROUTER_TIMEOUT_MS` (default 60000) bounds one call and `OPENROUTER_CHAT_URL` overrides the endpoint.
- `LLM_OVERRIDE_URL` (development only, refused in production) sends every model call to one local OpenAI-compatible server, for example Ollama, and turns live mode on. `LLM_OVERRIDE_TIMEOUT_MS` defaults to 600000.

Local file storage and stdout logging can use their defaults. For persistent dataset uploads, point `FILE_STORAGE_LOCAL_PATH` at a durable directory writable by the Node service user. Its default is `./data/uploads` relative to the working directory.

### Build and run the Node server

Use Node.js 20.19 or newer and pnpm. From the repo root, install dependencies and build the release with the public auth origin available to the browser bundle. Set `PUBLIC_BETTER_AUTH_URL` to the same origin as `BETTER_AUTH_URL`.

```bash
pnpm install --frozen-lockfile
PUBLIC_BETTER_AUTH_URL=https://app.example.com pnpm build
```

Start the process from the repo root. Keep `apps/control-plane/dist` (it holds `server`, `client` and `runtime`) and the installed workspace dependencies together with the release. `dist/runtime/main.mjs` starts the Astro server, the job worker or both, depending on `ROLE`.

```bash
NODE_ENV=production ROLE=web HOST=127.0.0.1 PORT=4321 \
  node --env-file=$HOME/wisestack/production/config/control.env apps/control-plane/dist/runtime/main.mjs
NODE_ENV=production ROLE=worker \
  node --env-file=$HOME/wisestack/production/config/control.env apps/control-plane/dist/runtime/main.mjs
```

Use that command in your service manager to restart the process after failures and collect stdout logs. For this same-host setup, configure your HTTPS reverse proxy to serve the public origin and forward traffic to `127.0.0.1:4321`, preserving the public host and forwarding the HTTPS scheme. When the proxy or load balancer runs elsewhere, bind Node to a private interface reachable by the proxy.

### Verify the deployment

```bash
curl -fsS http://127.0.0.1:4321/login >/dev/null
curl -fsS https://app.example.com/api/auth/get-session
```

Open the public login page, sign in with the seeded superadmin, and submit and confirm completion of a benchmark job to verify the connection to Python. For live verification, configure credentials for the models used by that job.

On later control-plane releases, run `pnpm initdb:prod` for pending migrations and seeds before starting the new Node build. For Python-only releases, reuse the execution-plane MongoDB database and the seal key. On the VPS, `release.sh` does both steps for you.

Scheduled work (drift scans, webhook retries, registry refresh jobs, stale-job reconcile, file and audit retention) runs only when something calls `POST /api/internal/maintenance` with `Authorization: Bearer $MAINTENANCE_WORKER_SECRET` and a JSON content type. Run `node deploy/vps/maintenance.mjs --loop` next to the server; the container setups already include it. Block `/api/internal/*` at your public proxy.
