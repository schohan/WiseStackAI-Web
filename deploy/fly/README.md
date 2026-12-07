# Fly.io playbook (template)

> **Status:** these configs have not been deployed yet. Treat the first run as a staging trial and fix the templates as you go. The [VPS playbook](../vps/README.md) is the tested path.

Each environment gets two Fly apps from the same images the VPS uses:

| App | Config | Public | Notes |
| --- | --- | --- | --- |
| `wisestack-control-<env>` | [control.fly.toml](control.fly.toml) | Yes (Fly proxy, HTTPS) | Process groups `app` (web) and `maintenance` (the 5-minute loop) |
| `wisestack-exec-<env>` | [execution.fly.toml](execution.fly.toml) | No | Reached at `http://wisestack-exec-<env>.internal:8001` over Fly's private network. One machine. |

Both apps must be in the same Fly organization to share the private network. Both bind `::` because that network is IPv6.

## Steps

1. **Atlas.** Follow the VPS playbook's [Atlas setup](../vps/README.md#2-set-up-atlas) (two databases, two scoped users).
2. **Egress IPs.** Fly machines have no fixed outbound IP by default, so Atlas can't allowlist them. Allocate static egress IPs for both apps (see Fly's docs on static egress IPs) and add them to the Atlas access list. Avoid `0.0.0.0/0`.
3. **Create the apps.** Copy the two templates to `control.<env>.fly.toml` and `execution.<env>.fly.toml`, then replace the app names, region and domain. Create the apps:

   ```bash
   fly apps create wisestack-control-staging
   fly apps create wisestack-exec-staging
   fly volumes create uploads --app wisestack-control-staging --size 5 --region iad
   ```

   For uploads, prefer `FILE_STORAGE_PROVIDER=s3` with an AWS S3 bucket. Then remove the `[[mounts]]` block and the volume. The local volume pins the web process to one machine.
4. **Secrets.** Fill in the same files as on the VPS (from [../vps/env/](../vps/env/)) and import them:

   ```bash
   fly secrets import --app wisestack-control-staging < control.env
   fly secrets import --app wisestack-exec-staging < execution.env
   ```

   The `[env]` block in each config sets the private URLs (`EXECUTION_PLANE_URL`, `EXEC_CONTROL_PLANE_URL`, `FILE_STORAGE_PUBLIC_URL`, `MAINTENANCE_URL`) and `BETTER_AUTH_URL`.
5. **Migrations and seeds.** Run them before each control-plane deploy. Use a machine whose IP is on the Atlas access list, from the repo root at the commit you are deploying. Put `DATABASE_URL`, `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` in `.env.staging` (or `.env.production`), then:

   ```bash
   pnpm install --frozen-lockfile
   pnpm initdb:staging
   ```

6. **Deploy** the execution plane first, then the control plane, from the repo root:

   ```bash
   fly deploy apps/execution-plane --config deploy/fly/execution.staging.fly.toml --dockerfile apps/execution-plane/Dockerfile
   fly deploy . --config deploy/fly/control.staging.fly.toml --dockerfile apps/control-plane/Dockerfile
   ```

7. **Domain.** Run `fly certs add staging.example.com --app wisestack-control-staging` and create the DNS records it prints. With Cloudflare, keep the record DNS-only until the certificate is issued.
8. **Verify.** Use the VPS playbook's [verify step](../vps/README.md#7-verify). Check maintenance with `fly logs --app wisestack-control-staging` and look for `maintenance ok`.

## Rollback and backups

- **Rollback:** `fly releases --app <app>`, then `fly deploy --image <previous image>` for that app. The [rollback rules](../vps/README.md#roll-back) about migrations apply unchanged.
- **Backups:** use Atlas cloud backup. On M0/Flex, run `mongodump` on a schedule from a trusted host. Snapshot the `uploads` volume with `fly volumes snapshots`, or use S3 with versioning.

## Splitting hosts

The two planes can live on different platforms, for example the control plane on Fly and the execution plane on the VPS. The private URL then becomes a public HTTPS endpoint. Put the execution plane behind its own TLS proxy, restrict it to the control plane's egress IPs, and keep the bearer token. Check that callbacks (`EXEC_CONTROL_PLANE_URL`) and file downloads (`FILE_STORAGE_PUBLIC_URL`) still reach the control plane. The Caddy rule that blocks `/api/internal/*` only exists on the VPS gateway. On Fly, those routes are protected by their bearer tokens alone.
