# Module: Notification

## Purpose

Tell the right people about an event: in the app, by email for decision events, and to the org's webhooks.

## What it does

`NotificationService.publish` (`lib/modules/notification/notification.service.ts`) takes an event type, title, message, link, severity, data, and a list of recipients. It:

1. Writes one in-app notification per recipient who has not muted the event type. Mandatory recipients (for example an approver asked to review) cannot mute it.
2. Emails the same short message and link, for the event types in `EMAIL_EVENT_TYPES` (decision proposed, approved, rejected, changes requested, and comment mentions), to recipients who have not muted email for that type. Mail goes through `sendEmail` (`lib/shared/email/send-email.ts`): Resend when `USE_REAL_EMAIL_SERVICE` is on, else the server console. Failures are logged and never block the event. Email bodies never carry dataset content.
3. Sends the event to subscribed webhooks, whatever the in-app recipients (see [webhook](./webhook.md)). An empty recipient list means webhooks only.

Each event names its own recipients (`lib/modules/notification/notification-recipients.ts`):

| Event | Recipients |
| --- | --- |
| Decision proposed | Approvers for the project's team or org (mandatory) and the project owner; never the proposer |
| Decision approved, rejected, changes requested | The proposer and the project owner; never the reviewer |
| Decision withdrawn | Approvers and the project owner (mutable); never the proposer |
| Mentioned in a decision comment | The person mentioned |
| Drift alert created | The project owner and whoever turned drift watch on, when the watch sends alerts in-app |
| Benchmark completed | Whoever started the run |
| Project ownership changed | The new owner |
| Generation budget warning | Org admins |

The full list with labels is `IN_APP_EVENT_TYPES` in `lib/modules/notification/notification-preferences.ts`. Other event types are webhook-only.

UI: the header bell (`components/app/NotificationBell.svelte`), a dashboard panel, and the settings page (`pages/app/settings/index.astro`, `components/app/NotificationPreferences.svelte`), where members mute event types per channel.

## Access

Any signed-in member of the org (`requireAuth` and `resolveTenantContext`). A member only sees and updates their own notifications and preferences. No RBAC permission is needed.

## Data

- `notifications`: `organizationId`, `userId`, `eventType`, `title`, `message`, `href`, `severity` (`info`, `warning`, `critical`), `readAt`, `createdAt`.
- `notificationPreferences`: per org and user, `mutedEventTypes` (in-app) and `mutedEmailEventTypes`.

## Routes

Folder: `pages/api/orgs/[orgId]/notifications/`.

| Method | Route | Notes |
| --- | --- | --- |
| GET | `/notifications` | Latest 20 for the caller, plus unread count |
| POST | `/notifications` | `{ id }` marks one read; `{}` marks all read |
| GET, PUT | `/notifications/preferences` | `{ mutedEventTypes?, mutedEmailEventTypes? }` |

## Code map

| Path | Role |
| --- | --- |
| `lib/modules/notification/notification.service.ts` | `publish`, list, unread count, mark read |
| `lib/modules/notification/notification-preferences.ts` | Event lists, mute storage, `unmutedRecipients` |
| `lib/modules/notification/notification-recipients.ts` | Approvers, org members with a permission, project owner |
| `lib/shared/email/send-email.ts` | Email transport |

## Not built

- Slack app, Microsoft Teams or Jira channels (a Slack incoming webhook is a webhook kind).
- Digest emails.
- An async delivery worker with retry and backoff for in-app or email (webhook retries exist).
- Org-level default preferences, and mandatory rules beyond approvals.
- Notifications for budgets other than generation, exceptions and invites.
- Expiry or cleanup of old notifications.
