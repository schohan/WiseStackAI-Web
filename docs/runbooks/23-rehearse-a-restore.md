# Runbook: Rehearse a restore

Proves that a backup can be restored, before you need it. One command restores the newest off-site backup into a throwaway MongoDB, starts the app on that copy, checks it and deletes it again. The live environment keeps running and none of its data is changed. Do it before real users arrive, then every three months, and after changing anything about backups.

## Why it is safe

- The copy lives in its own container, on its own Docker network with no way out (`--internal`). The restore step is never given the live database's address.
- The live database is only counted, to compare. The uploads bucket isn't used: uploads are checked in the backup itself.
- No worker or scheduler starts on the copy, so no queued job runs, no email is sent and no model is called.
- It waits for a running backup or release, and they wait for it, or stop and say so.

The one thing you may notice is load: about 1 GB of extra memory for a minute or two, and disk space for one copy (5 GB free is required).

## Before you start

- The server runs a release that has this command: `~/wisestack/staging/current/deploy/ops help` lists `rehearse`. If not, release the latest `main` first ([runbook 24](24-release-stop-start.md#release)).
- You are signed in to the server as the user who runs the stack.

## Steps

On the server. On a laptop stack, use `deploy/ops` from the checkout and your environment's name.

1. See which backups are off-site. Expect one name per night, the last from last night.

   ```bash
   ~/wisestack/staging/current/deploy/ops offsite staging list
   ```

2. Rehearse the newest one. It takes a few minutes, longer with many uploads.

   ```bash
   ~/wisestack/staging/current/deploy/ops rehearse staging
   ```

3. Read the last lines. `RESULT: PASSED` means this backup can be restored. In between, check that the `backup` column is close to `live now`: a backup from last night lacks today's work and nothing else.

4. If a line says the settings and secrets aren't in the backup, do [runbook 25: save the passphrase](25-secrets.md#save-the-backup-passphrase), take a backup, and run step 2 again. That line should now be a `PASS`.

Other ways to run it:

| To rehearse | Run |
| --- | --- |
| One off-site backup | `deploy/ops rehearse staging 20261229T081501Z` |
| The newest backup on the server | `deploy/ops rehearse staging --local` |
| A folder | `deploy/ops rehearse staging ~/wisestack/backups/staging/20261229T081501Z` |

## Check it

The report is kept in `~/wisestack/<env>/rehearsals/`, and `deploy/ops health <env>` says how long ago the last one passed. The command exits 0 only when every check passed.

To rehearse the real thing as well, with the app stopped and the live data replaced, follow [a real restore](19-backups-and-restore.md#restore) on staging **before it has real users**. It backs up the current data first and prints the command that undoes it.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `There is no backup yet` | None was made, or the bucket is empty | `deploy/ops backup <env>`, then again |
| `Couldn't download` | The bucket or its key | `deploy/ops check <env>` tests both; `--local` rehearses the server's own copy meanwhile |
| `missing or changed since the backup was made`, or `damaged or cut short` | A damaged backup | Rehearse the one before it, take a new one, and check the disk (`sudo dmesg \| grep -i error`) |
| `backup passphrase doesn't open them` | The passphrase changed since that backup | Put the older one back: [runbook 25](25-secrets.md#failure-modes) |
| `saved provider keys don't unlock` | `PROVIDER_CREDENTIALS_KEY` was changed by hand | Put the old key back in `control.env`, or enter the provider keys again in Platform Ops |
| `migrations don't run on it` | The release can't update data this old | Don't restore it under this release. Read the lines above the message, and fix the migration |
| `uploaded files … are not in the backup` | A few: deleted while the backup ran. Many: the bucket copy is broken | Rehearse the next backup too. If they are still missing, look for them in the live bucket |
| `Has documents now but none in the backup` | A feature first used since the backup, or a collection that isn't backed up | Expected only in the first case |
| It was cut off (closed terminal, power) | | Run it again: it first removes what the last one left |

## Undo

Nothing to undo: the copy is deleted at the end, also when it fails.

## What's missing

- It doesn't sign in or run a comparison on the copy. The app starting on it and the provider keys opening are the proof.
