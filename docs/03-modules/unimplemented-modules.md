# Partially implemented modules

Status as of 2026-12-01. These four modules started as design specs; all now have working code. This page records what exists and what is left, so plans don't rebuild what is there. For the product view, see the [PRD 3.0 gap review](../00-product/prd-v3-gap-review-and-rollout-plan.md).

| Module | Status | Code | What's left |
| --- | --- | --- | --- |
| **Compliance** | Partial | `lib/modules/compliance/` (repository, service, `policy-evaluator`), `/api/orgs/:orgId/compliance/*` | Enforcement in Compare, collections and catalog browse. A "blocked by policy" message. Team or template scope. Versioned policies. An alert when an approved model becomes non-compliant. Policy exceptions (UC-3.11). |
| **Notification** | Partial | `lib/modules/notification/` (service, recipient resolver, preferences). Header bell, `/api/orgs/:orgId/notifications` and `.../notifications/preferences` | Email, Slack app and Microsoft Teams channels. Org-level defaults and mandatory-event rules beyond approvals. Events for comments, budgets, exceptions and invites. |
| **Report** | Partial | `lib/modules/report/`: immutable org snapshots for cost planning, decision audit and compliance, with JSON/CSV export, behind `enableEnterpriseReports` | PDF output, the per-workspace decision brief (UC-1.20), async generation, schedules, decision and exception registers. |
| **Webhook** | Partial | `lib/modules/webhook/`: HMAC signing, SSRF-safe URLs, delivery log, idempotency keys, retries with backoff, a `slack_incoming` kind | Disabling an endpoint after repeated failures. Events for exceptions, budgets and CI gate results. |

## Notes per module

### Compliance
Enforced today in Quick Compare, benchmarks (shortlists and runs), drift scans and functional re-checks, quick prompts and reports. Design: `compliance/module-context.md`.

### Notification
Each event names its own recipients:

| Event | Recipients |
| --- | --- |
| Decision proposed | Approvers for the workspace's team or org, who can't mute it, plus the workspace owner; never the proposer |
| Decision approved or rejected | The proposer and the workspace owner |
| Drift alert created | The workspace owner and whoever turned drift watch on, when the org sends drift alerts in-app |
| Benchmark completed | Whoever started the run |
| Workspace ownership changed | The new owner |

Members mute event types under **Settings → Profile → Notifications**. Webhooks receive every subscribed event regardless of in-app recipients. Design: `notification/module-context.md`.

### Report
Design: `report/module-context.md`.

### Webhook
Design: `webhook/module-context.md`.
