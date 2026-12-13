# Production readiness

Review of the application checkout on November 23, 2026. Use this alongside the [feature inventory](application-features.md) and the [runbooks](runbooks/README.md).

## Before starting deployment implementation

1. **Agree on the first release surface.** Record which providers and workflows will be enabled, which are gated by plan or role, and which will stay disabled at launch. Include live billing, synthesis, Quick Compare, drift, governance, and external agent access. Review public claims against that list.
2. **Keep the release gate green.** CI runs the type check, the production build, Vitest and Playwright smoke tests against a web and worker process. See [web scripts](../package.json) and the [CI workflow](../.github/workflows/web.yml).
3. **Define the runtime and recovery plan.** Choose hosting for the image (web and worker roles). Pin runtimes and document production secrets, service URLs, OAuth redirects, and billing webhook configuration. Add a low-information Control Plane liveness endpoint and a readiness check for MongoDB. The existing `/api/admin/health` requires superadmin access. Assign an owner for registry refresh scheduling and maintenance and prove they behave as expected during a restart or when web replicas overlap. See [infrastructure](02-architecture/04-infrastructure.md).
4. **Define the staging acceptance criteria.** Require a production-like environment and a written pass/fail checklist with owners. Include tenant and role boundaries, golden dataset generation and commit, live benchmark and match runs for launch providers, and at least one provider failure or cancellation. If live billing is in scope, cover checkout, webhook delivery and retries, and credit reconciliation. Include audit events and account deletion in the checks.

## Before production cutover

- Rehearse migrations, backup restoration, and rollback. Queued and in-flight jobs live in the same database (`jobQueue`); a worker stopped mid-job hands it back, and a benchmark resumes from its finished units. Document this and confirm recovery objectives with the service owners.
- Capture staging evidence for the acceptance checklist. Verify public login and recovery paths, usage and spend limits, accessibility of the main journeys, and customer-facing support contacts.
- Alert on request errors, dependency readiness, stuck jobs, provider failures, and billing webhook retries. Use run IDs to correlate activity across web and worker logs and check that logs exclude secrets and sensitive dataset content.
- Assign a cutover owner, an incident contact, and explicit rollback conditions. Record the tested image tag.

## Release gate status (December 1, 2026)

- CI: `.github/workflows/web.yml` runs the type check, build and unit tests, plus a Playwright smoke job (health probes, sign-in, login hydration) against a fresh MongoDB, with the app running web and worker in one process. (December 11, 2026: the Python Execution Plane and its CI workflow were removed.) A `deploy-scripts` job runs shellcheck and `docker compose config`, and a `stack` job brings up the full compose stack (`deploy/ops up local`), scales it to two web and two workers, and runs the smoke test and a maintenance pass.
- Public probes: `GET /api/healthz` (liveness, never touches dependencies) and `GET /api/readyz` (pings MongoDB, 503 when it can't). Neither needs a session or reveals anything about the deployment.
- Staging acceptance checklist: [release/staging-acceptance.md](release/staging-acceptance.md).
- Deployment (December 7, 2026): [VPS playbook](../deploy/vps/README.md) with Docker Compose, Caddy and Atlas. It covers provisioning, migrations and seeds on release, backups, a maintenance loop, and automatic rollback. A full release cycle was rehearsed locally, with local MongoDB standing in for Atlas. Not yet run against Atlas or on a real host.
- Scale-out (December 11, 2026): one image, `ROLE=web|worker`, a MongoDB job queue, S3-compatible storage and a maintenance lease; see [deploy/README.md](../deploy/README.md). Checked on the local compose stack with two web and two workers: a SIGKILLed worker's benchmark was resumed by the other worker after its lease ran out and completed; a cancel sent through the gateway stopped a running benchmark on another container within about 2 s; stopping a web replica left the gateway answering; backup and restore round-tripped the database and the bucket. Not yet run on a real host or a managed platform.
- Org provider credentials: security design draft in [03-modules/provider-connections/security-design.md](03-modules/provider-connections/security-design.md).

## Environment variables to set at deploy

**Renamed.** The app refuses to start while an old name is set, and the error names the replacement.

| Old | New |
| --- | --- |
| `FEATURE_OPENROUTER_MODEL_MATCHER`, `FEATURE_OPENROUTER_TRIALS` | `FEATURE_OPENROUTER_QUICK_COMPARE` |

**Removed** with the compose stack: `MAINTENANCE_WORKER_SECRET` (maintenance is now the `main.mjs maintenance` command, not an HTTP endpoint) and the GCS-specific storage provider (use GCS through `FILE_STORAGE_S3_ENDPOINT`).

**Removed** with the Python Execution Plane: every `EXEC_*` setting, `EXECUTION_PLANE_URL`, `BENCHMARK_BACKEND_URL`, `INTERNAL_SERVICE_TOKEN`, `MOCK_DEFAULT_SCENARIO`, `FILE_STORAGE_PUBLIC_URL` and `FILE_STORAGE_SIGNING_SECRET`. Nothing reads them; delete them from env files.

**File storage** (case images, Quick Compare attachments, generation sources):

- `FILE_STORAGE_PROVIDER`: `s3` in every deployed environment, `local` for `pnpm dev`. Web and worker processes refuse `local` in production, because they run in separate containers and the worker reads the files web stored.
- With `s3`:
  - set `FILE_STORAGE_S3_BUCKET`, plus optionally `FILE_STORAGE_S3_PREFIX` and `FILE_STORAGE_S3_REGION`;
  - for Cloudflare R2, GCS (HMAC keys), SeaweedFS or another S3-compatible store, set `FILE_STORAGE_S3_ENDPOINT` (path-style addressing follows, `FILE_STORAGE_S3_FORCE_PATH_STYLE`);
  - on AWS S3 (no endpoint), objects are encrypted with AES256; other stores use their own default encryption.
- Each organisation's "Uploaded case files" retention setting controls how long files are kept. The maintenance job deletes expired files.

## Observed release-check findings

- The web build completed and 26 focused tests passed across workspace navigation, dataset rendering, synthesis contracts and draft mapping, and registry promotion. The full Vitest run was inconclusive because the sandbox denied local listeners used by MongoDB. Browser and live-provider workflows still need staging verification.

- The web build emits an Astro warning that `getStaticPaths()` is ignored on the dynamic blog route. Include published article URLs in staging smoke tests.
