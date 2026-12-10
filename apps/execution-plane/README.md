# Execution Plane

The FastAPI service runs benchmarks, golden synthesis, and Quick Compare jobs. It uses its own MongoDB database and serves both job polling and optional benchmark callbacks to the Control Plane.

## Run locally

Start local MongoDB and configure `EXEC_JOB_DATABASE_URL` with a dedicated database. Use [.env.example](.env.example) to set up `apps/execution-plane/.env`.

```bash
cd apps/execution-plane
python3.12 -m venv .venv
.venv/bin/python -m pip install -e '.[dev]'
```

From the repository root, run `pnpm bg:py`. Set `EXECUTION_PLANE_URL` in `apps/control-plane/.env` to `http://localhost:8001` and give both apps the same internal service token. Use [the local operations guide](../../docs/02-architecture/04-infrastructure.md) for tips on switching from the TypeScript mock.

## Test and deploy

- Run `pnpm test:bg:py` from the repository root. Tests create and drop isolated databases. Set `EXEC_TEST_MONGO_URL` to use a separate test server.
- Use `apps/execution-plane/` as the Docker build context. The [deployment guide](../../DeploymentGuide.md) covers production settings and readiness checks.

## Documentation

- [Maintainer guide](docs/README.md) maps the jobs, code, and configuration.
- [API reference](docs/api-reference.md) documents the HTTP surface.
- [Runbook](docs/runbook.md) covers deploys, logging, and stuck jobs.
