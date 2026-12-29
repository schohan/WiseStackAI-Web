# Runbook: Release, roll back, stop and start

The commands that change what is running. Each asks first where it matters, waits until the app is healthy, and says so. Only one backup, restore, release or key change runs at a time: the others wait, or stop with a message.

`deploy/ops` below is `~/wisestack/<env>/current/deploy/ops` on the server. Replace `staging` with your environment.

## Before you start

`deploy/ops health staging` should show no `FAIL` that you can't explain. Don't release on top of a problem.

## Release

1. **Choose the commit.** For production, only one that already passed on staging.
2. **Release it.** It checks the server, builds, backs up, runs migrations, starts the new version and checks that it answers. If the new version isn't healthy, it starts the old one again by itself.

   | Server | Command |
   | --- | --- |
   | Set up with `setup.sh` | `bash ~/wisestack-setup/setup.sh` releases the latest commit of `GIT_REF` in `setup.conf` |
   | Set up by hand | `deploy/ops release staging <branch, tag or commit>` |

3. **Expect** `Release … is live`. From `setup.sh`: `Done: staging runs …`.
4. **Check** `deploy/ops health staging`, then sign in and open a recent project.

## Roll back

Use this when a release is live but something is wrong with it.

1. Go back to the version before. The database isn't changed.

   ```bash
   deploy/ops rollback staging
   ```

2. On a server set up with `setup.sh`, set `GIT_REF` in `~/wisestack-setup/setup.conf` to that commit (`deploy/ops status staging` shows it). Otherwise the next `setup.sh` releases the bad one again.
3. If the old version doesn't work because the release changed the data, bring back the backup that the release made just before its migrations. Work done since then is lost. Do this **after** step 1, so that the old version's migrations run and not the new one's.

   ```bash
   ls ~/wisestack/backups/staging
   deploy/ops restore staging <the name from just before the release>
   ```

## Change a setting

1. Edit `~/wisestack-setup/setup.conf` and run `bash ~/wisestack-setup/setup.sh`. On a server set up by hand, edit the file in `~/wisestack/staging/config/` and run `deploy/ops start staging`.
2. Check that it arrived: [runbook 15](15-read-settings.md).

## Stop, start and restart

| To | Command | Expect |
| --- | --- | --- |
| Restart one part | `deploy/ops restart staging web` (or `worker`, `scheduler`, `gateway`) | `Done.` |
| Restart the app | `deploy/ops restart staging` | `Done.` |
| Take it down for maintenance | `deploy/ops stop staging` | `staging is stopped.` Data is kept |
| Bring it back | `deploy/ops start staging` | `staging is up at …` |

Jobs that were running continue when a worker is back.

## Restart the server

1. `deploy/ops backup staging`
2. `sudo reboot`. Containers that were running start again by themselves; after `ops stop`, they stay stopped.
3. Sign in again after a few minutes: `deploy/ops health staging`.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `check-env.sh found problems` | A setting, the network or a bucket | Fix the `FAIL` lines shown. Nothing was changed |
| `Rolled back to …` | The new version wasn't healthy | The old one is live. `deploy/ops logs staging web --since 30m`, fix it, release again |
| `Rollback to … is unhealthy too` | Often the database or the disk, not the code | `deploy/ops health staging`, starting with `mongo` and disk |
| `No previous release to roll back to` | Only one release so far, or the older one was pruned | Release the older commit by name |
| `Can't start this …: a backup, restore, release or key change is running` | Something else is at work | Wait. `ps aux \| grep deploy/` shows what |

## Undo

Release: roll back. Roll back: release the newer commit again. Stop: start.
