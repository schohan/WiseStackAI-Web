# Production readiness

What is in place for a first release, and what is still open. Use it with the [feature inventory](application-features.md), the [staging acceptance checklist](release/staging-acceptance.md) and the [runbooks](runbooks/README.md).

## In place

- **CI** (`.github/workflows/web.yml`): `pnpm astro check`, `pnpm check:svelte`, `pnpm build` and `pnpm test:run`; a Playwright smoke job (health probes, sign-in, login hydration) against a fresh MongoDB with the app in `ROLE=all`; shellcheck and `docker compose config` for `deploy/`; and a stack job that runs `deploy/ops up dev` with two web and two worker replicas, a mock Quick Compare through the gateway, and a maintenance pass.
- **Probes:** `GET /api/healthz` (liveness, touches nothing) and `GET /api/readyz` (pings MongoDB, 503 when it can't). Neither needs a session.
- **Runtime:** one image, `ROLE=web|worker`, a scheduler running `main.mjs maintenance` under a database lease, the MongoDB job queue and S3-compatible storage. See [deploy/README.md](../deploy/README.md) and [containers](02-architecture/02-containers.md).
- **Scale-out, checked on the local compose stack** (two web, two workers): a killed worker's benchmark was resumed by the other worker after its lease ran out; a cancel sent through the gateway stopped a run on another container in about 2 s; stopping a web replica left the gateway answering; backup and restore round-tripped the database and the bucket.
- **VPS playbook** ([deploy/vps/README.md](../deploy/vps/README.md)): provisioning, migrations and seeds on release, backups, and automatic rollback on a failed release. A full release cycle was rehearsed locally with local MongoDB standing in for Atlas.
- **Startup checks:** `main.mjs check-env` and every command check the settings for their role (`src/runtime/env-check.ts`). Production refuses `FILE_STORAGE_PROVIDER=local` for web and worker, and `LLM_OVERRIDE_URL`. Renamed variables (`FEATURE_OPENROUTER_MODEL_MATCHER`, `FEATURE_OPENROUTER_TRIALS` → `FEATURE_OPENROUTER_QUICK_COMPARE`) stop startup (`src/lib/legacy-env.ts`).
- **Provider keys** are platform provider connections, encrypted with `PROVIDER_CREDENTIALS_KEY` and resolved per call in the worker. See [provider connections](03-modules/provider-connections.md).

## Open before the first production cutover

1. **Pick the host.** No staging or production environment exists yet. Run the VPS playbook (or a managed platform from `deploy/README.md`) against Atlas and a real host for the first time.
2. **Agree the launch surface.** List the providers and workflows on at launch (live billing, synthesis, Quick Compare, drift, external agent access) and check public claims against it.
3. **Run the staging checklist** ([release/staging-acceptance.md](release/staging-acceptance.md)) with an owner per row, including live runs with each launch provider and, if live billing ships, Stripe checkout, webhooks and reconciliation.
4. **Rehearse recovery on the real host:** migrations, backup restore, and rollback. Queued and running jobs live in `jobQueue`; a stopped worker's job is taken over after its lease expires and a benchmark resumes from its finished units. Migrations are not reverted on rollback.
5. **Alerting.** Built, not yet running anywhere: `MONITORING=1` and `deploy/ops alerts` ([runbook 22](runbooks/22-monitoring-and-alerts.md)) cover readiness, the scheduler, stuck jobs, errors, disk, memory, backups and a silent server. Still to do per environment: connect it, and test that an alert arrives. Full target: Alert on request errors, `/api/readyz` failures, stuck or failed jobs, provider failures and webhook delivery failures. Logs are JSON lines on stdout; correlate web and worker logs by run id, and confirm logs hold no secrets or dataset content.
6. **People.** Name a cutover owner, an incident contact and the rollback conditions, and record the tested image tag.
7. **ANS and DNS** for external agent access, if it is in the launch surface: the [checklist](02-architecture/06-external-agent-access.md#8-ans-registration-checklist).

## Deploy settings

File storage (case images, Quick Compare attachments, generation sources):

- `FILE_STORAGE_PROVIDER=s3` in every deployed environment; `local` only for `pnpm dev`.
- Set `FILE_STORAGE_S3_BUCKET`, and optionally `FILE_STORAGE_S3_PREFIX` and `FILE_STORAGE_S3_REGION`.
- For R2, GCS (HMAC keys), SeaweedFS or another S3-compatible store, set `FILE_STORAGE_S3_ENDPOINT` (path-style addressing, `FILE_STORAGE_S3_FORCE_PATH_STYLE`). On AWS S3 objects are encrypted with AES256; other stores use their default encryption.
- Each org's "Uploaded case files" retention setting decides how long files are kept; the maintenance pass deletes expired ones.

The full list of settings per role is in `src/runtime/env-check.ts` and [deploy/README.md](../deploy/README.md).
