# Schema: Billing

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `billingAccounts` | Accounts | Subscription, usage counters, credit balance, Stripe ids. |
| `creditUsageRecords` | Accounts | Deduct and add ledger lines. Spend and refund rows also store `activityId`, team, project, workspace, actor, and model lines. Spend reads this collection. |
| `billingCommerceEvents` | Accounts | Purchases, plan changes, grants, renewals, payment status. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `organizations` | Accounts | Organization module owns the org document and its plan label. |
