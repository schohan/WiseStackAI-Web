# Runbook: Rebuild a lost server

The server is gone, or its disk is. This brings the environment back on a new one from the off-site backup. You lose what changed since the last nightly backup.

**What has been tried.** Steps 3, 5 and 6 ran end to end on a test machine on 2026-12-29, with a stand-in for the storage provider: the settings, the database and the secrets came back. It hasn't been done on a second real server yet. Do it once, on a spare machine, before production.

## Before you start

You need three things that don't live on the server:

- **The backup passphrase**, from your password manager ([runbook 25](25-secrets.md)).
- **The backups bucket** and a key that can read it. If the key is lost too, make a new one in the storage provider's console.
- **A new server**: Ubuntu or Debian, 2 vCPU, 4 GB of memory, 25 GB of free disk, and a user with `sudo`.

If the old server might still be running, switch it off first. Two servers on one uploads bucket would work on the same files.

## Steps

1. **Laptop**, from the repository: copy the setup files to the new server.

   ```bash
   ssh USER@SERVER 'mkdir -p ~/wisestack-setup'
   scp deploy/server/setup.sh deploy/server/recover.sh deploy/vps/provision.sh deploy/vps/environment.sh USER@SERVER:wisestack-setup/
   ```

2. **On the new server**, as `USER`: install Docker and make the folders.

   ```bash
   sudo FIREWALL=0 bash ~/wisestack-setup/provision.sh staging $USER
   ```

   On a rented server use `FIREWALL=1`.

3. Get the settings and secrets back. It asks for the bucket, its key and the passphrase. **Write down the backup name it prints**, such as `20261229T081501Z`: step 6 needs it.

   ```bash
   bash ~/wisestack-setup/recover.sh staging
   ```

4. Open `~/wisestack-setup/setup.conf`. Change `SITE_DOMAIN` if the new server has another name, and `DEPLOY_USER` if it has another user. Leave the rest.

5. Start the app, still with an empty database. The new server has no GitHub key yet, so the first run stops and shows one to add ([runbook 21, step 5](21-set-up-a-server.md#5-run-the-setup)). Then run it again.

   ```bash
   bash ~/wisestack-setup/setup.sh
   ```

6. Bring the data back, with the name from step 3. Don't take the newest name in the bucket: `setup.sh` has just backed up the empty database.

   ```bash
   cd ~/wisestack/staging/current
   deploy/ops offsite staging fetch 20261229T081501Z
   deploy/ops restore staging 20261229T081501Z
   ```

   Expect `Restored staging from …`. The restore also returns the uploads bucket to how it was at that backup, so uploads added after it are deleted.

7. Point the name at the new server (DNS, or your devices' settings). With `TLS_MODE=internal` each device must trust the new `~/wisestack/staging/root.crt`.

## Check it

- `deploy/ops health staging` shows no `FAIL`.
- Sign in with your usual password, and open a recent project and an uploaded file.
- `deploy/ops backup staging`, then `deploy/ops rehearse staging` ends in `RESULT: PASSED`.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `That passphrase doesn't open the settings` | A typing slip, or the passphrase was changed since | Paste it again; try the older one |
| `No … backup there holds the settings` | The backups are from before the passphrase existed | Fill in `setup.conf` by hand ([runbook 21](21-set-up-a-server.md)), run `setup.sh`, put `BETTER_AUTH_SECRET` and `PROVIDER_CREDENTIALS_KEY` from your password manager into `control.env`, run `setup.sh` again, then go on with step 6 |
| `Can't list the bucket` | Wrong bucket, endpoint or key | Compare them with the storage provider's console |
| `already has settings. Nothing was changed` | `setup.sh` ran before `recover.sh` | On this new server only: move `~/wisestack/staging` and `setup.conf` away, then step 3 |

## Undo

The backups are only read. To start over, stop the stack (`deploy/ops stop staging`) and use a fresh server.
