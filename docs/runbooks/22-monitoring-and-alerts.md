# Runbook: Monitoring and alerts

Sends an environment's logs and a few figures to Grafana, and raises an alert when something needs a person. It works for a server nobody can reach from outside: the server sends everything out, and silence itself raises an alert.

One extra container, `monitor` (Grafana Alloy, `deploy/monitoring/config.alloy`), does the sending. The alerts are in `deploy/monitoring/alerts.mjs`.

**What leaves the server:** log lines from the app, gateway, storage and MongoDB (its warnings and errors only), and about ten figures such as free disk. Passwords, tokens and keys are redacted in app logs ([runbook 17](17-logs.md)), but lines can hold user, organization and request IDs. For an environment with real customers, check that this fits your privacy policy.

## Before you start

A Grafana Cloud account. The free plan lists 50 GB of logs a month, kept for 14 days ([plan](https://grafana.com/products/cloud/free-tier)). Any Grafana with Loki and Prometheus remote write works too.

## Connect a server

1. In the Grafana Cloud Portal, open your stack. Copy from the details of:
   - **Loki:** the address and the user number. Use the address ending in `/loki/api/v1/push`.
   - **Prometheus:** the remote write address, ending in `/api/prom/push`, and the user number.
2. Create an **access policy** with only `logs:write` and `metrics:write`, and a token for it ([Grafana: access policies](https://grafana.com/docs/grafana-cloud/security-and-account-management/authentication-and-permissions/access-policies/)).
3. On the server, put those five values in `~/wisestack/<env>/config/monitoring.env` (template: `deploy/vps/env/monitoring.env.example`, mode 600).
4. Set `MONITORING=1` in `deploy.env`.
5. `deploy/ops check <env>` should say that Grafana logs and metrics accept this login. Then apply it: `deploy/vps/release.sh <env> --compose up -d --wait`. A first release does this for you.

From then on the app stops keeping its own log files, so `deploy/ops trace` has nothing new to read: search Loki for the request ID, or set `LOG_FILE_FALLBACK=on` to keep both ([runbook 17](17-logs.md)).

On a laptop it works the same with `deploy/.local/<env>/` and `deploy/ops up <env>`.

## Load the alerts

1. In Grafana (not the Cloud Portal): Administration → Users and access → Service accounts. Add one with the **Admin** role and create a token that expires in a day. An Editor token is refused.
2. Run this and paste the token when asked. It isn't stored.

   ```bash
   ~/wisestack/staging/current/deploy/ops alerts staging https://YOURNAME.grafana.net
   ```

3. Choose who is told: Alerting → Contact points → the default email contact point. Put in your address and press **Test**.

Run the command again after changing `alerts.mjs`, or after adding `backup.env`. It replaces the environment's alerts, including edits made in Grafana.

## When an alert fires

Start with `deploy/ops status <env>` on the server.

| Alert | Fires when | Do this |
| --- | --- | --- |
| server is silent | No figures for 10 minutes. The email comes about 15 minutes after the server goes quiet | Can you SSH in? If not: power, then internet. If you can: `docker ps`, then `deploy/ops logs <env> monitor` |
| app is not ready | The gateway, the app or its database fails for 5 minutes | `deploy/ops logs <env> web`, then `mongo`. Restart one service with `deploy/vps/release.sh <env> --compose restart web`. If it began with a release: `deploy/ops rollback <env>` |
| scheduler has stopped | No maintenance pass for 20 minutes, and 15 more to be sure | `deploy/ops logs <env> scheduler --since 1h`; [runbook 10](10-reporting-and-maintenance.md) |
| jobs are stuck | A job waited over 15 minutes | `deploy/ops logs <env> worker`. If the worker is healthy but busy: `deploy/ops scale <env> worker=2`. [Runbook 08](08-benchmark-runs.md) |
| many errors in the logs | Over 20 errors in 15 minutes | Explore → Loki: `{env="<env>", level=~"error\|fatal"}`, then follow one request ([runbook 16](16-trace-a-request.md)) |
| disk is nearly full | Over 90% of Docker's disk is used | `docker system df`, `du -sh ~/wisestack/*`. Lower `KEEP_RELEASES` or `BACKUP_KEEP`. Don't use `docker system prune --volumes`: it can delete databases |
| memory is nearly full | Over 95% in use for 15 minutes | `docker stats --no-stream` shows which container |
| backup is late | None finished in 30 hours | `tail ~/wisestack/backups/backup.log`, `crontab -l`, then run `deploy/ops backup <env>` by hand |
| off-site backup is late | None reached the bucket in 30 hours | As above. `deploy/ops check <env>` tests the bucket and its key |

The last one is loaded only when `backup.env` exists. During a planned outage, add a silence in Grafana (Alerting → Silences) for `env=<env>`.

## Check it

- Explore → Loki: `{env="staging"}` shows recent lines, and `{env="staging", service="web"}` narrows them.
- Explore → Prometheus: `probe_success{env="staging"}` shows `ready` and `gateway`, both 1.
- Alerting → Alert rules → WiseStackAI shows every rule as Normal. After a new setup "backup is late" fires until the first backup.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `deploy/ops check` says Grafana refused the user or token | The Loki and Prometheus user numbers differ and are easy to swap, or the token lacks a write scope | Copy them again |
| Logs arrive but no figures, or the reverse | One address or user is wrong | `deploy/ops logs <env> monitor`, look for `level=warn` or `level=error` |
| `ops alerts` ends in HTTP 403 | The service account isn't Admin, or its token expired | Create a new token |
| Alerts fire in Grafana but no email comes | The default contact point still has a placeholder address | Load the alerts, step 3 |

## Undo

Set `MONITORING=0` and apply it as in step 5 (the app goes back to keeping log files), then `docker rm -f wisestack-<env>-monitor-1`. Delete the rule group `<env>` in Grafana, or "server is silent" will fire.

## What's missing

- No dashboard: only alerts and Explore.
- No alert for provider failures or failed webhook deliveries of their own; both show up as errors in the logs.
- The monitor reads container logs through Docker's socket, which is as powerful as root on the server. That is why its image version is pinned.
