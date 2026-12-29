# Runbook: Back up and restore

An environment's data lives in three places, and a usable backup needs all three:

| What | Where | Backed up by |
| --- | --- | --- |
| The database (`wisestack_<env>`): every tenant, user, job, ledger and audit entry | MongoDB | `deploy/ops backup`, Atlas cloud backup |
| Uploads (case files, attachments, drafting sources) | The S3-compatible bucket, under `<FILE_STORAGE_S3_PREFIX><org-id>/` | `deploy/ops backup` (copies the bucket), bucket versioning |
| The settings and secrets (`deploy.env`, `control.env`, `bootstrap.env`) | `~/wisestack/<env>/config/` | `deploy/ops backup`, encrypted with the backup passphrase. **You** keep the passphrase, in your password manager ([runbook 25](25-secrets.md)) |

Without `PROVIDER_CREDENTIALS_KEY`, the saved provider keys in a restored database can't be read. Without `BETTER_AUTH_SECRET`, every user is signed out. Both are in each backup made since the environment has a backup passphrase (`deploy/ops secrets <env> passphrase`), and in none from before.

## Docker stacks: `deploy/ops backup`

```bash
deploy/ops backup production
```

It writes `~/wisestack/backups/<env>/<UTC timestamp>/` on a server (`deploy/.local/<env>/backups/<env>/` on a laptop) containing:

- `control.archive.gz`: a `mongodump` of the database, gzipped;
- `storage/`: a copy of the bucket (only when `FILE_STORAGE_PROVIDER=s3`);
- `config.tar.gz.enc`: the settings files and `setup.conf`, encrypted (only with a backup passphrase);
- `manifest.env` and `SHA256SUMS`: what it is a backup of, and checksums to prove it is undamaged.

While a backup is being made its folder is named `.partial`, and it keeps that name if it fails: it can't be restored and doesn't count. It keeps the newest `BACKUP_KEEP` good backups (default 14, in `deploy.env`) and deletes older ones, only after a new good one is finished. Of failed ones it keeps the newest, to look into. `BACKUP_DIR` moves them. It works with every `DB_MODE` (in the stack, on the host, Atlas) and reaches the database the way the app does. `deploy/ops release` also takes one before each migration (`BACKUP_BEFORE_RELEASE=1`, the server default).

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

**This replaces the live data.** To only prove that a backup works, [rehearse it](23-rehearse-a-restore.md) instead: that changes nothing.

```bash
ls ~/wisestack/backups/staging                       # choose one; off-site only: deploy/ops offsite staging fetch <name>
deploy/ops rehearse staging 20261207T031500Z --local  # prove it first
deploy/ops restore staging 20261207T031500Z
```

It checks the backup (complete, undamaged, and of this environment) and stops there if it isn't. Then it asks you to type the environment's name (`OPS_YES=1` answers for scripts), and:

1. stops web, worker and scheduler, so nothing writes during the restore;
2. backs up what is there now, so that the restore can be undone. If that fails, nothing is restored; `SKIP_SAFETY_BACKUP=1` goes on without it, for when the live database is beyond saving;
3. runs `mongorestore --drop`: every collection in the backup replaces the current one. Collections created after the backup (by a newer migration) stay;
4. syncs `storage/` back into the bucket; uploads added since the backup are deleted;
5. if the backup was made under another `PROVIDER_CREDENTIALS_KEY`, moves its saved provider keys to this server's;
6. runs this release's migrations on it (`--no-migrate` skips them);
7. starts web, worker and scheduler again, even if the restore failed.

**To undo it,** run the command it prints at the end: a restore of the backup from step 2.

Check: `deploy/ops health <env>` shows no `FAIL`, sign in, and open a recent project.

**Point-in-time (Atlas).** In Atlas: the cluster → Backup → Restore → choose the time → restore to the same cluster, or to a new cluster for inspection. Stop the app first on a VPS (`deploy/vps/release.sh <env> --compose stop web worker scheduler`), and start it after.

**To go back to an older release and its data,** roll back the code first (`deploy/ops rollback <env>`, or `release <env> <tag>`), then restore. The other way round, the newer release's migrations run on the old data ([runbook 24](24-release-stop-start.md#roll-back)).

**Production data into staging,** to reproduce a problem: add `--nsFrom 'wisestack_production.*' --nsTo 'wisestack_staging.*'` to a manual `mongorestore` (see [VPS playbook: restore](../../deploy/vps/README.md#restore)). Staging then holds real customer data: treat it like production, and suspend outgoing email first (`USE_REAL_EMAIL_SERVICE` unset). Never restore staging into production.

**One tenant only:** not supported. A restore replaces whole collections. To recover one organization's records, restore into a separate database and copy that organization's documents across by hand.

## Check your backups

- `deploy/ops health <env>` shows the newest backup here and off-site, and fails when either is over 30 hours old ([runbook 26](26-routine-checks.md)).
- `deploy/ops rehearse <env>`, every three months: [runbook 23](23-rehearse-a-restore.md).
