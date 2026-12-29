# VPS playbook

Bring up one WiseStackAI environment on a rented Linux VPS with Docker Compose, MongoDB and an S3-compatible bucket. The environment is `staging` or `production` (aliases `stage`, `prod`), or `dev` or `test` for a shared development or QA server. Every step goes through `deploy/ops` (see [deploy/README.md](../README.md) for the stack's shape and the container contract). The same steps work on a dedicated VM, and on an existing server on your local network with a local MongoDB (see [Existing LAN server](#existing-lan-server)). Do staging first, pass the [staging acceptance checklist](../../docs/release/staging-acceptance.md), then repeat for production on a **separate** host.

**Most servers should use the script instead:** `deploy/server/setup.sh` and one settings file do these steps for you, plus off-site backups, logs and alerts ([set up a server](../../docs/runbooks/21-set-up-a-server.md)). Follow this page when you want to do each step yourself, or need uploads stored on the server (`STORAGE_MODE=container`), which the script doesn't support. [Which one to use](../README.md#server-or-vps) compares them. On a server the script set up, change settings in `setup.conf`, not in the files described here.

**Rehearse on a laptop first.** `deploy/ops up staging` (or `production`) runs the same image, compose file and settings templates on your machine, with no VPS, no root and no DNS. See [laptop setup](../../SETUP.md#3-run-an-environment-as-a-server-does-deployops). What a laptop can't rehearse is this page's host steps: provisioning, DNS, Let's Encrypt and the firewall.

Three settings in `deploy.env` decide the shape:

| Setting | Values | Default |
| --- | --- | --- |
| `DB_MODE` | `atlas` (MongoDB Atlas), `container` (a `mongo:7` container in the stack), `host` (a `mongod` outside Docker: on the server, or another server you run). See [create an environment's database](../../docs/runbooks/00-new-database.md). | `atlas` |
| `STORAGE_MODE` | `external` (AWS S3, Cloudflare R2, GCS with HMAC keys), `container` (SeaweedFS in the stack, for LAN staging) | `external` |
| `TLS_MODE` | `acme` (Let's Encrypt, public DNS), `internal` (Caddy's own CA, for a LAN), `off` (plain HTTP, trusted networks only) | `acme` |

## Contents

1. [Before you start](#1-before-you-start)
2. [Set up the database](#2-set-up-the-database)
3. [Provision the host](#3-provision-the-host)
4. [Point DNS at the host](#4-point-dns-at-the-host)
5. [Write the environment config](#5-write-the-environment-config)
6. [First release](#6-first-release)
7. [Verify](#7-verify)
8. [Later releases](#later-releases)
9. [Roll back](#roll-back)
10. [Backups](#backups)
11. [Restore](#restore)
12. [Operate](#operate)
13. [Existing LAN server](#existing-lan-server)
14. [Preflight checks (ops check)](#preflight-checks-ops-check)

## 1. Before you start

You need:

- A VPS running Ubuntu 22.04/24.04 or Debian 12 with a static public IPv4 address, at least 2 vCPU, 2 GB RAM (4 GB is comfortable) and 25 GB of disk. You need root SSH access.
- A domain you control, such as `staging.example.com` or `app.example.com`.
- A MongoDB Atlas account.
- An S3-compatible bucket for uploads (AWS S3, Cloudflare R2, or GCS with HMAC keys), with an access key limited to that bucket. Web stores uploads and the worker reads them, so both need the same bucket.
- Read access from the host to this git repository. A GitHub deploy key is enough.

One environment runs per host, because the gateway owns ports 80 and 443.

## 2. Set up the database

Create the environment's database and its user before the first release, as [create an environment's database](../../docs/runbooks/00-new-database.md) describes: [Atlas](../../docs/runbooks/00-new-database.md#3-mongodb-atlas) for staging and production, or [MongoDB outside Docker](../../docs/runbooks/00-new-database.md#2-mongodb-outside-docker) on this or another server. The database is `wisestack_<env>`, the user has `readWrite` on it only, and the server's public IPv4 (printed by `provision.sh`) is the only address in Atlas's access list.

The migrate step refuses to run unless the URL names `wisestack_<env>`, and with `DB_MODE=atlas` an `*.mongodb.net` host. This stops a staging config from migrating the production database.

## 3. Provision the host

Copy the script to the host and run it once as root:

```bash
scp deploy/vps/provision.sh root@HOST:/root/
ssh root@HOST 'bash /root/provision.sh staging'      # or, from a checkout on the host: sudo deploy/ops provision staging
```

The script:

- installs Docker Engine and the Compose plugin from Docker's apt repository, and rotates container logs;
- allows only SSH, HTTP and HTTPS through the firewall;
- adds 2 GB of swap on small hosts (the image build needs it);
- turns on unattended security upgrades;
- creates the `wisestack` deploy user (in the `docker` group, with root's SSH keys copied over) and its deployment folder, `~/wisestack`.

Everything for an environment lives in that one folder in the deploy user's home. The scripts find it by themselves.

```
~/wisestack/
├── <env>/
│   ├── config/      deploy.env, control.env, bootstrap.env (mode 700)
│   ├── repo/        git mirror the releases build from
│   ├── releases/    one folder per deployed commit
│   └── current      link to the live release
└── backups/<env>/   ops backup output
```

It sits under `/home` on purpose: snap Docker can only reach non-hidden paths there.

Give the deploy user read access to the repository. For example, generate a key as `wisestack` with `ssh-keygen -t ed25519` and add the public key as a read-only GitHub deploy key.

## 4. Point DNS at the host

Create an `A` record (and an `AAAA` record if the host has IPv6) from the domain to the host. Caddy gets a Let's Encrypt certificate on first start, so DNS must resolve before the first release.

**Cloudflare:** keep the record **DNS only** (grey cloud) for the first release. To proxy it afterwards, set SSL/TLS mode to **Full (strict)**. Leave "Always Use HTTPS" off: Caddy already redirects, and renewals over HTTP-01 need plain HTTP to reach it.

## 5. Write the environment config

As the deploy user, copy the templates into `~/wisestack/<env>/config/` and fill them in. Each template explains its keys.

```bash
sudo -iu wisestack
git clone git@github.com:OWNER/wisestackai-web.git ~/wisestackai-web
cd ~/wisestack/staging/config
for f in deploy control bootstrap; do cp ~/wisestackai-web/deploy/vps/env/$f.env.example $f.env; done
chmod 600 *.env
```

| File | Read by | Must set |
| --- | --- | --- |
| `deploy.env` | `deploy/ops` and the scripts it runs | `SITE_DOMAIN`, `REPO_URL`, `DB_MODE`, `STORAGE_MODE` |
| `control.env` | every app container (web, worker, scheduler, migrate) | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `PROVIDER_CREDENTIALS_KEY`, `FILE_STORAGE_S3_BUCKET` and its access keys |
| `bootstrap.env` | the migrate container only | `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` |
| `backup.env` (optional) | `ops backup`, `ops offsite` | The bucket and key for off-site backups |
| `monitoring.env` (with `MONITORING=1`) | the monitor container | Where logs and metrics go ([runbook 22](../../docs/runbooks/22-monitoring-and-alerts.md)) |

Generate each secret with `openssl rand -hex 32` (`openssl rand -base64 32` for `PROVIDER_CREDENTIALS_KEY`). Never reuse a value across environments.

Then run `deploy/ops secrets <env> passphrase` once the first release is up, and save the passphrase it shows in your password manager. It puts `BETTER_AUTH_SECRET`, `PROVIDER_CREDENTIALS_KEY` and the other settings into each backup, encrypted ([runbook 25](../../docs/runbooks/25-secrets.md)). Losing those two logs everyone out or loses saved provider keys. `control.env` uses Docker's raw format: `KEY=value`, with no quotes and no `export`.

Each app container checks its own settings when it starts and exits with a list of what is missing. For the optional settings (features, email, social sign-in, Stripe, storage endpoints, logging), see [control.env.example](env/control.env.example), [run without containers](../README.md#run-without-containers), [sign-in setup](../../docs/auth-setup.md) and [production readiness](../../docs/production-readiness.md#deploy-settings).

## 6. First release

As the deploy user:

```bash
~/wisestackai-web/deploy/ops check staging       # fix any FAIL lines first
~/wisestackai-web/deploy/ops release staging main
```

`ops release` runs the same [preflight](#preflight-checks-ops-check) and stops if anything fails (`SKIP_CHECK_ENV=1` bypasses it). Then it:

1. mirrors the repository into `~/wisestack/<env>/repo` and exports the commit into `~/wisestack/<env>/releases/<sha>`, so no stray local files reach the build;
2. builds one image, `wisestack:<env>-<sha>`, with the site URL (`https://SITE_DOMAIN`, or `http://` when `TLS_MODE=off`) baked into the browser bundle;
3. backs up the database and the bucket (on every release after the first);
4. runs the migrate container (`main.mjs migrate`), which validates the database target and runs migrations and seeds;
5. starts the gateway, web, worker and scheduler containers at the replica counts in `deploy.env`, waits for their health checks, then checks `/api/readyz` through the gateway (with `TLS_MODE=internal` or `off` it calls this host's gateway directly, since LAN names often don't resolve on the server itself);
6. records the release as `current` (the old one becomes `previous`) and prunes old releases and images. `KEEP_RELEASES` defaults to 3.

If step 5 fails and an earlier release exists, the script starts that release again and exits non-zero. Set `SKIP_PUBLIC_CHECK=1` to let the public HTTPS check fail without failing the release, for example while DNS is still propagating.

Keep `bootstrap.env` in place: the migrate step checks for it on every release, though the superadmin is only created on an empty database. Change the superadmin password after the first sign-in.

## 7. Verify

```bash
curl -fsS https://staging.example.com/api/healthz
curl -fsS https://staging.example.com/api/readyz
~/wisestack/staging/current/deploy/ops status staging
~/wisestack/staging/current/deploy/ops logs staging scheduler --since 10m   # expect "maintenance done" every 5 minutes
```

Then sign in as the superadmin, connect a provider and ingest models from the admin registry, and run a benchmark end to end. Work through the [staging acceptance checklist](../../docs/release/staging-acceptance.md).

## Later releases

```bash
~/wisestack/staging/current/deploy/ops release staging <branch|tag|sha>
```

Deploy production from a tag or SHA that already passed on staging. Each release takes a backup, applies pending migrations and seeds, then replaces the containers. Web containers get 15 s to finish open requests; workers stop and hand back the jobs they hold, and the new workers pick them up. A benchmark resumes from its finished units (see the [benchmark runbook](../../docs/runbooks/08-benchmark-runs.md)). A worker that dies without handing back is covered too: its lease runs out after 60 s and another worker takes the job.

To change capacity: `deploy/ops scale <env> web=2 worker=3`. The counts are saved in `deploy.env`, so the next release keeps them. Web replicas share sign-in rate limits, live updates and cancel through MongoDB, so any replica can serve any request.

## Roll back

```bash
~/wisestack/staging/current/deploy/ops rollback staging
```

This starts the previous release's images. It **does not** revert the database.

- **Additive migrations** add collections, indexes or optional fields. The previous images keep working, so the image rollback is enough.
- **Renames, removals, or changes to the meaning of a field** can break the old code. Restore the pre-release backup (next section) and then roll back the images. Mark such migrations in the PR and plan a maintenance window.

## Backups

`ops release` backs up before every migration. Schedule a nightly one too, as the deploy user:

```bash
~/wisestack/staging/current/deploy/ops backup staging --schedule
```

Each run writes `~/wisestack/backups/<env>/<timestamp>/` with `control.archive.gz` (mongodump) and `storage/` (a copy of the bucket), the settings encrypted, and checksums, and keeps the newest `BACKUP_KEEP` good ones (default 14). With a `backup.env`, each also goes to a second bucket ([runbook 19](../../docs/runbooks/19-backups-and-restore.md#copy-it-off-the-host)). On production, rely on Atlas cloud backup as the primary database backup, and turn on versioning for the bucket.

## Restore

`deploy/ops rehearse staging` proves that a backup restores without touching live data ([runbook 23](../../docs/runbooks/23-rehearse-a-restore.md)). A real restore, for acceptance row 15:

```bash
~/wisestack/staging/current/deploy/ops restore staging ~/wisestack/backups/staging/20261207T031500Z
```

It checks the backup, asks first (`OPS_YES=1` skips the question), stops web, worker and scheduler, backs up what is there now, runs `mongorestore --drop` and syncs `storage/` back into the bucket (files added since the backup are deleted), runs migrations, then starts them again. At the end it prints the command that undoes it.

`--drop` replaces each collection that is in the archive. Collections created after the backup, by a newer migration for example, are left in place. For an exact copy, drop the database first in the Atlas UI.

`ops restore` can't load a production backup into staging, because the database names differ. Run `mongorestore` yourself with `--nsFrom 'wisestack_production.*' --nsTo 'wisestack_staging.*'`. Never restore staging into production.

## Operate

| Task | Command |
| --- | --- |
| Status | `deploy/ops status <env>` |
| Logs | `deploy/ops logs <env> [web\|worker\|scheduler\|gateway] [--since 10m]` (JSON lines) |
| Trace one request or job | `deploy/ops trace <env> <id>`, or `--errors --since 1h` ([runbook 16](../../docs/runbooks/16-trace-a-request.md)) |
| More capacity | `deploy/ops scale <env> web=N worker=N` |
| Maintenance now | `deploy/ops maintenance <env>` (the scheduler runs it every 5 minutes; a lease stops two passes overlapping) |
| A shell, or mongosh | `deploy/ops shell <env>` / `deploy/ops shell <env> mongo` |
| Health, in one list | `deploy/ops health <env>` ([runbook 26](../../docs/runbooks/26-routine-checks.md)) |
| Stop, start, or restart one service | `deploy/ops stop <env>`, `deploy/ops start <env>`, `deploy/ops restart <env> web` |
| Stuck job | [Triage flow](../../docs/02-architecture/04-infrastructure.md#triage-a-stuck-job), Platform Ops → Job queue, and the [benchmark runbook](../../docs/runbooks/08-benchmark-runs.md) |
| Apply an env file change | `deploy/ops start <env>` |
| Reset the superadmin password | Put the new password in `bootstrap.env`, then `deploy/ops reset-password <env>` |

**Moving later.** To move to a dedicated VM, run the same playbook on the new host and add its IP to Atlas. With external storage the bucket stays where it is; with `STORAGE_MODE=container`, restore a backup on the new host. Switch DNS, then remove the old IP.

## Existing LAN server

Use this for a staging server on your own network that already runs Docker. The same commands apply, with four differences: no firewall changes, a local MongoDB, storage in the stack, and HTTPS from Caddy's own certificate authority.

To try the whole stack on your own machine first, without a server, run `deploy/ops up staging` (see [laptop setup](../../SETUP.md#3-run-an-environment-as-a-server-does-deployops)).

**1. Prepare the host.** Run the provisioning script with the firewall left alone, so other services on the server stay reachable. You can deploy as your own account:

```bash
sudo FIREWALL=0 bash provision.sh staging <user>
```

That creates the same `~/wisestack` folder in that user's home. **Snap Docker** (`snap list docker`) works with it, because it can only reach non-hidden paths under `/home`. `ops check` fails if the folder ends up anywhere else.

If the server can't read the GitHub repository, push to a bare repository on the server and point `REPO_URL` at it:

```bash
ssh <user>@server 'git init --bare ~/wisestack/staging/source.git'
git push ssh://<user>@server/home/<user>/wisestack/staging/source.git main:main   # before each release
```

An existing Docker is kept as is: no config change, no restart. The script still installs `git`, `curl` and unattended upgrades, adds swap if memory is low, and creates the `wisestack` user and directories. Docker Compose must be **2.30 or newer**. If `ops check` reports an older one, upgrade the `docker-compose-plugin` package.

**2. Choose the database.**

- **`DB_MODE=container` (recommended).** The stack runs its own `mongo:7` with data in the `wisestack-staging_mongo-data` volume. Nothing is installed on the server, no port is published, and it is reachable only from this stack's containers, so it runs without authentication. Use these URLs:
  - `DATABASE_URL=mongodb://mongo:27017/wisestack_staging?directConnection=true`

  `ops backup` and `ops restore` work with it. Removing that volume deletes the data.
- **`DB_MODE=host`.** Use this if you install MongoDB on the server itself, for example to back it up with your own tools. Follow [MongoDB outside Docker](../../docs/runbooks/00-new-database.md#2-mongodb-outside-docker), including [letting the Docker stack reach it](../../docs/runbooks/00-new-database.md#let-the-docker-stack-reach-it). Run it as a one-node replica set (the app refuses a standalone server). URLs look like `mongodb://USER:PW@host.docker.internal:27017/wisestack_staging?authSource=admin&directConnection=true`.

One MongoDB server is enough, but it must be a replica set (one node will do): sign-up uses transactions, and the app refuses a standalone server. The `container` mode sets this up itself.

**Storage.** Set `STORAGE_MODE=container` in `deploy.env`, and in `control.env` set `FILE_STORAGE_S3_ENDPOINT=http://storage:8333`, a bucket name, and an access key and secret of your choosing (the in-stack SeaweedFS uses them as its login). The stack creates the bucket on start. Data lives in the `wisestack-staging_storage-data` volume.

**3. Choose the name and HTTPS.** Set `SITE_DOMAIN` to a name your LAN resolves to this server (a DNS entry on your router, or `/etc/hosts` on each client), or to the server's IP address. A bare IP works with `TLS_MODE=internal`. Caddy issues the certificate for the IP and uses it for clients that send no hostname (`default_sni`).

- **`TLS_MODE=internal`.** Caddy issues the certificate from its own certificate authority. On each client, trust its root certificate once:

  ```bash
  docker exec wisestack-staging-gateway-1 cat /data/caddy/pki/authorities/local/root.crt > wisestack-staging-root.crt
  ```

  Import the file into the client's system keychain or certificate store. It stays valid across releases while the `wisestack-staging_tls` volume exists.
- **`TLS_MODE=off`.** Serves plain `http://SITE_DOMAIN`, and sign-in works over it. Use it only on a network you trust, because session cookies travel unencrypted.

Better Auth accepts only the one origin it was built with. Users must open exactly `SITE_DOMAIN`, not the IP address when the name is configured, or the other way around. Changing `SITE_DOMAIN`, or `TLS_MODE` to or from `off`, needs a new release, because the URL is baked into the browser bundle. `ops release staging <same sha>` rebuilds it.

**4. Release and verify** as in steps 5 to 7. From a client: `curl https://staging.lan/api/readyz` (add `--cacert wisestack-staging-root.crt` until the root certificate is trusted).

## Preflight checks (ops check)

```bash
deploy/ops check staging     # exit 0: no failures (warnings allowed); exit 1: something must be fixed
```

It changes nothing lasting (the bucket check writes one small object and deletes it) and prints `ok`, `info`, `WARN` or `FAIL` per item:

| Section | What it checks |
| --- | --- |
| Config files | All three env files exist with mode 600. The required keys are set, and no `ROLE` or URL overrides are left in. Mock models fail production and warn on staging. Storage is S3, and the endpoint matches `STORAGE_MODE`. The database URL names the right database and matches `DB_MODE`. It also flags production with a local database or without public HTTPS. |
| Host | OS (Ubuntu or Debian), memory plus swap (the build needs about 3 GB), free disk on `/var/lib/docker` |
| Software | `git`, `curl`, `tar`, the Docker daemon reachable as this user, Compose 2.30 or newer, buildx |
| Ports | 80 and 443 are free, or already held by this environment's gateway |
| Outbound network | The repository is readable (deploy key), and Docker Hub and GHCR are reachable. OpenRouter is checked if a key is set. With Atlas, it prints the public IP for the access list. With `MONITORING=1`, Grafana accepts the login. |
| Object storage | With external storage: the uploads bucket, and the off-site one if set, can be written, read and deleted from with their keys |
| Site name and TLS | `SITE_DOMAIN` resolves to this host, and the name fits `TLS_MODE` |
| Databases | From a container on the app's network, the database connects and has the expected name, and the user can write. With `DB_MODE=container` this is skipped until the first release has started the `mongo` service. |

`ops release` runs it before every release.
