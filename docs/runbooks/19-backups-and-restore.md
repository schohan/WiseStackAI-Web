# Runbook: Back up and restore

An environment's data lives in three places, and a usable backup needs all three:

| What | Where | Backed up by |
| --- | --- | --- |
| The database (`wisestack_<env>`): every tenant, user, job, ledger and audit entry | MongoDB | `deploy/ops backup`, Atlas cloud backup |
| Uploads (case files, attachments, drafting sources) | The S3-compatible bucket, under `<FILE_STORAGE_S3_PREFIX><org-id>/` | `deploy/ops backup` (copies the bucket), bucket versioning |
| The settings and secrets (`deploy.env`, `control.env`, `bootstrap.env`) | `~/wisestack/<env>/config/` | **You**: your password manager or secret store |

Without `PROVIDER_CREDENTIALS_KEY`, the saved provider keys in a restored database can't be read. Without `BETTER_AUTH_SECRET`, every user is signed out. Keep both, for every environment, somewhere other than the server.

## Docker stacks: `deploy/ops backup`

```bash
deploy/ops backup production
```

It writes `~/wisestack/backups/<env>/<UTC timestamp>/` on a server (`deploy/.local/<env>/backups/<env>/` on a laptop) containing:

- `control.archive.gz`: a `mongodump` of the database, gzipped;
- `storage/`: a copy of the bucket (only when `FILE_STORAGE_PROVIDER=s3`).

It keeps the newest `BACKUP_KEEP` backups (default 14, in `deploy.env`) and deletes older ones. `BACKUP_DIR` moves them. It works with every `DB_MODE` (in the stack, on the host, Atlas) and reaches the database the way the app does. `deploy/ops release` also takes one before each migration (`BACKUP_BEFORE_RELEASE=1`, the server default).

### Schedule it

As the deploy user, once per environment:

```bash
~/wisestack/production/current/deploy/ops backup production --schedule
```

It adds one line to that user's crontab (nightly at 03:15, server time) and can be rerun safely. Output goes to `~/wisestack/backups/backup.log`.

### Copy it off the host

A backup on the same disk doesn't survive losing the server. Put a second bucket, with its own key, in `~/wisestack/<env>/config/backup.env` (template: `deploy/vps/env/backup.env.example`). Every `deploy/ops backup` then also copies the backup to `<bucket>/<env>/<UTC timestamp>/`. The backup before a release stays local, so that an unreachable bucket can't stop a release.

```bash
deploy/ops offsite production list
deploy/ops offsite production fetch 20261220T081500Z     # into the backups folder, ready for ops restore
```

The scripts never delete off-site copies: set a lifecycle rule on the bucket, for example 30 days. Backups contain customer data: keep the bucket private, limit who holds its key, and keep copies no longer than your data retention policy allows.

If a copy fails, `ops backup` exits with an error and the local backup is kept. With [monitoring](22-monitoring-and-alerts.md) on, an alert fires when either copy is over 30 hours old.

## Production: Atlas and the bucket

On Atlas M10 or larger, turn on **Cloud Backup** with continuous backup (point-in-time restore) for the production cluster. It is the primary database backup; `deploy/ops backup` is the second copy you control. Turn on **versioning** for the production bucket (S3, R2 or GCS), with a lifecycle rule that expires old versions, so a deleted or overwritten upload can be recovered.

On Cloud Run or Fargate there is no `deploy/ops`: rely on Atlas backup and bucket versioning, plus a scheduled job (Cloud Run job or ECS scheduled task) running `mongodump` and copying the bucket if you want a copy outside Atlas.

## Restore

Rehearse on staging first ([staging acceptance](../release/staging-acceptance.md), row 15), and every few months after.

```bash
deploy/ops restore staging ~/wisestack/backups/staging/20261207T031500Z
```

It asks first (`OPS_YES=1` answers yes for scripts), then:

1. stops web, worker and scheduler, so nothing writes during the restore;
2. runs `mongorestore --drop`: every collection in the backup replaces the current one. Collections created after the backup (by a newer migration) stay;
3. syncs `storage/` back into the bucket; uploads added since the backup are deleted;
4. starts web, worker and scheduler again, even if the restore failed.

Check: `deploy/ops status <env>` shows `readyz` ok, sign in, and open a recent project.

**Point-in-time (Atlas).** In Atlas: the cluster → Backup → Restore → choose the time → restore to the same cluster, or to a new cluster for inspection. Stop the app first on a VPS (`deploy/vps/release.sh <env> --compose stop web worker scheduler`), and start it after.

**After restoring an older backup**, release the code that matches it (`deploy/ops rollback <env>`, or `release <env> <tag>`): newer code may need migrations the old data hasn't had. Migrations apply on the next release.

**Production data into staging,** to reproduce a problem: add `--nsFrom 'wisestack_production.*' --nsTo 'wisestack_staging.*'` to a manual `mongorestore` (see [VPS playbook: restore](../../deploy/vps/README.md#restore)). Staging then holds real customer data: treat it like production, and suspend outgoing email first (`USE_REAL_EMAIL_SERVICE` unset). Never restore staging into production.

**One tenant only:** not supported. A restore replaces whole collections. To recover one organization's records, restore into a separate database and copy that organization's documents across by hand.

## Check your backups

- `ls -lt ~/wisestack/backups/<env>/ | head` shows a folder from last night, and `tail ~/wisestack/backups/backup.log` shows `[backup] wrote …`.
- The archive isn't tiny: `du -sh ~/wisestack/backups/<env>/*/control.archive.gz`.
- `deploy/ops offsite <env> list` shows last night's copy.
- Once a quarter, restore the latest production backup into staging and sign in.
