# VPS playbook

Bring up one WiseStackAI environment (staging or production) on a rented Linux VPS with Docker Compose and MongoDB Atlas. The same steps work on a dedicated VM. Do staging first, pass the [staging acceptance checklist](../../docs/release/staging-acceptance.md), then repeat for production on a **separate** host.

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
- creates the `wisestack` deploy user (in the `docker` group, with root's SSH keys copied over), the config directory `/etc/wisestack/<env>` (mode 700), and `/opt/wisestack/<env>`.

Give the deploy user read access to the repository. For example, generate a key as `wisestack` with `ssh-keygen -t ed25519` and add the public key as a read-only GitHub deploy key.

## 4. Point DNS at the host

Create an `A` record (and an `AAAA` record if the host has IPv6) from the domain to the host. Caddy gets a Let's Encrypt certificate on first start, so DNS must resolve before the first release.

**Cloudflare:** keep the record **DNS only** (grey cloud) for the first release. To proxy it afterwards, set SSL/TLS mode to **Full (strict)**. Leave "Always Use HTTPS" off: Caddy already redirects, and renewals over HTTP-01 need plain HTTP to reach it.

## 5. Write the environment config

As the deploy user, copy the templates into `/etc/wisestack/<env>/` and fill them in. Each template explains its keys.

```bash
sudo -iu wisestack
git clone git@github.com:OWNER/wisestackai-web.git ~/wisestackai-web
cd /etc/wisestack/staging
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

`release.sh` checks the config: files are mode 600, required keys are set, the service tokens match, the two database URLs differ, and `MOCK_DEFAULT_SCENARIO` is unset. Then it:

1. mirrors the repository into `/opt/wisestack/<env>/repo` and exports the commit into `releases/<sha>`, so no stray local files reach the build;
2. builds `wisestack-control`, `wisestack-bootstrap` and `wisestack-execution`, tagged `<env>-<sha>`, with `PUBLIC_BETTER_AUTH_URL=https://SITE_DOMAIN` baked into the browser bundle;
3. backs up the databases and uploads (on every release after the first);
4. runs the bootstrap container, which validates the database target and runs migrations and seeds;
5. starts the gateway, control, execution and maintenance containers, waits for their health checks, then checks `https://SITE_DOMAIN/api/readyz` from the host;
6. records the release as `current` (the old one becomes `previous`) and prunes old releases and images. `KEEP_RELEASES` defaults to 3.

If step 5 fails and an earlier release exists, the script starts that release again and exits non-zero. Set `SKIP_PUBLIC_CHECK=1` to let the public HTTPS check fail without failing the release, for example while DNS is still propagating.

Keep `bootstrap.env` in place: the bootstrap step checks for it on every release, though the superadmin is only created on an empty database. Change the superadmin password after the first sign-in.

## 7. Verify

```bash
curl -fsS https://staging.example.com/api/healthz
curl -fsS https://staging.example.com/api/readyz
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://staging.example.com/api/internal/maintenance   # expect 404
/opt/wisestack/staging/current/deploy/vps/release.sh staging --status
/opt/wisestack/staging/current/deploy/vps/release.sh staging --compose logs maintenance --tail 5   # expect "maintenance ok"
```

Then sign in as the superadmin, connect a provider and ingest models from the admin registry, and run a benchmark end to end. Work through the [staging acceptance checklist](../../docs/release/staging-acceptance.md).

## Later releases

```bash
/opt/wisestack/staging/current/deploy/vps/release.sh staging <branch|tag|sha>
```

Deploy production from a tag or SHA that already passed on staging. Each release takes a backup, applies pending migrations and seeds, then replaces the containers. The execution plane gets 90 s to stop. Unfinished jobs resume from their last checkpoint because the job database and seal key are unchanged. For a release that must not interrupt running jobs, drain first (see the [runbook](../../apps/execution-plane/docs/runbook.md#drain)).

## Roll back

```bash
/opt/wisestack/staging/current/deploy/vps/release.sh staging --rollback
```

This starts the previous release's images. It **does not** revert the database.

- **Additive migrations** add collections, indexes or optional fields. The previous images keep working, so the image rollback is enough.
- **Renames, removals, or changes to the meaning of a field** can break the old code. Restore the pre-release backup (next section) and then roll back the images. Mark such migrations in the PR and plan a maintenance window.

## Backups

`release.sh` backs up before every migration. Schedule a daily backup too (as the deploy user, `crontab -e`):

```cron
15 3 * * * /opt/wisestack/staging/current/deploy/vps/backup.sh staging >> /var/backups/wisestack/backup.log 2>&1
```

Each run writes `/var/backups/wisestack/<env>/<timestamp>/` with `control.archive.gz`, `execution.archive.gz` and `uploads.tar.gz`, and keeps the newest `BACKUP_KEEP` (default 14). These copies stay on the same host. Copy them off it as well, with `rclone`, `restic` or the VPS provider's snapshots. On production, rely on Atlas cloud backup as the primary database backup. With `FILE_STORAGE_PROVIDER=s3`, uploads live in the bucket, so turn on bucket versioning.

## Restore

Rehearse this on staging before production (acceptance row 15). Stop writers first, restore, then start again:

```bash
B=/var/backups/wisestack/staging/20261207T031500Z
docker compose -p wisestack-staging stop maintenance control execution
umask 077; printf 'uri: "%s"\n' "$(grep ^DATABASE_URL= /etc/wisestack/staging/control.env | cut -d= -f2-)" > /tmp/cp.yaml
docker run --rm -v /tmp/cp.yaml:/c.yaml:ro -v $B:/b mongo:7 mongorestore --config=/c.yaml --gzip --archive=/b/control.archive.gz --drop
# Repeat with EXEC_JOB_DATABASE_URL from execution.env and execution.archive.gz.
docker run --rm -v wisestack-staging_uploads:/data -v $B:/b alpine tar -xzf /b/uploads.tar.gz -C /data
rm /tmp/cp.yaml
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
