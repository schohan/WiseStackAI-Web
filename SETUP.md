# Laptop setup

Set up a new laptop (macOS or Linux; Windows through WSL 2) to work on WiseStackAI and to run any of its environments, `dev`, `test`, `staging` or `production`, the way a server runs them.

## 1. Install the tools

- Git, and access to this repository.
- Node.js 24 (`.nvmrc`; with nvm: `nvm install && nvm use`) and pnpm 10 (`corepack enable`).
- Docker Desktop, or Docker Engine with the Compose plugin 2.30 or newer, for the Docker stacks.
- MongoDB 7 on this machine, set up once as a one-node replica set: see [create an environment's database](docs/runbooks/00-new-database.md#2-mongodb-outside-docker). Everything below uses this one `mongod`, each way of running the app in its own database.

```bash
git clone git@github.com:OWNER/wisestackai-web.git
cd wisestackai-web
pnpm install
```

## 2. Work on the code: `pnpm dev:full`

The fast loop, with hot reload. It runs the web app at http://localhost:4321, a job worker and the scheduler for timed work, with MongoDB on your machine.

1. Start MongoDB on your machine as a replica set ([how](docs/runbooks/00-new-database.md#make-it-a-replica-set); `scripts/mongostart` starts it and checks).
2. Create `.env` at the repository root (git-ignored):

   ```bash
   DATABASE_URL=mongodb://127.0.0.1:27017/wisestack_pnpm_dev
   BETTER_AUTH_SECRET=replace-with-openssl-rand-hex-32
   BETTER_AUTH_URL=http://localhost:4321
   PUBLIC_BETTER_AUTH_URL=http://localhost:4321
   SUPERADMIN_EMAIL=admin@example.com
   SUPERADMIN_PASSWORD=replace-with-a-unique-password
   ```

3. Create the database and the superadmin, then start:

   ```bash
   pnpm initdb dev
   pnpm dev:full
   ```

   `pnpm initdb dev` reads `.env`, the same settings `pnpm dev` uses. Sign in at http://localhost:4321 with `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` from `.env`.

   Keep `.env`'s database apart from the `dev` Docker stack's (`wisestack_dev`, section 3): the two have their own superadmin login and secrets, and the superadmin is created only once per database.

`pnpm dev:full` uses mock inference: sample answers, real scoring, no provider calls. `pnpm dev:full:live` calls providers; `LLM_OVERRIDE_URL` in `.env` sends every call to a local OpenAI-compatible server (Ollama, LM Studio) instead. [Runbook 01](docs/runbooks/01-local-setup-and-first-boot.md) lists the other settings, and [auth setup](docs/auth-setup.md) covers Google, GitHub and X sign-in.

## 3. Run an environment as a server does: `deploy/ops`

`deploy/ops up <env>` builds the production image from your checkout and runs the whole stack: gateway, web, worker, scheduler and S3-compatible storage, on your machine's `mongod` (start it first: step 1 above). Each environment has its own address, database, bucket, secrets and login, so all four can run at once on that one MongoDB.

```bash
deploy/ops up dev           # http://localhost:8080
deploy/ops up test          # http://test.localhost:8081
deploy/ops up staging       # http://staging.localhost:8082
deploy/ops up production    # http://production.localhost:8083
```

The first `up` of an environment runs `deploy/ops init <env>`, which writes its settings to `deploy/.local/<env>/` (git-ignored): `deploy.env`, `control.env` and `bootstrap.env`, which holds the superadmin login for that stack's address. `up` creates the stack's database (`wisestack_<env>`) from those files; to do only that, run `deploy/ops db init <env>`, not `pnpm initdb`, which sets up `pnpm dev`'s database. They follow the same templates as a server's (`deploy/vps/env/`), so a laptop copy of staging fails the same way staging would. Before it builds, `up` checks those files against each other (`DB_MODE` and `DATABASE_URL`, `STORAGE_MODE` and the S3 settings) and stops with a list of what to fix; `deploy/ops check <env>` runs the same check alone. When you edit `control.env`, keep the storage block `init` wrote (`FILE_STORAGE_PROVIDER=s3`, bucket, endpoint `http://storage:8333`, keys): web and worker run in separate containers and refuse `local`, and the in-stack storage takes its login from the keys.

| | dev, test | staging, production |
| --- | --- | --- |
| Build | Production build | Production build |
| Inference | Mock (`init --live` for real models). `LLM_OVERRIDE_URL` in `control.env` sends real calls to one local OpenAI-compatible server instead, when `INFERENCE_MODE=live` | Live: real providers (`deploy/ops check` fails on mock) |
| Simulated payments | On (`BILLING_MOCK_PAYMENTS=true`) | Off, as on a server |
| Database name check | None | Must be `wisestack_<env>` |

What a laptop can't reproduce: HTTPS with a real certificate, a public domain and the server's firewall. The stack serves plain HTTP on `localhost` addresses.

Choices:

- **Another database:** `deploy/ops init staging --db atlas` (put the Atlas URL in `deploy/.local/staging/control.env`) or `--db container` (a MongoDB inside that stack), then `deploy/ops up staging`. The default, `--db host`, is your machine's `mongod`. See [create an environment's database](docs/runbooks/00-new-database.md).
- **A particular commit:** `deploy/ops up staging --ref <tag-or-sha>` builds that commit instead of your working tree.
- **Look and operate:** `deploy/ops status|logs|shell|smoke <env>` and the rest of [deploy/ops](deploy/README.md#deployops) work the same as on a server.
- **Stop:** `deploy/ops down <env>`. Add `--volumes` to delete its data too.

The [VPS playbook](deploy/vps/README.md) puts the same environments on a server.

## 4. Test

- Unit and integration tests: `pnpm test:run`. Type check: `pnpm check` (`astro check`, then `svelte-check` for the code inside `.svelte` files).
- End-to-end (Playwright): copy `.env.e2e.example` to `.env.e2e` and fill it in, then `pnpm exec playwright install chromium` (once), `pnpm initdb test`, `pnpm dev:e2e`, and in another terminal `pnpm test:e2e`. See [test/e2e/README.md](test/e2e/README.md).
