# Module: Webhook

## Purpose

Signed outbound HTTP callbacks for org events, so other systems (or a Slack incoming webhook) hear
about drift alerts, benchmark progress and decisions.

## What it does

- Members with `webhook.manage` register HTTPS endpoints and pick the events each one receives.
- When an event fires, `WebhookService.publish` writes one pending row per subscribed, active
  endpoint into `webhookDeliveries` (an outbox). An optional idempotency key stops duplicate rows for
  the same producer event.
- The maintenance pass (`lib/modules/maintenance/maintenance.ts`, the `maintenance` command the
  scheduler runs) calls `runDueWebhookDeliveries`, which leases due rows, POSTs them and records
  the result. Delivery is never done in the request that fired the event.
- Retries: a failed attempt is retried with backoff of 2^attempt seconds (capped at one hour). After
  5 attempts the row is marked `failed`. A delivery to an endpoint that is inactive, deleted, or whose
  org has `enableWebhooks` off is marked `failed` at once.
- Producers: `NotificationService.publish` (`lib/modules/notification/notification.service.ts`)
  sends every notification event to subscribed webhooks, whatever the in-app recipients are; the
  benchmark service publishes run status events.

### Events

From `WEBHOOK_EVENT_TYPES` in `lib/modules/webhook/webhook.schema.ts`:

- Drift: `drift.alert.created`, `drift.alert.acknowledged`, `drift.alert.dismissed`,
  `drift.alert.challenger_added`, `drift.alert.re_benchmark_started`
- Benchmark runs: `benchmark.queued`, `benchmark.running`, `benchmark.completed`, `benchmark.failed`,
  `benchmark.cancelled`, `benchmark.gate_failed`
- Decisions: `benchmark.decision.proposed`, `.approved`, `.rejected`, `.changes_requested`,
  `.withdrawn`, `decision.comment.mentioned`
- Other: `project.owner_changed`, `credits.generation_budget_warning`, `credits.auto_top_off_stopped`,
  `credits.auto_top_off_added`, `credits.low`, `credits.limit`, `credits.requested`,
  `credits.request_decided`

### Payload and signing

- `generic`: `{ id, type, createdAt, data }`. `slack_incoming`: `{ text, event: { id, type, data } }`.
- Headers: `x-wisestack-event`, `x-wisestack-timestamp`, and
  `x-wisestack-signature: sha256=<HMAC-SHA256(secret, "<timestamp>.<raw body>")>`. The secret is
  generated per endpoint and never returned by list or detail routes.
- A test send queues the endpoint's first subscribed event type with `data: { test: true }`.

### URL safety

URLs must be HTTPS on port 443 with no credentials. Local hostnames and any address that resolves to a
private or reserved range are refused at registration and again at every send. The connection is
pinned to the checked address, redirects (up to 3) are re-checked, and each request times out after
10 seconds.

## Access

| Action | Permission |
| --- | --- |
| List endpoints, read one with its last 50 deliveries | `webhook.view` |
| Create, update, delete, test | `webhook.manage` |

All routes also need `enableWebhooks`, which is on for every plan by default. Audit actions:
`webhook.create`, `webhook.update`, `webhook.delete`, `webhook.test`.

UI: **Settings → Integrations** (`pages/app/settings/integrations.astro`).

## Data

- `webhooks`: `{ organizationId, name, url, secret, events[], active, kind: "generic" | "slack_incoming", createdBy, createdAt, updatedAt }`
- `webhookDeliveries`: `{ organizationId, webhookId, eventId, idempotencyKey?, eventType, attempt, status: "pending" | "delivered" | "failed", payload, responseStatus?, responseTimeMs?, error?, nextRetryAt?, leaseId?, leaseExpiresAt?, createdAt, updatedAt }`

Indexes: `lib/db/migrations/023-drift-alerts-webhooks.ts`.

## Routes

Folder: `pages/api/orgs/[orgId]/webhooks/`.

| Method | Route | Permission |
| --- | --- | --- |
| GET, POST | `/webhooks` | `webhook.view`, `webhook.manage` |
| GET, PUT, DELETE | `/webhooks/[webhookId]` | `webhook.view`, `webhook.manage` |
| POST | `/webhooks/[webhookId]/test` | `webhook.manage` |

## Code map

| File | Role |
| --- | --- |
| `lib/modules/webhook/webhook.schema.ts` | Event types, documents |
| `lib/modules/webhook/webhook.service.ts` | CRUD, publish (outbox), delivery runner, signing, URL checks |

## Not built

- Turning an endpoint off automatically after repeated failures.
- Events for compliance exceptions and budgets other than the generation budget warning.
- Manual redelivery of a failed delivery.
- Pruning old delivery rows.
