# Runbook: Switch between mock and live

Four things can run for real or be simulated, each with its own setting. They're independent: a staging server can call real models but take no real payments.

| What | Simulated | Real | Setting |
| --- | --- | --- | --- |
| **Model calls** (Quick Compare, Quick Prompt, drafting, benchmarks, drift re-checks) | Sample answers, real scoring against a deterministic mock model, no provider calls, no provider cost | Calls each model's provider with the organization's provider connections, or `OPENROUTER_API_KEY` | `INFERENCE_MODE=mock` or `live` |
| **Payments** | Org admins can buy credit packs, change plan and use auto top-off on the billing page without paying | Stripe: checkout, subscriptions, the customer portal and webhooks | `BILLING_MOCK_PAYMENTS=true`; Stripe keys for real |
| **Email** (invites, password reset, notifications) | Written to the log as `[email:… (console only)]`, nothing sent | Sent through Resend or a Resend-compatible API | `USE_REAL_EMAIL_SERVICE=true` with `RESEND_API_KEY` (and optional `EMAIL_API_URL`), `EMAIL_FROM` |
| **Uploads** | SeaweedFS inside the stack (`STORAGE_MODE=container`), or local disk under `pnpm dev` | AWS S3, Cloudflare R2 or GCS | `STORAGE_MODE` in `deploy.env`; `FILE_STORAGE_*` in `control.env` |

Defaults when unset: in a built image (every container), model calls are **live**, payments are **real** (off without Stripe keys) and email is **simulated**. Under `pnpm dev`, model calls and payments are simulated; payments switch to Stripe once `STRIPE_SECRET_KEY` is set. [runbook 15](15-read-settings.md#defaults-when-a-setting-is-missing) shows how to check what a running environment has.

## Recommended per environment

| | Model calls | Payments | Email |
| --- | --- | --- | --- |
| dev | mock (`live` for a developer testing providers, with capped keys) | mock | log only |
| test | mock | mock | log only |
| staging | live, provider keys with a spending cap | Stripe test keys | real, to your team's addresses |
| production | live | Stripe live keys | real |

Never run production in mock: customers would get sample answers presented as results. Use another environment for that.

## Switch model calls

1. In the environment's `control.env`, set `INFERENCE_MODE=live` (or `mock`).
2. For `live`, make sure the models can be reached: a provider connection in Platform Ops → Providers (needs `PROVIDER_CREDENTIALS_KEY`), or `OPENROUTER_API_KEY` for OpenRouter models.
3. Recreate **both web and worker**, so both have the same setting:
   - Server: `deploy/vps/release.sh <env> --compose up -d --wait`
   - Laptop: `deploy/ops up <env>`
   - Cloud Run: `gcloud run services update wisestack-web --update-env-vars INFERENCE_MODE=live` and the same for `wisestack-worker`
   - Fargate: register a new task definition revision for both services and deploy it.
4. Check: `docker exec wisestack-<env>-worker-1 printenv INFERENCE_MODE`, then run one small Quick Compare.

Jobs already queued keep the mode they started with: a benchmark records mock or live when it is queued. `deploy/ops check <env>` fails on staging and production while they are in mock.

**A local model instead of a provider** (`pnpm dev`, and the `dev` and `test` stacks): set `LLM_OVERRIDE_URL` to an OpenAI-compatible server (Ollama, vLLM, LM Studio): for Ollama, its `/v1` path, not `/api`. Every model call goes there. Unset `INFERENCE_MODE` then defaults to live; the laptop `dev` and `test` settings keep `INFERENCE_MODE=mock` with the URL in place, so switching to real calls is one line (`live`) and `deploy/ops up <env>`. A built image refuses it unless `ENVIRONMENT` is `dev` or `test`, so staging and production always call real providers. A container must reach the server: check with `docker run --rm curlimages/curl -s <url>/models`.

## Switch payments

- **Simulated:** `BILLING_MOCK_PAYMENTS=true`. The billing page shows mock purchase and plan forms. For dev and test only.
- **Stripe test mode:** leave `BILLING_MOCK_PAYMENTS` unset; set `STRIPE_SECRET_KEY=sk_test_…`, `STRIPE_WEBHOOK_SECRET` from a webhook endpoint created in **test** mode at `https://<domain>/api/webhooks/stripe`. `pnpm stripe:sync` creates the products, prices and webhook ([runbook 09](09-billing-and-credits.md#set-up-stripe-or-change-a-price)).
- **Stripe live mode:** the same keys from Stripe's live mode. Test and live mode have different keys and webhook secrets: change both together, and run `pnpm stripe:sync --live` once.

With simulated payments off and no Stripe key, plans and credits change only through a superadmin ([runbook 09](09-billing-and-credits.md#invoice-a-customer)).

## Switch email

- **Log only:** leave `USE_REAL_EMAIL_SERVICE` unset. Invite links are in the web log: `deploy/ops logs <env> web | grep 'email:'`.
- **Real:** `USE_REAL_EMAIL_SERVICE=true`, `RESEND_API_KEY`, and `EMAIL_FROM` on a domain verified in Resend. `EMAIL_API_URL` points at any Resend-compatible server instead.

## Switch storage

On a server, change `STORAGE_MODE` in `deploy.env` and the `FILE_STORAGE_S3_*` and `AWS_*` keys in `control.env`, then release. Files already uploaded stay in the old store and aren't moved: copy the bucket first (`aws s3 sync` between the two), or switch before anyone uploads.
