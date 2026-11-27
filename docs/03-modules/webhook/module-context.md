# Module: Webhook

## Implementation status

Implemented for signed outbound HTTP endpoints, event subscriptions, delivery
history, and bounded retries. Slack incoming webhooks reuse the same delivery
pipeline through `kind: "slack_incoming"`; no separate Slack credential system
is introduced.

## Responsibility

Manages outbound webhook endpoints — registration, event routing, delivery with retry logic, and delivery log tracking.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/webhooks` | List registered webhook endpoints |
| POST | `/api/orgs/:orgId/webhooks` | Register a new webhook endpoint |
| GET | `/api/orgs/:orgId/webhooks/:webhookId` | Get webhook details and delivery history |
| PUT | `/api/orgs/:orgId/webhooks/:webhookId` | Update webhook URL, events, or status |
| DELETE | `/api/orgs/:orgId/webhooks/:webhookId` | Delete a webhook endpoint |
| POST | `/api/orgs/:orgId/webhooks/:webhookId/test` | Send a test event to the webhook |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `webhooks` | Read/Write | Endpoint registrations and event subscriptions |
| `webhookDeliveries` | Read/Write | Delivery attempts, response status, latency, and retry state |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Background Worker (Alert Sender) | Delivers webhook payloads asynchronously with retry |
| Drift module | Drift alerts are routed to configured webhooks |
| Evaluation module | Evaluation completion events are routed to webhooks |
| Billing module | Billing events can be routed to webhooks |
| Audit module | Logs webhook registration and delivery events |

## Permissions Required

Webhook management is exposed under organization integration settings.
Configuration and test delivery require `webhook.manage`; endpoint and delivery
history reads require `webhook.view`. Both surfaces also require the
`enableWebhooks` organization feature flag.

## Invariants

- Webhooks are scoped to `organizationId`.
- Each webhook subscribes to specific event types (e.g., `drift.alert`, `evaluation.complete`, `billing.warning`).
- Webhook delivery uses exponential backoff retry on failure (up to configurable max retries).
- Delivery attempts are logged with status code, response time, and error details.
- Webhook URLs are validated on registration (must be HTTPS in production).
- Test events use a clearly marked test payload that recipients can distinguish from real events.
- Generic webhook payloads include `x-wisestack-timestamp` and an
  `x-wisestack-signature: sha256=...` HMAC over `<timestamp>.<raw-body>`.
- Webhooks are a Tier 2/3 feature — gated by tier-appropriate feature flags.

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/webhook/webhook.schema.ts` | Interfaces for Webhook document and event types |
| `apps/control-plane/src/lib/modules/webhook/webhook.repository.ts` | Data access for webhooks collection |
| `apps/control-plane/src/lib/modules/webhook/webhook.service.ts` | Registration, event routing, delivery orchestration |
| `apps/control-plane/src/lib/modules/webhook/webhook-sender.ts` | HTTP delivery with retry logic (used by background worker) |
| `apps/control-plane/src/pages/api/orgs/[orgId]/webhooks/index.ts` | GET list, POST register |
| `apps/control-plane/src/pages/api/orgs/[orgId]/webhooks/[webhookId]/index.ts` | GET/PUT/DELETE |
| `apps/control-plane/src/pages/api/orgs/[orgId]/webhooks/[webhookId]/test.ts` | POST test event |

## Application Use Cases

- **UC-3.8:** Configure Integration Channels
