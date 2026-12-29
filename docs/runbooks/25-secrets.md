# Runbook: Keep and rotate secrets

Three secrets can't be made again, and a rebuilt server needs all of them:

| Secret | Without it | Where it is |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | Everyone is signed out | `control.env`, and in each backup, encrypted |
| `PROVIDER_CREDENTIALS_KEY` | The saved provider keys can't be read | The same |
| The backup passphrase | The settings and secrets in the backups can't be opened | `~/wisestack/<env>/config/backup-passphrase`, and **your password manager** |

So the passphrase is the one to save elsewhere. It opens `config.tar.gz.enc` in every backup, which holds all the environment's settings files and `setup.conf`. Whoever has only the backups bucket can't open it. They can read the rest of the backup, though: only the settings are encrypted by us.

`deploy/ops` below is `~/wisestack/<env>/current/deploy/ops` on the server. Never paste a secret into chat, a ticket or git.

## Save the backup passphrase

Once per environment, and the first thing to do on a server set up before 2026-12-30.

1. Show it. If there is none yet, this makes it.

   ```bash
   deploy/ops secrets staging passphrase
   ```

2. Save it in your password manager, under the name shown.
3. Prove that the saved copy is right. Paste it when asked; nothing is shown. Expect `matches`.

   ```bash
   deploy/ops secrets staging check
   ```

4. Take a backup that has the settings in it, and prove that it opens: expect `PASS  The backup passphrase opens the settings`.

   ```bash
   deploy/ops backup staging
   deploy/ops rehearse staging
   ```

## Rotate a secret

When: someone who knew it leaves, it may have leaked, or your policy says so.

| Secret | Do this | What users notice |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | `deploy/ops secrets staging rotate auth` | Everyone signs in again. Down for about a minute |
| `PROVIDER_CREDENTIALS_KEY` | `deploy/ops secrets staging rotate keys` | Down for a minute or two. Saved provider keys keep working |
| Superadmin password | Change it in the app. Locked out: set `SUPERADMIN_PASSWORD` in `setup.conf`, run `setup.sh`, then `deploy/ops reset-password staging` | Nothing |
| A provider's own API key | Make a new one at the provider, save it in Platform Ops → Providers, test it, then delete the old one there | Nothing |
| Uploads or backups bucket key | Make a new key at the storage provider, put it in `setup.conf`, run `setup.sh`, then `deploy/ops check staging`. Delete the old key last | Nothing |
| Stripe, email, OpenRouter, Grafana | Same order: new key, `setup.conf` (or `setup.conf.app.env`), `setup.sh`, check, delete the old one | Nothing |
| GitHub deploy key | Delete it in GitHub, remove `~/.ssh/wisestack-staging-deploy*` on the server, run `setup.sh`: it makes one and shows where to add it | Nothing |
| Backup passphrase | See below | Nothing |

On a server set up by hand, edit the file in `~/wisestack/<env>/config/` instead of `setup.conf`, and run `deploy/ops start staging` instead of `setup.sh`.

The two `rotate` commands ask first, stop the app, back up, change the secret, start the app and take a new backup. If `rotate keys` is cut off, run it again: it goes on with the same new key.

**A new backup passphrase.** Older backups still need the old one, so keep both in your password manager until the last of those has expired.

```bash
cd ~/wisestack/staging/config && mv backup-passphrase backup-passphrase.old
~/wisestack/staging/current/deploy/ops secrets staging passphrase
~/wisestack/staging/current/deploy/ops backup staging
```

## Check it

`deploy/ops health staging` says `The settings and secrets go into each backup, encrypted`, and `deploy/ops secrets staging check` says `matches` for each one you keep.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `opens with neither the old nor the new key. Nothing was changed` | A provider key was saved under yet another key | Enter that provider's key again in Platform Ops, then rotate |
| `backup passphrase doesn't open` a backup | It was made with an earlier passphrase | Put the earlier one in `config/backup-passphrase`, restore or rehearse, then put the current one back |
| Models fail with a credentials error after a restore | The backup had no settings in it and its key differs | Put the right `PROVIDER_CREDENTIALS_KEY` in `control.env` and `deploy/ops start staging`, or enter the provider keys again |

## Undo

`rotate` can't be undone, and doesn't need to be: backups from before it still restore, because each holds the key it was made with.
