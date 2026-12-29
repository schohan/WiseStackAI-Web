# Runbook: Routine checks

What to look at, and how often, so that nothing fails quietly. One command does most of it and changes nothing:

```bash
~/wisestack/staging/current/deploy/ops health staging
```

It ends in a count of failures and warnings, and exits 1 on a failure. Each `FAIL` and `WARN` line names the command to run next.

## Steps

| When | Do | Expect |
| --- | --- | --- |
| Every week, and before and after every change | `deploy/ops health staging` | `0 failure(s)` |
| Every month | `sudo apt update && sudo apt upgrade`, then [restart the server](24-release-stop-start.md#restart-the-server) if asked | `health` is clean afterwards |
| Every three months | [Rehearse a restore](23-rehearse-a-restore.md), and `deploy/ops secrets staging check` | `RESULT: PASSED`, and `matches` |
| Every year, or when someone leaves | [Rotate the secrets](25-secrets.md#rotate-a-secret) they knew | |

With [monitoring](22-monitoring-and-alerts.md) on, alerts cover the app, jobs, disk, memory and late backups between checks. They don't cover rehearsals or the passphrase.

## Failure modes

| Line | What to do |
| --- | --- |
| The app `doesn't answer` | Look at the lines under it first. If `mongo` or the disk failed too, start there. Else `deploy/ops logs staging web --since 30m`. If it began with a release, [roll back](24-release-stop-start.md#roll-back) |
| `… of … running` | `deploy/ops start staging` |
| `… is unhealthy`, or `has crashed and restarted` | `deploy/ops logs staging <service>`, then `deploy/ops restart staging <service>` |
| The scheduler's `last maintenance pass` | `deploy/ops restart staging scheduler`; [runbook 10](10-reporting-and-maintenance.md) |
| `A job has waited` | `deploy/ops logs staging worker`. Healthy but busy: `deploy/ops scale staging worker=2`. [Runbook 08](08-benchmark-runs.md) |
| Disk full | `docker system df` and `du -sh ~/wisestack/*`. Lower `KEEP_RELEASES` or `BACKUP_KEEP`, and run `docker builder prune`. **Never** `docker system prune --volumes`: it can delete the database |
| Memory | `docker stats --no-stream` shows which container |
| `The newest backup is … hours old`, or `The last backup failed` | `tail -20 ~/wisestack/backups/backup.log`, fix the cause, then `deploy/ops backup staging` |
| `No nightly backup is scheduled` | Set `BACKUP_SCHEDULE` in `setup.conf` and run `setup.sh`, or `deploy/ops backup staging --schedule` |
| `Can't read the off-site bucket` | `deploy/ops check staging` tests the bucket and its key |
| `settings and secrets aren't in the backups` | [Save the passphrase](25-secrets.md#save-the-backup-passphrase) |
| `No restore has been rehearsed yet` | [Rehearse one](23-rehearse-a-restore.md) |

## Undo

Nothing to undo: `health` only reads.
