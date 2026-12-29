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

One script does the work: `deploy/server/setup.sh`, driven by one settings file, `setup.conf` (template: `deploy/server/setup.conf.example`). It prepares the server, gets the code from GitHub with a read-only deploy key, writes the stack's settings, checks everything, releases, schedules backups and loads the alerts. Run it again to release the latest commit or to apply a changed setting.

**What has been tried.** The script ran end to end on a throwaway Ubuntu 24.04 machine on 2026-12-21, with local stand-ins for Tigris and Grafana Cloud. It hasn't run on a real server yet. Correct this page as you go.

## Before you start

1. **Tigris** ([console](https://console.tigris.dev)), two **private** buckets and two access keys:

   | Bucket (example name) | Access key |
   | --- | --- |
   | `wisestack-staging-uploads` | ReadWrite on this bucket only |
   | `wisestack-staging-backups` | ReadWrite on this bucket only |

   In each key's details, turn **Default allowed operations** off, so that the key can do only what its bucket role says ([Tigris: access keys](https://www.tigrisdata.com/docs/iam/manage-access-key/)). On the backups bucket, add a lifecycle rule that expires objects after 30 days ([Tigris: expiration](https://www.tigrisdata.com/docs/buckets/objects-expiration/)). Nothing in our scripts deletes off-site copies.
2. **Grafana Cloud:** a free account, and the five values listed in [runbook 22](22-monitoring-and-alerts.md#connect-a-server).
3. **GitHub:** you can add deploy keys to the repository (Settings → Deploy keys).
4. **The server:** Ubuntu or Debian, 2 vCPU, 4 GB of memory and 25 GB of free disk or more, SSH access and `sudo`.

Type every key into `setup.conf` on the server. Never paste one into chat, a ticket or git.

## Steps

Commands run on the server, unless marked **laptop**. Replace `USER` and `SERVER` with yours.

### 1. Update the server

```bash
sudo apt update && sudo apt upgrade -y
```

If it says a restart is required, restart at a quiet moment: everything on the server stops for a minute or two.

```bash
sudo reboot
```

### 2. Retire an older install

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

### 3. Copy the setup files to the server

**Laptop**, from the repository. This is the only step that needs the laptop:

```bash
ssh USER@SERVER 'mkdir -p ~/wisestack-setup'
```

```bash
scp deploy/server/setup.sh deploy/server/setup.conf.example deploy/vps/provision.sh deploy/vps/environment.sh USER@SERVER:wisestack-setup/
```

### 4. Fill in the settings

```bash
cd ~/wisestack-setup && cp setup.conf.example setup.conf && chmod 600 setup.conf && nano setup.conf
```

Each setting is explained in the file. For staging on a home server:

| Setting | Value |
| --- | --- |
| `REPO_URL` | `git@github.com:schohan/WiseStackAI-Web.git` |
| `SITE_DOMAIN` | The name your devices use for the server, such as `ubuntu-server` |
| `UPLOADS_BUCKET`, `UPLOADS_ACCESS_KEY_ID`, `UPLOADS_SECRET_ACCESS_KEY` | The uploads bucket and its key |
| `BACKUP_BUCKET`, `BACKUP_ACCESS_KEY_ID`, `BACKUP_SECRET_ACCESS_KEY` | The backups bucket and **its own** key |
| `SUPERADMIN_EMAIL` | Your first login. Leave `SUPERADMIN_PASSWORD` empty to have one made |
| `MONITORING` | `1`, with the five `GRAFANA_*` values and `GRAFANA_URL` |

Leave the rest as they are: `FIREWALL=0` leaves your other services alone, MongoDB runs in Docker (`DB_MODE=container`), and models start in mock mode. A MongoDB installed on the server itself isn't used; leave it switched off.

### 5. Run the setup

```bash
bash ~/wisestack-setup/setup.sh
```

The **first run stops** at "This server can't read the repository yet". It shows a key and a GitHub link. Open the link, paste the key, leave **Allow write access** off and press **Add key**. Then run the same command again.

On the way it asks for your password once, for `sudo`, to prepare the server. That installs Docker if it's missing, turns on automatic security updates and creates the `~/wisestack` folder. Then it runs seven steps, each with a heading:

1. **Server:** Docker works for you.
2. **Access to the code:** clones `GIT_REF` and carries on with that commit's own copy of the script.
3. **Settings:** writes `~/wisestack/staging/config/` from `setup.conf`. Secrets are made on the first run and kept.
4. **Checks:** the preflight, including a test write to both buckets and Grafana's answer to its login. It stops on any `FAIL`, and the full report is in `~/wisestack/staging/check.log`.
5. **Release:** builds and starts the app. The first build takes several minutes.
6. **Backups:** adds the nightly backup to your crontab and takes the first one.
7. **Alerts:** asks for a Grafana token and loads the alerts ([runbook 22](22-monitoring-and-alerts.md#load-the-alerts)). Press Enter to skip; the next run asks again.

At the end it shows the address and, once only, the superadmin password it made. It also shows the **backup passphrase**. Save it in your password manager: it opens the settings and secrets kept in each backup, and rebuilding a lost server needs it ([runbook 25](25-secrets.md#save-the-backup-passphrase)).

### 6. Open it from your devices

With `TLS_MODE=internal`, the server makes its own certificate. Each device must trust it once: copy `~/wisestack/staging/root.crt` to the device and add it to the trusted certificates. Then open `https://SITE_DOMAIN`, with exactly the name in `setup.conf`. Sign-in works for that name only, not the IP address. Devices on Tailscale find the server by its machine name when MagicDNS is on.

Don't forward ports from your router to this server. Nothing here needs to be reachable from the internet.

### 7. Choose who gets alerts

In Grafana: Alerting → Contact points → the default email contact point. Put in your address and press **Test**.

### 8. Prove it

Do all of these once, in mock mode:

- [ ] `deploy/ops smoke staging` ends in `PASS`.
- [ ] Sign in, change the superadmin password, and upload a document image to a dataset. It shows again after a reload, so the app can use the Tigris bucket.
- [ ] Logs arrive: in Grafana → Explore → Loki, `{env="staging"}` shows lines.
- [ ] An alert reaches you: `docker stop wisestack-staging-scheduler-1`, wait about 40 minutes for "scheduler has stopped", then `docker start wisestack-staging-scheduler-1`.
- [ ] `deploy/ops rehearse staging` ends in `RESULT: PASSED`: the off-site copy can be restored ([runbook 23](23-rehearse-a-restore.md)).
- [ ] `deploy/ops secrets staging check` says the passphrase in your password manager `matches`.
- [ ] Rerunning `setup.sh` with nothing changed says the commit "is already live". After a new commit on `main`, it releases that one, and `deploy/ops rollback staging` goes back.
- [ ] The app returns by itself after `sudo reboot`.

(`deploy/ops` here is `~/wisestack/staging/current/deploy/ops`.)

### 9. Go live with models

Set a spending limit on an OpenRouter key first. Then set `INFERENCE_MODE=live` and `OPENROUTER_API_KEY` in `setup.conf`, run `setup.sh` again, and work through the [staging acceptance checklist](../release/staging-acceptance.md).

## Change it later

| To | Do |
| --- | --- |
| Release the latest `main` | `bash ~/wisestack-setup/setup.sh` |
| Release a tag or commit | Set `GIT_REF` in `setup.conf`, then run it |
| Change a setting | Edit `setup.conf`, then run it. A new address (`SITE_DOMAIN`, or `TLS_MODE` to or from `off`) rebuilds the app, which takes several minutes. Settings it doesn't list go in `setup.conf.app.env`, one `KEY=value` per line |
| Undo a release | `~/wisestack/staging/current/deploy/ops rollback staging`. Set `GIT_REF` to the same commit, or the next run releases the latest again |

Don't edit the files in `~/wisestack/staging/config/`: the next run writes them again from `setup.conf`.

## On a rented server

Run the script as root on a fresh server, with `FIREWALL=1`. It creates the `wisestack` user (or `DEPLOY_USER`), copies the setup folder to that user and continues as them. Use `TLS_MODE=acme` with a public `SITE_DOMAIN` whose DNS points at the server, and for production `DB_MODE=atlas` with an Atlas `DATABASE_URL`. Use a separate server for production, with its own buckets, keys and settings.

## Check it

`~/wisestack/staging/current/deploy/ops status staging` shows every container up and `readiness: … ok`, and no alert is firing in Grafana.

## Looking after it

| When | What |
| --- | --- |
| Weekly | `deploy/ops health staging` ([runbook 26](26-routine-checks.md)) |
| Monthly | `sudo apt update && sudo apt upgrade`, and a restart if asked |
| Every three months | `deploy/ops rehearse staging` ([runbook 23](23-rehearse-a-restore.md)) |
| If the server is lost | [Runbook 27](27-rebuild-a-lost-server.md) |

A snap Docker updates itself and restarts all containers when it does. They come back on their own, and a short "app is not ready" may follow.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Stops at "can't read the repository yet" again after you added the key | The key went to another repository, or into your account's SSH keys | Add it under the repository's Settings → Deploy keys |
| `STOPPED: Set … in …/setup.conf` | A required setting is empty | Fill it in and run again |
| `STOPPED: An older WiseStackAI … is still here` | Step 2 wasn't done | Step 2 |
| `port 80 is already in use` | Another web server | `sudo ss -ltnp`; stop it, or move it to another port |
| `uploads bucket: … AccessDenied` or `SignatureDoesNotMatch` | Wrong key, or a key for the other bucket | Check the key's bucket and role in Tigris |
| Uploads fail in the app but the checks passed | The app signs addresses in another style | Check `UPLOADS_FORCE_PATH_STYLE=false`, then `deploy/ops logs staging web` |
| Sign-in returns you to the login page | You opened the IP address or another name | Use exactly `SITE_DOMAIN` |
| Backups never run at night, but work by hand | No crontab entry for this user | `crontab -l`; `BACKUP_SCHEDULE` must be set; then `~/wisestack/backups/backup.log` |

## Undo

`~/wisestack/staging/current/deploy/vps/release.sh staging --compose down` stops the stack and keeps its data. `crontab -e` removes the nightly job. Remove the deploy key in GitHub, under the repository's Deploy keys. Deleting the `wisestack-staging_*` volumes deletes the database for good.

## What's missing

- A home server has one disk, one power supply and one internet line. Use it for staging, not production.
- Stripe webhooks and Google or GitHub sign-in need an address the internet can reach, which this setup doesn't have.
- Off-site backups are encrypted by Tigris but not by us first, so whoever holds the backups key can read them.
