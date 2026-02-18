# Module: Webhook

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
| `webhooks` (planned) | Read/Write | Webhook endpoint registrations and delivery logs |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Background Worker (Alert Sender) | Delivers webhook payloads asynchronously with retry |
| Drift module | Drift alerts are routed to configured webhooks |
| Evaluation module | Evaluation completion events are routed to webhooks |
| Billing module | Billing events can be routed to webhooks |
| Audit module | Logs webhook registration and delivery events |

## Permissions Required

Webhook management is part of integration configuration and requires org-level admin access. Specific permissions are TBD — likely tied to `system.configure` or a dedicated `webhook.manage` permission.

## Invariants

- Webhooks are scoped to `organizationId`.
- Each webhook subscribes to specific event types (e.g., `drift.alert`, `evaluation.complete`, `billing.warning`).
- Webhook delivery uses exponential backoff retry on failure (up to configurable max retries).
- Delivery attempts are logged with status code, response time, and error details.
- Webhook URLs are validated on registration (must be HTTPS in production).
- Test events use a clearly marked test payload that recipients can distinguish from real events.
- Webhook payloads include a signature header for verification by the recipient.
- Webhooks are a Tier 2/3 feature — gated by tier-appropriate feature flags.

## Key Files

| File | Purpose |
| --- | --- |
| `src/lib/modules/webhook/webhook.schema.ts` | Interfaces for Webhook document and event types |
| `src/lib/modules/webhook/webhook.repository.ts` | Data access for webhooks collection |
| `src/lib/modules/webhook/webhook.service.ts` | Registration, event routing, delivery orchestration |
| `src/lib/modules/webhook/webhook-sender.ts` | HTTP delivery with retry logic (used by background worker) |
| `src/pages/api/orgs/[orgId]/webhooks/index.ts` | GET list, POST register |
| `src/pages/api/orgs/[orgId]/webhooks/[webhookId]/index.ts` | GET/PUT/DELETE |
| `src/pages/api/orgs/[orgId]/webhooks/[webhookId]/test.ts` | POST test event |

## Application Use Cases

- **UC-3.8:** Configure Integration Channels
