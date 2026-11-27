# Module: Notification

## Responsibility

Routes platform alerts and events to the correct delivery channels — in-app notifications, email, Slack, Jira, and webhooks.

## Public API

No public management routes for the notification system itself (channel configuration is part of org settings and webhook/integration modules). User-facing notification endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/notifications` | List in-app notifications for the current user |
| PUT | `/api/orgs/:orgId/notifications/:notificationId/read` | Mark a notification as read |
| PUT | `/api/orgs/:orgId/notifications/read-all` | Mark all notifications as read |
| GET | `/api/orgs/:orgId/notifications/preferences` | Get user notification preferences |
| PUT | `/api/orgs/:orgId/notifications/preferences` | Update user notification preferences |

Internal functions:

| Function | Purpose |
| --- | --- |
| `send(event)` | Routes an event to all configured channels for the org/user |
| `sendToChannel(event, channel)` | Delivers to a specific channel (email, Slack, webhook, in-app) |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `notifications` (planned) | Read/Write | In-app notification records |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Email Service (external) | Sends email notifications |
| Slack API (external) | Sends Slack messages to configured channels |
| Jira API (external) | Creates Jira tickets from alerts |
| Webhook module | Delivers events to registered webhook endpoints |
| Background Worker (Alert Sender) | Handles async delivery for all channels |
| Drift module | Drift alerts are primary notification sources |
| Evaluation module | Evaluation completion triggers notifications |
| Billing module | Usage warnings and billing events trigger notifications |

## Permissions Required

No specific permissions — notifications are delivered based on the user's role and the org's channel configuration. Users can configure their own notification preferences (channels, frequency, event types).

## Invariants

- Notifications are scoped to `organizationId` and optionally to specific users.
- In-app notifications persist until read or expired.
- External channel delivery (email, Slack, Jira, webhook) is asynchronous via background worker.
- Failed deliveries are retried with exponential backoff.
- Users can configure per-channel, per-event-type preferences (e.g., "email me on drift alerts, Slack me on evaluation completion").
- Notification digest mode is available (batch notifications into a scheduled summary).
- Notifications are a Tier 2/3 feature for external channels. In-app notifications are available on all tiers.

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/notification/notification.schema.ts` | Interfaces for Notification document and event types |
| `apps/control-plane/src/lib/modules/notification/notification.service.ts` | Event routing, channel resolution, preference checking |
| `apps/control-plane/src/lib/modules/notification/channels/email.ts` | Email delivery adapter |
| `apps/control-plane/src/lib/modules/notification/channels/slack.ts` | Slack delivery adapter |
| `apps/control-plane/src/lib/modules/notification/channels/jira.ts` | Jira ticket creation adapter |
| `apps/control-plane/src/lib/modules/notification/channels/in-app.ts` | In-app notification storage |
| `apps/control-plane/src/pages/api/orgs/[orgId]/notifications/index.ts` | GET list in-app notifications |
| `apps/control-plane/src/pages/api/orgs/[orgId]/notifications/preferences.ts` | GET/PUT notification preferences |

## Application Use Cases

- **UC-2.5:** Receive and Act on Drift Alert (notification delivery)
- **UC-3.8:** Configure Integration Channels
