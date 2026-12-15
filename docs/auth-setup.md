# Sign-in setup

WiseStackAI signs users in with Better Auth: email and password always, plus Google, GitHub and X when their keys are set. Sessions and accounts live in the environment's MongoDB database (`src/lib/auth.ts`, settings read in `src/lib/config.ts`).

## Settings

Put these in the environment's settings: the root `.env` for `pnpm dev`, `control.env` for a Docker stack ([laptop](../SETUP.md) or [server](../deploy/vps/README.md#5-write-the-environment-config)).

| Setting | Value |
| --- | --- |
| `BETTER_AUTH_SECRET` | `openssl rand -hex 32`. One per environment; changing it signs everyone out. |
| `BETTER_AUTH_URL` | The site's public origin, such as `http://localhost:4321` or `https://app.example.com`. The Docker stack sets it from `SITE_DOMAIN`. |
| `PUBLIC_BETTER_AUTH_URL` | The same origin, for the browser bundle. It is baked in at build time, so changing it needs a new build (`deploy/ops` passes it for you). |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Optional: more origins, comma-separated, allowed to call the auth API. |

Users must open exactly that origin: sign-in from another host name or port is refused.

## Social sign-in

Each provider is on when both its keys are set. Register one OAuth app per environment, with the callback URL on that environment's origin:

| Provider | Keys | Callback URL | Where |
| --- | --- | --- | --- |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `<origin>/api/auth/callback/google` | Google Cloud Console → APIs & Services → Credentials → OAuth client ID (web application) |
| GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `<origin>/api/auth/callback/github` | GitHub → Settings → Developer settings → OAuth Apps |
| X | `X_CLIENT_ID`, `X_CLIENT_SECRET` | `<origin>/api/auth/callback/twitter` | X Developer Portal → your app → User authentication settings (OAuth 2.0) |

For example, dev under `pnpm dev` uses `http://localhost:4321/api/auth/callback/google`, and staging uses `https://staging.example.com/api/auth/callback/google`.

## The first superadmin

`SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` and optionally `SUPERADMIN_NAME` create the first Platform Ops login when the database is first set up ([create an environment's database](runbooks/00-new-database.md)). `pnpm db:reset-password` (or `deploy/ops reset-password <env>`) sets that account's password again from the same keys.

## Production

- Use HTTPS. The VPS stack's gateway gets a certificate from Let's Encrypt (`TLS_MODE=acme`).
- Use a different `BETTER_AUTH_SECRET` and different OAuth apps in each environment, and never commit them: env files are git-ignored.
- Change the superadmin's password after the first sign-in.
