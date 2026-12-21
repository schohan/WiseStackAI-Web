# Runbook: Set up a server from start to finish

Takes a Linux server to a running, monitored and backed-up WiseStackAI environment. It is written for a **home or office server** that already runs other things, with staging as the example. For a fresh rented server, follow the same steps with the changes under [On a rented server](#on-a-rented-server). How each part works in depth is in the [VPS playbook](../../deploy/vps/README.md).

What you end up with:

| Part | Where |
| --- | --- |
| App, gateway, scheduler, MongoDB 7 | Docker on the server |
| Uploaded files | A private Tigris bucket |
| Backups | Nightly on the server, with a copy in a second Tigris bucket |
| Logs, metrics and alerts | Grafana Cloud |
| Access | Your own network, or Tailscale from elsewhere |

**What has been tried.** The stack, monitoring, alerts, off-site copies and restores were rehearsed on a laptop on 2026-12-19, with local stand-ins for Tigris and Grafana Cloud. This page hasn't been followed on a server yet. Correct it as you go.

## Before you start

1. **On your laptop:** the commit you want to run is pushed to `main`, and CI is green.
2. **On the server:** Ubuntu or Debian, 2 vCPU, 4 GB of memory and 25 GB of free disk or more, SSH access and `sudo`. Ubuntu 22.04, 24.04 and Debian 12 are the documented versions.
3. **Tigris** ([console](https://console.tigris.dev)), two **private** buckets and two access keys:

   | Bucket (example name) | Access key |
   | --- | --- |
   | `wisestack-staging-uploads` | ReadWrite on this bucket only |
   | `wisestack-staging-backups` | ReadWrite on this bucket only |

   In each key's details, turn **Default allowed operations** off, so that the key can do only what its bucket role says ([Tigris: access keys](https://www.tigrisdata.com/docs/iam/manage-access-key/)). On the backups bucket, add a lifecycle rule that expires objects after 30 days ([Tigris: expiration](https://www.tigrisdata.com/docs/buckets/objects-expiration/)). Nothing in our scripts deletes off-site copies.
4. **Grafana Cloud:** a free account, and the addresses and token listed in [runbook 22](22-monitoring-and-alerts.md#connect-a-server).

Type every key on the server itself. Never paste one into chat, a ticket or git.

Commands below run on the server as your own account, unless marked **laptop**. Replace `USER` and `SERVER` with yours.

## Steps

### 1. Update the server

```bash
sudo apt update && sudo apt upgrade -y
```

If it says a restart is required, restart at a quiet moment: everything on the server stops for a minute or two.

```bash
sudo reboot
```

### 2. Retire an older WiseStackAI install

Skip this if `ls ~/wisestack` finds nothing. An install from before December 11 (containers named `control` and `execution`) can't be upgraded in place, and the new one would pick up its database because the volume names match.

1. Back it up, then look at what was written. Expect `control.archive.gz`, `execution.archive.gz` and `uploads.tar.gz`, none of them empty.

   ```bash
   ~/wisestack/staging/current/deploy/vps/backup.sh staging
   ls -lh "$(ls -1d ~/wisestack/backups/staging/*/ | tail -1)"
   ```

2. **Laptop:** copy the backups off the server.

   ```bash
   scp -r USER@SERVER:wisestack/backups/staging ./wisestack-staging-old-backups
   ```

3. Stop it. Its data stays in the Docker volumes.

   ```bash
   docker compose -p wisestack-staging down
   mv ~/wisestack/staging ~/wisestack/staging-old
   mv ~/wisestack/backups/staging ~/wisestack/backups/staging-old
   ```

   To go back at this point: move both folders back, then run `~/wisestack/staging/current/deploy/vps/release.sh staging --compose up -d`.

4. Delete its database and uploads. **This can't be undone**, apart from the backup you just copied.

   ```bash
   docker volume rm wisestack-staging_mongo-data wisestack-staging_uploads
   ```

   Keep `wisestack-staging_tls`: it holds the certificate authority your devices may already trust.

### 3. Prepare the server

**Laptop**, from the repository:

```bash
ssh USER@SERVER 'mkdir -p ~/wisestack-setup'
scp deploy/vps/provision.sh deploy/vps/environment.sh USER@SERVER:wisestack-setup/
```

**Server.** `FIREWALL=0` leaves the firewall alone, so your other services stay reachable. An installed Docker isn't reconfigured or restarted.

```bash
sudo FIREWALL=0 bash ~/wisestack-setup/provision.sh staging "$USER"
```

### 4. Get the code onto the server

**Server:**

```bash
git init --bare ~/wisestack/staging/source.git
```

**Laptop.** Repeat this push before each later release.

```bash
git push ssh://USER@SERVER/home/USER/wisestack/staging/source.git main:main
```

**Server.** This checkout is for the first release only; later ones use `~/wisestack/staging/current`.

```bash
git clone -b main ~/wisestack/staging/source.git ~/wisestackai-web
```

If `~/wisestackai-web` already exists, run `git -C ~/wisestackai-web pull` instead.

### 5. Write the settings

```bash
cd ~/wisestack/staging/config
for f in deploy control bootstrap backup monitoring; do cp -n ~/wisestackai-web/deploy/vps/env/$f.env.example $f.env; done
chmod 600 ./*.env
sed -i "s|^BETTER_AUTH_SECRET=.*|BETTER_AUTH_SECRET=$(openssl rand -hex 32)|; s|^PROVIDER_CREDENTIALS_KEY=.*|PROVIDER_CREDENTIALS_KEY=$(openssl rand -base64 32)|" control.env
```

Then edit each file (`nano deploy.env`). Change these lines, and leave the rest:

| File | Lines |
| --- | --- |
| `deploy.env` | `SITE_DOMAIN=` the name your devices use for the server, such as `ubuntu-server`<br>`DB_MODE=container`<br>`STORAGE_MODE=external`<br>`TLS_MODE=internal`<br>`REPO_URL=/home/USER/wisestack/staging/source.git`<br>`MONITORING=1` |
| `control.env` | `DATABASE_URL=mongodb://mongo:27017/wisestack_staging?directConnection=true`<br>`FILE_STORAGE_S3_BUCKET=` the uploads bucket<br>`FILE_STORAGE_S3_ENDPOINT=https://t3.storage.dev`<br>`FILE_STORAGE_S3_FORCE_PATH_STYLE=false`<br>`AWS_REGION=auto`<br>`AWS_ACCESS_KEY_ID=` and `AWS_SECRET_ACCESS_KEY=` the uploads key<br>`INFERENCE_MODE=mock` for now |
| `bootstrap.env` | `SUPERADMIN_EMAIL=`, `SUPERADMIN_PASSWORD=` your first login |
| `backup.env` | `BACKUP_S3_BUCKET=` the backups bucket, and **its own** key |
| `monitoring.env` | The five values from [runbook 22](22-monitoring-and-alerts.md#connect-a-server) |

Several of these lines start with `# ` in the template: remove it. Write values without quotes, and keep comments on their own lines.

Save `BETTER_AUTH_SECRET` and `PROVIDER_CREDENTIALS_KEY` in your password manager. A restored backup is of little use without them.

MongoDB runs inside Docker, so a MongoDB installed on the server itself isn't used. Leave it switched off.

### 6. Check, then release

```bash
~/wisestackai-web/deploy/ops check staging
```

Fix every `FAIL`. Expect one warning about `INFERENCE_MODE=mock`. The "Object storage" lines prove that both Tigris keys can write, read and delete; the "Grafana" lines prove that the token is accepted.

```bash
~/wisestackai-web/deploy/ops release staging main
```

The first release takes several minutes. It ends with `Release … is live.`

### 7. Open it from your devices

With `TLS_MODE=internal` the server makes its own certificate, and each device must trust it once:

```bash
docker exec wisestack-staging-gateway-1 cat /data/caddy/pki/authorities/local/root.crt > ~/wisestack-root.crt
```

Copy that file to the device and add it to its trusted certificates. Then open `https://SITE_DOMAIN` with exactly the name in `deploy.env`: sign-in works for that name only, not the IP address. Devices on Tailscale find the server by its machine name when MagicDNS is on.

Don't forward ports from your router to this server. Nothing here needs to be reachable from the internet.

### 8. Turn on nightly backups and alerts

```bash
~/wisestack/staging/current/deploy/ops backup staging
~/wisestack/staging/current/deploy/ops offsite staging list
~/wisestack/staging/current/deploy/ops backup staging --schedule
```

The second command lists the copy the first one made. The third runs it every night at 03:15, server time.

Then load the alerts and choose who gets them: [runbook 22](22-monitoring-and-alerts.md#load-the-alerts).

### 9. Prove it

Do all of these once, in mock mode:

- [ ] `deploy/ops smoke staging` ends in `PASS`.
- [ ] Sign in, change the superadmin password, and upload a document image to a dataset. It shows again after a reload, so the app can use the Tigris bucket.
- [ ] Logs arrive: in Grafana → Explore → Loki, `{env="staging"}` shows lines.
- [ ] An alert reaches you: `docker stop wisestack-staging-scheduler-1`, wait about 40 minutes for "scheduler has stopped", then `docker start wisestack-staging-scheduler-1`.
- [ ] Restore works from the off-site copy: move the newest folder out of `~/wisestack/backups/staging/`, then `deploy/ops offsite staging fetch <name>` and `deploy/ops restore staging ~/wisestack/backups/staging/<name>`.
- [ ] A second `deploy/ops release staging main` succeeds. After releasing a different commit, `deploy/ops rollback staging` works.
- [ ] The app returns by itself after `sudo reboot`.

(`deploy/ops` here is `~/wisestack/staging/current/deploy/ops`.)

### 10. Go live with models

Set a spending limit on an OpenRouter key first. Then set `INFERENCE_MODE=live` in `control.env`, apply it as [runbook 18](18-mock-or-live.md) describes, connect the key in the app, and work through the [staging acceptance checklist](../release/staging-acceptance.md).

## On a rented server

| Step | Change |
| --- | --- |
| 2 | Skip |
| 3 | Run as root, without `FIREWALL=0` and without a user name: `bash provision.sh staging`. It creates the `wisestack` user and allows only SSH, HTTP and HTTPS |
| 4 | Give the server a read-only GitHub deploy key and set `REPO_URL` to the GitHub address. No push from the laptop |
| 5 | `TLS_MODE=acme`, a public `SITE_DOMAIN` whose DNS points at the server, and for production `DB_MODE=atlas` with an Atlas `DATABASE_URL` |
| 7 | No certificate to install |

Use a separate server for production, with its own buckets, keys and secrets.

## Check it

`~/wisestack/staging/current/deploy/ops status staging` shows every container up and `readiness: … ok`, and no alert is firing in Grafana.

## Looking after it

| When | What |
| --- | --- |
| Each release | Push to the server (step 4), then `~/wisestack/staging/current/deploy/ops release staging main` |
| Monthly | `sudo apt update && sudo apt upgrade`, and a restart if asked |
| Every three months | Fetch an off-site backup and restore it |

A snap Docker updates itself and restarts all containers when it does. They come back on their own, and a short "app is not ready" may follow.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `port 80 is already in use` | The old install, or another web server | `docker ps` and `sudo ss -ltnp`; stop it, or move that service to another port |
| `uploads bucket: … AccessDenied` or `SignatureDoesNotMatch` | Wrong key, or a key for the other bucket | Check the key's bucket and role in Tigris |
| Uploads fail in the app but the preflight passed | The app signs addresses in another style | Check `FILE_STORAGE_S3_FORCE_PATH_STYLE=false`, then look at `deploy/ops logs staging web` |
| `migrate` finds existing data on a "new" server | The old database volume is still there | Step 2.4 |
| Sign-in returns you to the login page | You opened the IP address or another name | Use exactly `SITE_DOMAIN` |
| Backups never run at night, but work by hand | No crontab entry for this user | `crontab -l`, then `deploy/ops backup staging --schedule` and `~/wisestack/backups/backup.log` |

## Undo

`cd ~/wisestack/staging/current/deploy && ./vps/release.sh staging --compose down` stops the stack and keeps its data. `crontab -e` removes the nightly job. Deleting the `wisestack-staging_*` volumes deletes the database for good.

## What's missing

- A home server has one disk, one power supply and one internet line. Use it for staging, not production.
- Stripe webhooks and Google or GitHub sign-in need an address the internet can reach, which this setup doesn't have.
- Off-site backups are encrypted by Tigris but not by us first, so whoever holds the backups key can read them.
