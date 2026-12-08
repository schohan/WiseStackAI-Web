# VPS playbook

Bring up one WiseStackAI environment (staging or production) on a rented Linux VPS with Docker Compose and MongoDB Atlas. The same steps work on a dedicated VM, and on an existing server on your local network with a local MongoDB (see [Existing LAN server](#existing-lan-server)). Do staging first, pass the [staging acceptance checklist](../../docs/release/staging-acceptance.md), then repeat for production on a **separate** host.

Two settings in `deploy.env` decide the shape:

| Setting | Values | Default |
| --- | --- | --- |
| `DB_MODE` | `atlas` (MongoDB Atlas), `container` (a `mongo:7` container in the stack), `host` (a `mongod` installed on the server) | `atlas` |
| `TLS_MODE` | `acme` (Let's Encrypt, public DNS), `internal` (Caddy's own CA, for a LAN), `off` (plain HTTP, trusted networks only) | `acme` |

## Contents

1. [Before you start](#1-before-you-start)
2. [Set up Atlas](#2-set-up-atlas)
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
14. [Preflight checks (check-env.sh)](#preflight-checks-check-envsh)

## 1. Before you start

You need:

- A VPS running Ubuntu 22.04/24.04 or Debian 12 with a static public IPv4 address, at least 2 vCPU, 2 GB RAM (4 GB is comfortable) and 25 GB of disk. You need root SSH access.
- A domain you control, such as `staging.example.com` or `app.example.com`.
- A MongoDB Atlas account.
- Read access from the host to this git repository. A GitHub deploy key is enough.

One environment runs per host, because the gateway owns ports 80 and 443.

## 2. Set up Atlas

Do this once per environment. Use a separate Atlas project per environment so access lists and users can't overlap.

1. **Cluster.** Staging can use Flex or M0. For production, use M10 or larger, which includes continuous cloud backup and point-in-time restore. M0 has no backups.
2. **Database users** (Database Access, password auth). Create two users, each scoped to one database. In "Specific privileges", grant `readWrite` on:
   - `wisestack_<env>` for the control plane, for example user `wisestack-<env>-control`;
   - `wisestack_<env>_exec` for the execution plane, for example user `wisestack-<env>-exec`.

   Use generated passwords and percent-encode any reserved characters in the connection string.
3. **Network access.** Add the VPS public IPv4 as a `/32`. `provision.sh` prints it. Don't add `0.0.0.0/0`.
4. **Connection strings.** Copy the `mongodb+srv://...mongodb.net/` string and put the database name in the path:
   - `mongodb+srv://wisestack-staging-control:PW@cluster0.abcde.mongodb.net/wisestack_staging?retryWrites=true&w=majority`
   - `mongodb+srv://wisestack-staging-exec:PW@cluster0.abcde.mongodb.net/wisestack_staging_exec?retryWrites=true&w=majority`

The databases are created on first write. The bootstrap step refuses to run unless the control plane URL names `wisestack_<env>` on an `*.mongodb.net` host. This stops a staging config from migrating the production database.

## 3. Provision the host

Copy the script to the host and run it once as root:

```bash
scp deploy/vps/provision.sh root@HOST:/root/
ssh root@HOST 'bash /root/provision.sh staging'
```

The script:

- installs Docker Engine and the Compose plugin from Docker's apt repository, and rotates container logs;
- allows only SSH, HTTP and HTTPS through the firewall;
- adds 2 GB of swap on small hosts (the Astro build needs it);
- turns on unattended security upgrades;
- creates the `wisestack` deploy user (in the `docker` group, with root's SSH keys copied over) and its deployment folder, `~/wisestack`.

Everything for an environment lives in that one folder in the deploy user's home. The scripts find it by themselves.

```
~/wisestack/
├── <env>/
│   ├── config/      deploy.env, control.env, execution.env, bootstrap.env (mode 700)
│   ├── repo/        git mirror the releases build from
│   ├── releases/    one folder per deployed commit
│   └── current      link to the live release
└── backups/<env>/   backup.sh output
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
for f in deploy control execution bootstrap; do cp ~/wisestackai-web/deploy/vps/env/$f.env.example $f.env; done
chmod 600 *.env
```

| File | Read by | Must set |
| --- | --- | --- |
| `deploy.env` | `release.sh`, `backup.sh` | `SITE_DOMAIN`, `REPO_URL` |
| `control.env` | control and maintenance containers | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `INTERNAL_SERVICE_TOKEN`, `MAINTENANCE_WORKER_SECRET`, `PROVIDER_CREDENTIALS_KEY` |
| `execution.env` | execution container | `EXEC_INTERNAL_SERVICE_TOKEN` (same as `INTERNAL_SERVICE_TOKEN`), `EXEC_JOB_DATABASE_URL`, `EXEC_JOB_SEAL_KEY` |
| `bootstrap.env` | bootstrap container only | `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` |

Generate each secret with `openssl rand -hex 32` (`openssl rand -base64 32` for `PROVIDER_CREDENTIALS_KEY`). Never reuse a value across environments.

Store `BETTER_AUTH_SECRET`, `PROVIDER_CREDENTIALS_KEY` and `EXEC_JOB_SEAL_KEY` in your password manager too. Losing them logs everyone out, loses saved provider keys, or strands in-flight jobs. `control.env` and `execution.env` use Docker's raw format: `KEY=value`, with no quotes and no `export`.

For the full list of optional settings (features, email, social sign-in, Stripe, S3 uploads, logging), see the [deployment reference](../../DeploymentGuide.md) and [production readiness](../../docs/production-readiness.md#environment-variables-to-set-at-deploy).

## 6. First release

As the deploy user:

```bash
~/wisestackai-web/deploy/vps/release.sh staging main
```

Run the [preflight](#preflight-checks-check-envsh) first and fix any `FAIL` lines:

```bash
~/wisestackai-web/deploy/vps/check-env.sh staging
```

`release.sh` runs the same preflight and stops if anything fails (`SKIP_CHECK_ENV=1` bypasses it). Then it:

1. mirrors the repository into `~/wisestack/<env>/repo` and exports the commit into `~/wisestack/<env>/releases/<sha>`, so no stray local files reach the build;
2. builds `wisestack-control`, `wisestack-bootstrap` and `wisestack-execution`, tagged `<env>-<sha>`, with the site URL (`https://SITE_DOMAIN`, or `http://` when `TLS_MODE=off`) baked into the browser bundle;
3. backs up the databases and uploads (on every release after the first);
4. runs the bootstrap container, which validates the database target and runs migrations and seeds;
5. starts the gateway, control, execution and maintenance containers, waits for their health checks, then checks `/api/readyz` through the gateway (with `TLS_MODE=internal` or `off` it calls this host's gateway directly, since LAN names often don't resolve on the server itself);
6. records the release as `current` (the old one becomes `previous`) and prunes old releases and images. `KEEP_RELEASES` defaults to 3.

If step 5 fails and an earlier release exists, the script starts that release again and exits non-zero. Set `SKIP_PUBLIC_CHECK=1` to let the public HTTPS check fail without failing the release, for example while DNS is still propagating.

Keep `bootstrap.env` in place: the bootstrap step checks for it on every release, though the superadmin is only created on an empty database. Change the superadmin password after the first sign-in.

## 7. Verify

```bash
curl -fsS https://staging.example.com/api/healthz
curl -fsS https://staging.example.com/api/readyz
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://staging.example.com/api/internal/maintenance   # expect 404
~/wisestack/staging/current/deploy/vps/release.sh staging --status
~/wisestack/staging/current/deploy/vps/release.sh staging --compose logs maintenance --tail 5   # expect "maintenance ok"
```

Then sign in as the superadmin, connect a provider and ingest models from the admin registry, and run a benchmark end to end. Work through the [staging acceptance checklist](../../docs/release/staging-acceptance.md).

## Later releases

```bash
~/wisestack/staging/current/deploy/vps/release.sh staging <branch|tag|sha>
```

Deploy production from a tag or SHA that already passed on staging. Each release takes a backup, applies pending migrations and seeds, then replaces the containers. The execution plane gets 90 s to stop. Unfinished jobs resume from their last checkpoint because the job database and seal key are unchanged. For a release that must not interrupt running jobs, drain first (see the [runbook](../../apps/execution-plane/docs/runbook.md#drain)).

## Roll back

```bash
~/wisestack/staging/current/deploy/vps/release.sh staging --rollback
```

This starts the previous release's images. It **does not** revert the database.

- **Additive migrations** add collections, indexes or optional fields. The previous images keep working, so the image rollback is enough.
- **Renames, removals, or changes to the meaning of a field** can break the old code. Restore the pre-release backup (next section) and then roll back the images. Mark such migrations in the PR and plan a maintenance window.

## Backups

`release.sh` backs up before every migration. Schedule a daily backup too (as the deploy user, `crontab -e`):

```cron
15 3 * * * $HOME/wisestack/staging/current/deploy/vps/backup.sh staging >> $HOME/wisestack/backups/backup.log 2>&1
```

Each run writes `~/wisestack/backups/<env>/<timestamp>/` with `control.archive.gz`, `execution.archive.gz` and `uploads.tar.gz`, and keeps the newest `BACKUP_KEEP` (default 14). These copies stay on the same host. Copy them off it as well, with `rclone`, `restic` or the VPS provider's snapshots. On production, rely on Atlas cloud backup as the primary database backup. With `FILE_STORAGE_PROVIDER=s3`, uploads live in the bucket, so turn on bucket versioning.

## Restore

Rehearse this on staging before production (acceptance row 15). Stop writers first, restore, then start again:

```bash
B=~/wisestack/backups/staging/20261207T031500Z
docker compose -p wisestack-staging stop maintenance control execution   # leaves mongo running in container mode
umask 077; printf 'uri: "%s"\n' "$(grep ^DATABASE_URL= ~/wisestack/staging/config/control.env | cut -d= -f2-)" > $B/restore.yaml
docker run --rm --user "$(id -u):$(id -g)" -v $B:/b mongo:7 mongorestore --config=/b/restore.yaml --gzip --archive=/b/control.archive.gz --drop
# Repeat with EXEC_JOB_DATABASE_URL from execution.env and execution.archive.gz.
# DB_MODE=container: add --network wisestack-staging_default to both docker run lines (keep the mongo service running).
# DB_MODE=host: add --add-host host.docker.internal:host-gateway.
docker run --rm -v wisestack-staging_uploads:/data -v $B:/b alpine tar -xzf /b/uploads.tar.gz -C /data
rm $B/restore.yaml
docker compose -p wisestack-staging start execution control maintenance
```

`--drop` replaces each collection that is in the archive. Collections created after the backup, by a newer migration for example, are left in place. For an exact copy, drop the database first in the Atlas UI. Extracting the uploads overwrites the files from the backup and leaves newer files in place. Expired ones are removed by the retention job.

To load a production backup into staging, add `--nsFrom 'wisestack_production.*' --nsTo 'wisestack_staging.*'`. Never restore staging into production.

## Operate

| Task | Command |
| --- | --- |
| Status | `release.sh <env> --status` |
| Logs | `release.sh <env> --compose logs -f control` (or `execution`, `maintenance`, `gateway`) |
| Restart one service | `release.sh <env> --compose restart control` |
| Reset the superadmin password | Put the new password in `bootstrap.env`, then `release.sh <env> --compose run --rm bootstrap pnpm db:reset-password` |
| Stuck job | [Triage flow](../../docs/02-architecture/04-infrastructure.md#triage-a-stuck-job) and the [runbook](../../apps/execution-plane/docs/runbook.md) |
| Apply an env file change | `release.sh <env> --compose up -d --wait` |

**Moving later.** To move to a dedicated VM, run the same playbook on the new host and add its IP to Atlas. Copy the uploads volume over (or switch to S3), switch DNS, then remove the old IP. To move one service to Fly.io, see the [Fly playbook](../fly/README.md).

## Existing LAN server

Use this for a staging server on your own network that already runs Docker. The same scripts apply, with three differences: no firewall changes, a local MongoDB, and HTTPS from Caddy's own certificate authority.

**1. Prepare the host.** Run the provisioning script with the firewall left alone, so other services on the server stay reachable. You can deploy as your own account:

```bash
sudo FIREWALL=0 bash provision.sh staging <user>
```

That creates the same `~/wisestack` folder in that user's home. **Snap Docker** (`snap list docker`) works with it, because it can only reach non-hidden paths under `/home`. `check-env.sh` fails if the folder ends up anywhere else.

If the server can't read the GitHub repository, push to a bare repository on the server and point `REPO_URL` at it:

```bash
ssh <user>@server 'git init --bare ~/wisestack/staging/source.git'
git push ssh://<user>@server/home/<user>/wisestack/staging/source.git main:main   # before each release
```

An existing Docker is kept as is: no config change, no restart. The script still installs `git`, `curl` and unattended upgrades, adds swap if memory is low, and creates the `wisestack` user and directories. Docker Compose must be **2.30 or newer**. If `check-env.sh` reports an older one, upgrade the `docker-compose-plugin` package.

**2. Choose the database.**

- **`DB_MODE=container` (recommended).** The stack runs its own `mongo:7` with data in the `wisestack-staging_mongo-data` volume. Nothing is installed on the server, no port is published, and it is reachable only from this stack's containers, so it runs without authentication. Use these URLs:
  - `DATABASE_URL=mongodb://mongo:27017/wisestack_staging`
  - `EXEC_JOB_DATABASE_URL=mongodb://mongo:27017/wisestack_staging_exec`

  `backup.sh` and the restore steps work with it. Removing that volume deletes the data.
- **`DB_MODE=host`.** Use this if you install MongoDB on the server itself (MongoDB 7 from MongoDB's apt repository). The containers reach it as `host.docker.internal`, which is the Docker bridge address, usually `172.17.0.1`. To make that work:
  - in `/etc/mongod.conf`, set `net.bindIp: 127.0.0.1,172.17.0.1` and `security.authorization: enabled`, then restart `mongod`;
  - create a user with `readWrite` on both `wisestack_staging` and `wisestack_staging_exec`;
  - if `ufw` is active, allow Docker networks to reach the port: `ufw allow from 172.16.0.0/12 to any port 27017 proto tcp`;
  - use URLs like `mongodb://USER:PW@host.docker.internal:27017/wisestack_staging?authSource=admin`.

A single MongoDB server (no replica set) is fine. The app uses no transactions.

**3. Choose the name and HTTPS.** Set `SITE_DOMAIN` to a name your LAN resolves to this server (a DNS entry on your router, or `/etc/hosts` on each client), or to the server's IP address. A bare IP works with `TLS_MODE=internal`. Caddy issues the certificate for the IP and uses it for clients that send no hostname (`default_sni`).

- **`TLS_MODE=internal`.** Caddy issues the certificate from its own certificate authority. On each client, trust its root certificate once:

  ```bash
  docker exec wisestack-staging-gateway-1 cat /data/caddy/pki/authorities/local/root.crt > wisestack-staging-root.crt
  ```

  Import the file into the client's system keychain or certificate store. It stays valid across releases while the `wisestack-staging_tls` volume exists.
- **`TLS_MODE=off`.** Serves plain `http://SITE_DOMAIN`, and sign-in works over it. Use it only on a network you trust, because session cookies travel unencrypted.

Better Auth accepts only the one origin it was built with. Users must open exactly `SITE_DOMAIN`, not the IP address when the name is configured, or the other way around. Changing `SITE_DOMAIN` or `TLS_MODE` needs a new release, because the URL is baked into the browser bundle. `release.sh staging <same sha>` rebuilds it.

**4. Release and verify** as in steps 5 to 7. From a client: `curl https://staging.lan/api/readyz` (add `--cacert wisestack-staging-root.crt` until the root certificate is trusted).

## Preflight checks (check-env.sh)

```bash
deploy/vps/check-env.sh staging     # exit 0: no failures (warnings allowed); exit 1: something must be fixed
```

It is read-only and prints `ok`, `info`, `WARN` or `FAIL` per item:

| Section | What it checks |
| --- | --- |
| Config files | All four env files exist with mode 600. The required keys are set, the service tokens match, and no mock or URL overrides are left in. Each database URL names the right database, the execution plane has its own database, and the URLs match `DB_MODE`. It also flags production with a local database or without public HTTPS. |
| Host | OS (Ubuntu or Debian), memory plus swap (the build needs about 3 GB), free disk on `/var/lib/docker` |
| Software | `git`, `curl`, `tar`, the Docker daemon reachable as this user, Compose 2.30 or newer, buildx |
| Ports | 80 and 443 are free, or already held by this environment's gateway |
| Outbound network | The repository is readable (deploy key), and Docker Hub, GHCR and PyPI are reachable. OpenRouter is checked if a key is set. With Atlas, it prints the public IP for the access list. |
| Site name and TLS | `SITE_DOMAIN` resolves to this host, and the name fits `TLS_MODE` |
| Databases | From a container on the app's network, both databases connect and have the expected name, and the user can write. With `DB_MODE=container` this is skipped until the first release has started the `mongo` service. |

`release.sh` runs it before every release.
