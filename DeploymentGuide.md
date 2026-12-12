# Deploy WiseStackAI

> **Setting up a new environment?** Follow the [deployment playbooks](deploy/README.md). The [VPS playbook](deploy/vps/README.md) builds the image, initializes Atlas and runs releases with `deploy/ops`. This page is the settings reference behind them and the manual path for running the app without containers.

WiseStackAI is one Node application. The same build runs as a web process (pages and API) and as one or more worker processes that run queued jobs: Quick Compare, Quick Prompt, golden synthesis, benchmarks and drift re-checks (see **Process role and background jobs**). Both use one MongoDB database, which also holds the job queue.

## Table of contents

- [Initialize the database](#initialize-the-database)
- [Deploy the app](#deploy-the-app)
  - [Configure the app](#configure-the-app)
  - [Build and run the Node processes](#build-and-run-the-node-processes)
  - [Verify the deployment](#verify-the-deployment)

## Initialize the database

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

## Deploy the app

### Configure the app

**The operational admin must set these at runtime**

- `DATABASE_URL` is the same MongoDB connection string used for migrations and seeds.
- `BETTER_AUTH_URL` is the public HTTPS origin, such as `https://app.example.com`. Set `BETTER_AUTH_SECRET` to a stable secret generated with `openssl rand -hex 32`.

Store those settings as `KEY=value` assignments in a restricted runtime file such as `~/wisestack/production/config/control.env` (mode 600) or inject them from your deployment platform. The superadmin credentials belong in the bootstrap environment.

**Set these when enabling the corresponding feature**

- Saved provider connections require a stable `PROVIDER_CREDENTIALS_KEY` generated with `openssl rand -base64 32`. The worker reads the saved credentials for each model call; no key is stored with a queued job.
- Golden synthesis in production uses `FEATURE_GOLDEN_SYNTHESIS=true`. Select the platform model in the control plane or set `SYNTHESIS_INFERENCE_ID` as the model fallback. It runs in the worker and follows `INFERENCE_MODE`.

**Process role and background jobs**

- `ROLE` picks what a process runs: `web` (pages and API, the default), `worker` (background jobs) or `all` (both in one process). Run one or more `web` processes and one or more `worker` processes from the same build and settings; any number of each can share one database.
- `WORKER_CONCURRENCY` is how many jobs one worker process runs at once. Default 4.
- Quick Compare, Quick Prompt, golden synthesis, benchmarks and drift re-checks run in the worker. In mock mode benchmarks still run the real scoring, against a deterministic mock model. `INFERENCE_MODE` is `live` (call providers; the default in production) or `mock` (sample output, no calls; the default elsewhere). A built release always counts as production, like the Astro server build; set `INFERENCE_MODE=mock` to run one without calling providers. Live calls use the org's provider connections, or `OPENROUTER_API_KEY` for OpenRouter models. `OPENROUTER_TIMEOUT_MS` (default 60000) bounds one call and `OPENROUTER_CHAT_URL` overrides the endpoint.
- `LLM_OVERRIDE_URL` (development only, refused in production) sends every model call to one local OpenAI-compatible server, for example Ollama, and turns live mode on. `LLM_OVERRIDE_TIMEOUT_MS` defaults to 600000.

Uploads (case files, Quick Compare attachments, generation sources) go to an S3-compatible bucket: set `FILE_STORAGE_PROVIDER=s3`, `FILE_STORAGE_S3_BUCKET` and the access keys (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`), or rely on the host's IAM role. For Cloudflare R2, GCS (HMAC keys) or a self-hosted store, also set `FILE_STORAGE_S3_ENDPOINT`; path-style addressing is then on by default (`FILE_STORAGE_S3_FORCE_PATH_STYLE`). Web stores the files and the worker reads them, so both use the same bucket. Local-disk storage (`FILE_STORAGE_PROVIDER=local`) is for development and `ROLE=all`; the web and worker processes refuse it in production. Logs go to stdout as JSON lines.

### Build and run the Node processes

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

Run both commands under your service manager, which restarts them after failures and collects stdout logs. Run as many workers as you need; they share the queue, and a job whose worker stops is taken over by another after its lease runs out. For this same-host setup, configure your HTTPS reverse proxy to serve the public origin and forward traffic to `127.0.0.1:4321`, preserving the public host and forwarding the HTTPS scheme. When the proxy or load balancer runs elsewhere, bind Node to a private interface reachable by the proxy.

### Verify the deployment

```bash
curl -fsS http://127.0.0.1:4321/login >/dev/null
curl -fsS https://app.example.com/api/auth/get-session
```

Open the public login page, sign in with the seeded superadmin, run a benchmark and confirm it completes; that proves a worker is taking jobs. Platform Ops (`/app/admin/ops`) shows queued and running jobs under Workers. For live verification, configure credentials for the models used by that job.

On later releases, run `node apps/control-plane/dist/runtime/main.mjs migrate` (or `pnpm initdb:prod` from a checkout) for pending migrations and seeds before starting the new build. On the VPS, `deploy/ops release` does this for you.

Scheduled work (drift scans, webhook retries, registry refresh jobs, stale-job reconcile, file and audit retention) runs in a maintenance pass: `node apps/control-plane/dist/runtime/main.mjs maintenance` runs one and exits. Schedule it every 5 minutes (a systemd timer, cron, or the platform's scheduled task); the compose stack's `scheduler` service already does. A lease in the database stops two passes from overlapping, so a schedule on several hosts is safe.

Every process checks its settings when it starts and exits with the names of any that are missing. `main.mjs check-env web` (or `worker`, `migrate`, `maintenance`) runs that check alone.
